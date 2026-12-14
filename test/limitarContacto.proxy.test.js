'use strict'

const { test, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const http = require('node:http')
const express = require('express')

const { configurarConfianzaProxy } = require('../src/config/confiarProxy')
const {
  limitarContacto,
  reiniciarVentanasContacto,
  MAXIMO_SOLICITUDES,
} = require('../src/middleware/limitarContacto')

function pedir(puerto, ruta, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: puerto,
        path: ruta,
        method: 'POST',
        headers,
      },
      (res) => {
        let cuerpo = ''
        res.on('data', (parte) => {
          cuerpo += parte
        })
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            json: cuerpo ? JSON.parse(cuerpo) : null,
          })
        })
      },
    )

    req.on('error', reject)
    req.end()
  })
}

function crearServidorPrueba(trustProxy) {
  const app = express()
  process.env.TRUST_PROXY = trustProxy
  configurarConfianzaProxy(app)
  app.use(express.json())
  reiniciarVentanasContacto()
  app.post('/contacto', limitarContacto, (req, res) => {
    res.status(200).json({ ip: req.ip })
  })

  return new Promise((resolve) => {
    const servidor = app.listen(0, '127.0.0.1', () => {
      resolve({ app, servidor, puerto: servidor.address().port })
    })
  })
}

beforeEach(() => {
  reiniciarVentanasContacto()
})

test('sin trust proxy no usa X-Forwarded-For falsificado como clave distinta', async () => {
  const { servidor, puerto } = await crearServidorPrueba('false')

  try {
  const ips = []

  for (let i = 0; i < 6; i += 1) {
    const respuesta = await pedir(puerto, '/contacto', {
      'X-Forwarded-For': `198.51.100.${i + 10}`,
    })
    ips.push(respuesta)
  }

  for (let i = 0; i < MAXIMO_SOLICITUDES; i += 1) {
    assert.equal(ips[i].status, 200)
    assert.equal(ips[i].json.ip, '127.0.0.1')
  }

  assert.equal(ips[5].status, 429)
  } finally {
    await new Promise((resolve) => servidor.close(resolve))
  }
})

test('con trust proxy loopback distingue clientes reales detrás de Nginx', async () => {
  const { servidor, puerto } = await crearServidorPrueba('loopback')

  try {
  for (let i = 0; i < MAXIMO_SOLICITUDES; i += 1) {
    const ok = await pedir(puerto, '/contacto', {
      'X-Forwarded-For': '203.0.113.10',
    })
    assert.equal(ok.status, 200)
    assert.equal(ok.json.ip, '203.0.113.10')
  }

  const bloqueoA = await pedir(puerto, '/contacto', {
    'X-Forwarded-For': '203.0.113.10',
  })
  assert.equal(bloqueoA.status, 429)

  const okOtroCliente = await pedir(puerto, '/contacto', {
    'X-Forwarded-For': '203.0.113.20',
  })
  assert.equal(okOtroCliente.status, 200)
  assert.equal(okOtroCliente.json.ip, '203.0.113.20')
  } finally {
    await new Promise((resolve) => servidor.close(resolve))
  }
})