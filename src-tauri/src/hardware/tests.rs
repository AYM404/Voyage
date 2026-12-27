use super::*;
use tempfile::TempDir;

#[test]
fn hardware_check_is_exclusive_and_cancellable() {
    if cfg!(target_os = "linux") {
        begin_check().unwrap();
        assert!(begin_check().is_err());
        cancel_check();
        assert!(check().unwrap().is_empty());
        begin_check().unwrap();
        cancel_check();
        assert!(check().unwrap().is_empty());
    } else {
        assert!(begin_check().is_err());
    }
}

#[test]
fn busiest_cpu_tracks_ids_and_ignores_counter_resets() {
    let old = sensors::cores("cpu 2 0 0 2 0 0 0 0\ncpu0 1 0 0 1 0 0 0 0\ncpu2 1 0 0 1 0 0 0 0");
    let new = sensors::cores("cpu2 10 0 0 2 0 0 0 0\ncpu1 100 0 0 0 0 0 0 0\ncpu0 0 0 0 0 0 0 0 0");
    assert_eq!(sensors::busiest(&old, &new).as_deref(), Some("90.0%"));
    assert_eq!(sensors::busiest(&new, &new), None);
}

fn fixture(files: &[(&str, &str)]) -> TempDir {
    let dir = tempfile::tempdir().unwrap();
    for (name, text) in files {
        let path = dir.path().join(name);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }
    dir
}

fn linux() -> Host {
    Host {
        os: "linux",
        arch: "x86_64",
        ..Default::default()
    }
}

#[test]
fn inventory_counts_packages_and_threads_without_assuming_smt() {
    let dir = fixture(&[
        (
            "proc/cpuinfo",
            "processor : 0\nmodel name : Example\nphysical id : 0\ncore id : 1\n\nprocessor : 1\nphysical id : 0\ncore id : 1\n\nprocessor : 2\nphysical id : 1\ncore id : 1\n",
        ),
        (
            "proc/meminfo",
            "MemTotal: 8388608 kB\nMemAvailable: 1048576 kB",
        ),
        ("etc/os-release", "NAME=Test\nPRETTY_NAME=\"Example Linux\""),
        ("proc/sys/kernel/osrelease", "6.10.0"),
    ]);
    let detected = inventory(dir.path(), &linux());
    let specs = &detected["specs"];
    assert_eq!(specs["Processor"], "Example");
    assert_eq!(specs["Logical CPUs"], "3");
    assert_eq!(specs["Physical cores"], "2");
    assert_eq!(specs["System memory"], "8.00 GiB");
    assert_eq!(specs["Linux distribution"], "Example Linux");
    assert_eq!(specs["Kernel"], "6.10.0");
    assert_eq!(detected["live"], true);
}

#[test]
fn unsupported_platform_and_empty_linux_do_not_invent_metrics() {
    let empty = fixture(&[]);
    let detected = inventory(empty.path(), &linux());
    assert_eq!(detected["live"], false);
    assert_eq!(detected["capabilities"], json!([]));
    assert_eq!(detected["specs"]["Physical cores"], NA);
    assert!(read_metrics(empty.path(), None).0.values().all(|s| s == NA));
    let fake = fixture(&[("proc/meminfo", "MemAvailable: 2048 kB")]);
    let windows = Host {
        os: "windows",
        ..linux()
    };
    let offline = inventory(fake.path(), &windows);
    assert_eq!(offline["platform"], "Windows");
    assert_eq!(offline["live"], false);
    assert_eq!(offline["specs"]["Graphics"], NA);
}

#[test]
fn generic_virtual_device_driver_is_not_a_graphics_driver() {
    let dir = fixture(&[("sys/class/drm/card0/device/uevent", "DRIVER=faux_driver\n")]);
    assert_eq!(
        inventory(dir.path(), &linux())["specs"]["Graphics driver"],
        NA
    );
}

