const { Pool } = require('pg')
const { readFileSync } = require('node:fs')

const estado = {
  pool: null,
}

function crearPool() {
  const usarSsl = process.env.DB_SSL !== 'false'
  const obligatorias = ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD']
  if (usarSsl) {
    obligatorias.push('DB_CA_FILE')
  }

  const faltan = obligatorias.filter((clave) => !process.env[clave])

  if (faltan.length > 0) {
    const error = new Error('Faltan variables de conexión a PostgreSQL')
    error.code = 'DB_CONFIG'
    throw error
  }

  const config = {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    max: 2,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 10000,
  }

  if (usarSsl) {
    config.ssl = {
      ca: readFileSync(process.env.DB_CA_FILE, 'utf8'),
      rejectUnauthorized: true,
    }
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

// Se llama desde server.js antes de aceptar tráfico HTTP.
async function comprobarConexion() {
  const resultado = await query('SELECT 1 AS ok')
  if (!resultado || resultado.rowCount !== 1) {
    throw new Error('La base no respondió')
  }
}

// Las pruebas locales sustituyen el pool para no abrir una sesión en RDS.
function usarPool(falso) {
  estado.pool = falso
}

module.exports = {
  query,
  connect,
  comprobarConexion,
  usarPool,
}
