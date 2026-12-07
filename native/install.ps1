param(
    [Parameter(Mandatory)]
    [ValidatePattern('^[a-p]{32}$')]
    [string]$ExtensionId
)

$ErrorActionPreference = 'Stop'
$hostName = 'com.unscriptedlogic.pip'
$extensionManifestPath = Join-Path (Split-Path -Parent $PSScriptRoot) 'manifest.json'
$extensionManifest = Get-Content -LiteralPath $extensionManifestPath -Raw | ConvertFrom-Json
$publishDirectory = Join-Path $PSScriptRoot "bin/companion-$($extensionManifest.version)"
dotnet publish (Join-Path $PSScriptRoot 'UnscriptedPip.Host.csproj') -c Release -o $publishDirectory --nologo
if ($LASTEXITCODE -ne 0) { throw 'The Windows companion build failed.' }

$hostManifest = Join-Path $publishDirectory "$hostName.json"
$hostExecutable = (Get-Item -LiteralPath (Join-Path $publishDirectory 'UnscriptedPip.Host.exe')).FullName
$manifest = [ordered]@{
    name = $hostName
    description = 'UnscriptedPIP Windows companion'
    path = $hostExecutable
    type = 'stdio'
    allowed_origins = @("chrome-extension://$ExtensionId/")
}
$manifestJson = ConvertTo-Json -InputObject $manifest
[IO.File]::WriteAllText($hostManifest, $manifestJson)

$key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey("Software\Google\Chrome\NativeMessagingHosts\$hostName")
try {
    $key.SetValue('', $hostManifest, [Microsoft.Win32.RegistryValueKind]::String)
} finally {
    $key.Dispose()
}

Write-Output 'Windows companion registered. Close and reopen PiP to connect.'
