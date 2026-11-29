process.env.FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173'
process.env.JWT_SECRET = 'a'.repeat(64)

const test = require('node:test')
const assert = require('node:assert/strict')
const http = require('node:http')
const jwt = require('jsonwebtoken')
const db = require('../src/config/db')
const app = require('../src/app')

const IDS = {
  admin: '11111111-1111-4111-8111-111111111111',
  cliente: '22222222-2222-4222-8222-222222222222',
  veterinario: '55555555-5555-4555-8555-555555555555',
  otroVet: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  mascota: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  otraMascota: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  ficha: '88888888-8888-4888-8888-888888888888',
  cita: '99999999-9999-4999-8999-999999999999',
}

const escenario = {
  usuario: null,
  sinClinica: false,
  mascotas: {},
  fichas: {},
  atenciones: [],
  citas: {},
  revisiones: [],
}

function vacio() {
  return { rowCount: 0, rows: [] }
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

function despachar(sql, params = []) {
  const texto = String(sql).replace(/\s+/g, ' ').trim()

  if (texto === 'BEGIN' || texto === 'COMMIT' || texto === 'ROLLBACK') {
    return vacio()
  }

  if (escenario.sinClinica && (
    texto.includes('ficha_clinica')
    || texto.includes('atencion_clinica')
  )) {
    const err = new Error('relation does not exist')
    err.code = '42P01'
    throw err
  }

  if (texto.includes('FROM usuarios') && texto.includes('WHERE id = $1')) {
    const u = escenario.usuario
    if (u && u.id === params[0]) {
      return { rowCount: 1, rows: [filaUsuario(u)] }
    }
    return vacio()
  }

  if (texto.includes('FROM mascotas m') && texto.includes('WHERE m.id = $1')) {
    const m = escenario.mascotas[params[0]]
    return m ? { rowCount: 1, rows: [m] } : vacio()
  }

  if (texto.includes('INSERT INTO ficha_clinica')) {
    if (!escenario.fichas[params[0]]) {
      escenario.fichas[params[0]] = { mascota_id: params[0], alergias: null, antecedentes: null }
    }
    return { rowCount: 1, rows: [] }
  }

  if (texto.includes('LEFT JOIN ficha_clinica') || (
    texto.includes('JOIN clientes cl') && texto.includes('ficha_clinica')
  )) {
    const m = escenario.mascotas[params[0]]
    if (!m) {
      return vacio()
    }
    const f = escenario.fichas[params[0]] || {}
    return {
      rowCount: 1,
      rows: [{
        id: m.id,
        nombre: m.nombre,
        especie: m.especie,
        raza: m.raza,
        sexo: m.sexo,
        fechaNacimiento: m.fechaNacimiento,
        pesoKg: m.pesoKg,
        clienteId: m.clienteId,
        duenoNombre: 'Dueño Test',
        duenoCorreo: 'dueno@test.cl',
        alergias: f.alergias || null,
        antecedentes: f.antecedentes || null,
        fichaActualizadaEn: null,
      }],
    }
  }

  if (texto.startsWith('UPDATE ficha_clinica')) {
    const f = escenario.fichas[params[0]] || { mascota_id: params[0] }
    f.alergias = params[1] ?? f.alergias
    f.antecedentes = params[2] ?? f.antecedentes
    escenario.fichas[params[0]] = f
    return {
      rowCount: 1,
      rows: [{
        mascotaId: params[0],
        alergias: f.alergias,
        antecedentes: f.antecedentes,
        actualizadoEn: new Date().toISOString(),
      }],
    }
  }

  if (texto.includes('FROM citas c') && texto.includes('mascota_id = $1')) {
    const ok = Object.values(escenario.citas).some(
      (c) => c.mascota_id === params[0] && c.veterinario_id === params[1],
    )
    return ok ? { rowCount: 1, rows: [{}] } : vacio()
  }

  if (texto.includes('FROM citas WHERE id = $1')) {
    const c = escenario.citas[params[0]]
    return c ? { rowCount: 1, rows: [c] } : vacio()
  }

  if (texto.includes('INSERT INTO atencion_clinica')) {
    const id = `at-${escenario.atenciones.length + 1}`
    const row = {
      id,
      mascota_id: params[0],
      veterinario_id: params[1],
      cita_id: params[2],
      atendido_en: new Date().toISOString(),
      motivo: params[3],
      sintomas: params[4],
      observaciones: params[5],
      diagnostico: params[6],
      tratamiento: params[7],
      medicamentos: params[8],
      indicaciones: params[9],
      proximo_control: params[10],
      creado_en: new Date().toISOString(),
    }
    escenario.atenciones.push(row)
    return {
      rowCount: 1,
      rows: [{
        id: row.id,
        mascotaId: row.mascota_id,
        veterinarioId: row.veterinario_id,
        citaId: row.cita_id,
        atendidoEn: row.atendido_en,
        motivo: row.motivo,
        sintomas: row.sintomas,
        observaciones: row.observaciones,
        diagnostico: row.diagnostico,
        tratamiento: row.tratamiento,
        medicamentos: row.medicamentos,
        indicaciones: row.indicaciones,
        proximoControl: row.proximo_control,
        creadoEn: row.creado_en,
      }],
    }
  }

  if (texto.includes('FROM atencion_clinica a') && texto.includes('mascota_id = $1')) {
    const filas = escenario.atenciones
      .filter((a) => a.mascota_id === params[0])
      .map((a) => ({
        id: a.id,
        mascotaId: a.mascota_id,
        veterinarioId: a.veterinario_id,
        veterinarioNombre: 'Dr. Test',
        citaId: a.cita_id,
        atendidoEn: a.atendido_en,
        motivo: a.motivo,
        sintomas: a.sintomas,
        observaciones: a.observaciones,
        diagnostico: a.diagnostico,
        tratamiento: a.tratamiento,
        medicamentos: a.medicamentos,
        indicaciones: a.indicaciones,
        proximoControl: a.proximo_control,
        creadoEn: a.creado_en,
        actualizadoEn: a.creado_en,
      }))
      .sort((x, y) => String(y.atendidoEn).localeCompare(String(x.atendidoEn)))
    return { rowCount: filas.length, rows: filas }
  }

  if (texto.includes('FROM atencion_clinica a') && texto.includes('WHERE a.id = $1')) {
    const a = escenario.atenciones.find((x) => x.id === params[0])
    if (!a) {
      return vacio()
    }
    return {
      rowCount: 1,
      rows: [{
        id: a.id,
        mascotaId: a.mascota_id,
        veterinarioId: a.veterinario_id,
        veterinarioNombre: 'Dr. Test',
        citaId: a.cita_id,
        atendidoEn: a.atendido_en,
        motivo: a.motivo,
        diagnostico: a.diagnostico,
        mascota_id: a.mascota_id,
      }],
    }
  }

  if (texto.includes('SELECT a.*') && texto.includes('atencion_clinica')) {
    const a = escenario.atenciones.find((x) => x.id === params[0])
    return a ? { rowCount: 1, rows: [{ ...a, veterinario_nombre: 'Dr' }] } : vacio()
  }

  if (texto.includes('INSERT INTO atencion_clinica_revision')) {
    escenario.revisiones.push({ atencion_id: params[0], editado_por: params[1] })
    return { rowCount: 1, rows: [] }
  }

  if (texto.startsWith('UPDATE atencion_clinica')) {
    const a = escenario.atenciones.find((x) => x.id === params[0])
    if (!a) {
      return vacio()
    }
  if (params.length > 1 && typeof params[1] === 'string') {
      a.motivo = params[1]
    }
    a.actualizado_en = new Date().toISOString()
    return {
      rowCount: 1,
      rows: [{
        id: a.id,
        mascotaId: a.mascota_id,
        veterinarioId: a.veterinario_id,
        motivo: a.motivo,
        diagnostico: a.diagnostico,
        actualizadoEn: a.actualizado_en,
      }],
    }
  }

  if (texto.includes('FROM atencion_clinica a') && texto.includes('veterinario_id = $2')) {
    const ok = escenario.atenciones.some(
      (a) => a.mascota_id === params[0] && a.veterinario_id === params[1],
    )
    return ok ? { rowCount: 1, rows: [{}] } : vacio()
  }

  return vacio()
}

const queryFn = (sql, params) => Promise.resolve(despachar(sql, params))
db.usarPool({
  query: queryFn,
  connect: () => Promise.resolve({ query: queryFn, release() {} }),
})

function usuario(rol, extra = {}) {
  return {
    id: IDS[rol] || IDS.admin,
    clienteId: rol === 'cliente' ? IDS.ficha : null,
    nombre: rol,
    correo: `${rol}@sanmarcos.cl`,
    rol,
    activo: true,
    ...extra,
  }
}

function tokenDe(usuario) {
  return jwt.sign({ rol: usuario.rol }, process.env.JWT_SECRET, {
    subject: usuario.id,
    expiresIn: '1h',
    issuer: 'vet-san-marcos-api',
    audience: 'vet-san-marcos',
  })
}

function pedir(method, path, { token, body } = {}) {
  return new Promise((resolve, reject) => {
    const servidor = app.listen(0, '127.0.0.1', () => {
      const { port } = servidor.address()
      const contenido = body !== undefined ? JSON.stringify(body) : null
      const req = http.request({
        hostname: '127.0.0.1',
        port,
        path,
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(contenido ? {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(contenido),
          } : {}),
        },
      }, (res) => {
        const trozos = []
        res.on('data', (trozo) => trozos.push(trozo))
        res.on('end', () => {
          servidor.close()
          const texto = Buffer.concat(trozos).toString('utf8')
          let json = null
          try {
            json = texto ? JSON.parse(texto) : null
          } catch {
            json = null
          }
          resolve({ status: res.statusCode, json })
        })
      })
      req.on('error', (e) => {
        servidor.close()
        reject(e)
      })
      if (contenido) {
        req.write(contenido)
      }
      req.end()
    })
  })
}

