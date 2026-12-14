const db = require('../config/db')
const {
  puedeAccederFichaMascota,
  puedeRegistrarVacuna,
  filtrarVacunaPorNivel,
} = require('../utils/autorizacionVacunacion')
const {
  clasificarProximaDosis,
  validarFechaAplicacion,
  validarFechaOpcional,
} = require('../utils/vacunacionUtil')
const { consumoVacunaEnTransaccion } = require('../utils/inventarioTransacciones')

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CAMPOS_CORRECCION = [
  'nombreVacuna',
  'fechaAplicacion',
  'lote',
  'proximaDosis',
  'observaciones',
  'profesionalId',
  'atencionId',
  'citaId',
]

const rol = (req) => req.usuario?.rol

function textoNombreVacuna(val) {
  const s = typeof val === 'string' ? val.trim() : ''
  if (s.length < 2 || s.length > 200) {
    return { error: 'nombreVacuna debe tener entre 2 y 200 caracteres' }
  }
  return s
}

function textoOpcional(val, max = 4000) {
  if (val === undefined || val === null) {
    return null
  }
  const s = String(val).trim()
  if (!s) {
    return null
  }
  if (s.length > max) {
    return { error: `Texto demasiado largo (máx. ${max})` }
  }
  return s
}

function filaVacuna(row) {
  const proxima = row.proxima_dosis || row.proximaDosis || null
  return {
    id: row.id,
    mascotaId: row.mascota_id || row.mascotaId,
    nombreVacuna: row.nombre_vacuna || row.nombreVacuna,
    fechaAplicacion: row.fecha_aplicacion || row.fechaAplicacion,
    profesionalId: row.profesional_id || row.profesionalId,
    profesionalNombre: row.profesional_nombre || row.profesionalNombre,
    lote: row.lote,
    proximaDosis: proxima,
    estadoProxima: clasificarProximaDosis(proxima),
    observaciones: row.observaciones,
    atencionId: row.atencion_id || row.atencionId || null,
    citaId: row.cita_id || row.citaId || null,
    registradoPor: row.registrado_por || row.registradoPor,
    inventarioProductoId: row.inventario_producto_id || row.inventarioProductoId || null,
    inventarioLoteId: row.inventario_lote_id || row.inventarioLoteId || null,
    inventarioMovimientoId: row.inventario_movimiento_id || row.inventarioMovimientoId || null,
    creadoEn: row.creado_en || row.creadoEn,
    actualizadoEn: row.actualizado_en || row.actualizadoEn,
    mascotaNombre: row.mascota_nombre || row.mascotaNombre,
  }
}

const SQL_VACUNA_BASE = `
  SELECT v.id, v.mascota_id, v.nombre_vacuna, v.fecha_aplicacion,
         v.profesional_id, p.nombre AS profesional_nombre,
         v.lote, v.proxima_dosis, v.observaciones,
         v.atencion_id, v.cita_id, v.registrado_por, v.inventario_producto_id,
         v.inventario_lote_id, v.inventario_movimiento_id,
         v.creado_en, v.actualizado_en,
         m.nombre AS mascota_nombre
  FROM vacuna_aplicacion v
  JOIN usuarios p ON p.id = v.profesional_id
  JOIN mascotas m ON m.id = v.mascota_id
`

async function listarHistorialMascota(req, res) {
  const { mascotaId } = req.params
  if (!UUID.test(mascotaId)) {
    return res.status(400).json({ error: 'mascotaId inválido' })
  }
  try {
    const acceso = await puedeAccederFichaMascota(req, mascotaId)
    if (!acceso.ok) {
      return res.status(acceso.status).json({ error: acceso.error })
    }

    const r = await db.query(
      `${SQL_VACUNA_BASE}
       WHERE v.mascota_id = $1::uuid
       ORDER BY v.fecha_aplicacion DESC, v.creado_en DESC`,
      [mascotaId],
    )

    const filas = r.rows
      .map((row) => filaVacuna(row))
      .map((row) => filtrarVacunaPorNivel(row, acceso.nivel))
      .filter(Boolean)

    const ultima = filas[0] || null
  const conProxima = filas.filter((f) => f.proximaDosis)

    return res.status(200).json({
      mascotaId,
      historial: filas,
      ultimaVacuna: ultima,
      proximasRegistradas: conProxima,
    })
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(503).json({ codigo: 'VACUNACION_SIN_MIGRACION' })
    }
    return res.status(500).json({ error: 'No se pudo consultar el historial' })
  }
}

