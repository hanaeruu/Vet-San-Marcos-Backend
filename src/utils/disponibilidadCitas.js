const { intervalosSeSolapan } = require('./solapamientoCitas')
const { instanteDesdeFechaHoraLocal, partesEnSantiago } = require('./zonaSantiago')

function minutosDesdeMedianoche(hora) {
  if (!hora) {
    return null
  }
  const [h, m] = String(hora).split(':').map(Number)
  if (Number.isNaN(h) || Number.isNaN(m)) {
    return null
  }
  return h * 60 + m
}

function franjasDesdeJornada(apertura, cierre, duracionMin, intervaloMin = 15) {
  const inicio = minutosDesdeMedianoche(apertura)
  const fin = minutosDesdeMedianoche(cierre)
  if (inicio === null || fin === null || duracionMin <= 0 || fin <= inicio) {
    return []
  }

  const slots = []
  for (let t = inicio; t + duracionMin <= fin; t += intervaloMin) {
    const hh = String(Math.floor(t / 60)).padStart(2, '0')
    const mm = String(t % 60).padStart(2, '0')
    slots.push(`${hh}:${mm}`)
  }
  return slots
}

function dentroDePausa(diaSemana, horaLocal, pausas) {
  const min = minutosDesdeMedianoche(horaLocal)
  if (min === null) {
    return false
  }

  return (pausas || []).some((p) => {
    if (p.dia_semana !== diaSemana) {
      return false
    }
    const a = minutosDesdeMedianoche(p.hora_inicio)
    const b = minutosDesdeMedianoche(p.hora_fin)
    return a !== null && b !== null && min >= a && min < b
  })
}

function ocupadaPorCita(horaLocal, fechaLocal, duracionMin, citasOcupadas, veterinarioId) {
  const inicio = instanteDesdeFechaHoraLocal(fechaLocal, horaLocal)
  if (!inicio) {
    return true
  }

  return (citasOcupadas || []).some((c) => {
    if (veterinarioId) {
      if (c.veterinarioId && c.veterinarioId !== veterinarioId) {
        return false
      }
    } else if (c.veterinarioId) {
      return false
    }
    return intervalosSeSolapan(
      inicio.toISOString(),
      duracionMin,
      c.fechaHora,
      c.duracionMin,
    )
  })
}

function calcularFranjasDisponibles({
  fechaLocal,
  duracionMin,
  jornadasClinica,
  pausas,
  cierreExcepcional,
  jornadasVet,
  ausencias,
  citasOcupadas,
  veterinarioId,
  ahora = new Date(),
}) {
  if (cierreExcepcional) {
    return { configurado: true, franjas: [], mensaje: 'La clínica no atiende en esta fecha' }
  }

  const partes = partesEnSantiago(`${fechaLocal}T12:00:00.000Z`)
  if (!partes) {
    return { configurado: false, franjas: [], mensaje: 'Fecha no válida' }
  }

  const jornada = (jornadasClinica || []).find(
    (j) => j.dia_semana === partes.diaSemana && j.activo !== false,
  )

  if (!jornada) {
    return {
      configurado: (jornadasClinica || []).length > 0,
      franjas: [],
      mensaje: (jornadasClinica || []).length === 0
        ? 'Configura los horarios de atención en administración'
        : 'Sin atención este día',
    }
  }

  let apertura = jornada.hora_apertura
  let cierre = jornada.hora_cierre

  if (veterinarioId) {
    const jv = (jornadasVet || []).find(
      (j) => j.veterinario_id === veterinarioId && j.dia_semana === partes.diaSemana,
    )
    if (jv) {
      apertura = jv.hora_apertura
      cierre = jv.hora_cierre
    }
  }

  const brutas = franjasDesdeJornada(apertura, cierre, duracionMin)

  const filtradas = brutas.filter((hora) => {
    if (dentroDePausa(partes.diaSemana, hora, pausas)) {
      return false
    }
    if (partesEnSantiago(ahora).fechaLocal === fechaLocal) {
      const inst = instanteDesdeFechaHoraLocal(fechaLocal, hora)
      if (!inst || inst.getTime() <= ahora.getTime()) {
        return false
      }
    }
    if (veterinarioId) {
      const enAusencia = (ausencias || []).some((a) => {
        if (a.veterinario_id !== veterinarioId) {
          return false
        }
        const inst = instanteDesdeFechaHoraLocal(fechaLocal, hora)
        const fin = new Date(inst.getTime() + duracionMin * 60000)
        return inst && inst >= new Date(a.inicio) && fin <= new Date(a.fin)
      })
      if (enAusencia) {
        return false
      }
    }
    if (ocupadaPorCita(hora, fechaLocal, duracionMin, citasOcupadas, veterinarioId)) {
      return false
    }
    return true
  })

  return {
    configurado: true,
    franjas: filtradas.map((hora) => ({
      hora,
      fechaHora: instanteDesdeFechaHoraLocal(fechaLocal, hora)?.toISOString() || null,
      veterinarioId: veterinarioId || null,
    })).filter((f) => f.fechaHora),
    mensaje: filtradas.length ? null : 'No hay horarios disponibles para esta fecha',
  }
}

module.exports = {
  calcularFranjasDisponibles,
  franjasDesdeJornada,
  minutosDesdeMedianoche,
}