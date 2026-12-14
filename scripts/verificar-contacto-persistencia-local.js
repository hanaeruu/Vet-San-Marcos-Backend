'use strict'

/**
 * Verificación EFT de persistencia real del módulo contacto.
 * Solo bases locales explícitas. No usar en RDS ni producción.
 */

const fs = require('node:fs')
const http = require('node:http')
const { readFileSync } = require('node:fs')
const { Pool } = require('pg')

const app = require('../src/app')
const { basesAutorizadasBootstrap } = require('./bootstrapLocal')

const CORREO_PRUEBA = 'eft-verificacion-contacto@example.test'
const MARCA_ASUNTO = '[EFT-VERIF]'

const HOSTS_PERMITIDOS = new Set(['127.0.0.1', 'localhost', '::1'])

function fallar(mensaje) {
  console.error(`VERIFICACION_CONTACTO_FALLIDA: ${mensaje}`)
  process.exitCode = 1
  throw new Error(mensaje)
}

function validarEntornoOperacion() {
  const host = String(process.env.DB_HOST || '').trim().toLowerCase()
  const nombreBase = String(process.env.DB_NAME || '').trim()
  const permitidas = basesAutorizadasBootstrap(process.env)

  if (!HOSTS_PERMITIDOS.has(host)) {
    fallar('DB_HOST debe ser una conexión local autorizada.')
  }

  if (!permitidas.has(nombreBase)) {
    fallar('DB_NAME no está en BOOTSTRAP_DB_ALLOWLIST para verificación local.')
  }

  if (process.env.DB_SSL !== 'false') {
    fallar('La verificación local exige DB_SSL=false.')
  }

  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 64) {
    fallar('JWT_SECRET inválido o ausente.')
  }

  if (!process.env.FRONTEND_URL) {
    fallar('FRONTEND_URL es obligatoria para iniciar la API.')
  }
}

async function tablaContactoExiste(pool) {
  const existe = await pool.query(`
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = 'mensaje_contacto'
    ) AS existe
  `)

  return existe.rows[0].existe
}

async function asegurarMigracionContacto(poolApp) {
  if (await tablaContactoExiste(poolApp)) {
    return 'ya_existia'
  }

  const migracionHost = String(process.env.EFT_MIGRATION_DB_HOST || process.env.DB_HOST || '').trim()
  const migracionUser = String(process.env.EFT_MIGRATION_DB_USER || '').trim()
  const migracionPassword = process.env.EFT_MIGRATION_DB_PASSWORD || ''

  if (!migracionUser || !migracionPassword) {
    fallar(
      'mensaje_contacto no existe. Aplique db/migrations/contacto.sql con un superusuario local, ' +
      'o defina EFT_MIGRATION_DB_USER y EFT_MIGRATION_DB_PASSWORD solo en .env local.',
    )
  }

  if (!HOSTS_PERMITIDOS.has(migracionHost.toLowerCase())) {
    fallar('EFT_MIGRATION_DB_HOST debe ser local.')
  }

  const poolMigracion = new Pool({
    host: migracionHost,
    port: Number(process.env.EFT_MIGRATION_DB_PORT || process.env.DB_PORT || 5432),
    database: process.env.DB_NAME,
    user: migracionUser,
    password: migracionPassword,
    ssl: false,
    max: 1,
  })

  try {
    const sql = readFileSync(
      require('node:path').join(__dirname, '../db/migrations/contacto.sql'),
      'utf8',
    )
    await poolMigracion.query(sql)
  } finally {
    await poolMigracion.end()
  }

  if (!(await tablaContactoExiste(poolApp))) {
    fallar('La migración no dejó visible mensaje_contacto para el usuario de aplicación.')
  }

  return 'aplicada_con_superusuario_local'
}

function pedirJson(puerto, metodo, ruta, { headers = {}, cuerpo } = {}) {
  return new Promise((resolve, reject) => {
    const datos = cuerpo ? JSON.stringify(cuerpo) : null

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: puerto,
        path: ruta,
        method: metodo,
        headers: {
          'Content-Type': 'application/json',
          ...(datos ? { 'Content-Length': Buffer.byteLength(datos) } : {}),
          ...headers,
        },
      },
      (res) => {
        let texto = ''
        res.on('data', (parte) => {
          texto += parte
        })
        res.on('end', () => {
          let json = null
          if (texto) {
            try {
              json = JSON.parse(texto)
            } catch {
              json = { texto }
            }
          }
          resolve({ status: res.statusCode, json })
        })
      },
    )

    req.on('error', reject)
    if (datos) req.write(datos)
    req.end()
  })
}

