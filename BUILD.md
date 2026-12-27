# Build and distribution

## Use a local build

For ordinary installation follow [INSTALL.md](INSTALL.md). On Windows x64 open the Voyage setup EXE and follow the prompts. The browser fallback opens in Edge. An optional PowerShell launch command from the project folder is

```powershell
Start-Process .\release\Voyage.html
```

For the Ubuntu x86-64 desktop version, install the .deb with the desktop package installer. Alternatively, from the project directory on Linux run

```sh
chmod +x release/Voyage_0.1.0_amd64.AppImage
./release/Voyage_0.1.0_amd64.AppImage
```

The .deb and AppImage are alternatives. In WSL with WSLg, the following PowerShell command uses extraction mode to avoid needing a FUSE mount.

```powershell
wsl.exe -d Ubuntu --exec env APPIMAGE_EXTRACT_AND_RUN=1 ./release/Voyage_0.1.0_amd64.AppImage
```

WSL describes its guest environment. It cannot validate native gaming performance. Browser and desktop history are separate.

## Windows development

Use an x64 Windows development machine with [Tauri's Windows prerequisites](https://v2.tauri.app/start/prerequisites/), Microsoft C++ Build Tools with Desktop development with C++, a Windows SDK, stable Rust MSVC, Node 24 and Edge with WebView2. Run `npm ci`, the checks in [TESTING.md](TESTING.md), then `npm run tauri -- build --bundles nsis`. The [Tauri NSIS configuration](https://v2.tauri.app/distribute/windows-installer/) in src-tauri/tauri.windows.conf.json selects a per-user installer. It can download the WebView2 bootstrapper if the runtime is missing. Output is under src-tauri/target/release/bundle/nsis. Windows hosts run the same offline analysis worker and SQLite history as Linux. Hardware probes are disabled on Windows.

## GitHub Actions and versioned releases

The [Voyage packages workflow](.github/workflows/check.yml) runs on branch pushes, pull requests, manual dispatch and version tags. Both x64 jobs install dependencies from the lockfiles, compile the UI and run lint, unit, browser and Rust checks before bundling. The CI override reuses the tested production assets. Linux exercises each packaged executable in a fresh profile. Windows installs, launches and uninstalls in a disposable runner account. Build failures stop distribution.

1. Use the same numeric X.Y.Z in package.json, both JavaScript lockfile version entries, Cargo.toml, Cargo.lock, tauri.conf.json and the Settings version in src/setup.tsx. Run `node scripts/distribution.mjs check`. A tag must be exactly vX.Y.Z. Use the next unused version for subsequent releases.
2. Use **Actions → Voyage packages → Run workflow** to test a branch. Download **verified-voyage** from the successful run for local review. The combined archive contains three desktop packages, the browser fallback, installation guide, notices and SHA256SUMS. From the extracted folder run `sha256sum -c SHA256SUMS` on Linux. On Windows compare `Get-FileHash .\Voyage_0.1.0_x64-setup.exe` to the matching line for that version.
3. After authorization to upload the code and tag, a matching tag push in AYM404/Voyage can create an **unpublished draft** with the verified files. Only this job has write access. It uses [gh release create](https://cli.github.com/manual/gh_release_create) with `--verify-tag --draft`. A manual workflow run cannot create a draft. If a draft already exists, inspect it before retrying. No job publishes, replaces or deletes releases.
4. Review package tests, licenses, signatures, supported operating systems and release notes against the exact draft assets. Publishing requires explicit owner permission and a separate manual action in GitHub. The [latest download link](https://github.com/AYM404/Voyage/releases/latest) points to a published release only. Protect version tags and restrict repository write access before enabling releases.

For local staging, `node scripts/distribution.mjs linux` and `node scripts/distribution.mjs windows` read their respective Cargo bundle directories. Set CARGO_TARGET_DIR when using a custom target root. Merge the two artifact folders into artifacts/combined and run `node scripts/distribution.mjs combine`. It checks required names and basic file headers and writes a SHA-256 manifest. To check local products already together in release/ run `node scripts/distribution.mjs local`. Keep only the current Voyage files in release/. Unexpected files, including older FrameBridge builds, fail verification.

## Development on Ubuntu

Install [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/), [stable Rust with rustup](https://rust-lang.org/tools/install/) including rustfmt and Clippy, and Node 24 LTS or a compatible newer stable version. On Ubuntu the system dependencies used here can be installed with

```sh
sudo apt update
sudo apt install build-essential pkg-config curl file libwebkit2gtk-4.1-dev libssl-dev libxdo-dev libayatana-appindicator3-dev librsvg2-dev patchelf xdg-utils
npm ci
npm run tauri dev
```

Build with `npm run tauri build`. Default output is src-tauri/target/release/bundle under deb/ and appimage/. A custom CARGO_TARGET_DIR changes that prefix. Packaging can require GitHub downloads of AppRun, linuxdeploy and its AppImage plugin. Build on the oldest distro you intend to support per [Tauri’s Linux packaging guidance](https://v2.tauri.app/distribute/appimage/). The shipped candidates used Ubuntu 26.04 in WSL, Rust 1.101 and Tauri CLI 2.13.1. The Windows host ran the Vite build. In WSL a separate Linux CLI used that dist/ via a one-time empty beforeBuildCommand override. Do not reuse Windows node_modules under Linux.

## Browser development

From the repository root run `npm ci`, then `npm run dev` and open http://127.0.0.1:1420. PowerShell users can use npm.cmd. Build the standalone local file with `npm run offline`. The script embeds fonts, artwork, worker, CSS and JS from the production bundle in one file.

## Troubleshooting and removal

- If the AppImage cannot mount, use the .deb or run `APPIMAGE_EXTRACT_AND_RUN=1 ./release/Voyage_0.1.0_amd64.AppImage` from Linux. On missing library or GLIBC errors rebuild on the target distro. Do not run the app as root.
- Missing sensors can be normal. The optional vulkan-tools package supplies vulkaninfo. See [GPUBridge](docs/hardware.md). Use a raw recording, not a summary CSV. Check intervals and column units for rejected logs.
- Close other windows and reopen after a stale history warning. Export important reports before deleting recordings to free storage. Keep original CSV files for future reanalysis.
- For a virtual display without GPU acceleration, try `WEBKIT_DISABLE_COMPOSITING_MODE=1 ./voyage` from the directory containing the extracted Linux executable. This affects one launch. It reduced CPU and memory use during a WSL/Xvfb test. Normal desktop builds keep WebKit defaults. For lower monitoring frequency open Settings → Advanced options → Monitoring interval. Leaving My Computer stops live updates. A manually started 30-second check continues until cancelled or finished.
- Remove the package named voyage through the desktop package manager. For standalone builds remove the AppImage or HTML file. New desktop history lives in ~/.local/share/org.voyage.desktop/voyage.sqlite or %LOCALAPPDATA%\org.voyage.desktop\voyage.sqlite. When only the previous org.framebridge.desktop/framebridge.sqlite exists, Voyage continues using that database in place. Close both apps before making a backup. Browser data is managed by the browser.
