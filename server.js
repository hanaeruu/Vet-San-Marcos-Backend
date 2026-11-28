const app = require('./src/app')
const { comprobarConexion } = require('./src/config/db')

async function iniciar() {
  try {
    await comprobarConexion()
    console.log('BD conectada')
  } catch (error) {
    console.error('No se pudo conectar a la BD:', error.code || error.message)
    process.exit(1)
  }

  const puerto = Number(process.env.PORT || 3000)
  // 127.0.0.1 deja Express solo para el túnel SSH y para Nginx.
  // HOST=0.0.0.0 volvería a exponer el puerto si hiciera falta revertir.
  const host = process.env.HOST || '127.0.0.1'
  app.listen(puerto, host, () => {
    console.log(`API Express lista en ${host}:${puerto}`)
    console.log(`Swagger disponible en http://127.0.0.1:${puerto}/api/docs`)
  })
}

iniciar()
