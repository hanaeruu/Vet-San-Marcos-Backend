const express = require('express')
const cors = require('cors')
const swaggerUi = require('swagger-ui-express')
const base = require('./openapi/especificacion')
const SIN_VERSION = ['/api/saludo']
const saludoRoutes = require('./routes/saludo.routes')
const mascotasRoutes = require('./routes/mascotas.routes')
const authRoutes = require('./routes/auth.routes')
const usuariosRoutes = require('./routes/usuarios.routes')
const serviciosRoutes = require('./routes/servicios.routes')
const citasRoutes = require('./routes/citas.routes')

if (!process.env.FRONTEND_URL) {
  throw new Error('FRONTEND_URL no está configurada')
}

// FRONTEND_URL puede traer varios orígenes separados por coma.
// También se acepta el Vite local para probar React contra esta API.
function origenPermitido(origin) {
  const configurados = String(process.env.FRONTEND_URL)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)

  const locales = ['http://localhost:5173', 'http://127.0.0.1:5173']
  return configurados.includes(origin) || locales.includes(origin)
}

const especificacion = {
  ...base,
  paths: Object.fromEntries(
    Object.entries(base.paths).map(([ruta, def]) => {
      if (SIN_VERSION.includes(ruta) || ruta.startsWith('/api/v1/')) {
        return [ruta, def]
      }
      return [ruta.replace(/^\/api\//, '/api/v1/'), def]
    })
  ),
}

const app = express()
app.use(cors({
  origin(origin, callback) {
    // Sin origen: Postman, curl o el mismo servidor.
    if (!origin || origenPermitido(origin)) {
      return callback(null, true)
    }

    return callback(new Error('Origen no permitido'))
  }
}))
app.use(express.json({ limit: '16kb' }))
app.get('/api/openapi.json', (req, res) => {
  res.json(especificacion)
})
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(especificacion, {
  customSiteTitle: 'API Veterinaria San Marcos',
  swaggerOptions: { persistAuthorization: true },
}))
app.use('/api', saludoRoutes)
app.use('/api', mascotasRoutes)
app.use('/api', authRoutes)
app.use('/api', usuariosRoutes)
app.use('/api', serviciosRoutes)
app.use('/api', citasRoutes)
app.use((req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' })
})
app.use((err, req, res, next) => {
  if (err.message === 'Origen no permitido') {
    return res.status(403).json({ error: 'Origen no permitido' })
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON invalido' })
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Cuerpo demasiado grande' })
  }
  console.error('Error:', err.message)
  res.status(500).json({ error: 'Error interno' })
})
module.exports = app
