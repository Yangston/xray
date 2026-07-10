$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path ".").Path
$backendPort = 8000
$frontendPort = 3000
$proxyPort = 3002
$ngrokApiPort = 4040
$sensorLogPort = 52426

function Resolve-Tool($name, $installHint) {
  $tool = Get-Command $name -ErrorAction SilentlyContinue
  if (-not $tool) {
    Write-Host "$name is not installed or is not on PATH."
    if ($installHint) {
      Write-Host $installHint
    }
    exit 1
  }
  return $tool
}

function Get-DotEnvValue($name) {
  $paths = @(".env", "backend/.env")
  foreach ($path in $paths) {
    if (-not (Test-Path $path)) {
      continue
    }

    $line = Get-Content $path | Where-Object {
      $_ -match "^\s*$([regex]::Escape($name))\s*="
    } | Select-Object -First 1

    if ($line) {
      $value = ($line -replace "^\s*$([regex]::Escape($name))\s*=\s*", "").Trim()
      return $value.Trim('"').Trim("'")
    }
  }

  return $null
}

function Get-TcpListenOwners($port) {
  $lines = netstat -ano -p tcp | Select-String ":$port\s+.*LISTENING"
  $owners = @()
  foreach ($line in $lines) {
    $parts = ($line.Line.Trim() -split "\s+")
    if ($parts.Length -ge 5) {
      $owners += [int]$parts[-1]
    }
  }
  return $owners | Sort-Object -Unique
}

function Get-UdpPortOwners($port) {
  $lines = netstat -ano -p udp | Select-String ":$port\s"
  $owners = @()
  foreach ($line in $lines) {
    $parts = ($line.Line.Trim() -split "\s+")
    if ($parts.Length -ge 4) {
      $owners += [int]$parts[-1]
    }
  }
  return $owners | Sort-Object -Unique
}

function Get-ProcessDetails($processId) {
  try {
    return Get-CimInstance Win32_Process -Filter "ProcessId = $processId"
  }
  catch {
    return $null
  }
}

function Format-ProcessDetails($processId) {
  $details = Get-ProcessDetails $processId
  if (-not $details) {
    return "PID $processId (process details unavailable)"
  }

  $commandLine = $details.CommandLine
  if (-not $commandLine) {
    $commandLine = $details.ExecutablePath
  }
  if (-not $commandLine) {
    $commandLine = $details.Name
  }

  return "PID $processId $($details.Name): $commandLine"
}

function Test-UvicornReloadParent($processId) {
  try {
    $children = @(Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -eq $processId })
  }
  catch {
    return $false
  }

  if ($children.Length -eq 0) {
    return $false
  }

  foreach ($child in $children) {
    $commandLine = "$($child.CommandLine)".ToLowerInvariant()
    if ($child.Name -ne "python.exe" -or -not $commandLine.Contains("multiprocessing.spawn") -or -not $commandLine.Contains("parent_pid=$processId")) {
      return $false
    }
  }

  return $true
}

function Get-ChildProcessIds($processId) {
  try {
    return @(Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -eq $processId } | Select-Object -ExpandProperty ProcessId)
  }
  catch {
    return @()
  }
}

function Get-DescendantProcessIds($processId) {
  $descendants = @()
  foreach ($childId in (Get-ChildProcessIds $processId)) {
    $descendants += $childId
    $descendants += Get-DescendantProcessIds $childId
  }
  return @($descendants | Sort-Object -Unique)
}

function Test-PlaceLensProcess($processId, $label) {
  $details = Get-ProcessDetails $processId
  if (-not $details) {
    if ($label -eq "backend port $backendPort" -and (Test-UvicornReloadParent $processId)) {
      return $true
    }
    return $false
  }

  $commandLine = "$($details.CommandLine) $($details.ExecutablePath)".ToLowerInvariant()
  $root = $repoRoot.ToLowerInvariant()

  if ($commandLine.Contains($root)) {
    return $true
  }

  if ($commandLine.Contains("scripts/ngrok-proxy.mjs") -or $commandLine.Contains("scripts\ngrok-proxy.mjs")) {
    return $true
  }

  if ($commandLine.Contains("app.main:app") -and $commandLine.Contains("backend")) {
    return $true
  }

  return $false
}