async function limpiarPruebas(pool) {
  await pool.query(
    `DELETE FROM mensaje_contacto
     WHERE correo = $1 OR asunto LIKE $2`,
    [CORREO_PRUEBA, `${MARCA_ASUNTO}%`],
  )
}

async function obtenerTokenAdmin(pool) {
  const admin = await pool.query(`
    SELECT id FROM usuarios
    WHERE rol = 'admin' AND activo = TRUE
    ORDER BY creado_en ASC NULLS LAST
    LIMIT 1
  `)

  if (admin.rowCount === 0) {
    fallar('No hay administrador activo para probar GET/PATCH (no se crea uno desde este script).')
  }

  const cliente = await pool.query(`
    SELECT id FROM usuarios
    WHERE rol = 'cliente' AND activo = TRUE
  LIMIT 1
  `)

  const jwt = require('jsonwebtoken')

  const tokenAdmin = jwt.sign(
    { sub: admin.rows[0].id, rol: 'admin' },
    process.env.JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: '1h',
      issuer: 'vet-san-marcos-api',
      audience: 'vet-san-marcos',
    },
  )

  let tokenCliente = null
  if (cliente.rowCount > 0) {
    tokenCliente = jwt.sign(
      { sub: cliente.rows[0].id, rol: 'cliente' },
      process.env.JWT_SECRET,
      {
        algorithm: 'HS256',
        expiresIn: '1h',
        issuer: 'vet-san-marcos-api',
        audience: 'vet-san-marcos',
      },
    )
  }

  return { tokenAdmin, tokenCliente }
}

