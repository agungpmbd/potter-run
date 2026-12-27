#!/bin/zsh
# Double-click this file to stop the game's server that Spellbound Dash.app leaves running.
cd "${0:A:h}" || exit 1
export PATH="$PATH:/usr/sbin"
port=${PORT:-$(sed -nE 's/^const PORT = .*\|\| ([0-9]+);.*/\1/p' server.js)}
stopped=0
for pid in $(lsof -nP -t -iTCP:$port -sTCP:LISTEN); do
  # Only our own server: Node, running server.js, in this folder
  [[ "$(ps -o command= -p $pid)" == *node*server.js* ]] || continue
  [[ "$(lsof -a -p $pid -d cwd -Fn | sed -n 's/^n//p')" == "$PWD" ]] || continue
  kill $pid
  for i in {1..25}; do kill -0 $pid 2>/dev/null || break; sleep 0.2; done
  kill -0 $pid 2>/dev/null && { echo "The server (process $pid) did not stop."; exit 1 }
  stopped=1
done
if (( stopped )); then
  echo "Spellbound Dash is stopped. You can close this window."
else
  echo "Spellbound Dash was not running. You can close this window."
fi
