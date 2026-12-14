const ETIQUETA_DIA = {
  0: 'Domingo',
  1: 'Lunes',
  2: 'Martes',
  3: 'Miércoles',
  4: 'Jueves',
  5: 'Viernes',
  6: 'Sábado',
}

function minutosDesdeMedianoche(hora) {
  if (!hora || typeof hora !== 'string') {
    return null
  }
  const texto = hora.trim().slice(0, 5)
  const [h, m] = texto.split(':').map(Number)
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null
  }
  return h * 60 + m
}

function pausasSeSolapan(aInicio, aFin, bInicio, bFin) {
  return aInicio < bFin && bInicio < aFin
}

function validarJornadaClinica({ jornadas, pausas, cierresExcepcionales }) {
  const errores = []

  if (!Array.isArray(jornadas) || jornadas.length === 0) {
    return { ok: false, error: 'jornadas es obligatorio (array)' }
  }

  const porDia = new Map()
  for (const j of jornadas) {
    const dia = Number(j.diaSemana)
    if (!Number.isInteger(dia) || dia < 0 || dia > 6) {
      errores.push('Cada jornada debe indicar diaSemana entre 0 (domingo) y 6 (sábado).')
      continue
    }
    porDia.set(dia, j)

    const activo = j.activo !== false
    const apertura = minutosDesdeMedianoche(j.horaApertura)
    const cierre = minutosDesdeMedianoche(j.horaCierre)

    if (!j.horaApertura || !j.horaCierre) {
      errores.push(`${ETIQUETA_DIA[dia]}: indica apertura y cierre.`)
      continue
    }

    if (activo) {
      if (apertura === null || cierre === null) {
        errores.push(`${ETIQUETA_DIA[dia]}: formato de hora inválido (usa HH:MM).`)
      } else if (cierre <= apertura) {
        errores.push(`${ETIQUETA_DIA[dia]}: la apertura debe ser anterior al cierre.`)
      }
    }
  }

  const listaPausas = Array.isArray(pausas) ? pausas : []
  const pausasPorDia = new Map()

  for (const p of listaPausas) {
    const dia = Number(p.diaSemana)
    const etiqueta = ETIQUETA_DIA[dia] || `Día ${dia}`
    const jornada = porDia.get(dia)

    if (!jornada) {
      errores.push(`${etiqueta}: no hay jornada para asociar el descanso.`)
      continue
    }

    if (jornada.activo === false) {
      errores.push(`${etiqueta}: no se puede colocar descanso en un día cerrado.`)
      continue
    }

    const inicio = minutosDesdeMedianoche(p.horaInicio)
    const fin = minutosDesdeMedianoche(p.horaFin)
    const apertura = minutosDesdeMedianoche(jornada.horaApertura)
    const cierre = minutosDesdeMedianoche(jornada.horaCierre)

    if (inicio === null || fin === null) {
      errores.push(`${etiqueta}: descanso con hora inválida.`)
      continue
    }
    if (fin <= inicio) {
      errores.push(`${etiqueta}: el fin del descanso debe ser posterior al inicio.`)
      continue
    }
    if (inicio < apertura || fin > cierre) {
      errores.push(`${etiqueta}: el descanso debe estar dentro de la jornada.`)
      continue
    }

    const existentes = pausasPorDia.get(dia) || []
    if (existentes.some((e) => pausasSeSolapan(e.inicio, e.fin, inicio, fin))) {
      errores.push(`${etiqueta}: hay descansos que se solapan.`)
    }
    existentes.push({ inicio, fin })
    pausasPorDia.set(dia, existentes)
  }

  const cierres = Array.isArray(cierresExcepcionales) ? cierresExcepcionales : []
  for (const c of cierres) {
    const fecha = (c.fecha || '').trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      errores.push('Cada cierre excepcional debe usar fecha YYYY-MM-DD.')
    }
    if (c.motivo !== undefined && c.motivo !== null && String(c.motivo).length > 200) {
      errores.push(`Motivo demasiado largo para el cierre del ${fecha}.`)
    }
  }

  if (errores.length > 0) {
    return { ok: false, error: errores[0], errores }
  }

  return { ok: true }
}

module.exports = {
  validarJornadaClinica,
  minutosDesdeMedianoche,
  ETIQUETA_DIA,
}