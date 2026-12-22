#!/bin/bash
set -euo pipefail

BACKUP_DIR="/srv/erp-data/backups"
PG_DUMP="/usr/bin/pg_dump"
DB_NAME="${DB_NAME:-mpee_erp}"
DB_USER="${DB_USER:-erp_app}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="${BACKUP_DIR}/mpee-erp-${STAMP}.sql.gz"

mkdir -p "${BACKUP_DIR}"
"${PG_DUMP}" -U "${DB_USER}" -d "${DB_NAME}" -Fc -Z 9 > "${FILE}"
chmod 600 "${FILE}"
sha256sum "${FILE}"
