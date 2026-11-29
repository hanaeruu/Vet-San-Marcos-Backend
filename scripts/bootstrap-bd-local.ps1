# Bootstrap PostgreSQL local aislado (Veterinaria San Marcos).
# Requisito: PostgreSQL 15+ (probado con 18) y variable PG_SUPERUSER_PASSWORD.
# NO conecta a RDS ni AWS. Operaciones destructivas: solo vet_san_marcos_local @ 127.0.0.1:5432.

$ErrorActionPreference = 'Stop'

$pgHost = '127.0.0.1'
$pgPort = '5432'
$dbName = 'vet_san_marcos_local'
$superUser = 'postgres'

$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
if (-not (Test-Path $psql)) {
  throw "No se encontró psql en $psql. Ajusta la ruta de PostgreSQL."
}

if (-not $env:PG_SUPERUSER_PASSWORD) {
  throw 'Define PG_SUPERUSER_PASSWORD con la clave del usuario postgres local (solo esta sesión).'
}

if ($dbName -notmatch '^vet_san_marcos_local$') {
  throw 'Nombre de base no permitido para operaciones destructivas.'
}
if ($pgHost -ne '127.0.0.1' -or $pgPort -ne '5432') {
  throw 'Bootstrap limitado a 127.0.0.1:5432.'
}

$env:PGPASSWORD = $env:PG_SUPERUSER_PASSWORD
$root = Split-Path $PSScriptRoot -Parent

. (Join-Path $PSScriptRoot 'lib\PsqlInvokePs51.ps1')

function Get-BasePsqlArgs {
  param([string]$Database = 'postgres')
  Get-PsqlBaseArgumentList -Database $Database -Exe $psql -User $superUser -PgHostName $pgHost -Port $pgPort
}

function Invoke-Psql {
  param(
    [Parameter(Mandatory)][string]$Label,
    [string]$Database = 'postgres',
    [string[]]$ExtraArgs = @(),
    [string]$StdinText = $null
  )
  $args = @(Get-BasePsqlArgs $Database) + @('-v', 'ON_ERROR_STOP=1') + $ExtraArgs
  [void](Invoke-PsqlRun -Label $Label -ArgumentList $args -Exe $psql -StdinText $StdinText)
}

function Invoke-PsqlScalar {
  param(
    [Parameter(Mandatory)][string]$Label,
    [Parameter(Mandatory)][string]$Query,
    [string]$Database = 'postgres'
  )
  $args = @(Get-BasePsqlArgs $Database) + @('-tAc', $Query)
  Invoke-PsqlRun -Label $Label -ArgumentList $args -Exe $psql -Scalar
}

function Get-SecureRandomBytes {
  param([Parameter(Mandatory)][int]$Count)
  if ($Count -lt 1) {
    throw 'Get-SecureRandomBytes requiere Count >= 1'
  }
  $bytes = New-Object byte[] $Count
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $rng.GetBytes($bytes)
  } finally {
    if ($null -ne $rng) {
      $rng.Dispose()
    }
  }
  return $bytes
}

function New-SecureAlphanumeric {
  param([int]$Length = 40)
  if ($Length -lt 8) {
    throw 'New-SecureAlphanumeric requiere Length >= 8'
  }
  $chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  $bytes = Get-SecureRandomBytes -Count $Length
  $out = New-Object char[] $Length
  for ($i = 0; $i -lt $Length; $i++) {
    $out[$i] = $chars[$bytes[$i] % $chars.Length]
  }
  return -join $out
}

function New-JwtSecret {
  $bytes = Get-SecureRandomBytes -Count 64
  $encoded = [Convert]::ToBase64String($bytes)
  if ($encoded.Length -lt 64) {
    throw 'JWT_SECRET generado es demasiado corto'
  }
  return $encoded.Replace('+', 'A').Replace('/', 'B').Replace('=', 'C')
}

function Assert-PostgresLocal {
  $entorno = Invoke-PsqlScalar -Label 'validar entorno local' -Query @"
SELECT CASE
  WHEN current_setting('port') <> '5432' THEN 'f'
  WHEN COALESCE(host(inet_client_addr()), '127.0.0.1') NOT IN ('127.0.0.1', '::1') THEN 'f'
  ELSE 't'
END;
"@
  if ($entorno -ne 't') {
    throw "La conexión no corresponde a PostgreSQL local en 127.0.0.1:5432 (entorno_local=$entorno). Se aborta antes de DROP/CREATE."
  }
  Write-Host 'Entorno local confirmado (cliente en loopback, puerto 5432).'
}

