# Use a clean Windows profile. This performs an actual per-user install and uninstall.
param([string]$Assets = 'artifacts\windows', [switch]$ReuseEmptyTestProfile)
$ErrorActionPreference = 'Stop'
$installers = @(Get-ChildItem -LiteralPath $Assets -Filter 'Voyage_*_x64-setup.exe' -File)
if ($installers.Count -ne 1) { throw 'Expected exactly one Voyage x64 setup executable.' }
$registration = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Voyage'
$directory = Join-Path $env:LOCALAPPDATA 'Voyage'
$exe = Join-Path $directory 'voyage.exe'
$uninstaller = Join-Path $directory 'uninstall.exe'
$db = Join-Path $env:LOCALAPPDATA 'org.voyage.desktop\voyage.sqlite'
foreach ($path in @($directory,$registration,(Join-Path $env:LOCALAPPDATA 'org.framebridge.desktop\framebridge.sqlite'),
    (Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'Voyage.lnk'),
    (Join-Path ([Environment]::GetFolderPath('Programs')) 'Voyage.lnk'))) {
    if (Test-Path -LiteralPath $path) { throw "Existing Voyage data or installation at $path. Use a clean profile." }
}
if (Get-Process -Name voyage -ErrorAction SilentlyContinue) { throw 'Voyage is already running.' }
$oldArguments = $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
$oldFolder = $env:WEBVIEW2_USER_DATA_FOLDER
$reuse = Test-Path -LiteralPath $db
if ($reuse) {
    if (!$ReuseEmptyTestProfile) { throw 'Existing profile. Use a clean Windows test account.' }
    node --input-type=module -e "import {DatabaseSync} from 'node:sqlite'; const db=new DatabaseSync(process.argv[1],{readOnly:true}); if(db.prepare('PRAGMA user_version').get().user_version!==1 || db.prepare('SELECT count(*) AS n FROM workspace').get().n!==0) process.exit(1); db.close()" "$db"
    if ($LASTEXITCODE -ne 0) { throw 'Refusing to use a non-empty or unrecognized database.' }
    $original = (Get-FileHash -LiteralPath $db).Hash
    Add-Type -AssemblyName UIAutomationClient
}
$app = $null
try {
    $setup = Start-Process -FilePath $installers[0].FullName -ArgumentList '/S' -PassThru -Wait -WindowStyle Hidden
    if ($setup.ExitCode -ne 0 -or !(Test-Path -LiteralPath $exe)) { throw "Setup failed ($($setup.ExitCode))." }
    if (!(Test-Path -LiteralPath $registration)) { throw 'Missing uninstall registration.' }
    try {
        if ($reuse) { $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--force-renderer-accessibility' }
        $env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $env:TEMP ("voyage-smoke-" + [guid]::NewGuid())
        $app = Start-Process -FilePath $exe -PassThru -WindowStyle Hidden
    } finally {
        $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = $oldArguments
        $env:WEBVIEW2_USER_DATA_FOLDER = $oldFolder
    }
    for ($i=0; $i -lt 60; $i++) {
        $app.Refresh()
        if ($app.HasExited) { throw "Voyage exited early ($($app.ExitCode))." }
        if ($reuse) {
            # An old file is not proof of a successful launch. Check this process's rendered setup screen.
            if ($app.MainWindowHandle -ne [IntPtr]::Zero) {
                $window = [System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
                $condition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,'Skip setup')
                if ($window -and $window.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$condition)) { break }
            }
        } elseif ((Test-Path -LiteralPath $db) -and (Get-Item -LiteralPath $db).Length -gt 0) { break }
        Start-Sleep -Seconds 1
    }
    if ($i -eq 60) { throw 'Voyage did not finish startup within 60 seconds.' }
    if ($reuse) { Write-Output 'Installed Voyage and verified the rendered Skip setup control.' }
    else { Write-Output "Installed and launched Voyage. WebView reached the SQLite backend." }
} finally {
    if ($app -and !$app.HasExited) {
        [void]$app.CloseMainWindow()
        if (!$app.WaitForExit(5000)) { $app.Kill(); $app.WaitForExit() }
    }
    if (Test-Path -LiteralPath $uninstaller) {
        $uninstall = Start-Process -FilePath $uninstaller -ArgumentList '/S' -PassThru -Wait -WindowStyle Hidden
        if ($uninstall.ExitCode -ne 0) { throw 'Uninstaller failed.' }
    }
    for ($i=0; $i -lt 30 -and ((Test-Path -LiteralPath $exe) -or (Test-Path -LiteralPath $registration)); $i++) {
        Start-Sleep -Seconds 1
    }
    if ((Test-Path -LiteralPath $exe) -or (Test-Path -LiteralPath $registration)) { throw 'Uninstall incomplete.' }
    if ($reuse -and (Get-FileHash -LiteralPath $db).Hash -ne $original) { throw 'The original test database changed.' }
}
Write-Output 'Voyage uninstalled. Application data is retained.'
