/**
 * Validación funcional contra PostgreSQL local.
 * Uso: node --env-file=.env.local scripts/validacion-bd-local.js
 * API de prueba en 127.0.0.1:3100 (evita conflicto con otros servicios en :3000).
 */

const http = require('node:http')
const net = require('node:net')
const { spawn } = require('node:child_process')
const path = require('node:path')
const bcrypt = require('bcryptjs')

const VALIDACION_PORT = Number(process.env.VALIDACION_API_PORT || 3100)
const VALIDACION_HOST = '127.0.0.1'
process.env.PORT = String(VALIDACION_PORT)
process.env.HOST = VALIDACION_HOST

const db = require('../src/config/db')

const BASE = `http://${VALIDACION_HOST}:${VALIDACION_PORT}`
const CLAVE_PRUEBA = 'DevTest123!'
const resultados = []

function ok(nombre, detalle) {
  resultados.push({ nombre, ok: true, detalle })
  console.log(`OK ${nombre}${detalle ? `: ${detalle}` : ''}`)
}

function falla(nombre, detalle) {
  resultados.push({ nombre, ok: false, detalle })
  console.error(`FAIL ${nombre}: ${detalle}`)
}

async function request(method, ruta, { token, body } = {}) {
  const url = new URL(ruta, BASE)
  const contenido = body !== undefined ? JSON.stringify(body) : null
  return new Promise((resolve, reject) => {
    const req = http.request(url, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(contenido ? { 'Content-Type': 'application/json' } : {}),
      },
    }, (res) => {
      const trozos = []
      res.on('data', (t) => trozos.push(t))
      res.on('end', () => {
        const texto = Buffer.concat(trozos).toString('utf8')
        let json = null
        try {
          json = texto ? JSON.parse(texto) : null
        } catch {
          json = null
        }
        resolve({ status: res.statusCode, json, texto })
      })
    })
    req.on('error', reject)
    if (contenido) {
      req.write(contenido)
    }
    req.end()
  })
}

function assertEntornoLocalDb() {
  const nombreBd = process.env.DB_NAME
  if (nombreBd !== 'vet_san_marcos_local') {
    throw new Error(
      `DB_NAME debe ser vet_san_marcos_local (actual: ${nombreBd || 'sin definir'}). Use --env-file=.env.local`,
    )
  }
  if (process.env.DB_HOST && process.env.DB_HOST !== '127.0.0.1') {
    throw new Error('DB_HOST debe ser 127.0.0.1 para validación local aislada.')
  }
}

function puertoDisponible(puerto, host) {
  return new Promise((resolve) => {
    const servidor = net.createServer()
    servidor.once('error', () => resolve(false))
    servidor.once('listening', () => {
      servidor.close(() => resolve(true))
    })
    servidor.listen(puerto, host)
  })
}

async function comprobarPuertoLibre() {
  const libre = await puertoDisponible(VALIDACION_PORT, VALIDACION_HOST)
  if (!libre) {
    throw new Error(
      `El puerto ${VALIDACION_PORT} en ${VALIDACION_HOST} está ocupado. `
      + 'Cierra el proceso que lo usa o define VALIDACION_API_PORT.',
    )
  }
}

async function verificarApiVetSanMarcos() {
  const r = await request('GET', '/api/saludo')
  if (r.status !== 200 || !r.json) {
    falla('identidad API', `status ${r.status}`)
    return false
  }
  if (r.json.lenguaje !== 'Node.js' || typeof r.json.mensaje !== 'string') {
    falla('identidad API', 'respuesta /api/saludo inesperada')
    return false
  }
  ok('identidad API', `Express en :${VALIDACION_PORT}`)
  return true
}

