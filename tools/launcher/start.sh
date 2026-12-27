#!/bin/zsh
# What Spellbound Dash.app does: starts the game's server unless it is running, waits until it
# answers, and opens the game on the TV with open.sh. Whatever goes to stderr is shown in a dialog.
cd "${0:A:h:h:h}" || exit 1
export PATH="$PATH:/usr/sbin:/opt/homebrew/bin:/usr/local/bin"
log=$PWD/logs/server.log

export PORT=${PORT:-$(sed -nE 's/^const PORT = .*\|\| ([0-9]+);.*/\1/p' server.js)}
url="http://localhost:$PORT/"
ready() { [[ "$(curl -s -m 1 --noproxy '*' "$url")" == *"<title>Spellbound Dash"* ]] }
taken() { lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null }

own=
if ! taken; then
  if ! command -v node >/dev/null; then
    echo "Spellbound Dash memerlukan Node.js. Pasang versi LTS dari https://nodejs.org, lalu coba lagi." >&2
    exit 1
  fi
  mkdir -p "${log:h}"
  nohup node server.js >"$log" 2>&1 </dev/null &!
  own=$!
fi

# 15 seconds for a server that is starting, 4 for one that somebody else started
alive() { [[ -n "$own" ]] && kill -0 $own 2>/dev/null }
until ready || (( SECONDS > 15 )) || { (( SECONDS > 4 )) && ! alive }; do sleep 0.2; done
if ! ready; then
  if taken || grep -q "already in use" "$log"; then
    echo "Program lain sedang memakai port $PORT, jadi game tidak bisa mulai. Tutup program itu atau mulai ulang Mac, lalu coba lagi." >&2
  else
    echo "Server game tidak mau mulai. Alasannya ada di $log" >&2
  fi
  exit 1
fi

exec zsh tools/launcher/open.sh 2>>logs/launcher.log
