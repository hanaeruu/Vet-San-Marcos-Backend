process.env.FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173'
process.env.JWT_SECRET = process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 64
  ? process.env.JWT_SECRET
  : 'a'.repeat(64)

const test = require('node:test')
const assert = require('node:assert/strict')
const http = require('node:http')
const jwt = require('jsonwebtoken')
const db = require('../src/config/db')

const IDS = {
  admin: '11111111-1111-4111-8111-111111111111',
  cliente: '22222222-2222-4222-8222-222222222222',
  recepcion: '44444444-4444-4444-8444-444444444444',
  veterinario: '55555555-5555-4555-8555-555555555555',
  servicio: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  mascota: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  ficha: '88888888-8888-4888-8888-888888888888',
  cita: '99999999-9999-4999-8999-999999999999',
}

const escenario = {
  usuario: null,
  sinMigracion: false,
  jornadas: [],
  pausas: [],
  cierres: [],
  citasDisponibilidad: [],
  duracionServicio: 30,
  servicioActivo: true,
  solapeVeterinario: 0,
  dupMascota: false,
  insertarCita: true,
  citaReagendar: null,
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
  if (texto.includes('pg_advisory_xact_lock')) {
    return { rowCount: 1, rows: [{}] }
  }

  if (escenario.sinMigracion && texto.includes('agenda_')) {
    const err = new Error('relation does not exist')
    err.code = '42P01'
    throw err
  }

  if (texto.includes('FROM agenda_jornada_clinica')) {
    return {
      rowCount: escenario.jornadas.length,
      rows: escenario.jornadas.map((j) => ({
        dia_semana: j.dia_semana,
        hora_apertura: j.hora_apertura,
        hora_cierre: j.hora_cierre,
        activo: j.activo,
      })),
    }
  }

  if (texto.includes('FROM agenda_pausa_clinica')) {
    return {
      rowCount: escenario.pausas.length,
      rows: escenario.pausas.map((p) => ({
        dia_semana: p.dia_semana,
        hora_inicio: p.hora_inicio,
        hora_fin: p.hora_fin,
      })),
    }
  }

  if (texto.includes('FROM agenda_cierre_excepcional')) {
    const fecha = params[0]
    const filas = escenario.cierres.filter((c) => {
      if (fecha && texto.includes('WHERE fecha =')) {
        return c.fecha === fecha
      }
      return true
    })
    return { rowCount: filas.length, rows: filas.map((c) => ({ fecha: c.fecha, motivo: c.motivo || null })) }
  }

  if (texto.includes('DELETE FROM agenda_')) {
    if (texto.includes('agenda_jornada_clinica')) {
      escenario.jornadas = []
    }
    if (texto.includes('agenda_pausa_clinica')) {
      escenario.pausas = []
    }
    if (texto.includes('agenda_cierre_excepcional')) {
      escenario.cierres = []
    }
    return vacio()
  }

  if (texto.includes('INSERT INTO agenda_jornada_clinica')) {
    escenario.jornadas.push({
      dia_semana: params[0],
      hora_apertura: params[1],
      hora_cierre: params[2],
      activo: params[3],
    })
    return { rowCount: 1, rows: [] }
  }

  if (texto.includes('INSERT INTO agenda_pausa_clinica')) {
    escenario.pausas.push({
      dia_semana: params[0],
      hora_inicio: params[1],
      hora_fin: params[2],
    })
    return { rowCount: 1, rows: [] }
  }

  if (texto.includes('INSERT INTO agenda_cierre_excepcional')) {
    escenario.cierres.push({ fecha: params[0], motivo: params[1] })
    return { rowCount: 1, rows: [] }
  }

  if (texto.includes('SELECT id, duracion_min, activo FROM servicios WHERE id')) {
    if (!escenario.servicioActivo) {
      return vacio()
    }
    return {
      rowCount: 1,
      rows: [{ id: IDS.servicio, duracion_min: escenario.duracionServicio, activo: true }],
    }
  }

  if (
    texto.includes('SELECT c.fecha_hora AS "fechaHora"')
    && texto.includes('JOIN servicios s')
  ) {
    return {
      rowCount: escenario.citasDisponibilidad.length,
      rows: escenario.citasDisponibilidad,
    }
  }

  if (texto.includes('duracion_min FROM servicios WHERE id = $1::uuid AND activo')) {
    return { rowCount: 1, rows: [{ duracion_min: escenario.duracionServicio }] }
  }

  if (texto.includes('FOR UPDATE OF c') && texto.includes('c.mascota_id')) {
    return escenario.citaReagendar
      ? { rowCount: 1, rows: [escenario.citaReagendar] }
      : vacio()
  }

  if (texto.includes('SET fecha_hora = $2::timestamptz')) {
    return vacio()
  }

  if (texto.includes('WHERE id = $1 AND rol = $2 AND activo = TRUE')) {
    return { rowCount: 1, rows: [{}] }
  }

  if (texto.includes('c.mascota_id = $1::uuid') && texto.includes('tstzrange')) {
    return escenario.dupMascota ? { rowCount: 1, rows: [{ id: 'dup' }] } : vacio()
  }

  if (texto.includes('c.veterinario_id = $1') && texto.includes('tstzrange')) {
    escenario.solapeVeterinario += 1
    return escenario.solapeVeterinario > 1
      ? { rowCount: 1, rows: [{ id: 'solape' }] }
      : vacio()
  }

  if (texto.includes('FROM usuarios') && texto.includes('WHERE id = $1') && texto.startsWith('SELECT') && !texto.includes('contrasena_hash')) {
    const usuario = escenario.usuario
    if (!usuario || usuario.id !== params[0]) {
      return vacio()
    }
    return { rowCount: 1, rows: [filaUsuario(usuario)] }
  }

  if (texto.includes('SELECT 1 FROM usuarios')) {
    return { rowCount: 1, rows: [{}] }
  }

  if (texto.includes('INSERT INTO citas')) {
    if (!escenario.insertarCita) {
      return vacio()
    }
    return { rowCount: 1, rows: [{ id: IDS.cita }] }
  }

  if (texto.includes('c.cliente_id AS "clienteId"') && texto.includes('WHERE c.id = $1')) {
    return {
      rowCount: 1,
      rows: [{
        id: IDS.cita,
        clienteId: IDS.ficha,
        mascotaId: IDS.mascota,
        servicioId: IDS.servicio,
        veterinarioId: IDS.veterinario,
        fechaHora: params[0] || '2030-12-20T15:00:00.000Z',
        estado: 'pendiente',
      }],
    }
  }

  return vacio()
}