test.beforeEach(() => {
  escenario.usuario = null
  escenario.sinClinica = false
  escenario.fichas = {}
  escenario.atenciones = []
  escenario.revisiones = []
  escenario.mascotas = {
    [IDS.mascota]: {
      id: IDS.mascota,
      clienteId: IDS.ficha,
      nombre: 'Luna',
      especie: 'Canino',
      raza: 'Mestizo',
      sexo: 'Hembra',
      activo: true,
    },
    [IDS.otraMascota]: {
      id: IDS.otraMascota,
      clienteId: IDS.ficha,
      nombre: 'Sol',
      especie: 'Felino',
      activo: true,
    },
  }
  escenario.citas = {
    [IDS.cita]: {
      id: IDS.cita,
      mascota_id: IDS.mascota,
      veterinario_id: IDS.veterinario,
      estado: 'confirmada',
    },
  }
})

test('veterinario registra atención vinculada a cita y consulta historial', async () => {
  escenario.usuario = usuario('veterinario')
  const token = tokenDe(escenario.usuario)

  const crear = await pedir('POST', `/api/mascotas/${IDS.mascota}/atenciones`, {
    token,
    body: {
      citaId: IDS.cita,
      motivo: 'Control anual',
      diagnostico: 'Saludable',
      tratamiento: 'Continuar dieta',
    },
  })
  assert.equal(crear.status, 201)
  assert.equal(crear.json.motivo, 'Control anual')

  const historial = await pedir('GET', `/api/mascotas/${IDS.mascota}/atenciones`, { token })
  assert.equal(historial.status, 200)
  assert.equal(historial.json.length, 1)
  assert.equal(historial.json[0].diagnostico, 'Saludable')
})

