param(
    [int]$Port = 8080,
    [string]$BindAddress = "127.0.0.1",
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$SiteRoot = Split-Path -Parent $MyInvocation.MyCommand.Definition
Set-Location -LiteralPath $SiteRoot

$Url = "http://${BindAddress}:${Port}/"
Write-Host "==================================================================" -ForegroundColor DarkYellow
Write-Host "  THE PALEBLOOD CODEX — Offline Bloodborne & Old Hunters Archive" -ForegroundColor Yellow
Write-Host "  Serving root : $SiteRoot" -ForegroundColor Gray
Write-Host "  Local URL    : $Url" -ForegroundColor Cyan
Write-Host "  Direct file  : $(Join-Path $SiteRoot 'index.html')" -ForegroundColor DarkGray
Write-Host "  Press Ctrl+C to stop the server." -ForegroundColor Gray
Write-Host "==================================================================" -ForegroundColor DarkYellow

if (-not $NoBrowser) {
    Start-Job -ScriptBlock {
        param($TargetUrl)
        Start-Sleep -Milliseconds 650
        Start-Process $TargetUrl
    } -ArgumentList $Url | Out-Null
}

$PythonCmd = Get-Command python -ErrorAction SilentlyContinue
if ($null -ne $PythonCmd) {
    & $PythonCmd.Source -m http.server $Port --bind $BindAddress --directory $SiteRoot
    exit $LASTEXITCODE
}

# Pure PowerShell fallback HTTP server (zero external runtime dependencies, zero admin rights needed on localhost)
$Listener = [System.Net.HttpListener]::new()
$Listener.Prefixes.Add("http://localhost:${Port}/")
if ($BindAddress -eq "127.0.0.1") {
    $Listener.Prefixes.Add("http://127.0.0.1:${Port}/")
}
$Listener.Start()

$MimeTypes = @{
    ".html" = "text/html; charset=utf-8"
    ".css"  = "text/css; charset=utf-8"
    ".js"   = "application/javascript; charset=utf-8"
    ".json" = "application/json; charset=utf-8"
    ".svg"  = "image/svg+xml"
    ".png"  = "image/png"
    ".ico"  = "image/x-icon"
    ".md"   = "text/markdown; charset=utf-8"
}

try {
    while ($Listener.IsListening) {
        $Context = $Listener.GetContext()
        $ReqPath = [System.Uri]::UnescapeDataString($Context.Request.Url.AbsolutePath.TrimStart('/'))
        if ([string]::IsNullOrWhiteSpace($ReqPath)) {
            $ReqPath = "index.html"
        }
        $FullPath = [System.IO.Path]::GetFullPath((Join-Path $SiteRoot $ReqPath))
        if (-not $FullPath.StartsWith($SiteRoot, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $FullPath -PathType Leaf)) {
            $Context.Response.StatusCode = 404
            $Bytes = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found")
            $Context.Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
            $Context.Response.Close()
            continue
        }

        $Ext = [System.IO.Path]::GetExtension($FullPath).ToLowerInvariant()
        $Context.Response.ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
        $FileBytes = [System.IO.File]::ReadAllBytes($FullPath)
        $Context.Response.ContentLength64 = $FileBytes.Length
        $Context.Response.StatusCode = 200
        $Context.Response.OutputStream.Write($FileBytes, 0, $FileBytes.Length)
        $Context.Response.Close()
    }
}
finally {
    $Listener.Stop()
    $Listener.Close()
}
