# Voyage progress

## GitHub project overview

Added a repository description, dashboard and Linux hardware screenshots, and two animated walkthroughs to the README. The dashboard and comparison use the built-in demo. The settings example uses a synthetic CSV. The Linux screenshot shows a WSL guest check. No installer changes.

## GitHub distribution

The owner authorized publication of Voyage 0.1.0 to AYM404/Voyage. The first release uses the locally tested unsigned builds described below. GitHub Actions checks are separate. The draft job leaves an existing release untouched. Earlier entries describe the state at the time of testing.

## Phase 7 · Recommended settings and measured comparisons · December 27, 2026

The new Recommended settings panel appears below the FPS summary when opening an existing report or importing a recording. It distinguishes a proposed manual test from the value actually used. The value is optional and saved with the run in schema 1. A preset such as Low cannot identify the resolution scale. Voyage does not read or change game configuration files.

- For a below-target Need for Speed Heat recording, a 100% starting scale suggests a 90% trial. A separate Shadow Quality test is conditional on the current level. At or below 75% scale the plan avoids further reductions. Cyberpunk 2077 uses Volumetric Fog Resolution and Red Dead Redemption 2 uses Reflection Quality. Other games retain generic advice.
- Compare shows recorded settings beside their group FPS averages. Inconsistent values within repeats invalidate a verdict. A synthetic 54.74 to 55 FPS comparison showed no clear winner. Trials are heuristics, not measured optima. No native gameplay result or FPS gain was verified.
- All 111 frontend tests (109 before packaging and two additional guard cases during packaging) and 19 Rust tests per platform passed. TypeScript, ESLint, rustfmt and Clippy passed. The production build and offline HTML passed Edge integration checks. A narrow-window chart overflow during resizing was addressed. Inspected the settings panel at desktop and narrow widths. Verified saved options after reload for all three profiles and checked HTML, CSV and JSON exports. Vite still flagged the approximately 728 kB main bundle.
- Rebuilt the unsigned local 0.1.0 packages. The automatic linuxdeploy step failed during AppImage bundling. Packaged the generated Voyage.AppDir with the cached appimagetool and local runtime. AppStream metadata was missing. Both extracted Debian and extraction-mode AppImage passed launch, keyboard onboarding and SQLite persistence in WSL 2 with Xvfb. Viewed the 100% → 90% recommendation in the Debian app using a synthetic saved report in a disposable profile. Verified SHA-256 for all seven assets in release and staging. Native Linux installation, FUSE, physical GPU validation and hosted CI remain open.
- The cross-built Windows x64 installer passed silent installation, rendered setup and removal with WebView2 present. Normal Windows use remains analysis-only. Nothing was published.

---

## Phase 7 · Independent Linux checks and below-target analysis · December 27, 2026

Rebuilt unsigned Voyage 0.1.0 for Linux amd64 (AppImage and Debian), Windows x64 (NSIS) and offline HTML. The old FrameBridge packages and HTML were archived as backups outside release/. Local verification now rejects extra files. All seven checksums matched the combined and platform staging directories. No push, tag, draft or publication.

### Changes for players

- My Computer now offers a cancellable 30-second check without MangoHud. A Rust worker collects 15 system snapshots including the busiest logical CPU, GPU usage per reporting card and memory pressure. Live polling pauses during the check. Results show coverage, peaks, high-reading counts and suggested tests. This check does not capture FPS, change settings or attach current sensors to imported files.
- GPUBridge skips zero power and implausibly low clock values when looking for fallback sensors. CPU deltas match logical IDs and ignore counter resets. WSL uses WebKit software rendering by default when WSL_DISTRO_NAME is present and WEBKIT_DISABLE_COMPOSITING_MODE is unset. Native Linux rendering defaults are unchanged.
- Periodic logs now show the below-target share, longest sequence and GPU behavior on matched slow samples. Missing sensor messages name each field and count. An unexplained FPS deficit prompts a reversible experiment. Small comparison changes include a follow-up. Uncompleted generic “More evidence needed” advice refreshes on load. Reimport the raw CSV for new row-level metrics.
- Synthetic Need for Speed Heat tests exercised 54.74 FPS and 79.79% GPU load against a 60 FPS target, the Resolution Scale experiment and missing power readings. A separate test caught saturation during slow samples hidden by 80% overall GPU usage. No original gameplay CSV was available. No FPS gain has been measured.

