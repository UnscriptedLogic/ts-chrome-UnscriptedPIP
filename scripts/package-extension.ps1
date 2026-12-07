param(
    [ValidateSet('current', 'patch', 'minor', 'major')]
    [string]$Bump = 'current'
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$manifestPath = (Resolve-Path -LiteralPath 'manifest.json').Path
$manifestJson = [IO.File]::ReadAllText($manifestPath)
$manifest = ConvertFrom-Json -InputObject $manifestJson
if ($manifest.version -cnotmatch '^(0|[1-9][0-9]{0,4})\.(0|[1-9][0-9]{0,4})\.(0|[1-9][0-9]{0,4})$') {
    throw 'The manifest version must use MAJOR.MINOR.PATCH.'
}

[int[]]$parts = $manifest.version.Split('.')
switch ($Bump) {
    'major' { $parts = @(($parts[0] + 1), 0, 0) }
    'minor' { $parts = @($parts[0], ($parts[1] + 1), 0) }
    'patch' { $parts[2]++ }
}
$version = $parts -join '.'
if ($version -eq '0.0.0' -or ($parts | Where-Object { $_ -gt 65535 })) {
    throw "Chrome does not accept version $version."
}
$versionedManifest = $manifestJson.Replace('"version": "' + $manifest.version + '"', '"version": "' + $version + '"')
if ($version -ne (ConvertFrom-Json -InputObject $versionedManifest).version) {
    throw 'Could not update the manifest version.'
}

npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw 'The extension build failed.' }

Add-Type -AssemblyName System.IO.Compression.FileSystem
$releaseDirectory = New-Item -ItemType Directory -Path 'release' -Force
$zipPath = Join-Path $releaseDirectory.FullName "UnscriptedPIP-$version.zip"
$temporaryZip = Join-Path $releaseDirectory.FullName ([guid]::NewGuid().ToString('N') + '.tmp')
$backupZip = "$temporaryZip.bak"
$runtimeFiles = @(
    'popup.html', 'popup.css', 'multi-player.html', 'multi-player.css',
    'extension-js/background.js', 'extension-js/popup.js', 'extension-js/multi-player.js', 'extension-js/video.js',
    'assets/icon-128.png', 'assets/MusticaPro-SemiBold.otf', 'assets/font-credit.txt'
)

try {
    $archive = [IO.Compression.ZipFile]::Open($temporaryZip, 'Create')
    try {
        $manifestEntry = $archive.CreateEntry('manifest.json')
        $writer = [IO.StreamWriter]::new($manifestEntry.Open())
        try { $writer.Write($versionedManifest) }
        finally { $writer.Dispose() }
        foreach ($file in $runtimeFiles) {
            $source = (Resolve-Path -LiteralPath $file).Path
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $source, $file) | Out-Null
        }
    } finally {
        $archive.Dispose()
    }

    if ([IO.File]::Exists($zipPath)) { [IO.File]::Replace($temporaryZip, $zipPath, $backupZip) }
    else { [IO.File]::Move($temporaryZip, $zipPath) }
    if ($Bump -ne 'current') { [IO.File]::WriteAllText($manifestPath, $versionedManifest) }
    Write-Output "Created $zipPath"
} finally {
    if ([IO.File]::Exists($temporaryZip)) { [IO.File]::Delete($temporaryZip) }
    if ([IO.File]::Exists($backupZip)) { [IO.File]::Delete($backupZip) }
}
