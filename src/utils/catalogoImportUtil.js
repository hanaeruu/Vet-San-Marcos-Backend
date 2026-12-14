/**
 * Lógica pura de importación catálogo (semillas vs Excel Forma A).
 * Códigos LEGACY-* no existen en el Excel (31 filas SV/VA/CI/DE/EX/OT).
 */

const SEMILLA_POR_NOMBRE = new Map([
  ['consulta general', { codigo: 'SV001', fusionExcel: true }],
  ['vacunación', { codigo: 'LEGACY-VAC', fusionExcel: false }],
  ['vacunacion', { codigo: 'LEGACY-VAC', fusionExcel: false }],
  ['desparasitación', { codigo: 'LEGACY-DES', fusionExcel: false }],
  ['desparasitacion', { codigo: 'LEGACY-DES', fusionExcel: false }],
  ['control de peso', { codigo: 'LEGACY-PESO', fusionExcel: false }],
])

const CODIGOS_EXCEL = new Set([
  'SV001', 'SV002', 'SV003', 'SV004', 'SV005',
  'VA001', 'VA002', 'VA003', 'VA004', 'VA005', 'VA006',
  'CI001', 'CI002', 'CI003', 'CI004', 'CI005', 'CI006',
  'DE001', 'DE002', 'DE003', 'DE004', 'DE005',
  'EX001', 'EX002', 'EX003', 'EX004', 'EX005',
  'OT001', 'OT002', 'OT003', 'OT004',
])

function normalizarNombre(nombre) {
  return String(nombre || '')
    .normalize('NFC')
    .trim()
    .toLowerCase()
}

function configSemillaPorNombre(nombre) {
  return SEMILLA_POR_NOMBRE.get(normalizarNombre(nombre)) || null
}

module.exports = {
  SEMILLA_POR_NOMBRE,
  CODIGOS_EXCEL,
  normalizarNombre,
  configSemillaPorNombre,
}