function Stop-PlaceLensOwners($label, $owners) {
  $owners = @($owners | Sort-Object -Unique)
  if ($owners.Length -eq 0) {
    return
  }

  $unrelated = @()
  foreach ($owner in $owners) {
    if (-not (Test-PlaceLensProcess $owner $label)) {
      $unrelated += $owner
    }
  }

  if ($unrelated.Length -gt 0) {
    Write-Host "$label is already owned by process(es) that do not look like Place Lens:"
    foreach ($owner in $unrelated) {
      Write-Host "  $(Format-ProcessDetails $owner)"
    }
    Write-Host "dev:ngrok will not stop unrelated local servers. Stop the process above or free the port, then retry."
    exit 1
  }

  $processIdsToStop = @()
  foreach ($owner in $owners) {
    $processIdsToStop += $owner
    if ($label -eq "backend port $backendPort") {
      $processIdsToStop += Get-ChildProcessIds $owner
    }
  }
  $processIdsToStop = @($processIdsToStop | Sort-Object -Unique)

  Write-Host "Reclaiming $label from stale Place Lens PID(s): $($processIdsToStop -join ', ')"
  foreach ($owner in $processIdsToStop) {
    try {
      Stop-Process -Id $owner -Force -ErrorAction Stop
    }
    catch {
      Write-Host "Could not stop PID ${owner}: $($_.Exception.Message)"
    }
  }
  Start-Sleep -Milliseconds 700
}

function Test-PortAvailable($port) {
  $listener = $null
  try {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Any, $port)
    $listener.Start()
    return $true
  }
  catch {
    return $false
  }
  finally {
    if ($listener) {
      $listener.Stop()
    }
  }
}

function Test-LoopbackPortAvailable($port) {
  $listener = $null
  try {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Parse("127.0.0.1"), $port)
    $listener.Start()
    return $true
  }
  catch {
    return $false
  }
  finally {
    if ($listener) {
      $listener.Stop()
    }
  }
}

function Get-NgrokTunnels {
  try {
    return Invoke-RestMethod -Uri "http://127.0.0.1:$ngrokApiPort/api/tunnels" -TimeoutSec 2
  }
  catch {
    return $null
  }
}

function Stop-StartedProcesses {
  foreach ($process in @($frontendProcess, $proxyProcess, $backendProcess, $ngrokProcess)) {
    if ($process) {
      $processIds = @((Get-DescendantProcessIds $process.Id), $process.Id) | ForEach-Object { $_ } | Sort-Object -Unique -Descending
      foreach ($processId in $processIds) {
        try {
          Stop-Process -Id $processId -Force -ErrorAction Stop
        }
        catch {
          if ((Get-Process -Id $processId -ErrorAction SilentlyContinue)) {
            Write-Host "Could not stop PID ${processId}: $($_.Exception.Message)"
          }
        }
      }
    }
  }
}

function Write-RecentLog($label, $path) {
  if (Test-Path $path) {
    Write-Host ""
    Write-Host "Recent $label log:"
    Get-Content $path -Tail 30
  }
}

function Test-HttpReady($url) {
  try {
    $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3
    return [int]$response.StatusCode -ge 200 -and [int]$response.StatusCode -lt 500
  }
  catch {
    return $false
  }
}

function Wait-HttpReady($label, $url, $timeoutSeconds) {
  for ($i = 0; $i -lt $timeoutSeconds; $i++) {
    if (Test-HttpReady $url) {
      return
    }
    Start-Sleep -Seconds 1
  }

  Write-Host "$label did not respond at $url within $timeoutSeconds seconds."
  Write-RecentLog "backend error" $backendErrLog
  Write-RecentLog "frontend error" $frontendErrLog
  Write-RecentLog "proxy error" $proxyErrLog
  exit 1
}

function Get-LanAddresses {
  return Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object {
      $_.IPAddress -notlike "127.*" -and
      $_.IPAddress -notlike "169.254.*" -and
      $_.PrefixOrigin -ne "WellKnown"
    } |
    Select-Object -ExpandProperty IPAddress
}

