const TZ = 'America/Santiago'

/** Partes de fecha/hora en Santiago (0=domingo … 6=sábado, como JS getDay). */
function partesEnSantiago(instante) {
  const d = instante instanceof Date ? instante : new Date(instante)
  if (Number.isNaN(d.getTime())) {
    return null
  }

  const formato = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  })

  const partes = formato.formatToParts(d)
  const map = Object.fromEntries(partes.filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]))
  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
  const diaSemana = weekdayMap[map.weekday] ?? 0

  return {
    y: Number(map.year),
    m: Number(map.month),
    d: Number(map.day),
    h: Number(map.hour),
    min: Number(map.minute),
    diaSemana,
    fechaLocal: `${map.year}-${map.month}-${map.day}`,
  }
}

/** Construye ISO UTC a partir de fecha YYYY-MM-DD, hora HH:MM en Santiago. */
function instanteDesdeFechaHoraLocal(fechaLocal, horaLocal) {
  const [hh, mm] = horaLocal.split(':').map(Number)
  const [y, m, d] = fechaLocal.split('-').map(Number)
  if (!y || !m || !d || Number.isNaN(hh) || Number.isNaN(mm)) {
    return null
  }

  // Búsqueda por bisección simple de offset (DST Chile)
  const candidato = new Date(Date.UTC(y, m - 1, d, hh, mm, 0))
  for (let i = 0; i < 4; i += 1) {
    const p = partesEnSantiago(candidato)
    if (!p) {
      return null
    }
    if (p.fechaLocal === fechaLocal && p.h === hh && p.min === mm) {
      return candidato
    }
    const diffMin = (p.h * 60 + p.min) - (hh * 60 + mm)
    const diffDia = p.fechaLocal < fechaLocal ? -1 : p.fechaLocal > fechaLocal ? 1 : 0
    candidato.setUTCMinutes(candidato.getUTCMinutes() - diffMin - diffDia * 24 * 60)
  }

  return candidato
}

function esFechaPasadaEnSantiago(fechaLocal, horaLocal) {
  const inst = instanteDesdeFechaHoraLocal(fechaLocal, horaLocal)
  return !inst || inst.getTime() <= Date.now()
}

module.exports = {
  TZ,
  partesEnSantiago,
  instanteDesdeFechaHoraLocal,
  esFechaPasadaEnSantiago,
}