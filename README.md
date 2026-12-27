# Voyage

**Did changing that graphics setting actually help?** Voyage compares game benchmarks so you can see where FPS dropped and whether the second run was faster. With a frame-by-frame recording, you can also spot pauses that average FPS can hide.

Import a MangoHud CSV or open **Explore demo** to try seven sample runs. Your recordings and reports stay on your computer. No account or internet connection is required to analyze them.

[![Download Voyage for Linux and Windows](docs/download.svg)](https://github.com/AYM404/Voyage/releases/latest)

[Installation guide](INSTALL.md) · [Latest GitHub release](https://github.com/AYM404/Voyage/releases/latest)

**Linux** includes benchmark analysis and live GPUBridge monitoring. **Windows** supports analysis, comparisons, history and export.

![Voyage dashboard showing the Aster Rally demo, a 60 FPS goal, 1% low and a frame rate chart](docs/media/dashboard.png)

## See Voyage in action

### Pick one setting to test

In this synthetic Need for Speed Heat example, changing the recorded Resolution Scale updates the suggested value for the next run. You decide what to try in the game. Voyage never modifies games, drivers or power settings.

![The recorded resolution scale changes from 100% to 80% and Voyage updates its next-run suggestion](docs/media/settings.gif)

### Compare the same route

The solid line shows the original recording. The dashed line shows the second run. Watch the verdict change as the demo switches between a faster run, a near tie and a slower run. These are synthetic examples, not measured gains.

![Voyage compares three demo runs against the same original and updates the FPS chart and verdict](docs/media/compare.gif)

## Start here

- On x86-64 Ubuntu or Kubuntu, open the .deb in your software installer and launch Voyage from the app menu. Alternatively mark the AppImage executable in file properties and open it. These local builds target Ubuntu 26.04. Compatibility on earlier distributions is unverified.
- On Windows x64, open the file ending in `_x64-setup.exe`, follow the prompts and open Voyage from Start. The Windows edition supports benchmark analysis, history, comparison and export. **Live GPUBridge readings require Linux.**
- For a browser fallback, open Voyage.html in Edge. This single-file edition works offline. Use the same browser and file location to keep local history. Clearing browser data or moving the file may make history unavailable.
- **Explore demo** opens seven synthetic examples. Compare begins with an original and improved run. Select other recordings to see regression, memory pressure or stuttering. Exit demo to return to your own data. Demo sessions and saved demo reports disappear on exit.

## Check a game without a log on Linux

Open the game, choose **My Computer → Start 30-second check**, then switch back to play. Voyage checks CPU usage, the busiest logical CPU, GPU load where available and memory pressure. It reports peaks and how often readings were high. This check covers the whole machine and runs while minimized. You can cancel it in My Computer. Results stay in memory until the next check or exit.

![GPUBridge check in WSL showing CPU and memory results, with GPU usage unavailable](docs/media/hardware.png)

*This check ran inside Windows Subsystem for Linux. The guest provided CPU and memory readings but no usable GPU load. Run Voyage on native Linux to check the hardware your game uses.*

For FPS, import the original CSV. If you already have a saved report from an earlier build, reimport the raw log for new sample-level analysis. Old summaries lack individual GPU readings. Keep just one copy in each comparison.

## Find a setting to try

Open a recording in **History** or import a CSV in **Analyze**. The **Recommended settings** panel sits below the FPS summary. Choose the value you actually used in that recording if you know it. Leave **Unknown** selected otherwise. The graphics preset alone cannot identify an individual setting.

For example, if Need for Speed Heat is below your goal and Resolution Scale is at 100%, Voyage may suggest 90% as a test. Set it yourself in the game if available. Keep the car, route, time of day and other options unchanged. Import the new recording and enter its actual scale. **Compare** shows the values you tested with the measured FPS difference. If the difference is small, prefer the picture you like. Voyage does not apply settings or guarantee gains.

## Your first comparison

1. Choose a goal and target during setup, or skip and return through Settings. Defaults are Increase FPS and 60 FPS. Selecting Not sure leaves the budget unset.
2. Choose **Analyze a Game**. Browse or drop a raw MangoHud CSV and enter the game name. See [recording instructions](docs/metrics.md) for help finding or creating a log. Only confirm per-frame logging when the capture recorded every frame.
3. Enter the scene, resolution and settings. A batch shares one game and date. Leave hardware, kernel and driver blank to read available details from each MangoHud file. Manual entries apply to the whole batch. Analyze performance stores each recording in History. Save report marks an entry for the Saved reports filter.
4. Open **Show me how** for one experiment. Note the original setting, change one thing and repeat the same route. Record several independent runs under each setup where possible.
5. In **Compare**, choose original and new. Check warnings about changed conditions before drawing conclusions. Add repeats only for the same setup. Save a comparison to revisit it in Compare. Deleting a recording also removes its saved comparisons.
6. Choose HTML, JSON or CSV and export the report. The HTML file opens offline. Review before sharing. Reports use Celsius for recorded temperatures. Live readings and technical details can use Fahrenheit.

If history fails to open, **Continue without saving** lets you analyze new files without changing the original history. Export reports before closing or reloading. Temporary changes disappear when the session ends.

## Project guide

- [Build, packaging and troubleshooting](BUILD.md)
- [Architecture, comparison math and regression criteria](ARCHITECTURE.md)
- [Supported inputs and exact metrics](docs/metrics.md)
- [GPUBridge sensors and limitations](docs/hardware.md)
- [Diagnostic rules and game profile sources](docs/diagnostics.md)
- [Testing](TESTING.md), [current progress](PROGRESS.md) and [roadmap](ROADMAP.md)
- [Privacy](SECURITY.md), [contributing](CONTRIBUTING.md) and [third-party notices](THIRD_PARTY_NOTICES.md)

These builds are unsigned. No gameplay performance improvement is guaranteed. Native reference laptop testing is still pending.
