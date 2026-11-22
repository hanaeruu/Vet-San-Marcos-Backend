function siFaltaPermiso(error, res) {
  if (error?.code !== '42501') {
    return false
  }

  console.error('Permiso SQL insuficiente')
  res.status(500).json({
    error: 'La base de datos todavía no permite esta operación',
  })
  return true
}

module.exports = { siFaltaPermiso }
