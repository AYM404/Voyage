//! Read-only inventory and GPUBridge snapshots. No caller-controlled paths or commands.
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    env, fs,
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::Mutex,
    time::{Duration, Instant},
};

mod graphics;
mod sensors;
#[cfg(test)]
mod tests;
use sensors::{Ticks, read_metrics};
#[cfg(test)]
use sensors::{ticks, usage};

const NA: &str = "Unavailable";
type Fields = BTreeMap<String, String>;

fn bounded(reader: impl Read, max: u64) -> Option<String> {
    let mut text = String::new();
    let len = reader.take(max + 1).read_to_string(&mut text).ok()?;
    (len as u64 <= max).then_some(text)
}

fn read(path: impl AsRef<Path>, max: u64) -> Option<String> {
    bounded(fs::File::open(path).ok()?, max)
}

fn label(text: &str) -> Option<String> {
    let text = text.trim();
    (!text.is_empty() && text.len() <= 256 && !text.contains(char::is_control))
        .then(|| text.to_string())
}

fn attribute(dir: &Path, name: &str) -> Option<String> {
    label(&read(dir.join(name), 4096)?)
}

fn field<'a>(text: &'a str, separator: char, name: &str) -> Option<&'a str> {
    text.lines().find_map(|line| {
        let (key, value) = line.split_once(separator)?;
        (key.trim() == name).then(|| value.trim())
    })
}

// Match cardN and hwmonN only. In particular, a DRM connector is not a second GPU.
fn numbered(dir: &Path, prefix: &str) -> Vec<(u32, PathBuf)> {
    let mut entries: Vec<_> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .take(1024)
        .filter_map(|entry| {
            let entry = entry.ok()?;
            let number = entry
                .file_name()
                .to_str()?
                .strip_prefix(prefix)?
                .parse()
                .ok()?;
            Some((number, entry.path()))
        })
        .collect();
    entries.sort_unstable_by_key(|&(n, _)| n);
    entries.truncate(64);
    entries
}

// Both helpers are optional Ubuntu packages. Limit their output, runtime and privileges
// to the current user. Neither command is used in the periodic sampling path.
fn probe(args: &[&str]) -> Option<String> {
    let mut child = Command::new("/usr/bin/timeout")
        .args(["-k", "1s", "2s"])
        .args(args)
        .env("LC_ALL", "C")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let output = child
        .stdout
        .take()
        .and_then(|pipe| bounded(pipe, 128 * 1024));
    if child.wait().ok()?.success() {
        output
    } else {
        None
    }
}

#[derive(Default)]
struct Host {
    os: &'static str,
    arch: &'static str,
    desktop: Option<String>,
    session: Option<String>,
    wsl: bool,
    virtualization: Option<String>,
    vulkan: String,
}

pub fn detect() -> Value {
    let mut host = Host {
        os: env::consts::OS,
        arch: env::consts::ARCH,
        ..Host::default()
    };
    if host.os == "linux" {
        host.wsl = env::var_os("WSL_INTEROP").is_some() || env::var_os("WSL_DISTRO_NAME").is_some();
        host.desktop = env::var("XDG_CURRENT_DESKTOP")
            .ok()
            .and_then(|v| label(&v))
            .filter(|s| {
                s.chars()
                    .all(|c| c.is_alphanumeric() || " _-.:".contains(c))
            });
        host.session = match env::var("XDG_SESSION_TYPE").as_deref() {
            Ok("wayland") => Some("Wayland"),
            Ok("x11") => Some("X11"),
            Ok("tty") => Some("Text console"),
            _ if env::var_os("WAYLAND_DISPLAY").is_some() => Some("Wayland"),
            _ if env::var_os("DISPLAY").is_some() => Some("X11"),
            _ => None,
        }
        .map(str::to_owned);
        host.virtualization = probe(&["/usr/bin/systemd-detect-virt"]).and_then(|s| label(&s));
        if !graphics::cards(Path::new("/"))
            .iter()
            .any(|(_, path)| graphics::sleeping(path))
        {
            host.vulkan = probe(&["/usr/bin/vulkaninfo", "--summary"]).unwrap_or_default();
        }
    }
    inventory(Path::new("/"), &host)
}

