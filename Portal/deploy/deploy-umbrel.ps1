# Tests the Portal on this PC and updates the Umbrel app over SSH.
# Usage: .\deploy\deploy-umbrel.ps1 [-UmbrelHost umbrel@umbrel.local]
#
# The Portal runs on the Umbrel as an app from the umbraxakar community store. This script
# ships a new image into the box's private registry (127.0.0.1:5000) and recreates the app's
# container in place, the same way the Chaos Maps deploy does.
#
# The first install goes through the Umbrel app store (it creates the app's directory and
# umbreld's compose file); after that, every update is this script.
#
# The configuration (config.json) and the Cloudflare API token (cf-api-token) live in the
# app's own data folder on the Umbrel and are never touched by a deploy. README.md,
# "Configuring it", says how to write them.
param(
  [string]$UmbrelHost = $(if ($env:PORTAL_UMBREL_HOST) { $env:PORTAL_UMBREL_HOST } else { 'umbrel@umbrel.local' })
)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$appId = 'umbraxakar-portal'
$image = 'portal'
$port = 7404
$lanName = ($UmbrelHost -split '@')[-1]
$tarName = "$image-image.tar"
$tar = Join-Path $env:TEMP $tarName

function Step($text) { Write-Host "`n== $text" -ForegroundColor Yellow }
function Fail($text) { Write-Host "`n$text" -ForegroundColor Red; exit 1 }
function Run($exe, [string[]]$argv) {
  & $exe @argv
  if ($LASTEXITCODE -ne 0) { Fail "Stopped: '$exe $($argv -join ' ')' failed. Nothing on the Umbrel was changed." }
}

# Probe a command without letting it abort the script.
#
# PowerShell 7 raises a NativeCommandError when a native program writes to stderr while
# $ErrorActionPreference is 'Stop', and `*> $null` does not prevent it. So a plain
# `docker info` probe would kill the run instead of going on to start Docker Desktop.
function Probe($exe, [string[]]$argv) {
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & $exe @argv 2>&1 | Out-Null
    return ($LASTEXITCODE -eq 0)
  } catch {
    return $false
  } finally {
    $ErrorActionPreference = $previous
  }
}

# ------------------------------------------------------------ before anything slow
Step 'Checking the way to the Umbrel'
if (-not (Probe ssh @('-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', $UmbrelHost, 'true'))) {
  Fail @"
Cannot log in to $UmbrelHost with this PC's SSH key.
- Is the Umbrel on, and is this PC on the same network?
- If the key was never installed, run this once and enter the Umbrel password:
  cat ~/.ssh/id_ed25519.pub | ssh $UmbrelHost 'mkdir -p ~/.ssh && chmod 700 ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys'
"@
}

if (-not (Probe ssh @('-o', 'BatchMode=yes', $UmbrelHost, 'docker info >/dev/null 2>&1'))) {
  Fail @"
Docker on the Umbrel needs sudo for this user, so this script cannot drive it.
Run this once, then reconnect:
  ssh -t $UmbrelHost 'sudo usermod -aG docker umbrel'
"@
}

# Every native call names the executable with its extension (`curl.exe`, not `curl`) where it
# matters: the launcher runs Windows PowerShell 5.1, where `curl` is Invoke-WebRequest.
if (-not (Probe ssh @('-o', 'BatchMode=yes', $UmbrelHost, 'curl -sf -m 5 http://127.0.0.1:5000/v2/ >/dev/null'))) {
  Fail @"
The private registry is not answering on the Umbrel.
Start it with:
  ssh $UmbrelHost 'cd ~/registry && docker compose up -d'
"@
}

# The very first run happens before the app is installed: the store install pulls the image
# from the box's registry, so the image has to be there first. Then this run stops after the
# push and says to install.
$installed = Probe ssh @('-o', 'BatchMode=yes', $UmbrelHost, "test -f ~/umbrel/app-data/$appId/docker-compose.umbreld.yml")