async function registrarVacuna(req, res) {
  const { mascotaId } = req.params
  if (!UUID.test(mascotaId)) {
    return res.status(400).json({ error: 'mascotaId inválido' })
  }

  const body = req.body || {}
  const nombreVacuna = textoNombreVacuna(body.nombreVacuna)
  if (nombreVacuna?.error) {
    return res.status(400).json({ error: nombreVacuna.error })
  }

  const fechaAplicacion = typeof body.fechaAplicacion === 'string'
    ? body.fechaAplicacion.trim().slice(0, 10)
    : ''
  const errFecha = validarFechaAplicacion(fechaAplicacion)
  if (errFecha) {
    return res.status(400).json({ error: errFecha })
  }

  const proxima = validarFechaOpcional(body.proximaDosis, {
    etiqueta: 'proximaDosis',
    desde: fechaAplicacion,
  })
  if (proxima.error) {
    return res.status(400).json({ error: proxima.error })
  }

  const lote = textoOpcional(body.lote, 120)
  if (lote?.error) {
    return res.status(400).json({ error: lote.error })
  }
  const observaciones = textoOpcional(body.observaciones)
  if (observaciones?.error) {
    return res.status(400).json({ error: observaciones.error })
  }

  let profesionalId = body.profesionalId
  if (rol(req) === 'veterinario') {
    profesionalId = req.usuario.id
  } else if (rol(req) === 'tecnico') {
    if (!UUID.test(profesionalId)) {
      return res.status(400).json({ error: 'profesionalId obligatorio para técnicos' })
    }
  } else if (rol(req) === 'admin' && body.profesionalId) {
    if (!UUID.test(profesionalId)) {
      return res.status(400).json({ error: 'profesionalId inválido' })
    }
  } else if (rol(req) === 'admin') {
    profesionalId = req.usuario.id
  } else {
    return res.status(403).json({ error: 'No autorizado' })
  }

  let citaId = body.citaId || null
  let atencionId = body.atencionId || null
  if (citaId && !UUID.test(citaId)) {
    return res.status(400).json({ error: 'citaId inválido' })
  }
  if (atencionId && !UUID.test(atencionId)) {
    return res.status(400).json({ error: 'atencionId inválido' })
  }

  const inventarioProductoId = body.inventarioProductoId
    ? (UUID.test(body.inventarioProductoId) ? body.inventarioProductoId : null)
    : null
  const inventarioLoteId = body.inventarioLoteId
    ? (UUID.test(body.inventarioLoteId) ? body.inventarioLoteId : null)
    : null
  if (inventarioLoteId && !inventarioProductoId) {
    return res.status(400).json({ error: 'inventarioProductoId obligatorio con lote' })
  }

  try {
    const acceso = await puedeRegistrarVacuna(req, mascotaId)
    if (!acceso.ok) {
      return res.status(acceso.status).json({ error: acceso.error })
    }

    const profesional = await db.query(
      `SELECT id, rol, activo FROM usuarios WHERE id = $1::uuid`,
      [profesionalId],
    )
    if (profesional.rowCount === 0 || profesional.rows[0].rol !== 'veterinario') {
      return res.status(400).json({ error: 'El profesional responsable debe ser un veterinario activo' })
    }
    if (!profesional.rows[0].activo) {
      return res.status(400).json({ error: 'Veterinario inactivo' })
    }

    if (citaId) {
      const cita = await db.query(
        `SELECT id, mascota_id, veterinario_id FROM citas WHERE id = $1::uuid`,
        [citaId],
      )
      if (cita.rowCount === 0 || cita.rows[0].mascota_id !== mascotaId) {
        return res.status(409).json({ error: 'La cita no corresponde a esta mascota' })
      }
    }

    let vacunaId
    if (inventarioLoteId) {
      const tx = await consumoVacunaEnTransaccion({
        mascotaId,
        loteId: inventarioLoteId,
        productoId: inventarioProductoId,
        usuarioId: req.usuario.id,
        datosVacuna: {
          nombreVacuna,
          fechaAplicacion,
          profesionalId,
          loteTexto: lote,
          proximaDosis: proxima.valor,
          observaciones,
          atencionId,
          citaId,
        },
      })
      if (tx.error) {
        return res.status(tx.status || 400).json({ error: tx.error })
      }
      vacunaId = tx.vacunaId
    } else {
      const ins = await db.query(
        `INSERT INTO vacuna_aplicacion (
            mascota_id, nombre_vacuna, fecha_aplicacion, profesional_id,
            lote, proxima_dosis, observaciones, atencion_id, cita_id,
            registrado_por, inventario_producto_id
         ) VALUES (
            $1::uuid, $2, $3::date, $4::uuid,
            $5, $6::date, $7, $8::uuid, $9::uuid,
            $10::uuid, $11::uuid
         )
         RETURNING id`,
        [
          mascotaId,
          nombreVacuna,
          fechaAplicacion,
          profesionalId,
          lote,
          proxima.valor,
          observaciones,
          atencionId,
          citaId,
          req.usuario.id,
          inventarioProductoId,
        ],
      )
      vacunaId = ins.rows[0].id
    }

    const det = await db.query(
      `${SQL_VACUNA_BASE} WHERE v.id = $1::uuid`,
      [vacunaId],
    )
    const fila = filtrarVacunaPorNivel(filaVacuna(det.rows[0]), acceso.nivel)
    return res.status(201).json(fila)
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'Ya existe una aplicación con el mismo nombre y fecha' })
    }
    if (error.code === '42P01') {
      return res.status(503).json({ codigo: 'VACUNACION_SIN_MIGRACION' })
    }
    console.error('registrarVacuna:', error.message)
    return res.status(500).json({ error: 'No se pudo registrar la vacuna' })
  }
}

