[CmdletBinding()]
param([ValidateRange(0,65535)][int]$Port=0)
$ErrorActionPreference='Stop'
$adb='C:\GnomeHomeTV\sdk\platform-tools\adb.exe'
$ip='192.168.31.144'
$package='home.gnome.chef.review.home'
$run='49081063050'
$id='16662880015'
$expected='978cf1a7029a4faac84cc1b832fbd15d999b3a388e3f4e24686c993c09ca5ec0'
$repo='MarilenkusHA/GNOME-Recipes'
$web="https://github.com/$repo/actions/runs/$run/artifacts/$id"
$work=Join-Path (Split-Path (Split-Path (Split-Path $adb))) ("Chef087-"+[guid]::NewGuid())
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
            $files=Get-ChildItem -LiteralPath $folder -Filter 'GNOME-CHEF-0.1.87-recipe-ui-review*.zip' -File | Sort-Object LastWriteTime -Descending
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
    if((Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash -ne '89c2ddeb8f8e4ffa2311f006153c432387e68e75a01dc429b0e6f596f3ec4096'){throw 'APK SHA-256 mismatch.'}
    $build=Join-Path (Split-Path (Split-Path $adb)) 'build-tools'
    $aapt=Get-ChildItem $build -Recurse -Filter aapt.exe -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
    if($aapt){
        $info=& $aapt.FullName dump badging $apk
        if($LASTEXITCODE -ne 0){throw "aapt could not read the verified APK at $apk"}
        if(!($info -match "^package: name='home\.gnome\.chef\.review\.home'")){throw 'Wrong package.'}
    }
    & $adb start-server
    function Find-ChefTablet {
        foreach($line in (& $adb devices)){
            if($line -match '^192\.168\.31\.144:(\d+)\s+device\s*$'){return "$ip`:$($Matches[1])"}
        }
    }
    $serial=Find-ChefTablet
    if(!$serial){
        $candidates=@()
        if($Port){$candidates+=$Port}
        foreach($line in (& $adb mdns services)){
            if($line -match '_adb-tls-connect\._tcp.*192\.168\.31\.144:(\d+)'){$candidates+=[int]$Matches[1]}
        }
        $candidates+=38303
        foreach($p in ($candidates | Select-Object -Unique)){
            & $adb connect "$ip`:$p"
            $serial=Find-ChefTablet
            if($serial){break}
        }
    }
    if(!$serial){
        $p=[int](Read-Host 'Current Wireless debugging IP port (not pairing port)')
        if($p -lt 1 -or $p -gt 65535){throw 'Invalid port.'}
        & $adb connect "$ip`:$p"
        $serial=Find-ChefTablet
    }
    if(!$serial){throw 'Tablet unavailable. Check Wireless debugging and pairing.'}
    & $adb -s $serial install -r $apk
    if($LASTEXITCODE -ne 0){throw 'Install failed. No uninstall attempted.'}
    $installed=& $adb -s $serial shell pm path $package
    if(!($installed -match '^package:')){throw 'Review package missing.'}
    $launch=& $adb -s $serial shell am start -W -n "$package/home.gnome.chef.MainActivity"
    if($LASTEXITCODE -ne 0 -or !($launch -match 'Status: ok')){throw 'Launch failed.'}
    Write-Host "Installed $package on $serial"
} finally {Remove-Item -LiteralPath $work -Recurse -Force}
