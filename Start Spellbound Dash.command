#!/bin/zsh
# Double-click this file to play. Close the window it opens to stop the game.
cd "${0:A:h}" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if ! command -v node >/dev/null; then
  echo "Spellbound Dash needs Node.js. Install the LTS version from https://nodejs.org and try again."
  read -r "?Press Return to close."
  exit 1
fi
zsh tools/launcher/open.sh & # the game's window, on the TV if there is one
node server.js
read -r "?Press Return to close."
