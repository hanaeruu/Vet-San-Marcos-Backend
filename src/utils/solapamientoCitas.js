/**
 * Dos citas se pisan cuando sus intervalos [inicio, inicio + duración) se cruzan.
 * El extremo final queda libre: una cita de 30 minutos a las 10:00
 * puede convivir con otra que empieza a las 10:30.
 */
function intervalosSeSolapan(inicioA, duracionA, inicioB, duracionB) {
  const a = new Date(inicioA).getTime()
  const b = new Date(inicioB).getTime()

  if (Number.isNaN(a) || Number.isNaN(b)) {
    return false
  }

  const finA = a + Number(duracionA) * 60000
  const finB = b + Number(duracionB) * 60000
  return a < finB && b < finA
}

module.exports = { intervalosSeSolapan }
