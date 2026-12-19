#!/bin/sh
# frontend/packages の editor / markdown を GitHub Packages へ publish する。
# release workflow の workflow_dispatch で同じタグをやり直したときに「既にある版」で
# 落ちないよう、レジストリに同じ版があれば飛ばす。editor は markdown に依存するので
# markdown を先に出す。PUBLISH_DRY_RUN=1 で pnpm publish --dry-run に切り替わる。
set -eu

cd "$(dirname "$0")/../frontend"

registry=https://npm.pkg.github.com

dry_run=
if [ "${PUBLISH_DRY_RUN:-}" = 1 ]; then
	dry_run=--dry-run
fi

for dir in packages/markdown packages/editor; do
	name=$(node -p "require('./$dir/package.json').name")
	version=$(node -p "require('./$dir/package.json').version")
	if npm view "$name@$version" version --registry "$registry" >/dev/null 2>&1; then
		echo "publish-packages: $name@$version is already published, skipping"
		continue
	fi
	echo "publish-packages: publishing $name@$version"
	pnpm --dir "$dir" publish --no-git-checks $dry_run
done
