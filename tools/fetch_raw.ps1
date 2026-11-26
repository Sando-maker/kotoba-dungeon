# Downloads raw data sources into ../raw (gitignored). Run from anywhere.
$ErrorActionPreference = "Stop"
$raw = Join-Path (Split-Path $PSScriptRoot -Parent) "raw"
New-Item -ItemType Directory -Force $raw | Out-Null
$files = [ordered]@{
  "kanjidic2.xml.gz" = "http://www.edrdg.org/kanjidic/kanjidic2.xml.gz"
  "JMdict_e.gz"      = "http://ftp.edrdg.org/pub/Nihongo/JMdict_e.gz"
}
foreach ($n in 1..5) {
  $files["n$n.csv"] = "https://raw.githubusercontent.com/stephenmk/yomitan-jlpt-vocab/main/original_data/n$n.csv"
}
foreach ($name in $files.Keys) {
  $dest = Join-Path $raw $name
  Write-Host "Fetching $name"
  Invoke-WebRequest -Uri $files[$name] -OutFile $dest -UseBasicParsing
}
Get-ChildItem $raw | Select-Object Name, Length