#[test]
fn guest_markers_are_labeled_even_when_counters_work() {
    let guest = fixture(&[
        ("proc/cpuinfo", "processor : 0\nflags : fpu hypervisor tsc"),
        ("proc/stat", "cpu 1 2 3 4 5 6 7 8"),
    ]);
    let vm = inventory(guest.path(), &linux());
    assert_eq!(vm["platform"], "Linux virtual machine");
    assert_eq!(vm["capabilities"], json!(["CPU usage"]));
    assert_eq!(vm["specs"]["Physical cores"], NA);
    let wsl = fixture(&[("proc/sys/kernel/osrelease", "6.6.1-microsoft-standard-WSL2")]);
    assert_eq!(inventory(wsl.path(), &linux())["platform"], "WSL");
    let dmi = fixture(&[("sys/class/dmi/id/product_name", "VirtualBox")]);
    assert_eq!(
        inventory(dmi.path(), &linux())["platform"],
        "Linux virtual machine"
    );
}

#[test]
fn readings_use_correct_units_and_interval_and_do_not_count_guest_ticks_twice() {
    let dir = fixture(&[
        ("proc/stat", "cpu 120 0 105 170 5 0 0 0 40 0\ncpu0 1 2"),
        (
            "proc/meminfo",
            "MemTotal: 8388608 kB\nMemAvailable: 2097152 kB\nSwapTotal: 1048576 kB\nSwapFree: 524288 kB",
        ),
        (
            "proc/pressure/memory",
            "some avg10=2.05 avg60=3.50\nfull avg10=1.00",
        ),
        ("sys/class/hwmon/hwmon0/name", "nvme"),
        ("sys/class/hwmon/hwmon0/temp1_input", "90000"),
        ("sys/class/hwmon/hwmon4/name", "k10temp"),
        ("sys/class/hwmon/hwmon4/temp2_input", "54250"),
        (
            "sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq",
            "3456000",
        ),
        (
            "sys/devices/system/cpu/cpu0/thermal_throttle/package_throttle_count",
            "7",
        ),
    ]);
    let (first, _) = read_metrics(dir.path(), None);
    assert_eq!(first["CPU usage"], NA);
    let previous = ticks("cpu 100 0 100 100 0 0 0 0 0 0");
    let (now, current) = read_metrics(dir.path(), previous);
    assert_eq!(now["CPU usage"], "25.0%");
    assert_eq!(now["RAM used"], "6.00 GiB");
    assert_eq!(now["RAM available"], "2.00 GiB");
    assert_eq!(now["Swap used"], "0.50 GiB");
    assert_eq!(now["CPU temperature"], "54.2 °C");
    assert_eq!(now["CPU throttle events"], "7 since boot");
    assert_eq!(now["CPU clock (CPU 0)"], "3456 MHz");
    assert_eq!(now["Memory pressure"], "2.05%");
    assert_eq!(read_metrics(dir.path(), current).0["CPU usage"], NA);
    assert!(usage(current.unwrap(), previous.unwrap()).is_none());
}

#[test]
fn sleeping_gpus_ignore_stale_values_and_resume_independently() {
    let dir = fixture(&[
        ("sys/class/drm/card0/device/power/runtime_status", "active"),
        ("sys/class/drm/card0/device/gpu_busy_percent", "15"),
        (
            "sys/class/drm/card1/device/power/runtime_status",
            "suspended",
        ),
        ("sys/class/drm/card1/device/gpu_busy_percent", "99"),
        ("sys/class/drm/card1/device/hwmon/hwmon2/name", "amdgpu"),
        (
            "sys/class/drm/card1/device/hwmon/hwmon2/temp1_input",
            "60000",
        ),
    ]);
    let path = dir
        .path()
        .join("sys/class/drm/card1/device/power/runtime_status");
    for state in ["suspended", "resuming", "suspending"] {
        fs::write(&path, state).unwrap();
        let fields = read_metrics(dir.path(), None).0;
        assert_eq!(fields["GPU usage (card 0)"], "15%");
        assert_eq!(fields["GPU usage (card 1)"], NA);
        assert_eq!(fields["GPU temperature (card 1)"], NA);
    }
    fs::write(path, "active").unwrap();
    assert_eq!(
        read_metrics(dir.path(), None).0["GPU usage (card 1)"],
        "99%"
    );
}