function Test-DevDatabaseExists {
  $exists = Invoke-PsqlScalar -Label 'consultar existencia base dev' -Query @"
SELECT 1 FROM pg_database WHERE datname = 'vet_san_marcos_local';
"@
  if ($exists -eq '1') {
    return $true
  }
  if ($exists -eq '') {
    return $false
  }
  throw "Resultado inesperado al consultar pg_database para vet_san_marcos_local: '$exists'"
}

Write-Host "Comprobando servidor en ${pgHost}:${pgPort}..."
Assert-PostgresLocal

if (Test-DevDatabaseExists) {
  Write-Host "Base $dbName existe; se recreará (solo esta instancia local)."
} else {
  Write-Host "Base $dbName no existe; se creará."
}

$vetAppPwd = if ($env:VET_APP_DEV_PASSWORD) { $env:VET_APP_DEV_PASSWORD } else { New-SecureAlphanumeric -Length 48 }
$jwtSecret = New-JwtSecret

Write-Host "Preparando base $dbName (aislada)..."
Invoke-Psql -Label 'terminar sesiones activas' -Database 'postgres' -ExtraArgs @(
  '-c',
  "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'vet_san_marcos_local' AND pid <> pg_backend_pid();"
)

Invoke-Psql -Label 'eliminar base anterior' -Database 'postgres' -ExtraArgs @(
  '-c', 'DROP DATABASE IF EXISTS vet_san_marcos_local;'
)

Invoke-Psql -Label 'crear base' -Database 'postgres' -ExtraArgs @(
  '-c', 'CREATE DATABASE vet_san_marcos_local OWNER postgres;'
)

$rolSqlPath = Join-Path $root 'db\local\00-crear-rol-dev.sql'
$rolSql = Get-Content $rolSqlPath -Raw
$rolSql = $rolSql -replace 'REEMPLAZAR_PASSWORD_DEV', ($vetAppPwd -replace "'", "''")
Invoke-Psql -Label 'rol vet_app' -Database 'postgres' -StdinText $rolSql

$pwdSql = $vetAppPwd -replace "'", "''"
Invoke-Psql -Label 'actualizar clave vet_app' -Database 'postgres' -ExtraArgs @(
  '-c', "ALTER ROLE vet_app WITH LOGIN PASSWORD '$pwdSql';"
)

# Orden validado: schema → citas/servicios → permisos → 04 (usuarios) → 05 (citas) → 06 (mascotas, usuarios, citas)
$orden = @(
  'db\schema.sql',
  'db\02-servicios-citas.sql',
  'db\03-permisos-manual.sql',
  'db\migrations\04-agenda-horarios.sql',
  'db\migrations\05-tecnico-asignaciones.sql',
  'db\migrations\06-fichas-clinicas.sql',
  'db\migrations\07-vacunacion.sql',
  'db\migrations\08-catalogo-servicios.sql',
  'db\migrations\09-inventario-productos.sql',
  'db\migrations\10-vacuna-inventario-enlace.sql'
)

foreach ($archivo in $orden) {
  $ruta = Join-Path $root $archivo
  if (-not (Test-Path $ruta)) {
    throw "Falta archivo SQL: $archivo"
  }
  Write-Host "Aplicando $archivo..."
  if ($archivo -eq 'db\schema.sql') {
    $ddl = (Get-Content $ruta -Raw) -replace '(?m)^\\restrict.*\r?\n', '' -replace '(?m)^\\unrestrict.*\r?\n', ''
    Invoke-Psql -Label $archivo -Database $dbName -StdinText $ddl
  } else {
    Invoke-Psql -Label $archivo -Database $dbName -ExtraArgs @('-f', $ruta)
  }
}

Write-Host 'Otorgando CONNECT y secuencias a vet_app...'
Invoke-Psql -Label 'grants vet_app' -Database $dbName -ExtraArgs @(
  '-c',
  @"
GRANT CONNECT ON DATABASE vet_san_marcos_local TO vet_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO vet_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, USAGE ON SEQUENCES TO vet_app;
"@
)

$envPath = Join-Path $root '.env.local'
@"
# Solo desarrollo local — NO subir a Git (generado por bootstrap-bd-local.ps1)
PORT=3000
HOST=127.0.0.1
FRONTEND_URL=http://localhost:5173
JWT_SECRET=$jwtSecret
DB_SSL=false
DB_HOST=$pgHost
DB_PORT=$pgPort
DB_NAME=$dbName
DB_USER=vet_app
DB_PASSWORD=$vetAppPwd
"@ | Set-Content -Encoding utf8 $envPath

Write-Host "OK. Base $dbName creada en ${pgHost}:${pgPort}."
Write-Host "Migraciones aplicadas: 02, 03, 04, 05, 06 (+ schema)."
Write-Host "Credenciales de aplicación guardadas solo en .env.local (gitignored)."
Write-Host 'Siguiente: node --env-file=.env.local scripts/validacion-bd-local.js'