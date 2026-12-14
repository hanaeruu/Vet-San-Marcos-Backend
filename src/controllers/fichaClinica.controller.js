const db = require('../config/db')
const {
  puedeAccederFichaMascota,
  filtrarAtencionPorNivel,
} = require('../utils/autorizacionClinica')

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CAMPOS_ATENCION = [
  'motivo',
  'sintomas',
  'observaciones',
  'diagnostico',
  'tratamiento',
  'medicamentos',
  'indicaciones',
  'proximoControl',
]

const rol = (req) => req.usuario?.rol

function textoOpcional(val, max = 8000) {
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

async function asegurarFichaClinica(mascotaId) {
  await db.query(
    `INSERT INTO ficha_clinica (mascota_id) VALUES ($1::uuid)
     ON CONFLICT (mascota_id) DO NOTHING`,
    [mascotaId],
  )
}

async function obtenerFicha(req, res) {
  const { mascotaId } = req.params
  if (!UUID.test(mascotaId)) {
    return res.status(400).json({ error: 'mascotaId inválido' })
  }

  try {
    const acceso = await puedeAccederFichaMascota(req, mascotaId)
    if (!acceso.ok) {
      return res.status(acceso.status).json({ error: acceso.error })
    }

    await asegurarFichaClinica(mascotaId)

    const resultado = await db.query(
      `SELECT m.id, m.nombre, m.especie, m.raza, m.sexo,
              m.fecha_nacimiento AS "fechaNacimiento",
              m.peso_kg AS "pesoKg",
              m.cliente_id AS "clienteId",
              cl.nombre AS "duenoNombre",
              cl.correo AS "duenoCorreo",
              f.alergias, f.antecedentes,
              f.actualizado_en AS "fichaActualizadaEn"
       FROM mascotas m
       JOIN clientes cl ON cl.id = m.cliente_id
       LEFT JOIN ficha_clinica f ON f.mascota_id = m.id
       WHERE m.id = $1::uuid`,
      [mascotaId],
    )

    if (resultado.rowCount === 0) {
      return res.status(404).json({ error: 'Mascota no encontrada' })
    }

    const ficha = resultado.rows[0]
    if (acceso.nivel === 'operativo') {
      return res.status(200).json({
        ...ficha,
        nivel: 'operativo',
      })
    }

    return res.status(200).json({ ...ficha, nivel: acceso.nivel })
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(503).json({
        error: 'Ejecute la migración 06-fichas-clinicas.sql',
        codigo: 'CLINICA_SIN_MIGRACION',
      })
    }
    console.error('obtenerFicha:', error.message)
    return res.status(500).json({ error: 'No se pudo consultar la ficha' })
  }
}

async function actualizarResumenFicha(req, res) {
  const { mascotaId } = req.params
  if (!UUID.test(mascotaId)) {
    return res.status(400).json({ error: 'mascotaId inválido' })
  }
  if (!['veterinario', 'admin'].includes(rol(req))) {
    return res.status(403).json({ error: 'Solo veterinario o administración editan el resumen' })
  }

  try {
    const acceso = await puedeAccederFichaMascota(req, mascotaId)
    if (!acceso.ok) {
      return res.status(acceso.status).json({ error: acceso.error })
    }

    const alergias = textoOpcional(req.body?.alergias, 4000)
    const antecedentes = textoOpcional(req.body?.antecedentes, 8000)
    if (alergias?.error) {
      return res.status(400).json({ error: alergias.error })
    }
    if (antecedentes?.error) {
      return res.status(400).json({ error: antecedentes.error })
    }

    await asegurarFichaClinica(mascotaId)

    const upd = await db.query(
      `UPDATE ficha_clinica
       SET alergias = COALESCE($2, alergias),
           antecedentes = COALESCE($3, antecedentes),
           actualizado_en = CURRENT_TIMESTAMP
       WHERE mascota_id = $1::uuid
       RETURNING mascota_id AS "mascotaId", alergias, antecedentes,
                 actualizado_en AS "actualizadoEn"`,
      [mascotaId, alergias, antecedentes],
    )

    return res.status(200).json(upd.rows[0])
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(503).json({ codigo: 'CLINICA_SIN_MIGRACION' })
    }
    return res.status(500).json({ error: 'No se pudo actualizar la ficha' })
  }
}

