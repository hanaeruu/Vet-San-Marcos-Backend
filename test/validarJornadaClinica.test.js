const test = require('node:test')
const assert = require('node:assert/strict')
const { validarJornadaClinica } = require('../src/utils/validarJornadaClinica')

test('rechaza descansos solapados el mismo día', () => {
  const r = validarJornadaClinica({
    jornadas: [
      { diaSemana: 1, horaApertura: '09:00', horaCierre: '18:00', activo: true },
    ],
    pausas: [
      { diaSemana: 1, horaInicio: '13:00', horaFin: '14:00' },
      { diaSemana: 1, horaInicio: '13:30', horaFin: '14:30' },
    ],
  })
  assert.equal(r.ok, false)
  assert.match(r.error, /solapan/)
})

test('rechaza descanso en día cerrado', () => {
  const r = validarJornadaClinica({
    jornadas: [
      { diaSemana: 3, horaApertura: '09:00', horaCierre: '18:00', activo: false },
    ],
    pausas: [{ diaSemana: 3, horaInicio: '13:00', horaFin: '14:00' }],
  })
  assert.equal(r.ok, false)
})