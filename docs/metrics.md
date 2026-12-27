# Record and read a benchmark

A benchmark records how a game runs over a repeatable stretch of play. Use the same scene, resolution, route and power source when testing one change. Skip loading screens unless those are what you want to measure.

## Recording with MangoHud on Linux

1. Install MangoHud for your game environment using [its installation guide](https://github.com/flightlessmango/MangoHud#installation---pre-packaged-binaries). In your file manager, make an empty folder for logs and copy its full path.
2. In the [MangoHud configuration](https://github.com/flightlessmango/MangoHud#hud-configuration), set `output_folder` to that writable folder and `log_interval` to zero for per-frame logging. For a typical desktop installation, the user configuration file is `~/.config/MangoHud/MangoHud.conf`. A game-specific configuration may take priority. A sandboxed game needs access to the output folder.

   Example lines using a fictional path

   ```ini
   output_folder=/home/player/Benchmarks
   log_interval=0
   ```

3. Start the game with MangoHud enabled. In an ordinary Linux Steam installation, the [launch option](https://github.com/flightlessmango/MangoHud#normal-usage) is `mangohud %command%`. Save any previous options to restore later.
4. After warming up the game, press **Left Shift + F2** to start [logging](https://github.com/flightlessmango/MangoHud#fps-logging). Play a repeatable route for at least 30 seconds and press the keys again. Bindings can be customized.
5. In Voyage, import the timestamped game CSV from your output folder. Leave the separate `_summary.csv` there. Confirm per-frame timing only if you know every frame was recorded, such as with the zero interval above. If unsure, use sampled mode.

## Supported input

The [MangoHud v0.7.2 writer](https://github.com/flightlessmango/MangoHud/blob/v0.7.2/src/logging.cpp#L166-L203) and the [upstream writer](https://github.com/flightlessmango/MangoHud/blob/master/src/logging.cpp#L169-L210) define the formats used here. Both a two-line system preamble and the optional v1 versioned preamble are recognized. For the exact seven-column system header, Voyage reads a CPU and GPU pair, kernel and driver into local recording details. Unrecognized layouts, shifted rows and unsafe or unavailable values leave those fields blank. OS, RAM and scheduler fields from this preamble are discarded. Nonblank manual entries override matching fields in the entire batch. Check the values under Technical details before comparing computers. The raw header alone also works. The [overlay](https://github.com/flightlessmango/MangoHud/blob/master/src/overlay.cpp#L222-L287) supplies times in milliseconds. The [logger](https://github.com/flightlessmango/MangoHud/blob/master/src/logging.cpp#L310-L368) can write the same fields at periodic intervals.

Use UTF-8 comma-separated text with one record per line. Limits are 16 MiB, 300,000 measurements, 300,010 physical lines including blanks and metadata, and 8,192 characters per line. Empty lines are ignored. Numbers use a decimal point, optionally with a decimal exponent. Duplicate columns, unexpected fields, broken quotes, missing primary readings and malformed numbers cause an error. Use a single raw capture per file.

| Column | Meaning |
| --- | --- |
| `fps` | Frame rate from 0 to 1,000,000. At least one of FPS and frame time is required. |
| `frametime`, `frame_time`, or either with `_ms` | Milliseconds per frame from 0.001 to 3,600,000. If both readings exist, their product must be within 10% of 1,000 to allow rounding. |
| `elapsed` | MangoHud elapsed nanoseconds, whole numbers only. |
| `elapsed_ns`, `elapsed_ms`, `elapsed_s`, or `timestamp` with the same suffixes | Optional alternative time column. Use only one. Values must be nonnegative, strictly increasing and within JavaScript's safe numeric range. |

Headings ignore case and accept common spaces or bracketed units such as `Frame Time (ms)`. Ordinary MangoHud captures with unknown new fields require an importer update. The fixtures in this repository reproduce the documented layouts with synthetic values. **Demo data — not measured on your computer.**

## Performance calculations

All calculations use the full capture. The chart keeps at most 600 points, preserving both ends and the lowest and highest FPS in each consecutive group. A line joining points does not imply additional measurements.

### Sampled mode

Use sampled mode by default or whenever frame times are absent. For a confirmed per-frame capture with timestamps, check the total timestamp span against the sum of frame times after the first. A difference greater than the larger of 2 ms and 10% of that sum triggers sampled mode. Also check successive blocks, ending each when its frame times add up to at least one second. A timestamp difference of more than 20% of that block's time triggers sampled mode even if errors elsewhere cancel out. Any shorter final block still contributes to the overall check. These conservative checks can catch timing inconsistencies but cannot prove every frame was logged.

For samples, the average is the arithmetic mean of FPS readings, with equal weight per row. If only sampled frame times exist, each reading is converted using `1000 / milliseconds`. The result describes the samples. Pauses between samples can be missed. The chart starts at zero elapsed seconds when timestamps exist and otherwise uses one-based sample numbers. Duration is the last timestamp minus the first in seconds when at least two are available. No per-frame statistics are inferred.

### Confirmed frame captures

For N frame times in milliseconds, let T be their sum. The chart places each frame at its cumulative end time in seconds and uses `1000 / frame time` for instantaneous FPS.

| Measurement | Calculation |
| --- | --- |
| Duration | T / 1000 seconds |
| Average FPS | 1000 × N / T |
| Average frame time | T / N milliseconds |
| Minimum, maximum and median FPS | Smallest, largest and middle instantaneous FPS. In sampled mode use the recorded sample rates instead. Every median here averages both middle values for even counts. |
| Median frame time | Middle value of the sorted frame times |
| 95th and 99th percentile frame times | In ascending order, the one-based rank is N × 0.95 or N × 0.99 rounded up. These require 20 and 100 frames respectively. |
| 1% and 0.1% low FPS | Select the longest N / 100 or N / 1000 frame times, rounding the count up. Divide 1000 by their mean time. Require at least 100 and 1,000 frames respectively. |
| Frame time variation | Population standard deviation in ms. Take the square root of the mean squared difference from the mean frame time. |
| Frame time spikes | Count consecutive runs of frames strictly longer than the chosen threshold, initially 50 ms. For example, 55, 70, 50 and 60 ms count as two events. These events flag possible visible pauses. |
| Spikes per minute | Spike count × 60 / duration in seconds. Short recordings can make this rate volatile. |
| Over target time | 100 × number of frames strictly longer than 1000 / target FPS milliseconds, divided by N. Omitted if there is no target. |

The minimum counts allow one observation in the relevant tail. A low value based on one slow frame is sensitive to chance. Repeating the route gives stronger evidence. Other utilities may use different definitions.

## Hardware readings

Each value is the arithmetic mean over usable rows of that column. A sensor can update more slowly than the game and repeat across frames. The means describe the logged rows and are not time-weighted. Blank, `NA`, `N/A` and `--` sensor fields are unavailable. Zero temperature, power, clock, RAM used and VRAM used are treated conservatively as unavailable. Other explicit zeros, including swap and load, are retained. Some drivers use zeros for unsupported readings. A sensor with less than 80% coverage is omitted to limit the influence of sparse readings.

| MangoHud field | Mean reported |
| --- | --- |
| `cpu_load`, `gpu_load` | Processor and graphics utilization in percent |
| `cpu_temp`, `gpu_temp` | Processor and graphics temperature in °C |
| `cpu_power`, `gpu_power` | Processor and graphics power in watts |
| `cpu_mhz`, `gpu_core_clock` | Processor and graphics core clocks in MHz |
| `ram_used`, `swap_used`, `gpu_vram_used` | System memory, swap and graphics memory in GiB. See [memory accounting](https://github.com/flightlessmango/MangoHud/blob/master/src/memory.cpp) and [AMDGPU readings](https://github.com/flightlessmango/MangoHud/blob/master/src/amdgpu.cpp#L418-L430). |

The importer accepts and validates `gpu_mem_clock` and `process_rss` without reporting them. Percentages must be within 0–100. Other sensors require nonnegative readings and have broad sanity limits of 200 °C, 10,000 W, 20,000 MHz (100,000 MHz for memory clocks) and 1,048,576 GiB.

Optional **Voyage extensions** for independently augmented logs use the same averaging rule. Standard MangoHud logs do not supply these fields.

| Field | Reading |
| --- | --- |
| `memory_psi_some_pct` | Percent of time at least one task stalled for memory |
| `ram_available_gib` | Available system RAM in GiB |
| `thermal_throttle_pct`, `power_throttle_pct` | Percent of time a thermal or power limit was active |
| `busiest_core_pct` | Highest core utilization in each reading |
| `background_cpu_pct` | Percent of CPU capacity consumed by background activity |

## Sampled FPS below target

With a target selected, Voyage counts the share of samples below that target and the longest consecutive sequence before chart reduction. A sequence counts readings, regardless of time gaps. It cannot measure the length of a pause. For GPU statistics within that subset, at least 10 rows and at least 80% of the subset must contain GPU usage. Reported GPU load can lag FPS or repeat. Voyage never fills gaps with current sensor values. Different targets suppress these metrics in comparisons.
