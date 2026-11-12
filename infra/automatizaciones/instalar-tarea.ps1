#Requires -RunAsAdministrator
# Registra el servicio de automatizaciones (packages/automations, D-62) como tarea
# programada que arranca con Windows, igual que Zigbee2MQTT (D-61). Se ejecuta una
# vez, y otra cada vez que cambie este script, en una terminal de administrador:
#
#   powershell -ExecutionPolicy Bypass -File infra\automatizaciones\instalar-tarea.ps1
#
# Las reglas que actúan son las de config/automatizaciones.yaml con enabled: true.
# Tras cambiarlas: Stop-ScheduledTask Automatizaciones; Start-ScheduledTask Automatizaciones.
$ErrorActionPreference = 'Stop'
$taskName = 'Automatizaciones'
$repoDir = (Resolve-Path "$PSScriptRoot\..\..").Path
$serviceDir = "$repoDir\packages\automations"
# Fuera del repositorio: la tarea corre como SYSTEM y el log no se versiona.
$dataDir = "$env:ProgramData\tfm-sri"
$logFile = "$dataDir\automatizaciones.log"

# La ruta de Node se fija ahora: SYSTEM no tiene el PATH del usuario.
$nodePath = (Get-Command node).Source
if (-not (Test-Path "$serviceDir\src\run.ts")) { throw "No está el servicio en $serviceDir" }
New-Item -ItemType Directory -Force $dataDir | Out-Null

# Espera a Mosquitto antes de cada arranque, como el lanzador de Zigbee2MQTT. Si el
# servicio sale con 0 es que no hay reglas activas: reintenta a los 5 min para no
# llenar el log; si se cae, a los 30 s.
$launcher = "$dataDir\arrancar-automatizaciones.cmd"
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
"$nodePath" src\run.ts >> "$logFile" 2>&1
if errorlevel 1 (
  timeout /t 30 /nobreak >nul
) else (
  timeout /t 300 /nobreak >nul
)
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
Write-Host "Tarea «$taskName» registrada y en marcha. Log: $logFile"
