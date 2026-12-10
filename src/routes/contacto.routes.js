
const router = require('express').Router()
const { verificarToken } = require('../middleware/verificarToken')

const {
  crearMensaje,
  listarMensajes,
  cambiarEstado
} = require('../controllers/contacto.controller')

const { limitarContacto } = require('../middleware/limitarContacto')

// Enviar mensaje: público, con protección contra envíos repetidos.
router.post('/contacto', limitarContacto, crearMensaje)

// Consultar mensajes: requiere sesión y rol administrador.
router.get('/contacto', verificarToken, listarMensajes)

// Modificar estado: requiere sesión y rol administrador.
router.patch('/contacto/:id/estado', verificarToken, cambiarEstado)

module.exports = router
