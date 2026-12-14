
const db = require('../config/db')
const { siFaltaPermiso } = require('../utils/respuestaSql')

const ESTADOS = ['nuevo', 'leido', 'respondido', 'archivado']

const UUID_VALIDO =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Recibe un mensaje de contacto sin exigir inicio de sesión.
async function crearMensaje(req, res) {
  const { nombre, correo, asunto, mensaje } = req.body || {}

  if (
    typeof nombre !== 'string' ||
    typeof correo !== 'string' ||
    typeof asunto !== 'string' ||
    typeof mensaje !== 'string'
  ) {
    return res.status(400).json({
      error: 'Debes completar todos los campos correctamente'
    })
  }

  const datos = {
    nombre: nombre.trim(),
    correo: correo.trim().toLowerCase(),
    asunto: asunto.trim(),
    mensaje: mensaje.trim()
  }

  if (
    !datos.nombre ||
    datos.nombre.length > 100 ||
    !datos.correo ||
    datos.correo.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.correo) ||
    !datos.asunto ||
    datos.asunto.length > 150 ||
    !datos.mensaje ||
    datos.mensaje.length > 5000
  ) {
    return res.status(400).json({
      error: 'Los datos del contacto no son válidos'
    })
  }

  try {
    const resultado = await db.query(`
      INSERT INTO mensaje_contacto (
        nombre,
        correo,
        asunto,
        mensaje
      )
      VALUES ($1, $2, $3, $4)
      RETURNING id, estado, creado_en AS "creadoEn"
    `, [
      datos.nombre,
      datos.correo,
      datos.asunto,
      datos.mensaje
    ])

    return res.status(201).json({
      mensaje: 'Mensaje enviado correctamente',
      contacto: resultado.rows[0]
    })
  } catch (error) {
    if (siFaltaPermiso(error, res)) return

    console.error('Error al crear contacto:', error.code)

    return res.status(500).json({
      error: 'No se pudo enviar el mensaje'
    })
  }
}

// Lista mensajes. Solo puede acceder un administrador.
async function listarMensajes(req, res) {
  if (req.usuario?.rol !== 'admin') {
    return res.status(403).json({
      error: 'No tienes permiso para consultar los mensajes'
    })
  }

  const paginaTexto = req.query.pagina ?? '1'
  const limiteTexto = req.query.limite ?? '20'
  const estado = req.query.estado

  if (
    !/^\d+$/.test(String(paginaTexto)) ||
    !/^\d+$/.test(String(limiteTexto))
  ) {
    return res.status(400).json({
      error: 'La página y el límite deben ser números positivos'
    })
  }

  const pagina = Number(paginaTexto)
  const limite = Number(limiteTexto)

  if (
    !Number.isSafeInteger(pagina) ||
    pagina < 1 ||
    pagina > 1000000 ||
    !Number.isSafeInteger(limite) ||
    limite < 1 ||
    limite > 100
  ) {
    return res.status(400).json({
      error: 'La página o el límite están fuera del rango permitido'
    })
  }

  if (estado !== undefined && !ESTADOS.includes(estado)) {
    return res.status(400).json({
      error: 'Estado de contacto no válido'
    })
  }

  const condiciones = []
  const parametros = []

  if (estado) {
    parametros.push(estado)
    condiciones.push(`estado = $${parametros.length}`)
  }

  const where = condiciones.length
    ? `WHERE ${condiciones.join(' AND ')}`
    : ''

  const offset = (pagina - 1) * limite

  try {
    const totalResultado = await db.query(
      `SELECT COUNT(*)::int AS total
       FROM mensaje_contacto
       ${where}`,
      parametros
    )

    const total = totalResultado.rows[0].total

    const listadoParametros = [...parametros, limite, offset]

    const resultado = await db.query(`
      SELECT
        id,
        nombre,
        correo,
        asunto,
        mensaje,
        estado,
        creado_en AS "creadoEn",
        actualizado_en AS "actualizadoEn"
      FROM mensaje_contacto
      ${where}
      ORDER BY creado_en DESC
      LIMIT $${listadoParametros.length - 1}
      OFFSET $${listadoParametros.length}
    `, listadoParametros)

    return res.status(200).json({
      mensajes: resultado.rows,
      paginacion: {
        pagina,
        limite,
        total,
        totalPaginas: Math.ceil(total / limite)
      }
    })
  } catch (error) {
    if (siFaltaPermiso(error, res)) return

    console.error('Error al listar contactos:', error.code)

    return res.status(500).json({
      error: 'No se pudieron consultar los mensajes'
    })
  }
}

// Actualiza el estado de un mensaje. Solo administrador.
async function cambiarEstado(req, res) {
  if (req.usuario?.rol !== 'admin') {
    return res.status(403).json({
      error: 'No tienes permiso para modificar los mensajes'
    })
  }

  const { id } = req.params
  const { estado } = req.body || {}

  if (!UUID_VALIDO.test(id)) {
    return res.status(400).json({
      error: 'Identificador de contacto no válido'
    })
  }

  if (typeof estado !== 'string' || !ESTADOS.includes(estado)) {
    return res.status(400).json({
      error: 'Estado no válido'
    })
  }

  try {
    const resultado = await db.query(`
      UPDATE mensaje_contacto
      SET
        estado = $1,
        actualizado_en = CURRENT_TIMESTAMP
      WHERE id = $2
      RETURNING
        id,
        nombre,
        correo,
        asunto,
        estado,
        creado_en AS "creadoEn",
        actualizado_en AS "actualizadoEn"
    `, [estado, id])

    if (resultado.rowCount === 0) {
      return res.status(404).json({
        error: 'Mensaje de contacto no encontrado'
      })
    }

    return res.status(200).json({
      mensaje: 'Estado actualizado correctamente',
      contacto: resultado.rows[0]
    })
  } catch (error) {
    if (siFaltaPermiso(error, res)) return

    console.error('Error al cambiar estado del contacto:', error.code)

    return res.status(500).json({
      error: 'No se pudo actualizar el estado'
    })
  }
}

module.exports = {
  crearMensaje,
  listarMensajes,
  cambiarEstado
}
