use super::{Fields, NA, Path, attribute, field, graphics, numbered, read};
use std::{fs::File, io::Read};

pub(super) type Ticks = [u64; 8];

pub(super) fn ticks(text: &str) -> Option<Ticks> {
    let mut fields = text.lines().next()?.split_whitespace();
    if fields.next()? != "cpu" {
        return None;
    }
    let mut ticks = [0; 8];
    for value in &mut ticks {
        *value = fields.next()?.parse().ok()?;
    }
    Some(ticks)
}

pub(super) fn usage(previous: Ticks, current: Ticks) -> Option<String> {
    load(previous, current).map(|v| format!("{v:.1}%"))
}

fn load(previous: Ticks, current: Ticks) -> Option<f64> {
    // Guest ticks are included in user and nice. Treat I/O waits and stolen time
    // as time outside the guest's workload. Drop a sample if any counter fell.
    let mut delta = [0; 8];
    for i in 0..8 {
        delta[i] = current[i].checked_sub(previous[i])?;
    }
    let total = delta.iter().map(|&n| u128::from(n)).sum::<u128>();
    let busy = total - u128::from(delta[3]) - u128::from(delta[4]) - u128::from(delta[7]);
    if total == 0 {
        return None;
    }
    Some(100.0 * busy as f64 / total as f64)
}

type Cores = std::collections::BTreeMap<u32, Ticks>;

pub(super) fn cores(stat: &str) -> Cores {
    stat.lines()
        .take(257)
        .filter_map(|line| {
            let (name, values) = line.split_once(' ')?;
            let id = name.strip_prefix("cpu")?.parse().ok()?;
            Some((id, ticks(&format!("cpu {values}"))?))
        })
        .collect()
}

pub(super) fn busiest(old: &Cores, new: &Cores) -> Option<String> {
    new.iter()
        .filter_map(|(id, now)| load(*old.get(id)?, *now))
        .reduce(f64::max)
        .map(|v| format!("{v:.1}%"))
}

pub(super) fn core_snapshot(root: &Path) -> Cores {
    let mut stat = String::new();
    if let Ok(file) = File::open(root.join("proc/stat")) {
        let _ = file.take(65536).read_to_string(&mut stat);
    }
    cores(&stat)
}

pub(super) fn kib(text: &str, key: &str) -> Option<u64> {
    field(text, ':', key)?
        .strip_suffix("kB")?
        .trim()
        .parse()
        .ok()
}

pub(super) fn gib(bytes: f64) -> String {
    if bytes > 0.0 && bytes < 0.005 * 1073741824.0 {
        "<0.01 GiB".into()
    } else {
        format!("{:.2} GiB", bytes / 1073741824.0)
    }
}

fn pressure(text: &str) -> Option<String> {
    let line = text.lines().find_map(|line| line.strip_prefix("some "))?;
    let percent = line
        .split_whitespace()
        .find_map(|s| s.strip_prefix("avg10="))?
        .parse::<f64>()
        .ok()?;
    (0.0..=100.0)
        .contains(&percent)
        .then(|| format!("{percent:.2}%"))
}

fn number(dir: &Path, key: &str) -> Option<u64> {
    attribute(dir, key)?.parse().ok()
}

fn temp(dir: &Path, key: &str) -> Option<String> {
    let value = attribute(dir, key)?.parse::<i32>().ok()?;
    (-50000..=200000)
        .contains(&value)
        .then(|| format!("{:.1} °C", f64::from(value) / 1000.0))
}

fn cpu_temperature(root: &Path) -> Option<String> {
    numbered(&root.join("sys/class/hwmon"), "hwmon")
        .iter()
        .find_map(|(_, dir)| match attribute(dir, "name")?.as_str() {
            "coretemp" => temp(dir, "temp1_input"),
            "k10temp" => temp(dir, "temp2_input")
                .or_else(|| temp(dir, "temp1_input").map(|v| format!("{v} (control)"))),
            _ => None,
        })
}

fn put(fields: &mut Fields, key: &str, value: Option<String>) {
    fields.insert(key.into(), value.unwrap_or_else(|| NA.into()));
}

// Linux kgd_pp_interface.h, naturally aligned x86-64 layouts. Validate the
// entire header before reading a field. Never interpret a future revision
// as the last one we know about, even when its size is unchanged.
fn amd_metrics(fields: &mut Fields, path: &Path, suffix: &str, clock_missing: bool) -> Option<()> {
    let mut data = Vec::with_capacity(265);
    File::open(path.join("gpu_metrics"))
        .ok()?
        .take(265)
        .read_to_end(&mut data)
        .ok()?;
    let header = data.get(..4)?;
    let size = usize::from(u16::from_le_bytes([header[0], header[1]]));
    if size != data.len() {
        return None;
    }
    let word = |i: usize| u16::from_le_bytes([data[i], data[i + 1]]);
    let dword = |i: usize| u32::from_le_bytes([data[i], data[i + 1], data[i + 2], data[i + 3]]);
    let mut add = |label: &str, value: String| {
        fields.insert(format!("{label}{suffix}"), value);
    };
    let (mw, mhz) = match (header[2], header[3], size) {
        (2, 1, 120) | (2, 2, 128) | (2, 3, 152) | (2, 4, 168) => {
            // The bit assignments vary by chip. No specific cause is inferred.
            match dword(108) {
                u32::MAX => (),
                0 => add("Chip throttle flags", "None reported".into()),
                _ => add("Chip throttle flags", "Reported".into()),
            }
            if header[3] != 4 {
                return Some(());
            }
            let power = word(46);
            (
                if power == u16::MAX {
                    u32::MAX
                } else {
                    u32::from(power)
                },
                word(64),
            )
        }
        (3, 0, 264) => {
            // SMU 14 residency counters are cumulative firmware ticks, not percentages.
            for (offset, key) in [
                (232, "Sustained power limit counter"),
                (248, "Graphics thermal counter"),
            ] {
                let ticks = dword(offset);
                if ticks != u32::MAX {
                    add(key, format!("{ticks} ticks"));
                }
            }
            (dword(124), word(174))
        }
        _ => return None,
    };
    if (1..=20_000_000).contains(&mw) {
        add("Graphics power", format!("{:.2} W", f64::from(mw) / 1000.0));
    }
    if clock_missing && (1..=20000).contains(&mhz) {
        add("Average GPU clock", format!("{mhz} MHz"));
    }
    Some(())
}