fn environment(root: &Path, host: &Host, kernel: &str, cpu: &str) -> (&'static str, &'static str) {
    let release = kernel.to_ascii_lowercase();
    if host.wsl
        || host.virtualization.as_deref() == Some("wsl")
        || release.contains("microsoft")
        || release.contains("wsl")
    {
        return (
            "WSL",
            "Readings describe the Windows Subsystem for Linux guest. They cannot measure native Linux gaming performance.",
        );
    }
    if matches!(
        host.virtualization.as_deref(),
        Some("docker" | "podman" | "lxc" | "lxc-libvirt" | "systemd-nspawn" | "container-other")
    ) || root.join(".dockerenv").exists()
        || root.join("run/.containerenv").exists()
    {
        return (
            "Linux container",
            "A container can hide devices and expose host-wide counters. Use these readings for context only.",
        );
    }
    let virtual_dmi = ["product_name", "sys_vendor", "board_vendor"]
        .iter()
        .any(|name| {
            let s = attribute(&root.join("sys/class/dmi/id"), name)
                .unwrap_or_default()
                .to_lowercase();
            [
                "virtual machine",
                "virtualbox",
                "qemu",
                "kvm",
                "vmware",
                "xen",
                "parallels",
                "bochs",
                "bhyve",
                "hyper-v",
                "google compute engine",
            ]
            .iter()
            .any(|marker| s.contains(marker))
        });
    if host.virtualization.is_some()
        || virtual_dmi
        || cpu.split_whitespace().any(|s| s == "hypervisor")
    {
        return (
            "Linux virtual machine",
            "Guest readings may differ from the host. They cannot measure native Linux gaming performance.",
        );
    }
    if host.arch != "x86_64" {
        return (
            "Linux",
            "This processor architecture is outside the tested target. Some readings may be missing.",
        );
    }
    (
        "Linux",
        "Readings cover the whole system. A game may use a different graphics chip.",
    )
}

fn processor(specs: &mut Fields, cpu: &str) {
    if let Some(model) = field(cpu, ':', "model name").and_then(label) {
        specs.insert("Processor".into(), model);
    }
    let mut threads = BTreeSet::new();
    let mut cores = BTreeSet::new();
    let mut complete = true;
    for block in cpu.split("\n\n") {
        let number = |key| field(block, ':', key).and_then(|v| v.parse::<u32>().ok());
        if let Some(id) = number("processor") {
            threads.insert(id);
            if let (Some(package), Some(core)) = (number("physical id"), number("core id")) {
                cores.insert((package, core));
            } else {
                complete = false;
            }
        }
    }
    if !threads.is_empty() {
        specs.insert("Logical CPUs".into(), threads.len().to_string());
        if complete {
            specs.insert("Physical cores".into(), cores.len().to_string());
        }
    }
}

