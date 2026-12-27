use super::{Fields, NA, Path, PathBuf, attribute, field, label, numbered, read};
use std::cell::LazyCell;

pub(super) const SPEC_KEYS: [&str; 4] = ["Graphics", "GPU vendor", "GPU type", "Graphics driver"];

pub(super) fn sleeping(path: &Path) -> bool {
    matches!(
        attribute(path, "power/runtime_status").as_deref(),
        Some("suspended" | "suspending" | "resuming")
    )
}

pub(super) fn cards(root: &Path) -> Vec<(String, PathBuf)> {
    let cards = numbered(&root.join("sys/class/drm"), "card");
    let many = cards.len() > 1;
    cards
        .into_iter()
        .map(|(id, path)| {
            let suffix = if many {
                format!(" (card {id})")
            } else {
                String::new()
            };
            (suffix, path.join("device"))
        })
        .collect()
}

fn hex(value: &str) -> Option<u32> {
    u32::from_str_radix(value.trim().trim_start_matches("0x"), 16).ok()
}

fn pci(device: &Path, name: &str) -> Option<u32> {
    hex(&attribute(device, name)?)
}

fn vendor_name(id: u32) -> String {
    match id {
        0x1002 => "AMD".into(),
        0x8086 => "Intel".into(),
        0x10de => "NVIDIA".into(),
        _ => format!("PCI vendor {id:04x}"),
    }
}

// Multiple products can share an AMD device ID. Match the exact revision as well.
fn amd_model(root: &Path, path: &Path, device: u32) -> Option<String> {
    let revision = pci(path, "revision")?;
    read(root.join("usr/share/libdrm/amdgpu.ids"), 1024 * 1024)?
        .lines()
        .find_map(|line| {
            let mut parts = line.splitn(3, ',');
            if hex(parts.next()?)? == device && hex(parts.next()?)? == revision {
                label(parts.next()?)
            } else {
                None
            }
        })
}

fn pci_model(database: &str, vendor: u32, device: u32) -> Option<String> {
    let mut in_vendor = false;
    for line in database
        .lines()
        .filter(|s| !s.is_empty() && !s.starts_with('#'))
    {
        if let Some(entry) = line.strip_prefix('\t') {
            if !in_vendor || entry.starts_with('\t') {
                continue;
            }
            let Some((id, name)) = entry.split_once(' ') else {
                continue;
            };
            if hex(id) == Some(device) {
                return label(name);
            }
        } else {
            in_vendor = line.split_once(' ').and_then(|(id, _)| hex(id)) == Some(vendor);
        }
    }
    None
}

#[derive(Default)]
struct VkDevice {
    vendor: Option<u32>,
    id: Option<u32>,
    kind: Option<&'static str>,
    name: Option<String>,
    driver: Option<String>,
}

fn devices(summary: &str) -> Vec<VkDevice> {
    let mut devices = Vec::new();
    for line in summary.lines().map(str::trim) {
        if line
            .strip_prefix("GPU")
            .and_then(|s| s.strip_suffix(':'))
            .is_some_and(|s| s.parse::<u32>().is_ok())
        {
            if devices.len() >= 64 {
                break;
            }
            devices.push(VkDevice::default());
        }
        let (Some(gpu), Some((key, value))) = (devices.last_mut(), line.split_once('=')) else {
            continue;
        };
        match key.trim() {
            "vendorID" => gpu.vendor = hex(value),
            "deviceID" => gpu.id = hex(value),
            "deviceName" => gpu.name = label(value),
            "driverName" => gpu.driver = label(value),
            "deviceType" => {
                gpu.kind = match value.trim().trim_start_matches("VK_") {
                    "PHYSICAL_DEVICE_TYPE_INTEGRATED_GPU" => Some("Integrated"),
                    "PHYSICAL_DEVICE_TYPE_DISCRETE_GPU" => Some("Dedicated"),
                    "PHYSICAL_DEVICE_TYPE_VIRTUAL_GPU" => Some("Virtual"),
                    "PHYSICAL_DEVICE_TYPE_CPU" => Some("Software"),
                    _ => None,
                }
            }
            _ => (),
        }
    }
    devices
}

pub(super) fn inventory(root: &Path, summary: &str, specs: &mut Fields) {
    let mut vk = devices(summary);
    let software = vk.iter().any(|gpu| gpu.kind == Some("Software"));
    vk.retain(|gpu| gpu.kind.is_some() && gpu.kind != Some("Software"));
    let status = if !vk.is_empty() {
        "GPU detected"
    } else if software {
        "Software only"
    } else {
        NA
    };
    specs.insert("Vulkan".into(), status.into());
    let pci_ids = LazyCell::new(|| {
        [
            "usr/share/misc/pci.ids",
            "usr/share/hwdata/pci.ids",
            "usr/share/pci.ids",
        ]
        .iter()
        .find_map(|path| read(root.join(path), 4 * 1024 * 1024))
    });
    let cards = cards(root);
    if cards.is_empty() {
        let only = vk.first().filter(|_| vk.len() == 1);
        let info = [
            only.and_then(|g| g.name.clone()),
            only.and_then(|g| g.vendor).map(vendor_name),
            only.and_then(|g| g.kind).map(str::to_owned),
            only.and_then(|g| g.driver.clone()),
        ];
        fill(specs, "", info);
    }
    for (suffix, path) in cards {
        let vendor = pci(&path, "vendor");
        let device = pci(&path, "device");
        let matched = vendor.zip(device).and_then(|ids| {
            let mut candidates = vk.iter().filter(|v| v.vendor.zip(v.id) == Some(ids));
            let first = candidates.next()?;
            candidates
                .all(|v| v.kind == first.kind && v.name == first.name)
                .then_some(first)
        });
        let model = (!sleeping(&path))
            .then(|| attribute(&path, "product_name"))
            .flatten()
            .or_else(|| matched.and_then(|gpu| gpu.name.clone()))
            .or_else(|| {
                if vendor == Some(0x1002) {
                    amd_model(root, &path, device?)
                } else {
                    None
                }
            })
            .or_else(|| {
                vendor
                    .zip(device)
                    .and_then(|(v, d)| pci_model(pci_ids.as_deref()?, v, d))
            })
            .or_else(|| {
                vendor
                    .zip(device)
                    .map(|(v, d)| format!("PCI {v:04x}:{d:04x}"))
            });
        // WSL may expose a generic platform device here without a graphics driver.
        let driver = read(path.join("uevent"), 16384)
            .and_then(|s| field(&s, '=', "DRIVER").and_then(label))
            .filter(|s| s != "faux_driver");
        let vk_driver = matched.and_then(|gpu| gpu.driver.as_ref());
        let description = match (driver, vk_driver) {
            (Some(k), Some(v)) => Some(format!("{k} · {v}")),
            (k, v) => k.or_else(|| v.cloned()),
        };
        fill(
            specs,
            &suffix,
            [
                model,
                vendor.map(vendor_name),
                matched.and_then(|gpu| gpu.kind).map(str::to_owned),
                description,
            ],
        );
    }
}

fn fill(specs: &mut Fields, suffix: &str, values: [Option<String>; 4]) {
    for (key, value) in SPEC_KEYS.iter().zip(values) {
        specs.insert(format!("{key}{suffix}"), value.unwrap_or_else(|| NA.into()));
    }
}
