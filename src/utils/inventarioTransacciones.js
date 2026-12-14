const db = require('../config/db')

const TIPOS_SALIDA = new Set(['salida', 'consumo_vacuna', 'consumo_clinico'])

function hoyChileIso() {
  return new Date().toISOString().slice(0, 10)
}

function loteVencido(fechaVencimiento) {
  if (!fechaVencimiento) {
    return false
  }
  return String(fechaVencimiento).slice(0, 10) < hoyChileIso()
}

async function obtenerLoteParaConsumo(client, loteId, { bloquear = true } = {}) {
  const sql = `
    SELECT l.id, l.producto_id, l.codigo_lote, l.fecha_vencimiento,
           l.cantidad_disponible, p.requiere_vencimiento, p.activo
    FROM inventario_lote l
    JOIN inventario_producto p ON p.id = l.producto_id
    WHERE l.id = $1::uuid
    ${bloquear ? 'FOR UPDATE OF l' : ''}
  `
  const r = await client.query(sql, [loteId])
  if (r.rowCount === 0) {
    return { error: 'Lote no encontrado', status: 404 }
  }
  const fila = r.rows[0]
  if (!fila.activo) {
    return { error: 'Producto inactivo', status: 409 }
  }
  if (loteVencido(fila.fecha_vencimiento) && fila.requiere_vencimiento !== false) {
    return { error: 'No se puede usar un lote vencido', status: 409 }
  }
  return { lote: fila }
}

async function lotesFefo(productoId, limite = 20) {
  const r = await db.query(
    `SELECT id, codigo_lote, fecha_vencimiento, cantidad_disponible, fecha_ingreso
     FROM inventario_lote
     WHERE producto_id = $1::uuid
       AND cantidad_disponible > 0
       AND (fecha_vencimiento IS NULL OR fecha_vencimiento >= CURRENT_DATE)
     ORDER BY fecha_vencimiento NULLS LAST, fecha_ingreso, registrado_en
     LIMIT $2`,
    [productoId, limite],
  )
  return r.rows
}

async function registrarEntrada(client, {
  productoId,
  codigoLote,
  fechaVencimiento,
  cantidad,
  usuarioId,
  motivo,
  notas,
}) {
  const cant = Number(cantidad)
  if (!Number.isInteger(cant) || cant <= 0) {
    return { error: 'Cantidad inválida', status: 400 }
  }
  if (!codigoLote || String(codigoLote).trim().length < 1) {
    return { error: 'codigoLote obligatorio', status: 400 }
  }
  if (fechaVencimiento && loteVencido(fechaVencimiento)) {
    return { error: 'No se puede ingresar un lote ya vencido', status: 400 }
  }

  const prod = await client.query(
    'SELECT id, requiere_lote, activo FROM inventario_producto WHERE id = $1::uuid FOR UPDATE',
    [productoId],
  )
  if (prod.rowCount === 0) {
    return { error: 'Producto no encontrado', status: 404 }
  }
  if (!prod.rows[0].activo) {
    return { error: 'Producto inactivo', status: 409 }
  }

  let loteId
  let antes = 0
  const existente = await client.query(
  `SELECT id, cantidad_disponible FROM inventario_lote
   WHERE producto_id = $1 AND codigo_lote = $2 FOR UPDATE`,
    [productoId, String(codigoLote).trim()],
  )

  if (existente.rowCount > 0) {
    loteId = existente.rows[0].id
    antes = existente.rows[0].cantidad_disponible
    const despues = antes + cant
    await client.query(
      `UPDATE inventario_lote SET
          cantidad_inicial = cantidad_inicial + $2,
          cantidad_disponible = cantidad_disponible + $2,
          fecha_vencimiento = COALESCE($3::date, fecha_vencimiento)
       WHERE id = $1`,
      [loteId, cant, fechaVencimiento || null],
    )
    const movIns = await client.query(
      `INSERT INTO inventario_movimiento (
          producto_id, lote_id, tipo, cantidad, cantidad_antes, cantidad_despues,
          motivo, usuario_id, notas
       ) VALUES ($1,$2,'entrada',$3,$4,$5,$6,$7,$8)
       RETURNING id`,
      [productoId, loteId, cant, antes, despues,
        motivo || 'Entrada de mercadería', usuarioId, notas || null],
    )
    return {
      loteId,
      movimientoId: movIns.rows[0].id,
      cantidadDisponible: despues,
    }
  } else {
    const ins = await client.query(
      `INSERT INTO inventario_lote (
          producto_id, codigo_lote, fecha_vencimiento, cantidad_inicial, cantidad_disponible
       ) VALUES ($1,$2,$3::date,$4,$4)
       RETURNING id, cantidad_disponible`,
      [productoId, String(codigoLote).trim(), fechaVencimiento || null, cant],
    )
    loteId = ins.rows[0].id
    antes = 0
    const mov = await client.query(
      `INSERT INTO inventario_movimiento (
          producto_id, lote_id, tipo, cantidad, cantidad_antes, cantidad_despues,
          motivo, usuario_id, notas
       ) VALUES ($1,$2,'entrada',$3,$4,$5,$6,$7,$8)
       RETURNING id`,
      [productoId, loteId, cant, antes, cant,
        motivo || 'Entrada de mercadería', usuarioId, notas || null],
    )
    return { loteId, movimientoId: mov.rows[0].id, cantidadDisponible: cant }
  }
}

