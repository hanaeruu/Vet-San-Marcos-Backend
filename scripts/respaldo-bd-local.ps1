# Respaldo lógico de vet_san_marcos_local (sin tocar RDS).
$ErrorActionPreference = 'Stop'
$dbName = 'vet_san_marcos_local'
$pgHost = '127.0.0.1'
$pgPort = '5432'
$superUser = 'postgres'
$pgDump = 'C:\Program Files\PostgreSQL\18\bin\pg_dump.exe'

if (-not $env:PG_SUPERUSER_PASSWORD) {
  throw 'Define PG_SUPERUSER_PASSWORD (solo sesión local).'
}
if (-not (Test-Path $pgDump)) {
  throw "No se encontró pg_dump en $pgDump"
}

$destino = Join-Path $PSScriptRoot "backups"
New-Item -ItemType Directory -Force -Path $destino | Out-Null
$marca = Get-Date -Format 'yyyyMMdd-HHmmss'
$archivo = Join-Path $destino "${dbName}-${marca}.sql"

$env:PGPASSWORD = $env:PG_SUPERUSER_PASSWORD
& $pgDump -h $pgHost -p $pgPort -U $superUser -d $dbName -F p -f $archivo
Write-Host "Respaldo creado: $archivo"