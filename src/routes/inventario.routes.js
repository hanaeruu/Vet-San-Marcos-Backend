const router = require('express').Router()
const { verificarToken } = require('../middleware/verificarToken')
const c = require('../controllers/inventario.controller')

router.get('/inventario/resumen', verificarToken, c.resumenInventario)
router.get('/inventario/alertas', verificarToken, c.alertasInventario)
router.get('/inventario/movimientos', verificarToken, c.listarMovimientos)
router.get('/inventario/productos', verificarToken, c.listarProductos)
router.post('/inventario/productos', verificarToken, c.crearProducto)
router.get('/inventario/productos/:id', verificarToken, c.obtenerProducto)
router.get('/inventario/productos/:id/lotes', verificarToken, c.listarLotesProducto)
router.get('/inventario/productos/:id/lotes-fefo', verificarToken, c.lotesFefoProducto)
router.post('/inventario/movimientos/entrada', verificarToken, c.registrarEntradaHttp)
router.post('/inventario/movimientos/salida', verificarToken, c.registrarSalidaHttp)
router.post('/inventario/movimientos/ajuste', verificarToken, c.registrarAjusteHttp)

module.exports = router