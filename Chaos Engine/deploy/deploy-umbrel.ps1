# Builds the Chaos Engine on this PC and updates the Umbrel app over SSH.
# Usage: .\deploy\deploy-umbrel.ps1 [-UmbrelHost umbrel@umbrel.local]
#
# The Engine runs on the Umbrel as a proper app (store: umbraxakar), so this script does
# NOT run its own docker compose any more. It ships a new image into the box's private
# registry and recreates the app's container in place, leaving umbreld's view of the app
# intact.
#
# The campaign's data lives in the app's own directory on the Umbrel
# (~/umbrel/app-data/umbraxakar-chaos-engine/data) and is never touched by a deploy.
param(
  [string]$UmbrelHost = $(if ($env:CHAOS_UMBREL_HOST) { $env:CHAOS_UMBREL_HOST } else { 'umbrel@umbrel.local' }),
  [string]$TailscaleIp = '100.78.163.65'
)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$appId = 'umbraxakar-chaos-engine'
$image = 'chaos-engine'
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
# PowerShell raises a NativeCommandError when a native program writes to stderr while
# $ErrorActionPreference is 'Stop' — and `*> $null` does not prevent it. A plain
# `& docker info` probe therefore kills the run with a wall of red instead of going on to
# start Docker Desktop, which is exactly the case it was written to handle.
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
Run npx @('ng', 'test', '--watch=false')
Run node @('--test', 'tools/serve.test.mjs')

Step 'Building the app'
Run npx @('ng', 'build', '--configuration', 'production')

Step 'Building the image'
Run docker @('build', '-q', '-t', "${image}:latest", '.')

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

# ------------------------------------------------------------ swap it in
# umbreld only pulls on install and on update, so a new `:latest` in the registry is not
# picked up by a restart. Recreating the service with umbreld's own compose files keeps
# the container name, the project and the app proxy exactly as umbreld expects.
#
# Note the backtick before $HOME: it must reach the remote shell unexpanded, or this PC's
# own home directory is pasted into a Linux path.
Step 'Recreating the app container on the Umbrel'
$legacy = '/opt/umbreld/source/modules/apps/legacy-compat'
# APP_DATA_DIR must be exported here. umbreld sets it in the environment when it runs
# compose itself; it is NOT resolved into the generated file, which still contains the
# literal ${APP_DATA_DIR}. Without it the data volume binds to a blank path, the container
# comes up healthy on an empty /data, and the campaign's autosave quietly disappears.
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

Step 'Checking it answers, and that the campaign data is still there'
$ok = $false
for ($i = 0; $i -lt 20 -and -not $ok; $i++) {
  Start-Sleep -Seconds 1
  try { $ok = (Invoke-RestMethod -TimeoutSec 3 "http://${lanName}:7400/api/health").storage -eq 'server' } catch { }
}
if (-not $ok) { Fail "Updated, but http://${lanName}:7400 is not answering yet. Check it with: ssh $UmbrelHost 'docker logs ${appId}_server_1'" }

# A deploy must never cost the campaign its state, so say out loud that it survived.
try {
  $save = Invoke-RestMethod -TimeoutSec 5 "http://${lanName}:7400/api/autosave"
  $when = $save.savedAt
  Write-Host "`nThe Chaos Engine is live, and its autosave is intact (saved $when)." -ForegroundColor Green
} catch {
  Write-Host "`nThe Chaos Engine is live, but it reports NO autosave." -ForegroundColor Red
  Write-Host "If there should be one, check ~/umbrel/app-data/$appId/data on the Umbrel before playing." -ForegroundColor Red
}

Write-Host "  At home:         http://${lanName}:7400/dm   (TV: /table)"
Write-Host "  Over Tailscale:  http://${TailscaleIp}:7400/dm"
Write-Host "  Or the Chaos Engine tile on the Umbrel dashboard."
