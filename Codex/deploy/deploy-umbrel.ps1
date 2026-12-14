# Builds the Codex on this PC and updates the Umbrel app over SSH.
# Usage: .\deploy\deploy-umbrel.ps1 [-UmbrelHost umbrel@umbrel.local]
#
# The Codex runs on the Umbrel as a proper app (store: umbraxakar), so this script does
# NOT run its own docker compose any more. It pushes a new image to the box's private
# registry and recreates the app's container in place, leaving umbreld's view of the app
# intact.
param(
  [string]$UmbrelHost = $(if ($env:CHAOS_UMBREL_HOST) { $env:CHAOS_UMBREL_HOST } else { 'umbrel@umbrel.local' }),
  [string]$TailscaleIp = '100.78.163.65'
)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$appId = 'umbraxakar-codex'
$image = 'codex'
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
# $ErrorActionPreference is 'Stop' — and `*> $null` does not prevent it. So a plain
# `docker info` probe kills the run with a wall of red instead of going on to start
# Docker Desktop, which is exactly the case this script exists to handle.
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

# Note: every native call below names the executable with its extension — `curl.exe`, not
# `curl`. The launcher runs Windows PowerShell 5.1, where `curl` is an alias for
# Invoke-WebRequest and silently swallows curl's flags.
if (-not (Probe ssh @('-o', 'BatchMode=yes', $UmbrelHost, 'curl -sf -m 5 http://127.0.0.1:5000/v2/ >/dev/null'))) {
  Fail @"
The private registry is not answering on the Umbrel.
Start it with:
  ssh $UmbrelHost 'cd ~/registry && docker compose up -d'
"@
}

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
Run npx @('vitest', 'run')
Run node @('--test', 'tools/serve.check.mjs', 'tools/dist.check.mjs')

# The player payload, always. The Umbrel sits on the LAN and the tailnet with no login in
# front of it, so what it serves is what the party can read. `build:player` regenerates
# npcs.json and the portraits from the archive for the player audience and then builds;
# a plain `ng build` would ship whatever npcs.json held, which in development is the DM's.
Step 'Building the player edition from the archive'
Run npm @('run', 'build:player')

# Every payload the build carries: the NPCs, and the Company, Items and Abilities.
foreach ($payload in 'npcs', 'players', 'items', 'abilities') {
  $file = "dist/codex/browser/assets/$payload.json"
  if (-not (Test-Path $file)) {
    Fail "Stopped: the build has no $payload.json. Nothing on the Umbrel was changed."
  }
  $shipped = Get-Content -Raw $file | ConvertFrom-Json
  if ($shipped.audience -ne 'player') {
    Fail "Stopped: $payload.json holds the '$($shipped.audience)' payload, not the player one. Nothing on the Umbrel was changed."
  }
}

# And every file the build carries beside them. public/ is copied in wholesale, so a
# picture or a character sheet can ship without a payload naming it: a DM-only sheet (the
# DM-run characters' are never published), a withheld picture, something dropped in by
# hand. Every file under portraits/ and company/ must be one the player payloads publish.
$strays = & node tools/check-dist.mjs dist/codex/browser 2>&1
if ($LASTEXITCODE -ne 0) {
  $strays | ForEach-Object { Write-Host "  $_" }
  Fail 'Stopped: the build carries files the player edition does not publish. Nothing on the Umbrel was changed.'
}

Step 'Building the image'
Run docker @('build', '-q', '-t', "${image}:latest", '.')

# `build:player` left the player payload in src/assets and the player's portraits in
# public/. Put the DM's back, so the dev server on this PC shows the DM everything again.
Step 'Restoring the DM data for local development'
Run npm @('run', 'build:data')

# ------------------------------------------------------------ ship it to the box
# The image travels as a tarball and is pushed into the registry from the Umbrel itself,
# over its own loopback.
#
# Pushing straight from this PC through an SSH tunnel looks tidier and does not work:
# Docker Desktop runs its daemon inside a VM, so the daemon's 127.0.0.1 is the VM's
# loopback, not this machine's where the tunnel listens, and the push dies with
# "connection refused". Reaching the host as host.docker.internal instead trips Docker's
# insecure-registry rule, since only localhost and 127.0.0.0/8 may be plain http.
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

# ------------------------------------------------------------ first time only
# Until the app has been installed from the store there is no container to recreate. The
# image is now in the registry, which is all the install needs.
if (-not (Probe ssh @('-o', 'BatchMode=yes', $UmbrelHost, "test -f ~/umbrel/app-data/$appId/docker-compose.umbreld.yml"))) {
  Write-Host "`nThe image is in the Umbrel's registry, but the Codex is not installed yet." -ForegroundColor Green
  Write-Host "Install it once from the Umbrel dashboard: App Store, Umbraxakar, The Codex."
  exit 0
}

# ------------------------------------------------------------ swap it in
# umbreld only pulls on install and on update, so a new `:latest` in the registry is not
# picked up by a restart. Recreating the service with umbreld's own compose files keeps
# the container name, the project and the app proxy exactly as umbreld expects.
Step 'Recreating the app container on the Umbrel'
$legacy = '/opt/umbreld/source/modules/apps/legacy-compat'
# APP_DATA_DIR must be exported here. umbreld sets it in the environment when it runs
# compose itself; it is NOT resolved into the generated file, which still contains the
# literal ${APP_DATA_DIR}. The Codex has no volume today, but an app that gains one and
# omits this comes up healthy on an empty directory, which is how the Engine lost sight
# of its autosave once.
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
$ok = $false
for ($i = 0; $i -lt 20 -and -not $ok; $i++) {
  Start-Sleep -Seconds 1
  try { $ok = (Invoke-RestMethod -TimeoutSec 3 "http://${lanName}:7402/api/health").app -eq 'codex' } catch { }
}
if (-not $ok) { Fail "Updated, but http://${lanName}:7402 is not answering yet. Check it with: ssh $UmbrelHost 'docker logs ${appId}_server_1'" }

Write-Host "`nThe Codex is live on the Umbrel (player edition)." -ForegroundColor Green
Write-Host "  At home:         http://${lanName}:7402/   (the Forge: /forge)"
Write-Host "  Over Tailscale:  http://${TailscaleIp}:7402/"
Write-Host "  Or the Codex tile on the Umbrel dashboard."
