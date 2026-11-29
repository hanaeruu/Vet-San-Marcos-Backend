const ROLES_LECTURA = new Set(['admin', 'recepcion', 'veterinario', 'tecnico'])
const ROLES_ESCRITURA_ENTRADA = new Set(['admin', 'recepcion'])
const ROLES_AJUSTE = new Set(['admin'])
const ROLES_SALIDA = new Set(['admin', 'recepcion', 'veterinario', 'tecnico'])
const ROLES_PRODUCTO_CRUD = new Set(['admin'])

function rolDe(req) {
  return req.usuario?.rol || null
}

function puedeLeerInventario(req) {
  return ROLES_LECTURA.has(rolDe(req))
}

function puedeEntrada(req) {
  return ROLES_ESCRITURA_ENTRADA.has(rolDe(req))
}

function puedeAjuste(req) {
  return ROLES_AJUSTE.has(rolDe(req))
}

function puedeSalida(req) {
  return ROLES_SALIDA.has(rolDe(req))
}

function puedeGestionarProductos(req) {
  return ROLES_PRODUCTO_CRUD.has(rolDe(req))
}

module.exports = {
  puedeLeerInventario,
  puedeEntrada,
  puedeAjuste,
  puedeSalida,
  puedeGestionarProductos,
}