db.usarPool({
  query: (sql, params) => Promise.resolve(despachar(sql, params)),
  connect: () =>
    Promise.resolve({
      query: (sql, params) => Promise.resolve(despachar(sql, params)),
      release() {},
    }),
})

const app = require('../src/app')

function tokenDe(usuario, opciones = {}) {
  return jwt.sign({ rol: usuario.rol }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: usuario.id,
    expiresIn: opciones.expiresIn || '1h',
    issuer: 'vet-san-marcos-api',
    audience: 'vet-san-marcos',
  })
}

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

function pedir(method, path, { token, body, raw } = {}) {
  return new Promise((resolve, reject) => {
    const servidor = app.listen(0, '127.0.0.1', () => {
      const { port } = servidor.address()
      const contenido = raw !== undefined ? raw : (body !== undefined ? JSON.stringify(body) : null)
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path,
          method,
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(contenido !== null
              ? {
                  'Content-Type': 'application/json',
                  'Content-Length': Buffer.byteLength(contenido),
                }
              : {}),
          },
        },
        (res) => {
          const trozos = []
          res.on('data', (trozo) => trozos.push(trozo))
          res.on('end', () => {
            servidor.close()
            const texto = Buffer.concat(trozos).toString('utf8')
            let json = null
            if (texto) {
              try {
                json = JSON.parse(texto)
              } catch {
                json = null
              }
            }
            resolve({ status: res.statusCode, json, texto })
          })
        },
      )
      req.on('error', (error) => {
        servidor.close()
        reject(error)
      })
      if (contenido !== null) {
        req.write(contenido)
      }
      req.end()
    })
  })
}

const FECHA_LUNES = '2030-06-10'
const JORNADA_LUNES = {
  dia_semana: 1,
  hora_apertura: '09:00',
  hora_cierre: '12:00',
  activo: true,
}

function limpiar() {
  escenario.usuario = null
  escenario.sinMigracion = false
  escenario.jornadas = []
  escenario.pausas = []
  escenario.cierres = []
  escenario.citasDisponibilidad = []
  escenario.duracionServicio = 30
  escenario.servicioActivo = true
  escenario.solapeVeterinario = 0
  escenario.dupMascota = false
  escenario.insertarCita = true
  escenario.citaReagendar = null
}

test.beforeEach(() => {
  limpiar()
})