#[test]
fn bogus_memory_and_power_counters_are_not_reported() {
    let dir = fixture(&[
        ("sys/class/drm/card0/device/mem_info_vram_total", "0"),
        ("sys/class/drm/card0/device/mem_info_vram_used", "0"),
        ("sys/class/drm/card0/device/hwmon/hwmon0/name", "amdgpu"),
        (
            "sys/class/drm/card0/device/hwmon/hwmon0/power1_average",
            "18446744073709551615",
        ),
        (
            "sys/class/drm/card0/device/hwmon/hwmon0/power1_input",
            "43000000",
        ),
        (
            "sys/class/drm/card0/device/hwmon/hwmon0/freq1_input",
            "18446744073709551615",
        ),
        ("proc/meminfo", "MemTotal: 5 kB\nMemAvailable: 7 kB"),
    ]);
    let fields = read_metrics(dir.path(), None).0;
    for key in [
        "GPU memory total",
        "GPU memory used",
        "GPU clock",
        "RAM available",
    ] {
        assert_eq!(fields[key], NA);
    }
    assert_eq!(fields["GPU or chip power"], "43.0 W");
}

#[test]
fn amd_apu_limits_use_only_exact_tables_and_never_replace_hwmon() {
    let dir = fixture(&[
        ("sys/class/drm/card2/device/vendor", "0x1002"),
        ("sys/class/drm/card2/device/gpu_busy_percent", "67"),
        ("sys/class/drm/card2/device/hwmon/hwmon1/name", "amdgpu"),
        (
            "sys/class/drm/card2/device/hwmon/hwmon1/freq1_input",
            "2000000000",
        ),
    ]);
    let file = dir.path().join("sys/class/drm/card2/device/gpu_metrics");
    for (revision, size) in [(1, 120), (2, 128), (3, 152), (4, 168)] {
        let mut bytes = vec![0xff; size];
        bytes[..4].copy_from_slice(&[size as u8, 0, 2, revision]);
        bytes[108..112].copy_from_slice(&16u32.to_le_bytes());
        bytes[46..48].copy_from_slice(&5400u16.to_le_bytes());
        bytes[64..66].copy_from_slice(&1200u16.to_le_bytes());
        fs::write(&file, &bytes).unwrap();
        let metrics = read_metrics(dir.path(), None).0;
        assert_eq!(metrics["Chip throttle flags"], "Reported");
        assert_eq!(metrics["GPU clock"], "2000 MHz");
        assert_eq!(metrics["GPU usage"], "67%");
        assert_eq!(
            metrics.get("Graphics power").map(String::as_str),
            (revision == 4).then_some("5.40 W")
        );
        bytes[108..112].fill(0);
        fs::write(&file, &bytes).unwrap();
        assert_eq!(
            read_metrics(dir.path(), None).0["Chip throttle flags"],
            "None reported"
        );
    }
}

#[test]
fn amd_v3_residency_is_a_counter_and_does_not_imply_current_throttling() {
    let dir = fixture(&[
        ("sys/class/drm/card0/device/vendor", "0x8086"),
        ("sys/class/drm/card3/device/vendor", "0x1002"),
    ]);
    let folder = dir.path().join("sys/class/drm/card3/device");
    let file = folder.join("gpu_metrics");
    let mut table = [0xff; 264];
    table[..4].copy_from_slice(&[8, 1, 3, 0]);
    table[124..128].copy_from_slice(&12890u32.to_le_bytes());
    table[174..176].copy_from_slice(&1866u16.to_le_bytes());
    table[232..236].copy_from_slice(&0u32.to_le_bytes());
    table[248..252].copy_from_slice(&513u32.to_le_bytes());
    fs::write(&file, table).unwrap();
    fs::write(
        dir.path().join("sys/class/drm/card0/device/gpu_metrics"),
        table,
    )
    .unwrap();
    let metrics = read_metrics(dir.path(), None).0;
    assert_eq!(metrics["Graphics power (card 3)"], "12.89 W");
    assert_eq!(metrics["Average GPU clock (card 3)"], "1866 MHz");
    assert_eq!(metrics["Graphics thermal counter (card 3)"], "513 ticks");
    assert_eq!(metrics["Sustained power limit counter (card 3)"], "0 ticks");
    assert!(!metrics.contains_key("Graphics power (card 0)"));
    fs::create_dir_all(folder.join("power")).unwrap();
    fs::write(folder.join("power/runtime_status"), "suspended").unwrap();
    assert!(
        !read_metrics(dir.path(), None)
            .0
            .contains_key("Graphics power (card 3)")
    );
}

