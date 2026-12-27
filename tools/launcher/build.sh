#!/bin/zsh
# Makes Spellbound Dash.app on the Desktop, or in the folder given as argument:
#   tools/launcher/build.sh [folder]
# The app remembers where this project is, so run this again after moving or renaming it.
set -e
here="${0:A:h}" project="${0:A:h:h:h}"
app="${1:-$HOME/Desktop}/Spellbound Dash.app"
id=local.spellbounddash.launcher

if [[ -e "$app" && "$(defaults read "$app/Contents/Info" CFBundleIdentifier 2>/dev/null)" != $id ]]; then
  echo "$app exists and is something else. Move it away first."
  exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

cat > "$work/launcher.applescript" <<'SCRIPT'
property project : "@PROJECT@"
on run
	set starter to project & "/tools/launcher/start.sh"
	try
		do shell script "test -f " & quoted form of starter
	on error
		tell me to activate
		display dialog "Folder Spellbound Dash sudah tidak ada di" & return & project & return & return & "Jalankan tools/launcher/build.sh di tempat barunya untuk membuat aplikasi ini lagi." with title "Spellbound Dash" buttons {"OK"} default button 1 with icon caution
		return
	end try
	try
		do shell script "/bin/zsh " & quoted form of starter
	on error reason
		tell me to activate
		display dialog reason with title "Spellbound Dash" buttons {"OK"} default button 1 with icon caution
	end try
end run
SCRIPT
text=$(<"$work/launcher.applescript")
quoted=${${project//\\/\\\\}//\"/\\\"}
print -r -- "${text/@PROJECT@/$quoted}" > "$work/launcher.applescript"

new="$work/Spellbound Dash.app"
osacompile -o "$new" "$work/launcher.applescript"

mkdir "$work/icon.iconset"
for size in 16 32 128 256 512; do
  sips -z $size $size "$here/icon.png" --out "$work/icon.iconset/icon_${size}x$size.png" >/dev/null
  sips -z $((size * 2)) $((size * 2)) "$here/icon.png" --out "$work/icon.iconset/icon_${size}x$size@2x.png" >/dev/null
done
iconutil -c icns "$work/icon.iconset" -o "$new/Contents/Resources/Spellbound Dash.icns"
rm -f "$new/Contents/Resources/"{applet.icns,Assets.car}

plist="$new/Contents/Info.plist"
plutil -replace CFBundleIdentifier -string $id "$plist"
plutil -replace CFBundleName -string "Spellbound Dash" "$plist"
plutil -replace CFBundleIconFile -string "Spellbound Dash" "$plist"
plutil -replace CFBundleShortVersionString -string 1.0 "$plist"
# Scripts get a list of permissions they might ask for. This one needs none of them.
plutil -remove CFBundleIconName "$plist" 2>/dev/null || true
for key in $(plutil -convert json -o - "$plist" | grep -oE '"NS[A-Za-z]+UsageDescription"' | tr -d '"'); do plutil -remove $key "$plist"; done
# Used only if Chrome does not go fullscreen by itself, see open.sh
plutil -replace NSAppleEventsUsageDescription -string "Untuk membuat jendela game menjadi layar penuh di TV." "$plist"

xattr -cr "$new"
codesign --force --sign - "$new"
codesign --verify --strict "$new"
rm -rf "$app"
ditto "$new" "$app"
xattr -cr "$app"
echo "Made $app"
