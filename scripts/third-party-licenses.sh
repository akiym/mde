#!/bin/bash
# mde.app に同梱する依存パッケージのライセンス本文を DEST に集める。darwin:create:app:bundle から呼ぶ。
#
#   scripts/third-party-licenses.sh "$PWD/bin/mde.app/Contents/Resources/ThirdPartyLicenses"
#
# frontend の vite build 後(frontend/dist/.vite/license.json がある状態)でしか動かない。
set -euo pipefail
cd "$(dirname "$0")/.."

DEST="${1:-}"
if [ -z "$DEST" ]; then
  echo "usage: third-party-licenses.sh DEST" >&2
  exit 2
fi
# この後リポジトリルートに cd した状態で rm -rf "$DEST" するので、相対パスだと呼び出し元の
# つもりと違う場所を消しかねない。
case "$DEST" in
  /*) ;;
  *)
    echo "error: DEST must be an absolute path (got '$DEST')" >&2
    exit 2
    ;;
esac
NPM_LICENSES="${NPM_LICENSES:-frontend/dist/.vite/license.json}"
if [ ! -f "$NPM_LICENSES" ]; then
  echo "error: $NPM_LICENSES is missing; run the frontend build first" >&2
  exit 1
fi

rm -rf "$DEST"
mkdir -p "$DEST"

copy_license_files() {
  local src="$1" dest="$2" found=0
  for f in "$src"/LICENSE* "$src"/NOTICE* "$src"/PATENTS*; do
    [ -f "$f" ] || continue
    mkdir -p "$dest"
    cp "$f" "$dest/"
    found=1
  done
  if [ "$found" = 0 ]; then
    echo "error: no LICENSE file in $src" >&2
    exit 1
  fi
}

copy_license_files "$(go env GOROOT)" "$DEST/go/std"

# go.mod の require には Linux / Windows でしか使わないモジュールも並ぶので、
# universal バイナリの両 arch に実際にリンクされるものだけを数える。
modules=$(
  for arch in amd64 arm64; do
    GOOS=darwin GOARCH="$arch" CGO_ENABLED=1 go list -deps -tags production \
      -f '{{with .Module}}{{if not .Main}}{{.Path}} {{.Dir}}{{end}}{{end}}' .
  done | sort -u
)
while read -r path dir; do
  [ -n "$path" ] || continue
  copy_license_files "$dir" "$DEST/go/$path"
done <<< "$modules"

# @wailsio/runtime の tarball には LICENSE が入っていない。package.json の license は MIT で、
# 同じ wailsapp/wails リポジトリの Go モジュールに同梱されている LICENSE がその本文。
wails_license="$(go list -m -f '{{.Dir}}' github.com/wailsapp/wails/v3)/LICENSE"

# license.json は Vite の build.license が、バンドルに実際に入ったパッケージだけから作る。
node - "$NPM_LICENSES" "$DEST/npm" "@wailsio/runtime=$wails_license" <<'JS'
const fs = require('node:fs')
const path = require('node:path')
const [src, dest, ...fallbackArgs] = process.argv.slice(2)
const fallbacks = new Map(fallbackArgs.map((a) => {
  const i = a.indexOf('=')
  return [a.slice(0, i), a.slice(i + 1)]
}))
const entries = JSON.parse(fs.readFileSync(src, 'utf8'))
for (const e of entries) {
  if (!e.text && fallbacks.has(e.name)) e.text = fs.readFileSync(fallbacks.get(e.name), 'utf8').trim()
}
const missing = entries.filter((e) => !e.text).map((e) => `${e.name}@${e.version}`)
if (missing.length > 0) {
  console.error(`error: no LICENSE file in ${missing.join(', ')}`)
  process.exit(1)
}
const names = new Map()
for (const e of entries) names.set(e.name, (names.get(e.name) ?? 0) + 1)
for (const e of entries) {
  const dir = names.get(e.name) > 1 ? `${e.name}@${e.version}` : e.name
  fs.mkdirSync(path.join(dest, dir), { recursive: true })
  fs.writeFileSync(path.join(dest, dir, 'LICENSE'), `${e.text}\n`)
}
JS