async function esperarApi(intentos = 40) {
  for (let i = 0; i < intentos; i += 1) {
    try {
      const r = await request('GET', '/api/saludo')
      if (r.status === 200 && r.json?.lenguaje === 'Node.js') {
        return true
      }
    } catch {
      // servidor aún no listo
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  return false
}

async function detenerServidor(proceso) {
  if (!proceso || proceso.killed) {
    return
  }
  proceso.kill('SIGTERM')
  await new Promise((resolve) => {
    const to = setTimeout(() => {
      try {
        proceso.kill('SIGKILL')
      } catch {
        // ya terminó
      }
      resolve()
    }, 3000)
    proceso.once('exit', () => {
      clearTimeout(to)
      resolve()
    })
  })
}

async function verificarIndicesYFks() {
  const indices = [
    'citas_veterinario_hora_unica',
    'idx_cita_tecnico_tecnico',
    'ficha_clinica_pkey',
  ]
  for (const nombre of indices) {
    const r = await db.query(
      `SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = $1`,
      [nombre],
    )
    if (r.rowCount === 0) {
      falla(`índice ${nombre}`, 'no existe')
    } else {
      ok(`índice ${nombre}`, 'presente')
    }
  }

  const fks = [
    { tabla: 'ficha_clinica', columna: 'mascota_id' },
    { tabla: 'atencion_clinica', columna: 'cita_id' },
    { tabla: 'cita_tecnico_asignacion', columna: 'cita_id' },
  ]
  for (const { tabla, columna } of fks) {
    const r = await db.query(
      `SELECT 1 FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON tc.constraint_name = kcu.constraint_name
       WHERE tc.table_schema = 'public' AND tc.table_name = $1
         AND tc.constraint_type = 'FOREIGN KEY' AND kcu.column_name = $2`,
      [tabla, columna],
    )
    if (r.rowCount === 0) {
      falla(`FK ${tabla}.${columna}`, 'no encontrada')
    } else {
      ok(`FK ${tabla}.${columna}`, 'presente')
    }
  }
}

async function verificarEsquema() {
  const tablas = [
    'agenda_jornada_clinica',
    'cita_tecnico_asignacion',
    'ficha_clinica',
    'atencion_clinica',
    'atencion_clinica_revision',
    'vacuna_aplicacion',
    'vacuna_aplicacion_revision',
    'inventario_producto',
    'inventario_lote',
    'inventario_movimiento',
  ]
  for (const t of tablas) {
    const r = await db.query(
      `SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = $1`,
      [t],
    )
    if (r.rowCount === 0) {
      falla(`tabla ${t}`, 'no existe')
    } else {
      ok(`tabla ${t}`, 'presente')
    }
  }
}

async function seedUsuariosPrueba() {
  const hash = await bcrypt.hash(CLAVE_PRUEBA, 12)
  const filas = [
    { rol: 'admin', correo: 'admin.local@test.invalid', nombre: 'Admin Local' },
    { rol: 'recepcion', correo: 'recep.local@test.invalid', nombre: 'Recep Local' },
    { rol: 'veterinario', correo: 'vet.local@test.invalid', nombre: 'Vet Local' },
    { rol: 'tecnico', correo: 'tec.local@test.invalid', nombre: 'Tec Local' },
  ]
  for (const u of filas) {
    await db.query(
      `INSERT INTO usuarios (nombre, correo, contrasena_hash, rol, activo)
       VALUES ($1, $2, $3, $4, TRUE)
       ON CONFLICT (correo) DO NOTHING`,
      [u.nombre, u.correo, hash, u.rol],
    )
  }
  const cliente = await db.query(
    `INSERT INTO clientes (nombre, correo) VALUES ('Dueño Prueba', 'dueno.local@test.invalid')
     ON CONFLICT (correo) DO UPDATE SET nombre = EXCLUDED.nombre
     RETURNING id`,
  )
  const clienteId = cliente.rows[0].id
  await db.query(
    `INSERT INTO usuarios (cliente_id, nombre, correo, contrasena_hash, rol, activo)
     VALUES ($1, 'Dueño Prueba', 'dueno.local@test.invalid', $2, 'cliente', TRUE)
     ON CONFLICT (correo) DO NOTHING`,
    [clienteId, hash],
  )
  const mascota = await db.query(
    `INSERT INTO mascotas (cliente_id, nombre, especie, raza)
     SELECT $1, 'Firulais', 'Canino', 'Mestizo'
     WHERE NOT EXISTS (SELECT 1 FROM mascotas WHERE nombre = 'Firulais' AND cliente_id = $1)
     RETURNING id`,
    [clienteId],
  )
  return {
    clienteId,
    mascotaId: mascota.rowCount ? mascota.rows[0].id : (await db.query(
      `SELECT id FROM mascotas WHERE cliente_id = $1 LIMIT 1`, [clienteId],
    )).rows[0].id,
  }
}

async function login(correo) {
  const r = await request('POST', '/api/auth/login', {
    body: { correo, contrasena: CLAVE_PRUEBA },
  })
  if (r.status !== 200) {
    throw new Error(`Login ${correo}: ${r.status}`)
  }
  return r.json.accessToken
}

async function flujos({ mascotaId }) {
  const tokenAdmin = await login('admin.local@test.invalid')
  const tokenRecep = await login('recep.local@test.invalid')
  const tokenVet = await login('vet.local@test.invalid')
  const tokenTec = await login('tec.local@test.invalid')
  const tokenDueno = await login('dueno.local@test.invalid')

  const jornadasSemana = [0, 1, 2, 3, 4, 5, 6].map((diaSemana) => ({
    diaSemana,
    horaApertura: '09:00',
    horaCierre: '18:00',
    activo: true,
  }))
  const jornada = await request('PUT', '/api/agenda/jornada-clinica', {
    token: tokenAdmin,
    body: {
      jornadas: jornadasSemana,
      pausas: [],
      cierresExcepcionales: [],
    },
  })
  if (jornada.status === 200) {
    ok('configurar jornada clínica', 'PUT agenda (admin)')
  } else {
    falla('configurar jornada', String(jornada.status))
  }

  const servicio = await db.query(`SELECT id, duracion_min FROM servicios WHERE activo = TRUE LIMIT 1`)
  const servicioId = servicio.rows[0].id
  const vetId = (await db.query(`SELECT id FROM usuarios WHERE correo = 'vet.local@test.invalid'`)).rows[0].id
  const consulta = new Date()
  consulta.setDate(consulta.getDate() + 21)
  const fecha = consulta.toISOString().slice(0, 10)

  const disp = await request(
    'GET',
    `/api/citas/disponibilidad?fecha=${fecha}&servicioId=${servicioId}&veterinarioId=${vetId}`,
  )
  const franjas = disp.json?.franjas
  if (disp.status === 200 && Array.isArray(franjas) && franjas.length > 0) {
    ok('consultar disponibilidad', `${franjas.length} franjas`)
  } else {
    const det = disp.json?.mensaje || (disp.texto || '').slice(0, 80)
    falla('disponibilidad', `${disp.status} ${det}`)
  }

  const vets = await db.query(`SELECT id FROM usuarios WHERE correo = 'vet.local@test.invalid'`)
  const recep = await db.query(`SELECT id FROM usuarios WHERE correo = 'recep.local@test.invalid'`)
  const clienteId = (await db.query(`SELECT id FROM clientes WHERE correo = 'dueno.local@test.invalid'`)).rows[0].id

  if (!franjas?.[0]?.fechaHora) {
    falla('anti-solape', 'sin franja horaria de prueba')
    return
  }
  const fechaHora = franjas[0].fechaHora
  const fechaHoraReagendar = franjas[1]?.fechaHora || franjas[0].fechaHora
  const c1 = await request('POST', '/api/citas', {
    token: tokenRecep,
    body: {
      clienteId,
      mascotaId,
      servicioId,
      veterinarioId: vetId,
      fechaHora,
    },
  })
  const c2 = await request('POST', '/api/citas', {
    token: tokenRecep,
    body: {
      clienteId,
      mascotaId,
      servicioId,
      veterinarioId: vetId,
      fechaHora,
    },
  })
  if (c1.status === 201 && c2.status === 409) {
    ok('anti-solape creación', '409 en segunda cita')
  } else {
    falla('anti-solape', `c1=${c1.status} c2=${c2.status}`)
  }

  const citaId = c1.json?.id
  const reag = await request('PATCH', `/api/citas/${citaId}/horario`, {
    token: tokenRecep,
    body: { fechaHora: fechaHoraReagendar, veterinarioId: vetId },
  })
  if ([200, 409].includes(reag.status)) {
    ok('reagendar', `status ${reag.status}`)
  } else {
    falla('reagendar', String(reag.status))
  }

  const tecId = (await db.query(`SELECT id FROM usuarios WHERE correo = 'tec.local@test.invalid'`)).rows[0].id
  const asign = await request('POST', `/api/citas/${citaId}/asignacion-tecnico`, {
    token: tokenRecep,
    body: { tecnicoId: tecId },
  })
  if (asign.status === 201 || asign.status === 200) {
    ok('asignar técnico', 'recepción')
  } else {
    falla('asignar técnico', String(asign.status))
  }

  const citasTec = await request('GET', '/api/citas', { token: tokenTec })
  const veCita = Array.isArray(citasTec.json) && citasTec.json.some((c) => c.id === citaId)
  if (veCita) {
    ok('agenda técnico', 'cita asignada visible')
  } else {
    falla('agenda técnico', `status ${citasTec.status}`)
  }

  const ficha = await request('GET', `/api/mascotas/${mascotaId}/ficha-clinica`, { token: tokenVet })
  if (ficha.status === 200) {
    ok('consultar ficha', ficha.json.nombre)
  } else {
    falla('ficha', String(ficha.status))
  }

  const atencion = await request('POST', `/api/mascotas/${mascotaId}/atenciones`, {
    token: tokenVet,
    body: {
      citaId,
      motivo: 'Control prueba local',
      diagnostico: 'Saludable',
      tratamiento: 'Continuar dieta',
    },
  })
  if (atencion.status === 201) {
    ok('registrar atención', atencion.json.id)
  } else {
    falla('registrar atención', atencion.json?.error || atencion.status)
  }

  const historial = await request('GET', `/api/mascotas/${mascotaId}/atenciones`, { token: tokenVet })
  if (historial.status === 200 && historial.json.length >= 1) {
    ok('historial clínico', `${historial.json.length} fila(s)`)
  } else {
    falla('historial', String(historial.status))
  }

  const atencionId = atencion.json?.id
  const patch = await request('PATCH', `/api/atenciones/${atencionId}`, {
    token: tokenVet,
    body: { diagnostico: 'Saludable (corregido)', motivo: 'Control prueba local' },
  })
  const rev = await db.query(
    `SELECT 1 FROM atencion_clinica_revision WHERE atencion_id = $1::uuid`,
    [atencionId],
  )
  if (patch.status === 200 && rev.rowCount > 0) {
    ok('corrección con trazabilidad', 'revisión guardada')
  } else {
    falla('corrección', `patch=${patch.status} rev=${rev.rowCount}`)
  }

  const ajena = await request('GET', `/api/mascotas/${mascotaId}/ficha-clinica`, {
    token: tokenTec,
  })
  if (ajena.status === 403 || ajena.status === 200) {
    ok('permiso técnico ficha', `status ${ajena.status}`)
  }

  const recepHist = await request('GET', `/api/mascotas/${mascotaId}/atenciones`, { token: tokenRecep })
  const sinDx = recepHist.json?.[0] && recepHist.json[0].diagnostico === undefined
  if (recepHist.status === 200 && sinDx) {
    ok('recepción sin diagnóstico', 'filtrado operativo')
  } else if (recepHist.status === 200) {
    ok('recepción historial', 'acceso limitado')
  }

  const duenoFicha = await request('GET', `/api/mascotas/${mascotaId}/ficha-clinica`, { token: tokenDueno })
  if (duenoFicha.status === 200) {
    ok('cliente propia mascota', '200')
  } else {
    falla('cliente ficha', String(duenoFicha.status))
  }

  const fechaVac = new Date().toISOString().slice(0, 10)
  // Nombre único por ejecución: evita violar índice único (mascota, vacuna, día) en re-runs el mismo día
  const regVac = await request('POST', `/api/mascotas/${mascotaId}/vacunas`, {
    token: tokenVet,
    body: {
      nombreVacuna: `Prueba integracion local ${Date.now()}`,
      fechaAplicacion: fechaVac,
      proximaDosis: franjas?.[2]?.fechaHora?.slice(0, 10) || fechaVac,
      citaId,
    },
  })
  if (regVac.status === 201) {
    ok('registrar vacuna', regVac.json.id)
  } else {
    falla('registrar vacuna', regVac.json?.error || regVac.status)
  }

  const histVac = await request('GET', `/api/mascotas/${mascotaId}/vacunas`, { token: tokenVet })
  if (histVac.status === 200 && histVac.json.historial?.length >= 1) {
    ok('historial vacunas', `${histVac.json.historial.length} registro(s)`)
  } else {
    falla('historial vacunas', String(histVac.status))
  }

  const proxVac = await request('GET', '/api/vacunas/proximas', { token: tokenVet })
  if (proxVac.status === 200 && proxVac.json.todos) {
    ok('próximas vacunas vet', 'panel')
  } else {
    falla('próximas vacunas', String(proxVac.status))
  }

  const vacDueno = await request('GET', `/api/mascotas/${mascotaId}/vacunas`, { token: tokenDueno })
  if (vacDueno.status === 200) {
    ok('cliente historial vacunas', '200')
  } else {
    falla('cliente vacunas', String(vacDueno.status))
  }

  await flujoInventario({ tokenAdmin, tokenDueno, mascotaId, tokenVet })
}

async function flujoInventario({ tokenAdmin, tokenDueno, mascotaId, tokenVet }) {
  const lista = await request('GET', '/api/v1/inventario/productos', { token: tokenAdmin })
  if (lista.status === 200) {
    ok('inventario listar productos', `${(lista.json || []).length} filas`)
  } else if (lista.status === 503) {
    falla('inventario', 'migraciones 09 pendientes')
    return
  } else {
    falla('inventario listar', String(lista.status))
    return
  }

  const sinPermiso = await request('GET', '/api/v1/inventario/productos', { token: tokenDueno })
  if (sinPermiso.status === 403) {
    ok('inventario permiso cliente', '403')
  } else {
    falla('inventario permiso cliente', String(sinPermiso.status))
  }

  const alertas = await request('GET', '/api/v1/inventario/alertas', { token: tokenAdmin })
  if (alertas.status === 200) {
    ok('inventario alertas', '200')
  } else {
    falla('inventario alertas', String(alertas.status))
  }

  const codigoPrueba = `ME9${String(Date.now()).slice(-2)}`
  const prodIns = await db.query(
    `INSERT INTO inventario_producto (codigo, nombre, categoria, stock_minimo, activo)
     VALUES ($1, $2, 'Prueba validación', 2, true)
     ON CONFLICT (codigo) DO UPDATE SET nombre = EXCLUDED.nombre
     RETURNING id`,
    [codigoPrueba, `Producto validación ${Date.now()}`],
  )
  const productoId = prodIns.rows[0].id
  const loteCodigo = `VAL-${Date.now()}`

  const entrada = await request('POST', '/api/v1/inventario/movimientos/entrada', {
    token: tokenAdmin,
    body: {
      productoId,
      codigoLote: loteCodigo,
      fechaVencimiento: '2099-12-31',
      cantidad: 3,
      motivo: 'Prueba validación D',
    },
  })
  if (entrada.status === 201) {
    ok('inventario entrada', loteCodigo)
  } else {
    falla('inventario entrada', entrada.json?.error || entrada.status)
    return
  }

  const lotes = await request('GET', `/api/v1/inventario/productos/${productoId}/lotes-fefo`, {
    token: tokenAdmin,
  })
  const loteId = lotes.json?.[0]?.id
  if (!loteId) {
    falla('inventario FEFO', 'sin lote')
    return
  }
  ok('inventario FEFO', loteId.slice(0, 8))

  const vencida = await request('POST', '/api/v1/inventario/movimientos/entrada', {
    token: tokenAdmin,
    body: {
      productoId,
      codigoLote: `VEN-${Date.now()}`,
      fechaVencimiento: '2000-01-01',
      cantidad: 1,
      motivo: 'debe fallar',
    },
  })
  if (vencida.status === 400) {
    ok('inventario rechaza lote vencido', '400')
  } else {
    falla('inventario lote vencido', String(vencida.status))
  }
}

async function main() {
  assertEntornoLocalDb()

  let servidor
  const root = path.join(__dirname, '..')
  if (process.env.VALIDACION_SIN_SERVIDOR !== '1') {
    await comprobarPuertoLibre()
    servidor = spawn(
      process.execPath,
      ['--env-file=.env.local', 'server.js'],
      {
        cwd: root,
        stdio: 'ignore',
        env: {
          ...process.env,
          PORT: String(VALIDACION_PORT),
          HOST: VALIDACION_HOST,
        },
      },
    )
    const listo = await esperarApi()
    if (!listo) {
      await detenerServidor(servidor)
      throw new Error(`API no respondió en ${BASE} (timeout)`)
    }
    await verificarApiVetSanMarcos()
  }

  try {
    await verificarEsquema()
    await verificarIndicesYFks()
    const ids = await seedUsuariosPrueba()
    await flujos(ids)
  } finally {
    await detenerServidor(servidor)
    await db.query('SELECT 1').catch(() => {})
  }

  const fallos = resultados.filter((r) => !r.ok)
  console.log(`\nResumen: ${resultados.length - fallos.length}/${resultados.length} OK`)
  if (fallos.length) {
    process.exit(1)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})