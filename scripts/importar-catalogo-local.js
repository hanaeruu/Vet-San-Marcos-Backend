/**
 * Importa catálogo Forma A a PostgreSQL local (idempotente).
 * Uso: node --env-file=.env.local scripts/importar-catalogo-local.js
 * Requiere migraciones 08 y 09 aplicadas.
 * Codificación: UTF-8 en JSON y conexión PG.
 */

const path = require('node:path')
const fs = require('node:fs')
const db = require('../src/config/db')
const {
  duracionMinDesdeTexto,
  tipoDesdeCodigo,
  reservableDesdeCodigo,
} = require('../src/utils/catalogoUtil')
const {
  configSemillaPorNombre,
  normalizarNombre,
} = require('../src/utils/catalogoImportUtil')

async function esLocal() {
  const esLoopback = ['127.0.0.1', 'localhost'].includes(
    String(process.env.DB_HOST || '').toLowerCase(),
  )
  return esLoopback && process.env.DB_NAME === 'vet_san_marcos_local'
}

function cargarJson(nombre) {
  const archivo = path.join(__dirname, 'data', nombre)
  if (!fs.existsSync(archivo)) {
    throw new Error(`Falta ${archivo}. Ejecuta scripts/extraer-catalogo-json.js`)
  }
  return JSON.parse(fs.readFileSync(archivo, { encoding: 'utf8' }))
}

async function buscarServicioSemilla(nombreNorm, codigoSemilla) {
  const porNombre = await db.query(
    `SELECT id, codigo FROM servicios
     WHERE lower(btrim(nombre)) = $1
     LIMIT 1`,
    [nombreNorm],
  )
  if (porNombre.rowCount > 0) {
    return porNombre.rows[0]
  }
  const porCodigo = await db.query(
    'SELECT id, codigo FROM servicios WHERE codigo = $1 LIMIT 1',
    [codigoSemilla],
  )
  return porCodigo.rowCount > 0 ? porCodigo.rows[0] : null
}

async function importarServicios(filas) {
  let insertados = 0
  let actualizados = 0
  let omitidos = 0

  for (const fila of filas) {
    const codigoExcel = String(fila.codigo || '').trim()
    if (!codigoExcel) {
      omitidos += 1
      continue
    }
    const nombre = String(fila.nombre || '').normalize('NFC').trim()
    if (nombre.length < 2) {
      omitidos += 1
      continue
    }
    const duracionMin = duracionMinDesdeTexto(fila.duracion)
    const precio = Number(fila.precio)
    if (!Number.isFinite(precio) || precio < 0) {
      omitidos += 1
      continue
    }
    const descripcion = [fila.observaciones, fila.especie]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 500) || null
    const categoria = String(fila.categoria || 'General').normalize('NFC').trim()
    const especie = String(fila.especie || 'Todas').normalize('NFC').trim()
    const tipo = tipoDesdeCodigo(codigoExcel)
    const reservable = reservableDesdeCodigo(codigoExcel)
    const nombreNorm = normalizarNombre(nombre)
    const semilla = configSemillaPorNombre(nombre)

    if (semilla && codigoExcel === 'SV001' && semilla.fusionExcel) {
      const existente = await buscarServicioSemilla(nombreNorm, semilla.codigo)
      if (existente) {
        await db.query(
          `UPDATE servicios SET
              codigo = $2, nombre = $3, categoria = $4, especie = $5,
              descripcion = COALESCE($6, descripcion),
              precio = $7, duracion_min = $8,
              tipo_catalogo = $9, reservable_agenda = $10, activo = true
           WHERE id = $1`,
          [existente.id, 'SV001', nombre, categoria, especie, descripcion,
            precio, duracionMin, tipo, reservable],
        )
        actualizados += 1
        continue
      }
    }

    if (semilla && !semilla.fusionExcel) {
      omitidos += 1
      continue
    }

    const porCodigo = await db.query(
      'SELECT id FROM servicios WHERE codigo = $1 LIMIT 1',
      [codigoExcel],
    )
    if (porCodigo.rowCount > 0) {
      await db.query(
        `UPDATE servicios SET
            nombre = $2, categoria = $3, especie = $4,
            descripcion = $5, precio = $6, duracion_min = $7,
            tipo_catalogo = $8, reservable_agenda = $9, activo = true
         WHERE id = $1`,
        [porCodigo.rows[0].id, nombre, categoria, especie, descripcion,
          precio, duracionMin, tipo, reservable],
      )
      actualizados += 1
      continue
    }

    const porNombre = await db.query(
      'SELECT id FROM servicios WHERE lower(btrim(nombre)) = $1 LIMIT 1',
      [nombreNorm],
    )
    if (porNombre.rowCount > 0) {
      await db.query(
        `UPDATE servicios SET
            codigo = $2, categoria = $3, especie = $4,
            descripcion = $5, precio = $6, duracion_min = $7,
            tipo_catalogo = $8, reservable_agenda = $9
         WHERE id = $1`,
        [porNombre.rows[0].id, codigoExcel, categoria, especie, descripcion,
          precio, duracionMin, tipo, reservable],
      )
      actualizados += 1
      continue
    }

    await db.query(
      `INSERT INTO servicios (
          nombre, descripcion, precio, duracion_min, activo,
          codigo, categoria, especie, tipo_catalogo, reservable_agenda
       ) VALUES ($1,$2,$3,$4,true,$5,$6,$7,$8,$9)`,
      [nombre, descripcion, precio, duracionMin,
        codigoExcel, categoria, especie, tipo, reservable],
    )
    insertados += 1
  }

  return { insertados, actualizados, omitidos }
}

