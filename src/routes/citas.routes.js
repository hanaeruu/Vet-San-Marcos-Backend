const router = require('express').Router()
const { verificarToken } = require('../middleware/verificarToken')
const c = require('../controllers/citas.controller')

router.get('/v1/citas', verificarToken, c.listarCitas)
router.post('/v1/citas', verificarToken, c.crearCita)
router.get('/v1/citas/:id', verificarToken, c.obtenerCita)
router.patch('/v1/citas/:id/estado', verificarToken, c.cambiarEstado)

module.exports = router
