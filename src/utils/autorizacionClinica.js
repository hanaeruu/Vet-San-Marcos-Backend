const db = require('../config/db')

const rol = (req) => req.usuario?.rol

async function mascotaExiste(mascotaId) {
  const r = await db.query(
    `SELECT m.id, m.cliente_id AS "clienteId", m.nombre, m.activo
     FROM mascotas m WHERE m.id = $1::uuid`,
    [mascotaId],
  )
  return r.rowCount > 0 ? r.rows[0] : null
}

async function veterinarioVinculadoAMascota(mascotaId, veterinarioId) {
  const citas = await db.query(
    `SELECT 1 FROM citas c
     WHERE c.mascota_id = $1::uuid AND c.veterinario_id = $2::uuid
     LIMIT 1`,
    [mascotaId, veterinarioId],
  )
  if (citas.rowCount > 0) {
    return true
  }
  const atenciones = await db.query(
    `SELECT 1 FROM atencion_clinica a
     WHERE a.mascota_id = $1::uuid AND a.veterinario_id = $2::uuid
     LIMIT 1`,
    [mascotaId, veterinarioId],
  )
  return atenciones.rowCount > 0
}

async function tecnicoVinculadoAMascota(mascotaId, tecnicoId) {
  try {
    const r = await db.query(
      `SELECT 1 FROM cita_tecnico_asignacion t
       JOIN citas c ON c.id = t.cita_id
       WHERE c.mascota_id = $1::uuid AND t.tecnico_id = $2::uuid
       LIMIT 1`,
      [mascotaId, tecnicoId],
    )
    return r.rowCount > 0
  } catch (error) {
    if (error.code === '42P01') {
      return false
    }
    throw error
  }
}

/** Nivel de detalle clínico expuesto según rol. */
function nivelClinico(req) {
  const r = rol(req)
  if (r === 'admin' || r === 'veterinario') {
    return 'completo'
  }
  if (r === 'cliente') {
    return 'dueno'
  }
  if (r === 'recepcion') {
    return 'operativo'
  }
  if (r === 'tecnico') {
    return 'apoyo'
  }
  return 'ninguno'
}

async function puedeAccederFichaMascota(req, mascotaId) {
  const mascota = await mascotaExiste(mascotaId)
  if (!mascota) {
    return { ok: false, status: 404, error: 'Mascota no encontrada' }
  }
  if (!mascota.activo && rol(req) === 'cliente') {
    return { ok: false, status: 404, error: 'Mascota no encontrada' }
  }

  const r = rol(req)
  if (r === 'admin') {
    return { ok: true, mascota, nivel: 'completo' }
  }
  if (r === 'cliente') {
    if (req.usuario.clienteId !== mascota.clienteId) {
      return { ok: false, status: 403, error: 'No tienes permiso para esta ficha' }
    }
    return { ok: true, mascota, nivel: 'dueno' }
  }
  if (r === 'recepcion') {
    return { ok: true, mascota, nivel: 'operativo' }
  }
  if (r === 'veterinario') {
    const vinculo = await veterinarioVinculadoAMascota(mascotaId, req.usuario.id)
    if (!vinculo) {
      return { ok: false, status: 403, error: 'No tienes vínculo clínico con esta mascota' }
    }
    return { ok: true, mascota, nivel: 'completo' }
  }
  if (r === 'tecnico') {
    const vinculo = await tecnicoVinculadoAMascota(mascotaId, req.usuario.id)
    if (!vinculo) {
      return { ok: false, status: 403, error: 'No tienes permiso para esta ficha' }
    }
    return { ok: true, mascota, nivel: 'apoyo' }
  }
  return { ok: false, status: 403, error: 'No tienes permiso' }
}

function filtrarAtencionPorNivel(fila, nivel) {
  if (nivel === 'completo' || nivel === 'dueno') {
    return fila
  }
  if (nivel === 'operativo') {
    return {
      id: fila.id,
      mascotaId: fila.mascotaId,
      veterinarioId: fila.veterinarioId,
      veterinarioNombre: fila.veterinarioNombre,
      citaId: fila.citaId,
      atendidoEn: fila.atendidoEn,
      motivo: fila.motivo,
      proximoControl: fila.proximoControl,
    }
  }
  if (nivel === 'apoyo') {
    return {
      id: fila.id,
      atendidoEn: fila.atendidoEn,
      motivo: fila.motivo,
      citaId: fila.citaId,
    }
  }
  return null
}

module.exports = {
  mascotaExiste,
  veterinarioVinculadoAMascota,
  puedeAccederFichaMascota,
  nivelClinico,
  filtrarAtencionPorNivel,
}