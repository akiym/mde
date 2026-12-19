# ビルド・パッケージ・dev は Wails の Taskfile（wails3 task build / package / dev）に
# あるので、ここは Go 側の検査だけ。フロントエンドは frontend/ で pnpm を使う。

.PHONY: all test fmt check check-version

all: check test

# gcc の無い環境では Wails の pkg/application が型検査できない。
# GOFLAGS=-tags=gtk3（GTK3 だけの Linux）や GOOS=windows（cgo 不要。gcc 無しの
# sandbox 向け。check のみ）で回避する。
test:
	go test ./...

# golangci-lint comes from PATH; the version is pinned in mise.toml.
fmt:
	golangci-lint fmt

# `run` does not check formatting, hence both steps.
check:
	golangci-lint fmt --diff
	golangci-lint run

# build/config.yml の info.version と各ビルドアセットの版が揃っているか。
# ずれていたら scripts/sync-version.sh が書き換えるので、差分が出たらコミットする。
# 作業中の無関係な変更で落ちないよう、diff はスクリプトが書き換えるファイルに絞る。
VERSION_FILES := build/darwin/Info.plist build/darwin/Info.dev.plist \
	build/linux/nfpm/nfpm.yaml build/windows/info.json build/windows/wails.exe.manifest \
	build/windows/nsis/wails_tools.nsh build/windows/msix/app_manifest.xml build/windows/msix/template.xml \
	frontend/package.json frontend/packages/editor/package.json frontend/packages/markdown/package.json

check-version:
	./scripts/sync-version.sh && git diff --exit-code -- $(VERSION_FILES)
