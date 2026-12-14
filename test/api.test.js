process.env.FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173'
process.env.JWT_SECRET = process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 64
  ? process.env.JWT_SECRET
  : 'a'.repeat(64)

const test = require('node:test')
const assert = require('node:assert/strict')
const http = require('node:http')
const jwt = require('jsonwebtoken')
const db = require('../src/config/db')
const app = require('../src/app')
const especificacion = require('../src/openapi/especificacion')
const { limitarContacto } = require('../src/middleware/limitarContacto')

const IDS = {
  admin: '11111111-1111-4111-8111-111111111111',
  cliente: '22222222-2222-4222-8222-222222222222',
  otro: '33333333-3333-4333-8333-333333333333',
  recepcion: '44444444-4444-4444-8444-444444444444',
  veterinario: '55555555-5555-4555-8555-555555555555',
  tecnico: '66666666-6666-4666-8666-666666666666',
  inactivo: '77777777-7777-4777-8777-777777777777',
  ficha: '88888888-8888-4888-8888-888888888888',
  cita: '99999999-9999-4999-8999-999999999999',
  servicio: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  mascota: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  contacto: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
}

const escenario = {
  usuario: null,
  mensajesContacto: [],
  solape: false,
  citaBloqueada: null,
  citaDetalle: null,
  cuentaObjetivo: null,
  consultas: [],
  citasListado: [],
  asignaciones: [],
  tareas: [],
  citaEstado: 'confirmada',
  citaExiste: true,
  tecnicosLista: [],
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
  escenario.consultas.push({ texto, params })

  if (texto === 'BEGIN' || texto === 'COMMIT' || texto === 'ROLLBACK') {
    return vacio()
  }
  if (texto.includes('pg_advisory_xact_lock')) {
    return { rowCount: 1, rows: [{}] }
  }
  if (texto.includes('duracion_min FROM servicios')) {
    return { rowCount: 1, rows: [{ duracion_min: 60 }] }
  }
  if (texto.includes('tstzrange')) {
    return escenario.solape
      ? { rowCount: 1, rows: [{ id: 'solape' }] }
      : vacio()
  }
  if (texto.includes('SELECT 1 FROM usuarios')) {
    return { rowCount: 1, rows: [{}] }
  }
  if (
    texto.includes('FROM usuarios')
    && texto.includes('WHERE id = $1')
    && texto.startsWith('SELECT')
    && !texto.includes('contrasena_hash')
  ) {
    const usuario = escenario.usuario
    if (!usuario || usuario.id !== params[0]) {
      return vacio()
    }
    return { rowCount: 1, rows: [filaUsuario(usuario)] }
  }
  if (texto.includes('FOR UPDATE')) {
    return escenario.citaBloqueada
      ? { rowCount: 1, rows: [escenario.citaBloqueada] }
      : vacio()
  }
  if (texto.includes('FROM citas c') && texto.includes('ORDER BY c.fecha_hora DESC')) {
    if (texto.includes('c.veterinario_id =')) {
      const filas = (escenario.citasListado || []).filter(
        (r) => r.veterinarioId === params[0],
      )
      return { rowCount: filas.length, rows: filas }
    }
    if (texto.includes('cita_tecnico_asignacion')) {
      const tecnicoId = params[0]
      const ids = new Set(
        (escenario.asignaciones || [])
          .filter((a) => a.tecnicoId === tecnicoId)
          .map((a) => a.citaId),
      )
      const filas = (escenario.citasListado || []).filter((r) => ids.has(r.id))
      return { rowCount: filas.length, rows: filas }
    }
    return {
      rowCount: (escenario.citasListado || []).length,
      rows: escenario.citasListado || [],
    }
  }
  if (texto.includes('cita_tecnico_asignacion') && texto.includes('SELECT 1')) {
    const [citaId, tecnicoId] = params
    const ok = (escenario.asignaciones || []).some(
      (a) => a.citaId === citaId && a.tecnicoId === tecnicoId,
    )
    return ok ? { rowCount: 1, rows: [{}] } : vacio()
  }
  if (texto.includes('INSERT INTO cita_tecnico_asignacion')) {
    const duplicado = (escenario.asignaciones || []).some(
      (a) => a.citaId === params[0] && a.tecnicoId === params[1],
    )
    if (duplicado) {
      return vacio()
    }
    escenario.asignaciones.push({ citaId: params[0], tecnicoId: params[1] })
    return { rowCount: 1, rows: [{ cita_id: params[0] }] }
  }
  if (texto.includes('SELECT id FROM citas WHERE id')) {
    return escenario.citaExiste === false
      ? vacio()
      : { rowCount: 1, rows: [{ id: params[0] }] }
  }
  if (
    texto.includes('FROM cita_tecnico_asignacion a')
    && texto.includes('JOIN usuarios u')
  ) {
    const filas = (escenario.asignaciones || [])
      .filter((a) => a.citaId === params[0])
      .map((a) => ({
        tecnicoId: a.tecnicoId,
        tecnicoNombre: escenario.nombreTecnicoPorId?.[a.tecnicoId] || 'Técnico',
        asignadoEn: '2026-01-01T00:00:00.000Z',
      }))
    return { rowCount: filas.length, rows: filas }
  }
  if (texto.includes("rol = 'tecnico'") && texto.includes('activo = TRUE')) {
    return {
      rowCount: (escenario.tecnicosLista || []).length,
      rows: escenario.tecnicosLista || [],
    }
  }
  if (texto.includes('SELECT id, estado FROM citas WHERE id')) {
    return {
      rowCount: 1,
      rows: [{ id: params[0], estado: escenario.citaEstado || 'confirmada' }],
    }
  }
  if (texto.includes('FROM tecnico_tarea') && texto.includes('WHERE t.tecnico_id')) {
    const filas = (escenario.tareas || []).filter((t) => t.tecnico_id === params[0])
    return { rowCount: filas.length, rows: filas }
  }
  if (texto.includes('SELECT tecnico_id FROM tecnico_tarea')) {
    const t = (escenario.tareas || []).find((x) => x.id === params[0])
    return t ? { rowCount: 1, rows: [{ tecnico_id: t.tecnico_id }] } : vacio()
  }
  if (texto.startsWith('UPDATE tecnico_tarea')) {
    const t = (escenario.tareas || []).find((x) => x.id === params[0])
    if (!t) {
      return vacio()
    }
    t.estado = params[1]
    return {
      rowCount: 1,
      rows: [{
        id: t.id,
        tecnicoId: t.tecnico_id,
        citaId: t.cita_id || null,
        categoria: t.categoria,
        titulo: t.titulo,
        estado: t.estado,
        notas: t.notas || null,
      }],
    }
  }
  if (texto.includes('INSERT INTO tecnico_tarea')) {
    const nueva = {
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      tecnico_id: params[0],
      cita_id: params[1],
      categoria: params[2],
      titulo: params[3],
      estado: 'pendiente',
      notas: params[4],
    }
    escenario.tareas.push(nueva)
    return {
      rowCount: 1,
      rows: [{
        id: nueva.id,
        tecnicoId: nueva.tecnico_id,
        citaId: nueva.cita_id,
        categoria: nueva.categoria,
        titulo: nueva.titulo,
        estado: nueva.estado,
        notas: nueva.notas,
      }],
    }
  }
  if (
    texto.includes('FROM citas c')
    && texto.includes('WHERE c.id = $1')
    && !texto.includes('FOR UPDATE')
  ) {
    return escenario.citaDetalle
      ? { rowCount: 1, rows: [escenario.citaDetalle] }
      : vacio()
  }
  if (texto.includes('FROM mascotas')) {
    return vacio()
  }
  if (texto.includes('FROM servicios')) {
    return vacio()
  }
  if (texto.includes('INSERT INTO citas')) {
    return { rowCount: 1, rows: [{ id: IDS.cita }] }
  }
  if (texto.startsWith('UPDATE usuarios') && texto.includes('SET activo =')) {
    const objetivo = escenario.cuentaObjetivo
    const activa = texto.includes('SET activo = TRUE')
    if (!objetivo || objetivo.id !== params[0] || objetivo.rol === 'admin') {
      return vacio()
    }
    return {
      rowCount: 1,
      rows: [{
        id: objetivo.id,
        nombre: objetivo.nombre,
        correo: objetivo.correo,
        rol: objetivo.rol,
        activo: activa,
      }],
    }
  }

  // Crear un mensaje de contacto.
  if (texto.startsWith('INSERT INTO mensaje_contacto')) {
    const [nombre, correo, asunto, mensaje] = params
    const fecha = '2026-12-10T06:00:00.000Z'

    const contacto = {
      id: IDS.contacto,
      nombre,
      correo,
      asunto,
      mensaje,
      estado: 'nuevo',
      creadoEn: fecha,
      actualizadoEn: fecha,
    }

    escenario.mensajesContacto.push(contacto)

    return {
      rowCount: 1,
      rows: [{
        id: contacto.id,
        estado: contacto.estado,
        creadoEn: contacto.creadoEn,
      }],
    }
  }

  // Contar mensajes, con filtro de estado opcional.
  if (texto.startsWith('SELECT COUNT(*)::int AS total FROM mensaje_contacto')) {
    const estado = texto.includes('WHERE estado = $1')
      ? params[0]
      : null

    const filtrados = estado
      ? escenario.mensajesContacto.filter((item) => item.estado === estado)
      : escenario.mensajesContacto

    return {
      rowCount: 1,
      rows: [{ total: filtrados.length }],
    }
  }
  // Listar mensajes con paginación.
  if (
    texto.startsWith('SELECT') &&
    texto.includes('FROM mensaje_contacto')
  ) {
    const tieneFiltro = texto.includes('WHERE estado = $1')

    const filtrados = tieneFiltro
      ? escenario.mensajesContacto.filter((item) => item.estado === params[0])
      : escenario.mensajesContacto

    const limite = Number(params[params.length - 2])
    const offset = Number(params[params.length - 1])

    const filas = filtrados.slice(offset, offset + limite)

    return {
      rowCount: filas.length,
      rows: filas,
    }
  }

  // Actualizar el estado de un mensaje.
  if (texto.startsWith('UPDATE mensaje_contacto')) {
    const [estado, id] = params

    const contacto = escenario.mensajesContacto.find(
      (item) => item.id === id
    )

    if (!contacto) return vacio()

    contacto.estado = estado
    contacto.actualizadoEn = '2026-12-10T06:10:00.000Z'

    return {
      rowCount: 1,
      rows: [{
        id: contacto.id,
        nombre: contacto.nombre,
        correo: contacto.correo,
        asunto: contacto.asunto,
        estado: contacto.estado,
        creadoEn: contacto.creadoEn,
        actualizadoEn: contacto.actualizadoEn,
      }],
    }
  }
  return vacio()
}

