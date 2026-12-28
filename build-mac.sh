#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
host=$(node -p 'process.arch')
arch="${1:-$host}"
if [[ "$host" != "$arch" ]]; then
 [[ "$host" == x64 && "$arch" == arm64 && "${QUOTA_CROSS_BUILD:-}" == yes ]] || exit 1
fi
case "$arch" in
 arm64) target=aarch64-apple-darwin; expected=arm64; sha=40e5607e5ecb3db9192723776da2d75d966260fc74a7a9e731c1bd67dda96bc8 ;;
 x64) target=x86_64-apple-darwin; expected=x86_64; sha=9e5b2644cf107befb6aefca676b96d3296bc10138096f022ed378d6233ed81f4 ;;
 *) exit 1;;
esac
version=$(node -p 'require("./package.json").version')
node stage.cjs
work=$(mktemp -d "$PWD/dist/tmp.XXXXXX")
dmg="$PWD/dist/CodexQuota-$version-mac-$arch.dmg"
app="$work/image/Codex Quota.app"
bundle="$app/Contents"
resources="$bundle/Resources"
ui="$resources/app"
mkdir -p "$bundle/MacOS" "$ui"
export MACOSX_DEPLOYMENT_TARGET=13.5
rustup target add "$target"
cargo build --locked --release --target "$target" --manifest-path src-tauri/Cargo.toml
cp "${CARGO_TARGET_DIR:-src-tauri/target}/$target/release/CodexQuota" "$bundle/MacOS/CodexQuota"
cp dist/engine/* "$ui/"
cp LICENSE "$ui/"
archive="node-v24.20.0-darwin-$arch"
curl -Lf --max-time 240 --retry 3 --retry-all-errors "https://nodejs.org/dist/v24.20.0/$archive.tar.gz" -o "$work/node.tgz"
echo "$sha  $work/node.tgz" | shasum -a 256 -c -
tar -xzf "$work/node.tgz" -C "$work" "$archive/bin/node" "$archive/LICENSE"
cp "$work/$archive/bin/node" "$ui/node"
cp "$work/$archive/LICENSE" "$ui/LICENSE-node.txt"
iconutil -c icns dist/CodexQuota.iconset -o "$resources/CodexQuota.icns"
plist="$bundle/Info.plist"
cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Codex Quota</string>
<key>CFBundleDisplayName</key><string>Codex Quota</string>
<key>CFBundleIdentifier</key><string>io.github.azusaneko.codexquota</string>
<key>CFBundleExecutable</key><string>CodexQuota</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleIconFile</key><string>CodexQuota.icns</string>
<key>CFBundleShortVersionString</key><string>$version</string>
<key>CFBundleVersion</key><string>$version</string>
<key>LSMinimumSystemVersion</key><string>13.5</string>
<key>LSUIElement</key><true/>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
plutil -lint "$plist"
lipo "$bundle/MacOS/CodexQuota" -verify_arch "$expected"
lipo "$ui/node" -verify_arch "$expected"
codesign --force --sign - --timestamp=none "$ui/node"
codesign --force --deep --sign - --timestamp=none "$app"
codesign --verify --deep --strict "$app"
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
test -f "$mount/Codex Quota.app/Contents/Resources/app/service.cjs"
test -L "$mount/Applications"
mounted="$mount/Codex Quota.app/Contents"
lipo "$mounted/MacOS/CodexQuota" -verify_arch "$expected"
lipo "$mounted/Resources/app/node" -verify_arch "$expected"
diff -qr "$ui" "$mounted/Resources/app"
if [[ "$arch" == "$host" ]]; then
 node smoke-desktop.cjs "$mounted/MacOS/CodexQuota"
 echo "PASS: native Tauri DMG on $arch"
else
 echo "PASS: cross-built $arch DMG verified architecture, signature and resources without native launch"
fi
shasum -a 256 "$dmg"
