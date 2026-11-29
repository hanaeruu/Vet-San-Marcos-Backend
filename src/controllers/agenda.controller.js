const db = require('../config/db')
const { calcularFranjasDisponibles } = require('../utils/disponibilidadCitas')
const { instanteDesdeFechaHoraLocal } = require('../utils/zonaSantiago')
const { validarJornadaClinica } = require('../utils/validarJornadaClinica')

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function leerConfigAgenda() {
  try {
    const [jornadas, pausas, cierres] = await Promise.all([
      db.query(
        'SELECT dia_semana, hora_apertura::text, hora_cierre::text, activo FROM agenda_jornada_clinica ORDER BY dia_semana',
      ),
      db.query(
        'SELECT dia_semana, hora_inicio::text AS hora_inicio, hora_fin::text AS hora_fin FROM agenda_pausa_clinica',
      ),
      db.query(
        'SELECT fecha::text AS fecha, motivo FROM agenda_cierre_excepcional ORDER BY fecha',
      ),
    ])
    return {
      jornadas: jornadas.rows,
      pausas: pausas.rows,
      cierres: cierres.rows,
      cierreHoy: cierres.rows.some((c) => c.fecha === new Date().toISOString().slice(0, 10)),
    }
  } catch (error) {
    if (error.code === '42P01') {
      return { jornadas: [], pausas: [], cierres: [], cierreHoy: false, sinMigracion: true }
    }
    throw error
  }
}

async function listarDisponibilidad(req, res) {
  const fecha = typeof req.query.fecha === 'string' ? req.query.fecha.trim() : ''
  const servicioId = req.query.servicioId
  const veterinarioId = req.query.veterinarioId

  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    return res.status(400).json({ error: 'fecha debe ser YYYY-MM-DD' })
  }
  if (!UUID.test(servicioId)) {
    return res.status(400).json({ error: 'servicioId inválido' })
  }
  if (veterinarioId !== undefined && veterinarioId !== '' && !UUID.test(veterinarioId)) {
    return res.status(400).json({ error: 'veterinarioId inválido' })
  }

  try {
    const servicio = await db.query(
      'SELECT id, duracion_min, activo FROM servicios WHERE id = $1::uuid',
      [servicioId],
    )
    if (servicio.rowCount === 0 || !servicio.rows[0].activo) {
      return res.status(404).json({ error: 'Servicio no encontrado o inactivo' })
    }

    const config = await leerConfigAgenda()
    if (config.sinMigracion) {
      return res.status(503).json({
        error: 'La agenda no está configurada en la base de datos',
        codigo: 'AGENDA_SIN_MIGRACION',
      })
    }

    let jornadasVet = []
    let ausencias = []
    if (veterinarioId) {
      try {
        const [jv, au] = await Promise.all([
          db.query(
            `SELECT veterinario_id, dia_semana, hora_apertura::text, hora_cierre::text
             FROM agenda_jornada_veterinario WHERE veterinario_id = $1::uuid`,
            [veterinarioId],
          ),
          db.query(
            `SELECT veterinario_id, inicio, fin FROM agenda_ausencia_veterinario
             WHERE veterinario_id = $1::uuid`,
            [veterinarioId],
          ),
        ])
        jornadasVet = jv.rows
        ausencias = au.rows
      } catch (error) {
        if (error.code !== '42P01') {
          throw error
        }
      }
    }

    const inicioDia = instanteDesdeFechaHoraLocal(fecha, '00:00')
    const finDia = instanteDesdeFechaHoraLocal(fecha, '23:59')
    if (!inicioDia || !finDia) {
      return res.status(400).json({ error: 'Fecha no válida en zona America/Santiago' })
    }

    const citas = await db.query(
      `SELECT c.fecha_hora AS "fechaHora", c.veterinario_id AS "veterinarioId", s.duracion_min AS "duracionMin"
       FROM citas c
       JOIN servicios s ON s.id = c.servicio_id
       WHERE c.estado IN ('pendiente', 'confirmada')
         AND c.fecha_hora >= $1::timestamptz AND c.fecha_hora < ($2::timestamptz + interval '1 day')
      `,
      [inicioDia.toISOString(), inicioDia.toISOString()],
    )

    const cierreEx = await db.query(
      'SELECT 1 FROM agenda_cierre_excepcional WHERE fecha = $1::date',
      [fecha],
    ).catch(() => ({ rowCount: 0 }))

    const resultado = calcularFranjasDisponibles({
      fechaLocal: fecha,
      duracionMin: servicio.rows[0].duracion_min,
      jornadasClinica: config.jornadas,
      pausas: config.pausas,
      cierreExcepcional: cierreEx.rowCount > 0,
      jornadasVet,
      ausencias,
      citasOcupadas: citas.rows,
      veterinarioId: veterinarioId || null,
    })

    const cuerpo = {
      fecha,
      servicioId,
      veterinarioId: veterinarioId || null,
      duracionMin: servicio.rows[0].duracion_min,
      franjas: resultado.franjas,
      mensaje: resultado.mensaje,
      zonaHoraria: 'America/Santiago',
    }
    return res.status(200).json(cuerpo)
  } catch (error) {
    console.error('disponibilidad:', error.code || error.message)
    return res.status(500).json({ error: 'No se pudo calcular la disponibilidad' })
  }
}

