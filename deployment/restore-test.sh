#!/bin/bash
set -euo pipefail

BACKUP_FILE="${1:?Usage: restore-test.sh BACKUP_FILE [RESTORE_DATABASE]}"
TARGET_DB="${2:-mpee_erp_restore}"
PRODUCTION_DB="${PRODUCTION_DB_NAME:?Set PRODUCTION_DB_NAME to the live ERP database name}"
DB_USER="${DB_USER:-postgres}"
PG_RESTORE="/usr/bin/pg_restore"

if [[ ! "${TARGET_DB}" =~ ^[A-Za-z][A-Za-z0-9_]*$ ]]; then
  echo "Restore database name must start with a letter and contain only letters, digits, or underscores." >&2
  exit 1
fi
if [[ "${TARGET_DB}" == "${PRODUCTION_DB}" ]]; then
  echo "Refusing to restore into the configured production database." >&2
  exit 1
fi
if [[ ! -f "${BACKUP_FILE}" ]]; then
  echo "Backup file does not exist: ${BACKUP_FILE}" >&2
  exit 1
fi

"${PG_RESTORE}" --list "${BACKUP_FILE}" >/dev/null
createdb --username "${DB_USER}" "${TARGET_DB}"
"${PG_RESTORE}" --exit-on-error --no-owner --no-privileges \
  --username "${DB_USER}" --dbname "${TARGET_DB}" "${BACKUP_FILE}"
echo "Restored and verified ${BACKUP_FILE} into isolated database ${TARGET_DB}."
