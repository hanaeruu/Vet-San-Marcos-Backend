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
  app.listen(puerto, '0.0.0.0', () => {
    console.log(`API Express lista en puerto ${puerto}`)
    console.log(`Swagger disponible en http://127.0.0.1:${puerto}/api/docs`)
  })
}

iniciar()
