#!/usr/bin/env bash
# job-apply/scripts/chrome.sh - durable headless Chrome profiles for the job-apply scrapers.
#
# WHY THIS EXISTS
#   LinkedIn / JobStreet / Glints only show full result lists to a logged-in session,
#   and a logged-in session is just a Chrome user-data-dir (its cookie jar). This
#   script keeps those user-data-dirs INSIDE the workspace, at
#   job-apply/profile/<profile>/, so the login survives reboots instead of dying
#   with a throwaway /tmp profile.
#
# USAGE
#   bash job-apply/scripts/chrome.sh <profile> <port> [url]
#   bash job-apply/scripts/chrome.sh stop <profile>
#
#     <profile>  profile name; user-data-dir = job-apply/profile/<profile>
#     <port>     local port for the DevTools Protocol endpoint
#     [url]      optional URL for the first tab, e.g. https://www.linkedin.com/login
#     stop       SIGTERM the recorded PID (SIGKILL after 5s) and drop the pidfile
#
#   Login once, keep forever:
#     bash job-apply/scripts/chrome.sh linkedin 9222 https://www.linkedin.com/login
#     (log in, then) bash job-apply/scripts/chrome.sh stop linkedin
#   Reuse the session from an Eval cell / the harness:
#     await browser.open({ name: "li", app: { cdp_url: "http://127.0.0.1:9222" } });
#
# FILES
#   job-apply/profile/<profile>/   Chrome user-data-dir (Default/Cookies holds the login)
#   job-apply/profile/<profile>/chrome.log   browser stdout+stderr
#   job-apply/profile/<profile>/chrome.pid   PID of the launched browser
#
# ON SUCCESS
#   Prints the CDP endpoint http://127.0.0.1:<port>/json/version and exits 0.
#   On timeout it prints the tail of chrome.log and exits 1.
#
# Exit codes: 0 ok, 1 startup failure / nothing to stop, 2 bad usage.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$SCRIPT_DIR")"           # job-apply/
PROFILE_ROOT="$ROOT/profile"
CHROME_BIN="google-chrome"
READY_TIMEOUT_SECS=30

usage() {
  cat <<'EOF'
usage: bash chrome.sh <profile> <port> [url]
       bash chrome.sh stop <profile>

  <profile>  profile name; user-data-dir is job-apply/profile/<profile>
  <port>     local port for the Chrome DevTools Protocol endpoint
  [url]      optional URL to open in the first tab (e.g. the login page)

  writes job-apply/profile/<profile>/chrome.log and chrome.pid
  prints   http://127.0.0.1:<port>/json/version   once CDP answers
  stop     kills the recorded PID (SIGTERM, then SIGKILL after 5s)
EOF
}

die() { echo "[!!] chrome.sh: $*" >&2; exit 1; }
die_usage() { echo "[!!] chrome.sh: $*" >&2; usage >&2; exit 2; }

tail_log() {
  local log="$1"
  echo "---- tail of $log ----" >&2
  tail -n 40 "$log" >&2 2>/dev/null || echo "(log unreadable or empty)" >&2
}

