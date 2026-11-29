const db = require('../config/db')
const { siFaltaPermiso } = require('../utils/respuestaSql')
const {
  puedeLeerInventario,
  puedeEntrada,
  puedeAjuste,
  puedeSalida,
  puedeGestionarProductos,
} = require('../utils/autorizacionInventario')
const {
  lotesFefo,
  registrarEntrada,
  registrarSalidaOConsumo,
  registrarAjuste,
  hoyChileIso,
} = require('../utils/inventarioTransacciones')

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DIAS_ALERTA_VENCE = Number(process.env.INVENTARIO_DIAS_VENCE || 30)

function filaProducto(row) {
  return {
    id: row.id,
    codigo: row.codigo,
    nombre: row.nombre,
    categoria: row.categoria,
    presentacion: row.presentacion,
    unidad: row.unidad,
    especie: row.especie,
    stockMinimo: Number(row.stock_minimo ?? row.stockMinimo ?? 0),
    precioReferencia: row.precio_referencia != null
      ? Number(row.precio_referencia)
      : (row.precioReferencia != null ? Number(row.precioReferencia) : null),
    activo: row.activo !== false,
    stockTotal: Number(row.stock_total ?? row.stockTotal ?? 0),
    servicioId: row.servicio_id || row.servicioId || null,
  }
}

function filaLote(row) {
  return {
    id: row.id,
    productoId: row.producto_id || row.productoId,
    codigoLote: row.codigo_lote || row.codigoLote,
    fechaVencimiento: row.fecha_vencimiento || row.fechaVencimiento,
    fechaIngreso: row.fecha_ingreso || row.fechaIngreso,
    cantidadInicial: Number(row.cantidad_inicial ?? row.cantidadInicial),
    cantidadDisponible: Number(row.cantidad_disponible ?? row.cantidadDisponible),
    vencido: Boolean(row.vencido),
  }
}

async function listarProductos(req, res) {
  if (!puedeLeerInventario(req)) {
    return res.status(403).json({ error: 'No autorizado' })
  }
  const buscar = String(req.query.buscar || '').trim().toLowerCase()
  const categoria = String(req.query.categoria || '').trim()
  const soloActivos = req.query.activos !== 'false'

  try {
    const params = [soloActivos]
    let where = 'WHERE ($1::boolean OR p.activo = true)'
    if (categoria) {
      params.push(categoria)
      where += ` AND p.categoria = $${params.length}`
    }
    if (buscar) {
      params.push(`%${buscar}%`)
      where += ` AND (lower(p.nombre) LIKE $${params.length} OR lower(p.codigo) LIKE $${params.length})`
    }

    const r = await db.query(
      `SELECT p.*, COALESCE(s.stock_total, 0) AS stock_total
       FROM inventario_producto p
       LEFT JOIN inventario_stock_resumen s ON s.producto_id = p.id
       ${where}
       ORDER BY p.nombre`,
      params,
    )
    return res.status(200).json(r.rows.map(filaProducto))
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(503).json({ codigo: 'INVENTARIO_SIN_MIGRACION' })
    }
    return res.status(500).json({ error: 'No se pudieron listar productos' })
  }
}

async function obtenerProducto(req, res) {
  if (!puedeLeerInventario(req)) {
    return res.status(403).json({ error: 'No autorizado' })
  }
  const { id } = req.params
  if (!UUID.test(id)) {
    return res.status(400).json({ error: 'id inválido' })
  }
  try {
    const r = await db.query(
      `SELECT p.*, COALESCE(s.stock_total, 0) AS stock_total
       FROM inventario_producto p
       LEFT JOIN inventario_stock_resumen s ON s.producto_id = p.id
       WHERE p.id = $1`,
      [id],
    )
    if (r.rowCount === 0) {
      return res.status(404).json({ error: 'Producto no encontrado' })
    }
    return res.status(200).json(filaProducto(r.rows[0]))
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(503).json({ codigo: 'INVENTARIO_SIN_MIGRACION' })
    }
    return res.status(500).json({ error: 'No se pudo consultar el producto' })
  }
}

