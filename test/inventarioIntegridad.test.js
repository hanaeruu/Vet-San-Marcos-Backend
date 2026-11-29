const test = require('node:test')
const assert = require('node:assert/strict')
const {
  registrarSalidaOConsumo,
} = require('../src/utils/inventarioTransacciones')

const IDS = {
  productoA: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  productoB: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  lote: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
}

const lotes = new Map([[IDS.lote, { disponible: 2, product_id: IDS.productoA, vence: '2099-12-31' }]])

function mockQuery(texto, params) {
  const t = String(texto)
  if (t.includes('FOR UPDATE') && t.includes('inventario_lote')) {
    const loteId = params[0]
    const l = lotes.get(loteId)
    if (!l) return { rowCount: 0, rows: [] }
    return {
      rowCount: 1,
      rows: [{
        id: loteId,
        producto_id: l.product_id,
        codigo_lote: 'L1',
        fecha_vencimiento: l.vence,
        cantidad_disponible: l.disponible,
        requiere_vencimiento: true,
        activo: true,
      }],
    }
  }
  if (t.includes('cantidad_disponible = cantidad_disponible -')) {
    const loteId = params[0]
    const cant = params[1]
    const l = lotes.get(loteId)
    if (!l || l.disponible < cant) {
      return { rowCount: 0, rows: [] }
    }
    l.disponible -= cant
    return {
      rowCount: 1,
      rows: [{ cantidad_disponible: l.disponible, producto_id: l.product_id }],
    }
  }
  if (t.includes('INSERT INTO inventario_movimiento')) {
    return { rows: [{ id: 'mov-test' }], rowCount: 1 }
  }
  return { rowCount: 0, rows: [] }
}

const client = { query: mockQuery }

test('dos salidas seguidas respetan stock atómico', async () => {
  lotes.get(IDS.lote).disponible = 1
  const r1 = await registrarSalidaOConsumo(client, {
    loteId: IDS.lote,
    cantidad: 1,
    tipo: 'consumo_vacuna',
    usuarioId: IDS.productoA,
    motivo: 't1',
  })
  assert.ok(!r1.error)
  const r2 = await registrarSalidaOConsumo(client, {
    loteId: IDS.lote,
    cantidad: 1,
    tipo: 'consumo_vacuna',
    usuarioId: IDS.productoA,
    motivo: 't2',
  })
  assert.equal(r2.status, 409)
  lotes.get(IDS.lote).disponible = 2
})

test('movimiento usa producto_id del lote', async () => {
  lotes.get(IDS.lote).disponible = 5
  const r = await registrarSalidaOConsumo(client, {
    loteId: IDS.lote,
    cantidad: 1,
    tipo: 'salida',
    usuarioId: IDS.productoA,
    motivo: 'ok',
  })
  assert.equal(r.productoId, IDS.productoA)
})