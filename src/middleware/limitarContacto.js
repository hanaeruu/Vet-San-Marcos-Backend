
const ventanas = new Map()

const DURACION_VENTANA = 15 * 60 * 1000
const MAXIMO_SOLICITUDES = 5

function limitarContacto(req, res, next) {
  const ahora = Date.now()
  const ip = req.ip || req.socket.remoteAddress || 'desconocida'

  // Eliminar ventanas vencidas.
  for (const [clave, ventana] of ventanas.entries()) {
    if (ahora >= ventana.fin) {
      ventanas.delete(clave)
    }
  }

  let ventana = ventanas.get(ip)

  if (!ventana || ahora >= ventana.fin) {
    ventana = {
      cantidad: 0,
      fin: ahora + DURACION_VENTANA
    }

    ventanas.set(ip, ventana)
  }

  if (ventana.cantidad >= MAXIMO_SOLICITUDES) {
    const segundos = Math.ceil((ventana.fin - ahora) / 1000)

    res.set('Retry-After', String(segundos))

    return res.status(429).json({
      error: 'Has enviado demasiados mensajes. Inténtalo más tarde.'
    })
  }

  ventana.cantidad += 1

  return next()
}

module.exports = { limitarContacto }
