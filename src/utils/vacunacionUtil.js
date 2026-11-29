/** Clasifica la próxima dosis registrada (no calcula esquemas médicos). */
function clasificarProximaDosis(proximaDosis, hoy = new Date()) {
  if (!proximaDosis) {
    return 'sin_fecha'
  }
  const fecha = typeof proximaDosis === 'string'
    ? proximaDosis.slice(0, 10)
    : proximaDosis
  const ref = hoy.toISOString().slice(0, 10)
  if (fecha < ref) {
    return 'vencida'
  }
  return 'proxima'
}

function fechaHoyIso() {
  return new Date().toISOString().slice(0, 10)
}

function validarFechaAplicacion(fecha) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    return 'fechaAplicacion debe ser YYYY-MM-DD'
  }
  const max = new Date()
  max.setDate(max.getDate() + 1)
  if (fecha > max.toISOString().slice(0, 10)) {
    return 'La fecha de aplicación no puede ser futura'
  }
  return null
}

function validarFechaOpcional(fecha, { etiqueta, desde }) {
  if (fecha === undefined || fecha === null || fecha === '') {
    return { valor: null }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    return { error: `${etiqueta} debe ser YYYY-MM-DD` }
  }
  if (desde && fecha < desde) {
    return { error: `${etiqueta} no puede ser anterior a la fecha de aplicación` }
  }
  return { valor: fecha }
}

module.exports = {
  clasificarProximaDosis,
  fechaHoyIso,
  validarFechaAplicacion,
  validarFechaOpcional,
}