### Verification

- 105 frontend tests passed, including two regression tests added after bundling for old history and target mismatch. Both production and offline Edge workflows passed, including navigation and cancellation during a simulated check. TypeScript, lint, production build, rustfmt, Clippy for Linux and Windows GNU and actionlint passed. The minified main JavaScript bundle still triggers a size warning at about 722 kB.
- All 19 Rust tests passed on Linux and on Windows. The standalone Windows test executable needed its matching WebView2Loader.dll beside it. The rebuilt Windows installer passed silent install, rendered setup and uninstall with WebView2 already present. The empty test profile was retained.
- On Ubuntu 26.04 WSL 2 with Xvfb, the extracted Debian program and extraction-mode AppImage passed keyboard setup and SQLite checks. The Debian executable completed real timed checks with CPU and memory data. GPU load correctly showed zero valid readings out of 15. Mesa could not access direct rendering.

### Overhead measurements

Voyage plus WebKit web and network processes on Xvfb at 1280 × 850, two-second interval. CPU percentages refer to one logical CPU. PSS is proportional memory at sample end. The first run overlapped packaging. The repeat ran after compilation.

| View | First CPU | Repeat CPU | First PSS | Repeat PSS |
| --- | ---: | ---: | ---: | ---: |
| Live panel visible, 30 s | 2.70% | 1.50% | 316.9 MiB | 292.7 MiB |
| Timed check visible, 25 s within the check | 1.68% | 2.24% | 315.3 MiB | 293.7 MiB |
| Timed check with X11 window hidden, 22 s | 0.14% | — | 288.6 MiB | — |

The X11 test unmapped the window during sampling and restored it before the result appeared. The completed check showed 15 readings each for CPU, busiest logical CPU and memory pressure. This simulated background use without a game.

The previous live repeat measured 9.37% and 581.9 MiB. Both new live measurements were lower in this guest. The timed check did not consistently cost less than the visible panel. Validate on native Ubuntu and Kubuntu with a physical AMD GPU, real game logs and long sessions. Clean system installation, FUSE mounting, accessibility, Windows upgrades, hosted CI and licensing review remain open ahead of January 8 review and January 9, 2027 submission.

---

## Phase 7 · GPUBridge and analysis verification · December 27, 2026

Rebuilt the unsigned local 0.1.0 Windows x64 setup EXE, Linux amd64 Debian package, AppImage and offline HTML. Kept the existing unpublished version and storage schema. No tag, push, draft or publication was made.

### Changes

- GPUBridge now reads selected [AMD GPU metrics](docs/hardware.md) when an active card exposes an exact supported binary layout. Revisions 2.1 through 2.4 provide throttle flags. Revision 3.0 exposes cumulative thermal and sustained power limit counters. Revisions 2.4 and 3.0 can supply graphics power and a fallback average clock. Checked Linux header sizes and field offsets independently against the x86-64 layout. Real AMD readings remain unverified.
- My Computer puts live values first and groups unavailable readings. Users can pause and resume monitoring. Fully scrolling the panel out of view also stops sampling. Returning starts a fresh CPU baseline. The panel rejects delayed replies and retries failed reads. Sleeping cards show a waiting message.
- A timing check now catches timestamp drift that cancels out over a whole recording. Suspect captures retain sampled FPS without unsupported per-frame lows or spikes. Reports now retain numbered graphics models on multi-GPU import machines subject to the same redaction rules.

### Checks on the rebuilt files

- All 100 Vitest tests and all 17 Rust tests on each of Linux and Windows passed. TypeScript, ESLint, rustfmt, Linux and Windows GNU Clippy, Vite and Tauri passed. Vite still warns about the approximately 706 kB minified JavaScript bundle. The 300,000-frame synthetic Node benchmark took a median 574 ms over five measured runs.
- Edge passed the production and single-file workflows. Controlled IPC responses verified manual pause, scrolling, hidden windows, stale reply rejection, retry, re-entry and Windows analysis-only messaging.
- On Windows with WebView2 already present, the cross-built NSIS package installed and launched. Windows UI Automation found the rendered Skip setup control. Uninstall removed the app, registration and shortcuts. The earlier empty test database still had zero rows and the same SHA-256.
- The extracted Debian app and extraction-mode AppImage passed keyboard setup and SQLite checks under Ubuntu 26.04 WSL 2 with Xvfb. A GTK picker import in the Debian app stored 75 FPS and the expected recording hardware. Mesa reported unavailable direct rendering and GTK logged event warnings during the automation. The staged and local checksums for all seven assets matched. actionlint passed. No GitHub-hosted jobs were run.