test('disponibilidad sin tablas de agenda responde 503', async () => {
  escenario.sinMigracion = true
  const respuesta = await pedir(
    'GET',
    `/api/v1/citas/disponibilidad?fecha=${FECHA_LUNES}&servicioId=${IDS.servicio}`,
  )
  assert.equal(respuesta.status, 503)
  assert.equal(respuesta.json.codigo, 'AGENDA_SIN_MIGRACION')
})

test('disponibilidad sin jornada activa no inventa horarios', async () => {
  const respuesta = await pedir(
    'GET',
    `/api/v1/citas/disponibilidad?fecha=${FECHA_LUNES}&servicioId=${IDS.servicio}`,
  )
  assert.equal(respuesta.status, 200)
  assert.equal(respuesta.json.franjas.length, 0)
  assert.match(respuesta.json.mensaje || '', /Configura|atención|Sin/i)
})

test('disponibilidad respeta jornada y duración del servicio', async () => {
  escenario.jornadas = [JORNADA_LUNES]
  escenario.duracionServicio = 30
  const respuesta = await pedir(
    'GET',
    `/api/v1/citas/disponibilidad?fecha=${FECHA_LUNES}&servicioId=${IDS.servicio}`,
  )
  assert.equal(respuesta.status, 200)
  const horas = respuesta.json.franjas.map((f) => f.hora)
  assert.ok(horas.includes('09:00'))
  assert.ok(horas.includes('09:15'))
  assert.ok(!horas.includes('11:45'), 'última franja debe caber en cierre')
  assert.equal(respuesta.json.duracionMin, 30)
  assert.equal(respuesta.json.zonaHoraria, 'America/Santiago')
})

test('disponibilidad excluye horario ocupado', async () => {
  const { instanteDesdeFechaHoraLocal } = require('../src/utils/zonaSantiago')
  escenario.jornadas = [JORNADA_LUNES]
  escenario.citasDisponibilidad = [
    {
      fechaHora: instanteDesdeFechaHoraLocal(FECHA_LUNES, '10:00').toISOString(),
      veterinarioId: null,
      duracionMin: 30,
    },
  ]
  const respuesta = await pedir(
    'GET',
    `/api/v1/citas/disponibilidad?fecha=${FECHA_LUNES}&servicioId=${IDS.servicio}`,
  )
  const horas = respuesta.json.franjas.map((f) => f.hora)
  assert.ok(!horas.includes('10:00'))
})

test('disponibilidad en día cerrado excepcional no ofrece franjas', async () => {
  escenario.jornadas = [JORNADA_LUNES]
  escenario.cierres = [{ fecha: FECHA_LUNES, motivo: 'Feriado' }]
  const respuesta = await pedir(
    'GET',
    `/api/v1/citas/disponibilidad?fecha=${FECHA_LUNES}&servicioId=${IDS.servicio}`,
  )
  assert.equal(respuesta.json.franjas.length, 0)
  assert.match(respuesta.json.mensaje || '', /no atiende/i)
})

test('disponibilidad pública no expone datos clínicos ni clientes', async () => {
  escenario.jornadas = [JORNADA_LUNES]
  const respuesta = await pedir(
    'GET',
    `/api/v1/citas/disponibilidad?fecha=${FECHA_LUNES}&servicioId=${IDS.servicio}`,
  )
  const serializado = JSON.stringify(respuesta.json)
  assert.ok(!/clienteNombre|mascotaNombre|correo|diagnóstico/i.test(serializado))
  for (const franja of respuesta.json.franjas) {
    assert.ok(franja.hora)
    assert.ok(franja.fechaHora)
    assert.equal(Object.keys(franja).sort().join(','), 'fechaHora,hora,veterinarioId')
  }
})

test('solo admin puede guardar jornada', async () => {
  escenario.usuario = usuario('cliente')
  const respuesta = await pedir('PUT', '/api/v1/agenda/jornada-clinica', {
    token: tokenDe(escenario.usuario),
    body: {
      jornadas: [
        { diaSemana: 1, horaApertura: '09:00', horaCierre: '18:00', activo: true },
      ],
    },
  })
  assert.equal(respuesta.status, 403)
})

test('guardar jornada rechaza apertura posterior al cierre', async () => {
  escenario.usuario = usuario('admin')
  const respuesta = await pedir('PUT', '/api/v1/agenda/jornada-clinica', {
    token: tokenDe(escenario.usuario),
    body: {
      jornadas: [
        { diaSemana: 1, horaApertura: '18:00', horaCierre: '09:00', activo: true },
      ],
    },
  })
  assert.equal(respuesta.status, 400)
  assert.match(respuesta.json.error, /anterior/)
})

