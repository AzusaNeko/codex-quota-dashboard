#!/bin/bash
# Build a native Electron DMG. Cross builds require explicit opt-in.
set -euo pipefail
cd "$(dirname "$0")"
host=$(node -p 'process.arch')
arch="${1:-$host}"
if [[ "$host" != "$arch" ]]; then
  [[ "$host" == x64 && "$arch" == arm64 && "${QUOTA_CROSS_BUILD:-}" == yes ]] || exit 1
fi
case "$arch" in
 arm64) sha=fe3cac8cbfd9ba1739fac6c69166cf30848741f93cbe251d800ae6ef7cebb64b ;;
 x64) sha=4fd0f1826660a94216a0633600a3c3e2cd87ee9e4bc6f0e1edf717ad8e30c10b ;;
 *) echo "Unsupported Mac architecture"; exit 1 ;;
esac
[[ "$(uname -s)" == Darwin ]]

version=$(node -p 'require("./package.json").version')
mkdir -p dist
work=$(mktemp -d "$PWD/dist/tmp.XXXXXX")
dmg="$PWD/dist/CodexQuota-$version-mac-$arch.dmg"
zip="$work/electron.zip"
curl -Lf --connect-timeout 20 --max-time 180 --retry 4 --retry-all-errors "https://github.com/electron/electron/releases/download/v43.4.1/electron-v43.4.1-darwin-$arch.zip" -o "$zip"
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
export QUOTA_OFFLINE=1
export CODEX_HOME="$work/fixtures"
export QUOTA_CACHE="$work/fixture-cache"
export QUOTA_UI="$work/ui"
runtime="$work/Electron.app/Contents/MacOS/Electron"
if [[ "$arch" != "$host" ]]; then
  echo 'ARM64 build on an Intel host. Run identical JavaScript on the native test runtime.'
  curl -Lf --connect-timeout 20 --max-time 180 --retry 3 --retry-all-errors 'https://github.com/electron/electron/releases/download/v43.4.1/electron-v43.4.1-darwin-x64.zip' -o "$work/test-runtime.zip"
  echo "4fd0f1826660a94216a0633600a3c3e2cd87ee9e4bc6f0e1edf717ad8e30c10b  $work/test-runtime.zip" | shasum -a 256 -c -
  ditto -x -k "$work/test-runtime.zip" "$work/host"
  runtime="$work/host/Electron.app/Contents/MacOS/Electron"
fi
python3 - "$runtime" "$PWD/smoke-desktop.cjs" <<'PY'
import subprocess,sys
subprocess.run(sys.argv[1:],timeout=90,check=True)
PY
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
echo "Mounted image, checking signature"
codesign --verify --deep --strict "$mount/Codex Quota.app"
test -x "$mount/Codex Quota.app/Contents/MacOS/CodexQuota"
test -f "$mount/Codex Quota.app/Contents/Resources/app/main.cjs"
test -L "$mount/Applications"
mounted="$mount/Codex Quota.app/Contents"
lipo "$mounted/MacOS/CodexQuota" -verify_arch "$expected"
lipo "$mounted/Frameworks/Electron Framework.framework/Electron Framework" -verify_arch "$expected"
diff -qr "$ui" "$mounted/Resources/app"
if [[ "$arch" != "$host" ]]; then
  echo "PASS: cross-built $arch DMG has verified architecture, code signature and exact tested resources. No native launch on $host."
  shasum -a 256 "$dmg"
  exit 0
fi
# Start the actual signed app from the mounted image, with the local synthetic session.
export QUOTA_CACHE="$work/packaged-cache"
echo "Checking signed $arch app with isolated offline data"
python3 - "$mount/Codex Quota.app/Contents/MacOS/CodexQuota" <<'PY'
import subprocess,sys,os,json,time,pathlib
cache=pathlib.Path(os.environ["QUOTA_CACHE"])
p=subprocess.Popen([sys.argv[1]],start_new_session=True)
try:
    for _ in range(80):
        if p.poll() is not None:
            raise RuntimeError(f"Early exit: {p.returncode}")
        if any(len(json.loads(f.read_text()).get("events",[]))==12 for f in cache.glob("*.json")):
            break
        time.sleep(0.25)
    else:
        raise RuntimeError("Packaged reader did not index all twelve test events")
    time.sleep(1)
    if p.poll() is not None:
        raise RuntimeError("App exited after indexing")
    print("Index contents verified",flush=True)
finally:
    if p.poll() is None:
        p.terminate()
        try:
            p.wait(timeout=8)
        except subprocess.TimeoutExpired:
            print("Closing the isolated smoke-test process after the quit deadline",flush=True)
            p.kill()
            p.wait(timeout=5)
PY
echo "PASS: mounted DMG ran and indexed the synthetic session on $arch"
shasum -a 256 "$dmg"
