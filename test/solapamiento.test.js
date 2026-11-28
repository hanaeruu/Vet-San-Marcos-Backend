const test = require('node:test')
const assert = require('node:assert/strict')
const { intervalosSeSolapan } = require('../src/utils/solapamientoCitas')

test('una cita de 30 minutos se cruza con otra que empieza 15 minutos después', () => {
  const inicio = '2026-12-01T10:00:00.000Z'
  const siguiente = '2026-12-01T10:15:00.000Z'
  assert.equal(intervalosSeSolapan(inicio, 30, siguiente, 30), true)
})

test('el término exacto deja libre el horario siguiente', () => {
  const inicio = '2026-12-01T10:00:00.000Z'
  const siguiente = '2026-12-01T10:30:00.000Z'
  assert.equal(intervalosSeSolapan(inicio, 30, siguiente, 20), false)
})

test('la misma hora siempre se cruza', () => {
  const inicio = '2026-12-01T10:00:00.000Z'
  assert.equal(intervalosSeSolapan(inicio, 15, inicio, 15), true)
})
