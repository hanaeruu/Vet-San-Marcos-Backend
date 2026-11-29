process.env.FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173'
process.env.JWT_SECRET = 'a'.repeat(64)

const test = require('node:test')
const assert = require('node:assert/strict')
const http = require('node:http')
const jwt = require('jsonwebtoken')
const db = require('../src/config/db')
const app = require('../src/app')

const IDS = {
  veterinario: '55555555-5555-4555-8555-555555555555',
  cliente: '22222222-2222-4222-8222-222222222222',
  tecnico: '66666666-6666-4666-8666-666666666666',
  mascota: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  cita: '99999999-9999-4999-8999-999999999999',
  vacuna: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01',
}

const escenario = {
  usuario: null,
  sinVacuna: false,
  vacunas: [],
  mascotas: {
    [IDS.mascota]: {
      id: IDS.mascota,
      clienteId: IDS.cliente,
      nombre: 'Firulais',
      activo: true,
    },
  },
  citas: {
    [IDS.cita]: {
      id: IDS.cita,
      mascota_id: IDS.mascota,
      veterinario_id: IDS.veterinario,
    },
  },
  vinculoVet: true,
  asignacionTecnico: false,
}

function vacio() {
  return { rowCount: 0, rows: [] }
}

function usuario(rol, extra = {}) {
  return {
    id: IDS[rol] || extra.id,
    rol,
    clienteId: rol === 'cliente' ? IDS.cliente : null,
    nombre: rol,
    correo: `${rol}@test.invalid`,
    activo: true,
    ...extra,
  }
}

function filaUsuario(usuario) {
  return {
    id: usuario.id,
    cliente_id: usuario.clienteId,
    nombre: usuario.nombre,
    correo: usuario.correo,
    rol: usuario.rol,
    activo: usuario.activo,
  }
}

function tokenDe(u) {
  return jwt.sign({ rol: u.rol }, process.env.JWT_SECRET, {
    subject: u.id,
    expiresIn: '1h',
    issuer: 'vet-san-marcos-api',
    audience: 'vet-san-marcos',
  })
}

function pedir(method, ruta, { token, body } = {}) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      const contenido = body !== undefined ? JSON.stringify(body) : null
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: ruta,
          method,
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(contenido ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(contenido) } : {}),
          },
        },
        (res) => {
          const trozos = []
          res.on('data', (t) => trozos.push(t))
          res.on('end', () => {
            server.close()
            const texto = Buffer.concat(trozos).toString('utf8')
            let json = null
            try {
              json = texto ? JSON.parse(texto) : null
            } catch {
              json = null
            }
            resolve({ status: res.statusCode, json, texto })
          })
        },
      )
      req.on('error', (e) => {
        server.close()
        reject(e)
      })
      if (contenido) {
        req.write(contenido)
      }
      req.end()
    })
  })
}