### Monitoring measurements

Two passes used a 1280×850 virtual display, a two-second refresh interval and 30-second samples of Voyage plus the WebKit web and network processes. CPU is a percentage of one logical core. PSS is proportional memory at sample end.

| View | First CPU | Repeat CPU | First PSS | Repeat PSS |
| --- | ---: | ---: | ---: | ---: |
| Live readings visible | 9.66% | 9.37% | 574.8 MiB | 581.9 MiB |
| Paused | 6.47% | 0.07% | 463.0 MiB | 493.3 MiB |
| Live panel scrolled out of view | 0.10% | 0.10% | 497.7 MiB | 601.4 MiB |
| Home | 0.07% | — | 500.0 MiB | — |

The first pause sample began four seconds after clicking. The repeat allowed 15 seconds and moved the pointer off the control. Live CPU remained above the previous 8.50% observation. The WebKit web process accounted for 8.80 percentage points of the 9.37% repeat. These measurements do not establish native performance or a reduction in active sampling cost.

One additional WSL/Xvfb run with `WEBKIT_DISABLE_COMPOSITING_MODE=1` measured 1.77% CPU and 179.9 MiB PSS with readings visible. Direct rendering was unavailable in this environment. The setting applied to that run only. Desktop defaults are unchanged.

Next, validate AMD counters and overhead during real gameplay on the reference laptop. Clean Ubuntu and Kubuntu installation, FUSE mounting, Windows interactive installation and upgrades, hosted CI and accessibility checks remain open. January 8 is the internal review date ahead of the January 9, 2027 submission.

---

## Phase 7 · Voyage 0.1.0 packaging and GPUBridge · December 27, 2026

Voyage is the new name for FrameBridge. The Tauri, Rust, SQLite and React architecture is unchanged. New desktop profiles use org.voyage.desktop. If only the legacy SQLite file exists Voyage uses it in place. The browser storage key is retained. A different HTML file path may have separate browser storage. The old local builds are outside the new release manifest.

### Distribution

- Built unsigned Voyage 0.1.0 x64 packages in release/ and staged the complete set in artifacts/combined. [Installation instructions](INSTALL.md) cover the Windows setup EXE, Linux Debian package, AppImage and optional browser file. The README download button targets AYM404/Voyage. There is no remote configured in this checkout. No tag, draft or publication was created.
- The [GitHub Actions workflow](.github/workflows/check.yml) builds on Ubuntu 24.04 and Windows Server 2022 after checks on each platform. It verifies both package sets before a version-matched tag push can create an unpublished draft. Publication is a separate owner decision. The workflow passed actionlint 1.7.12. The jobs have not run on GitHub.
- Ran the staging scripts against the local Linux and Windows outputs. The seven assets passed independent SHA-256 verification and the staged and local manifests matched. Version mismatch, incomplete packages, invalid headers, unexpected files and known checksum cases are covered by automated tests.

### Verified locally

- 97 Vitest tests passed, including distribution tests. TypeScript, ESLint, production Vite, offline build, rustfmt, Clippy for Linux and the Windows GNU target and 14 Rust tests passed. The same 14 tests compiled for Windows GNU and ran successfully on Windows. Both Edge workflows passed with the Voyage branding, Windows availability message, sampling pause and resume checks, imports, comparison, export, temporary recovery and narrow layouts. Vite still warns about the 704 kB minified bundle.
- The Windows installer was cross-built with MinGW and NSIS in an isolated Ubuntu build directory. On Windows with WebView2 already installed, the owner-approved silent per-user install launched Voyage and initialized SQLite. The uninstaller removed the executable, shortcuts and uninstall registration. No Voyage process remained. The test profile retained its empty database. Interactive wizard behavior, WebView2 download, upgrades and the GitHub MSVC build still require checks.
- Ubuntu 26.04 WSL 2 and Xvfb launched the extracted Debian executable and the AppImage in extraction mode. Each passed keyboard setup and persisted preferences with empty history. The Debian executable imported the periodic fixture through the GTK picker. SQLite contained the expected 75 FPS and recording hardware. Mesa reported unavailable direct rendering and GTK logged an event warning. These checks do not cover system package installation or FUSE mounting.

