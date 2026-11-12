#Requires -RunAsAdministrator
# Registra Zigbee2MQTT como tarea programada que arranca con Windows, sin iniciar
# sesión, y lo relanza a los 30 s si se cierra (D-61). Se ejecuta una vez, en una
# terminal de administrador:
#
#   powershell -ExecutionPolicy Bypass -File infra\zigbee2mqtt\instalar-tarea.ps1
#
# Antes, cerrar cualquier Zigbee2MQTT abierto a mano: dos a la vez no pueden usar el COM.
$ErrorActionPreference = 'Stop'
$installDir = 'C:\zigbee2mqtt'
$taskName = 'Zigbee2MQTT'

# La ruta de Node se fija ahora: la tarea corre como SYSTEM, que no tiene el PATH del usuario.
$nodePath = (Get-Command node).Source
if (-not (Test-Path "$installDir\index.js")) { throw "No está Zigbee2MQTT en $installDir" }

# Antes de cada arranque espera a que Mosquitto acepte conexiones: tras un reinicio no
# está hasta que Docker Desktop lo levanta, y cada intento fallido de Zigbee2MQTT abre
# una carpeta de log nueva que empuja fuera las anteriores (solo guarda 10). Si
# Zigbee2MQTT se cierra después, vuelve a esperar y lo relanza a los 30 s.
$launcher = "$installDir\arrancar.cmd"
@"
@echo off
cd /d $installDir
:loop
:wait_broker
powershell -NoProfile -Command "try { (New-Object Net.Sockets.TcpClient('127.0.0.1', 1883)).Close() } catch { exit 1 }" >nul 2>&1
if errorlevel 1 (
  timeout /t 10 /nobreak >nul
  goto wait_broker
)
"$nodePath" index.js
timeout /t 30 /nobreak >nul
goto loop
"@ | Set-Content -Encoding ascii $launcher

$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"$launcher`"" -WorkingDirectory $installDir
$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero)

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal `
  -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName $taskName
Write-Host "Tarea «$taskName» registrada y en marcha. Interfaz: http://localhost:8080"
