const db = require('../config/db')

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ESTADOS_TAREA = ['pendiente', 'en_proceso', 'completada']
const CATEGORIAS = [
  'preparacion_paciente',
  'materiales',
  'asistencia_procedimiento',
  'apoyo_vacunacion',
  'limpieza',
  'control_insumos',
]

const rol = (req) => req.usuario?.rol
const esGestor = (req) => ['admin', 'recepcion'].includes(rol(req))

async function tecnicoAsignadoACita(citaId, tecnicoId) {
  try {
    const r = await db.query(
      `SELECT 1 FROM cita_tecnico_asignacion
       WHERE cita_id = $1::uuid AND tecnico_id = $2::uuid`,
      [citaId, tecnicoId],
    )
    return r.rowCount > 0
  } catch (error) {
    if (error.code === '42P01') {
      return false
    }
    throw error
  }
}

async function asignarTecnicoACita(req, res) {
  if (!esGestor(req)) {
    return res.status(403).json({ error: 'Solo recepción o administración asignan técnicos' })
  }

  const { id } = req.params
  const { tecnicoId } = req.body || {}

  if (!UUID.test(id) || !UUID.test(tecnicoId)) {
    return res.status(400).json({ error: 'cita y tecnicoId deben ser UUID válidos' })
  }

  try {
    const vet = await db.query(
      `SELECT 1 FROM usuarios WHERE id = $1 AND rol = 'tecnico' AND activo = TRUE`,
      [tecnicoId],
    )
    if (vet.rowCount === 0) {
      return res.status(400).json({ error: 'Técnico no válido o inactivo' })
    }

    const cita = await db.query(
      `SELECT id, estado FROM citas WHERE id = $1::uuid`,
      [id],
    )
    if (cita.rowCount === 0) {
      return res.status(404).json({ error: 'Cita no encontrada' })
    }
    if (!['pendiente', 'confirmada'].includes(cita.rows[0].estado)) {
      return res.status(409).json({ error: 'No se asigna técnico a citas cerradas' })
    }

    const insert = await db.query(
      `INSERT INTO cita_tecnico_asignacion (cita_id, tecnico_id)
       VALUES ($1::uuid, $2::uuid)
       ON CONFLICT (cita_id, tecnico_id) DO NOTHING
       RETURNING cita_id`,
      [id, tecnicoId],
    )

    if (insert.rowCount === 0) {
      return res.status(200).json({
        ok: true,
        duplicado: true,
        citaId: id,
        tecnicoId,
      })
    }

    return res.status(201).json({
      ok: true,
      duplicado: false,
      citaId: id,
      tecnicoId,
    })
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(503).json({
        error: 'Ejecute la migración 05-tecnico-asignaciones.sql',
        codigo: 'TECNICO_SIN_MIGRACION',
      })
    }
    console.error('asignar tecnico:', error.message)
    return res.status(500).json({ error: 'No se pudo asignar al técnico' })
  }
}

async function listarAsignacionesCita(req, res) {
  if (!esGestor(req)) {
    return res.status(403).json({ error: 'Solo recepción o administración consultan asignaciones' })
  }

  const { id } = req.params
  if (!UUID.test(id)) {
    return res.status(400).json({ error: 'Identificador de cita no válido' })
  }

  try {
    const cita = await db.query(`SELECT id FROM citas WHERE id = $1::uuid`, [id])
    if (cita.rowCount === 0) {
      return res.status(404).json({ error: 'Cita no encontrada' })
    }

    const resultado = await db.query(
      `SELECT a.tecnico_id AS "tecnicoId", u.nombre AS "tecnicoNombre",
              a.asignado_en AS "asignadoEn"
       FROM cita_tecnico_asignacion a
       JOIN usuarios u ON u.id = a.tecnico_id
       WHERE a.cita_id = $1::uuid
       ORDER BY u.nombre`,
      [id],
    )

    return res.status(200).json({ asignaciones: resultado.rows })
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(200).json({ asignaciones: [] })
    }
    return res.status(500).json({ error: 'No se pudieron consultar las asignaciones' })
  }
}

async function listarTareas(req, res) {
  if (rol(req) !== 'tecnico' && !esGestor(req)) {
    return res.status(403).json({ error: 'No tienes permiso para consultar tareas' })
  }

  const tecnicoId = rol(req) === 'tecnico' ? req.usuario.id : req.query.tecnicoId
  if (rol(req) === 'tecnico') {
    if (!UUID.test(req.usuario.id)) {
      return res.status(403).json({ error: 'Sesión inválida' })
    }
  } else if (!UUID.test(tecnicoId)) {
    return res.status(400).json({ error: 'tecnicoId requerido para consulta de gestor' })
  }

  try {
    const resultado = await db.query(
      `SELECT t.id, t.tecnico_id AS "tecnicoId", t.cita_id AS "citaId",
              t.categoria, t.titulo, t.estado, t.notas,
              t.creado_en AS "creadoEn", t.actualizado_en AS "actualizadoEn"
       FROM tecnico_tarea t
       WHERE t.tecnico_id = $1::uuid
       ORDER BY t.actualizado_en DESC
       LIMIT 200`,
      [tecnicoId],
    )
    return res.status(200).json(resultado.rows)
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(200).json([])
    }
    return res.status(500).json({ error: 'No se pudieron listar las tareas' })
  }
}

