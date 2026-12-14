
const ventanas = new Map()

const DURACION_VENTANA = 15 * 60 * 1000
const MAXIMO_SOLICITUDES = 5

/**
 * Clave de ventana para el limitador. Usa req.ip, que respeta trust proxy
 * solo cuando Express fue configurado en src/config/confiarProxy.js.
 */
function claveIpCliente(req) {
  return req.ip || req.socket?.remoteAddress || 'desconocida'
}

function reiniciarVentanasContacto() {
  ventanas.clear()
}

function limitarContacto(req, res, next) {
  const ahora = Date.now()
  const ip = claveIpCliente(req)

  for (const [clave, ventana] of ventanas.entries()) {
    if (ahora >= ventana.fin) {
      ventanas.delete(clave)
    }
  }

  let ventana = ventanas.get(ip)

  if (!ventana || ahora >= ventana.fin) {
    ventana = {
      cantidad: 0,
      fin: ahora + DURACION_VENTANA,
    }

    ventanas.set(ip, ventana)
  }

  if (ventana.cantidad >= MAXIMO_SOLICITUDES) {
    const segundos = Math.ceil((ventana.fin - ahora) / 1000)

    res.set('Retry-After', String(segundos))

    return res.status(429).json({
      error: 'Has enviado demasiados mensajes. Inténtalo más tarde.',
    })
  }

  ventana.cantidad += 1

  return next()
}

module.exports = {
  limitarContacto,
  claveIpCliente,
  reiniciarVentanasContacto,
  MAXIMO_SOLICITUDES,
}