#[test]
fn corrupt_or_unknown_amd_tables_leave_text_readings_intact() {
    let dir = fixture(&[
        ("sys/class/drm/card0/device/vendor", "0x1002"),
        ("sys/class/drm/card0/device/gpu_busy_percent", "32"),
    ]);
    let file = dir.path().join("sys/class/drm/card0/device/gpu_metrics");
    for (size, declared, rev, fill) in [
        (264, 264u16, 0, 255),
        (263, 264, 0, 0),
        (265, 264, 0, 0),
        (264, 262, 0, 0),
        (264, 264, 1, 0),
        (4, 4, 0, 0),
        (10000, 264, 0, 0),
    ] {
        let mut table = vec![fill; size];
        table[..2].copy_from_slice(&declared.to_le_bytes());
        table[2..4].copy_from_slice(&[3, rev]);
        fs::write(&file, table).unwrap();
        let metrics = read_metrics(dir.path(), None).0;
        assert_eq!(metrics["GPU usage"], "32%");
        assert!(!metrics.contains_key("Graphics power"));
        assert!(!metrics.contains_key("Graphics thermal counter"));
        assert!(!metrics.contains_key("Average GPU clock"));
    }
}

#[test]
fn cards_are_independent_and_vulkan_is_matched_by_pci_ids() {
    let dir = fixture(&[
        ("sys/class/drm/card0/device/vendor", "0x8086"),
        ("sys/class/drm/card2/device/vendor", "0x1002"),
        ("sys/class/drm/card2/device/device", "0x1234"),
        ("sys/class/drm/card2/device/uevent", "DRIVER=amdgpu"),
        ("sys/class/drm/card2/device/gpu_busy_percent", "81"),
        ("sys/class/drm/card2/device/mem_busy_percent", "33"),
        ("sys/class/drm/card2/device/mem_info_vram_used", "536870912"),
        (
            "sys/class/drm/card2/device/mem_info_vram_total",
            "1073741824",
        ),
        ("sys/class/drm/card2/device/hwmon/hwmon5/name", "amdgpu"),
        (
            "sys/class/drm/card2/device/hwmon/hwmon5/temp1_input",
            "57000",
        ),
        (
            "sys/class/drm/card2/device/hwmon/hwmon5/freq1_input",
            "1880000000",
        ),
        (
            "sys/class/drm/card2/device/hwmon/hwmon5/power1_average",
            "20800000",
        ),
        ("sys/class/drm/card2-HDMI-A-1/device/gpu_busy_percent", "97"),
    ]);
    let host = Host {
        vulkan: "GPU0:\n vendorID = 0x1002\n deviceID = 0x1234\n deviceType = PHYSICAL_DEVICE_TYPE_INTEGRATED_GPU\n deviceName = Example GPU\n".into(),
        ..linux()
    };
    let inventory = inventory(dir.path(), &host);
    let specs = &inventory["specs"];
    assert_eq!(specs["GPU vendor (card 0)"], "Intel");
    assert_eq!(specs["GPU vendor (card 2)"], "AMD");
    assert_eq!(specs["GPU type (card 2)"], "Integrated");
    assert_eq!(specs["Graphics (card 2)"], "Example GPU");
    assert_eq!(specs["Graphics driver (card 2)"], "amdgpu");
    assert_eq!(specs["Vulkan"], "GPU detected");
    let (values, _) = read_metrics(dir.path(), None);
    assert_eq!(values["GPU usage (card 0)"], NA);
    assert_eq!(values["GPU usage (card 2)"], "81%");
    assert_eq!(values["GPU memory busy (card 2)"], "33%");
    assert_eq!(values["GPU memory used (card 2)"], "0.50 GiB");
    assert_eq!(values["GPU memory total (card 2)"], "1.00 GiB");
    assert_eq!(values["GPU temperature (card 2)"], "57.0 °C");
    assert_eq!(values["GPU clock (card 2)"], "1880 MHz");
    assert_eq!(values["GPU or chip power (card 2)"], "20.8 W");
    assert!(values.values().all(|v| v != "97%"));
}

