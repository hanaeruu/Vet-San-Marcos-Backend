# Invocación psql.exe sin NativeCommandError por NOTICE en stderr (PowerShell 5.1).

function Join-ProcessArguments {
  param([Parameter(Mandatory)][string[]]$ArgumentTokens)
  $parts = New-Object System.Collections.Generic.List[string]
  foreach ($arg in $ArgumentTokens) {
    if ($null -eq $arg) { continue }
    if ($arg -match '[\s"]') {
      $escaped = '"' + ($arg -replace '\\', '\\\\' -replace '"', '\"') + '"'
      $parts.Add($escaped)
    } else {
      $parts.Add($arg)
    }
  }
  return ($parts -join ' ')
}

function ConvertTo-PsqlScalarText {
  param([AllowNull()][object]$Value)
  if ($null -eq $Value) {
    return ''
  }
  if ($Value -is [System.Array]) {
    $joined = ($Value | ForEach-Object { [string]$_ }) -join ''
    return $joined.Trim()
  }
  return ([string]$Value).Trim()
}

function Get-PsqlBaseArgumentList {
  param(
    [Parameter(Mandatory)][string]$Database,
    [Parameter(Mandatory)][string]$Exe,
    [Parameter(Mandatory)][string]$User,
    [Parameter(Mandatory)][string]$PgHostName,
    [Parameter(Mandatory)][string]$Port
  )
  return @(
    '-U', $User,
    '-h', $PgHostName,
    '-p', $Port,
    '-d', $Database,
    '-w'
  )
}

function Invoke-PsqlRun {
  param(
    [Parameter(Mandatory)][string]$Label,
    [Parameter(Mandatory)][string[]]$ArgumentList,
    [Parameter(Mandatory)][string]$Exe,
    [string]$StdinText = $null,
    [switch]$Scalar
  )

  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $Exe
  $psi.Arguments = Join-ProcessArguments -ArgumentTokens $ArgumentList
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.RedirectStandardInput = ($null -ne $StdinText -and $StdinText.Length -gt 0)

  $proc = New-Object System.Diagnostics.Process
  $proc.StartInfo = $psi

  if (-not $proc.Start()) {
    throw "No se pudo iniciar psql ($Label)."
  }

  if ($psi.RedirectStandardInput) {
    $proc.StandardInput.Write($StdinText)
    $proc.StandardInput.Close()
  }

  $stdout = $proc.StandardOutput.ReadToEnd()
  $stderr = $proc.StandardError.ReadToEnd()
  $proc.WaitForExit() | Out-Null
  $exitCode = $proc.ExitCode

  if ($exitCode -ne 0) {
    $errMsg = $stderr.Trim()
    if ($errMsg.Length -gt 600) {
      $errMsg = $errMsg.Substring(0, 600) + '...'
    }
    throw "psql falló ($Label), código $exitCode. $errMsg"
  }

  if ($stderr -match '\S') {
    Write-Verbose ("psql ({0}) stderr (avisos, no fatal): {1}" -f $Label, $stderr.Trim())
  }

  if ($Scalar) {
    return (ConvertTo-PsqlScalarText $stdout)
  }
  return $stdout
}