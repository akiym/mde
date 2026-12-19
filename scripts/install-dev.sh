#!/bin/bash
# 手元のソースから組み立て、Developer ID で署名した mde を ~/Applications に入れる。
#   op run --env-file=gh-infra.env -- scripts/install-dev.sh
# 証明書を持たない人は、Release の成果物を取ってくるだけの install-release.sh を使う。
#
# ad-hoc 署名は cdhash がビルドごとに変わり、入れ直すたびに TCC(ファイルとフォルダなど)の
# 許可が外れるので、ここでは受け付けない。notarize はしないが、手元で組んだものには
# quarantine 属性が付かないので Gatekeeper には止められない。
set -euo pipefail
cd "$(dirname "$0")/.."

if [ $# -ne 0 ]; then
  echo "usage: op run --env-file=gh-infra.env -- scripts/install-dev.sh" >&2
  exit 2
fi
if [ -z "${ENV_MACOS_CERTIFICATE_P12:-}" ] && [ -z "${CODESIGN_IDENTITY:-}" ]; then
  echo "error: no signing certificate; run as: op run --env-file=gh-infra.env -- scripts/install-dev.sh" >&2
  exit 1
fi

BUILT=bin/mde.app
APP_DIR="$HOME/Applications"
APP="$APP_DIR/mde.app"

scripts/bundle.sh

mkdir -p "$APP_DIR"
rm -rf "$APP"
mv "$BUILT" "$APP"
echo "installed $APP"
