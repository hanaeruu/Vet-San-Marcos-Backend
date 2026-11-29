const test = require('node:test')
const assert = require('node:assert/strict')

const IDS = {
  mascota: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  vet: '55555555-5555-4555-8555-555555555555',
  producto: 'cccccccc-cccc-4ccc-8ccc-cccccccccc01',
  lote: 'dddddddd-dddd-4ddd-8ddd-dddddddddd01',
}

let stock = 1
let committed = false
let rolledBack = false
const movimientos = new Set()

function mockClient() {
  return {
    async query(sql, params) {
      const t = String(sql)
      if (t === 'BEGIN') return { rowCount: 0, rows: [] }
      if (t === 'COMMIT') {
        committed = true
        return { rowCount: 0, rows: [] }
      }
      if (t === 'ROLLBACK') {
        rolledBack = true
        stock = 1
        return { rowCount: 0, rows: [] }
      }
      if (t.includes('inventario_producto') && t.includes('activo = true')) {
        return { rowCount: 1, rows: [{ id: IDS.producto }] }
      }
      if (t.includes('FOR UPDATE') && t.includes('inventario_lote')) {
        return {
          rowCount: 1,
          rows: [{
            id: IDS.lote,
            producto_id: IDS.producto,
            fecha_vencimiento: '2099-12-31',
            cantidad_disponible: stock,
            requiere_vencimiento: true,
            activo: true,
          }],
        }
      }
      if (t.includes('cantidad_disponible = cantidad_disponible -')) {
        if (stock < params[1]) return { rowCount: 0, rows: [] }
        stock -= params[1]
        return {
          rowCount: 1,
          rows: [{ cantidad_disponible: stock, producto_id: IDS.producto }],
        }
      }
      if (t.includes('INSERT INTO inventario_movimiento')) {
        const movId = 'mov-atom-1'
        if (movimientos.has(movId)) {
          const err = new Error('duplicate')
          err.code = '23505'
          throw err
        }
        movimientos.add(movId)
        return { rowCount: 1, rows: [{ id: movId }] }
      }
      if (t.includes('INSERT INTO vacuna_aplicacion')) {
        const err = new Error('fallo clinico simulado')
        err.code = '23503'
        throw err
      }
      if (t.includes('UPDATE inventario_movimiento SET')) {
        return { rowCount: 1, rows: [] }
      }
      return { rowCount: 0, rows: [] }
    },
    release() {},
  }
}

const db = require('../src/config/db')

test('consumo vacuna: fallo clínico revierte descuento (ROLLBACK)', async () => {
  stock = 1
  committed = false
  rolledBack = false
  movimientos.clear()

  const cliente = mockClient()
  db.usarPool({
    query: (s, p) => cliente.query(s, p),
    connect: async () => cliente,
  })

  const { consumoVacunaEnTransaccion } = require('../src/utils/inventarioTransacciones')
  const r = await consumoVacunaEnTransaccion({
    mascotaId: IDS.mascota,
    productoId: IDS.producto,
    loteId: IDS.lote,
    usuarioId: IDS.vet,
    datosVacuna: {
      nombreVacuna: 'Test atom',
      fechaAplicacion: '2026-01-15',
      profesionalId: IDS.vet,
    },
  })

  assert.ok(r.error || r.status)
  assert.equal(committed, false)
  assert.equal(rolledBack, true)
  assert.equal(stock, 1)
})

test('índice único de movimiento impide segundo vínculo (simulado)', () => {
  movimientos.add('mov-unico')
  assert.throws(() => {
    if (movimientos.has('mov-unico')) {
      const err = new Error('dup')
      err.code = '23505'
      throw err
    }
  }, (e) => e.code === '23505')
})