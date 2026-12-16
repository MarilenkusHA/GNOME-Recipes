$ErrorActionPreference='Stop'
$adb='C:\GnomeHomeTV\sdk\platform-tools\adb.exe'
if(!(Test-Path $adb)){throw 'ADB missing'}
$gh=(Get-Command gh.exe).Source
$d=New-Item -ItemType Directory -Path ("C:\GnomeHomeTV\Chef18-"+[guid]::NewGuid())
$zip="$d\build.zip"
$apk="$d\GNOME-CHEF-18-TEST.apk"
for($i=0;$i -lt 3;$i++){
  & cmd.exe /d /c "gh.exe api repos/MarilenkusHA/GNOME-Recipes/actions/artifacts/16960828434/zip > $zip"
  if($LASTEXITCODE -eq 0 -and (Get-FileHash $zip).Hash -eq '505f94809ceadffcbb2b961677883d5397f83fad9087a4202e97b119e086dfdd'){break}
  if($i -eq 2){throw 'ZIP download or SHA256 failed. Check gh auth status'}
}
Expand-Archive -LiteralPath $zip -DestinationPath $d.FullName
if((Get-FileHash $apk).Hash -ne 'f5061fdb7339ae55369e4efe33ffd32e14d3c50570f2d7c862a2b0c574470375'){throw 'APK SHA256 failed'}
foreach($s in '192.168.31.144:38303','192.168.31.161:35417'){
  Write-Host $s
  & $adb connect $s
  if((& $adb -s $s get-state) -ne 'device'){Write-Warning "Offline $s";continue}
  & $adb -s $s install -r $apk
  if($LASTEXITCODE -ne 0){Write-Warning "Install failed $s";continue}
  & $adb -s $s shell monkey -p home.gnome.chef.review.home -c android.intent.category.LAUNCHER 1
}
