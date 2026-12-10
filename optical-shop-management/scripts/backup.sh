#!/usr/bin/env bash
set -euo pipefail

DRY_RUN=false
RETENTION_DAYS=30

for arg in "$@"; do
  case "$arg" in
    --dry-run)
      DRY_RUN=true
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 1
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKEND_DIR="$REPO_ROOT/backend"
ENV_FILE="$BACKEND_DIR/.env"
BACKUPS_DIR="$REPO_ROOT/backups"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"

read_dotenv_var() {
  local key="$1"
  if [[ ! -f "$ENV_FILE" ]]; then
    return 0
  fi
  local line
  line="$(grep -E "^${key}=" "$ENV_FILE" | tail -n 1 || true)"
  if [[ -n "$line" ]]; then
    local val="${line#*=}"
    val="${val%\"}"
    val="${val#\"}"
    val="${val%\'}"
    val="${val#\'}"
    echo "$val"
  fi
}

RAW_DATABASE_URL="$(read_dotenv_var "DATABASE_URL")"
if [[ -z "$RAW_DATABASE_URL" ]]; then
  RAW_DATABASE_URL="${DATABASE_URL:-}"
fi

# Strip Prisma-only ?schema=... parameter so libpq / pg_dump accepts the URI
PG_DUMP_URI="$(echo "$RAW_DATABASE_URL" | sed -E 's/\?schema=[^&]*&?/?/; s/\?$//; s/&$//')"

UPLOAD_DIR_SETTING="$(read_dotenv_var "UPLOAD_DIR")"
if [[ -z "$UPLOAD_DIR_SETTING" ]]; then
  UPLOAD_DIR_SETTING="${UPLOAD_DIR:-./uploads}"
fi

if [[ "$UPLOAD_DIR_SETTING" = /* ]]; then
  UPLOADS_DIR="$UPLOAD_DIR_SETTING"
else
  UPLOADS_DIR="$BACKEND_DIR/${UPLOAD_DIR_SETTING#./}"
fi

PGDATABASE="${PGDATABASE:-vision_plus_db}"
DB_BACKUP_FILE="$BACKUPS_DIR/vision_plus_db_${TIMESTAMP}.sql.gz"
UPLOADS_BACKUP_FILE="$BACKUPS_DIR/uploads_${TIMESTAMP}.tar.gz"

echo "=== Vision+ Optical Automated Backup ==="
echo "Repo Root   : $REPO_ROOT"
echo "Backups Dir : $BACKUPS_DIR"
echo "Uploads Dir : $UPLOADS_DIR"
if [[ -n "$PG_DUMP_URI" ]]; then
  MASKED_URI="$(echo "$PG_DUMP_URI" | sed -E 's#(://[^:]+:)[^@]+(@)#\1***\2#')"
  echo "DB Target   : $MASKED_URI"
else
  echo "DB Target   : PG* fallback (database=$PGDATABASE)"
fi

if [[ "$DRY_RUN" == "true" ]]; then
  echo "[DRY-RUN] Would ensure directory exists: $BACKUPS_DIR"
  if command -v pg_dump >/dev/null 2>&1; then
    echo "[DRY-RUN] pg_dump found at: $(command -v pg_dump)"
  else
    echo "[DRY-RUN] WARNING: pg_dump not found in PATH."
  fi
  echo "[DRY-RUN] Would export database to: $DB_BACKUP_FILE"
  echo "[DRY-RUN] Would archive $UPLOADS_DIR to: $UPLOADS_BACKUP_FILE"
  echo "[DRY-RUN] Would prune files in $BACKUPS_DIR older than $RETENTION_DAYS days."
  exit 0
fi

mkdir -p "$BACKUPS_DIR"

if ! command -v pg_dump >/dev/null 2>&1; then
  echo "Error: pg_dump is not installed or not in PATH." >&2
  exit 1
fi

if [[ -n "$PG_DUMP_URI" ]]; then
  pg_dump --dbname="$PG_DUMP_URI" --clean --if-exists --no-owner --no-privileges | gzip > "$DB_BACKUP_FILE"
else
  pg_dump --dbname="$PGDATABASE" --clean --if-exists --no-owner --no-privileges | gzip > "$DB_BACKUP_FILE"
fi
echo "Database exported to: $DB_BACKUP_FILE"

if [[ -d "$UPLOADS_DIR" ]] && [[ -n "$(ls -A "$UPLOADS_DIR" 2>/dev/null || true)" ]]; then
  tar -czf "$UPLOADS_BACKUP_FILE" -C "$UPLOADS_DIR" .
  echo "Uploads archived to: $UPLOADS_BACKUP_FILE"
else
  echo "Uploads directory missing or empty ($UPLOADS_DIR); skipped tar archive."
fi

find "$BACKUPS_DIR" -type f -mtime +"$RETENTION_DAYS" -print -delete
echo "Backup completed successfully."
