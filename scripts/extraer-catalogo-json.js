/**
 * Genera JSON del catálogo desde catalogoInicial.js (solo uso local).
 */
const fs = require('node:fs')
const path = require('node:path')

const origen = path.resolve(
  __dirname,
  '../../Vet-San-Marcos-React/src/data/catalogoInicial.js',
)
const destino = path.join(__dirname, 'data')

const texto = fs.readFileSync(origen, { encoding: 'utf8' })

function extraer(nombre, siguiente) {
  const ini = texto.indexOf(`export const ${nombre} = `)
  if (ini === -1) {
    throw new Error(`No se encontró ${nombre} en el catálogo`)
  }
  const desde = ini + `export const ${nombre} = `.length
  const finMarca = siguiente
    ? texto.indexOf(`export const ${siguiente}`, desde)
    : texto.length
  if (finMarca === -1) {
    throw new Error(`No se encontró fin de ${nombre}`)
  }
  const bloque = texto.slice(desde, finMarca).trim()
  const soloArray = bloque.replace(/;\s*$/, '')
  // eslint-disable-next-line no-new-func
  return Function(`"use strict"; return (${soloArray});`)()
}

const servicios = extraer('serviciosIniciales', 'medicamentosIniciales')
const medicamentos = extraer('medicamentosIniciales', 'pacientesIniciales')

fs.mkdirSync(destino, { recursive: true })
fs.writeFileSync(
  path.join(destino, 'catalogo-servicios.json'),
  JSON.stringify(servicios, null, 2),
)
fs.writeFileSync(
  path.join(destino, 'catalogo-productos.json'),
  JSON.stringify(medicamentos, null, 2),
)
console.log(`Catálogo: ${servicios.length} servicios, ${medicamentos.length} productos.`)