async function crearTarea(req, res) {
  if (!esGestor(req)) {
    return res.status(403).json({ error: 'Solo recepción o administración crean tareas' })
  }

  const { tecnicoId, citaId, categoria, titulo, notas } = req.body || {}

  if (!UUID.test(tecnicoId)) {
    return res.status(400).json({ error: 'tecnicoId inválido' })
  }
  if (!categoria || !CATEGORIAS.includes(categoria)) {
    return res.status(400).json({ error: 'categoria inválida' })
  }
  if (!(titulo || '').trim()) {
    return res.status(400).json({ error: 'titulo es obligatorio' })
  }

  if (citaId !== undefined && citaId !== null && !UUID.test(citaId)) {
    return res.status(400).json({ error: 'citaId inválido' })
  }

  try {
    const tecnico = await db.query(
      `SELECT 1 FROM usuarios WHERE id = $1 AND rol = 'tecnico' AND activo = TRUE`,
      [tecnicoId],
    )
    if (tecnico.rowCount === 0) {
      return res.status(400).json({ error: 'Técnico no válido' })
    }

    if (citaId) {
      const ok = await tecnicoAsignadoACita(citaId, tecnicoId)
      if (!ok) {
        return res.status(409).json({
          error: 'El técnico debe estar asignado a la cita antes de vincular la tarea',
        })
      }
    }

    const insert = await db.query(
      `INSERT INTO tecnico_tarea (tecnico_id, cita_id, categoria, titulo, notas, creado_por)
       VALUES ($1::uuid, $2::uuid, $3, $4, $5::text, $6::uuid)
       RETURNING id, tecnico_id AS "tecnicoId", cita_id AS "citaId",
                 categoria, titulo, estado, notas,
                 creado_en AS "creadoEn", actualizado_en AS "actualizadoEn"`,
      [
        tecnicoId,
        citaId || null,
        categoria,
        titulo.trim(),
        notas ? String(notas).trim() : null,
        req.usuario.id,
      ],
    )

    return res.status(201).json(insert.rows[0])
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(503).json({ codigo: 'TECNICO_SIN_MIGRACION' })
    }
    return res.status(500).json({ error: 'No se pudo crear la tarea' })
  }
}

async function actualizarEstadoTarea(req, res) {
  const { id } = req.params
  const { estado, notas } = req.body || {}

  if (!UUID.test(id)) {
    return res.status(400).json({ error: 'id inválido' })
  }
  if (!ESTADOS_TAREA.includes(estado)) {
    return res.status(400).json({ error: 'estado inválido' })
  }

  try {
    const actual = await db.query(
      `SELECT tecnico_id FROM tecnico_tarea WHERE id = $1::uuid`,
      [id],
    )
    if (actual.rowCount === 0) {
      return res.status(404).json({ error: 'Tarea no encontrada' })
    }

    const dueno = actual.rows[0].tecnico_id
    if (rol(req) === 'tecnico' && req.usuario.id !== dueno) {
      return res.status(403).json({ error: 'No puedes modificar tareas de otro técnico' })
    }
    if (rol(req) !== 'tecnico' && !esGestor(req)) {
      return res.status(403).json({ error: 'No tienes permiso' })
    }

    const upd = await db.query(
      `UPDATE tecnico_tarea
       SET estado = $2,
           notas = COALESCE($3::text, notas),
           actualizado_en = CURRENT_TIMESTAMP
       WHERE id = $1::uuid
       RETURNING id, tecnico_id AS "tecnicoId", cita_id AS "citaId",
                 categoria, titulo, estado, notas,
                 creado_en AS "creadoEn", actualizado_en AS "actualizadoEn"`,
      [id, estado, notas !== undefined ? String(notas).trim() : null],
    )

    return res.status(200).json(upd.rows[0])
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(503).json({ codigo: 'TECNICO_SIN_MIGRACION' })
    }
    return res.status(500).json({ error: 'No se pudo actualizar la tarea' })
  }
}

module.exports = {
  asignarTecnicoACita,
  listarAsignacionesCita,
  listarTareas,
  crearTarea,
  actualizarEstadoTarea,
  CATEGORIAS,
}