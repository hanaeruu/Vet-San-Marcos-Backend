
const db = require('../config/db')
const { siFaltaPermiso } = require('../utils/respuestaSql')

// Obtiene los usuarios registrados
async function listarUsuarios(req, res) {

  // Solo el administrador puede ver el listado
  if (req.usuario?.rol !== 'admin') {
    return res.status(403).json({
      error: 'No tienes permiso para ver los usuarios'
    })
  }

  try {
    // Consultar los usuarios en PostgreSQL
    const resultado = await db.query(`
      SELECT
        id,
        nombre,
        correo,
        rol,
        activo,
        creado_en AS "creadoEn"
      FROM usuarios
      ORDER BY creado_en DESC
      LIMIT 100
    `)

    // Devolver el listado sin contraseñas
    return res.status(200).json({
      usuarios: resultado.rows
    })

  } catch (error) {
    console.error('Error al listar usuarios:', error.code)

    return res.status(500).json({
      error: 'No se pudieron consultar los usuarios'
    })
  }
}

async function modificarUsuario(req, res) {
  // Solo los administradores pueden modificar usuarios
  if (req.usuario?.rol !== 'admin') {
    return res.status(403).json({
      error: 'No tienes permiso para modificar usuarios'
    })
  }

  const { id } = req.params
  const { rol } = req.body || {}

  // Comprobar el identificador
  const uuidValido =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

  if (!uuidValido.test(id)) {
    return res.status(400).json({
      error: 'Identificador de usuario inválido'
    })
  }

  // Solo permitir roles conocidos
  const rolesPermitidos = [
    'cliente',
    'admin',
    'recepcion',
    'veterinario',
    'tecnico'
  ]

  if (!rolesPermitidos.includes(rol)) {
    return res.status(400).json({
      error: 'Rol no válido'
    })
  }

  // Evitar que un administrador cambie su propio rol
  if (id === req.usuario.id) {
    return res.status(400).json({
      error: 'No puedes modificar tu propio rol'
    })
  }

  try {
    const resultado = await db.query(`
      UPDATE usuarios
      SET rol = $1
      WHERE id = $2
      RETURNING id, nombre, correo, rol, activo
    `, [rol, id])

    if (resultado.rowCount === 0) {
      return res.status(404).json({
        error: 'Usuario no encontrado'
      })
    }

    return res.status(200).json({
      mensaje: 'Usuario actualizado correctamente',
      usuario: resultado.rows[0]
    })
  } catch (error) {
    if (siFaltaPermiso(error, res)) {
      return
    }
    console.error('Error al modificar usuario:', error.code)

    return res.status(500).json({
      error: 'No se pudo modificar el usuario'
    })
  }
}

async function desactivarUsuario(req, res) {
  // 1. Solo un administrador puede desactivar cuentas
  if (req.usuario?.rol !== 'admin') {
    return res.status(403).json({
      error: 'No tienes permiso para desactivar usuarios'
    })
  }

  // 2. Obtener el identificador del usuario
  const { id } = req.params

  const uuidValido =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

  if (!uuidValido.test(id)) {
    return res.status(400).json({
      error: 'Identificador de usuario inválido'
    })
  }

  // 3. Impedir que el administrador se desactive
  if (id === req.usuario.id) {
    return res.status(400).json({
      error: 'No puedes desactivar tu propia cuenta'
    })
  }

  try {
    // 4. Desactivar sin eliminar la información
    // Por seguridad, no se desactivan administradores
    const resultado = await db.query(`
      UPDATE usuarios
      SET activo = FALSE
      WHERE id = $1
        AND rol <> 'admin'
      RETURNING id, nombre, correo, rol, activo
    `, [id])

    if (resultado.rowCount === 0) {
      return res.status(404).json({
        error: 'Usuario no encontrado o no se puede desactivar'
      })
    }

    // 5. Confirmar el resultado
    return res.status(200).json({
      mensaje: 'Usuario desactivado correctamente',
      usuario: resultado.rows[0]
    })
  } catch (error) {
    if (siFaltaPermiso(error, res)) {
      return
    }
    console.error('Error al desactivar usuario:', error.code)

    return res.status(500).json({
      error: 'No se pudo desactivar el usuario'
    })
  }
}

async function activarUsuario(req, res) {
  // Solo un administrador puede volver a activar cuentas
  if (req.usuario?.rol !== 'admin') {
    return res.status(403).json({
      error: 'No tienes permiso para activar usuarios'
    })
  }

  const { id } = req.params

  const uuidValido =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

  if (!uuidValido.test(id)) {
    return res.status(400).json({
      error: 'Identificador de usuario inválido'
    })
  }

  try {
    // Reactivar sin tocar nombre, correo ni rol.
    // Las cuentas administradoras quedan fuera, igual que al desactivar.
    const resultado = await db.query(`
      UPDATE usuarios
      SET activo = TRUE
      WHERE id = $1
        AND rol <> 'admin'
      RETURNING id, nombre, correo, rol, activo
    `, [id])

    if (resultado.rowCount === 0) {
      return res.status(404).json({
        error: 'Usuario no encontrado o no se puede activar'
      })
    }

    return res.status(200).json({
      mensaje: 'Usuario activado correctamente',
      usuario: resultado.rows[0]
    })
  } catch (error) {
    if (siFaltaPermiso(error, res)) {
      return
    }
    console.error('Error al activar usuario:', error.code)

    return res.status(500).json({
      error: 'No se pudo activar el usuario'
    })
  }
}

// Lista corta para confirmar citas. No incluye correos ni contraseñas.
async function listarTecnicos(req, res) {
  const rol = req.usuario?.rol

  if (rol !== 'admin' && rol !== 'recepcion') {
    return res.status(403).json({
      error: 'No tienes permiso para ver los técnicos',
    })
  }

  try {
    const resultado = await db.query(`
      SELECT id, nombre
      FROM usuarios
      WHERE rol = 'tecnico' AND activo = TRUE
      ORDER BY nombre
    `)

    return res.status(200).json({
      tecnicos: resultado.rows,
    })
  } catch (error) {
    console.error('Error al listar técnicos:', error.code)

    return res.status(500).json({
      error: 'No se pudieron consultar los técnicos',
    })
  }
}

async function listarVeterinarios(req, res) {
  const rol = req.usuario?.rol

  if (rol !== 'admin' && rol !== 'recepcion') {
    return res.status(403).json({
      error: 'No tienes permiso para ver los veterinarios'
    })
  }

  try {
    const resultado = await db.query(`
      SELECT id, nombre
      FROM usuarios
      WHERE rol = 'veterinario' AND activo = TRUE
      ORDER BY nombre
    `)

    return res.status(200).json({
      veterinarios: resultado.rows
    })
  } catch (error) {
    console.error('Error al listar veterinarios:', error.code)

    return res.status(500).json({
      error: 'No se pudieron consultar los veterinarios'
    })
  }
}

module.exports = {
  listarUsuarios,
  listarTecnicos,
  listarVeterinarios,
  modificarUsuario,
  desactivarUsuario,
  activarUsuario
}