### GPUBridge and performance

The new fixtures reproduced stale 99% GPU usage on a sleeping card and false zero VRAM capacity. The sampler skips sleeping and transitioning devices, resumes after wake and rejects invalid VRAM, clock and power readings. The optional Vulkan probe is skipped when a card is suspended. Visibility changes discard stale replies and restart the CPU baseline. New profiles default to two seconds without changing existing preferences.

On WSL 2 with Xvfb at 1280×850 the process tree used 8.50% of one logical CPU and 561.8 MiB PSS during a 30-second sample with readings visible. The prior one-second default measured 16.00% and 575.2 MiB on the same display setup. Home measured 0.07% and 478.6 MiB on the new build. These are separate observations at different refresh intervals. Native monitoring overhead, actual AMD GPU telemetry and performance during gameplay remain unverified.

### Before submission

Run the hosted workflow when a remote is available and authorized. Complete the clean desktop, real recording, accessibility, hardware and licensing checks in [TESTING.md](TESTING.md) and [ROADMAP.md](ROADMAP.md) for January 8 review. The submission deadline is January 9, 2027. Keep releases unpublished without explicit permission.

---

The following entries describe the earlier FrameBridge builds.
## Phase 7 · Reliability and integration follow-up · December 27, 2026

The local 0.1.0 packages and standalone HTML were rebuilt. No version, database schema or runtime dependency changed. Nothing was published.

- Comparisons use the same minimum evidence as diagnostics. Short logs still show values. They cannot produce a directional verdict or run intervals. Repeats differing in duration by more than 20% within a group need a better match. Between-group differences remain visible as warnings.
- New MangoHud imports read CPU and GPU together, kernel and driver from recognized system rows. Manual entries override the file per field. The recording details stay separate from the import device and are omitted from exports. Existing history is unchanged. Batch failures identify the file by position and save no partial results.
- Both storage paths check nested analysis data, settings and comparison references on read. If opening fails, Retry or Continue without saving preserves the original workspace. Export work from a temporary session before closing or reloading. This fallback does not repair a damaged database.
- The analysis engine sorts typed copies and reuses its per-frame arrays. My Computer cancels the polling timer when hidden and refreshes on return.

### Checks on this build

- 95 Vitest and 11 Rust tests passed. TypeScript, ESLint, rustfmt, Clippy, Vite and the Tauri release build passed. Vite still warns about a 704 kB minified JS bundle. Both Edge workflows passed, including invalid batch rollback, recording details, driver warnings, export privacy, recovery and simulated desktop sampling. See [TESTING.md](TESTING.md).
- Tauri produced both packages with the cached verified runtime supplied via `LDAI_RUNTIME_FILE`. All three hashes in release/SHA256SUMS passed. Under Ubuntu 26.04 WSL 2 and Xvfb the extracted AppImage demo left zero synthetic runs in SQLite. A first .deb smoke script ran before extraction completed and failed. A fresh isolated rerun opened the GTK picker and verified the synthetic periodic fixture's 75 FPS average and three recording fields in SQLite. Relaunch displayed the saved result. Mesa reported unavailable acceleration, GTK logged an event warning during automation and the AppImage reported a missing GStreamer appsink.
- On Windows Node 26, identical 300,000-frame synthetic inputs took a median 668 ms before and 577 ms after the engine change, each over five runs following one warm-up. A separate rerun of scripts/import-benchmark.mjs measured 586 ms. This measures parsing and analysis only.

- The .deb executable also opened an isolated SQLite workspace containing missing comparison IDs. Keyboard navigation selected Continue without saving. The demo worked with both temporary and synthetic labels. The original SQLite file's SHA-256 hash was unchanged after exit.

### Desktop resource measurements

The extracted .deb executable ran under WSL 2 and Xvfb at 1280×850 without direct rendering. A short 10-second sample initially showed 21.49% of one CPU on My Computer. For the follow-up, scripts/measure-linux.py measured the parent and both WebKit processes over 30 seconds per view, first with live values visible at a one-second interval and then on Home. PSS is proportional memory at the end of each interval.