async function crearProducto(req, res) {
  if (!puedeGestionarProductos(req)) {
    return res.status(403).json({ error: 'No autorizado' })
  }
  const body = req.body || {}
  const codigo = String(body.codigo || '').trim()
  const nombre = String(body.nombre || '').trim()
  if (!/^ME\d{3}$/.test(codigo) && !/^INS\d+$/i.test(codigo)) {
    return res.status(400).json({ error: 'Código de producto inválido' })
  }
  if (nombre.length < 2) {
    return res.status(400).json({ error: 'Nombre inválido' })
  }
  try {
    const r = await db.query(
      `INSERT INTO inventario_producto (
          codigo, nombre, categoria, presentacion, unidad, especie,
          stock_minimo, precio_referencia, activo
       ) VALUES ($1,$2,$3,$4,COALESCE($5,'unidad'),$6,$7,$8,COALESCE($9::boolean,true))
       RETURNING *`,
      [
        codigo, nombre,
        String(body.categoria || 'Insumos').trim(),
        body.presentacion || null,
        body.unidad || 'unidad',
        body.especie || null,
        Number(body.stockMinimo) || 0,
        body.precioReferencia != null ? Number(body.precioReferencia) : null,
        body.activo,
      ],
    )
    return res.status(201).json(filaProducto({ ...r.rows[0], stock_total: 0 }))
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Código duplicado' })
    }
    if (siFaltaPermiso(err, res)) return
    return res.status(500).json({ error: 'No se pudo crear el producto' })
  }
}

async function listarLotesProducto(req, res) {
  if (!puedeLeerInventario(req)) {
    return res.status(403).json({ error: 'No autorizado' })
  }
  const { id } = req.params
  if (!UUID.test(id)) {
    return res.status(400).json({ error: 'id inválido' })
  }
  const soloDisponibles = req.query.disponibles === 'true'
  try {
    const r = await db.query(
      `SELECT l.*, (l.fecha_vencimiento IS NOT NULL AND l.fecha_vencimiento < CURRENT_DATE) AS vencido
       FROM inventario_lote l
       WHERE l.producto_id = $1::uuid
         ${soloDisponibles ? 'AND l.cantidad_disponible > 0' : ''}
       ORDER BY l.fecha_vencimiento NULLS LAST, l.fecha_ingreso`,
      [id],
    )
    return res.status(200).json(r.rows.map(filaLote))
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(503).json({ codigo: 'INVENTARIO_SIN_MIGRACION' })
    }
    return res.status(500).json({ error: 'No se pudieron listar lotes' })
  }
}

async function lotesFefoProducto(req, res) {
  if (!puedeLeerInventario(req)) {
    return res.status(403).json({ error: 'No autorizado' })
  }
  const { id } = req.params
  if (!UUID.test(id)) {
    return res.status(400).json({ error: 'id inválido' })
  }
  try {
    const filas = await lotesFefo(id)
    return res.status(200).json(filas.map((row) => filaLote({
      ...row,
      vencido: false,
    })))
  } catch (error) {
    return res.status(500).json({ error: 'No se pudo sugerir FEFO' })
  }
}

async function registrarEntradaHttp(req, res) {
  if (!puedeEntrada(req)) {
    return res.status(403).json({ error: 'No autorizado' })
  }
  const body = req.body || {}
  const productoId = body.productoId
  if (!UUID.test(productoId)) {
    return res.status(400).json({ error: 'productoId inválido' })
  }
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const resultado = await registrarEntrada(client, {
      productoId,
      codigoLote: body.codigoLote,
      fechaVencimiento: body.fechaVencimiento,
      cantidad: body.cantidad,
      usuarioId: req.usuario.id,
      motivo: body.motivo,
      notas: body.notas,
    })
    if (resultado.error) {
      await client.query('ROLLBACK')
      return res.status(resultado.status || 400).json({ error: resultado.error })
    }
    await client.query('COMMIT')
    return res.status(201).json(resultado)
  } catch (err) {
    await client.query('ROLLBACK')
    console.error('entrada inventario:', err.message)
    return res.status(500).json({ error: 'No se pudo registrar la entrada' })
  } finally {
    client.release()
  }
}

