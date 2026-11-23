#!/usr/bin/env bash
# Modelo opcional para cron/systemd. NÃO instala agendamento nem consulta SEFAZ.
set -euo pipefail

: "${NFE_ENV_FILE:?Informe NFE_ENV_FILE: caminho ABSOLUTO das variáveis locais de ensaio}"
[[ -f "$NFE_ENV_FILE" ]] || { echo "Arquivo de variáveis não existe: $NFE_ENV_FILE" >&2; exit 2; }

# nfe.env deve ser privado (chmod 600), não versionado e confiável.
set -a
# shellcheck disable=SC1090
source "$NFE_ENV_FILE"
set +a

[[ "${GOOGLE_DRIVE_UPLOAD_HABILITADO:-}" == "1" ]] || {
  echo "Google Drive não autorizado." >&2; exit 2;
}
[[ "${GOOGLE_SHEETS_SYNC_HABILITADO:-}" == "1" ]] || {
  echo "Google Sheets não autorizado." >&2; exit 2;
}
: "${PASTA_PROJETO_NFE:?Defina PASTA_PROJETO_NFE em seu arquivo local}"
: "${PYTHON_BIN:?Defina PYTHON_BIN com o caminho absoluto do Python .venv}"

ROOT_SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOCK="${PASTA_PROJETO_NFE}/.agendamento_google.lock"
mkdir -p "$PASTA_PROJETO_NFE"
# flock do Linux impede execuções agendadas concorrentes.
exec flock -n "$LOCK" "$PYTHON_BIN" "$ROOT_SCRIPT/fluxo_nfe_integrado.py" --sincronizar-google
