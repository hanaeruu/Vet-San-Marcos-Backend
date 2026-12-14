
'use strict'

const { test, beforeEach, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const bcrypt = require('bcryptjs')

const db = require('../src/config/db')

const {
  validarEntorno,
  validarDatos,
  crearAdministrador,
} = require('../scripts/crear-admin')

const entornoMati = {
  BOOTSTRAP_ADMIN_ALLOWED: 'true',
  NODE_ENV: 'development',
  DB_HOST: '127.0.0.1',
  DB_PORT: '5433',
  DB_NAME: 'vet_san_marcos_mati_test',
  DB_USER: 'vet_mati',
  DB_PASSWORD: 'local-dev',
  DB_SSL: 'false',
}

const entornoHana = {
  ...entornoMati,
  DB_PORT: '5432',
  DB_NAME: 'vet_san_marcos_local',
  DB_USER: 'vet_app',
}

const CLAVES_ENTORNO = [
  'BOOTSTRAP_ADMIN_ALLOWED',
  'NODE_ENV',
  'DB_HOST',
  'DB_PORT',
  'DB_NAME',
  'DB_USER',
  'DB_PASSWORD',
  'DB_SSL',
]

let entornoRespaldo = {}

beforeEach(() => {
  entornoRespaldo = {}
  for (const clave of CLAVES_ENTORNO) {
    entornoRespaldo[clave] = process.env[clave]
  }
  Object.assign(process.env, entornoMati)
})

afterEach(() => {
  db.usarPool(null)
  for (const clave of CLAVES_ENTORNO) {
    if (entornoRespaldo[clave] === undefined) {
      delete process.env[clave]
    } else {
      process.env[clave] = entornoRespaldo[clave]
    }
  }
})

function crearPoolFalso({
  administradorExistente = false,
  correoExistente = false,
  database = 'vet_san_marcos_mati_test',
  role = 'vet_mati',
} = {}) {
  const consultas = []
  let parametrosInsercion = null

  const cliente = {
    async query(sql, params = []) {
      const consulta = sql.replace(/\s+/g, ' ').trim()
      consultas.push(consulta)

      if (consulta.includes('current_database() AS database')) {
        return {
          rows: [{ database, role }],
          rowCount: 1,
        }
      }

      if (
        consulta === 'BEGIN' ||
        consulta === 'COMMIT' ||
        consulta === 'ROLLBACK' ||
        consulta.startsWith('SELECT pg_advisory_xact_lock')
      ) {
        return { rows: [], rowCount: 0 }
      }

      if (consulta.includes("FROM usuarios WHERE rol = 'admin'")) {
        return {
          rows: administradorExistente ? [{ id: 'admin-1' }] : [],
          rowCount: administradorExistente ? 1 : 0,
        }
      }

      if (consulta.includes('SELECT EXISTS')) {
        return {
          rows: [{ existe: correoExistente }],
          rowCount: 1,
        }
      }

      if (consulta.startsWith('INSERT INTO usuarios')) {
        parametrosInsercion = params

        return {
          rows: [{
            id: 'admin-test-1',
            nombre: params[0],
            correo: params[1],
            rol: 'admin',
            activo: true,
          }],
          rowCount: 1,
        }
      }

      throw new Error(`Consulta inesperada en test: ${consulta}`)
    },

    release() {},
  }

  db.usarPool({
    connect: async () => cliente,
  })

  return {
    consultas,
    obtenerParametrosInsercion: () => parametrosInsercion,
  }
}

test('M1 rechaza el bootstrap sin autorización explícita', () => {
  assert.throws(
    () => validarEntorno({
      ...entornoMati,
      BOOTSTRAP_ADMIN_ALLOWED: 'false',
    }),
    /Bootstrap no autorizado/
  )
})

test('M1 bloquea conexiones a producción', () => {
  assert.throws(
    () => validarEntorno({
      ...entornoMati,
      NODE_ENV: 'production',
    }),
    /producción/
  )
})

test('M1 rechaza destinos PostgreSQL no locales', () => {
  assert.throws(
    () => validarEntorno({
      ...entornoMati,
      DB_HOST: 'servidor-remoto.example',
    }),
    /conexión PostgreSQL local/
  )
})

test('M1 autoriza vet_san_marcos_local con el rol de aplicación local', () => {
  assert.doesNotThrow(() => validarEntorno(entornoHana))
})

test('M1 rechaza bases locales no listadas', () => {
  assert.throws(
    () => validarEntorno({
      ...entornoHana,
      DB_NAME: 'otra_base_local',
    }),
    /lista local autorizada/
  )
})

test('M1 valida el nombre y normaliza el correo', () => {
  const resultado = validarDatos({
    nombre: ' admin',
    correo: ' ADMIN@EJEMPLO.COM ',
    contrasena: 'ClaveSegura123!',
  })

  assert.deepEqual(resultado, {
    nombre: 'admin',
    correo: 'admin@ejemplo.com',
  })
})

test('M1 rechaza contraseñas débiles y correos inválidos', () => {
  assert.throws(
    () => validarDatos({
      nombre: 'admin',
      correo: 'correo-invalido',
      contrasena: 'Clave123!',
    }),
    /validaciones/
  )

  assert.throws(
    () => validarDatos({
      nombre: 'admin',
      correo: 'admin@ejemplo.com',
      contrasena: '123',
    }),
    /validaciones/
  )
})

test('M1 crea el primer administrador con bcrypt de 12 rondas', async () => {
  const fake = crearPoolFalso()

  const usuario = await crearAdministrador({
    nombre: 'admin',
    correo: 'admin@ejemplo.com',
    contrasena: 'ClaveSegura123!',
  })

  assert.equal(usuario.rol, 'admin')
  assert.equal(usuario.activo, true)

  const parametros = fake.obtenerParametrosInsercion()

  assert.ok(parametros)
  assert.equal(parametros[0], 'admin')
  assert.equal(parametros[1], 'admin@ejemplo.com')

  const hash = parametros[2]

  assert.equal(bcrypt.getRounds(hash), 12)
  assert.equal(
    await bcrypt.compare('ClaveSegura123!', hash),
    true
  )

  assert.ok(fake.consultas.includes('COMMIT'))
  assert.ok(
    fake.consultas.some((sql) =>
      sql.startsWith('SELECT pg_advisory_xact_lock')
    )
  )
})

test('M1 no crea un segundo administrador', async () => {
  const fake = crearPoolFalso({
    administradorExistente: true,
  })

  await assert.rejects(
    crearAdministrador({
      nombre: 'Otro Admin',
      correo: 'otro@ejemplo.com',
      contrasena: 'ClaveSegura123!',
    }),
    /Ya existe un administrador/
  )

  assert.ok(fake.consultas.includes('ROLLBACK'))

  assert.equal(
    fake.obtenerParametrosInsercion(),
    null
  )
})

test('M1 crea administrador en vet_san_marcos_local con identidad de conexión verificada', async () => {
  Object.assign(process.env, entornoHana)

  const fake = crearPoolFalso({
    database: 'vet_san_marcos_local',
    role: 'vet_app',
  })

  const usuario = await crearAdministrador({
    nombre: 'Admin Local',
    correo: 'admin.local@ejemplo.com',
    contrasena: 'ClaveSegura123!',
  })

  assert.equal(usuario.rol, 'admin')
  assert.ok(fake.obtenerParametrosInsercion())
})

test('M1 rechaza correos existentes sin modificar cuentas', async () => {
  const fake = crearPoolFalso({
    correoExistente: true,
  })

  await assert.rejects(
    crearAdministrador({
      nombre: 'admin',
      correo: 'existente@ejemplo.com',
      contrasena: 'ClaveSegura123!',
    }),
    /correo ya está registrado/
  )

  assert.ok(fake.consultas.includes('ROLLBACK'))

  assert.equal(
    fake.obtenerParametrosInsercion(),
    null
  )
})
