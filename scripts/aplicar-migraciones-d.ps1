# Aplica migraciones 08–10 sin bootstrap destructivo.
# Solo vet_san_marcos_local @ 127.0.0.1:5432.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'lib\PsqlInvokePs51.ps1')

$pgHost = '127.0.0.1'
$pgPort = '5432'
$dbName = 'vet_san_marcos_local'
$superUser = 'postgres'
$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'

if ($dbName -ne 'vet_san_marcos_local' -or $pgHost -ne '127.0.0.1') {
  throw 'Destino no permitido: solo 127.0.0.1/vet_san_marcos_local'
}

if (-not $env:PG_SUPERUSER_PASSWORD) {
  throw 'Define PG_SUPERUSER_PASSWORD (solo esta sesión).'
}
if (-not (Test-Path $psql)) {
  throw "No se encontró psql en $psql"
}

$env:PGPASSWORD = $env:PG_SUPERUSER_PASSWORD
$root = Split-Path $PSScriptRoot -Parent

$registroSql = @"
CREATE TABLE IF NOT EXISTS public.schema_migraciones_local (
    nombre character varying(120) PRIMARY KEY,
    aplicada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
GRANT SELECT, INSERT ON public.schema_migraciones_local TO vet_app;
"@

$argsBase = Get-PsqlBaseArgumentList -Database $dbName -Exe $psql -User $superUser -PgHostName $pgHost -Port $pgPort
Invoke-PsqlRun -Label 'schema_migraciones_local' -Exe $psql -ArgumentList ($argsBase + @('-v', 'ON_ERROR_STOP=1')) -StdinText $registroSql | Out-Null

$migs = @(
  '08-catalogo-servicios.sql',
  '09-inventario-productos.sql',
  '10-vacuna-inventario-enlace.sql'
)

foreach ($m in $migs) {
  $ya = Invoke-PsqlRun -Label "check-$m" -Exe $psql -ArgumentList ($argsBase + @('-v', 'ON_ERROR_STOP=1', '-t', '-A')) -StdinText "SELECT 1 FROM public.schema_migraciones_local WHERE nombre = '$m' LIMIT 1;" -Scalar
  if ($ya -eq '1') {
    Write-Host "Omitida (ya aplicada): $m"
    continue
  }

  $ruta = Join-Path $root "db\migrations\$m"
  if (-not (Test-Path $ruta)) {
    throw "Falta archivo: $ruta"
  }

  Write-Host "Aplicando $m ..."
  $argList = Get-PsqlBaseArgumentList -Database $dbName -Exe $psql -User $superUser -PgHostName $pgHost -Port $pgPort
  $argList += @('-v', 'ON_ERROR_STOP=1', '-f', $ruta)
  Invoke-PsqlRun -Label $m -Exe $psql -ArgumentList $argList | Out-Null

  $ins = "INSERT INTO public.schema_migraciones_local (nombre) VALUES ('$m') ON CONFLICT (nombre) DO NOTHING;"
  Invoke-PsqlRun -Label "registro-$m" -Exe $psql -ArgumentList ($argsBase + @('-v', 'ON_ERROR_STOP=1')) -StdinText $ins | Out-Null
}

Write-Host 'Migraciones D aplicadas o verificadas.'