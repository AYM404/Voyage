# Verification

Run on a clean checkout after npm ci and installing the [build prerequisites](BUILD.md).

```sh
npm run offline
npm test
npm run lint
npx playwright install --with-deps chromium
npm run e2e
node tests/browser.mjs --offline
cd src-tauri
cargo fmt --check
cargo test --locked
cargo clippy --locked --all-targets -- -D warnings
```

On Windows the browser runner uses installed Edge. Omit the Chromium installation step there. Tests use a temporary profile, a loopback preview and synthetic inputs. Check .test/ for screenshots. The frontend tests exercise setup, keyboard focus, six views, malformed input, file picker input, dropping a file, sample-only limitations, recommendations, saving and downloading a report, theme selection, comparison, deletion and reloading. The viewport checks cover 1366×768 and widths 1920, 1600, 1024, 768, 390 and 320. They are smoke checks and do not certify screen-reader compatibility.

Rust tests exercise synthetic /proc and /sys trees, missing files, multiple GPUs, guest identification, unavailable readings, counter deltas, one host snapshot, atomic persistence, demo rejection and stale writes. Vitest covers both CSV layouts, malformed inputs, sensor coverage, units, percentiles, spikes, advice, uncertainty, duplicate runs, regression conditions and export escaping.

The browser suite also imports a six-file batch, selects three distinct runs per group, verifies the direction and run intervals, reopens a saved comparison, checks JSON and CSV downloads and reopens and skips setup. To reproduce the packaged Linux smoke check, start with a fresh application data directory, use Explore demo, confirm My Computer labels any guest, export an HTML report and exit demo. Import fixtures/mangohud-periodic.csv as sampled data with a test game name. Expect 75 average FPS from two readings and an insufficient-information result. Reopen the app and check that the imported fixture is the only run. This fixture is synthetic.

The browser workflow also inserts a bad second file, checks the error index and verifies that no partial batch entered history. It checks different drivers in the two repeat groups, confirms that exports omit the device strings and injects a missing comparison reference in the disposable profile. Temporary imports must leave the damaged data byte-for-byte intact. The simulated IPC tests check manual pause and resume, fully offscreen and hidden panels, CPU baseline resets, late replies, recovery after a sensor error, Windows availability messaging and navigation away from My Computer. Rust fixtures cover exact AMD metrics layouts, sentinels, malformed lengths, unsupported revisions, multiple adapters and sleeping devices.

## Distribution checks

The release checks in tests/distribution.test.ts validate the version guard, missing or unexpected files, malformed installer headers and SHA-256 output against known bytes. Those small fixtures never run. For the real binaries use the [staging procedure](BUILD.md) and the following checks on clean profiles.

- Linux needs Xvfb, xauth, xdotool, Python 3 and dpkg-deb. Run `xvfb-run -a -s "-screen 0 1280x850x24" bash scripts/smoke-linux.sh` after staging. The script extracts the .deb without installing it and runs the AppImage in extraction mode. It looks for the Voyage window, skips setup by keyboard and verifies a saved preference with no demo history for each package. Temporary profiles remain under the runner's temporary directory.
- Windows needs a disposable profile and Edge WebView2. Run `.\scripts\smoke-windows.ps1` in PowerShell after staging. This performs a real, silent per-user installation, checks the registration and executable, launches it and waits for WebView2 to initialize SQLite. It closes the test process, runs the uninstaller and checks registration and executable removal. It refuses an existing installation or workspace and leaves test data in the profile. For a repeat run on a disposable test account only, the optional -ReuseEmptyTestProfile switch verifies a schema 1 database with zero workspace rows via read-only Node SQLite. It checks for the rendered Skip setup control through Windows UI Automation and verifies the database hash after uninstall. The default CI path still requires a fresh profile.
- Both scripts accept a folder containing the release files as their first argument. The defaults are artifacts/linux and artifacts/windows. Check the combined assets with `sha256sum -c SHA256SUMS` from artifacts/combined. Confirm a mismatched tag fails with `node scripts/distribution.mjs check refs/tags/v999.999.999`.
- Manually test interactive installation, cancellation, upgrade, missing WebView2, menu shortcuts and uninstall on clean target machines. Check migrated history, demo isolation, import and export in the installed app. Verify that Windows identifies analysis-only mode and never starts a Linux probe.

