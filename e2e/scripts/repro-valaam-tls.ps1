param(
  [string[]]$Urls = @(
    "https://dev.valaam.ru/api/rites/statuses",
    "https://dev.valaam.ru/api/rites/types",
    "https://dev.valaam.ru/api/rites/typeRestrictions",
    "https://dev.valaam.ru/api/rites/explanations?type=health",
    "https://dev.valaam.ru/api/rites/explanations?type=repose",
    "https://dev.valaam.ru/api/rites/names",
    "https://app.valaam.ru/api/days/20261210"
  ),
  [string]$ServerIp = "31.177.111.29",
  [int]$Rounds = 12,
  [int]$DelaySeconds = 5,
  [int]$TimeoutSeconds = 6,
  [switch]$Burst,
  [switch]$Parallel,
  [switch]$AppColdStart,
  [switch]$WebViewHeaders,
  [string]$LogPath = ".\repro-valaam-tls-$(Get-Date -Format 'yyyyMMdd-HHmmss').log"
)

$ErrorActionPreference = "Continue"

$ExtraCurlArgs = ""
if ($WebViewHeaders) {
  $Parallel = $true
  $ExtraCurlArgs = '-H "Referer: https://app.valaam.ru/" -H "Origin: https://app.valaam.ru" -A "Mozilla/5.0 (Linux; Android 8.0.0; Android SDK built for x86_64 Build/OSR1.180418.026; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/106.0.5249.126 Mobile Safari/537.36"'
  if (-not $AppColdStart) {
    $Urls = @(
      "https://dev.valaam.ru/api/rites/statuses",
      "https://dev.valaam.ru/api/rites/valaamGid?referer1=valaam.prayers.android",
      "https://dev.valaam.ru/api/rites/types",
      "https://dev.valaam.ru/api/rites/typeRestrictions",
      "https://dev.valaam.ru/api/rites/explanations?type=health",
      "https://dev.valaam.ru/api/rites/explanations?type=repose",
      "https://dev.valaam.ru/api/rites/names"
    )
  }
}

if ($AppColdStart) {
  $Parallel = $true
  $Urls = @(
    "https://app.valaam.ru/api/saints",
    "https://app.valaam.ru/api/prayers",
    "https://app.valaam.ru/api/days/calendar",
    "https://app.valaam.ru/api/days/20261210",
    "https://dev.valaam.ru/api/rites/statuses",
    "https://dev.valaam.ru/api/rites/valaamGid?referer1=valaam.prayers.android",
    "https://dev.valaam.ru/api/rites/types",
    "https://dev.valaam.ru/api/rites/typeRestrictions",
    "https://dev.valaam.ru/api/rites/explanations?type=health",
    "https://dev.valaam.ru/api/rites/explanations?type=repose",
    "https://dev.valaam.ru/api/rites/names",
    "https://dev.valaam.ru/api/rites?clientId=prayers-repro000&email=&perPage=50&page=1&order=ASC&orderBy=date&status%5B0%5D=1",
    "https://dev.valaam.ru/api/rites/filter?clientId=prayers-repro000&email=&status%5B0%5D=2"
  )
}

function Log([string]$line) {
  $line | Tee-Object -FilePath $LogPath -Append
}

function Invoke-ParallelCurl([string[]]$targets, [int]$timeoutSec) {
  $procs = @()
  foreach ($u in $targets) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = "curl.exe"
    $psi.Arguments = "-s -o NUL -w `"http=%{http_code} ip=%{remote_ip} tcp=%{time_connect}s tls=%{time_appconnect}s total=%{time_total}s`" --max-time $timeoutSec $ExtraCurlArgs `"$u`""
    $psi.RedirectStandardOutput = $true
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $p = [System.Diagnostics.Process]::Start($psi)
    $procs += [pscustomobject]@{ Url = $u; Proc = $p }
  }
  $results = @()
  foreach ($item in $procs) {
    $item.Proc.WaitForExit()
    $out = $item.Proc.StandardOutput.ReadToEnd().Trim()
    $results += [pscustomobject]@{ Url = $item.Url; Out = $out }
  }
  return $results
}