#[test]
fn software_renderer_and_malformed_sensors_do_not_create_false_readings() {
    let dir = fixture(&[
        ("sys/class/drm/card8/device/vendor", "0x10de"),
        ("sys/class/drm/card8/device/gpu_busy_percent", "101"),
        (
            "proc/meminfo",
            "MemTotal: 1 kB\nMemAvailable: 3 kB\nSwapFree: 0 kB",
        ),
        ("proc/pressure/memory", "some avg10=NaN"),
        ("proc/stat", "cpu 123 -1 45 6 0 0 0 1"),
    ]);
    let host = Host {
        vulkan: "GPU0:\n deviceType = PHYSICAL_DEVICE_TYPE_CPU\n deviceName = llvmpipe".into(),
        ..linux()
    };
    let detected = inventory(dir.path(), &host);
    assert_eq!(detected["specs"]["Vulkan"], "Software only");
    assert_eq!(detected["specs"]["GPU vendor"], "NVIDIA");
    assert_eq!(detected["specs"]["GPU type"], NA);
    let (values, cpu) = read_metrics(dir.path(), None);
    assert!(cpu.is_none());
    for key in ["RAM used", "Swap used", "Memory pressure", "GPU usage"] {
        assert_eq!(values[key], NA);
    }
}

#[test]
fn model_lookup_uses_revision_and_respects_pci_vendor_boundaries() {
    let dir = fixture(&[
        ("sys/class/drm/card3/device/vendor", "0x1002"),
        ("sys/class/drm/card3/device/device", "0x1234"),
        ("sys/class/drm/card3/device/revision", "0xdf"),
        (
            "usr/share/libdrm/amdgpu.ids",
            "1234,\tA1,\tOther model\n1234,\tDF,\tTest model",
        ),
        ("sys/class/drm/card5/device/vendor", "0x10de"),
        ("sys/class/drm/card5/device/device", "0x0876"),
        (
            "usr/share/misc/pci.ids",
            "8086  Intel\n\t0876  Wrong vendor\n10de  NVIDIA\n\t0876  Example family\n\t\t0876 1234  Board",
        ),
    ]);
    let result = inventory(dir.path(), &linux());
    assert_eq!(result["specs"]["Graphics (card 3)"], "Test model");
    assert_eq!(result["specs"]["Graphics (card 5)"], "Example family");
    assert_eq!(result["specs"]["GPU type (card 3)"], NA);
}

#[test]
fn real_host_returns_a_consistent_snapshot() {
    let result = detect();
    assert_eq!(result["specs"]["Architecture"], env::consts::ARCH);
    assert!(
        result["specs"]
            .as_object()
            .unwrap()
            .values()
            .all(Value::is_string)
    );
    let metrics = sample(true);
    assert!(metrics.as_object().unwrap().values().all(Value::is_string));
    if cfg!(target_os = "linux") && env::var_os("WSL_DISTRO_NAME").is_some() {
        assert_eq!(result["platform"], "WSL");
    }
    if !cfg!(target_os = "linux") {
        assert_eq!(result["live"], false);
        assert_eq!(metrics, json!({}));
    }
}