if (-not (Test-Path "backend/.venv/Scripts/python.exe")) {
  Write-Host "backend/.venv is missing. Run npm run setup first."
  exit 1
}

$node = Resolve-Tool "node" $null
$npm = Resolve-Tool "npm.cmd" $null
$ngrok = Resolve-Tool "ngrok" "Install it from https://ngrok.com/download."

$repoConfig = (Resolve-Path "ngrok.yml").Path
$defaultConfig = Join-Path $env:LOCALAPPDATA "ngrok\ngrok.yml"
$configArg = $repoConfig
if (Test-Path $defaultConfig) {
  $configArg = "$defaultConfig,$repoConfig"
}

$ngrokAuthToken = $env:NGROK_AUTH_TOKEN
if (-not $ngrokAuthToken) {
  $ngrokAuthToken = $env:NGROK_AUTHTOKEN
}
if (-not $ngrokAuthToken) {
  $ngrokAuthToken = Get-DotEnvValue "NGROK_AUTH_TOKEN"
}
if (-not $ngrokAuthToken) {
  $ngrokAuthToken = Get-DotEnvValue "NGROK_AUTHTOKEN"
}

$existingNgrok = Get-NgrokTunnels
if ($existingNgrok -and $existingNgrok.tunnels) {
  $tunnelSummaries = $existingNgrok.tunnels | ForEach-Object {
    $addr = if ($_.config -and $_.config.addr) { $_.config.addr } else { "unknown-upstream" }
    "  $($_.name): $($_.public_url) -> $addr"
  }

  $placeLensTunnels = @($existingNgrok.tunnels | Where-Object {
    $_.name -like "place-lens*" -or ($_.config -and $_.config.addr -match ":?$proxyPort$")
  })

  if ($placeLensTunnels.Length -eq $existingNgrok.tunnels.Length) {
    Write-Host "Stopping stale Place Lens ngrok agent on http://127.0.0.1:$ngrokApiPort."
    Write-Host "Existing tunnels:"
    $tunnelSummaries | ForEach-Object { Write-Host $_ }
    Stop-PlaceLensOwners "ngrok API port $ngrokApiPort" (Get-TcpListenOwners $ngrokApiPort)
  }
  else {
    Write-Host "An ngrok agent is already running on http://127.0.0.1:$ngrokApiPort with unrelated tunnels:"
    $tunnelSummaries | ForEach-Object { Write-Host $_ }
    Write-Host "dev:ngrok will not stop unrelated ngrok tunnels."
    exit 1
  }
}
else {
  Stop-PlaceLensOwners "ngrok API port $ngrokApiPort" (Get-TcpListenOwners $ngrokApiPort)
}

Stop-PlaceLensOwners "frontend port $frontendPort" (Get-TcpListenOwners $frontendPort)
Stop-PlaceLensOwners "backend port $backendPort" (Get-TcpListenOwners $backendPort)
Stop-PlaceLensOwners "local ngrok proxy port $proxyPort" (Get-TcpListenOwners $proxyPort)
Stop-PlaceLensOwners "SensorLog UDP port $sensorLogPort" (Get-UdpPortOwners $sensorLogPort)

if (-not (Test-PortAvailable $frontendPort)) {
  Write-Host "Frontend port $frontendPort is still unavailable after cleanup."
  exit 1
}
if (-not (Test-PortAvailable $backendPort)) {
  Write-Host "Backend port $backendPort is still unavailable after cleanup."
  exit 1
}
if (-not (Test-LoopbackPortAvailable $proxyPort)) {
  Write-Host "Local ngrok proxy port $proxyPort is still unavailable after cleanup."
  exit 1
}

