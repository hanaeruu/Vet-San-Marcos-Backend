# Prueba NOTICE vs error SQL real (sin migraciones). Requiere PG_SUPERUSER_PASSWORD.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'lib\PsqlInvokePs51.ps1')

$pgHost = '127.0.0.1'
$pgPort = '5432'
$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'

if (-not $env:PG_SUPERUSER_PASSWORD) {
  throw 'Define PG_SUPERUSER_PASSWORD en esta sesión.'
}
$env:PGPASSWORD = $env:PG_SUPERUSER_PASSWORD

function Invoke-TestQuery {
  param([string]$Label, [string[]]$Extra)
  $base = Get-PsqlBaseArgumentList -Database 'postgres' -Exe $psql -User 'postgres' -PgHostName $pgHost -Port $pgPort
  $args = $base + @('-v', 'ON_ERROR_STOP=1') + $Extra
  Invoke-PsqlRun -Label $Label -ArgumentList $args -Exe $psql
}

Write-Host 'Prueba 1: RAISE NOTICE (stderr con aviso, código 0; sin DROP/CREATE)...'
try {
  Invoke-TestQuery -Label 'notice-probe' -Extra @(
    '-c',
    "DO `$`$ BEGIN RAISE NOTICE 'vet_sm_psql_notice_probe'; END `$`$;"
  )
  Write-Host 'OK_NOTICE_TEST'
} catch {
  Write-Host 'FAIL_NOTICE_TEST'
  throw
}

Write-Host 'Prueba 2: SQL inválido (esperado código distinto de 0)...'
$failed = $false
try {
  Invoke-TestQuery -Label 'sql-error' -Extra @('-c', 'SELECT no_existe_funcion_demo();')
  Write-Host 'FAIL_ERROR_TEST (debería haber fallado)'
  exit 1
} catch {
  $failed = $true
  if ($_.Exception.Message -notmatch 'código [1-9]') {
    Write-Host "FAIL_ERROR_TEST (mensaje inesperado): $($_.Exception.Message)"
    exit 1
  }
}
if ($failed) {
  Write-Host 'OK_ERROR_TEST'
}

$exists = Invoke-PsqlRun -Scalar -Label 'exists-check' -Exe $psql -ArgumentList (
  (Get-PsqlBaseArgumentList -Database 'postgres' -Exe $psql -User 'postgres' -PgHostName $pgHost -Port $pgPort) + @(
    '-tAc', "SELECT 1 FROM pg_database WHERE datname = 'vet_san_marcos_local';"
  )
)
if ($exists -eq '1') {
  Write-Host 'DB_EXISTS: vet_san_marcos_local está presente (creada en intento previo).'
} elseif ($exists -eq '') {
  Write-Host 'DB_EXISTS: no (DROP IF EXISTS no dejó base).'
} else {
  throw "DB_EXISTS: resultado inesperado '$exists'"
}

Write-Host 'TODAS_LAS_PRUEBAS_PSQL_OK'