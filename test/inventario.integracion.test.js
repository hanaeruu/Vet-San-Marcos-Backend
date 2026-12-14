const test = require('node:test')
const assert = require('node:assert/strict')
const db = require('../src/config/db')

const IDS = {
  admin: '11111111-1111-4111-8111-111111111111',
  producto: 'cccccccc-cccc-4ccc-8ccc-cccccccccc01',
  lote: 'dddddddd-dddd-4ddd-8ddd-dddddddddd01',
}

const lotes = new Map()

lotes.set(IDS.lote, {
  codigo: 'L-TEST',
  vence: '2099-12-31',
  disponible: 1,
})

function mockQuery(texto, params) {
  const t = String(texto)
  if (t.includes('FOR UPDATE') && t.includes('inventario_lote')) {
    const loteId = params[0]
    const l = lotes.get(loteId)
    if (!l) {
      return { rowCount: 0, rows: [] }
    }
    return {
      rowCount: 1,
      rows: [{
        id: loteId,
        producto_id: IDS.producto,
        codigo_lote: l.codigo,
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
      rows: [{ cantidad_disponible: l.disponible, producto_id: IDS.producto }],
    }
  }
  if (t.includes('INSERT INTO inventario_movimiento')) {
    return { rows: [{ id: 'mov-1' }], rowCount: 1 }
  }
  return { rowCount: 0, rows: [] }
}

db.usarPool({
  query: (sql, p) => Promise.resolve(mockQuery(sql, p)),
  connect: () => Promise.resolve({
    query: (sql, p) => Promise.resolve(mockQuery(sql, p)),
    release() {},
  }),
})

test('rechaza salida con stock insuficiente', async () => {
  const l = lotes.get(IDS.lote)
  l.disponible = 0
  const { registrarSalidaOConsumo } = require('../src/utils/inventarioTransacciones')
  const client = { query: mockQuery }
  const r = await registrarSalidaOConsumo(client, {
    loteId: IDS.lote,
    cantidad: 1,
    tipo: 'salida',
    usuarioId: IDS.admin,
    motivo: 'test',
  })
  assert.equal(r.status, 409)
  l.disponible = 1
})

test('rechaza lote vencido en consumo', async () => {
  const l = lotes.get(IDS.lote)
  l.vence = '2000-01-01'
  l.disponible = 5
  const { registrarSalidaOConsumo } = require('../src/utils/inventarioTransacciones')
  const client = { query: mockQuery }
  const r = await registrarSalidaOConsumo(client, {
    loteId: IDS.lote,
    cantidad: 1,
    tipo: 'salida',
    usuarioId: IDS.admin,
    motivo: 'test',
  })
  assert.equal(r.status, 409)
  l.vence = '2099-12-31'
  l.disponible = 1
})