const router = require('express').Router()
const { verificarToken } = require('../middleware/verificarToken')
const agenda = require('../controllers/agenda.controller')

/** Lectura pública: solo franjas calculadas, sin datos de clientes. */
router.get('/citas/disponibilidad', agenda.listarDisponibilidad)
router.get('/agenda/jornada-clinica', verificarToken, agenda.obtenerJornadaClinica)
router.put('/agenda/jornada-clinica', verificarToken, agenda.guardarJornadaClinica)

module.exports = router