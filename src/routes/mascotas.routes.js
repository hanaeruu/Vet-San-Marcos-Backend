const router = require('express').Router()
const { verificarToken } = require('../middleware/verificarToken')
const controlador = require('../controllers/mascotas.controller')

router.get('/v1/mascotas', verificarToken, controlador.listarMascotas)
router.post('/v1/mascotas', verificarToken, controlador.crearMascota)
router.patch('/v1/mascotas/:id', verificarToken, controlador.actualizarMascota)

module.exports = router