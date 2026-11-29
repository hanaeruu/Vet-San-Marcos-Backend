const PREFIJOS_RESERVABLES = new Set(['SV', 'VA', 'DE', 'EX', 'CI'])
const PREFIJOS_NO_RESERVABLES = new Set(['OT'])

function tipoDesdeCodigo(codigo) {
  const c = String(codigo || '').trim().toUpperCase()
  return c.slice(0, 2) || 'XX'
}

function reservableDesdeCodigo(codigo) {
  const tipo = tipoDesdeCodigo(codigo)
  if (PREFIJOS_NO_RESERVABLES.has(tipo)) {
    return false
  }
  if (PREFIJOS_RESERVABLES.has(tipo)) {
    return true
  }
  return codigo.includes('-') // semillas VA-GEN, etc.
}

function duracionMinDesdeTexto(texto) {
  const t = String(texto || '').trim().toLowerCase()
  const horas = t.match(/(\d+)\s*h/)
  if (horas) {
    const min = Number(horas[1]) * 60
    return Math.min(480, Math.max(5, min))
  }
  const mins = t.match(/(\d+)\s*min/)
  if (mins) {
    return Math.min(480, Math.max(5, Number(mins[1])))
  }
  const solo = Number(t)
  if (Number.isFinite(solo) && solo > 0) {
    return Math.min(480, Math.max(5, Math.floor(solo)))
  }
  return 30
}

module.exports = {
  tipoDesdeCodigo,
  reservableDesdeCodigo,
  duracionMinDesdeTexto,
}