const router = require('express').Router()
const { verificarToken } = require('../middleware/verificarToken')
const ficha = require('../controllers/fichaClinica.controller')

router.get('/mascotas/:mascotaId/ficha-clinica', verificarToken, ficha.obtenerFicha)
router.patch('/mascotas/:mascotaId/ficha-clinica', verificarToken, ficha.actualizarResumenFicha)
router.get('/mascotas/:mascotaId/atenciones', verificarToken, ficha.listarAtenciones)
router.post('/mascotas/:mascotaId/atenciones', verificarToken, ficha.crearAtencion)
router.get('/atenciones/:id', verificarToken, ficha.obtenerAtencion)
router.patch('/atenciones/:id', verificarToken, ficha.corregirAtencion)

module.exports = router