## Repeatable performance checks

Run `node --experimental-strip-types scripts/import-benchmark.mjs` on Node 24 or newer in the project root. The script generates 300,000 synthetic frames and four sensor columns, verifies summary and chart values and reports the median of five warm runs. It times the parser and analysis engine only. Compare builds on the same machine under similar load.

On Linux, launch the release executable, wait for startup to settle and identify the Voyage parent PID. Run `python3 scripts/measure-linux.py PID --seconds 30` with GPUBridge visible at the default two-second interval, then paused, resumed and fully scrolled out of view, and finally on Home. Keep the window visible, move the pointer away from controls and allow at least 15 seconds after switching before sampling. Watch for startup and rendering work on short samples. Record the device, graphics backend, OS, process names, CPU percentage and proportional set size (PSS). CPU percentage refers to one logical CPU. PSS apportions shared pages and is measured once at the end. The script includes descendants at the sample boundaries, rejects changes in membership between those boundaries and cannot count processes that start and exit within the interval. It excludes the display server and unrelated services. Repeat with longer intervals on the target laptop.

## Native acceptance still required

- On a clean Ubuntu and Kubuntu desktop install each package separately. Complete setup by keyboard. Inspect the CPU, memory, desktop, resolution, card name and driver. Check optional Vulkan detection with and without vulkaninfo.
- Compare live CPU, memory and GPU readings with independent OS tools. Verify readings stop when switching away. Measure all WebKit child processes as well as the parent at idle and while sampling.
- Record genuine raw MangoHud logs on hardware. Import periodic and per-frame captures and check a few manually calculated results. Repeat the same route before and after one reversible change. Test both a matching pair and an intentional mismatch.
- Verify report export and cancellation, reopening history, storage errors, deletion and reduced motion in both desktops. Check every game-specific suggestion against the installed game build.

Use [PROGRESS.md](PROGRESS.md) for checks actually performed.
## Recommended settings

1. Import a below-target sampled recording as Need for Speed Heat. Check that Resolution Scale starts unknown. A Low preset alone must not select a scale. Choose 100% in the recording field. Expect a 90% trial and a separate Shadow Quality suggestion. Change the original to 90% and expect an 80% trial. At 75% or below, keep current settings.
2. Reopen History and verify the recorded option and suggestion. Check the proposed experiment in HTML, CSV and JSON. Import a distinct recording, enter its actual value and compare. A change from 54.74 to 55 FPS with no other directional signal must produce no clear winner. Different values inside a single repeat group must block a verdict.
3. Check the Medium to Low fog experiment in Cyberpunk 2077 and High to Medium reflections in RDR2. Use an unknown game to check generic advice. Also check very short runs, missing sensors, pressure warnings, targets already reached, alternate goals, keyboard navigation and narrow windows.

## Timed check and partial sensor data

On Linux start a game and select My Computer → Start 30-second check. Switch to the game for a full run, then return. Confirm a single summary with coverage per card. Repeat, navigate away, return and cancel. Check that no partial result appears. A paused live panel should remain paused after a check on the same page. Verify guest warnings separately. Compare idle and playing runs with the same background applications.

Import a sampled CSV with partial GPU readings and a target. Compare the displayed below-target count, longest sequence and matched GPU load to a manual calculation. Repeat with different targets and check that target-dependent metrics are omitted from the comparison. The Edge test uses a synthetic constant 54.74 FPS and 79.79% GPU case to exercise the Need for Speed Heat advice. It is not a gameplay benchmark.