db.usarPool({
  query: (sql, params) => Promise.resolve(despachar(sql, params)),
  connect: () => Promise.resolve({
    query: (sql, params) => Promise.resolve(despachar(sql, params)),
    release() {},
  }),
})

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

function mensajeContactoDePrueba(extra = {}) {
  const fecha = '2026-12-10T06:00:00.000Z'

  return {
    id: IDS.contacto,
    nombre: 'Matias Prueba',
    correo: 'prueba@example.cl',
    asunto: 'Consulta de prueba',
    mensaje: 'Mensaje de prueba automatizada',
    estado: 'nuevo',
    creadoEn: fecha,
    actualizadoEn: fecha,
    ...extra,
  }
}

function pedir(method, path, { token, body, raw } = {}) {
  return new Promise((resolve, reject) => {
    const servidor = app.listen(0, '127.0.0.1', () => {
      const { port } = servidor.address()
      const contenido = raw !== undefined ? raw : (body !== undefined ? JSON.stringify(body) : null)
      const req = http.request({
        hostname: '127.0.0.1',
        port,
        path,
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(contenido !== null ? {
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
          if (texto) {
            try {
              json = JSON.parse(texto)
            } catch {
              json = null
            }
          }
          resolve({ status: res.statusCode, json, texto })
        })
      })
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

test.beforeEach(() => {
  escenario.usuario = null
  escenario.solape = false
  escenario.citaBloqueada = null
  escenario.citaDetalle = null
  escenario.cuentaObjetivo = null
  escenario.consultas = []

  escenario.citasListado = []
  escenario.asignaciones = []
  escenario.tareas = []
  escenario.citaEstado = 'confirmada'
  escenario.citaExiste = true
  escenario.tecnicosLista = []
  escenario.nombreTecnicoPorId = { [IDS.tecnico]: 'Técnico EP3' }
  escenario.mensajesContacto = []

})

test('el registro y el login rechazan un cuerpo incompleto', async () => {
  const registro = await pedir('POST', '/api/auth/registro', { body: {} })
  const login = await pedir('POST', '/api/auth/login', { body: { correo: 'a@b.cl' } })
  assert.equal(registro.status, 400)
  assert.equal(login.status, 400)
})

test('un JSON mal formado responde 400', async () => {
  const respuesta = await pedir('POST', '/api/auth/login', { raw: '{' })
  assert.equal(respuesta.status, 400)
  assert.equal(respuesta.json.error, 'JSON invalido')
})

test('Swagger y la especificación publican los endpoints reales', async () => {
  const pagina = await pedir('GET', '/api/docs/')
  const documento = await pedir('GET', '/api/openapi.json')
  assert.equal(pagina.status, 200)
  assert.match(pagina.texto, /swagger/i)
  assert.equal(documento.status, 200)
  for (const ruta of [
    '/api/v1/auth/login',
    '/api/v1/auth/me',
    '/api/v1/usuarios/veterinarios',
    '/api/v1/usuarios/{id}/activar',
    '/api/v1/usuarios/{id}/desactivar',
    '/api/v1/servicios',
    '/api/v1/mascotas/{id}',
    '/api/v1/citas/{id}/estado',
    '/api/v1/citas/disponibilidad',
    '/api/v1/agenda/jornada-clinica',
    '/api/v1/citas/{id}/horario',
    '/api/saludo',
    '/api/v1/contacto',
    '/api/v1/contacto/{id}/estado',
  ]) {
    assert.ok(documento.json.paths[ruta], ruta)
  }
  assert.equal(documento.json.components.securitySchemes.bearerAuth.scheme, 'bearer')
  for (const esquema of [
  'ContactoEntrada',
  'Contacto',
  'ContactoCambioEstado',
  'ContactoCreadoRespuesta',
  'ContactoListadoRespuesta',
  'ContactoActualizadoRespuesta',
]) {
  assert.ok(documento.json.components.schemas[esquema], esquema)
}
  assert.equal(documento.json.servers[0].url, '/')
})

test('un token ausente, falso, vencido o de usuario inactivo no entra', async () => {
  const sinToken = await pedir('GET', '/api/auth/me')
  const falso = await pedir('GET', '/api/auth/me', { token: 'no-es-un-jwt' })

  const vencido = tokenDe(usuario('admin'), { expiresIn: '-10s' })
  const sesionVencida = await pedir('GET', '/api/auth/me', { token: vencido })

  const cuenta = usuario('inactivo', { id: IDS.inactivo, activo: false, rol: 'cliente' })
  escenario.usuario = cuenta
  const apagada = await pedir('GET', '/api/auth/me', { token: tokenDe(cuenta) })

  assert.equal(sinToken.status, 401)
  assert.equal(falso.status, 401)
  assert.equal(sesionVencida.status, 401)
  assert.equal(apagada.status, 401)
  assert.equal(apagada.json.error, 'Acceso no autorizado')
})

test('si el rol del token no coincide con la base, la sesión se rechaza', async () => {
  const cuenta = usuario('cliente')
  escenario.usuario = cuenta
  const token = jwt.sign({ rol: 'admin' }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: cuenta.id,
    expiresIn: '1h',
    issuer: 'vet-san-marcos-api',
    audience: 'vet-san-marcos',
  })
  const respuesta = await pedir('GET', '/api/usuarios', { token })
  assert.equal(respuesta.status, 401)
})

test('un cliente no administra usuarios ni ve la cuenta de otro dueño', async () => {
  const cuenta = usuario('cliente')
  escenario.usuario = cuenta
  const token = tokenDe(cuenta)
  const listado = await pedir('GET', '/api/usuarios', { token })
  const ajena = await pedir('GET', `/api/usuarios/${IDS.otro}`, { token })
  assert.equal(listado.status, 403)
  assert.equal(ajena.status, 403)
})

test('el listado de mascotas de un cliente queda filtrado por su ficha', async () => {
  const cuenta = usuario('cliente')
  escenario.usuario = cuenta
  const respuesta = await pedir('GET', '/api/mascotas', { token: tokenDe(cuenta) })
  const consulta = escenario.consultas.find((item) => item.texto.includes('FROM mascotas'))
  assert.equal(respuesta.status, 200)
  assert.deepEqual(consulta.params, [IDS.ficha])
})

test('veterinario y técnico no registran mascotas', async () => {
  for (const rol of ['veterinario', 'tecnico']) {
    const cuenta = usuario(rol)
    escenario.usuario = cuenta
    const respuesta = await pedir('POST', '/api/mascotas', {
      token: tokenDe(cuenta),
      body: { nombre: 'Luna', especie: 'Canino', clienteId: IDS.ficha },
    })
    assert.equal(respuesta.status, 403)
  }
})

test('el catálogo público pide solo servicios activos', async () => {
  const publico = await pedir('GET', '/api/servicios')
  const consultaPublica = escenario.consultas.find((item) => item.texto.includes('FROM servicios'))
  assert.equal(publico.status, 200)
  assert.equal(consultaPublica.params[0], false)

  escenario.consultas = []
  const cuenta = usuario('admin')
  escenario.usuario = cuenta
  const privado = await pedir('GET', '/api/servicios', { token: tokenDe(cuenta) })
  const consultaPrivada = escenario.consultas.find((item) => item.texto.includes('FROM servicios'))
  assert.equal(privado.status, 200)
  assert.equal(consultaPrivada.params[0], true)
})

test('recepción no elimina servicios y un cliente no los crea', async () => {
  escenario.usuario = usuario('recepcion')
  const borrado = await pedir('DELETE', `/api/servicios/${IDS.servicio}`, {
    token: tokenDe(escenario.usuario),
  })
  escenario.usuario = usuario('cliente')
  const creado = await pedir('POST', '/api/servicios', {
    token: tokenDe(escenario.usuario),
    body: { nombre: 'Control', precio: 1000, duracionMin: 15 },
  })
  assert.equal(borrado.status, 403)
  assert.equal(creado.status, 403)
})

test('un cliente no elige veterinario al pedir hora', async () => {
  const cuenta = usuario('cliente')
  escenario.usuario = cuenta
  const respuesta = await pedir('POST', '/api/citas', {
    token: tokenDe(cuenta),
    body: {
      mascotaId: IDS.mascota,
      servicioId: IDS.servicio,
      fechaHora: '2026-12-20T15:00:00.000Z',
      veterinarioId: IDS.veterinario,
    },
  })
  assert.equal(respuesta.status, 400)
})

test('un técnico no agenda citas', async () => {
  const cuenta = usuario('tecnico')
  escenario.usuario = cuenta
  const respuesta = await pedir('POST', '/api/citas', {
    token: tokenDe(cuenta),
    body: {
      clienteId: IDS.ficha,
      mascotaId: IDS.mascota,
      servicioId: IDS.servicio,
      fechaHora: '2026-12-20T15:00:00.000Z',
    },
  })
  assert.equal(respuesta.status, 403)
})

test('crear una cita sobre el horario de un veterinario responde 409 y revierte la transacción', async () => {
  const cuenta = usuario('recepcion')
  escenario.usuario = cuenta
  escenario.solape = true
  const respuesta = await pedir('POST', '/api/citas', {
    token: tokenDe(cuenta),
    body: {
      clienteId: IDS.ficha,
      mascotaId: IDS.mascota,
      servicioId: IDS.servicio,
      veterinarioId: IDS.veterinario,
      fechaHora: '2026-12-20T15:00:00.000Z',
    },
  })
  assert.equal(respuesta.status, 409)
  assert.match(respuesta.json.error, /horario/)
  assert.ok(escenario.consultas.some((item) => item.texto === 'ROLLBACK'))
  assert.equal(escenario.consultas.some((item) => item.texto.includes('INSERT INTO citas')), false)
})

test('no se cancela una cita ya atendida', async () => {
  const cuenta = usuario('admin')
  escenario.usuario = cuenta
  escenario.citaBloqueada = {
    cliente_id: IDS.ficha,
    veterinario_id: IDS.veterinario,
    estado: 'atendida',
    fecha_hora: '2026-12-20T15:00:00.000Z',
    duracion_min: 30,
  }
  const respuesta = await pedir('PATCH', `/api/citas/${IDS.cita}/estado`, {
    token: tokenDe(cuenta),
    body: { estado: 'cancelada' },
  })
  assert.equal(respuesta.status, 409)
  assert.ok(escenario.consultas.some((item) => item.texto === 'ROLLBACK'))
})

test('el veterinario listará solo citas con su veterinario_id en la consulta SQL', async () => {
  const vet = usuario('veterinario')
  escenario.usuario = vet
  escenario.citasListado = [
    { id: '1', veterinarioId: IDS.veterinario, clienteId: IDS.ficha, estado: 'confirmada' },
    { id: '2', veterinarioId: IDS.admin, clienteId: IDS.ficha, estado: 'confirmada' },
  ]
  const respuesta = await pedir('GET', '/api/citas', { token: tokenDe(vet) })
  assert.equal(respuesta.status, 200)
  assert.equal(respuesta.json.length, 1)
  const listado = escenario.consultas.find((q) => q.texto.includes('c.veterinario_id ='))
  assert.ok(listado)
  assert.equal(listado.params[0], IDS.veterinario)
})

test('un veterinario no puede ver el detalle de una cita de otro profesional', async () => {
  const vet = usuario('veterinario')
  escenario.usuario = vet
  escenario.citaDetalle = {
    id: IDS.cita,
    clienteId: IDS.ficha,
    veterinarioId: IDS.recepcion,
  }
  const respuesta = await pedir('GET', `/api/citas/${IDS.cita}`, { token: tokenDe(vet) })
  assert.equal(respuesta.status, 403)
})

test('recepción sigue listando citas sin filtro de veterinario', async () => {
  const cuenta = usuario('recepcion')
  escenario.usuario = cuenta
  escenario.citasListado = [
    { id: '1', veterinarioId: IDS.veterinario },
    { id: '2', veterinarioId: null },
  ]
  const respuesta = await pedir('GET', '/api/citas', { token: tokenDe(cuenta) })
  assert.equal(respuesta.status, 200)
  assert.equal(respuesta.json.length, 2)
  assert.ok(!escenario.consultas.some((q) => q.texto.includes('c.veterinario_id = $')))
})

test('un cliente no ve la cita de otro dueño', async () => {
  const cuenta = usuario('cliente')
  escenario.usuario = cuenta
  escenario.citaDetalle = {
    id: IDS.cita,
    clienteId: IDS.otro,
    veterinarioId: null,
  }
  const respuesta = await pedir('GET', `/api/citas/${IDS.cita}`, { token: tokenDe(cuenta) })
  assert.equal(respuesta.status, 403)
})

test('una ruta desconocida responde 404', async () => {
  const respuesta = await pedir('GET', '/api/no-existe')
  assert.equal(respuesta.status, 404)
})

test('un administrador reactiva una cuenta inactiva y la desactivación sigue igual', async () => {
  const admin = usuario('admin')
  escenario.usuario = admin
  escenario.cuentaObjetivo = usuario('tecnico', {
    id: IDS.tecnico,
    nombre: 'Técnico EP3',
    correo: 'tecnico.ep3.sanmarcos@example.test',
    activo: false,
  })
  const token = tokenDe(admin)

  const activada = await pedir('PATCH', `/api/usuarios/${IDS.tecnico}/activar`, { token })
  assert.equal(activada.status, 200)
  assert.equal(activada.json.usuario.activo, true)
  assert.equal(activada.json.usuario.rol, 'tecnico')
  assert.equal(activada.json.usuario.correo, 'tecnico.ep3.sanmarcos@example.test')

  const cambio = escenario.consultas.find((item) => item.texto.includes('SET activo = TRUE'))
  assert.deepEqual(cambio.params, [IDS.tecnico])
  assert.equal(cambio.texto.includes('SET nombre'), false)
  assert.equal(cambio.texto.includes('SET correo'), false)
  assert.equal(cambio.texto.includes('SET rol'), false)

  const desactivada = await pedir('PATCH', `/api/usuarios/${IDS.tecnico}/desactivar`, { token })
  assert.equal(desactivada.status, 200)
  assert.equal(desactivada.json.usuario.activo, false)
  assert.equal(desactivada.json.usuario.rol, 'tecnico')
})

test('reactivar exige sesión, permiso y un usuario que no sea administrador', async () => {
  const sinToken = await pedir('PATCH', `/api/usuarios/${IDS.tecnico}/activar`)
  assert.equal(sinToken.status, 401)

  const cliente = usuario('cliente')
  escenario.usuario = cliente
  const sinPermiso = await pedir('PATCH', `/api/usuarios/${IDS.tecnico}/activar`, {
    token: tokenDe(cliente),
  })
  assert.equal(sinPermiso.status, 403)

  const admin = usuario('admin')
  escenario.usuario = admin
  const token = tokenDe(admin)
  const invalido = await pedir('PATCH', '/api/usuarios/no-es-uuid/activar', { token })
  assert.equal(invalido.status, 400)

  const inexistente = await pedir('PATCH', `/api/usuarios/${IDS.otro}/activar`, { token })
  assert.equal(inexistente.status, 404)

  const otroAdmin = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  escenario.cuentaObjetivo = usuario('admin', { id: otroAdmin })
  const administradora = await pedir('PATCH', `/api/usuarios/${otroAdmin}/activar`, { token })
  assert.equal(administradora.status, 404)

  const bajaAdmin = await pedir('PATCH', `/api/usuarios/${otroAdmin}/desactivar`, { token })
  assert.equal(bajaAdmin.status, 404)

  const propia = await pedir('PATCH', `/api/usuarios/${IDS.admin}/desactivar`, { token })
  assert.equal(propia.status, 400)
})

test('el técnico lista citas solo con asignación en cita_tecnico_asignacion', async () => {
  const tecnico = usuario('tecnico')
  escenario.usuario = tecnico
  escenario.citasListado = [
    { id: 'cita-a', clienteId: IDS.ficha, veterinarioId: IDS.veterinario },
    { id: 'cita-b', clienteId: IDS.ficha, veterinarioId: IDS.veterinario },
  ]
  escenario.asignaciones = [{ citaId: 'cita-a', tecnicoId: IDS.tecnico }]

  const respuesta = await pedir('GET', '/api/citas', { token: tokenDe(tecnico) })
  assert.equal(respuesta.status, 200)
  assert.equal(respuesta.json.length, 1)
  assert.equal(respuesta.json[0].id, 'cita-a')
  const listado = escenario.consultas.find((q) => q.texto.includes('cita_tecnico_asignacion'))
  assert.ok(listado)
  assert.equal(listado.params[0], IDS.tecnico)
})

test('el técnico recibe 403 al ver una cita no asignada', async () => {
  const tecnico = usuario('tecnico')
  escenario.usuario = tecnico
  escenario.citaDetalle = {
    id: IDS.cita,
    clienteId: IDS.ficha,
    veterinarioId: IDS.veterinario,
  }
  escenario.asignaciones = []

  const respuesta = await pedir('GET', `/api/citas/${IDS.cita}`, { token: tokenDe(tecnico) })
  assert.equal(respuesta.status, 403)
})

test('recepción asigna técnico a una cita y el cliente no lista tareas', async () => {
  escenario.usuario = usuario('recepcion')
  const tokenRecep = tokenDe(escenario.usuario)

  const asignacion = await pedir(
    'POST',
    `/api/citas/${IDS.cita}/asignacion-tecnico`,
    { token: tokenRecep, body: { tecnicoId: IDS.tecnico } },
  )
  assert.equal(asignacion.status, 201)
  assert.deepEqual(escenario.asignaciones[0], {
    citaId: IDS.cita,
    tecnicoId: IDS.tecnico,
  })

  const cliente = usuario('cliente')
  escenario.usuario = cliente
  const tareasCliente = await pedir('GET', '/api/tecnico/tareas', { token: tokenDe(cliente) })
  assert.equal(tareasCliente.status, 403)
})

test('el técnico actualiza el estado de sus tareas y no las de otro', async () => {
  const idTarea = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
  escenario.tareas = [
    {
      id: idTarea,
      tecnico_id: IDS.tecnico,
      categoria: 'materiales',
      titulo: 'Preparar jeringas',
      estado: 'pendiente',
    },
    {
      id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
      tecnico_id: IDS.otro,
      categoria: 'limpieza',
      titulo: 'Otra área',
      estado: 'pendiente',
    },
  ]

  const tecnico = usuario('tecnico')
  escenario.usuario = tecnico
  const propia = await pedir('PATCH', `/api/tecnico/tareas/${idTarea}`, {
    token: tokenDe(tecnico),
    body: { estado: 'en_proceso' },
  })
  assert.equal(propia.status, 200)
  assert.equal(propia.json.estado, 'en_proceso')

  const ajena = await pedir('PATCH', `/api/tecnico/tareas/ffffffff-ffff-4fff-8fff-ffffffffffff`, {
    token: tokenDe(tecnico),
    body: { estado: 'completada' },
  })
  assert.equal(ajena.status, 403)

  escenario.usuario = usuario('veterinario')
  const vet = await pedir('GET', '/api/tecnico/tareas', { token: tokenDe(escenario.usuario) })
  assert.equal(vet.status, 403)
})

test('recepción lista técnicos activos y el cliente recibe 403', async () => {
  escenario.usuario = usuario('recepcion')
  escenario.tecnicosLista = [{ id: IDS.tecnico, nombre: 'Técnico EP3' }]
  const token = tokenDe(escenario.usuario)
  const listado = await pedir('GET', '/api/usuarios/tecnicos', { token })
  assert.equal(listado.status, 200)
  assert.equal(listado.json.tecnicos.length, 1)

  const cliente = usuario('cliente')
  escenario.usuario = cliente
  const bloqueo = await pedir('GET', '/api/usuarios/tecnicos', { token: tokenDe(cliente) })
  assert.equal(bloqueo.status, 403)
})

test('asignación duplicada responde 200 con duplicado y GET lista asignaciones', async () => {
  escenario.usuario = usuario('recepcion')
  escenario.asignaciones = [{ citaId: IDS.cita, tecnicoId: IDS.tecnico }]
  const token = tokenDe(escenario.usuario)

  const duplicada = await pedir('POST', `/api/citas/${IDS.cita}/asignacion-tecnico`, {
    token,
    body: { tecnicoId: IDS.tecnico },
  })
  assert.equal(duplicada.status, 200)
  assert.equal(duplicada.json.duplicado, true)

  const lista = await pedir('GET', `/api/citas/${IDS.cita}/asignaciones-tecnico`, { token })
  assert.equal(lista.status, 200)
  assert.equal(lista.json.asignaciones.length, 1)
})

test('GET asignaciones devuelve 404 si la cita no existe', async () => {
  escenario.usuario = usuario('recepcion')
  escenario.citaExiste = false
  const respuesta = await pedir('GET', `/api/citas/${IDS.cita}/asignaciones-tecnico`, {
    token: tokenDe(escenario.usuario),
  })
  assert.equal(respuesta.status, 404)
})

test('asignar técnico sin token responde 401', async () => {
  const respuesta = await pedir('POST', `/api/citas/${IDS.cita}/asignacion-tecnico`, {
    body: { tecnicoId: IDS.tecnico },
  })
  assert.equal(respuesta.status, 401)
})

test('recepción no crea tarea vinculada a cita sin asignar al técnico', async () => {
  escenario.usuario = usuario('recepcion')
  escenario.asignaciones = []
  const respuesta = await pedir('POST', '/api/tecnico/tareas', {
    token: tokenDe(escenario.usuario),
    body: {
      tecnicoId: IDS.tecnico,
      citaId: IDS.cita,
      categoria: 'apoyo_vacunacion',
      titulo: 'Apoyar vacunación',
    },
  })
  assert.equal(respuesta.status, 409)
})

test('las rutas /api/v1 responden igual que las rutas heredadas /api', async () => {
  const publico = await pedir('GET', '/api/v1/servicios')
  const legado = await pedir('GET', '/api/servicios')
  assert.equal(publico.status, 200)
  assert.equal(legado.status, 200)
  assert.equal(publico.texto, legado.texto)

  const sinTokenV1 = await pedir('GET', '/api/v1/auth/me')
  const sinToken = await pedir('GET', '/api/auth/me')
  assert.equal(sinTokenV1.status, 401)
  assert.equal(sinToken.status, 401)
})

test('M2 permite enviar mensajes públicos y los guarda', async () => {
  const respuesta = await pedir('POST', '/api/v1/contacto', {
    body: {
      nombre: 'Matias',
      correo: 'PRUEBA@example.cl',
      asunto: 'Consulta veterinaria',
      mensaje: 'Quiero consultar por un servicio.',
    },
  })

  assert.equal(respuesta.status, 201)
  assert.equal(respuesta.json.mensaje, 'Mensaje enviado correctamente')
  assert.equal(respuesta.json.contacto.estado, 'nuevo')
  assert.equal(respuesta.json.contacto.id, IDS.contacto)

  const insercion = escenario.consultas.find(
    (item) => item.texto.startsWith('INSERT INTO mensaje_contacto')
  )

  assert.ok(insercion)
  assert.deepEqual(insercion.params, [
    'Matias',
    'prueba@example.cl',
    'Consulta veterinaria',
    'Quiero consultar por un servicio.',
  ])

  assert.equal(escenario.mensajesContacto.length, 1)
})

test('Rechaza nombres vacíos, correos inválidos y mensajes demasiado largos', async () => {
  const base = {
    nombre: 'Matias',
    correo: 'prueba@example.cl',
    asunto: 'Consulta',
    mensaje: 'Mensaje válido',
  }

  const nombreVacio = await pedir('POST', '/api/v1/contacto', {
    body: { ...base, nombre: '' },
  })

  const correoInvalido = await pedir('POST', '/api/v1/contacto', {
    body: { ...base, correo: 'correo-invalido' },
  })

  const mensajeLargo = await pedir('POST', '/api/v1/contacto', {
    body: { ...base, mensaje: 'x'.repeat(5001) },
  })

  assert.equal(nombreVacio.status, 400)
  assert.equal(correoInvalido.status, 400)
  assert.equal(mensajeLargo.status, 400)

  assert.equal(
    escenario.consultas.some((item) =>
      item.texto.startsWith('INSERT INTO mensaje_contacto')
    ),
    false
  )

  assert.equal(escenario.mensajesContacto.length, 0)
})

test('M2 exige sesión y rol administrador para consultar y actualizar mensajes', async () => {
  const sinToken = await pedir('GET', '/api/v1/contacto')
  assert.equal(sinToken.status, 401)

  const cliente = usuario('cliente')
  escenario.usuario = cliente
  const tokenCliente = tokenDe(cliente)

  const listado = await pedir('GET', '/api/v1/contacto', {
    token: tokenCliente,
  })

  const actualizacion = await pedir(
    'PATCH',
    `/api/v1/contacto/${IDS.contacto}/estado`,
    {
      token: tokenCliente,
      body: { estado: 'leido' },
    }
  )

  assert.equal(listado.status, 403)
  assert.equal(actualizacion.status, 403)
})

test('M2 permite al administrador listar mensajes con filtros y paginación', async () => {
  const admin = usuario('admin')
  escenario.usuario = admin

  escenario.mensajesContacto = [
    mensajeContactoDePrueba(),
    mensajeContactoDePrueba({
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      estado: 'leido',
    }),
  ]

  const respuesta = await pedir(
    'GET',
    '/api/v1/contacto?pagina=1&limite=20&estado=nuevo',
    { token: tokenDe(admin) }
  )

  assert.equal(respuesta.status, 200)
  assert.equal(respuesta.json.mensajes.length, 1)
  assert.equal(respuesta.json.mensajes[0].estado, 'nuevo')
  assert.equal(respuesta.json.paginacion.total, 1)
  assert.equal(respuesta.json.paginacion.pagina, 1)
  assert.equal(respuesta.json.paginacion.limite, 20)

  const consultaTotal = escenario.consultas.find(
    (item) => item.texto.startsWith('SELECT COUNT(*)::int AS total')
  )

  assert.deepEqual(consultaTotal.params, ['nuevo'])
})

test('M2 permite al administrador cambiar estados y rechaza identificadores inexistentes', async () => {
  const admin = usuario('admin')
  escenario.usuario = admin
  escenario.mensajesContacto = [mensajeContactoDePrueba()]

  const token = tokenDe(admin)

  const actualizado = await pedir(
    'PATCH',
    `/api/v1/contacto/${IDS.contacto}/estado`,
    {
      token,
      body: { estado: 'leido' },
    }
  )

  assert.equal(actualizado.status, 200)
  assert.equal(actualizado.json.contacto.estado, 'leido')
  assert.equal(
    actualizado.json.contacto.actualizadoEn,
    '2026-12-10T06:10:00.000Z'
  )

  const estadoInvalido = await pedir(
    'PATCH',
    `/api/v1/contacto/${IDS.contacto}/estado`,
    {
      token,
      body: { estado: 'pendiente' },
    }
  )

  assert.equal(estadoInvalido.status, 400)

  const uuidInexistente = await pedir(
    'PATCH',
    `/api/v1/contacto/${IDS.otro}/estado`,
    {
      token,
      body: { estado: 'archivado' },
    }
  )

  assert.equal(uuidInexistente.status, 404)

  const uuidInvalido = await pedir(
    'PATCH',
    '/api/v1/contacto/no-es-uuid/estado',
    {
      token,
      body: { estado: 'leido' },
    }
  )

  assert.equal(uuidInvalido.status, 400)
})

test('M2 el limitador permite cinco solicitudes y bloquea la sexta', () => {
  const ipPrueba = 'ip-aislada-prueba-limitador-contacto'
  const resultados = []

  for (let intento = 1; intento <= 6; intento += 1) {
    let codigo = 200
    let cuerpo = null
    let siguiente = false
    const cabeceras = {}

    const req = {
      ip: ipPrueba,
      socket: { remoteAddress: ipPrueba },
    }

    const res = {
      set(nombre, valor) {
        cabeceras[nombre] = valor
        return this
      },
      status(valor) {
        codigo = valor
        return this
      },
      json(datos) {
        cuerpo = datos
        return this
      },
    }

    limitarContacto(req, res, () => {
      siguiente = true
    })

    resultados.push({ codigo, siguiente, cuerpo, cabeceras })
  }

  for (let i = 0; i < 5; i += 1) {
    assert.equal(resultados[i].siguiente, true)
    assert.equal(resultados[i].codigo, 200)
  }

  assert.equal(resultados[5].siguiente, false)
  assert.equal(resultados[5].codigo, 429)
  assert.match(
    resultados[5].cuerpo.error,
    /demasiados mensajes/
  )

  assert.ok(Number(resultados[5].cabeceras['Retry-After']) > 0)
})
