# Windows PowerShell 5.1+ / PowerShell 7. Optional components are opt-in.
[CmdletBinding()]
param([switch]$Desktop, [switch]$Tray, [switch]$FollowChatGPT)

$ErrorActionPreference = 'Stop'
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
if ([int](& $node -p 'parseInt(process.versions.node)') -lt 24) {
    throw 'Install Node.js 24 or newer first.'
}
$target = Join-Path $env:USERPROFILE '.codex\skills\token-monitor'
if (Test-Path -LiteralPath $target) {
    throw "Already installed. Back up the existing directory before upgrading: $target"
}
if ($Desktop -or $Tray -or $FollowChatGPT) {
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    if (!(Test-Path -LiteralPath $compiler)) { throw 'Missing .NET Framework x64 compiler.' }
    if (!(Test-Path -LiteralPath "$env:ProgramFiles\nodejs\node.exe")) {
        throw 'Tray helpers require Node.js in Program Files\nodejs.'
    }
}
if ($FollowChatGPT) {
    $link = Join-Path ([Environment]::GetFolderPath('Startup')) 'ChatGPT Token Monitor.lnk'
    if (Test-Path -LiteralPath $link) { throw "Startup shortcut already exists: $link" }
}
if ($Desktop) {
    if ($FollowChatGPT) { throw 'Choose manual desktop control or login integration, not both.' }
    $desktopLink = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'Token监测.lnk'
    if (Test-Path -LiteralPath $desktopLink) { throw "Shortcut already exists: $desktopLink" }
}
$files = @(
    'LICENSE','NOTICE.md','PRIVACY.md','SECURITY.md','SKILL.md','agents\openai.yaml','scripts\analytics.cjs','scripts\diagnostics.cjs',
    'scripts\weekly.cjs','scripts\identity.cjs','scripts\TokenSwitch.cs','scripts\TokenMonitor.ico','scripts\meter.cjs','scripts\open.cjs','scripts\quota.cjs','scripts\panel.html',
    'scripts\panel.css','scripts\panel.js','scripts\TokenTray.cs','scripts\ChatGPTMonitor.cs'
)
foreach ($name in $files) {
    if (!(Test-Path -LiteralPath (Join-Path $PSScriptRoot $name) -PathType Leaf)) { throw "Missing $name" }
}
New-Item -ItemType Directory -Path $target | Out-Null
New-Item -ItemType Directory -Path "$target\agents","$target\scripts" | Out-Null
foreach ($name in $files) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination (Join-Path $target $name)
}
$dir = Join-Path $target 'scripts'
if (Get-Command Get-AppxPackage -ErrorAction SilentlyContinue) {
    $app = Get-AppxPackage -Name 'OpenAI.Codex' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($app.InstallLocation) {
        $cli = Join-Path $app.InstallLocation 'app\resources\codex.exe'
        if (Test-Path -LiteralPath $cli -PathType Leaf) {
            [IO.File]::WriteAllText("$dir\codex-path.txt",$cli)
        }
    }
}
if ($Tray -or $FollowChatGPT) {
    foreach ($name in 'TokenTray','ChatGPTMonitor') {
        & $compiler /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ /r:System.Web.Extensions.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll "/out:$dir\$name.exe" "$dir\$name.cs"
        if ($LASTEXITCODE -ne 0) { throw "Could not compile $name. Core skill installed at $target" }
    }
}
if ($FollowChatGPT) {
    $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
    $shortcut.TargetPath = Join-Path $dir 'ChatGPTMonitor.exe'
    $shortcut.Arguments = '--follow'
    $shortcut.WorkingDirectory = $dir
    $shortcut.Description = 'Keep Token Monitor available while ChatGPT is running'
    $shortcut.Save()
    Start-Process -FilePath $shortcut.TargetPath -ArgumentList '--follow' -WorkingDirectory $dir -WindowStyle Hidden
    Write-Host "Enabled for this Windows user: $link"
}
if ($Desktop) {
    & $compiler /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ /r:System.Windows.Forms.dll "/win32icon:$dir\TokenMonitor.ico" "/out:$dir\TokenSwitch.exe" "$dir\TokenSwitch.cs"
    if ($LASTEXITCODE -ne 0) { throw "Could not compile desktop switch. Core skill installed at $target" }
    $button = (New-Object -ComObject WScript.Shell).CreateShortcut($desktopLink)
    $button.TargetPath = Join-Path $dir 'TokenSwitch.exe'
    $button.IconLocation = (Join-Path $dir 'TokenMonitor.ico') + ',0'
    $button.WorkingDirectory = $dir
    $button.Description = '双击打开或停止 Token 监测'
    $button.Save()
    Write-Host "Desktop shortcut: $desktopLink"
}
Write-Host "Installed at $target"
Write-Host 'Restart Codex and use $token-monitor.'
