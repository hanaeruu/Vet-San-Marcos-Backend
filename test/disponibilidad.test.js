const test = require('node:test')
const assert = require('node:assert/strict')
const { calcularFranjasDisponibles, franjasDesdeJornada } = require('../src/utils/disponibilidadCitas')
const { instanteDesdeFechaHoraLocal } = require('../src/utils/zonaSantiago')

test('genera franjas según duración del servicio', () => {
  const horas = franjasDesdeJornada('09:00', '10:00', 30, 15)
  assert.deepEqual(horas, ['09:00', '09:15', '09:30'])
})

test('sin jornada configurada no devuelve horarios ficticios', () => {
  const r = calcularFranjasDisponibles({
    fechaLocal: '2030-06-10',
    duracionMin: 30,
    jornadasClinica: [],
    pausas: [],
    cierreExcepcional: false,
    citasOcupadas: [],
  })
  assert.equal(r.franjas.length, 0)
  assert.match(r.mensaje, /Configura/)
})

test('excluye franja ocupada por cita del veterinario', () => {
  const fecha = '2030-06-10'
  const ocupada = instanteDesdeFechaHoraLocal(fecha, '10:00').toISOString()
  const r = calcularFranjasDisponibles({
    fechaLocal: fecha,
    duracionMin: 30,
    jornadasClinica: [{ dia_semana: 1, hora_apertura: '09:00', hora_cierre: '12:00', activo: true }],
    pausas: [],
    cierreExcepcional: false,
    citasOcupadas: [{ fechaHora: ocupada, veterinarioId: 'v1', duracionMin: 30 }],
    veterinarioId: 'v1',
    ahora: new Date('2030-01-01'),
  })
  const horas = r.franjas.map((f) => f.hora)
  assert.ok(!horas.includes('10:00'))
  assert.ok(horas.includes('09:00'))
})

test('dos citas contiguas no se solapan', () => {
  const { intervalosSeSolapan } = require('../src/utils/solapamientoCitas')
  const a = '2030-06-10T13:00:00.000Z'
  const b = '2030-06-10T13:30:00.000Z'
  assert.equal(intervalosSeSolapan(a, 30, b, 30), false)
})