async function registrarSalidaOConsumo(client, {
  loteId,
  cantidad,
  tipo,
  usuarioId,
  motivo,
  notas,
  referenciaTipo,
  referenciaId,
}) {
  if (!TIPOS_SALIDA.has(tipo)) {
    return { error: 'Tipo de movimiento no permitido', status: 400 }
  }
  const cant = Number(cantidad)
  if (!Number.isInteger(cant) || cant <= 0) {
    return { error: 'Cantidad inválida', status: 400 }
  }

  const { error, status, lote } = await obtenerLoteParaConsumo(client, loteId)
  if (error) {
    return { error, status }
  }
  const antes = lote.cantidad_disponible
  const upd = await client.query(
    `UPDATE inventario_lote
     SET cantidad_disponible = cantidad_disponible - $2
     WHERE id = $1
       AND cantidad_disponible >= $2
     RETURNING cantidad_disponible, producto_id`,
    [loteId, cant],
  )
  if (upd.rowCount === 0) {
    return { error: 'Stock insuficiente en el lote', status: 409 }
  }
  const despues = upd.rows[0].cantidad_disponible
  const productoIdLote = upd.rows[0].producto_id
  if (productoIdLote !== lote.producto_id) {
    return { error: 'Incoherencia producto/lote', status: 409 }
  }

  const mov = await client.query(
    `INSERT INTO inventario_movimiento (
        producto_id, lote_id, tipo, cantidad, cantidad_antes, cantidad_despues,
        motivo, referencia_tipo, referencia_id, usuario_id, notas
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     RETURNING id`,
    [lote.producto_id, loteId, tipo, cant, antes, despues,
      motivo || null, referenciaTipo || null, referenciaId || null,
      usuarioId, notas || null],
  )

  return {
    movimientoId: mov.rows[0].id,
    productoId: lote.producto_id,
    cantidadDisponible: despues,
  }
}

