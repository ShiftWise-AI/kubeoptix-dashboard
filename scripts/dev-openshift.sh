#!/usr/bin/env bash
set -euo pipefail

namespace="${1:-shiftwise-ai}"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
services=(harvester-api analyzer-api reporter-api core-ai-api configurations-api)
ports=(18001 18002 18003 18004 18005)
pids=()
logs=()
log_dir=""

cleanup() {
  trap - EXIT INT TERM
  for pid in "${pids[@]}"; do
    if kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
    fi
  done
  for pid in "${pids[@]}"; do
    wait "$pid" 2>/dev/null || true
  done
  for log in "${logs[@]}"; do
    rm -f -- "$log"
  done
  if [[ -n "$log_dir" ]]; then
    rmdir -- "$log_dir"
  fi
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

command -v oc >/dev/null || { echo "OpenShift CLI (oc) is required." >&2; exit 1; }
command -v node >/dev/null || { echo "Node.js is required." >&2; exit 1; }
oc whoami --request-timeout=10s >/dev/null
oc get services -n "$namespace" "${services[@]}" --request-timeout=10s >/dev/null
log_dir="$(mktemp -d)"

for index in "${!services[@]}"; do
  service="${services[$index]}"
  port="${ports[$index]}"
  log="$log_dir/$service.log"
  logs+=("$log")
  oc port-forward -n "$namespace" --address=127.0.0.1 "service/$service" "$port:8000" >"$log" 2>&1 &
  pids+=("$!")
done

deadline=$((SECONDS + 30))
for index in "${!pids[@]}"; do
  while ! grep -q 'Forwarding from 127.0.0.1:' "${logs[$index]}"; do
    if ! kill -0 "${pids[$index]}" 2>/dev/null || (( SECONDS >= deadline )); then
      echo "Could not start port-forward for ${services[$index]}." >&2
      cat "${logs[$index]}" >&2
      exit 1
    fi
    sleep 0.2
  done
  printf '%s: http://127.0.0.1:%s\n' "${services[$index]}" "${ports[$index]}"
done

cd "$root"
echo "Starting local dashboard. Press Ctrl+C to stop all port-forwards."
ENV=development \
HARVESTER_API_URL=http://127.0.0.1:18001 \
ANALYZER_API_URL=http://127.0.0.1:18002 \
REPORTER_API_URL=http://127.0.0.1:18003 \
CORE_AI_API_URL=http://127.0.0.1:18004 \
SETTINGS_API_URL=http://127.0.0.1:18005 \
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173 --strictPort &
pids+=("$!")

if wait -n "${pids[@]}"; then
  echo "A development process stopped unexpectedly." >&2
else
  echo "A development process failed." >&2
fi
for log in "${logs[@]}"; do
  cat "$log" >&2
done
exit 1
