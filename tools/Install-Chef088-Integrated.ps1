[CmdletBinding()]
param([ValidateRange(0,65535)][int]$Port=0)
$ErrorActionPreference='Stop'
$adb='C:\GnomeHomeTV\sdk\platform-tools\adb.exe'
$ip='192.168.31.144'
$package='home.gnome.chef.review.home'
$run='49192566676'
$id='16709605040'
$expected='54d680cfd605783c79662492fc6d14c31a3c317e240eacc7b6a81faa3ff1633c'
$repo='MarilenkusHA/GNOME-Recipes'
$web="https://github.com/$repo/actions/runs/$run/artifacts/$id"
$work=Join-Path (Split-Path (Split-Path (Split-Path $adb))) ("Chef088-"+[guid]::NewGuid())
New-Item -ItemType Directory -Path $work | Out-Null
$zip=Join-Path $work 'review.zip'
if(!(Test-Path -LiteralPath $adb)){throw "ADB missing: $adb"}
function Test-ChefArchive([string]$Path) {
    if(!(Test-Path -LiteralPath $Path)){return $false}
    try {return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash -eq $expected}
    catch {return $false}
}
try {
    if(Get-Command gh.exe -ErrorAction SilentlyContinue) {
        Push-Location $work
        try {
            # Preserve binary bytes on Windows PowerShell 5.1.
            & cmd.exe /d /c "gh.exe api repos/$repo/actions/artifacts/$id/zip > review.zip"
        } finally {Pop-Location}
    }
    if(!(Test-ChefArchive $zip)){
        $folder=(New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path
        if(!$folder){$folder=Join-Path $HOME 'Downloads'}
        $until=(Get-Date).AddMinutes(6)
        $opened=$false
        do {
            $files=Get-ChildItem -LiteralPath $folder -Filter 'GNOME-CHEF-0.1.88-integrated-review*.zip' -File | Sort-Object LastWriteTime -Descending
            foreach($file in $files){
                if(Test-ChefArchive $file.FullName){
                    Copy-Item -LiteralPath $file.FullName -Destination $zip -Force
                    break
                }
            }
            if(Test-ChefArchive $zip){break}
            if(!$opened){
                Write-Host "Sign in to GitHub in your browser if asked. Save the ZIP to $folder"
                Start-Process $web
                $opened=$true
            }
            Start-Sleep -Seconds 3
        } while((Get-Date) -lt $until)
    }
    if(!(Test-ChefArchive $zip)){throw 'Missing download or SHA-256 mismatch.'}
    Expand-Archive -LiteralPath $zip -DestinationPath $work
    $apk=Join-Path $work 'app-review.apk'
    if(!(Test-Path -LiteralPath $apk)){throw 'Missing review APK.'}
    if((Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash -ne '9f3542a3813105892ad665e3db3d143bb1e8181414b3cebd012227fcba1daf7d'){throw 'APK SHA-256 mismatch.'}
    $build=Join-Path (Split-Path (Split-Path $adb)) 'build-tools'
    $aapt=Get-ChildItem $build -Recurse -Filter aapt.exe -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
    if($aapt){
        $info=& $aapt.FullName dump badging $apk
        if($LASTEXITCODE -ne 0){throw "aapt could not read the verified APK at $apk"}
        if(!($info -match "^package: name='home\.gnome\.chef\.review\.home' versionCode='89' versionName='0.1.88-review'")){throw 'Wrong package.'}
    }
    Write-Host "ZIP and APK verification passed."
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
    if(!($installed -match '^package:')){throw 'Review package missing.'}
    $launch=& $adb -s $serial shell am start -W -n "$package/home.gnome.chef.MainActivity"
    if($LASTEXITCODE -ne 0 -or !($launch -match 'Status: ok')){throw 'Launch failed.'}
    Write-Host "Installed $package on $serial"
} finally {Remove-Item -LiteralPath $work -Recurse -Force}
