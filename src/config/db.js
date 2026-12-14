
const { Pool } = require('pg')
const { readFileSync } = require('node:fs')

const estado = {
  pool: null,
}

function crearPool() {
  const host = String(process.env.DB_HOST || '').trim()
  const modoSSL = String(process.env.DB_SSL || 'true')
    .trim()
    .toLowerCase()

  const sslHabilitado = modoSSL === 'true'
  const puerto = Number(process.env.DB_PORT || 5432)

  // Validar que la configuracion de la base este completa.
  const faltan = [
    'DB_NAME',
    'DB_USER',
    'DB_PASSWORD',
  ].filter((clave) => !process.env[clave])

  if (!host) {
    faltan.push('DB_HOST')
  }

  if (modoSSL !== 'true' && modoSSL !== 'false') {
    throw new Error('DB_SSL debe ser true o false')
  }

  if (sslHabilitado && !process.env.DB_CA_FILE) {
    faltan.push('DB_CA_FILE')
  }

  if (faltan.length > 0) {
    const error = new Error(
      `Faltan variables de configuracion PostgreSQL: ${faltan.join(', ')}`
    )
    error.code = 'DB_CONFIG'
    throw error
  }

  if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) {
    throw new Error('DB_PORT no es valido')
  }

  // Sin SSL solo se permiten conexiones a PostgreSQL local.
  const hostsLocales = ['127.0.0.1', 'localhost', '::1']
  const esLocal = hostsLocales.includes(host.toLowerCase())

  if (!sslHabilitado && !esLocal) {
    throw new Error(
      'Conexiones sin SSL solamente permitidas en localhost'
    )
  }

  // Configuracion unica del pool para todos los modulos.
  const config = {
    host,
    port: puerto,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    max: 2,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 10000,
  }

  if (sslHabilitado) {
    config.ssl = {
      ca: readFileSync(process.env.DB_CA_FILE, 'utf8'),
      rejectUnauthorized: true,
    }
  } else {
    config.ssl = false
  }

  const pool = new Pool(config)

  pool.on('error', (error) => {
    console.error('Error de pool:', error.code || 'DB_ERROR')
  })

  return pool
}

function obtenerPool() {
  if (!estado.pool) {
    estado.pool = crearPool()
  }

  return estado.pool
}

function query(texto, params) {
  return obtenerPool().query(texto, params)
}

function connect() {
  return obtenerPool().connect()
}

async function comprobarConexion() {
  const resultado = await query('SELECT 1 AS ok')

  if (!resultado || resultado.rowCount !== 1) {
    throw new Error('La base no respondio')
  }
}

function usarPool(falso) {
  estado.pool = falso
}

async function cerrarPool() {
  if (estado.pool) {
    const pool = estado.pool
    estado.pool = null
    await pool.end()
  }
}

module.exports = {
  query,
  connect,
  comprobarConexion,
  usarPool,
  cerrarPool,
}
