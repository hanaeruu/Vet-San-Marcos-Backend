/**
 * Configura `trust proxy` de Express según TRUST_PROXY.
 * No confiar encabezados X-Forwarded-* salvo desde proxies de confianza.
 */

function configurarConfianzaProxy(app, env = process.env) {
  const valor = String(env.TRUST_PROXY ?? 'false').trim().toLowerCase()

  if (!valor || valor === 'false' || valor === '0') {
    app.set('trust proxy', false)
    return 'false'
  }

  if (valor === 'loopback' || valor === '1' || valor === 'true') {
    app.set('trust proxy', 'loopback')
    return 'loopback'
  }

  const saltos = Number(valor)
  if (Number.isInteger(saltos) && saltos >= 1 && saltos <= 5) {
    app.set('trust proxy', saltos)
    return String(saltos)
  }

  throw new Error('TRUST_PROXY debe ser false, loopback o un número de saltos entre 1 y 5')
}

module.exports = { configurarConfianzaProxy }