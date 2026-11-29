const test = require('node:test')
const assert = require('node:assert/strict')
const {
  clasificarProximaDosis,
  validarFechaAplicacion,
  validarFechaOpcional,
} = require('../src/utils/vacunacionUtil')

test('clasificarProximaDosis sin fecha', () => {
  assert.equal(clasificarProximaDosis(null), 'sin_fecha')
})

test('clasificarProximaDosis vencida', () => {
  assert.equal(
    clasificarProximaDosis('2020-01-01', new Date('2025-06-01')),
    'vencida',
  )
})

test('clasificarProximaDosis próxima', () => {
  assert.equal(
    clasificarProximaDosis('2030-01-01', new Date('2025-06-01')),
    'proxima',
  )
})

test('validarFechaAplicacion rechaza futuro lejano', () => {
  assert.ok(validarFechaAplicacion('2099-12-31'))
})

test('validarFechaOpcional proxima desde aplicación', () => {
  const r = validarFechaOpcional('2025-01-01', {
    etiqueta: 'proximaDosis',
    desde: '2025-06-01',
  })
  assert.ok(r.error)
})