Log "=== Valaam TLS/443 diagnostic ==="
Log "Started: $(Get-Date -Format 'yyyy-MM-ddTHH:mm:ssK')"
Log "Target IP: $ServerIp | Rounds: $Rounds | Delay: ${DelaySeconds}s | Timeout: ${TimeoutSeconds}s | Burst: $Burst | Parallel: $Parallel | AppColdStart: $AppColdStart | Urls: $($Urls.Count)"
Log ""

Log "--- Active route to $ServerIp ---"
try {
  $route = Find-NetRoute -RemoteIPAddress $ServerIp -ErrorAction Stop | Select-Object -First 2
  foreach ($r in $route) {
    Log ("ifIndex={0} Interface={1} NextHop={2} Source={3}" -f $r.InterfaceIndex, $r.InterfaceAlias, $r.NextHop, $r.IPAddress)
  }
} catch {
  Log "Find-NetRoute failed: $($_.Exception.Message)"
}

Log ""
Log "--- Public IP (best effort) ---"
try {
  $pubIp = curl.exe -s --max-time 4 "https://api.ipify.org"
  Log "Public IP: $pubIp"
} catch {
  Log "Public IP check failed"
}

Log ""
Log "--- DNS ---"
foreach ($h in @("valaam.ru", "dev.valaam.ru", "app.valaam.ru")) {
  try {
    $ips = (Resolve-DnsName $h -Type A -ErrorAction Stop | Where-Object { $_.IPAddress } | Select-Object -ExpandProperty IPAddress) -join ", "
    Log "$h -> $ips"
  } catch {
    Log "$h -> DNS error: $($_.Exception.Message)"
  }
}

Log ""
Log "--- Baseline checks ---"
Log ("example.com: " + (curl.exe -s -o NUL -w "http=%{http_code} ip=%{remote_ip} tcp=%{time_connect}s tls=%{time_appconnect}s total=%{time_total}s" --max-time $TimeoutSeconds "https://example.com/"))
Log ("ya.ru:       " + (curl.exe -s -o NUL -w "http=%{http_code} ip=%{remote_ip} tcp=%{time_connect}s tls=%{time_appconnect}s total=%{time_total}s" --max-time $TimeoutSeconds "https://ya.ru/"))
Log "ICMP ping ${ServerIp}:"
(ping -n 2 -w 2000 $ServerIp) | ForEach-Object { Log "  $_" }

Log ""
Log "--- Probes (tcp=TCP connect, tls=TLS handshake complete) ---"
$capturedVerbose = $false
for ($i = 1; $i -le $Rounds; $i++) {
  $ts = Get-Date -Format "HH:mm:ss"

  if ($Parallel) {
    $batch = Invoke-ParallelCurl -targets $Urls -timeoutSec $TimeoutSeconds
    foreach ($entry in $batch) {
      Log "[$ts] #$i [PAR] $($entry.Url) -> $($entry.Out)"
      if (-not $capturedVerbose -and $entry.Out -match "http=000") {
        $capturedVerbose = $true
        Log ""
        Log "--- First failure verbose trace ($($entry.Url)) ---"
        (curl.exe -v -o NUL --max-time $TimeoutSeconds $entry.Url 2>&1) | ForEach-Object { Log "  $_" }
        Log "--- End verbose trace ---"
        Log ""
      }
    }
  } else {
    $targets = if ($Burst) { $Urls } else { @($Urls[($i - 1) % $Urls.Count]) }
    foreach ($u in $targets) {
      $res = curl.exe -s -o NUL -w "http=%{http_code} ip=%{remote_ip} tcp=%{time_connect}s tls=%{time_appconnect}s total=%{time_total}s" --max-time $TimeoutSeconds $u
      Log "[$ts] #$i $u -> $res"

      if (-not $capturedVerbose -and $res -match "http=000") {
        $capturedVerbose = $true
        Log ""
        Log "--- First failure verbose trace ($u) ---"
        (curl.exe -v -o NUL --max-time $TimeoutSeconds $u 2>&1) | ForEach-Object { Log "  $_" }
        Log "--- End verbose trace ---"
        Log ""
      }
    }
  }

  if ($i -lt $Rounds -and $DelaySeconds -gt 0) {
    Start-Sleep -Seconds $DelaySeconds
  }
}

Log ""
Log "Finished: $(Get-Date -Format 'yyyy-MM-ddTHH:mm:ssK')"
Log "Saved to: $LogPath"