test('veterinario sin vínculo recibe 403 al consultar otra mascota', async () => {
  escenario.usuario = usuario('veterinario')
  const token = tokenDe(escenario.usuario)
  const respuesta = await pedir('GET', `/api/mascotas/${IDS.otraMascota}/ficha-clinica`, { token })
  assert.equal(respuesta.status, 403)
})

test('cliente accede a su mascota y técnico no registra atenciones', async () => {
  escenario.usuario = usuario('cliente')
  const tokenCliente = tokenDe(escenario.usuario)
  const ficha = await pedir('GET', `/api/mascotas/${IDS.mascota}/ficha-clinica`, {
    token: tokenCliente,
  })
  assert.equal(ficha.status, 200)
  assert.equal(ficha.json.nombre, 'Luna')

  escenario.usuario = usuario('veterinario', { id: IDS.otroVet })
  const vetAjeno = await pedir('POST', `/api/mascotas/${IDS.mascota}/atenciones`, {
    token: tokenDe(escenario.usuario),
    body: { motivo: 'Intento ajeno', citaId: IDS.cita },
  })
  assert.equal(vetAjeno.status, 403)
})

test('recepción ve historial sin diagnóstico detallado', async () => {
  escenario.atenciones.push({
    id: 'a1',
    mascota_id: IDS.mascota,
    veterinario_id: IDS.veterinario,
    atendido_en: '2026-06-01T10:00:00.000Z',
    motivo: 'Consulta',
    diagnostico: 'Secreto',
    cita_id: null,
    creado_en: '2026-06-01T10:00:00.000Z',
  })
  escenario.citas[IDS.cita] = escenario.citas[IDS.cita]

  escenario.usuario = usuario('recepcion')
  const token = tokenDe(escenario.usuario)
  const lista = await pedir('GET', `/api/mascotas/${IDS.mascota}/atenciones`, { token })
  assert.equal(lista.status, 200)
  assert.equal(lista.json[0].motivo, 'Consulta')
  assert.equal(lista.json[0].diagnostico, undefined)
})

test('rechaza atención sin motivo y sin token responde 401', async () => {
  escenario.usuario = usuario('veterinario')
  const sinMotivo = await pedir('POST', `/api/mascotas/${IDS.mascota}/atenciones`, {
    token: tokenDe(escenario.usuario),
    body: { motivo: ' ' },
  })
  assert.equal(sinMotivo.status, 400)

  const sinToken = await pedir('GET', `/api/mascotas/${IDS.mascota}/ficha-clinica`)
  assert.equal(sinToken.status, 401)
})