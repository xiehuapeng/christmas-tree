# Local static server for the Christmas tree page.
# Serves this folder on 127.0.0.1 only. No admin rights needed.
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

$mime = @{
  '.html'  = 'text/html; charset=utf-8'
  '.js'    = 'text/javascript; charset=utf-8'
  '.mjs'   = 'text/javascript; charset=utf-8'
  '.css'   = 'text/css; charset=utf-8'
  '.json'  = 'application/json'
  '.wasm'  = 'application/wasm'
  '.task'  = 'application/octet-stream'
  '.jpg'   = 'image/jpeg'
  '.jpeg'  = 'image/jpeg'
  '.png'   = 'image/png'
  '.woff2' = 'font/woff2'
  '.mp3'   = 'audio/mpeg'
  '.txt'   = 'text/plain; charset=utf-8'
}

$listener = $null
$port = 0
foreach ($p in 8080, 8081, 8082) {
  $l = New-Object System.Net.HttpListener
  $l.Prefixes.Add("http://127.0.0.1:" + $p + "/")
  try {
    $l.Start()
    $listener = $l
    $port = $p
    break
  } catch {
    Write-Host ("Port " + $p + " is busy, trying next...")
    $l.Close()
  }
}

if (-not $listener) {
  Write-Host "Failed to start: ports 8080/8081/8082 are all busy."
  Read-Host "Press Enter to exit"
  exit 1
}

Write-Host ""
Write-Host ("Christmas tree is running at http://127.0.0.1:" + $port + "/")
Write-Host "Opening your browser... (keep this window open; close it when done)"
Start-Process ("http://127.0.0.1:" + $port + "/")

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $req = $ctx.Request
  $res = $ctx.Response
  try {
    $rel = [System.Uri]::UnescapeDataString($req.Url.AbsolutePath).TrimStart('/').Replace('/', '\')
    if ([string]::IsNullOrWhiteSpace($rel)) { $rel = 'index.html' }
    $full = [System.IO.Path]::GetFullPath((Join-Path $root $rel))
    $rootFull = [System.IO.Path]::GetFullPath($root)
    if (-not $full.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase)) {
      $res.StatusCode = 403
    } else {
      if (Test-Path $full -PathType Container) { $full = Join-Path $full 'index.html' }
      if (Test-Path $full -PathType Leaf) {
        $bytes = [System.IO.File]::ReadAllBytes($full)
        $ext = [System.IO.Path]::GetExtension($full).ToLower()
        if ($mime.ContainsKey($ext)) { $res.ContentType = $mime[$ext] } else { $res.ContentType = 'application/octet-stream' }
        $res.ContentLength64 = $bytes.Length
        $res.OutputStream.Write($bytes, 0, $bytes.Length)
      } else {
        $res.StatusCode = 404
      }
    }
  } catch {
    $res.StatusCode = 500
  } finally {
    $res.OutputStream.Close()
  }
}
$listener.Stop()
