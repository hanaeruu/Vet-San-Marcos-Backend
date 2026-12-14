const router = require('express').Router()
const { verificarToken } = require('../middleware/verificarToken')
const tecnico = require('../controllers/tecnico.controller')

router.get('/citas/:id/asignaciones-tecnico', verificarToken, tecnico.listarAsignacionesCita)
router.post('/citas/:id/asignacion-tecnico', verificarToken, tecnico.asignarTecnicoACita)
router.get('/tecnico/tareas', verificarToken, tecnico.listarTareas)
router.post('/tecnico/tareas', verificarToken, tecnico.crearTarea)
router.patch('/tecnico/tareas/:id', verificarToken, tecnico.actualizarEstadoTarea)

module.exports = router