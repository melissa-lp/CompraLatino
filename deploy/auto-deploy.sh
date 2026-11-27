#!/usr/bin/env bash
# Despliegue automático (modelo pull): si main cambió y su CI pasó, actualiza la app
# Se ejecuta cada 5 minutos
set -euo pipefail

REPO="melissa-lp/CompraLatino"

main() {
  cd "$(dirname "$0")/.."   # raíz del repositorio

  git fetch --quiet origin main
  local current remote
  current=$(git rev-parse HEAD)
  remote=$(git rev-parse origin/main)

  if [ "$current" = "$remote" ]; then
    exit 0 
  fi

  local passed
  passed=$(curl -fsS "https://api.github.com/repos/$REPO/actions/workflows/ci.yml/runs?head_sha=$remote&status=success&per_page=1" \
    | jq -r '.total_count')

  if [ "$passed" = "0" ]; then
    echo "Commit ${remote:0:7}: el CI aún no pasa (o falló). No se despliega."
    exit 0
  fi

  echo "Desplegando ${current:0:7} → ${remote:0:7}"
  git merge --ff-only origin/main
  docker compose up -d --build --remove-orphans
  docker image prune -f
  echo "Despliegue de ${remote:0:7} terminado"
}

main "$@"; exit