function despachar(sql, params = []) {
  const texto = String(sql).replace(/\s+/g, ' ').trim()
  if (texto === 'BEGIN' || texto === 'COMMIT' || texto === 'ROLLBACK') {
    return vacio()
  }
  if (escenario.sinVacuna && texto.includes('vacuna_aplicacion')) {
    const err = new Error('relation does not exist')
    err.code = '42P01'
    throw err
  }
  if (texto.includes('FROM usuarios') && texto.includes('WHERE id = $1')) {
    const u = escenario.usuario
    if (u && u.id === params[0]) {
      return { rowCount: 1, rows: [filaUsuario(u)] }
    }
    if (params[0] === IDS.veterinario) {
      return { rowCount: 1, rows: [{ id: IDS.veterinario, rol: 'veterinario', activo: true, cliente_id: null }] }
    }
    return vacio()
  }
  if (texto.includes('FROM mascotas m') && texto.includes('WHERE m.id = $1')) {
    const m = escenario.mascotas[params[0]]
    if (!m) {
      return vacio()
    }
    return {
      rowCount: 1,
      rows: [{
        id: m.id,
        clienteId: m.clienteId || m.cliente_id,
        nombre: m.nombre,
        activo: m.activo,
      }],
    }
  }
  if (texto.includes('FROM citas') && texto.includes('WHERE id = $1')) {
    const c = escenario.citas[params[0]]
    return c ? { rowCount: 1, rows: [c] } : vacio()
  }
  if (texto.includes('INSERT INTO vacuna_aplicacion')) {
    const nueva = {
      id: IDS.vacuna,
      mascota_id: params[0],
      nombre_vacuna: params[1],
      fecha_aplicacion: params[2],
      profesional_id: params[3],
      lote: params[4],
      proxima_dosis: params[5],
      observaciones: params[6],
      atencion_id: params[7],
      cita_id: params[8],
      registrado_por: params[9],
    }
    escenario.vacunas.push(nueva)
    return { rowCount: 1, rows: [{ id: IDS.vacuna }] }
  }
  if (texto.includes('FROM vacuna_aplicacion v') && texto.includes('WHERE v.id = $1')) {
    const v = escenario.vacunas.find((x) => x.id === params[0])
    if (!v) {
      return vacio()
    }
    return {
      rowCount: 1,
      rows: [{
        id: v.id,
        mascota_id: v.mascota_id,
        nombre_vacuna: v.nombre_vacuna,
        fecha_aplicacion: v.fecha_aplicacion,
        profesional_id: v.profesional_id,
        profesional_nombre: 'Dr. Test',
        lote: v.lote,
        proxima_dosis: v.proxima_dosis,
        observaciones: v.observaciones,
        atencion_id: v.atencion_id,
        cita_id: v.cita_id,
        registrado_por: v.registrado_por,
        inventario_producto_id: null,
        creado_en: new Date().toISOString(),
        actualizado_en: new Date().toISOString(),
        mascota_nombre: 'Firulais',
      }],
    }
  }
  if (texto.includes('FROM vacuna_aplicacion v') && texto.includes('mascota_id = $1')) {
    const filas = escenario.vacunas
      .filter((v) => v.mascota_id === params[0])
      .map((v) => ({
        id: v.id,
        mascota_id: v.mascota_id,
        nombre_vacuna: v.nombre_vacuna,
        fecha_aplicacion: v.fecha_aplicacion,
        profesional_id: v.profesional_id,
        profesional_nombre: 'Dr. Test',
        lote: null,
        proxima_dosis: v.proxima_dosis,
        observaciones: 'Obs',
        atencion_id: null,
        cita_id: null,
        registrado_por: v.profesional_id,
        inventario_producto_id: null,
        creado_en: new Date().toISOString(),
        actualizado_en: new Date().toISOString(),
        mascota_nombre: 'Firulais',
      }))
    return { rowCount: filas.length, rows: filas }
  }
  if (texto.includes('SELECT 1 FROM citas c') && texto.includes('veterinario_id')) {
    return escenario.vinculoVet ? { rowCount: 1, rows: [{}] } : vacio()
  }
  if (texto.includes('cita_tecnico_asignacion')) {
    return escenario.asignacionTecnico ? { rowCount: 1, rows: [{}] } : vacio()
  }
  if (texto.includes('FROM atencion_clinica')) {
    return vacio()
  }
  return vacio()
}

db.query = async (sql, params) => despachar(sql, params)
db.connect = async () => ({
  query: async (sql, p) => despachar(sql, p),
  release: () => {},
})

test.beforeEach(() => {
  escenario.usuario = null
  escenario.sinVacuna = false
  escenario.vacunas = []
  escenario.vinculoVet = true
  escenario.asignacionTecnico = false
})

test('veterinario registra vacuna', async () => {
  const vet = usuario('veterinario')
  escenario.usuario = vet
  const r = await pedir('POST', `/api/v1/mascotas/${IDS.mascota}/vacunas`, {
    token: tokenDe(vet),
    body: {
      nombreVacuna: 'Antirrábica',
      fechaAplicacion: '2025-01-15',
      proximaDosis: '2026-01-15',
    },
  })
  assert.equal(r.status, 201)
})

test('cliente sin vínculo recibe 403', async () => {
  const otra = {
    id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    cliente_id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    nombre: 'Otra',
    activo: true,
  }
  escenario.mascotas[otra.id] = otra
  const c = usuario('cliente')
  escenario.usuario = c
  const r = await pedir('GET', `/api/v1/mascotas/${otra.id}/vacunas`, { token: tokenDe(c) })
  assert.equal(r.status, 403)
})

test('sin migración responde 503', async () => {
  escenario.sinVacuna = true
  const vet = usuario('veterinario')
  escenario.usuario = vet
  const r = await pedir('POST', `/api/v1/mascotas/${IDS.mascota}/vacunas`, {
    token: tokenDe(vet),
    body: {
      nombreVacuna: 'Antirrábica',
      fechaAplicacion: '2025-01-15',
    },
  })
  assert.equal(r.status, 503)
})