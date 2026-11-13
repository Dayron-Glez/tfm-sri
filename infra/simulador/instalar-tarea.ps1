#Requires -RunAsAdministrator
# Registra el simulador en modo híbrido (packages/simulator) como tarea programada
# que arranca con Windows, igual que Zigbee2MQTT (D-61), las automatizaciones (D-62)
# y la ingesta (D-64). Publica solo las instalaciones virtuales de la planta baja
# (origin: simulated, D-28) en el broker de la vivienda, con el tiempo real de
# Open-Meteo; la ingesta las guarda en sri_real como simuladas (D-68). Se ejecuta
# una vez, y otra cada vez que cambie este script, en una terminal de administrador:
#
#   powershell -ExecutionPolicy Bypass -File infra\simulador\instalar-tarea.ps1
$ErrorActionPreference = 'Stop'
$taskName = 'Simulador'
$repoDir = (Resolve-Path "$PSScriptRoot\..\..").Path
$serviceDir = "$repoDir\packages\simulator"
# Fuera del repositorio: la tarea corre como SYSTEM y el log no se versiona.
$dataDir = "$env:ProgramData\tfm-sri"
$logFile = "$dataDir\simulador.log"

# La ruta de Node se fija ahora: SYSTEM no tiene el PATH del usuario.
$nodePath = (Get-Command node).Source
if (-not (Test-Path "$serviceDir\src\cli.ts")) { throw "No está el simulador en $serviceDir" }
New-Item -ItemType Directory -Force $dataDir | Out-Null

# Espera a Mosquitto antes de cada arranque y lo relanza a los 30 s si se cae. El
# edificio por defecto del simulador es el de la vivienda, y --mode hybrid nunca
# publica instalaciones reales (measured).
$launcher = "$dataDir\arrancar-simulador.cmd"
@"
@echo off
cd /d "$serviceDir"
:loop
:wait_broker
powershell -NoProfile -Command "try { (New-Object Net.Sockets.TcpClient('127.0.0.1', 1883)).Close() } catch { exit 1 }" >nul 2>&1
if errorlevel 1 (
  timeout /t 10 /nobreak >nul
  goto wait_broker
)
"$nodePath" src\cli.ts --mode hybrid >> "$logFile" 2>&1
timeout /t 30 /nobreak >nul
goto loop
"@ | Set-Content -Encoding ascii $launcher

$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"$launcher`"" -WorkingDirectory $serviceDir
$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero)

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal `
  -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName $taskName
Write-Host "Tarea «$taskName» registrada y en marcha (modo híbrido). Log: $logFile"
