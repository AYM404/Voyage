# How Voyage chooses its advice

The worker reads one recording at a time. It never changes the game. A finding pairs an observation with one experiment, a drawback, a way to undo the change and a check to run afterward. Keep the scene, route, runtime, power source and duration consistent. Repeat each setup several times. One favorable run can be a coincidence.

## Reading confidence

* **Confirmed measurement** describes a value or pattern in this file. It says nothing about sensor calibration or the cause of a slowdown.
* **Strong evidence** describes an explicit sign of resource pressure on the system. The affected process may be unrelated to the game.
* **Possible** introduces a hypothesis worth checking.
* **Insufficient information** asks for missing evidence before recommending a change.

## Decision rules

The thresholds below are project heuristics for choosing experiments. They are neither hardware specifications nor statistical significance tests. All sensor values are averages over recorded rows, so a sensor that updates slowly may contribute the same value many times. The importer omits sensors below 80% coverage. No rule infers that two events occurred at the same instant.

Require positive average FPS and at least 120 individual frames or 10 periodic samples. When duration is available, require at least five seconds. For smoothness goals, periodic samples trigger a request for individual frames. A known target is missed by a substantial margin when the average is below 97% of the target. Smaller deficits are reported as close to target. Only an average at or above target qualifies as meeting it.

| Observation | Trigger and interpretation |
| --- | --- |
| Spikes | At least one stretch of consecutive frames above the selected spike threshold. Check whether pauses repeat before guessing why. |
| Uneven delivery | No detected spike and the 95th percentile frame time is at least 1.5 times the median. Test a sustainable limit. |
| Thermal or power limits | A direct limit indicator averages above zero. Neither degrees nor watts alone establish throttling. |
| Memory | At least 5% average [Linux memory PSI “some”](https://docs.kernel.org/accounting/psi.html) indicates system-wide waiting. Below that or without PSI, require both less than 1 GiB available RAM and at least 2 GiB occupied swap for a tentative finding. Occupied swap cannot measure current paging activity. |
| Graphics | Substantial FPS shortfall and at least 95% GPU usage in 70% or more of matched below-target samples. If this subset is unavailable, use a whole-log GPU average of at least 95%. Test a single reduction in drawing work. |
| CPU | Substantial shortfall, graphics use at most 75% and the busiest core reading averaging at least 90%. The busiest core may change. Aggregate CPU load alone never qualifies. |
| Cap or vertical sync | Same shortfall and graphics headroom as CPU, without the busy-core signal. Require 10 seconds, an FPS range no wider than 2% of the average, and an average within 1% of 30, 40, 45, 60, 75, 90, 120 or 144 FPS. Check the game menu. [ArchWiki describes sync-related FPS limits](https://wiki.archlinux.org/title/Steam/Troubleshooting_). |
| Background contention | At least 20% directly measured background CPU use alongside substantial shortfall, spikes or uneven delivery. |

The extra CSV fields `memory_psi_some_pct`, `ram_available_gib`, `thermal_throttle_pct`, `power_throttle_pct`, `busiest_core_pct` and `background_cpu_pct` require an augmented log. Ordinary MangoHud files may lack them. Hardware text supplied for the recording only adds [shared-memory context](https://www.amd.com/en/resources/support-articles/faqs/Pa-280.html) when it explicitly mentions integrated graphics. A snapshot of the importing computer cannot establish which device ran the game.

### Priority

The list stops at three. Increasing FPS prioritizes direct limits, memory evidence, a workload hypothesis, background contention and finally frame timing. Smoothness, balance and understanding goals move timing to the front. With an unexplained substantial shortfall, Voyage suggests a reversible test using the game profile or rendering resolution. A measured deficit does not establish a bottleneck. If the average changes by less than 3%, restore lost image quality and try a separate test. This threshold is a practical rule of thumb.

Battery and heat goals focus on direct limits and a [frame-cap experiment](https://www.nvidia.com/en-us/geforce/news/nvidia-geforce-ces-2020-game-ready-driver/). A power experiment needs positive GPU watts. A temperature experiment needs a CPU or GPU temperature. If missing, measurement guidance comes first. GPU watts alone cannot predict battery life.

## Recommended settings

Every report shows a proposed manual test or an instruction to keep current values. The recommendation is calculated from the stored analysis when opened or exported. Only the user can identify the option used in the game. Unknown values remain unknown. The value selector records common values for comparison and does not enumerate a game's supported options.

- For Need for Speed Heat, try ten percentage points less Resolution Scale with a floor of 75%. At or below that floor, keep the existing value. When unknown, the example assumes 100% only conditionally. A separate Shadow Quality test is appropriate only after restoring the scale and checking any FPS cap.
- Cyberpunk 2077 uses Volumetric Fog Resolution. Red Dead Redemption 2 uses Reflection Quality. Try a single lower level if available. The example of Medium assumes the current value is High. At Low the advice preserves quality. Other games use a generic resolution test.
- For quality experiments keep the same scene, compare three independent runs per setting and restore the original if the gain is under 3% or visual quality suffers. The suggestions are trial values, never measurements of an optimum.
- Smoothness checks require frame timing. For a frame cap experiment, try the lower of the target and a five-FPS step below the average. Avoid suggesting a cap below 20 FPS. Energy and temperature changes require separate measurements.
- For a comparison, record the value in both reports. Different values within a repeat group invalidate that group. A difference across groups is flagged. Other changed conditions prevent isolating the effect of one setting.

## Game profiles

Profiles document PC menu options from published sources reviewed on 2026-12-27. Voyage has not tested these games. Versions, drivers and compatibility layers may change the options. All suggestions depend on finding the option in your installed version. Upscaling entries are a partial inventory and an empty array means unverified. APIs refer to the PC game before any runtime translation.

* **Cyberpunk 2077** uses Volumetric Fog Resolution from [Tom’s Hardware testing](https://www.tomshardware.com/news/cyberpunk-2077-pc-benchmarks-settings-performance-analysis). [CD Projekt Red’s update notes](https://www.cyberpunk.net/en/news/51674/update-2-3-patch-notes) document upscalers and [Steam](https://store.steampowered.com/app/1091500/Cyberpunk_2077/) lists DirectX 12.
* **Red Dead Redemption 2** uses Reflection Quality from [Shacknews](https://www.shacknews.com/article/115067/red-dead-redemption-2-pc-graphics-settings-guide). [ComputerBase](https://www.computerbase.de/artikel/gaming/red-dead-redemption-2-benchmark-test.69815/seite-2) compares both graphics APIs and [NVIDIA](https://www.nvidia.com/en-us/geforce/news/red-dead-redemption-2-nvidia-dlss-upgrade-out-now/) documents DLSS.
* **Need for Speed Heat** uses Resolution Scale from the [GhostArrow settings table](https://www.ghostarrow.com/need-for-speed-heat-fps-boost-guide). [DSOGaming](https://www.dsogaming.com/pc-performance-analyses/need-for-speed-heat-pc-performance-analysis/) examines graphics settings and [Steam](https://store.steampowered.com/app/1222680/Need_for_Speed_Heat/) lists DirectX 11.

To add a profile, copy a JSON file in `profiles/`, use a unique name and aliases, cite the evidence and update the version and review date. Choose an experiment where lowering one step is meaningful. Rebuild to bundle it offline. Matching ignores case, surrounding or repeated whitespace and trademark symbols. Other titles, including native Linux and Windows games on Linux, get a conditional rendering-resolution experiment.