async function listarAtenciones(req, res) {
  const { mascotaId } = req.params
  if (!UUID.test(mascotaId)) {
    return res.status(400).json({ error: 'mascotaId inválido' })
  }

  try {
    const acceso = await puedeAccederFichaMascota(req, mascotaId)
    if (!acceso.ok) {
      return res.status(acceso.status).json({ error: acceso.error })
    }

    const resultado = await db.query(
      `SELECT a.id, a.mascota_id AS "mascotaId", a.veterinario_id AS "veterinarioId",
              u.nombre AS "veterinarioNombre", a.cita_id AS "citaId",
              a.atendido_en AS "atendidoEn", a.motivo, a.sintomas, a.observaciones,
              a.diagnostico, a.tratamiento, a.medicamentos, a.indicaciones,
              a.proximo_control AS "proximoControl",
              a.creado_en AS "creadoEn", a.actualizado_en AS "actualizadoEn"
       FROM atencion_clinica a
       JOIN usuarios u ON u.id = a.veterinario_id
       WHERE a.mascota_id = $1::uuid
       ORDER BY a.atendido_en DESC, a.creado_en DESC
       LIMIT 200`,
      [mascotaId],
    )

    const lista = resultado.rows
      .map((fila) => filtrarAtencionPorNivel(fila, acceso.nivel))
      .filter(Boolean)

    return res.status(200).json(lista)
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(200).json([])
    }
    return res.status(500).json({ error: 'No se pudo consultar el historial' })
  }
}

async function obtenerAtencion(req, res) {
  const { id } = req.params
  if (!UUID.test(id)) {
    return res.status(400).json({ error: 'id inválido' })
  }

  try {
    const resultado = await db.query(
      `SELECT a.id, a.mascota_id AS "mascotaId", a.veterinario_id AS "veterinarioId",
              u.nombre AS "veterinarioNombre", a.cita_id AS "citaId",
              a.atendido_en AS "atendidoEn", a.motivo, a.sintomas, a.observaciones,
              a.diagnostico, a.tratamiento, a.medicamentos, a.indicaciones,
              a.proximo_control AS "proximoControl",
              a.creado_en AS "creadoEn", a.actualizado_en AS "actualizadoEn"
       FROM atencion_clinica a
       JOIN usuarios u ON u.id = a.veterinario_id
       WHERE a.id = $1::uuid`,
      [id],
    )
    if (resultado.rowCount === 0) {
      return res.status(404).json({ error: 'Atención no encontrada' })
    }

    const fila = resultado.rows[0]
    const acceso = await puedeAccederFichaMascota(req, fila.mascotaId)
    if (!acceso.ok) {
      return res.status(acceso.status).json({ error: acceso.error })
    }

    return res.status(200).json(filtrarAtencionPorNivel(fila, acceso.nivel))
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(404).json({ error: 'Atención no encontrada' })
    }
    return res.status(500).json({ error: 'No se pudo consultar la atención' })
  }
}

async function crearAtencion(req, res) {
  const { mascotaId } = req.params
  if (!UUID.test(mascotaId)) {
    return res.status(400).json({ error: 'mascotaId inválido' })
  }
  if (rol(req) !== 'veterinario' && rol(req) !== 'admin') {
    return res.status(403).json({ error: 'Solo veterinarios registran atenciones clínicas' })
  }

  const body = req.body || {}
  const motivo = typeof body.motivo === 'string' ? body.motivo.trim() : ''
  if (motivo.length < 2 || motivo.length > 500) {
    return res.status(400).json({ error: 'El motivo es obligatorio (2–500 caracteres)' })
  }

  const campos = {}
  for (const clave of CAMPOS_ATENCION) {
    if (clave === 'motivo') {
      continue
    }
    if (body[clave] !== undefined) {
      const parsed = clave === 'proximoControl'
        ? body.proximoControl
        : textoOpcional(body[clave])
      if (parsed?.error) {
        return res.status(400).json({ error: parsed.error })
      }
      campos[clave] = parsed
    }
  }

  let citaId = body.citaId
  if (citaId !== undefined && citaId !== null) {
    if (!UUID.test(citaId)) {
      return res.status(400).json({ error: 'citaId inválido' })
    }
  } else {
    citaId = null
  }

  try {
    const acceso = await puedeAccederFichaMascota(req, mascotaId)
    if (!acceso.ok) {
      return res.status(acceso.status).json({ error: acceso.error })
    }

    if (citaId) {
      const cita = await db.query(
        `SELECT id, mascota_id, veterinario_id, estado
         FROM citas WHERE id = $1::uuid`,
        [citaId],
      )
      if (cita.rowCount === 0) {
        return res.status(404).json({ error: 'Cita no encontrada' })
      }
      const fila = cita.rows[0]
      if (fila.mascota_id !== mascotaId) {
        return res.status(409).json({ error: 'La cita no corresponde a esta mascota' })
      }
      if (rol(req) === 'veterinario' && fila.veterinario_id !== req.usuario.id) {
        return res.status(403).json({ error: 'No eres el veterinario de esta cita' })
      }
    }

    const veterinarioId = rol(req) === 'admin' && body.veterinarioId && UUID.test(body.veterinarioId)
      ? body.veterinarioId
      : req.usuario.id

    const ins = await db.query(
      `INSERT INTO atencion_clinica (
          mascota_id, veterinario_id, cita_id, motivo,
          sintomas, observaciones, diagnostico, tratamiento,
          medicamentos, indicaciones, proximo_control
       ) VALUES (
          $1::uuid, $2::uuid, $3::uuid, $4,
          $5, $6, $7, $8, $9, $10, $11::date
       )
       RETURNING id, mascota_id AS "mascotaId", veterinario_id AS "veterinarioId",
                 cita_id AS "citaId", atendido_en AS "atendidoEn",
                 motivo, sintomas, observaciones, diagnostico, tratamiento,
                 medicamentos, indicaciones, proximo_control AS "proximoControl",
                 creado_en AS "creadoEn"`,
      [
        mascotaId,
        veterinarioId,
        citaId,
        motivo,
        campos.sintomas || null,
        campos.observaciones || null,
        campos.diagnostico || null,
        campos.tratamiento || null,
        campos.medicamentos || null,
        campos.indicaciones || null,
        campos.proximoControl || null,
      ],
    )

    await asegurarFichaClinica(mascotaId)

    return res.status(201).json(ins.rows[0])
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(503).json({ codigo: 'CLINICA_SIN_MIGRACION' })
    }
    console.error('crearAtencion:', error.message)
    return res.status(500).json({ error: 'No se pudo registrar la atención' })
  }
}

