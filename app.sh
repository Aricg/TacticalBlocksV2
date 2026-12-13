#!/bin/bash
# Manage the Vite servers for this checkout, including npm run dev.
set -eu
cd -P -- "$(dirname -- "$0")"
vite="$PWD/node_modules/.bin/vite"
log="$PWD/node_modules/.fieldwork.log"

find_servers() {
  servers=()
  local processes pid command
  processes=$(ps -axww -o pid=,command=) || exit 1
  while read -r pid command; do
    case "$command " in
      "node $vite "*|*/"node $vite "*)
        if lsof -a -p "$pid" -d cwd -Fn | grep -Fxq "n$PWD"; then
          servers+=("$pid")
        fi ;;
    esac
  done <<< "$processes"
}

report() {
  local pid address
  if (( ! ${#servers[@]} )); then
    echo "Fieldwork is stopped."
    return
  fi
  for pid in "${servers[@]}"; do
    address=$(lsof -nP -a -p "$pid" -iTCP -sTCP:LISTEN -Fn | sed -n 's/^n//p' | head -1)
    if [[ -n "$address" ]]; then
      echo "Fieldwork is running at http://localhost:${address##*:}/ (PID $pid)."
    else
      echo "Fieldwork process $pid is not listening yet."
    fi
  done
}

case "${1:-status}" in
  status) find_servers; report ;;
  start)
    find_servers
    if (( ${#servers[@]} )); then report; exit 0; fi
    [[ -x "$vite" ]] || { echo "Run npm ci first." >&2; exit 1; }
    # Detach from the caller so closing the terminal leaves the server running.
    pid=$(node -e '
      const log = require("node:fs").openSync(process.argv[2], "w");
      const child = require("node:child_process").spawn(process.execPath,
        [process.argv[1], "--open", "--port", "5173", "--strictPort"],
        { detached: true, stdio: ["ignore", log, log] });
      child.unref();
      console.log(child.pid);
    ' "$vite" "$log")
    for ((i=0; i<100; i++)); do
      kill -0 "$pid" 2>/dev/null || break
      if lsof -nP -a -p "$pid" -iTCP -sTCP:LISTEN >/dev/null; then
        servers=("$pid")
        report
        exit 0
      fi
      sleep 0.1
    done
    echo "Could not confirm startup. See $log" >&2
    tail -15 "$log" >&2
    exit 1 ;;
  stop)
    find_servers
    if (( ${#servers[@]} )); then
      kill -TERM "${servers[@]}"
      for ((i=0; i<50; i++)); do
        sleep 0.1
        find_servers
        (( ${#servers[@]} )) || break
      done
    fi
    report
    (( ${#servers[@]} == 0 )) ;;
  *) echo "Usage: ./app.sh {start|stop|status}" >&2; exit 2 ;;
esac
