const db = require('../config/db')
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Un cliente solo ve y crea mascotas propias; el resto de roles, todas
const esCliente = (req) => req.usuario?.rol === 'cliente'

exports.listarMascotas = async (req, res) => {
  let filtroCliente = null

  if (esCliente(req)) {
    filtroCliente = req.usuario.clienteId
    if (!filtroCliente) {
      return res.status(403).json({
        error: 'Tu cuenta no tiene una ficha de cliente'
      })
    }
  }

  try {
    const resultado = await db.query(`
      SELECT m.id, m.cliente_id AS "clienteId", m.nombre,
        m.especie, m.raza, m.sexo,
        m.fecha_nacimiento AS "fechaNacimiento",
        m.peso_kg AS "pesoKg", m.color, m.microchip,
        m.activo, m.creado_en AS "creadoEn",
        c.correo AS "tutorCorreo"
      FROM mascotas m
      JOIN clientes c ON c.id = m.cliente_id
      WHERE m.activo = TRUE
        AND ($1::uuid IS NULL OR m.cliente_id = $1::uuid)
      ORDER BY m.creado_en DESC, m.id
    `, [filtroCliente])

    return res.status(200).json(resultado.rows)
  } catch (error) {
    console.error('Error GET mascotas:', error.code || 'DB_ERROR')
    return res.status(500).json({ error: 'Error al consultar mascotas' })
  }
}

exports.crearMascota = async (req, res) => {
  if (!['cliente', 'admin', 'recepcion'].includes(req.usuario?.rol)) {
    return res.status(403).json({
      error: 'No tienes permiso para registrar mascotas',
    })
  }

  const { nombre, especie, raza } = req.body || {}
  const razaLimpia = typeof raza === 'string' ? raza.trim() : ''

  if (razaLimpia.length > 100) {
    return res.status(400).json({
      error: 'La raza admite hasta 100 caracteres'
    })
  }

  // Cliente: siempre para sí mismo. Personal: indica clienteId en el body
  const clienteId = esCliente(req)
    ? req.usuario.clienteId
    : req.body?.clienteId

  if (typeof clienteId !== 'string' || !uuid.test(clienteId) ||
      typeof nombre !== 'string' || !nombre.trim() ||
      nombre.trim().length > 100 ||
      typeof especie !== 'string' || !especie.trim() ||
      especie.trim().length > 40) {
    return res.status(400).json({
      error: 'Revisa clienteId, nombre y especie'
    })
  }

  try {
    const resultado = await db.query(`
      INSERT INTO mascotas (cliente_id, nombre, especie, raza)
      SELECT id, $2, $3, $4 FROM clientes
      WHERE id = $1 AND activo = TRUE
      RETURNING id, cliente_id AS "clienteId", nombre,
        especie, raza, sexo, activo, creado_en AS "creadoEn"
    `, [clienteId, nombre.trim(), especie.trim(), razaLimpia || null])

    if (resultado.rowCount === 0) {
      return res.status(400).json({
        error: 'El cliente no existe o esta inactivo'
      })
    }

    return res.status(201).json(resultado.rows[0])
  } catch (error) {
    console.error('Error POST mascotas:', error.code || 'DB_ERROR')
    return res.status(500).json({ error: 'Error al crear mascota' })
  }
}

const SEXOS = ['Macho', 'Hembra', 'Desconocido']
const puedeEditarMascota = (req) =>
  ['cliente', 'admin', 'recepcion'].includes(req.usuario?.rol)

// El dueño solo modifica sus mascotas. Recepción y administración pueden editar cualquiera.
exports.actualizarMascota = async (req, res) => {
  const { id } = req.params

  if (!uuid.test(id)) {
    return res.status(400).json({ error: 'Identificador no válido' })
  }

  if (!puedeEditarMascota(req)) {
    return res.status(403).json({
      error: 'No tienes permiso para modificar mascotas'
    })
  }

  const body = req.body || {}
  const cambios = []
  const params = [id]

  if (body.nombre !== undefined) {
    if (typeof body.nombre !== 'string' || !body.nombre.trim() || body.nombre.trim().length > 100) {
      return res.status(400).json({ error: 'El nombre de la mascota no es válido' })
    }
    params.push(body.nombre.trim())
    cambios.push(`nombre = $${params.length}`)
  }

  if (body.especie !== undefined) {
    if (typeof body.especie !== 'string' || !body.especie.trim() || body.especie.trim().length > 40) {
      return res.status(400).json({ error: 'La especie no es válida' })
    }
    params.push(body.especie.trim())
    cambios.push(`especie = $${params.length}`)
  }

  if (body.raza !== undefined) {
    if (body.raza !== null && (typeof body.raza !== 'string' || body.raza.trim().length > 100)) {
      return res.status(400).json({ error: 'La raza admite hasta 100 caracteres' })
    }
    params.push(body.raza ? body.raza.trim() : null)
    cambios.push(`raza = $${params.length}`)
  }

  if (body.sexo !== undefined) {
    if (!SEXOS.includes(body.sexo)) {
      return res.status(400).json({ error: 'El sexo debe ser Macho, Hembra o Desconocido' })
    }
    params.push(body.sexo)
    cambios.push(`sexo = $${params.length}`)
  }

  if (body.pesoKg !== undefined) {
    const peso = Number(body.pesoKg)
    if (!Number.isFinite(peso) || peso <= 0 || peso > 9999) {
      return res.status(400).json({ error: 'El peso debe ser un número mayor que cero' })
    }
    params.push(peso)
    cambios.push(`peso_kg = $${params.length}`)
  }

  if (body.activo !== undefined) {
    if (typeof body.activo !== 'boolean') {
      return res.status(400).json({ error: 'El campo activo debe ser verdadero o falso' })
    }
    params.push(body.activo)
    cambios.push(`activo = $${params.length}`)
  }

  if (cambios.length === 0) {
    return res.status(400).json({ error: 'No hay datos para modificar' })
  }

  const filtroCliente = esCliente(req) ? req.usuario.clienteId : null

  if (esCliente(req) && !filtroCliente) {
    return res.status(403).json({ error: 'Tu cuenta no tiene una ficha de cliente' })
  }

  params.push(filtroCliente)

  try {
    const resultado = await db.query(`
      UPDATE mascotas
      SET ${cambios.join(', ')}
      WHERE id = $1
        AND ($${params.length}::uuid IS NULL OR cliente_id = $${params.length}::uuid)
      RETURNING id, cliente_id AS "clienteId", nombre, especie, raza, sexo,
        fecha_nacimiento AS "fechaNacimiento", peso_kg AS "pesoKg",
        color, microchip, activo, creado_en AS "creadoEn"
    `, params)

    if (resultado.rowCount === 0) {
      return res.status(404).json({ error: 'Mascota no encontrada' })
    }

    return res.status(200).json(resultado.rows[0])
  } catch (error) {
    if (error.code === '42501') {
      console.error('Sin permiso UPDATE en mascotas')
      return res.status(500).json({
        error: 'La base de datos todavía no permite modificar mascotas'
      })
    }

    console.error('Error PATCH mascotas:', error.code || 'DB_ERROR')
    return res.status(500).json({ error: 'Error al modificar la mascota' })
  }
}