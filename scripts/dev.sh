#!/bin/bash
# 組み立て直してから起動中の mde を止め、新しいものを起動する。
# 先にビルドしておくことで、mde が落ちている時間をプロセスの入れ替えだけに縮める。
# 止めるのは名前が mde のプロセスすべてなので、`wails3 dev` で動かしているものや
# ~/Applications の mde も一緒に終わる。
#
# 署名は bundle.sh に任せる(証明書を渡さなければ ad-hoc)。~/Applications に入れるのは install-dev.sh。
set -euo pipefail
cd "$(dirname "$0")/.."

if [ $# -ne 0 ]; then
  echo "usage: scripts/dev.sh" >&2
  exit 2
fi

# bundle.sh の出力先。ここは組み立て場所としてだけ使い、起動するのは APP の方
BUILT=bin/mde.app
APP=bin/dev/mde.app

scripts/bundle.sh

killall mde 2>/dev/null || true
# 旧プロセスが確実に終わってから入れ替える(終わる前に open すると旧 mde が前面に出るだけ)
while pgrep -x mde >/dev/null; do sleep 0.1; done

rm -rf "$APP"
mkdir -p "$(dirname "$APP")"
mv "$BUILT" "$APP"
open "$APP"
