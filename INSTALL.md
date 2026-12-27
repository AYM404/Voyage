# Install Voyage

[Download the latest published version](https://github.com/AYM404/Voyage/releases/latest) and expand **Assets**. Choose one file for your computer. The numbers in the filename identify the version.

| Your computer | Choose | Features |
| --- | --- | --- |
| Ubuntu or Kubuntu, 64-bit Intel or AMD | Voyage file ending in `_amd64.deb` | Desktop analysis, Linux hardware detection and supported live readings |
| Compatible 64-bit Linux, portable option | `_amd64.AppImage` | Same Linux features without package installation |
| Windows 10 or 11, 64-bit Intel or AMD | `_x64-setup.exe` | Desktop benchmark analysis, local history, comparisons and export. No live GPUBridge monitoring |
| Browser fallback | `Voyage.html` | Offline analysis with separate browser storage. No live monitoring |

You do not need developer tools or a terminal for the usual installation. Skip the **Source code** archives. The SHA256SUMS file is for optional integrity checks. These builds are unsigned. Only use downloads from a source you trust. If a security policy blocks a file, contact your administrator.

## Windows

1. Open the downloaded setup file and follow the prompts. Voyage installs for your Windows account.
2. If Microsoft Edge WebView2 Runtime is missing, setup needs an internet connection to download it. If setup cannot finish, install the [Microsoft Evergreen Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) and try again.
3. Open **Start**, type **Voyage** and open the app. Import existing MangoHud recordings or try the demo. The Windows app does not capture game performance.

To remove the app, open **Settings → Apps**, find **Voyage** and choose **Uninstall**.

## Ubuntu or Kubuntu

Use **one** Voyage package. The Debian package adds an app menu entry. The AppImage runs directly and has the same features. FrameBridge was the old name. Close any older copy before launching Voyage. Keep your existing local data folder for history.

To check system load without MangoHud, open a game, go to **My Computer → Start 30-second check**, then switch back to gameplay. Return to My Computer to read the results. Voyage never changes your settings. To measure actual FPS, import a recording in **Analyze**.

1. Open the downloaded Debian package with your software installer, such as App Center or Discover. Choose **Install** and authenticate if asked.
2. Let the installer retrieve any missing GTK 3 or WebKitGTK 4.1 libraries. Then open **Voyage** from the applications menu.
3. If your software installer cannot open the file, try the AppImage. If it reports incompatible libraries, use a build for your distribution or the browser edition.

To remove it, find **Voyage** in the same software installer and choose **Remove**.

## Portable Linux option

Save the AppImage somewhere permanent, such as an Applications folder in your home directory. Right-click it, open **Properties → Permissions**, enable **Allow executing file as program** or **Is executable**, then double-click the file. If file execution is blocked or FUSE support is missing, use the Debian package. Close Voyage and delete the AppImage to remove it.

## First launch and updates

Select **Explore demo** for a guided look using synthetic recordings. Choose **Exit demo → Analyze a Game** to import a raw game CSV. Open **How to record with MangoHud** for Linux capture instructions. MangoHud is optional and installed separately. Voyage never changes your game settings.

Close Voyage before updating. Use the newer installer, or replace the portable file in the same location. Keep your original CSV files. Uninstalling can leave your local history on disk. Delete recordings in **History** if desired. Temporary sessions lose changes when closed. Export any important reports first.

## Compatibility

The local Linux build targets Ubuntu 26.04. The automated Linux build targets Ubuntu 24.04. Verify each release on your distribution. Linux sensor support depends on the kernel, driver and device. AMDGPU is the primary target. Sleeping devices and unavailable counters may have no readings. WSL and virtual machines show guest information. Windows and browser editions cannot monitor Linux hardware. For the browser edition, open Voyage.html in Edge and keep the same file location and browser profile. Clearing browser data can remove history. ARM and 32-bit packages are not provided.