$runId = Get-Date -Format "yyyyMMdd-HHmmss"
$backendLog = Join-Path $repoRoot "backend-ngrok-$runId.log"
$backendErrLog = Join-Path $repoRoot "backend-ngrok-$runId.err.log"
$frontendLog = Join-Path $repoRoot "frontend-ngrok-$runId.log"
$frontendErrLog = Join-Path $repoRoot "frontend-ngrok-$runId.err.log"
$proxyLog = Join-Path $repoRoot "ngrok-proxy-$runId.log"
$proxyErrLog = Join-Path $repoRoot "ngrok-proxy-$runId.err.log"
$ngrokLog = Join-Path $repoRoot "ngrok-dev-$runId.log"

$ngrokCorsRegex = '(^https?://(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}|100\.\d{1,3}\.\d{1,3}\.\d{1,3})(:\d+)?$)|(^https://.*\.ngrok-free\.app$)|(^https://.*\.ngrok-free\.dev$)|(^https://.*\.ngrok\.app$)'
$env:CORS_ORIGIN_REGEX = $ngrokCorsRegex
$env:NEXT_PUBLIC_API_BASE_URL = "same-origin"
$env:NGROK_PROXY_PORT = "$proxyPort"
$env:FRONTEND_HOST = "127.0.0.1"
$env:FRONTEND_PORT = "$frontendPort"
$env:BACKEND_HOST = "127.0.0.1"
$env:BACKEND_PORT = "$backendPort"

Write-Host "Starting backend on http://localhost:$backendPort"
$backendProcess = Start-Process -FilePath "backend/.venv/Scripts/python.exe" `
  -ArgumentList "-m", "uvicorn", "app.main:app", "--app-dir", "backend", "--reload", "--host", "0.0.0.0", "--port", "$backendPort" `
  -WorkingDirectory $repoRoot `
  -RedirectStandardOutput $backendLog `
  -RedirectStandardError $backendErrLog `
  -WindowStyle Hidden `
  -PassThru

Write-Host "Starting frontend on http://localhost:$frontendPort"
$frontendProcess = Start-Process -FilePath $npm.Source `
  -ArgumentList "--prefix", "frontend", "run", "dev" `
  -WorkingDirectory $repoRoot `
  -RedirectStandardOutput $frontendLog `
  -RedirectStandardError $frontendErrLog `
  -WindowStyle Hidden `
  -PassThru

Write-Host "Starting local ngrok proxy on http://127.0.0.1:$proxyPort"
$proxyProcess = Start-Process -FilePath $node.Source `
  -ArgumentList "scripts/ngrok-proxy.mjs" `
  -WorkingDirectory $repoRoot `
  -RedirectStandardOutput $proxyLog `
  -RedirectStandardError $proxyErrLog `
  -WindowStyle Hidden `
  -PassThru

Write-Host "Starting ngrok endpoint from ngrok.yml"
$ngrokArgs = @("start", "--all", "--config", $configArg, "--log", $ngrokLog)
if ($ngrokAuthToken) {
  $ngrokArgs += @("--authtoken", $ngrokAuthToken)
}

$ngrokProcess = Start-Process -FilePath $ngrok.Source `
  -ArgumentList $ngrokArgs `
  -WorkingDirectory $repoRoot `
  -WindowStyle Hidden `
  -PassThru

$publicUrl = $null
$lastTunnelSummary = $null

