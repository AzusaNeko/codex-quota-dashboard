#!/bin/bash
set -euo pipefail
tools="$RUNNER_TEMP/preview-tools"
export QUOTA_PROOF_DIR="$PWD/window-proof"
mkdir -p "$QUOTA_PROOF_DIR"
case "$ARCH" in
  arm64) target=aarch64-apple-darwin ;;
  x64) target=x86_64-apple-darwin ;;
  *) exit 1 ;;
esac
lib="$RUNNER_TEMP/libQuotaProof.dylib"
xcrun swiftc -swift-version 5 -emit-library -module-name QuotaProof -o "$lib" "$tools/window.swift" -Xlinker -install_name -Xlinker "$lib"
codesign --force --sign - --timestamp=none "$lib"
node "$tools/probe.cjs"
node --check dist/web/bridge.js
node --check dist/preview-fixture.cjs
cargo rustc --release --locked --target "$target" --manifest-path src-tauri/Cargo.toml --bin CodexQuota -- -C "link-arg=$lib"
apps=(dist/tmp.*/image/"Codex Quota.app")
test "${#apps[@]}" = 1
copy="$RUNNER_TEMP/WindowProbe.app"
ditto "${apps[0]}" "$copy"
cp "${CARGO_TARGET_DIR:-src-tauri/target}/$target/release/CodexQuota" "$copy/Contents/MacOS/CodexQuota"
plutil -replace CFBundleIdentifier -string io.github.azusaneko.codexquota.previewprobe "$copy/Contents/Info.plist"
codesign --force --deep --sign - --timestamp=none "$copy"
node dist/preview-fixture.cjs "$copy/Contents/MacOS/CodexQuota"
(cd preview && shasum -a 256 -c SHA256SUMS.txt)
