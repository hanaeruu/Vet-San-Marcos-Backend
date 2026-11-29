const { puedeAccederFichaMascota } = require('./autorizacionClinica')

const rol = (req) => req.usuario?.rol

async function puedeRegistrarVacuna(req, mascotaId) {
  const acceso = await puedeAccederFichaMascota(req, mascotaId)
  if (!acceso.ok) {
    return acceso
  }
  const r = rol(req)
  if (r === 'admin' || r === 'veterinario') {
    return acceso
  }
  if (r === 'tecnico' && acceso.nivel === 'apoyo') {
    return acceso
  }
  return { ok: false, status: 403, error: 'No puedes registrar vacunas para esta mascota' }
}

function filtrarVacunaPorNivel(fila, nivel) {
  const base = {
    id: fila.id,
    mascotaId: fila.mascotaId,
    nombreVacuna: fila.nombreVacuna,
    fechaAplicacion: fila.fechaAplicacion,
    profesionalId: fila.profesionalId,
    profesionalNombre: fila.profesionalNombre,
    lote: fila.lote,
    proximaDosis: fila.proximaDosis,
    estadoProxima: fila.estadoProxima,
    citaId: fila.citaId,
    atencionId: fila.atencionId,
    creadoEn: fila.creadoEn,
  }
  if (nivel === 'completo' || nivel === 'dueno') {
    return { ...base, observaciones: fila.observaciones }
  }
  if (nivel === 'apoyo') {
    return {
      ...base,
      observaciones: fila.observaciones,
    }
  }
  if (nivel === 'operativo') {
    return {
      id: base.id,
      mascotaId: base.mascotaId,
      nombreVacuna: base.nombreVacuna,
      fechaAplicacion: base.fechaAplicacion,
      proximaDosis: base.proximaDosis,
      estadoProxima: base.estadoProxima,
    }
  }
  return null
}

module.exports = {
  puedeAccederFichaMascota,
  puedeRegistrarVacuna,
  filtrarVacunaPorNivel,
}