param(
    [string]$SdkRoot,
    [string]$Output = "$PSScriptRoot/MNJS-android.apk",
    [switch]$IncludeLocalRoles
)

$ErrorActionPreference = 'Stop'
if (-not $SdkRoot) {
    if ($env:ANDROID_HOME) { $SdkRoot = $env:ANDROID_HOME }
    elseif ($env:ANDROID_SDK_ROOT) { $SdkRoot = $env:ANDROID_SDK_ROOT }
    else { $SdkRoot = "$PSScriptRoot/.sdk" }
}
$platform = Join-Path $SdkRoot 'platforms/android-35/android.jar'
if (-not (Test-Path -LiteralPath $platform)) { $platform = Join-Path $SdkRoot 'android-35/android.jar' }
$toolsDir = Join-Path $SdkRoot 'build-tools/35.0.0'
if (-not (Test-Path -LiteralPath $toolsDir)) { $toolsDir = Join-Path $SdkRoot 'android-15' }
if (-not (Test-Path -LiteralPath $platform) -or -not (Test-Path -LiteralPath "$toolsDir/aapt2.exe")) {
    throw 'Install Android SDK Platform 35 and Build-Tools 35.0.0, then specify -SdkRoot.'
}
$platform = (Resolve-Path -LiteralPath $platform).Path
$toolsDir = (Resolve-Path -LiteralPath $toolsDir).Path
$desktop = (Resolve-Path -LiteralPath "$PSScriptRoot/../desktop").Path
$javaHome = $env:JAVA_HOME
if (-not $javaHome) {
    $javaHome = (& java -XshowSettings:properties -version 2>&1 | ForEach-Object { "$_" } |
        Where-Object { $_ -match '^\s*java\.home\s*=' } | Select-Object -First 1) -replace '^\s*java\.home\s*=\s*', ''
}
$keytool = Join-Path $javaHome 'bin/keytool.exe'
$buildRoot = "$PSScriptRoot/.build"
New-Item -ItemType Directory -Force -Path $buildRoot | Out-Null
$stage = Join-Path $buildRoot ([Guid]::NewGuid().ToString('N'))
$classes = Join-Path $stage 'classes'
$dex = Join-Path $stage 'dex'
$assets = Join-Path $stage 'assets'
New-Item -ItemType Directory -Force -Path $classes,$dex,$assets | Out-Null

function Invoke-BuildStep($executable, $arguments) {
    & $executable @arguments
    if ($LASTEXITCODE -ne 0) { throw "Build step failed: $executable ($LASTEXITCODE)" }
}

try {
    $assetArguments = @("$PSScriptRoot/prepare-assets.cjs", $assets)
    if ($IncludeLocalRoles) { $assetArguments += '--include-local-roles' }
    Invoke-BuildStep node $assetArguments
    $sources = @(Get-ChildItem "$PSScriptRoot/src" -Filter '*.java' | Select-Object -ExpandProperty FullName)
    Invoke-BuildStep javac (@('--release','17','-encoding','UTF-8','-cp',$platform,'-d',$classes,
        "$desktop/engine/Json.java","$desktop/engine/ModelProtocol.java") + $sources)
    $compiled = @(Get-ChildItem $classes -Recurse -Filter '*.class' | Select-Object -ExpandProperty FullName)
    Invoke-BuildStep "$toolsDir/d8.bat" (@('--min-api','31','--lib',$platform,'--output',$dex) + $compiled)
    $unsigned = Join-Path $stage 'unsigned.apk'
    $iconResources = Join-Path $stage 'res/mipmap-xxxhdpi'
    New-Item -ItemType Directory -Force -Path $iconResources | Out-Null
    $icon = Join-Path $iconResources 'mnjs_icon.png'
    Copy-Item -LiteralPath "$desktop/src/mnjs-icon.png" -Destination $icon
    Invoke-BuildStep "$toolsDir/aapt2.exe" @('compile',$icon,'-o',$stage)
    $compiledIcon = Join-Path $stage 'mipmap-xxxhdpi_mnjs_icon.png.flat'
    Invoke-BuildStep "$toolsDir/aapt2.exe" @('link','-I',$platform,'--manifest',"$PSScriptRoot/AndroidManifest.xml",'-o',$unsigned,$compiledIcon)
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [System.IO.Compression.ZipFile]::Open($unsigned, 'Update')
    try {
        foreach ($file in Get-ChildItem $assets -Recurse -File) {
            $entry = 'assets/' + $file.FullName.Substring($assets.Length + 1).Replace('\', '/')
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, $entry) | Out-Null
        }
        foreach ($file in Get-ChildItem $dex -Filter '*.dex') {
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, $file.Name) | Out-Null
        }
    } finally { $archive.Dispose() }
    $aligned = Join-Path $stage 'aligned.apk'
    Invoke-BuildStep "$toolsDir/zipalign.exe" @('-f','4',$unsigned,$aligned)
    $key = Join-Path $buildRoot 'debug.p12'
    if (-not (Test-Path -LiteralPath $key)) {
        Invoke-BuildStep $keytool @('-genkeypair','-alias','androiddebugkey','-keyalg','RSA','-keysize','2048',
            '-validity','10000','-dname','CN=Android Debug,O=Android,C=US','-keystore',$key,'-storetype','PKCS12',
            '-storepass','android','-keypass','android','-noprompt')
    }
    Invoke-BuildStep "$toolsDir/apksigner.bat" @('sign','--v4-signing-enabled','false','--ks',$key,'--ks-key-alias','androiddebugkey',
        '--ks-pass','pass:android','--key-pass','pass:android','--out',$Output,$aligned)
    Invoke-BuildStep "$toolsDir/apksigner.bat" @('verify','--verbose',$Output)
    Get-Item -LiteralPath $Output
} finally {
    $absoluteStage = (Resolve-Path -LiteralPath $stage).Path
    $absoluteBuild = (Resolve-Path -LiteralPath $buildRoot).Path
    if ((Split-Path -Parent $absoluteStage) -eq $absoluteBuild) {
        Remove-Item -LiteralPath $absoluteStage -Recurse -Force
    }
}
