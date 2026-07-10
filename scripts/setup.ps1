$ErrorActionPreference = "Stop"

Write-Host "Installing frontend dependencies..."
npm --prefix frontend install

Write-Host "Creating backend virtual environment..."
if (-not (Test-Path "backend/.venv")) {
  python -m venv backend/.venv
}

Write-Host "Installing backend dependencies..."
& backend/.venv/Scripts/python -m pip install --upgrade pip
& backend/.venv/Scripts/python -m pip install -r backend/requirements-dev.txt

Write-Host "Setup complete."
