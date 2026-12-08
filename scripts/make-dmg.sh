#!/bin/bash
# Fabrique les DMG macOS de Synoptique (Apple Silicon + Intel) à partir des .app d'electron-builder.
# Remplace la cible « dmg » d'electron-builder, dont l'outil dmgbuild casse sur les macOS récents.
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=$(node -p "require('./package.json').version")
npx electron-builder --mac dir --arm64 --x64 --publish never

for pair in "mac-arm64:arm64" "mac:x64"; do
  dir=${pair%%:*}; arch=${pair##*:}
  app="release/$dir/Synoptique.app"
  [ -d "$app" ] || continue
  # Signature ad hoc (pas de certificat Apple) : nécessaire pour lancer l'app sur Apple Silicon.
  xattr -cr "$app"
  codesign --force --deep --sign - "$app"
  # Archive utilisée par la mise à jour automatique de l'app
  zip="release/Synoptique-$VERSION-$arch-mac.zip"
  rm -f "$zip"
  ditto -c -k --keepParent "$app" "$zip"
  echo "→ $zip ($(du -h "$zip" | cut -f1))"
  stage=$(mktemp -d)
  cp -R "$app" "$stage/"
  ln -s /Applications "$stage/Applications"
  out="release/Synoptique-$VERSION-$arch.dmg"
  rm -f "$out"
  hdiutil create -volname "Synoptique $VERSION" -srcfolder "$stage" -fs HFS+ -format UDZO -ov "$out" >/dev/null 2>&1 || \
    hdiutil create -volname "Synoptique $VERSION" -srcfolder "$stage" -format UDZO -ov "$out"
  rm -rf "$stage"
  echo "→ $out ($(du -h "$out" | cut -f1))"
done
