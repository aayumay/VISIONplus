[CmdletBinding()]
param(
  [switch]$DryRun,
  [int]$RetentionDays = 30
)

$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $ScriptDir
$BackendDir = Join-Path $RepoRoot 'backend'
$EnvFile = Join-Path $BackendDir '.env'
$BackupsDir = Join-Path $RepoRoot 'backups'
$Timestamp = Get-Date -Format 'yyyyMMdd_HHmmss'

function Get-DotEnvValue {
  param([string]$Path, [string]$Key)
  if (-not (Test-Path $Path)) { return $null }
  foreach ($line in Get-Content -Path $Path) {
    $trimmed = $line.Trim()
    if ($trimmed -eq '' -or $trimmed.StartsWith('#')) { continue }
    if ($trimmed -match "^$Key\s*=\s*(.*)$") {
      $val = $Matches[1].Trim()
      if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
        $val = $val.Substring(1, $val.Length - 2)
      }
      return $val
    }
  }
  return $null
}

function Strip-PrismaSchemaParam {
  param([string]$Url)
  if (-not $Url) { return $null }
  return ($Url -replace '\?schema=[^&]*&?', '?' -replace '\?$', '' -replace '&$', '')
}

function Mask-DbUrl {
  param([string]$Url)
  if (-not $Url) { return '' }
  return ($Url -replace '://([^:]+):([^@]+)@', '://$1:***@')
}

$RawDatabaseUrl = Get-DotEnvValue -Path $EnvFile -Key 'DATABASE_URL'
if (-not $RawDatabaseUrl) {
  $RawDatabaseUrl = $env:DATABASE_URL
}
$PgDumpUri = Strip-PrismaSchemaParam -Url $RawDatabaseUrl

$UploadDirSetting = Get-DotEnvValue -Path $EnvFile -Key 'UPLOAD_DIR'
if (-not $UploadDirSetting) {
  $UploadDirSetting = if ($env:UPLOAD_DIR) { $env:UPLOAD_DIR } else { './uploads' }
}
if ([System.IO.Path]::IsPathRooted($UploadDirSetting)) {
  $UploadsDir = $UploadDirSetting
} else {
  $UploadsDir = [System.IO.Path]::GetFullPath((Join-Path $BackendDir $UploadDirSetting))
}

$DbBackupFile = Join-Path $BackupsDir "vision_plus_db_$Timestamp.sql"
$UploadsBackupFile = Join-Path $BackupsDir "uploads_$Timestamp.zip"
$PgDatabase = if ($env:PGDATABASE) { $env:PGDATABASE } else { 'vision_plus_db' }

Write-Host "=== Vision+ Optical Automated Backup ==="
Write-Host "Repo Root   : $RepoRoot"
Write-Host "Backups Dir : $BackupsDir"
Write-Host "Uploads Dir : $UploadsDir"
if ($PgDumpUri) {
  Write-Host "DB Target   : $(Mask-DbUrl -Url $PgDumpUri)"
} else {
  Write-Host "DB Target   : PG* fallback (database=$PgDatabase)"
}

$PgDumpCmd = Get-Command pg_dump -ErrorAction SilentlyContinue

if ($DryRun) {
  Write-Host "[DRY-RUN] Would ensure directory exists: $BackupsDir"
  if ($PgDumpCmd) {
    Write-Host "[DRY-RUN] pg_dump found at: $($PgDumpCmd.Source)"
  } else {
    Write-Warning "[DRY-RUN] pg_dump not found in PATH. Install PostgreSQL client tools before running live backup."
  }
  Write-Host "[DRY-RUN] Would export PostgreSQL database to: $DbBackupFile"
  if (Test-Path $UploadsDir) {
    $fileCount = (Get-ChildItem -Path $UploadsDir -Recurse -File -ErrorAction SilentlyContinue).Count
    Write-Host "[DRY-RUN] Would archive $fileCount uploaded file(s) from $UploadsDir to: $UploadsBackupFile"
  } else {
    Write-Host "[DRY-RUN] Uploads directory does not exist yet ($UploadsDir); would skip empty archive or create after first upload."
  }
  if (Test-Path $BackupsDir) {
    $cutoff = (Get-Date).AddDays(-$RetentionDays)
    $expired = Get-ChildItem -Path $BackupsDir -File | Where-Object { $_.LastWriteTime -lt $cutoff }
    Write-Host "[DRY-RUN] Would prune $($expired.Count) backup file(s) older than $RetentionDays days."
  }
  exit 0
}

New-Item -ItemType Directory -Path $BackupsDir -Force | Out-Null

if (-not $PgDumpCmd) {
  throw "pg_dump was not found in PATH. Install PostgreSQL client tools and retry."
}

if ($PgDumpUri) {
  & $PgDumpCmd.Source --dbname="$PgDumpUri" --clean --if-exists --no-owner --no-privileges --file="$DbBackupFile"
} else {
  & $PgDumpCmd.Source --dbname="$PgDatabase" --clean --if-exists --no-owner --no-privileges --file="$DbBackupFile"
}

if ($LASTEXITCODE -ne 0) {
  throw "pg_dump failed with exit code $LASTEXITCODE"
}
Write-Host "Database exported to: $DbBackupFile"

if (Test-Path $UploadsDir) {
  $items = Get-ChildItem -Path $UploadsDir
  if ($items.Count -gt 0) {
    Compress-Archive -Path (Join-Path $UploadsDir '*') -DestinationPath $UploadsBackupFile -Force
    Write-Host "Uploads archived to: $UploadsBackupFile"
  } else {
    Write-Host "Uploads directory is empty; skipped zip creation."
  }
} else {
  Write-Host "Uploads directory not found ($UploadsDir); skipped zip creation."
}

$CutoffDate = (Get-Date).AddDays(-$RetentionDays)
$ExpiredFiles = Get-ChildItem -Path $BackupsDir -File | Where-Object { $_.LastWriteTime -lt $CutoffDate }
foreach ($oldFile in $ExpiredFiles) {
  Remove-Item -Path $oldFile.FullName -Force
  Write-Host "Pruned old backup: $($oldFile.Name)"
}

Write-Host "Backup completed successfully."
