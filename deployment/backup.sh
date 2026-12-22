#!/bin/bash
set -euo pipefail
umask 077

BACKUP_DIR="/srv/erp-data/backups"
PG_DUMP="/usr/bin/pg_dump"
PG_RESTORE="/usr/bin/pg_restore"
DB_NAME="${DB_NAME:-mpee_erp}"
DB_USER="${DB_USER:-erp_app}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)-$$"
FILE="${BACKUP_DIR}/mpee-erp-${STAMP}.dump"
TEMP_FILE="${FILE}.partial"

mkdir -p "${BACKUP_DIR}"
if [[ -e "${FILE}" || -e "${TEMP_FILE}" ]]; then
  echo "Backup path already exists; refusing to overwrite: ${FILE}" >&2
  exit 1
fi

"${PG_DUMP}" -U "${DB_USER}" -d "${DB_NAME}" -Fc -Z 9 --file="${TEMP_FILE}"
"${PG_RESTORE}" --list "${TEMP_FILE}" >/dev/null
chmod 600 "${TEMP_FILE}"
mv -- "${TEMP_FILE}" "${FILE}"
sha256sum "${FILE}"
