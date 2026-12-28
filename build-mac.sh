#!/bin/bash
# Build a native Electron DMG on a matching macOS host.
set -euo pipefail
cd "$(dirname "$0")"
arch=$(node -p 'process.arch')
case "$arch" in
 arm64) sha=fe3cac8cbfd9ba1739fac6c69166cf30848741f93cbe251d800ae6ef7cebb64b ;;
 x64) sha=4fd0f1826660a94216a0633600a3c3e2cd87ee9e4bc6f0e1edf717ad8e30c10b ;;
 *) echo "Unsupported Mac architecture"; exit 1 ;;
esac
[[ "$(uname -s)" == Darwin ]]
[[ "$arch" == "${1:-$arch}" ]]
version=$(node -p 'require("./package.json").version')
mkdir -p dist
work=$(mktemp -d "$PWD/dist/tmp.XXXXXX")
dmg="$PWD/dist/CodexQuota-$version-mac-$arch.dmg"
zip="$work/electron.zip"
curl -Lf --retry 4 --retry-all-errors "https://github.com/electron/electron/releases/download/v43.4.1/electron-v43.4.1-darwin-$arch.zip" -o "$zip"
echo "$sha  $zip" | shasum -a 256 -c -
ditto -x -k "$zip" "$work"
mkdir "$work/image"
app="$work/image/Codex Quota.app"
bundle="$app/Contents"
resources="$bundle/Resources"
ui="$resources/app"
mkdir -p "$work/ui"
node desktop-ui.cjs "$work/ui"
node --check "$work/ui/renderer.js"
node mac-icons.cjs "$work"
cp "$work/"trayTemplate*.png "$work/ui/"
# Exercise the unmodified desktop entry points before signing and packaging.
export CODEX_HOME="$work/fixtures"
export QUOTA_CACHE="$work/fixture-cache"
export QUOTA_UI="$work/ui"
"$work/Electron.app/Contents/MacOS/Electron" "$PWD/smoke-desktop.cjs"
mv "$work/Electron.app" "$app"
mv "$work/ui" "$ui"
mv "$resources/default_app.asar" "$work/default_app.asar"
mv "$bundle/MacOS/Electron" "$bundle/MacOS/CodexQuota"
iconutil -c icns "$work/CodexQuota.iconset" -o "$resources/CodexQuota.icns"
bin="$bundle/MacOS/CodexQuota"
plist="$bundle/Info.plist"
for field in CFBundleName CFBundleDisplayName; do
  plutil -replace "$field" -string 'Codex Quota' "$plist"
done
plutil -replace CFBundleIdentifier -string 'io.github.azusaneko.codexquota' "$plist"
plutil -replace CFBundleExecutable -string 'CodexQuota' "$plist"
plutil -replace CFBundleIconFile -string 'CodexQuota.icns' "$plist"
plutil -replace CFBundleShortVersionString -string "$version" "$plist"
plutil -replace CFBundleVersion -string "$version" "$plist"
plutil -lint "$plist"
expected="$arch"; if [[ "$arch" == x64 ]]; then expected=x86_64; fi
lipo "$bin" -verify_arch "$expected"
codesign --force --deep --sign - --timestamp=none "$app"
codesign --verify --deep --strict --verbose=2 "$app"
ln -s /Applications "$work/image/Applications"
for attempt in 1 2 3; do
  if hdiutil create -volname 'Codex Quota' -fs HFS+ -srcfolder "$work/image" -format UDZO -ov "$dmg"; then break; fi
  if [[ $attempt == 3 ]]; then exit 1; fi
  sleep 5
done
hdiutil verify "$dmg"
mount="$work/check"
mkdir "$mount"
hdiutil attach -nobrowse -readonly -mountpoint "$mount" "$dmg"
trap 'hdiutil detach "$mount"' EXIT
codesign --verify --deep --strict "$mount/Codex Quota.app"
test -x "$mount/Codex Quota.app/Contents/MacOS/CodexQuota"
test -f "$mount/Codex Quota.app/Contents/Resources/app/main.cjs"
test -L "$mount/Applications"
# Start the actual signed app from the mounted image, with the local synthetic session.
export QUOTA_CACHE="$work/packaged-cache"
"$mount/Codex Quota.app/Contents/MacOS/CodexQuota" > "$work/launch.log" 2>&1 &
pid=$!
for i in {1..40}; do
  if ! kill -0 "$pid" 2>/dev/null; then cat "$work/launch.log";exit 1;fi
  if compgen -G "$QUOTA_CACHE/*.json" >/dev/null; then break;fi
  sleep 0.25
done
sleep 1
kill -0 "$pid"
kill -TERM "$pid"
wait "$pid" || true
if ! compgen -G "$QUOTA_CACHE/*.json" >/dev/null; then cat "$work/launch.log";exit 1;fi
echo "PASS: mounted DMG ran and indexed the synthetic session on $arch"
shasum -a 256 "$dmg"
