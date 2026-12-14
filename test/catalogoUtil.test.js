const test = require('node:test')
const assert = require('node:assert/strict')
const {
  duracionMinDesdeTexto,
  reservableDesdeCodigo,
  tipoDesdeCodigo,
} = require('../src/utils/catalogoUtil')

test('duracionMinDesdeTexto interpreta minutos y horas con tope', () => {
  assert.equal(duracionMinDesdeTexto('30 min'), 30)
  assert.equal(duracionMinDesdeTexto('90 min'), 90)
  assert.equal(duracionMinDesdeTexto('24 h'), 480)
})

test('reservableDesdeCodigo distingue OT de SV/VA', () => {
  assert.equal(reservableDesdeCodigo('SV001'), true)
  assert.equal(reservableDesdeCodigo('VA001'), true)
  assert.equal(reservableDesdeCodigo('OT004'), false)
  assert.equal(tipoDesdeCodigo('CI002'), 'CI')
})