fn inventory(root: &Path, host: &Host) -> Value {
    let mut specs = Fields::new();
    let mut capabilities = Vec::new();
    let os = match host.os {
        "linux" => "Linux",
        "windows" => "Windows",
        "macos" => "macOS",
        os => os,
    };
    specs.insert("Operating system".into(), os.into());
    specs.insert("Architecture".into(), host.arch.into());
    for key in [
        "Processor",
        "Logical CPUs",
        "Physical cores",
        "System memory",
        "Linux distribution",
        "Kernel",
        "Desktop",
        "Session",
        "Display resolution",
        "Vulkan",
    ] {
        specs.insert(key.into(), NA.into());
    }
    let (platform, notice) = if host.os == "linux" {
        let kernel = attribute(root, "proc/sys/kernel/osrelease").unwrap_or_else(|| NA.into());
        let cpu = read(root.join("proc/cpuinfo"), 4 * 1024 * 1024).unwrap_or_default();
        let platform = environment(root, host, &kernel, &cpu);
        processor(&mut specs, &cpu);
        specs.insert("Kernel".into(), kernel);
        let release = read(root.join("etc/os-release"), 65536)
            .or_else(|| read(root.join("usr/lib/os-release"), 65536))
            .unwrap_or_default();
        if let Some(distro) =
            field(&release, '=', "PRETTY_NAME").and_then(|s| label(s.trim_matches(['"', '\''])))
        {
            specs.insert("Linux distribution".into(), distro);
        }
        if let Some(total) = read(root.join("proc/meminfo"), 65536)
            .and_then(|s| sensors::kib(&s, "MemTotal"))
            .filter(|&n| n > 0)
        {
            specs.insert("System memory".into(), sensors::gib(total as f64 * 1024.0));
        }
        for (key, value) in [("Desktop", &host.desktop), ("Session", &host.session)] {
            if let Some(s) = value {
                specs.insert(key.into(), s.clone());
            }
        }
        graphics::inventory(root, &host.vulkan, &mut specs);
        let (readings, cpu) = read_metrics(root, None);
        for (name, value) in readings {
            if value != NA || (name == "CPU usage" && cpu.is_some()) {
                capabilities.push(name);
            }
        }
        platform
    } else {
        for key in graphics::SPEC_KEYS {
            specs.insert(key.into(), NA.into());
        }
        (
            os,
            "Benchmark analysis only. Import, compare and export recordings here. Live GPUBridge monitoring requires Linux.",
        )
    };
    json!({ "platform": platform, "notice": notice, "specs": specs,
        "capabilities": capabilities, "live": !capabilities.is_empty() })
}

pub fn sample(reset: bool) -> Value {
    if !cfg!(target_os = "linux") {
        return json!({});
    }
    static LAST: Mutex<Option<(Instant, Ticks)>> = Mutex::new(None);
    let mut last = LAST.lock().unwrap_or_else(|e| e.into_inner());
    let now = Instant::now();
    // Starting monitoring again after a pause needs a new baseline.
    let previous = last
        .take()
        .filter(|(at, _)| !reset && at.elapsed() < Duration::from_secs(15));
    let (readings, cpu) = read_metrics(Path::new("/"), previous.map(|(_, ticks)| ticks));
    *last = cpu.map(|ticks| (now, ticks));
    json!(readings)
}

// Keep the web view idle while the user switches to a game. This command
// has its own CPU baseline and returns only one bounded batch.
use std::sync::atomic::{AtomicU8, Ordering};
static CHECK: AtomicU8 = AtomicU8::new(0);

pub fn cancel_check() {
    let _ = CHECK.compare_exchange(1, 2, Ordering::SeqCst, Ordering::SeqCst);
}

pub fn begin_check() -> Result<(), String> {
    if !cfg!(target_os = "linux") {
        return Err("Hardware checks require Linux.".into());
    }
    CHECK
        .compare_exchange(0, 1, Ordering::SeqCst, Ordering::SeqCst)
        .map_err(|_| "Already checking hardware.")?;
    Ok(())
}

pub fn check() -> Result<Vec<Fields>, String> {
    struct Release;
    impl Drop for Release {
        fn drop(&mut self) {
            CHECK.store(0, Ordering::SeqCst);
        }
    }
    let _guard = Release;
    let root = Path::new("/");
    let mut rows = Vec::with_capacity(15);
    let started = Instant::now();
    let mut previous = None;
    let mut old = sensors::core_snapshot(root);
    for index in 0..=15 {
        if index > 0 {
            std::thread::sleep(Duration::from_secs(2));
        }
        if CHECK.load(Ordering::SeqCst) != 1 {
            return Ok(vec![]);
        }
        if started.elapsed() > Duration::from_secs(36) {
            return Err("The check was interrupted. Try again while the computer is awake.".into());
        }
        let (mut fields, cpu) = read_metrics(root, previous);
        previous = cpu;
        if index > 0 {
            let now = sensors::core_snapshot(root);
            if let Some(load) = sensors::busiest(&old, &now) {
                fields.insert("Busiest logical CPU".into(), load);
            }
            old = now;
            rows.push(fields);
        }
    }
    Ok(rows)
}
