[CmdletBinding()]
param([ValidateRange(0,65535)][int]$Port=0)
$ErrorActionPreference='Stop'
$adb='C:\GnomeHomeTV\sdk\platform-tools\adb.exe'
$ip='192.168.31.144'
$package='home.gnome.chef.review.home'
$url='https://github.com/MarilenkusHA/GNOME-Recipes/releases/download/gnome-chef-88/GNOME-CHEF.apk'
$expected='0e4bcda2721c2a2eb638620ff2d1e45e53a44b3fd4b75f534ed5b222cd177830'
if(!(Test-Path -LiteralPath $adb)){throw "ADB missing: $adb"}
$work=Join-Path (Split-Path (Split-Path (Split-Path $adb))) ("Chef087-"+[guid]::NewGuid())
New-Item -ItemType Directory -Path $work | Out-Null
try {
    $apk=Join-Path $work 'GNOME-CHEF.apk'
    $ProgressPreference='SilentlyContinue'
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $apk
    if((Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash -ne $expected){throw 'APK SHA-256 mismatch.'}
    $build=Join-Path (Split-Path (Split-Path $adb)) 'build-tools'
    $aapt=Get-ChildItem $build -Recurse -Filter aapt.exe -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
    if($aapt){
        $info=& $aapt.FullName dump badging $apk
        if($LASTEXITCODE -ne 0){throw "aapt could not read the verified APK at $apk"}
        if(!($info -match "^package: name='home\.gnome\.chef\.review\.home' versionCode='88' versionName='0\.1\.87'")){throw 'Wrong package.'}
    }
    Write-Host "Stable APK verification passed."
    & $adb start-server
    function Find-ChefPhone {
        foreach($line in (& $adb devices)){
            if($line -match '^192\.168\.31\.144:(\d+)\s+device\s*$'){return "$ip`:$($Matches[1])"}
        }
    }
    $serial=Find-ChefPhone
    if(!$serial){
        $candidates=@()
        if($Port){$candidates+=$Port}
        foreach($line in (& $adb mdns services)){
            if($line -match '_adb-tls-connect\._tcp.*192\.168\.31\.144:(\d+)'){$candidates+=[int]$Matches[1]}
        }
        $candidates+=38303
        foreach($p in ($candidates | Select-Object -Unique)){
            & $adb connect "$ip`:$p"
            $serial=Find-ChefPhone
            if($serial){break}
        }
    }
    if(!$serial){
        $p=[int](Read-Host 'Current Wireless debugging IP port (not pairing port)')
        if($p -lt 1 -or $p -gt 65535){throw 'Invalid port.'}
        & $adb connect "$ip`:$p"
        $serial=Find-ChefPhone
    }
    if(!$serial){throw 'Phone unavailable. Check Wireless debugging and pairing.'}
    & $adb -s $serial install -r $apk
    if($LASTEXITCODE -ne 0){throw 'Install failed. No uninstall attempted.'}
    $installed=& $adb -s $serial shell pm path $package
    if(!($installed -match '^package:')){throw 'Package missing.'}
    $details=& $adb -s $serial shell dumpsys package $package
    if(!($details -match '^\s*versionName=0\.1\.87\s*$')){throw 'Stable version not confirmed.'}
    $launch=& $adb -s $serial shell am start -W -n "$package/home.gnome.chef.MainActivity"
    if($LASTEXITCODE -ne 0 -or !($launch -match 'Status: ok')){throw 'Launch failed.'}
    Write-Host "Installed $package on $serial"
} finally {Remove-Item -LiteralPath $work -Recurse -Force}
