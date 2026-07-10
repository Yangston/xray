$addresses = Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object {
    $_.IPAddress -notlike "127.*" -and
    $_.IPAddress -notlike "169.254.*" -and
    $_.PrefixOrigin -ne "WellKnown"
  } |
  Select-Object -ExpandProperty IPAddress

if (-not $addresses) {
  Write-Host "No LAN IPv4 address found. Make sure Wi-Fi/Ethernet is connected."
  exit 1
}

Write-Host "Open one of these from your iPhone while it is on the same network:"
foreach ($address in $addresses) {
  Write-Host "  Frontend: http://$address`:3000"
  Write-Host "  Backend:  http://$address`:8000/health"
}
