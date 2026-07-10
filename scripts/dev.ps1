$ErrorActionPreference = "Stop"

if (-not (Test-Path "backend/.venv/Scripts/python.exe")) {
  Write-Host "backend/.venv is missing. Run npm run setup first."
  exit 1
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

$sensorLogPort = 52426
$sensorLogOwners = @(Get-UdpPortOwners $sensorLogPort)
if ($sensorLogOwners.Length -gt 0) {
  Write-Host "Reclaiming SensorLog UDP port $sensorLogPort from PID(s): $($sensorLogOwners -join ', ')"
  foreach ($owner in $sensorLogOwners) {
    try {
      Stop-Process -Id $owner -ErrorAction Stop
    }
    catch {
      Write-Host "Could not stop PID $owner. SensorLog may fail to bind: $($_.Exception.Message)"
    }
  }
  Start-Sleep -Milliseconds 500
}

$backendPort = 8000
while (-not (Test-PortAvailable $backendPort)) {
  $backendPort += 1
  if ($backendPort -gt 8010) {
    Write-Host "No free backend port found between 8000 and 8010."
    exit 1
  }
}

Write-Host "Backend API: http://localhost:$backendPort"
Write-Host "Frontend: http://localhost:3000"

$backend = Start-Process -FilePath "backend/.venv/Scripts/python.exe" `
  -ArgumentList "-m", "uvicorn", "app.main:app", "--app-dir", "backend", "--reload", "--host", "0.0.0.0", "--port", "$backendPort" `
  -WorkingDirectory (Get-Location) `
  -WindowStyle Hidden `
  -PassThru

try {
  $env:NEXT_PUBLIC_API_BASE_URL = "http://localhost:$backendPort"
  npm.cmd --prefix frontend run dev
}
finally {
  if ($backend -and -not $backend.HasExited) {
    Stop-Process -Id $backend.Id
  }
}