| Display configuration | View | CPU, one logical core | PSS |
| --- | --- | ---: | ---: |
| Default | My Computer | 16.00% | 575.2 MiB |
| Default | Home | 0.07% | 465.8 MiB |
| WebKit compositing disabled for one launch | My Computer | 3.17% | 257.7 MiB |
| WebKit compositing disabled for one launch | Home | 0.03% | 259.1 MiB |

The WebKit web process alone used 15.06% of one core during default live monitoring. The [virtual display option](BUILD.md) is opt-in. Single observations on WSL cannot establish native overhead, long-run memory behavior or performance during gameplay.

Native gaming, clean installations, AMD sensor validation and accessibility on Ubuntu and Kubuntu remain open for the January 8 internal review ahead of January 9 submission.

## Previous milestone · Release candidate verification · December 27, 2026

All seven implementation areas now have working code. The next milestone is native hardware validation.

1. React, Vite, Tauri 2, Rust and six views are connected. No account or network is needed at runtime.
2. MangoHud raw and v1 CSV import, bounded parsing, sampled and per-frame analysis, statistical definitions and fixtures are in place.
3. GPUBridge reads Linux inventory and available sensors. WSL and virtual machines have guest warnings. Synthetic hardware tests and a WSL smoke test passed.
4. Evidence-based advice, reversible experiments, seven goals and three versioned profiles are implemented. Profiles are based on published sources. No reference game was run.
5. SQLite schema 1, saved reports and comparisons, independent-run intervals, change warnings and repeated regression checks work. Storage rejects demo data and stale saves.
6. Guided setup, interactive plots, history, settings and seven isolated synthetic scenarios run in both editions.
7. HTML, CSV and JSON export, local Linux packages and a standalone HTML edition were built. GitHub Actions is configured but has not run. No remote repository or release was published.

The initial suite on Windows and Ubuntu 26.04 WSL 2 included 81 Vitest tests and 11 Rust tests, all passing. TypeScript, ESLint, rustfmt, Clippy, Vite and Tauri release builds passed.

### Initial integration checks

- Fixed default comparison direction from the result screen. Both entry points now prefer a distinct recording of the same game and capture type. Earlier dates go on the left. The most recent import is the new run for same-day ties. Review both selections when importing a batch.
- Fixed a WSL virtual device label that appeared as a graphics driver. Added a fixture and verified the fallback. Multiple windows cannot silently replace newer desktop history with an older snapshot.
- The production preview and standalone file both passed the full Edge workflow. This includes a six-file per-frame batch, two groups of three, run intervals, a saved comparison after reload, all three export formats, cancel and confirm deletion, reopening and skipping setup, keyboard focus and narrow windows.
- Launched the AppImage in extraction mode and checked its temporary SQLite workspace after exploring the demo. Preferences were persisted and no synthetic runs were stored. The executable extracted from the .deb opened a GTK picker, imported the synthetic periodic fixture, saved the expected 75 FPS average, and exported a labeled demo HTML file in a separate session. Early test automation failed on startup timing and GTK path completion. Reruns with the corrected input passed.
- In WSL with Xvfb, Mesa reported missing direct rendering and the AppImage logged a missing GStreamer appsink. The tested workflows worked without media playback. An isolated parent process RSS observation during export was approximately 194 MiB, excluding WebKit workers and the display. This is neither total memory nor an idle benchmark. A Windows Node 26 synthetic load check processed 300,000 frames in about 717 ms in a single run. These measurements do not establish performance targets.

### Initial release files and open checks

The release folder contains the Linux amd64 .deb and AppImage, a standalone browser edition, frontend notices and SHA256SUMS. All three artifact hashes were verified. Tauri built both packages in the first successful bundle pass. After the comparison and WSL corrections, the Tauri build produced the updated .deb and AppDir, then stalled fetching the AppImage runtime again. The updated AppDir was packaged with appimagetool using the runtime from the previous working build. The redundant download was stopped. The updated .deb executable passed the GTK file import and SQLite check and correctly showed WSL guest CPU and RAM values with unavailable GPU readings.

Native validation remains outstanding on Ubuntu and Kubuntu with the reference AMD laptop, real gameplay recordings, clean package installation and independent monitoring overhead measurements. Windows has the offline browser edition only. The next task is the native acceptance checklist in TESTING.md before January 8 internal release review.