async function obtenerJornadaClinica(req, res) {
  try {
    const config = await leerConfigAgenda()
    if (config.sinMigracion) {
      return res.status(503).json({ codigo: 'AGENDA_SIN_MIGRACION', jornadas: [] })
    }
    return res.status(200).json({
      jornadas: config.jornadas,
      pausas: config.pausas,
      cierresExcepcionales: config.cierres || [],
      zonaHoraria: 'America/Santiago',
    })
  } catch (error) {
    console.error('jornada get:', error.message)
    return res.status(500).json({ error: 'No se pudo leer la jornada' })
  }
}

async function guardarJornadaClinica(req, res) {
  if (req.usuario?.rol !== 'admin') {
    return res.status(403).json({ error: 'Solo administración configura la jornada' })
  }

  const { jornadas, pausas, cierresExcepcionales } = req.body || {}
  const validacion = validarJornadaClinica({ jornadas, pausas, cierresExcepcionales })
  if (!validacion.ok) {
    return res.status(400).json({
      error: validacion.error,
      errores: validacion.errores,
    })
  }

  let conexion
  try {
    conexion = await db.connect()
    await conexion.query('BEGIN')
    await conexion.query('DELETE FROM agenda_pausa_clinica')
    await conexion.query('DELETE FROM agenda_jornada_clinica')
    await conexion.query('DELETE FROM agenda_cierre_excepcional')

    for (const j of jornadas) {
      await conexion.query(
        `INSERT INTO agenda_jornada_clinica (dia_semana, hora_apertura, hora_cierre, activo)
         VALUES ($1, $2::time, $3::time, COALESCE($4, true))`,
        [j.diaSemana, j.horaApertura, j.horaCierre, j.activo],
      )
    }

    if (Array.isArray(pausas)) {
      for (const p of pausas) {
        await conexion.query(
          `INSERT INTO agenda_pausa_clinica (dia_semana, hora_inicio, hora_fin)
           VALUES ($1, $2::time, $3::time)`,
          [p.diaSemana, p.horaInicio, p.horaFin],
        )
      }
    }

    if (Array.isArray(cierresExcepcionales)) {
      for (const c of cierresExcepcionales) {
        await conexion.query(
          `INSERT INTO agenda_cierre_excepcional (fecha, motivo)
           VALUES ($1::date, $2::text)`,
          [c.fecha, c.motivo ? String(c.motivo).trim() : null],
        )
      }
    }

    await conexion.query('COMMIT')
    return res.status(200).json({ ok: true, jornadas: jornadas.length, zonaHoraria: 'America/Santiago' })
  } catch (error) {
    if (conexion) {
      await conexion.query('ROLLBACK').catch(() => {})
    }
    if (error.code === '42P01') {
      return res.status(503).json({
        error: 'Ejecute la migración 04-agenda-horarios.sql antes de configurar',
        codigo: 'AGENDA_SIN_MIGRACION',
      })
    }
    console.error('jornada put:', error.message)
    return res.status(500).json({ error: 'No se guardó la jornada' })
  } finally {
    if (conexion) {
      conexion.release()
    }
  }
}

module.exports = {
  listarDisponibilidad,
  obtenerJornadaClinica,
  guardarJornadaClinica,
}