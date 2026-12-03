#!/usr/bin/env bash
# E2E curl do ciclo central (spec 01-isolamento-tenant, variante a).
# Sobe um uvicorn com sqlite temporário, cria admin via manage.py (que já
# auto-vincula o admin como advogado) e executa: login → cliente → reclamado →
# processo → movimento → consultas. Nenhum payload carrega escritorio_id.
# Uso: bash scripts/e2e_curl.sh
set -euo pipefail

cd "$(dirname "$0")/.."
PORT="${E2E_PORT:-8150}"
DB="e2e_judis_tmp.db"
COOKIES="e2e_cookies_tmp.txt"
ADMIN_LOGIN="admin@e2e.test"
ADMIN_PASSWORD='Admin#2026e2e'
export DATABASE_URL="sqlite:///${DB}"
export ADMIN_LOGIN ADMIN_PASSWORD COOKIE_SECURE=false

trap 'rm -f "$DB" "$COOKIES" e2e_server_tmp.log; kill "${SERVER_PID:-0}" 2>/dev/null || true' EXIT

echo "== 1/9 create-admin =="
.venv/bin/python scripts/manage.py create-admin

echo "== boot uvicorn (port $PORT) =="
.venv/bin/python -m uvicorn apps.api.src.main:app --host 127.0.0.1 --port "$PORT" > e2e_server_tmp.log 2>&1 &
SERVER_PID=$!
for i in $(seq 1 30); do
  curl -sf "http://127.0.0.1:${PORT}/health" >/dev/null && break
  sleep 0.5
done

echo "== login =="
curl -sf -c "$COOKIES" -X POST "http://127.0.0.1:${PORT}/auth/login" \
  -H 'Content-Type: application/json' \
  -d "{\"login\":\"${ADMIN_LOGIN}\",\"password\":\"${ADMIN_PASSWORD}\"}" >/dev/null
echo "200 OK"

CLIENTE=$(curl -sf -b "$COOKIES" -X POST "http://127.0.0.1:${PORT}/clientes" -H 'Content-Type: application/json' -d \
  '{"nome_completo":"Maria E2E","cpf":"411.133.456-70","endereco":{"logradouro":"Rua E2E","numero":"1","bairro":"Centro","cidade":"Fortaleza","uf":"CE","cep":"60010-000"},"estado_civil":"Casado"}')
CID=$(python3 -c 'import sys,json;print(json.load(sys.stdin)["cliente"]["id"])' <<<"$CLIENTE")
echo "== POST /clientes == 201 id=$CID"

RECL=$(curl -sf -b "$COOKIES" -X POST "http://127.0.0.1:${PORT}/reclamados" -H 'Content-Type: application/json' -d \
  '{"tipo":"pf","cpf":"987.654.321-00","endereco":{"logradouro":"Rua E2E","numero":"2","bairro":"Centro","cidade":"Fortaleza","uf":"CE","cep":"60010-000"}}')
RID=$(python3 -c 'import sys,json;print(json.load(sys.stdin)["reclamado"]["id"])' <<<"$RECL")
echo "== POST /reclamados == 201 id=$RID"

PROC=$(curl -sf -b "$COOKIES" -X POST "http://127.0.0.1:${PORT}/processos" -H 'Content-Type: application/json' -d \
  "{\"id_cliente\":\"$CID\",\"id_reclamado\":\"$RID\",\"numero_processo\":\"0001234-56.2026.8.06.0001\",\"data_autua\":\"2026-11-09\",\"valor_causa\":15000.50,\"id_area\":\"Trabalhista\",\"id_rito\":\"Ordinario\"}")
PID=$(python3 -c 'import sys,json;print(json.load(sys.stdin)["processo"]["id"])' <<<"$PROC")
echo "== POST /processos == 201 id=$PID"

curl -sf -b "$COOKIES" -X POST "http://127.0.0.1:${PORT}/movimentos" -H 'Content-Type: application/json' -d \
  "{\"processo_id\":\"$PID\",\"data_movimento\":\"2026-11-10\",\"tipo\":\"Primeira Petição\",\"status_novo\":\"Em Andamento\"}" >/dev/null
echo "== POST /movimentos == 201"

curl -sf -b "$COOKIES" "http://127.0.0.1:${PORT}/clientes/$CID" >/dev/null && echo "== GET /clientes/$CID == 200"
ESC_ID=$(python3 -c "import json,sqlite3;print(sqlite3.connect('$DB').execute('select escritorio_id from escritorios').fetchone()[0])")
curl -sf -b "$COOKIES" "http://127.0.0.1:${PORT}/escritorios/$ESC_ID" >/dev/null && echo "== GET /escritorios/$ESC_ID == 200"
curl -sf -b "$COOKIES" "http://127.0.0.1:${PORT}/vinculos/escritorio/$ESC_ID" >/dev/null && echo "== GET /vinculos/escritorio/$ESC_ID == 200"

echo "== logs_acesso.escritorio_id =="
curl -sf -b "$COOKIES" "http://127.0.0.1:${PORT}/admin/logs_acesso" | python3 -c '
import sys, json
rows = json.load(sys.stdin)["logs"]
neg = [r for r in rows if r["path"].startswith(("/clientes", "/reclamados", "/processos", "/movimentos"))]
assert neg, "nenhum log de negócio encontrado"
assert all(r["escritorio_id"] for r in neg), "escritorio_id nulo em rota de negócio"
print("OK:", len(neg), "logs de negócio, todos com escritorio_id preenchido (" + neg[0]["escritorio_id"] + ")")
'
echo "E2E PASS"
