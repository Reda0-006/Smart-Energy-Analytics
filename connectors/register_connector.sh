#!/usr/bin/env bash
set -euo pipefail

CONNECT_URL="${KAFKA_CONNECT_URL:-http://localhost:8083}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "Enregistrement du connecteur Debezium PostgreSQL CDC sur ${CONNECT_URL}..."
curl -sS -X POST "${CONNECT_URL}/connectors" \
  -H "Content-Type: application/json" \
  --data @"${SCRIPT_DIR}/debezium-postgres-connector.json" | python3 -m json.tool

