#!/bin/zsh
# Opens the game fullscreen on the TV, or on the Mac when no other screen is connected.
# Used by start.sh and by "Start Spellbound Dash.command". Writes logs/launcher.log.
#
# The game has a Chrome profile of its own. So it never touches other Chrome windows, and
# Chrome obeys the options for position and fullscreen even while it is already in use.
here="${0:A:h}"
cd "${0:A:h:h:h}" || exit 1
export PATH="$PATH:/usr/sbin"
port=${PORT:-$(sed -nE 's/^const PORT = .*\|\| ([0-9]+);.*/\1/p' server.js)}
url="http://localhost:$port/"
support="$HOME/Library/Application Support/Spellbound Dash"
profile="$support/Chrome"
log=logs/launcher.log
mkdir -p logs "$profile"

[[ -f $log ]] && { tail -n 300 $log > $log.new; mv $log.new $log }
note() { print -r -- "$(date '+%Y-%m-%d %H:%M:%S')  $*" >> $log }
screen() { osascript -l JavaScript "$here/screen.js" "$@" 2>>$log }

until [[ "$(curl -s -m 1 --noproxy '*' "$url")" == *"<title>Spellbound Dash"* ]]; do
  (( SECONDS > 15 )) && { note "The server does not answer at $url"; exit 1 }
  sleep 0.2
done

# ---------- which screen ----------
note "Start"
x=0 y=0 w=1280 h=720 top=0 target="the main screen"
while IFS=$'\t' read -r name sx sy sw sh pw ph notch kind chosen; do
  note "Screen: $name ($kind), $pw x $ph pixels, $sw x $sh at $sx,$sy"
  [[ $chosen == '*' ]] && { target=$name x=$sx y=$sy w=$sw h=$sh top=$notch }
done < <(screen list)
note "Chosen: $target, $w x $h at $x,$y"

# ---------- the game's own Chrome ----------
running() {
  local pid=${$(readlink "$profile/SingletonLock" 2>/dev/null)##*-}
  [[ -n $pid && "$(ps -o command= -p $pid)" == *"--user-data-dir=$profile"* ]] && print $pid
}
is_full() { local pid=$(running); [[ -n $pid && "$(screen state $pid $x $y $w $h $top)" == full ]] }
launch() {
  open -na "Google Chrome" --args "--user-data-dir=$profile" --no-first-run --no-default-browser-check \
    --hide-crash-restore-bubble --disable-features=Translate \
    "--app=$url" "--window-position=$x,$y" "--window-size=$w,$h" "$@" 2>/dev/null
}
quit() {
  local pid=$(running)
  [[ -n $pid ]] || return
  kill $pid
  for i in {1..25}; do kill -0 $pid 2>/dev/null || return; sleep 0.2; done
  note "The old game window did not close"
}
wait_full() { local end=$(( SECONDS + $1 )); until is_full; do (( SECONDS >= end )) && return 1; sleep 0.4; done }

if is_full && [[ "$(screen front $(running))" == true ]]; then
  note "The game is already open there, brought to the front"
  exit 0
fi
quit # it was on another screen, or its window was closed

if ! launch --start-fullscreen; then
  note "Google Chrome is missing, opened the normal browser"
  open "$url"
  exit 0
fi
wait_full 8 && { note "Fullscreen on $target"; exit 0 }

# ---------- Chrome did not do it by itself ----------
if [[ "$(screen trusted)" == true ]]; then
  for try in 1 2 3; do
    note "Not fullscreen yet, pressing Control-Command-F (try $try)"
    screen fullscreen $(running) $x $y $w $h
    wait_full 3 && { note "Fullscreen on $target"; exit 0 }
  done
fi
note "Not fullscreen yet, opening again in kiosk mode"
quit
launch --kiosk
wait_full 8 && note "Fullscreen on $target, kiosk mode" || note "Still not fullscreen. Press Control-Command-F in the game's window."

if [[ "$(screen trusted)" != true && ! -e "$support/accessibility-note-shown" ]]; then
  touch "$support/accessibility-note-shown"
  note "Showed the note about the Accessibility permission"
  osascript - >/dev/null 2>&1 <<'SCRIPT'
tell me to activate
set pesan to "Spellbound Dash belum bisa membuat layar penuh otomatis dengan cara biasa." & return & return & "Supaya bisa, buka Pengaturan Sistem > Privasi & Keamanan > Aksesibilitas, lalu nyalakan Spellbound Dash." & return & return & "Tanpa izin ini game tetap bisa dimainkan: tekan Control + Command + F di jendela game untuk layar penuh. Pesan ini hanya muncul sekali."
set jawab to button returned of (display dialog pesan with title "Spellbound Dash" buttons {"Nanti", "Buka Pengaturan"} default button 2 with icon note)
if jawab is "Buka Pengaturan" then open location "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"
SCRIPT
fi
exit 0
