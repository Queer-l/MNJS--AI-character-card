param(
    [string]$Output = "$PSScriptRoot/../dist/MNJS-windows-x64.zip"
)

$ErrorActionPreference = 'Stop'
$outputPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Output)
$electron = Join-Path $PSScriptRoot 'node_modules/electron/dist'
if (-not (Test-Path -LiteralPath "$electron/electron.exe")) {
    throw 'Run npm ci in desktop before building the Windows package.'
}
if ((& node -p 'process.arch') -ne 'x64') {
    throw 'Use x64 Node.js and Electron to build the Windows x64 package.'
}

$buildRoot = Join-Path $PSScriptRoot '.build'
New-Item -ItemType Directory -Force -Path $buildRoot, (Split-Path -Parent $outputPath) | Out-Null
$buildRoot = (Resolve-Path -LiteralPath $buildRoot).Path
$stage = Join-Path $buildRoot ([Guid]::NewGuid().ToString('N'))
$bundle = Join-Path $stage 'MNJS'
$application = Join-Path $bundle 'resources/app'
$archive = Join-Path $stage 'MNJS-windows-x64.zip'
New-Item -ItemType Directory -Force -Path $application | Out-Null

try {
    Copy-Item -Path "$electron/*" -Destination $bundle -Recurse -Force
    Copy-Item -LiteralPath "$PSScriptRoot/../LICENSE" -Destination "$bundle/LICENSE-MNJS.txt"
    Rename-Item -LiteralPath "$bundle/electron.exe" -NewName 'MNJS.exe'
    Copy-Item -LiteralPath "$PSScriptRoot/start.cmd" -Destination $bundle
    & "$PSScriptRoot/set-exe-icon.ps1" -Executable "$bundle/MNJS.exe" -Icon "$PSScriptRoot/mnjs-icon.ico"
    Copy-Item -LiteralPath "$PSScriptRoot/src", "$PSScriptRoot/package.json" -Destination $application -Recurse
    $shared = Join-Path $bundle 'resources/shared'
    New-Item -ItemType Directory -Path $shared | Out-Null
    Copy-Item -LiteralPath "$PSScriptRoot/../shared/core" -Destination $shared -Recurse
    $sourceWeb = "$PSScriptRoot/../shared/web"
    $web = Join-Path $shared 'web'
    $plugins = Join-Path $web 'plugins'
    New-Item -ItemType Directory -Path $plugins -Force | Out-Null
    Get-ChildItem -LiteralPath $sourceWeb | Where-Object Name -ne 'plugins' | ForEach-Object {
        Copy-Item -LiteralPath $_.FullName -Destination $web -Recurse
    }
    Copy-Item -LiteralPath "$sourceWeb/plugins/games", "$sourceWeb/plugins/pc", "$sourceWeb/plugins/images" -Destination $plugins -Recurse

    & tar.exe -a -cf $archive -C $stage MNJS
    if ($LASTEXITCODE -ne 0) { throw 'Windows ZIP creation failed.' }
    Move-Item -LiteralPath $archive -Destination $outputPath -Force
    Get-Item -LiteralPath $outputPath
} finally {
    $absoluteStage = (Resolve-Path -LiteralPath $stage).Path
    if ((Split-Path -Parent $absoluteStage) -eq $buildRoot) {
        Remove-Item -LiteralPath $absoluteStage -Recurse -Force
    }
}
