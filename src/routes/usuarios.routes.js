const router = require('express').Router()
const { verificarToken } = require('../middleware/verificarToken')

const {
  listarUsuarios,
  listarVeterinarios,
  modificarUsuario,
  desactivarUsuario,
  activarUsuario
} = require('../controllers/usuarios.controller')

const {
  obtenerUsuario,
  modificarDatos,
  crearUsuario
} = require('../controllers/usuarios.cuenta.controller')

// Consultar usuarios (administrador)
router.get('/v1/usuarios', verificarToken, listarUsuarios)

// Veterinarios activos, para que recepción pueda confirmar una cita
router.get('/v1/usuarios/veterinarios', verificarToken, listarVeterinarios)

// Crear usuario con rol (administrador)
router.post('/v1/usuarios', verificarToken, crearUsuario)

// Ver una cuenta (propia o administrador)
router.get('/v1/usuarios/:id', verificarToken, obtenerUsuario)

// Modificar el rol de un usuario (administrador)
router.put('/v1/usuarios/:id', verificarToken, modificarUsuario)

// Modificar nombre y correo (propia cuenta o administrador)
router.patch('/v1/usuarios/:id', verificarToken, modificarDatos)

// Desactivar un usuario sin borrar sus datos
router.patch(
  '/v1/usuarios/:id/desactivar',
  verificarToken,
  desactivarUsuario
)

// Volver a activar un usuario sin borrar sus datos
router.patch(
  '/v1/usuarios/:id/activar',
  verificarToken,
  activarUsuario
)

module.exports = router