async function registrarAjuste(client, {
  loteId,
  cantidadNueva,
  usuarioId,
  motivo,
}) {
  const motivoTxt = String(motivo || '').trim()
  if (motivoTxt.length < 3) {
    return { error: 'Motivo obligatorio para ajustes', status: 400 }
  }
  const nueva = Number(cantidadNueva)
  if (!Number.isInteger(nueva) || nueva < 0) {
    return { error: 'Cantidad nueva inválida', status: 400 }
  }

  const { error, status, lote } = await obtenerLoteParaConsumo(client, loteId)
  if (error) {
    return { error, status }
  }

  const antes = lote.cantidad_disponible
  if (antes === nueva) {
    return { error: 'La cantidad no cambia', status: 400 }
  }

  const delta = Math.abs(nueva - antes)
  await client.query(
    `UPDATE inventario_lote SET
        cantidad_disponible = $2,
        cantidad_inicial = GREATEST(cantidad_inicial, $2)
     WHERE id = $1`,
    [loteId, nueva],
  )

  const mov = await client.query(
    `INSERT INTO inventario_movimiento (
        producto_id, lote_id, tipo, cantidad, cantidad_antes, cantidad_despues,
        motivo, usuario_id
     ) VALUES ($1,$2,'ajuste',$3,$4,$5,$6,$7)
     RETURNING id`,
    [lote.producto_id, loteId, delta, antes, nueva, motivoTxt, usuarioId],
  )

  return { movimientoId: mov.rows[0].id, cantidadDisponible: nueva }
}

async function consumoVacunaEnTransaccion({
  mascotaId,
  datosVacuna,
  loteId,
  productoId,
  usuarioId,
}) {
  const client = await db.connect()
  try {
    await client.query('BEGIN')

    if (!productoId) {
      await client.query('ROLLBACK')
      return { error: 'inventarioProductoId obligatorio con lote', status: 400 }
    }
    const p = await client.query(
      'SELECT id FROM inventario_producto WHERE id = $1::uuid AND activo = true',
      [productoId],
    )
    if (p.rowCount === 0) {
      await client.query('ROLLBACK')
      return { error: 'Producto no encontrado', status: 404 }
    }

    const salida = await registrarSalidaOConsumo(client, {
      loteId,
      cantidad: 1,
      tipo: 'consumo_vacuna',
      usuarioId,
      motivo: 'Consumo por aplicación de vacuna',
      referenciaTipo: 'vacuna_aplicacion_pendiente',
    })
    if (salida.error) {
      await client.query('ROLLBACK')
      return salida
    }

    if (productoId && salida.productoId !== productoId) {
      await client.query('ROLLBACK')
      return { error: 'El lote no pertenece al producto indicado', status: 409 }
    }

    const ins = await client.query(
      `INSERT INTO vacuna_aplicacion (
          mascota_id, nombre_vacuna, fecha_aplicacion, profesional_id,
          lote, proxima_dosis, observaciones, atencion_id, cita_id,
          registrado_por, inventario_producto_id, inventario_lote_id,
          inventario_movimiento_id
       ) VALUES (
          $1::uuid, $2, $3::date, $4::uuid,
          $5, $6::date, $7, $8::uuid, $9::uuid,
          $10::uuid, $11::uuid, $12::uuid, $13::uuid
       )
       RETURNING id`,
      [
        mascotaId,
        datosVacuna.nombreVacuna,
        datosVacuna.fechaAplicacion,
        datosVacuna.profesionalId,
        datosVacuna.loteTexto || null,
        datosVacuna.proximaDosis || null,
        datosVacuna.observaciones || null,
        datosVacuna.atencionId || null,
        datosVacuna.citaId || null,
        usuarioId,
        salida.productoId,
        loteId,
        salida.movimientoId,
      ],
    )

    await client.query(
      `UPDATE inventario_movimiento SET
          referencia_tipo = 'vacuna_aplicacion',
          referencia_id = $2
       WHERE id = $1`,
      [salida.movimientoId, ins.rows[0].id],
    )

    await client.query('COMMIT')
    return { vacunaId: ins.rows[0].id, movimientoId: salida.movimientoId }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    if (err.code === '23505') {
      return { error: 'Ya existe una aplicación con el mismo nombre y fecha', status: 409 }
    }
    return { error: 'No se pudo completar vacuna e inventario; operación revertida', status: 500 }
  } finally {
    client.release()
  }
}

module.exports = {
  hoyChileIso,
  loteVencido,
  lotesFefo,
  registrarEntrada,
  registrarSalidaOConsumo,
  registrarAjuste,
  consumoVacunaEnTransaccion,
  obtenerLoteParaConsumo,
}