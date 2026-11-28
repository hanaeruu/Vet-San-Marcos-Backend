const router = require('express').Router()
const { verificarToken, tokenOpcional } = require('../middleware/verificarToken')
const c = require('../controllers/servicios.controller')

// El catálogo público no exige sesión. El controlador oculta los servicios inactivos.
router.get('/servicios', tokenOpcional, c.listarServicios)
router.get('/servicios/:id', tokenOpcional, c.obtenerServicio)
router.post('/servicios', verificarToken, c.crearServicio)
router.put('/servicios/:id', verificarToken, c.modificarServicio)
router.delete('/servicios/:id', verificarToken, c.eliminarServicio)

module.exports = router