async function registrarSalidaHttp(req, res) {
  if (!puedeSalida(req)) {
    return res.status(403).json({ error: 'No autorizado' })
  }
  const body = req.body || {}
  if (!UUID.test(body.loteId)) {
    return res.status(400).json({ error: 'loteId inválido' })
  }
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const resultado = await registrarSalidaOConsumo(client, {
      loteId: body.loteId,
      cantidad: body.cantidad || 1,
      tipo: 'salida',
      usuarioId: req.usuario.id,
      motivo: body.motivo,
      notas: body.notas,
    })
    if (resultado.error) {
      await client.query('ROLLBACK')
      return res.status(resultado.status || 400).json({ error: resultado.error })
    }
    await client.query('COMMIT')
    return res.status(201).json(resultado)
  } catch (err) {
    await client.query('ROLLBACK')
    return res.status(500).json({ error: 'No se pudo registrar la salida' })
  } finally {
    client.release()
  }
}

async function registrarAjusteHttp(req, res) {
  if (!puedeAjuste(req)) {
    return res.status(403).json({ error: 'No autorizado' })
  }
  const body = req.body || {}
  if (!UUID.test(body.loteId)) {
    return res.status(400).json({ error: 'loteId inválido' })
  }
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const resultado = await registrarAjuste(client, {
      loteId: body.loteId,
      cantidadNueva: body.cantidadNueva,
      usuarioId: req.usuario.id,
      motivo: body.motivo,
    })
    if (resultado.error) {
      await client.query('ROLLBACK')
      return res.status(resultado.status || 400).json({ error: resultado.error })
    }
    await client.query('COMMIT')
    return res.status(201).json(resultado)
  } catch (err) {
    await client.query('ROLLBACK')
    return res.status(500).json({ error: 'No se pudo registrar el ajuste' })
  } finally {
    client.release()
  }
}

async function listarMovimientos(req, res) {
  if (!puedeLeerInventario(req)) {
    return res.status(403).json({ error: 'No autorizado' })
  }
  const productoId = req.query.productoId
  const limite = Math.min(200, Number(req.query.limite) || 50)
  const params = [limite]
  let where = ''
  if (productoId) {
    if (!UUID.test(productoId)) {
      return res.status(400).json({ error: 'productoId inválido' })
    }
    params.push(productoId)
    where = `WHERE m.producto_id = $2::uuid`
  }
  try {
    const r = await db.query(
      `SELECT m.id, m.producto_id, m.lote_id, m.tipo, m.cantidad,
              m.cantidad_antes, m.cantidad_despues, m.motivo,
              m.referencia_tipo, m.referencia_id, m.usuario_id, m.creado_en,
              u.nombre AS usuario_nombre, p.nombre AS producto_nombre
       FROM inventario_movimiento m
       JOIN usuarios u ON u.id = m.usuario_id
       JOIN inventario_producto p ON p.id = m.producto_id
       ${where}
       ORDER BY m.creado_en DESC
       LIMIT $1`,
      params,
    )
    return res.status(200).json(r.rows.map((row) => ({
      id: row.id,
      productoId: row.producto_id,
      productoNombre: row.producto_nombre,
      loteId: row.lote_id,
      tipo: row.tipo,
      cantidad: row.cantidad,
      cantidadAntes: row.cantidad_antes,
      cantidadDespues: row.cantidad_despues,
      motivo: row.motivo,
      referenciaTipo: row.referencia_tipo,
      referenciaId: row.referencia_id,
      usuarioId: row.usuario_id,
      usuarioNombre: row.usuario_nombre,
      creadoEn: row.creado_en,
    })))
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(503).json({ codigo: 'INVENTARIO_SIN_MIGRACION' })
    }
    return res.status(500).json({ error: 'No se pudieron listar movimientos' })
  }
}