fn gpu(fields: &mut Fields, path: Option<&Path>, suffix: &str) {
    // Do not poll device counters or hwmon while runtime power management is suspending a card.
    let path = path.filter(|device| {
        if graphics::sleeping(device) {
            fields.insert(
                format!("GPU monitoring{suffix}"),
                "Waiting for device to wake".into(),
            );
            return false;
        }
        true
    });
    let hwmon = path.and_then(|dir| {
        numbered(&dir.join("hwmon"), "hwmon")
            .into_iter()
            .map(|(_, dir)| dir)
            .find(|dir| attribute(dir, "name").as_deref() == Some("amdgpu"))
    });
    let sensor = |name| number(hwmon.as_deref()?, name).filter(|&v| v <= 20_000_000_000);
    let counter = |name| number(path?, name);
    let busy = |name| counter(name).filter(|&v| v <= 100).map(|v| format!("{v}%"));
    let mut add = |key: &str, value| put(fields, &format!("{key}{suffix}"), value);
    add("GPU usage", busy("gpu_busy_percent"));
    add("GPU memory busy", busy("mem_busy_percent"));
    let total = counter("mem_info_vram_total");
    let used = counter("mem_info_vram_used")
        .filter(|&v| v <= (1 << 50) && total.is_none_or(|n| n > 0 && v <= n));
    let total = total.filter(|&v| (1..=1 << 50).contains(&v));
    add("GPU memory used", used.map(|v| gib(v as f64)));
    add("GPU memory total", total.map(|v| gib(v as f64)));
    add(
        "GPU temperature",
        hwmon.as_deref().and_then(|s| temp(s, "temp1_input")),
    );
    let clock = sensor("freq1_input").filter(|v| *v >= 1_000_000);
    add(
        "GPU clock",
        clock.map(|v| format!("{:.0} MHz", v as f64 / 1e6)),
    );
    add(
        "GPU or chip power",
        sensor("power1_average")
            .filter(|v| *v > 0)
            .or_else(|| sensor("power1_input").filter(|v| *v > 0))
            .map(|v| format!("{:.1} W", v as f64 / 1e6)),
    );
    if let Some(device) = path
        && (hwmon.is_some() || attribute(device, "vendor").as_deref() == Some("0x1002"))
    {
        amd_metrics(fields, device, suffix, clock.is_none());
    }
}

pub(super) fn read_metrics(root: &Path, previous: Option<Ticks>) -> (Fields, Option<Ticks>) {
    let mut fields = Fields::new();
    // Per-CPU and interrupt rows can be very large. Only read the aggregate row.
    let cpu = File::open(root.join("proc/stat")).ok().and_then(|file| {
        let mut start = String::new();
        file.take(4096).read_to_string(&mut start).ok()?;
        ticks(&start)
    });
    let cpu0 = root.join("sys/devices/system/cpu/cpu0");
    put(
        &mut fields,
        "CPU usage",
        previous.zip(cpu).and_then(|(a, b)| usage(a, b)),
    );
    put(&mut fields, "CPU temperature", cpu_temperature(root));
    put(
        &mut fields,
        "CPU clock (CPU 0)",
        number(&cpu0, "cpufreq/scaling_cur_freq").map(|v| format!("{:.0} MHz", v as f64 / 1000.0)),
    );
    put(
        &mut fields,
        "CPU throttle events",
        number(&cpu0, "thermal_throttle/package_throttle_count").map(|v| format!("{v} since boot")),
    );

    let memory = read(root.join("proc/meminfo"), 65536).unwrap_or_default();
    let size = |n| gib(n as f64 * 1024.0);
    let total = kib(&memory, "MemTotal");
    let available = kib(&memory, "MemAvailable").filter(|&n| total.is_none_or(|t| n <= t));
    let used = |total: Option<u64>, free: Option<u64>| total?.checked_sub(free?).map(size);
    put(&mut fields, "RAM used", used(total, available));
    put(&mut fields, "RAM available", available.map(size));
    put(
        &mut fields,
        "Swap used",
        used(kib(&memory, "SwapTotal"), kib(&memory, "SwapFree")),
    );
    put(
        &mut fields,
        "Memory pressure",
        read(root.join("proc/pressure/memory"), 4096).and_then(|s| pressure(&s)),
    );
    let cards = graphics::cards(root);
    if cards.is_empty() {
        gpu(&mut fields, None, "");
    }
    for (suffix, path) in cards {
        gpu(&mut fields, Some(&path), &suffix);
    }
    (fields, cpu)
}
