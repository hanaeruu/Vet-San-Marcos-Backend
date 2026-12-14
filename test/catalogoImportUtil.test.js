const test = require('node:test')
const assert = require('node:assert/strict')
const {
  CODIGOS_EXCEL,
  configSemillaPorNombre,
  normalizarNombre,
} = require('../src/utils/catalogoImportUtil')

test('códigos Excel y LEGACY no se solapan', () => {
  assert.ok(CODIGOS_EXCEL.has('SV001'))
  assert.ok(CODIGOS_EXCEL.has('VA001'))
  assert.ok(!CODIGOS_EXCEL.has('LEGACY-VAC'))
  assert.ok(!CODIGOS_EXCEL.has('LEGACY-DES'))
  assert.ok(!CODIGOS_EXCEL.has('LEGACY-PESO'))
})

test('semilla Consulta general fusiona con SV001 del Excel', () => {
  const cfg = configSemillaPorNombre('Consulta general')
  assert.equal(cfg.codigo, 'SV001')
  assert.equal(cfg.fusionExcel, true)
})

test('semillas genéricas usan LEGACY sin fusión Excel', () => {
  const vac = configSemillaPorNombre('Vacunación')
  assert.equal(vac.codigo, 'LEGACY-VAC')
  assert.equal(vac.fusionExcel, false)
})

test('normalizarNombre preserva tildes en NFC', () => {
  assert.equal(normalizarNombre('Vacunación'), 'vacunación')
  assert.equal(normalizarNombre('Consulta urgencia'), 'consulta urgencia')
})