async function main() {
  validarEntornoOperacion()

  const pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ssl: false,
    max: 2,
  })

  const resultados = []
  let servidor

  try {
    const migracion = await asegurarMigracionContacto(pool)
    resultados.push({ paso: 'migracion_contacto', estado: migracion })

    await limpiarPruebas(pool)

    const puerto = Number(process.env.PORT || 3101)
    process.env.PORT = String(puerto)
    process.env.HOST = '127.0.0.1'

    servidor = await new Promise((resolve, reject) => {
      const instancia = app.listen(puerto, '127.0.0.1', () => resolve(instancia))
      instancia.on('error', reject)
    })

    const postInvalido = await pedirJson(puerto, 'POST', '/api/v1/contacto', {
      cuerpo: { nombre: '', correo: 'x', asunto: '', mensaje: '' },
    })
    if (postInvalido.status !== 400) {
      fallar(`POST inválido esperaba 400, obtuvo ${postInvalido.status}`)
    }
    resultados.push({ paso: 'POST_invalido', status: postInvalido.status })

    const postOk = await pedirJson(puerto, 'POST', '/api/v1/contacto', {
      cuerpo: {
        nombre: 'Verificación EFT',
        correo: CORREO_PRUEBA,
        asunto: `${MARCA_ASUNTO} Consulta por servicio`,
        mensaje: 'Mensaje de verificación local aislada.',
      },
    })

    if (postOk.status !== 201 || !postOk.json?.contacto?.id) {
      fallar(`POST válido esperaba 201, obtuvo ${postOk.status}`)
    }

    const filas = await pool.query(
      `SELECT id, estado FROM mensaje_contacto WHERE correo = $1 ORDER BY creado_en DESC LIMIT 1`,
      [CORREO_PRUEBA],
    )

    if (filas.rowCount !== 1 || filas.rows[0].id !== postOk.json.contacto.id) {
      fallar('El mensaje no quedó persistido en mensaje_contacto.')
    }

    resultados.push({
      paso: 'POST_persistencia',
      status: postOk.status,
      id: postOk.json.contacto.id,
      estado: filas.rows[0].estado,
    })

    const getSinToken = await pedirJson(puerto, 'GET', '/api/v1/contacto')
    if (getSinToken.status !== 401) {
      fallar(`GET sin token esperaba 401, obtuvo ${getSinToken.status}`)
    }
    resultados.push({ paso: 'GET_sin_token', status: getSinToken.status })

    const { tokenAdmin, tokenCliente } = await obtenerTokenAdmin(pool)

    if (tokenCliente) {
      const getCliente = await pedirJson(puerto, 'GET', '/api/v1/contacto', {
        headers: { Authorization: `Bearer ${tokenCliente}` },
      })
      if (getCliente.status !== 403) {
        fallar(`GET como cliente esperaba 403, obtuvo ${getCliente.status}`)
      }
      resultados.push({ paso: 'GET_cliente', status: getCliente.status })
    } else {
      resultados.push({ paso: 'GET_cliente', estado: 'omitido_sin_cliente_activo' })
    }

    const getAdmin = await pedirJson(
      puerto,
      'GET',
      '/api/v1/contacto?pagina=1&limite=20&estado=nuevo',
      { headers: { Authorization: `Bearer ${tokenAdmin}` } },
    )

    if (getAdmin.status !== 200) {
      fallar(`GET admin esperaba 200, obtuvo ${getAdmin.status}`)
    }

    const encontrado = (getAdmin.json?.mensajes || []).some(
      (item) => item.id === postOk.json.contacto.id,
    )

    if (!encontrado) {
      fallar('GET admin no devolvió el mensaje insertado.')
    }

    resultados.push({ paso: 'GET_admin', status: getAdmin.status, total: getAdmin.json?.paginacion?.total })

    const patchOk = await pedirJson(
      puerto,
      'PATCH',
      `/api/v1/contacto/${postOk.json.contacto.id}/estado`,
      {
        headers: { Authorization: `Bearer ${tokenAdmin}` },
        cuerpo: { estado: 'leido' },
      },
    )

    if (patchOk.status !== 200 || patchOk.json?.contacto?.estado !== 'leido') {
      fallar(`PATCH esperaba estado leido, obtuvo ${patchOk.status}`)
    }

    const estadoDb = await pool.query(
      'SELECT estado FROM mensaje_contacto WHERE id = $1',
      [postOk.json.contacto.id],
    )

    if (estadoDb.rows[0].estado !== 'leido') {
      fallar('PATCH no actualizó mensaje_contacto en la base.')
    }

    resultados.push({ paso: 'PATCH_admin', status: patchOk.status, estado: 'leido' })

    const openapi = await pedirJson(puerto, 'GET', '/api/openapi.json')
    const docs = await pedirJson(puerto, 'GET', '/api/docs/')
    resultados.push({
      paso: 'swagger_openapi',
      openapi: openapi.status,
      docs: docs.status,
    })

    if (openapi.status !== 200) {
      fallar('OpenAPI no respondió 200.')
    }

    await limpiarPruebas(pool)

    const trasLimpieza = await pool.query(
      'SELECT COUNT(*)::int AS total FROM mensaje_contacto WHERE correo = $1',
      [CORREO_PRUEBA],
    )

    if (trasLimpieza.rows[0].total !== 0) {
      fallar('La limpieza de registros de prueba falló.')
    }

    resultados.push({ paso: 'limpieza_pruebas', registros_restantes: 0 })

    const informe = {
      verificadoEn: new Date().toISOString(),
      base: process.env.DB_NAME,
      host: process.env.DB_HOST,
      resultados,
    }

    const rutaInforme = require('node:path').join(
      __dirname,
      '../docs/EFT_VERIFICACION_CONTACTO_LOCAL.json',
    )

    fs.mkdirSync(require('node:path').dirname(rutaInforme), { recursive: true })
    fs.writeFileSync(rutaInforme, `${JSON.stringify(informe, null, 2)}\n`, 'utf8')

    console.log('VERIFICACION_CONTACTO_OK')
    console.log(JSON.stringify(informe, null, 2))
  } finally {
    if (servidor) {
      await new Promise((resolve) => servidor.close(resolve))
    }
    await pool.end()
  }
}

main().catch((error) => {
  if (!process.exitCode) process.exitCode = 1
  console.error(error.message)
})