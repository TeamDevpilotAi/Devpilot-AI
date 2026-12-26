param([switch]$Stop,[switch]$NoBrowser)
$ErrorActionPreference='Stop'
cd $PSScriptRoot
function Ready($port){
 $c=New-Object Net.Sockets.TcpClient
 try{$c.Connect('127.0.0.1',$port);return $true}catch{return $false}finally{$c.Dispose()}
}
function ServiceLocal($name,$port,$dir,$exe,$arguments){
 $file="$PSScriptRoot\$name.pid"
 $p=$null
 if(Test-Path $file){
  $idnum,$stamp=Get-Content $file
  $p=Get-Process -Id $idnum -ErrorAction SilentlyContinue
  if(!$p -or $p.Path -ne $exe -or $p.StartTime.Ticks -ne [long]$stamp){$p=$null}
 }
 if($Stop){
  if($p){
   if($name -eq 'mongo'){
    node backend\shutdown-local.cjs
   }else{$p.Kill()}
   if(!$p.WaitForExit(20000)){throw "Could not stop $name"}
   Write-Host "Stopped $name"
  }
  return
 }
 if(!$p){
  if(Ready $port){throw "Port $port already in use"}
  $p=Start-Process $exe -WorkingDirectory "$PSScriptRoot\$dir" -ArgumentList $arguments -WindowStyle Hidden -RedirectStandardOutput "$PSScriptRoot\$name.log" -RedirectStandardError "$PSScriptRoot\$name.err" -PassThru
  @($p.Id,$p.StartTime.Ticks) | Set-Content $file
 }
 for($i=0;$i -lt 60;$i++){
  if($p.HasExited){throw "Check $name.err and $name.log in $PSScriptRoot"}
  if(Ready $port){Write-Host "$name ready";return}
  Start-Sleep -Milliseconds 500
 }
 throw "$name timed out"
}
$node=(Get-Command node.exe).Source
function Database {ServiceLocal mongo 27019 . "$PSScriptRoot\mongod-x64-win32-7.0.24.exe" '--dbpath data --bind_ip 127.0.0.1 --port 27019'}
function Api {ServiceLocal api 5000 backend $node 'src/server-local.js'}
function Web {ServiceLocal web 5173 frontend $node 'node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173 --strictPort'}
if($Stop){Web;Api;Database;exit 0}
Database
Api
Web
$url='http://127.0.0.1:5173'
Invoke-RestMethod "$url/api/health" -TimeoutSec 15 | Out-Null
if(!$NoBrowser){Start-Process $url}