async function importarProductos(filas) {
  let insertados = 0
  let actualizados = 0

  for (const fila of filas) {
    const codigo = String(fila.codigo || '').trim()
    if (!/^ME\d{3}$/.test(codigo)) {
      continue
    }
    const nombre = String(fila.nombre || '').normalize('NFC').trim()
    const categoria = String(fila.categoria || 'Insumos').normalize('NFC').trim()
    const presentacion = String(fila.presentacion || fila.principioActivo || '').normalize('NFC').trim() || null
    const especie = String(fila.especie || '').normalize('NFC').trim() || null
    const precio = Number(fila.precio)
    const precioRef = Number.isFinite(precio) ? precio : null
    const stockMin = Number.isFinite(Number(fila.stock)) && Number(fila.stock) > 0
      ? Math.min(10, Math.floor(Number(fila.stock) * 0.2))
      : 5

    const existente = await db.query(
      'SELECT id FROM inventario_producto WHERE codigo = $1',
      [codigo],
    )
    if (existente.rowCount > 0) {
      await db.query(
        `UPDATE inventario_producto SET
            nombre = $2, categoria = $3, presentacion = $4, especie = $5,
            precio_referencia = $6, stock_minimo = $7, activo = true,
            actualizado_en = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [existente.rows[0].id, nombre, categoria, presentacion, especie,
          precioRef, stockMin],
      )
      actualizados += 1
    } else {
      await db.query(
        `INSERT INTO inventario_producto (
            codigo, nombre, categoria, presentacion, especie,
            precio_referencia, stock_minimo, activo
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,true)`,
        [codigo, nombre, categoria, presentacion, especie, precioRef, stockMin],
      )
      insertados += 1
    }
  }

  return { insertados, actualizados }
}

async function main() {
  if (!(await esLocal())) {
    console.error('Abortado: solo vet_san_marcos_local @ 127.0.0.1')
    process.exit(1)
  }

  const servicios = cargarJson('catalogo-servicios.json')
  const productos = cargarJson('catalogo-productos.json')

  const rServ = await importarServicios(servicios)
  const rProd = await importarProductos(productos)

  console.log('Servicios:', rServ)
  console.log('Productos:', rProd)
  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})