test('admin guarda jornada y GET la devuelve', async () => {
  escenario.usuario = usuario('admin')
  const cuerpo = {
    jornadas: [
      { diaSemana: 1, horaApertura: '09:00', horaCierre: '17:00', activo: true },
      { diaSemana: 0, horaApertura: '09:00', horaCierre: '13:00', activo: false },
    ],
    pausas: [{ diaSemana: 1, horaInicio: '13:00', horaFin: '14:00' }],
    cierresExcepcionales: [{ fecha: '2030-12-25', motivo: 'Navidad' }],
  }
  const guardado = await pedir('PUT', '/api/v1/agenda/jornada-clinica', {
    token: tokenDe(escenario.usuario),
    body: cuerpo,
  })
  assert.equal(guardado.status, 200)
  assert.equal(escenario.jornadas.length, 2)
  assert.equal(escenario.pausas.length, 1)
  assert.equal(escenario.cierres.length, 1)

  escenario.usuario = usuario('admin')
  const lectura = await pedir('GET', '/api/v1/agenda/jornada-clinica', {
    token: tokenDe(escenario.usuario),
  })
  assert.equal(lectura.status, 200)
  assert.equal(lectura.json.jornadas.length, 2)
})

test('dos reservas concurrentes al mismo veterinario: la segunda recibe 409', async () => {
  const cuenta = usuario('recepcion')
  escenario.usuario = cuenta
  escenario.solapeVeterinario = 0

  const cuerpo = {
    clienteId: IDS.ficha,
    mascotaId: IDS.mascota,
    servicioId: IDS.servicio,
    veterinarioId: IDS.veterinario,
    fechaHora: '2030-12-20T15:00:00.000Z',
  }

  const primera = await pedir('POST', '/api/v1/citas', {
    token: tokenDe(cuenta),
    body: cuerpo,
  })
  assert.equal(primera.status, 201)

  const segunda = await pedir('POST', '/api/v1/citas', {
    token: tokenDe(cuenta),
    body: cuerpo,
  })
  assert.equal(segunda.status, 409)
  assert.match(segunda.json.error, /reservado|horario/i)
})

test('reagendar rechaza a cliente con 403', async () => {
  escenario.usuario = usuario('cliente')
  const respuesta = await pedir('PATCH', `/api/v1/citas/${IDS.cita}/horario`, {
    token: tokenDe(escenario.usuario),
    body: { fechaHora: '2030-12-21T15:00:00.000Z' },
  })
  assert.equal(respuesta.status, 403)
})

test('reagendar aplica solape y devuelve 409', async () => {
  escenario.usuario = usuario('recepcion')
  escenario.citaReagendar = {
    id: IDS.cita,
    mascota_id: IDS.mascota,
    estado: 'confirmada',
    veterinario_id: IDS.veterinario,
    fecha_hora: '2030-12-20T14:00:00.000Z',
    duracion_min: 30,
  }
  escenario.solapeVeterinario = 1
  const respuesta = await pedir('PATCH', `/api/v1/citas/${IDS.cita}/horario`, {
    token: tokenDe(escenario.usuario),
    body: {
      fechaHora: '2030-12-20T15:00:00.000Z',
      veterinarioId: IDS.veterinario,
    },
  })
  assert.equal(respuesta.status, 409)
})

test('reagendar exitoso para recepción', async () => {
  escenario.usuario = usuario('recepcion')
  escenario.citaReagendar = {
    id: IDS.cita,
    mascota_id: IDS.mascota,
    estado: 'pendiente',
    veterinario_id: null,
    fecha_hora: '2030-12-20T14:00:00.000Z',
    duracion_min: 30,
  }
  escenario.solapeVeterinario = 0
  const respuesta = await pedir('PATCH', `/api/v1/citas/${IDS.cita}/horario`, {
    token: tokenDe(escenario.usuario),
    body: { fechaHora: '2030-12-21T16:00:00.000Z' },
  })
  assert.equal(respuesta.status, 200)
  assert.ok(respuesta.json.cita)
})

test('citas contiguas sin solape: verificación unitaria de intervalos', () => {
  const { intervalosSeSolapan } = require('../src/utils/solapamientoCitas')
  assert.equal(intervalosSeSolapan('2030-06-10T13:00:00.000Z', 30, '2030-06-10T13:30:00.000Z', 30), false)
  assert.equal(intervalosSeSolapan('2030-06-10T13:00:00.000Z', 30, '2030-06-10T13:15:00.000Z', 30), true)
})