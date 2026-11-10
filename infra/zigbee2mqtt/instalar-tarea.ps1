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

# Bucle de relanzado: si Zigbee2MQTT se cierra (por ejemplo, porque Mosquitto aún no
# ha arrancado tras un reinicio), vuelve a intentarlo a los 30 s.
$launcher = "$installDir\arrancar.cmd"
@"
@echo off
cd /d $installDir
:loop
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