async function obtenerVacuna(req, res) {
  const { id } = req.params
  if (!UUID.test(id)) {
    return res.status(400).json({ error: 'id inválido' })
  }
  try {
    const r = await db.query(`${SQL_VACUNA_BASE} WHERE v.id = $1::uuid`, [id])
    if (r.rowCount === 0) {
      return res.status(404).json({ error: 'Registro no encontrado' })
    }
    const acceso = await puedeAccederFichaMascota(req, r.rows[0].mascota_id)
    if (!acceso.ok) {
      return res.status(acceso.status).json({ error: acceso.error })
    }
    const fila = filtrarVacunaPorNivel(filaVacuna(r.rows[0]), acceso.nivel)
    return res.status(200).json(fila)
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(503).json({ codigo: 'VACUNACION_SIN_MIGRACION' })
    }
    return res.status(500).json({ error: 'No se pudo consultar el registro' })
  }
}

async function corregirVacuna(req, res) {
  const { id } = req.params
  if (!UUID.test(id)) {
    return res.status(400).json({ error: 'id inválido' })
  }
  if (!['veterinario', 'admin'].includes(rol(req))) {
    return res.status(403).json({ error: 'Solo veterinarios o administración corrigen vacunas' })
  }

  const body = req.body || {}
  const sets = []
  const params = [id]
  const snapshot = {}

  for (const clave of CAMPOS_CORRECCION) {
    if (body[clave] === undefined) {
      continue
    }
    if (clave === 'nombreVacuna') {
      const n = textoNombreVacuna(body.nombreVacuna)
      if (n?.error) {
        return res.status(400).json({ error: n.error })
      }
      snapshot.nombreVacuna = n
      params.push(n)
      sets.push(`nombre_vacuna = $${params.length}`)
      continue
    }
    if (clave === 'fechaAplicacion') {
      const err = validarFechaAplicacion(body.fechaAplicacion)
      if (err) {
        return res.status(400).json({ error: err })
      }
      snapshot.fechaAplicacion = body.fechaAplicacion
      params.push(body.fechaAplicacion)
      sets.push(`fecha_aplicacion = $${params.length}::date`)
      continue
    }
    if (clave === 'proximaDosis') {
      const prox = validarFechaOpcional(body.proximaDosis, { etiqueta: 'proximaDosis' })
      if (prox.error) {
        return res.status(400).json({ error: prox.error })
      }
      snapshot.proximaDosis = prox.valor
      params.push(prox.valor)
      sets.push(`proxima_dosis = $${params.length}::date`)
      continue
    }
    if (clave === 'profesionalId') {
      if (!UUID.test(body.profesionalId)) {
        return res.status(400).json({ error: 'profesionalId inválido' })
      }
      snapshot.profesionalId = body.profesionalId
      params.push(body.profesionalId)
      sets.push(`profesional_id = $${params.length}::uuid`)
      continue
    }
    if (clave === 'lote' || clave === 'observaciones') {
      const t = textoOpcional(body[clave], clave === 'lote' ? 120 : 4000)
      if (t?.error) {
        return res.status(400).json({ error: t.error })
      }
      snapshot[clave] = t
      const col = clave === 'lote' ? 'lote' : 'observaciones'
      params.push(t)
      sets.push(`${col} = $${params.length}`)
      continue
    }
    if (clave === 'atencionId' || clave === 'citaId') {
      if (body[clave] && !UUID.test(body[clave])) {
        return res.status(400).json({ error: `${clave} inválido` })
      }
      snapshot[clave] = body[clave] || null
      const col = clave === 'atencionId' ? 'atencion_id' : 'cita_id'
      params.push(body[clave] || null)
      sets.push(`${col} = $${params.length}::uuid`)
    }
  }

  if (sets.length === 0) {
    return res.status(400).json({ error: 'Sin cambios' })
  }

  try {
    const actual = await db.query(
      `SELECT * FROM vacuna_aplicacion WHERE id = $1::uuid`,
      [id],
    )
    if (actual.rowCount === 0) {
      return res.status(404).json({ error: 'Registro no encontrado' })
    }
    const fila = actual.rows[0]
    const acceso = await puedeAccederFichaMascota(req, fila.mascota_id)
    if (!acceso.ok) {
      return res.status(acceso.status).json({ error: acceso.error })
    }
    if (rol(req) === 'veterinario' && fila.profesional_id !== req.usuario.id) {
      return res.status(403).json({ error: 'Solo el profesional responsable puede corregir' })
    }

    const datosAnteriores = {}
    for (const k of Object.keys(snapshot)) {
      const map = {
        nombreVacuna: 'nombre_vacuna',
        fechaAplicacion: 'fecha_aplicacion',
        proximaDosis: 'proxima_dosis',
        profesionalId: 'profesional_id',
        lote: 'lote',
        observaciones: 'observaciones',
        atencionId: 'atencion_id',
        citaId: 'cita_id',
      }
      datosAnteriores[k] = fila[map[k]]
    }

    const conexion = await db.connect()
    try {
      await conexion.query('BEGIN')
      await conexion.query(
        `INSERT INTO vacuna_aplicacion_revision (vacuna_id, editado_por, datos_anteriores)
         VALUES ($1::uuid, $2::uuid, $3::jsonb)`,
        [id, req.usuario.id, JSON.stringify(datosAnteriores)],
      )
      await conexion.query(
        `UPDATE vacuna_aplicacion
         SET ${sets.join(', ')}, actualizado_en = CURRENT_TIMESTAMP
         WHERE id = $1::uuid`,
        params,
      )
      await conexion.query('COMMIT')
    } catch (err) {
      await conexion.query('ROLLBACK')
      throw err
    } finally {
      conexion.release()
    }

    const det = await db.query(`${SQL_VACUNA_BASE} WHERE v.id = $1::uuid`, [id])
    const resp = filtrarVacunaPorNivel(filaVacuna(det.rows[0]), acceso.nivel)
    return res.status(200).json(resp)
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'Conflicto con registro existente' })
    }
    if (error.code === '42P01') {
      return res.status(503).json({ codigo: 'VACUNACION_SIN_MIGRACION' })
    }
    return res.status(500).json({ error: 'No se pudo corregir el registro' })
  }
}

