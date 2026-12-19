#!/bin/sh
# build/config.yml の info.version を、Wails がビルドアセットに埋め込むバージョン
# 文字列すべてへ書き写す。`wails3 task common:update:build-assets` でも同期できるが、
# あれは build/ios を再生成し entitlements.plist を消すので使わない(AGENTS.md)。
# tagpr の postVersionCommand と CI の同期チェックから呼ばれるので冪等であること。
set -eu

cd "$(dirname "$0")/.."

version=$(sed -n 's/^  version: "\([0-9][0-9.]*\)"$/\1/p' build/config.yml)
if [ -z "$version" ]; then
	echo "sync-version: info.version not found in build/config.yml" >&2
	exit 1
fi

for plist in build/darwin/Info.plist build/darwin/Info.dev.plist; do
	for key in CFBundleShortVersionString CFBundleVersion; do
		perl -0pi -e "s#(<key>$key</key>\s*<string>)[0-9.]+(</string>)#\${1}$version\${2}#" "$plist"
	done
done

perl -pi -e "s#^(version: \")[0-9.]+(\")#\${1}$version\${2}#" build/linux/nfpm/nfpm.yaml
perl -pi -e "s#^(\s*\"(?:file_version|ProductVersion)\": \")[0-9.]+(\")#\${1}$version\${2}#" build/windows/info.json
perl -pi -e "s#(name=\"com\.akiym\.mde\" version=\")[0-9.]+(\")#\${1}$version\${2}#" build/windows/wails.exe.manifest
perl -pi -e "s#(define INFO_PRODUCTVERSION \")[0-9.]+(\")#\${1}$version\${2}#" build/windows/nsis/wails_tools.nsh
# MSIX の Version は 4 桁でないと通らない
perl -pi -e "s#^(\s*Version=\")[0-9.]+(\")#\${1}$version.0\${2}#" build/windows/msix/app_manifest.xml build/windows/msix/template.xml
for pkg in frontend/package.json frontend/packages/editor/package.json frontend/packages/markdown/package.json; do
	perl -pi -e "s#^(  \"version\": \")[0-9.]+(\")#\${1}$version\${2}#" "$pkg"
done
