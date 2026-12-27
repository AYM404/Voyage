# GPUBridge hardware readings

Open **My Computer** to see what this machine exposes. An unavailable value can mean that the sensor is missing, offline, inaccessible or returning an invalid value. You can still import benchmarks and use the demos. Keep running Voyage as your normal user.

Readings cover the whole system. Other applications can affect them. A current reading cannot explain what happened during a previous benchmark. A high temperature alone cannot establish that the computer slowed down to cool itself.

## What the inventory shows

- **Processor** comes from Linux `/proc/cpuinfo`. Logical CPUs count distinct online processor IDs. Physical cores count distinct package and core ID pairs when every listed processor reports both. Inside a virtual machine these describe the guest topology. Architecture identifies the running build.
- **System memory** is the usable RAM the kernel reports in `MemTotal`. Hardware and the kernel can reserve some installed memory. A guest may have far less memory than its host. No DIMM layout, memory speed or bandwidth is assumed.
- **Graphics** lists each numbered graphics card found under `/sys/class/drm`. On systems with several cards, match the card number in the specification to the number beside the live readings. A card number conveys no information about which chip the game uses. A display connector is excluded from this count.
- Vendor and device IDs come from [PCI sysfs](https://docs.kernel.org/PCI/sysfs-pci.html). Voyage looks for a device product name, a matching Vulkan name, the exact AMD device and revision in the local `libdrm` database, then a family name in the local [PCI ID list](https://github.com/pciutils/pciutils/blob/master/pci.ids.man). Some families cover multiple products. If no name is available, a PCI identifier can still distinguish devices. The driver field can include both the kernel module and Vulkan driver.
- **Vulkan** uses the optional [Khronos summary command](https://github.com/KhronosGroup/Vulkan-Tools/blob/main/vulkaninfo/vulkaninfo.md). Ubuntu and Kubuntu provide it in `vulkan-tools`. It checks device enumeration. A game may require additional features. A CPU software renderer is indicated separately. Integrated, dedicated and virtual labels come from [physical device properties](https://docs.vulkan.org/refpages/latest/refpages/source/VkPhysicalDeviceProperties.html), matched by both vendor and device IDs. Ambiguous matches remain unavailable. If no DRM card exists, a single Vulkan GPU can supply the graphics description.
- **Operating system** identifies the application platform. Linux distribution and kernel come from `os-release` and `/proc/sys/kernel/osrelease`. Desktop and session use XDG variables with display variables as a fallback. Resolution comes from the current window's monitor when the desktop exposes it. A game's rendering resolution can differ.
- **WSL**, virtual machines and containers get a warning based on kernel and environment markers, [systemd virtualization detection](https://github.com/systemd/systemd/blob/main/man/systemd-detect-virt.xml), CPU flags and firmware identifiers. Hosts can hide virtualization. The general Linux label does not certify bare hardware. Never treat guest readings as native Linux benchmarks.

## How to interpret each sample

| Reading | Meaning and source |
| --- | --- |
| CPU usage | Across all CPUs, take the changes in the first eight aggregate [`/proc/stat` counters](https://docs.kernel.org/filesystems/proc.html). Divide the sum of user, nice, system, IRQ and soft IRQ time by the sum of all eight changes and multiply by 100. Guest ticks already contribute to user and nice. Idle, I/O wait and stolen time only enter the denominator. I/O wait is approximate. The first reading, intervals of at least 15 seconds, decreasing counters and zero elapsed ticks give no percentage. |
| CPU clock (CPU 0) | [CPUFreq](https://docs.kernel.org/admin-guide/pm/cpufreq.html) reports the first logical CPU's scaling frequency in kHz. Divide by 1,000 for MHz. The hardware may run at a different frequency from the requested one. |
| CPU temperature | The first readable [Intel package](https://docs.kernel.org/hwmon/coretemp.html) or [AMD die](https://docs.kernel.org/hwmon/k10temp.html) sensor. The AMD fallback marked **control** is the fan-control temperature, which may include an offset. Temperature inputs are divided by 1,000 to show °C. |
| CPU throttle events | The [Intel package event counter](https://docs.kernel.org/admin-guide/thermal/intel_thermal_throttle.html) for CPU 0, counted since boot. It cannot show which game was running or whether throttling is happening now. |
| RAM used and available | [Linux memory counters](https://docs.kernel.org/filesystems/proc.html) give estimated available RAM before swapping. Used RAM is total usable RAM minus that estimate. |
| Swap used | SwapTotal minus SwapFree. This describes occupied space. It does not give the rate of swapping. |
| Memory pressure | [Pressure stall information](https://docs.kernel.org/accounting/psi.html) from the memory `some avg10` field. This is the recent 10-second average percentage of time that at least one task waited for memory. |
| GPU usage | Driver-reported `gpu_busy_percent`. It measures activity across engines. It cannot by itself establish a rendering bottleneck. |
| GPU memory busy | Driver-reported `mem_busy_percent` measures activity. No memory throughput in GB/s can be derived here. |
| GPU memory used and total | [AMDGPU VRAM counters](https://docs.kernel.org/gpu/amdgpu/driver-misc.html) in bytes. On integrated graphics these may describe a reserved pool. The GPU can also use shared system memory. RAM and VRAM should never be summed. |
| GPU temperature and clock | [AMDGPU hardware monitor](https://docs.kernel.org/gpu/amdgpu/thermal.html) channel 1 in millidegrees Celsius and graphics clock in Hz. Divide by 1,000 and 1,000,000 respectively. |
| GPU or chip power | AMD average power if available, otherwise instantaneous power. Divide microwatts by 1,000,000 for watts. On an integrated AMD chip the reading can include the CPU. |

Memory quantities use GiB. One GiB equals 1,073,741,824 bytes or 1,048,576 Linux memory-counter kB. Small positive values below half the display precision are marked **<0.01 GiB**.

## Scope and checks

New profiles sample every two seconds. Change this in **Settings → Advanced options**. Existing profiles keep their interval. **Pause monitoring** holds the last values for inspection. Leaving My Computer, hiding the window or scrolling GPUBridge fully out of view stops the timer. Resuming establishes a new baseline, so CPU usage needs a second sample. The panel discards late replies from a previous session and retries failed reads. Unsupported text readings are grouped under **Unavailable readings**.

GPUBridge checks each card's runtime status before polling device counters. A suspended or transitioning card is skipped until it resumes. Startup skips the optional Vulkan probe if any card is in that state. Consequently, some model or driver details can remain unavailable until the next launch. A missing runtime status cannot rule out a driver wake-up. Zero VRAM capacity, inconsistent counters and implausibly large clock or power readings are treated as unavailable. Live monitoring is Linux-only.

The desktop runs probes on blocking workers. A sample is a single request, with only the preceding aggregate CPU counters and time retained. There is no sampler daemon. The frontend controls the interval and stops requests when they are unnecessary. No readings require writes to driver or kernel interfaces.

Inventory uses fixed paths and arguments for `/usr/bin/systemd-detect-virt` and `/usr/bin/vulkaninfo --summary`, each wrapped by `/usr/bin/timeout -k 1s 2s` with a 128 KiB output limit. Missing utilities, unsupported formats and failed probes leave the affected information unavailable. Periodic samples never run commands. No imported game data controls a probe.

The primary target is x86-64 Linux with AMDGPU. Support for Intel and NVIDIA focuses on identification.

## AMD graphics limits

On active AMD devices GPUBridge supplements text counters with a bounded read of the kernel's [GPU metrics table](https://docs.kernel.org/gpu/amdgpu/thermal.html#gpu-metrics). It checks the byte count, header and exact [kernel layout](https://github.com/torvalds/linux/blob/master/drivers/gpu/drm/amd/include/kgd_pp_interface.h#L1401-L1696) before decoding little-endian fields. Unexpected sizes, other revisions and unsupported all-ones fields are ignored. A binary read failure leaves the regular text readings available.

| Table revision | Expected bytes | Display |
| --- | ---: | --- |
| 2.1, 2.2, 2.3 | 120, 128, 152 respectively | Presence of chip throttle flags. Individual bit meanings are chip-specific. |
| 2.4 | 168 | Same flags plus graphics power and an average clock fallback. |
| 3.0 | 264 | Graphics thermal and sustained power limit counters, graphics power and an average clock fallback. |

The [SMU 14 driver](https://github.com/torvalds/linux/blob/master/drivers/gpu/drm/amd/pm/swsmu/smu14/smu_v14_0_0_ppt.c#L570-L639) copies [firmware residency counters](https://github.com/torvalds/linux/blob/master/drivers/gpu/drm/amd/pm/swsmu/inc/pmfw_if/smu14_driver_if_v14_0_0.h#L199-L205) in timer ticks. They can increase, wrap or reset. A cumulative total cannot establish current throttling, a duration in seconds or a cause of poor FPS. Graphics power is the filtered graphics reading converted from milliwatts to watts. It can overlap with chip power. Do not add them. Average GPU clock in MHz is shown only when the instantaneous hwmon clock is missing. The binary activity field is deliberately unused because its scaling can vary. None of these live values are attributed to an imported session.

Run `cargo test hardware::` in `src-tauri`. Temporary fixtures cover guest labels, topology, missing sensors, stale counters, units, memory pressure and several cards. A host check exercises the real probe. For physical verification, compare the displayed card number and readings to the corresponding driver files on a native Linux machine during idle and gaming. Record the kernel, driver and unavailable fields. A guest or fixture pass cannot establish sensor accuracy on a real laptop.

## Timed hardware check

The optional 30-second Linux check collects 15 readings in Rust at two-second intervals. It pauses live panel updates and runs even when the game has focus. Returning to the panel resumes normal visible updates after the check unless manually paused. Cancellation takes effect at the next sampling boundary. One check can run at a time.

The check looks at system-wide CPU, busiest logical CPU (up to 256 logical CPUs matched by ID across two snapshots), GPU busy by card and memory pressure. It reports a peak and counts readings at or above 90% CPU, 95% GPU or 5% memory pressure. Each series needs at least 12 valid readings. At least half of the valid readings must reach a threshold to suggest a test for that resource. Readings include other processes. No FPS, frame times or process attribution are inferred. The results are separate from benchmark history and disappear on exit.