async function alertasInventario(req, res) {
  if (!puedeLeerInventario(req)) {
    return res.status(403).json({ error: 'No autorizado' })
  }
  const hoy = hoyChileIso()
  try {
    const bajo = await db.query(
      `SELECT producto_id, codigo, nombre, stock_total, stock_minimo
       FROM inventario_stock_resumen
       WHERE stock_total <= stock_minimo`,
    )
    const agotados = await db.query(
      `SELECT producto_id, codigo, nombre, stock_total
       FROM inventario_stock_resumen
       WHERE stock_total = 0`,
    )
    const porVencer = await db.query(
      `SELECT l.id, l.producto_id, p.codigo, p.nombre, l.codigo_lote,
              l.fecha_vencimiento, l.cantidad_disponible
       FROM inventario_lote l
       JOIN inventario_producto p ON p.id = l.producto_id
       WHERE l.cantidad_disponible > 0
         AND l.fecha_vencimiento IS NOT NULL
         AND l.fecha_vencimiento <= CURRENT_DATE + $1::integer`,
      [DIAS_ALERTA_VENCE],
    )
    const vencidos = await db.query(
      `SELECT l.id, l.producto_id, p.codigo, p.nombre, l.codigo_lote,
              l.fecha_vencimiento, l.cantidad_disponible
       FROM inventario_lote l
       JOIN inventario_producto p ON p.id = l.producto_id
       WHERE l.cantidad_disponible > 0
         AND l.fecha_vencimiento IS NOT NULL
         AND l.fecha_vencimiento < CURRENT_DATE`,
    )
    return res.status(200).json({
      fecha: hoy,
      diasVencimiento: DIAS_ALERTA_VENCE,
      stockBajo: bajo.rows,
      agotados: agotados.rows,
      porVencer: porVencer.rows,
      vencidos: vencidos.rows,
    })
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(503).json({ codigo: 'INVENTARIO_SIN_MIGRACION' })
    }
    return res.status(500).json({ error: 'No se pudieron calcular alertas' })
  }
}

async function resumenInventario(req, res) {
  if (!puedeLeerInventario(req)) {
    return res.status(403).json({ error: 'No autorizado' })
  }
  try {
    const productos = await db.query(
      'SELECT COUNT(*)::int AS total FROM inventario_producto WHERE activo = true',
    )
    const bajo = await db.query(
      `SELECT COUNT(*)::int AS c FROM inventario_stock_resumen
       WHERE stock_total <= stock_minimo`,
    )
    const agotados = await db.query(
      `SELECT COUNT(*)::int AS c FROM inventario_stock_resumen WHERE stock_total = 0`,
    )
    const porVencer = await db.query(
      `SELECT COUNT(*)::int AS c FROM inventario_lote l
       WHERE l.cantidad_disponible > 0
         AND l.fecha_vencimiento IS NOT NULL
         AND l.fecha_vencimiento <= CURRENT_DATE + $1::integer`,
      [DIAS_ALERTA_VENCE],
    )
    const vencidos = await db.query(
      `SELECT COUNT(*)::int AS c FROM inventario_lote l
       WHERE l.cantidad_disponible > 0
         AND l.fecha_vencimiento IS NOT NULL
         AND l.fecha_vencimiento < CURRENT_DATE`,
    )
    return res.status(200).json({
      totalProductos: productos.rows[0].total,
      stockBajo: bajo.rows[0].c,
      agotados: agotados.rows[0].c,
      porVencer: porVencer.rows[0].c,
      vencidos: vencidos.rows[0].c,
    })
  } catch (error) {
    if (error.code === '42P01') {
      return res.status(503).json({ codigo: 'INVENTARIO_SIN_MIGRACION' })
    }
    return res.status(500).json({ error: 'No se pudo obtener el resumen' })
  }
}

module.exports = {
  listarProductos,
  obtenerProducto,
  crearProducto,
  listarLotesProducto,
  lotesFefoProducto,
  registrarEntradaHttp,
  registrarSalidaHttp,
  registrarAjusteHttp,
  listarMovimientos,
  alertasInventario,
  resumenInventario,
}