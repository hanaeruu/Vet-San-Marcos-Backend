/**
 * Auditoría de solo lectura — Fase D (no inserta ni borra datos).
 * Uso: node --env-file=.env.local scripts/auditoria-cierre-d-local.js
 */

const db = require('../src/config/db')

const SEMILLAS = [
  'consulta general',
  'vacunación',
  'desparasitación',
  'control de peso',
]

async function main() {
  const host = String(process.env.DB_HOST || '')
  const name = process.env.DB_NAME || ''
  if (name !== 'vet_san_marcos_local' || !['127.0.0.1', 'localhost'].includes(host)) {
    console.error('Solo vet_san_marcos_local @ 127.0.0.1')
    process.exit(1)
  }

  const semillas = await db.query(
    `SELECT id, nombre, codigo
     FROM servicios
     WHERE lower(btrim(nombre)) = ANY($1::text[])
     ORDER BY nombre`,
    [SEMILLAS],
  )
  console.log('Semillas (4 esperadas):', semillas.rowCount)
  semillas.rows.forEach((r) => console.log(`  ${r.codigo} | ${r.nombre} | ${r.id}`))

  const dupCodigo = await db.query(`
    SELECT codigo, COUNT(*)::int AS n
    FROM servicios WHERE codigo IS NOT NULL
    GROUP BY codigo HAVING COUNT(*) > 1
  `)
  console.log('Códigos duplicados:', dupCodigo.rowCount === 0 ? 'ninguno' : dupCodigo.rows)

  const totalServ = await db.query('SELECT COUNT(*)::int AS n FROM servicios')
  const totalProd = await db.query('SELECT COUNT(*)::int AS n FROM inventario_producto WHERE activo = true')
  console.log('Servicios en PG:', totalServ.rows[0].n)
  console.log('Productos activos:', totalProd.rows[0].n)

  const citasFk = await db.query(`
    SELECT COUNT(*)::int AS n FROM citas c
    WHERE NOT EXISTS (SELECT 1 FROM servicios s WHERE s.id = c.servicio_id)
  `)
  console.log('Citas huérfanas de servicio:', citasFk.rows[0].n)

  const vacSinInv = await db.query(`
    SELECT COUNT(*)::int AS n FROM vacuna_aplicacion
    WHERE inventario_movimiento_id IS NULL
  `)
  const vacConInv = await db.query(`
    SELECT COUNT(*)::int AS n FROM vacuna_aplicacion
    WHERE inventario_movimiento_id IS NOT NULL
  `)
  console.log('Vacunas sin inventario:', vacSinInv.rows[0].n)
  console.log('Vacunas con consumo inventario:', vacConInv.rows[0].n)

  const incoherente = await db.query(`
    SELECT COUNT(*)::int AS n FROM inventario_movimiento m
    JOIN inventario_lote l ON l.id = m.lote_id
    WHERE m.producto_id <> l.producto_id
  `)
  console.log('Movimientos lote/producto incoherentes:', incoherente.rows[0].n)

  const negativo = await db.query(`
    SELECT COUNT(*)::int AS n FROM inventario_lote WHERE cantidad_disponible < 0
  `)
  console.log('Lotes con stock negativo:', negativo.rows[0].n)

  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})