async function listarProximas(req, res) {
  const r = rol(req)
  const limite = Math.min(Math.max(Number(req.query?.limite) || 30, 1), 100)
  try {
    if (r === 'cliente') {
      const clienteId = req.usuario.clienteId
      if (!clienteId) {
        return res.status(403).json({ error: 'Ficha de cliente no disponible' })
      }
      const q = await db.query(
        `${SQL_VACUNA_BASE}
         WHERE m.cliente_id = $1::uuid
         ORDER BY v.proxima_dosis NULLS LAST, v.fecha_aplicacion DESC
         LIMIT $2`,
        [clienteId, limite],
      )
      return res.status(200).json(mapearProximas(q.rows, 'dueno'))
    }

    if (r === 'veterinario') {
      const vetId = req.usuario.id
      const q = await db.query(
        `${SQL_VACUNA_BASE}
         WHERE (
           v.profesional_id = $1::uuid
           OR EXISTS (
             SELECT 1 FROM citas c
             WHERE c.mascota_id = v.mascota_id AND c.veterinario_id = $1::uuid
           )
           OR EXISTS (
             SELECT 1 FROM atencion_clinica a
             WHERE a.mascota_id = v.mascota_id AND a.veterinario_id = $1::uuid
           )
         )
         ORDER BY v.proxima_dosis NULLS LAST, v.fecha_aplicacion DESC
         LIMIT $2`,
        [vetId, limite],
      )
      return res.status(200).json(mapearProximas(q.rows, 'completo'))
    }

    if (r === 'admin' || r === 'recepcion') {
      const q = await db.query(
        `${SQL_VACUNA_BASE}
         ORDER BY v.proxima_dosis NULLS LAST, v.fecha_aplicacion DESC
         LIMIT $1`,
        [limite],
      )
      const nivel = r === 'admin' ? 'completo' : 'operativo'
      return res.status(200).json(mapearProximas(q.rows, nivel))
    }

    if (r === 'tecnico') {
      const q = await db.query(
        `SELECT v.id, v.mascota_id, v.nombre_vacuna, v.fecha_aplicacion,
                v.profesional_id, p.nombre AS profesional_nombre,
                v.lote, v.proxima_dosis, v.observaciones,
                v.atencion_id, v.cita_id, v.registrado_por, v.inventario_producto_id,
                v.creado_en, v.actualizado_en, m.nombre AS mascota_nombre
         FROM vacuna_aplicacion v
         JOIN usuarios p ON p.id = v.profesional_id
         JOIN mascotas m ON m.id = v.mascota_id
         JOIN cita_tecnico_asignacion t ON t.cita_id = v.cita_id
         WHERE t.tecnico_id = $1::uuid
         ORDER BY v.proxima_dosis NULLS LAST
         LIMIT $2`,
        [req.usuario.id, limite],
      )
      return res.status(200).json(mapearProximas(q.rows, 'apoyo'))
    }

    return res.status(403).json({ error: 'No autorizado' })
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(503).json({ codigo: 'VACUNACION_SIN_MIGRACION' })
    }
    return res.status(500).json({ error: 'No se pudieron consultar próximas dosis' })
  }
}

