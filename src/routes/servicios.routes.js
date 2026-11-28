const router = require('express').Router()
const { verificarToken, tokenOpcional } = require('../middleware/verificarToken')
const c = require('../controllers/servicios.controller')

// El catálogo público no exige sesión. El controlador oculta los servicios inactivos.
router.get('/v1/servicios', tokenOpcional, c.listarServicios)
router.get('/v1/servicios/:id', tokenOpcional, c.obtenerServicio)
router.post('/v1/servicios', verificarToken, c.crearServicio)
router.put('/v1/servicios/:id', verificarToken, c.modificarServicio)
router.delete('/v1/servicios/:id', verificarToken, c.eliminarServicio)

module.exports = router