if (-not (Probe docker @('info'))) {
  Write-Host 'Starting Docker Desktop...'
  $dd = @("$env:ProgramFiles\Docker\Docker\Docker Desktop.exe", "$env:LOCALAPPDATA\Programs\DockerDesktop\Docker Desktop.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $dd) { Fail 'Docker Desktop is not installed on this PC.' }
  Start-Process $dd
  $ready = $false
  for ($i = 0; $i -lt 90 -and -not $ready; $i++) {
    Start-Sleep -Seconds 2
    $ready = Probe docker @('info')
  }
  if (-not $ready) { Fail 'Docker Desktop did not start within three minutes.' }
}

# ------------------------------------------------------------ build
Step 'Testing: nothing ships unless every test passes'
Run node @('--test', 'server/*.test.mjs')

Step 'Building the image'
Run docker @('build', '-q', '-t', "${image}:latest", '.')

# ------------------------------------------------------------ ship it to the box
# The image travels as a tarball and is pushed into the registry from the Umbrel itself,
# over its own loopback. Pushing from this PC through a tunnel does not work: Docker
# Desktop's daemon runs in a VM whose 127.0.0.1 is not this machine's (see Chaos Maps'
# README, "Why there is a registry").
Step "Copying the image to $UmbrelHost"
Run docker @('save', '-o', $tar, "${image}:latest")
Run scp @('-q', $tar, "${UmbrelHost}:/tmp/")
Remove-Item $tar -ErrorAction SilentlyContinue

Step 'Loading it into the registry on the Umbrel'
$load = @"
set -e
docker load -i /tmp/$tarName >/dev/null
rm -f /tmp/$tarName
docker tag $image`:latest localhost:5000/$image`:latest
docker push -q localhost:5000/$image`:latest
"@
Run ssh @($UmbrelHost, $load.Replace("`r", ''))

if (-not $installed) {
  Write-Host "`nThe image is in the Umbrel's registry, but the Portal is not installed yet." -ForegroundColor Green
  Write-Host "Install Portal from the umbraxakar community app store now (deploy/STORE-CHANGES.md)."
  Write-Host "Every later update is this script."
  exit 0
}

# ------------------------------------------------------------ swap it in
# umbreld only pulls on install and on update, so a new `:latest` in the registry is not
# picked up by a restart. Recreating the service with umbreld's own compose files keeps the
# container name, the project and the app proxy exactly as umbreld expects.
Step 'Recreating the app container on the Umbrel'
$legacy = '/opt/umbreld/source/modules/apps/legacy-compat'
# APP_DATA_DIR must be exported: umbreld sets it when it runs compose itself, and the
# generated file still holds the literal ${APP_DATA_DIR}. Without it the container would
# come up on an empty folder, with no configuration.
$remote = @"
set -e
export APP_DATA_DIR="`$HOME/umbrel/app-data/$appId"
docker pull -q localhost:5000/$image`:latest
docker compose \
  --project-name $appId \
  --project-directory $legacy \
  -f $legacy/docker-compose.common.yml \
  -f "`$APP_DATA_DIR/docker-compose.umbreld.yml" \
  up -d --force-recreate server
docker image prune -f >/dev/null
"@
Run ssh @($UmbrelHost, $remote.Replace("`r", ''))

Step 'Checking it answers'
$health = $null
for ($i = 0; $i -lt 20 -and -not $health; $i++) {
  Start-Sleep -Seconds 1
  try {
    $answer = Invoke-RestMethod -TimeoutSec 3 "http://${lanName}:${port}/api/health"
    if ($answer.app -eq 'portal') { $health = $answer }
  } catch { }
}
if (-not $health) { Fail "Updated, but http://${lanName}:${port} is not answering yet. Check it with: ssh $UmbrelHost 'docker logs ${appId}_server_1'" }

Write-Host "`nThe Portal is live on the Umbrel." -ForegroundColor Green
Write-Host "  Through Cloudflare:  https://umbraxakar.com/"
Write-Host "  On the LAN it answers 403 to every page: it only serves requests that carry a"
Write-Host "  Cloudflare Access token. That is deliberate."
if (-not $health.configured) {
  Write-Host ""
  Write-Host "It is not configured yet: config.json or cf-api-token is missing or incomplete." -ForegroundColor DarkYellow
  Write-Host "See README.md, 'Configuring it'. Then check what it says with:" -ForegroundColor DarkYellow
  Write-Host "  ssh $UmbrelHost 'docker logs --tail 20 ${appId}_server_1'" -ForegroundColor DarkYellow
}
