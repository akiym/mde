#!/bin/bash
# production ビルドの bin/mde.app を組み立て、リリースと同じ条件で署名する。
# dev.sh と install-dev.sh が、置き場所へ移す前の組み立てに使う。
#
# ENV_MACOS_CERTIFICATE_P12 と ENV_MACOS_CERTIFICATE_PASSWORD が渡されていれば、release.yml の
# macos job と同じ手順で p12 を一時 Keychain に入れ、その Developer ID で署名する。
# CODESIGN_IDENTITY を指定するとその証明書で、どちらも無ければ ad-hoc で署名する。
set -euo pipefail
cd "$(dirname "$0")/.."

BUILT=bin/mde.app

# release.yml の p12 の import と同じ。違いは、手元の Keychain 検索リストを
# 書き換えたままにしないよう元に戻し、一時 Keychain を消すこと。
CODESIGN_IDENTITY="${CODESIGN_IDENTITY:-}"
if [ -n "${ENV_MACOS_CERTIFICATE_P12:-}" ] || [ -n "${ENV_MACOS_CERTIFICATE_PASSWORD:-}" ]; then
  : "${ENV_MACOS_CERTIFICATE_P12:?ENV_MACOS_CERTIFICATE_P12 is not set}"
  : "${ENV_MACOS_CERTIFICATE_PASSWORD:?ENV_MACOS_CERTIFICATE_PASSWORD is not set}"
  tmp=$(mktemp -d)
  keychain="$tmp/build.keychain-db"
  # 元の検索リストは引用符付きで 1 行 1 件(macOS の bash 3.2 には mapfile が無い)
  original_keychains=()
  while IFS= read -r line; do
    original_keychains+=("$line")
  done < <(security list-keychains -d user | sed 's/^ *"\(.*\)"$/\1/')
  cleanup() {
    security list-keychains -d user -s ${original_keychains[@]+"${original_keychains[@]}"} || true
    security delete-keychain "$keychain" 2>/dev/null || true
    rm -rf "$tmp"
  }
  trap cleanup EXIT
  password=$(uuidgen)
  security create-keychain -p "$password" "$keychain"
  security set-keychain-settings -lut 21600 "$keychain"
  security unlock-keychain -p "$password" "$keychain"
  printf '%s' "$ENV_MACOS_CERTIFICATE_P12" | base64 --decode > "$tmp/cert.p12"
  security import "$tmp/cert.p12" -k "$keychain" -P "$ENV_MACOS_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
  rm -f "$tmp/cert.p12"
  security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$keychain" >/dev/null
  security list-keychains -d user -s "$keychain" ${original_keychains[@]+"${original_keychains[@]}"}
  CODESIGN_IDENTITY=$(security find-identity -v -p codesigning "$keychain" \
    | sed -n 's/.*"\(Developer ID Application: .*\)"/\1/p' | head -1)
  if [ -z "$CODESIGN_IDENTITY" ]; then
    echo "error: no Developer ID Application identity found in the imported p12" >&2
    exit 1
  fi
  echo "signing with: $CODESIGN_IDENTITY"
fi

# create:app:bundle は既存の bundle に上書きで cp するので、前回の残りを混ぜないよう消しておく
rm -rf "$BUILT"
wails3 task darwin:package

# task が付けた ad-hoc 署名を、リリースと同じ条件(Hardened Runtime と entitlements)で付け直す。
# notarize はしない(--timestamp も付けない)
codesign --force --options runtime --entitlements build/darwin/entitlements.plist \
  --sign "${CODESIGN_IDENTITY:--}" "$BUILT"
echo "built $BUILT"