[[ $# -ge 1 ]] || die_usage "missing arguments"

if [[ "$1" == "stop" ]]; then
  profile="${2:-}"
  [[ -n "$profile" ]] || die_usage "stop needs a profile name"
  dir="$PROFILE_ROOT/$profile"
  pidfile="$dir/chrome.pid"
  [[ -f "$pidfile" ]] || die "no pidfile at $pidfile - nothing to stop"
  pid="$(tr -d '[:space:]' < "$pidfile")"
  if [[ -z "$pid" ]] || ! kill -0 "$pid" 2>/dev/null; then
    rm -f "$pidfile"
    die "PID '${pid}' from $pidfile is not running; removed stale pidfile"
  fi
  echo "[--] chrome.sh: stopping profile '$profile' (PID $pid)"
  kill -TERM "$pid" 2>/dev/null || true
  for _ in $(seq 1 50); do          # 50 x 0.1s = up to 5s of grace
    kill -0 "$pid" 2>/dev/null || break
    sleep 0.1
  done
  if kill -0 "$pid" 2>/dev/null; then
    echo "[--] chrome.sh: PID $pid still alive after 5s, sending SIGKILL"
    kill -KILL "$pid" 2>/dev/null || true
    sleep 0.2
  fi
  rm -f "$pidfile"
  echo "[ok] chrome.sh: stopped profile '$profile' (PID $pid)"
  exit 0
fi

profile="${1:-}"
port="${2:-}"
url="${3:-}"

[[ -n "$profile" ]] || die_usage "missing <profile>"
[[ "$profile" =~ ^[A-Za-z0-9._-]+$ ]] || die_usage "invalid profile name '$profile' (allowed: A-Z a-z 0-9 . _ -)"
[[ -n "$port" ]] || die_usage "missing <port>"
[[ "$port" =~ ^[0-9]+$ ]] || die_usage "invalid port '$port'"

if ! command -v "$CHROME_BIN" >/dev/null 2>&1; then
  die "$CHROME_BIN not found on PATH. Install Google Chrome (or put its launcher on PATH); this workspace runs it as /usr/bin/google-chrome."
fi

dir="$PROFILE_ROOT/$profile"
mkdir -p "$dir"
log="$dir/chrome.log"
pidfile="$dir/chrome.pid"

if [[ -f "$pidfile" ]]; then
  running_pid="$(tr -d '[:space:]' < "$pidfile")"
  if [[ -n "$running_pid" ]] && kill -0 "$running_pid" 2>/dev/null; then
    die "profile '$profile' already running (PID $running_pid). Run: bash chrome.sh stop $profile"
  fi
  rm -f "$pidfile"
fi

# Flag set mirrors the harness browser precedent on this machine exactly.
nohup "$CHROME_BIN" \
  --headless=new \
  --no-sandbox \
  --disable-gpu \
  --disable-dev-shm-usage \
  --user-data-dir="$dir" \
  --window-size=1440,1200 \
  --remote-debugging-port="$port" \
  --noerrdialogs \
  --no-first-run \
  --ozone-platform=headless \
  --ozone-override-screen-size=800,600 \
  --use-angle=swiftshader-webgl \
  ${url:+"$url"} \
  >"$log" 2>&1 &
pid=$!
echo "$pid" > "$pidfile"
echo "[--] chrome.sh: profile '$profile' -> $dir"
echo "[--] chrome.sh: pid $pid, log $log"

endpoint="http://127.0.0.1:$port/json/version"
body=""
ready=0
for _ in $(seq 1 $((READY_TIMEOUT_SECS * 2))); do
  if body="$(curl -fsS --max-time 2 "$endpoint" 2>/dev/null)" && [[ -n "$body" ]]; then
    ready=1
    break
  fi
  if ! kill -0 "$pid" 2>/dev/null; then
    rm -f "$pidfile"
    echo "[!!] chrome.sh: Chrome (PID $pid) exited during startup" >&2
    tail_log "$log"
    exit 1
  fi
  sleep 0.5
done

if (( ready == 1 )); then
  echo "[ok] chrome.sh: profile '$profile' up (PID $pid) after CDP answered"
  echo "CDP endpoint: $endpoint"
  if command -v python3 >/dev/null 2>&1; then
    python3 -c 'import json,sys
d = json.load(sys.stdin)
print("  Browser:   " + str(d.get("Browser")))
print("  WebSocket: " + str(d.get("webSocketDebuggerUrl")))' <<<"$body" 2>/dev/null || printf '%s\n' "$body"
  else
    printf '%s\n' "$body"
  fi
  exit 0
fi

echo "[!!] chrome.sh: CDP endpoint $endpoint did not answer within ${READY_TIMEOUT_SECS}s" >&2
tail_log "$log"
exit 1
