
'use strict'

const db = require('../src/config/db')
const bcrypt = require('bcryptjs')
const readline = require('node:readline')

const BASE_LOCAL = 'vet_san_marcos_mati_test'
const USUARIO_LOCAL = 'vet_mati'
const PUERTO_LOCAL = 5433

function validarEntorno(env = process.env) {
  const hostsLocales = ['localhost', '127.0.0.1', '::1']
  const host = String(env.DB_HOST || '').toLowerCase()

  if (env.BOOTSTRAP_ADMIN_ALLOWED !== 'true') {
    throw new Error('Bootstrap no autorizado. Solicita autorización explícita.')
  }

  if (env.NODE_ENV === 'production') {
    throw new Error('Bootstrap bloqueado en producción.')
  }

  if (!hostsLocales.includes(host)) {
    throw new Error('Solo se permite una conexión PostgreSQL local.')
  }

  if (
    env.DB_NAME !== BASE_LOCAL ||
    env.DB_USER !== USUARIO_LOCAL ||
    Number(env.DB_PORT) !== PUERTO_LOCAL ||
    env.DB_SSL !== 'false'
  ) {
    throw new Error('La configuración no corresponde a la base local autorizada.')
  }
}

function validarDatos({ nombre, correo, contrasena }) {
  if (
    typeof nombre !== 'string' ||
    typeof correo !== 'string' ||
    typeof contrasena !== 'string'
  ) {
    throw new Error('Nombre, correo y contraseña son obligatorios.')
  }

  const nombreLimpio = nombre.trim()
  const correoLimpio = correo.trim().toLowerCase()

  if (
    !nombreLimpio ||
    nombreLimpio.length > 100 ||
    correoLimpio.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoLimpio) ||
    contrasena.length < 8 ||
    Buffer.byteLength(contrasena, 'utf8') > 72
  ) {
    throw new Error('Los datos ingresados no cumplen las validaciones.')
  }

  return { nombre: nombreLimpio, correo: correoLimpio }
}

function leerTexto(pregunta) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  })

  return new Promise((resolve) => {
    rl.question(pregunta, (respuesta) => {
      rl.close()
      resolve(respuesta)
    })
  })
}

function leerSecreto(pregunta) {
  const input = process.stdin

  if (!input.isTTY || typeof input.setRawMode !== 'function') {
    return Promise.reject(
      new Error('Debes ejecutar este comando desde una terminal interactiva.')
    )
  }

  return new Promise((resolve, reject) => {
    let valor = ''

    function finalizar(error) {
      input.off('data', procesar)
      input.setRawMode(false)
      input.pause()
      process.stdout.write('\n')

      if (error) reject(error)
      else resolve(valor)
    }

    function procesar(datos) {
      for (const caracter of datos.toString('utf8')) {
        if (caracter === '\u0003') {
          finalizar(new Error('Operación cancelada.'))
          return
        }

        if (caracter === '\r' || caracter === '\n') {
          finalizar()
          return
        }

        if (caracter === '\u007f' || caracter === '\b') {
          valor = valor.slice(0, -1)
        } else if (caracter >= ' ') {
          valor += caracter
        }
      }
    }

    process.stdout.write(pregunta)
    input.setRawMode(true)
    input.resume()
    input.on('data', procesar)
  })
}

async function crearAdministrador(datos) {
  const { nombre, correo } = validarDatos(datos)
  const hash = await bcrypt.hash(datos.contrasena, 12)

  let conexion
  let transaccionIniciada = false

  try {
    conexion = await db.connect()

    const identidad = await conexion.query(`
      SELECT current_database() AS database,
             current_user AS role
    `)

    if (
      identidad.rows[0].database !== BASE_LOCAL ||
      identidad.rows[0].role !== USUARIO_LOCAL
    ) {
      throw new Error('La conexión no corresponde al entorno autorizado.')
    }

    await conexion.query('BEGIN')
    transaccionIniciada = true

    // Evitar dos bootstrap simultáneos.
    await conexion.query(
      'SELECT pg_advisory_xact_lock(741018, 1)'
    )

    // Solo se permite crear el primer administrador.
    const adminExistente = await conexion.query(`
      SELECT id
      FROM usuarios
      WHERE rol = 'admin'
      LIMIT 1
    `)

    if (adminExistente.rowCount > 0) {
      throw new Error('Ya existe un administrador. Bootstrap rechazado.')
    }

    // Rechazar correos utilizados en cualquier cuenta.
    const correoExistente = await conexion.query(`
      SELECT EXISTS (
        SELECT 1 FROM usuarios WHERE correo = $1
        UNION ALL
        SELECT 1 FROM clientes WHERE correo = $1
      ) AS existe
    `, [correo])

    if (correoExistente.rows[0].existe) {
      throw new Error('El correo ya está registrado. No se modificó ninguna cuenta.')
    }

    const resultado = await conexion.query(`
      INSERT INTO usuarios (
        cliente_id,
        nombre,
        correo,
        contrasena_hash,
        rol,
        activo
      )
      VALUES (NULL, $1, $2, $3, 'admin', TRUE)
      RETURNING id, nombre, correo, rol, activo
    `, [nombre, correo, hash])

    await conexion.query('COMMIT')
    transaccionIniciada = false

    return resultado.rows[0]
  } catch (error) {
    if (conexion && transaccionIniciada) {
      await conexion.query('ROLLBACK').catch(() => {})
    }

    if (error.code === '23505') {
      throw new Error('El correo ya existe. No se modificó ninguna cuenta.')
    }

    throw error
  } finally {
    if (conexion) conexion.release()
  }
}

async function main() {
  validarEntorno()

  console.log('\n=== VETERINARIA SAN MARCOS ===')
  console.log('Creación del primer administrador')
  console.log('Entorno: PostgreSQL local de Matías\n')

  const nombre = await leerTexto('Nombre del administrador: ')
  const correo = await leerTexto('Correo electrónico: ')

  const contrasena = await leerSecreto('Contraseña (entrada oculta): ')
  const confirmacion = await leerSecreto('Confirmar contraseña: ')

  if (contrasena !== confirmacion) {
    throw new Error('Las contraseñas no coinciden.')
  }

  const usuario = await crearAdministrador({
    nombre,
    correo,
    contrasena,
  })

  console.log('\nAdministrador creado correctamente.')
  console.log('ID:', usuario.id)
  console.log('Nombre:', usuario.nombre)
  console.log('Correo:', usuario.correo)
  console.log('Rol:', usuario.rol)
  console.log('Activo:', usuario.activo)
  console.log('\nLa contraseña no fue almacenada en texto plano.')
}

if (require.main === module) {
  main()
    .catch((error) => {
      console.error('\nNo se pudo completar el bootstrap:', error.message)
      process.exitCode = 1
    })
    .finally(async () => {
      await db.cerrarPool?.()
    })
}

module.exports = {
  validarEntorno,
  validarDatos,
  crearAdministrador,
}