async function corregirAtencion(req, res) {
  const { id } = req.params
  if (!UUID.test(id)) {
    return res.status(400).json({ error: 'id inválido' })
  }
  if (rol(req) !== 'veterinario' && rol(req) !== 'admin') {
    return res.status(403).json({ error: 'Solo veterinarios corrigen atenciones' })
  }

  const body = req.body || {}
  const sets = []
  const params = [id]
  const snapshotKeys = []

  for (const clave of CAMPOS_ATENCION) {
    if (body[clave] === undefined) {
      continue
    }
    snapshotKeys.push(clave)
    if (clave === 'motivo') {
      const m = typeof body.motivo === 'string' ? body.motivo.trim() : ''
      if (m.length < 2 || m.length > 500) {
        return res.status(400).json({ error: 'Motivo inválido' })
      }
      params.push(m)
      sets.push(`motivo = $${params.length}`)
      continue
    }
    if (clave === 'proximoControl') {
      params.push(body.proximoControl || null)
      sets.push(`proximo_control = $${params.length}::date`)
      continue
    }
    const t = textoOpcional(body[clave])
    if (t?.error) {
      return res.status(400).json({ error: t.error })
    }
    const col = clave === 'proximoControl' ? 'proximo_control' : clave
    params.push(t)
    sets.push(`${col} = $${params.length}`)
  }

  if (sets.length === 0) {
    return res.status(400).json({ error: 'Sin cambios' })
  }

  try {
    const actual = await db.query(
      `SELECT a.*, u.nombre AS veterinario_nombre
       FROM atencion_clinica a
       JOIN usuarios u ON u.id = a.veterinario_id
       WHERE a.id = $1::uuid`,
      [id],
    )
    if (actual.rowCount === 0) {
      return res.status(404).json({ error: 'Atención no encontrada' })
    }

    const fila = actual.rows[0]
    const acceso = await puedeAccederFichaMascota(req, fila.mascota_id)
    if (!acceso.ok) {
      return res.status(acceso.status).json({ error: acceso.error })
    }
    if (rol(req) === 'veterinario' && fila.veterinario_id !== req.usuario.id) {
      return res.status(403).json({ error: 'Solo el autor puede corregir esta atención' })
    }

    const datosAnteriores = {}
    for (const k of snapshotKeys) {
      const dbKey = k === 'proximoControl' ? 'proximo_control' : k
      datosAnteriores[k] = fila[dbKey]
    }

    const conexion = await db.connect()
    try {
      await conexion.query('BEGIN')
      await conexion.query(
        `INSERT INTO atencion_clinica_revision (atencion_id, editado_por, datos_anteriores)
         VALUES ($1::uuid, $2::uuid, $3::jsonb)`,
        [id, req.usuario.id, JSON.stringify(datosAnteriores)],
      )
      const upd = await conexion.query(
        `UPDATE atencion_clinica
         SET ${sets.join(', ')}, actualizado_en = CURRENT_TIMESTAMP
         WHERE id = $1::uuid
         RETURNING id, mascota_id AS "mascotaId", veterinario_id AS "veterinarioId",
                   cita_id AS "citaId", atendido_en AS "atendidoEn",
                   motivo, sintomas, observaciones, diagnostico, tratamiento,
                   medicamentos, indicaciones, proximo_control AS "proximoControl",
                   actualizado_en AS "actualizadoEn"`,
        params,
      )
      await conexion.query('COMMIT')
      return res.status(200).json(upd.rows[0])
    } catch (err) {
      await conexion.query('ROLLBACK')
      throw err
    } finally {
      conexion.release()
    }
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(503).json({ codigo: 'CLINICA_SIN_MIGRACION' })
    }
    return res.status(500).json({ error: 'No se pudo corregir la atención' })
  }
}

module.exports = {
  obtenerFicha,
  actualizarResumenFicha,
  listarAtenciones,
  obtenerAtencion,
  crearAtencion,
  corregirAtencion,
}