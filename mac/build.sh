#!/bin/bash
# Membuat "Jam Malam.app" di mac/build. Butuh Xcode atau Command Line Tools.
set -euo pipefail
cd "$(dirname "$0")/.."
APP="mac/build/Jam Malam.app"
RES="$APP/Contents/Resources"

[ -d node_modules ] || npm install
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$RES/server"

swiftc -O -swift-version 5 -parse-as-library -target "$(uname -m)-apple-macos14.0" ${SWIFT_FLAGS:-} \
  mac/*.swift -o "$APP/Contents/MacOS/JamMalam"
cp mac/Info.plist "$APP/Contents/Info.plist"

# Ikon: satu gambar 1024px diperkecil ke semua ukuran
ICONS="$(mktemp -d)/AppIcon.iconset"
mkdir -p "$ICONS"
for size in 16 32 128 256 512; do
  sips -z $size $size mac/icon.png --out "$ICONS/icon_${size}x${size}.png" >/dev/null
  sips -z $((size * 2)) $((size * 2)) mac/icon.png --out "$ICONS/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$ICONS" -o "$RES/AppIcon.icns"

# Server ikut di dalam app, tanpa dependensi pengembangan
cp -R server.js package.json package-lock.json src public mac/lifeline.mjs "$RES/server/"
[ -f .env ] && cp .env "$RES/server/.env"
(cd "$RES/server" && npm ci --omit=dev --offline --silent 2>/dev/null || npm ci --omit=dev --silent)

codesign --force --deep --sign - "$APP"
echo "Selesai: $APP"
