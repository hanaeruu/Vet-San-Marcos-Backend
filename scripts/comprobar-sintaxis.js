const { readdirSync, statSync } = require('node:fs')
const { spawnSync } = require('node:child_process')
const { join } = require('node:path')

const raices = ['server.js', 'src', 'test', 'scripts']

function agregar(ruta, lista) {
  const info = statSync(ruta)
  if (info.isDirectory()) {
    if (ruta.endsWith('node_modules')) {
      return
    }
    for (const nombre of readdirSync(ruta)) {
      agregar(join(ruta, nombre), lista)
    }
    return
  }
  if (ruta.endsWith('.js')) {
    lista.push(ruta)
  }
}

const archivos = []
for (const raiz of raices) {
  agregar(raiz, archivos)
}

let fallo = false
for (const archivo of archivos) {
  const resultado = spawnSync(process.execPath, ['--check', archivo], { stdio: 'inherit' })
  if (resultado.status !== 0) {
    fallo = true
    console.error(`Sintaxis inválida: ${archivo}`)
  }
}

if (fallo) {
  process.exit(1)
}

console.log(`Sintaxis correcta en ${archivos.length} archivos`)
