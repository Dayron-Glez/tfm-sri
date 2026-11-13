#Requires -RunAsAdministrator
# Registra la ingesta de la vivienda (packages/collector) como tarea programada que
# arranca con Windows y escribe en sri_real, igual que Zigbee2MQTT (D-61) y las
# automatizaciones (D-62). Se ejecuta una vez, y otra cada vez que cambie este
# script, en una terminal de administrador:
#
#   powershell -ExecutionPolicy Bypass -File infra\ingesta\instalar-tarea.ps1
#
# Tras cambiar el perfil o los mapas: Stop-ScheduledTask Ingesta, cerrar el node que
# queda y Start-ScheduledTask Ingesta (README).
$ErrorActionPreference = 'Stop'
$taskName = 'Ingesta'
$repoDir = (Resolve-Path "$PSScriptRoot\..\..").Path
$serviceDir = "$repoDir\packages\collector"
# Fuera del repositorio: la tarea corre como SYSTEM y el log no se versiona.
$dataDir = "$env:ProgramData\tfm-sri"
$logFile = "$dataDir\ingesta.log"

# La ruta de Node se fija ahora: SYSTEM no tiene el PATH del usuario.
$nodePath = (Get-Command node).Source
if (-not (Test-Path "$serviceDir\src\ingest.ts")) { throw "No está la ingesta en $serviceDir" }
New-Item -ItemType Directory -Force $dataDir | Out-Null

# Antes de cada arranque espera a Mosquitto (1883) y a TimescaleDB (5432): tras un
# reinicio no están hasta que Docker Desktop los levanta. Si la ingesta se cae, la
# relanza a los 30 s. Solo esta tarea escribe en sri_real (D-11): un backfill nunca.
$launcher = "$dataDir\arrancar-ingesta.cmd"
@"
@echo off
cd /d "$serviceDir"
set PGDATABASE=sri_real
:loop
:wait_services
powershell -NoProfile -Command "try { (New-Object Net.Sockets.TcpClient('127.0.0.1', 1883)).Close(); (New-Object Net.Sockets.TcpClient('127.0.0.1', 5432)).Close() } catch { exit 1 }" >nul 2>&1
if errorlevel 1 (
  timeout /t 10 /nobreak >nul
  goto wait_services
)
"$nodePath" src\ingest.ts --building vivienda-sevilla >> "$logFile" 2>&1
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
Write-Host "Tarea «$taskName» registrada y en marcha (sri_real). Log: $logFile"
