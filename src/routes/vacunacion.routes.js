const router = require('express').Router()
const { verificarToken } = require('../middleware/verificarToken')
const vacunacion = require('../controllers/vacunacion.controller')

router.get('/vacunas/proximas', verificarToken, vacunacion.listarProximas)
router.get('/tecnico/vacunacion/citas', verificarToken, vacunacion.citasVacunacionTecnico)
router.get('/mascotas/:mascotaId/vacunas', verificarToken, vacunacion.listarHistorialMascota)
router.post('/mascotas/:mascotaId/vacunas', verificarToken, vacunacion.registrarVacuna)
router.get('/vacunas/:id', verificarToken, vacunacion.obtenerVacuna)
router.patch('/vacunas/:id', verificarToken, vacunacion.corregirVacuna)

module.exports = router