function mapearProximas(rows, nivel) {
  const hoy = new Date()
  const registros = rows.map((row) => {
    const fila = filaVacuna(row)
    const filtrada = filtrarVacunaPorNivel(fila, nivel)
    return filtrada
  }).filter(Boolean)

  const vencidas = registros.filter((f) => f.estadoProxima === 'vencida')
  const proximas = registros.filter((f) => f.estadoProxima === 'proxima')
  const sinFecha = registros.filter((f) => f.estadoProxima === 'sin_fecha')

  return {
    generadoEn: hoy.toISOString(),
    vencidas,
    proximas,
    sinFecha,
    todos: registros,
  }
}

async function citasVacunacionTecnico(req, res) {
  if (rol(req) !== 'tecnico') {
    return res.status(403).json({ error: 'Solo técnicos' })
  }
  try {
    const r = await db.query(
      `SELECT c.id, c.fecha_hora AS "fechaHora", c.estado,
              m.id AS "mascotaId", m.nombre AS "mascotaNombre",
              s.nombre AS "servicioNombre",
              u.nombre AS "veterinarioNombre", u.id AS "veterinarioId"
       FROM citas c
       JOIN cita_tecnico_asignacion t ON t.cita_id = c.id
       JOIN mascotas m ON m.id = c.mascota_id
       JOIN servicios s ON s.id = c.servicio_id
       JOIN usuarios u ON u.id = c.veterinario_id
       WHERE t.tecnico_id = $1::uuid
         AND (
           lower(s.nombre) LIKE '%vacun%'
           OR s.nombre ILIKE 'Vacunación'
         )
         AND c.estado IN ('pendiente', 'confirmada')
       ORDER BY c.fecha_hora ASC`,
      [req.usuario.id],
    )
    return res.status(200).json(r.rows)
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(503).json({ codigo: 'VACUNACION_SIN_MIGRACION' })
    }
    return res.status(500).json({ error: 'No se pudieron listar citas de vacunación' })
  }
}

module.exports = {
  listarHistorialMascota,
  registrarVacuna,
  obtenerVacuna,
  corregirVacuna,
  listarProximas,
  citasVacunacionTecnico,
}