try {
  for ($i = 0; $i -lt 75; $i++) {
    if ($backendProcess.HasExited) {
      Write-Host "Backend exited before dev:ngrok was ready."
      Write-RecentLog "backend error" $backendErrLog
      exit 1
    }

    if ($frontendProcess.HasExited) {
      Write-Host "Frontend exited before dev:ngrok was ready."
      Write-RecentLog "frontend error" $frontendErrLog
      exit 1
    }

    if ($proxyProcess.HasExited) {
      Write-Host "Local ngrok proxy exited before dev:ngrok was ready."
      Write-RecentLog "proxy error" $proxyErrLog
      exit 1
    }

    if ($ngrokProcess.HasExited) {
      Write-Host "ngrok exited before the tunnel was ready."
      Write-RecentLog "ngrok" $ngrokLog
      exit 1
    }

    $response = Get-NgrokTunnels
    if ($response -and $response.tunnels) {
      $lastTunnelSummary = $response.tunnels | ForEach-Object {
        $addr = if ($_.config -and $_.config.addr) { $_.config.addr } else { "unknown-upstream" }
        "$($_.name): $($_.public_url) -> $addr"
      }

      $tunnel = $response.tunnels | Where-Object {
        $_.name -like "place-lens*" -or ($_.config -and $_.config.addr -match ":?$proxyPort$")
      } | Select-Object -First 1

      if ($tunnel -and $tunnel.public_url -and $tunnel.public_url.StartsWith("https://")) {
        $publicUrl = $tunnel.public_url.TrimEnd("/")
        break
      }
    }

    if ($i -eq 5 -or $i -eq 15 -or $i -eq 30 -or $i -eq 50) {
      Write-Host "Waiting for ngrok tunnel..."
      if ($lastTunnelSummary) {
        $lastTunnelSummary | ForEach-Object { Write-Host "  $_" }
      }
    }

    Start-Sleep -Seconds 1
  }

  if (-not $publicUrl) {
    Write-Host "Could not discover an HTTPS ngrok tunnel from http://127.0.0.1:$ngrokApiPort/api/tunnels."
    if ($lastTunnelSummary) {
      Write-Host ""
      Write-Host "Tunnels discovered:"
      $lastTunnelSummary | ForEach-Object { Write-Host "  $_" }
    }
    Write-RecentLog "ngrok" $ngrokLog
    exit 1
  }

  Wait-HttpReady "Frontend" "http://127.0.0.1:$frontendPort" 45
  Wait-HttpReady "Backend" "http://127.0.0.1:$backendPort/health" 20
  Wait-HttpReady "Local ngrok proxy" "http://127.0.0.1:$proxyPort/api/sensorlog/status" 20

  $lanAddresses = @(Get-LanAddresses)

  Write-Host ""
  Write-Host "Place Lens ngrok URL: $publicUrl"
  Write-Host "SensorLog debug URL:  $publicUrl/sensorlog-debug"
  Write-Host ""
  Write-Host "Local URLs:"
  Write-Host "  Frontend: http://localhost:$frontendPort"
  Write-Host "  Backend:  http://localhost:$backendPort/health"
  Write-Host "  Proxy:    http://127.0.0.1:$proxyPort/api/sensorlog/status"
  Write-Host "  Status:   local frontend/backend/proxy verified"
  Write-Host ""
  if ($lanAddresses.Length -gt 0) {
    Write-Host "SensorLog UDP target for your phone:"
    foreach ($address in $lanAddresses) {
      Write-Host "  $address`:$sensorLogPort"
    }
  }
  else {
    Write-Host "No LAN IPv4 address found for SensorLog. Make sure Wi-Fi/Ethernet is connected."
  }
  Write-Host ""
  Write-Host "Open the Place Lens ngrok URL on the phone. Press Ctrl+C here to stop all dev:ngrok processes."
  Write-Host "Logs:"
  Write-Host "  Backend:  $backendLog"
  Write-Host "  Frontend: $frontendLog"
  Write-Host "  Proxy:    $proxyLog"
  Write-Host "  ngrok:    $ngrokLog"

  if ($env:DEV_NGROK_EXIT_AFTER_READY -eq "1") {
    Write-Host "DEV_NGROK_EXIT_AFTER_READY=1; stopping dev:ngrok after readiness check."
    exit 0
  }

  while ($true) {
    if ($backendProcess.HasExited) {
      Write-Host "Backend exited."
      Write-RecentLog "backend error" $backendErrLog
      exit 1
    }
    if ($frontendProcess.HasExited) {
      Write-Host "Frontend exited."
      Write-RecentLog "frontend error" $frontendErrLog
      exit 1
    }
    if ($proxyProcess.HasExited) {
      Write-Host "Local ngrok proxy exited."
      Write-RecentLog "proxy error" $proxyErrLog
      exit 1
    }
    if ($ngrokProcess.HasExited) {
      Write-Host "ngrok exited."
      Write-RecentLog "ngrok" $ngrokLog
      exit 1
    }
    Start-Sleep -Seconds 2
  }
}
finally {
  Stop-StartedProcesses
}
