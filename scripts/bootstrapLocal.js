'use strict'

const BASES_PREDETERMINADAS = [
  'vet_san_marcos_local',
  'vet_san_marcos_mati_test',
]

const HOSTS_LOCALES = ['localhost', '127.0.0.1', '::1']

function basesAutorizadasBootstrap(env = process.env) {
  const texto = String(env.BOOTSTRAP_DB_ALLOWLIST ?? '').trim()

  if (!texto) {
    return new Set(BASES_PREDETERMINADAS)
  }

  const lista = texto
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)

  if (lista.length === 0) {
    return new Set(BASES_PREDETERMINADAS)
  }

  return new Set(lista)
}

function validarEntornoBootstrap(env = process.env) {
  const host = String(env.DB_HOST || '').trim().toLowerCase()
  const puerto = Number(env.DB_PORT || 5432)

  if (env.BOOTSTRAP_ADMIN_ALLOWED !== 'true') {
    throw new Error('Bootstrap no autorizado. Solicita autorización explícita.')
  }

  if (env.NODE_ENV === 'production') {
    throw new Error('Bootstrap bloqueado en producción.')
  }

  if (!HOSTS_LOCALES.includes(host)) {
    throw new Error('Solo se permite una conexión PostgreSQL local.')
  }

  if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) {
    throw new Error('DB_PORT no es válido para bootstrap.')
  }

  if (env.DB_SSL !== 'false') {
    throw new Error('El bootstrap local exige DB_SSL=false.')
  }

  const nombreBase = String(env.DB_NAME || '').trim()
  const permitidas = basesAutorizadasBootstrap(env)

  if (!permitidas.has(nombreBase)) {
    throw new Error('La base de datos no está en la lista local autorizada para bootstrap.')
  }

  if (!env.DB_USER || !env.DB_PASSWORD) {
    throw new Error('DB_USER y DB_PASSWORD son obligatorios para bootstrap.')
  }

  return {
    nombreBase,
    usuarioEsperado: String(env.DB_USER).trim(),
  }
}

function validarIdentidadConexion(identidad, env = process.env) {
  const { nombreBase, usuarioEsperado } = validarEntornoBootstrap(env)

  if (
    identidad.database !== nombreBase ||
    identidad.role !== usuarioEsperado
  ) {
    throw new Error('La conexión no corresponde al entorno autorizado.')
  }
}

module.exports = {
  BASES_PREDETERMINADAS,
  HOSTS_LOCALES,
  basesAutorizadasBootstrap,
  validarEntornoBootstrap,
  validarIdentidadConexion,
}