param(
  [string]$Serial = "emulator-5554",
  [string]$Package = "ru.valaam.android.guide",
  [string]$Activity = "ru.valaam.webapp.MainActivity",
  [string]$DeepLink = "https://valaam.ru/rites/my/?EMAIL=vl.yaroslavtsev@gmail.com%7C7d78cb3ba261cf6efa541e75f271aa17",
  [string]$Adb = "C:\Users\Vladimir\AppData\Local\Android\Sdk\platform-tools\adb.exe",
  [int]$WaitAfterLaunchSec = 8,
  [int]$TimeoutSeconds = 6,
  [string]$LogPath = ".\repro-coldstart-block-$(Get-Date -Format 'yyyyMMdd-HHmmss').log"
)

$ErrorActionPreference = "Continue"

function Log([string]$line) {
  $line | Tee-Object -FilePath $LogPath -Append
}

function Probe([string]$label, [string]$url) {
  $ts = Get-Date -Format "HH:mm:ss.fff"
  $res = curl.exe -s -o NUL -w "http=%{http_code} ip=%{remote_ip} tcp=%{time_connect}s tls=%{time_appconnect}s total=%{time_total}s" --max-time $TimeoutSeconds $url
  Log "[$ts] $label $url -> $res"
  return $res
}

Log "=== Valaam cold-start TLS block repro ==="
Log "Started: $(Get-Date -Format 'yyyy-MM-ddTHH:mm:ssK')"
Log "Device: $Serial | Package: $Package"

try {
  $pubIp = curl.exe -s --max-time 4 "https://api.ipify.org"
  Log "Public IP: $pubIp"
} catch {
  Log "Public IP: unavailable"
}

try {
  $route = Find-NetRoute -RemoteIPAddress "31.177.111.29" -ErrorAction Stop | Select-Object -First 2
  foreach ($r in $route) {
    Log ("Route: ifIndex={0} Interface={1} NextHop={2} Source={3}" -f $r.InterfaceIndex, $r.InterfaceAlias, $r.NextHop, $r.IPAddress)
  }
} catch {}

Log ""
Log "--- BEFORE cold start ---"
$b1 = Probe "BEFORE" "https://dev.valaam.ru/api/rites/types"
$b2 = Probe "BEFORE" "https://app.valaam.ru/api/days/20261210"
if ($b1 -match "http=000" -or $b2 -match "http=000") {
  Log "WARNING: Already blocked before launch! Wait 2-3 minutes and re-run."
}

Log ""
Log "--- Cold start app via deep link ---"
$launchTs = Get-Date -Format "HH:mm:ss.fff"
Log "[$launchTs] am force-stop $Package && am start $DeepLink"
& $Adb -s $Serial shell "am force-stop $Package; am start -n $Package/$Activity -a android.intent.action.VIEW -d '$DeepLink'" | ForEach-Object { Log "  $_" }

Start-Sleep -Seconds $WaitAfterLaunchSec

Log ""
Log "--- AFTER cold start (${WaitAfterLaunchSec}s later) ---"
$a1 = Probe "AFTER" "https://dev.valaam.ru/api/rites/types"
$a2 = Probe "AFTER" "https://app.valaam.ru/api/days/20261210"

if ($a1 -match "http=000") {
  Log ""
  Log "--- Verbose curl trace (dev.valaam.ru) ---"
  (curl.exe -v -o NUL --max-time $TimeoutSeconds "https://dev.valaam.ru/api/rites/types" 2>&1) | ForEach-Object { Log "  $_" }
}

Log ""
Log "--- Emulator chromium console logs (last 40 lines) ---"
(& $Adb -s $Serial logcat -d) |
  Select-String -Pattern "chromium.*CONSOLE" |
  Select-Object -Last 40 |
  ForEach-Object { Log "  $($_.Line)" }

Log ""
Log "Finished: $(Get-Date -Format 'yyyy-MM-ddTHH:mm:ssK')"
Log "Saved to: $LogPath"
