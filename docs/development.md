# 開発

ビルドと配布の全体像は [README](../README.md) の「Build」。ここでは開発中に使う手順を書く。
構成と設計上の決まりごと、agent 向けの指示は [AGENTS.md](../AGENTS.md)。

## 必要なもの

- Go(版は `go.mod`)
- Node.js 22 と pnpm(版は `frontend/package.json` の `packageManager`)
- `wails3` CLI。`go.mod` の Wails と同じ版にする:
  `go install "github.com/wailsapp/wails/v3/cmd/wails3@$(go list -m -f '{{.Version}}' github.com/wailsapp/wails/v3)"`
- golangci-lint。版は `mise.toml`、取得元の URL と checksum は `mise.lock` に固定してある(`mise install --locked`)

```sh
cd frontend && pnpm install
wails3 dev                          # リポジトリルートで。Vite は 9245 に立つ
```

Go のサービスのシグネチャを変えたら `cd frontend && pnpm bindings` で `frontend/bindings` を作り直してコミットする。

## 開発ビルド

`scripts/dev.sh` は `scripts/bundle.sh` で production ビルドを組んでから、起動中の mde(名前が mde のプロセスすべて)を止め、
`bin/dev/mde.app` に入れ替えて `open` する。mde が落ちているのは入れ替えのあいだだけで、ビルドが失敗したら動いている方はそのまま残る。

`scripts/bundle.sh` は `wails3 task darwin:package` で `bin/mde.app` を組み、リリースと同じ条件(Hardened Runtime と
`build/darwin/entitlements.plist`)で署名し直す。既定は ad-hoc 署名で、`CODESIGN_IDENTITY` を指定するとその証明書で署名する。

ad-hoc 署名は cdhash がビルドごとに変わるので、入れ直すたびに TCC(ファイルとフォルダなど)の許可が外れる。
普段使いのビルドはリリースと同じ Developer ID で署名して `~/Applications/mde.app` に入れておくと残る:

```sh
op run --env-file=gh-infra.env -- scripts/install-dev.sh
```

`bundle.sh` は `ENV_MACOS_CERTIFICATE_P12` / `ENV_MACOS_CERTIFICATE_PASSWORD` があれば release workflow の macos job と
同じ手順で p12 を一時 Keychain に入れて署名し、終わると Keychain の検索リストを元に戻して一時 Keychain を消す。
notarize はしない(`--timestamp` も付けない)。手元で組んだものには quarantine 属性が付かないので Gatekeeper には止められない。

## ライセンス本文の同梱

`mde.app` には `LICENSE` と、同梱している依存のライセンス本文を `Contents/Resources/ThirdPartyLicenses/` に入れる
(`darwin:create:app:bundle` が `scripts/third-party-licenses.sh` を呼ぶ)。数えるのは、darwin の両 arch に実際にリンクされる
Go モジュールと、Vite がバンドルに入れた npm パッケージ(`frontend/dist/.vite/license.json`)だけ。

Release には SBOM(`mde-<tag>.spdx.json`、SPDX)も付ける。こちらはタグ時点の `go.mod` / `pnpm-lock.yaml` から syft で作る
「ビルド入力」の一覧なので、同梱しているものより広い(Linux / Windows 専用の Go モジュールや devDependencies も入る)。

## テスト・format・lint

git フックは使っていないので、コミット前に以下を手で通す。

```sh
cd frontend && pnpm typecheck && pnpm lint && pnpm format:check && pnpm test
make check test                     # golangci-lint(fmt --diff + run)と go test。整形は make fmt
make check-version                  # build/config.yml と各ビルドアセットの版の一致
```

- Go のフルテストは macOS か、GTK4 + webkitgtk-6.0 の開発ライブラリがある Linux で回す。GTK3 しか無い環境では
  `GOFLAGS=-tags=gtk3 make check test`、gcc の無い環境では `GOOS=windows make check`(Wails の Windows 実装は cgo が要らない)
- `cd frontend && pnpm test:e2e` は Playwright の e2e。Wails 無しで、偽のプラットフォーム層(`VITE_PLATFORM=fake`)に対して走る。
  画素比較(`compare.spec.ts`)があるので macOS で実行する

## CI

GitHub Actions(`.github/workflows/ci.yml`)は push(main)と PR で 4 つの job を回す。PR では force-push で古い run を止める。

- `frontend`(ubuntu): `pnpm typecheck` / `lint` / `format:check` / `test` と、publish 用の emit が通るかを見る `build:packages`
- `go`(ubuntu): GTK4 + webkitgtk-6.0 を入れ、`jdx/mise-action` で golangci-lint を入れて `make check` / `make test` / `make check-version`。
  mise 本体は `version` と `sha256` で固定している
- `e2e`(macOS): Playwright。落ちたら `playwright-report` を artifact に上げる
- `bundle`(macOS): `scripts/bundle.sh`。README の導線と、release workflow の `build` job と同じビルドが通ることを確かめる

`.github/workflows/workflow-audit.yml`(`audit`)は actions の lockfile と zizmor を検査する。zizmor の指摘は main への push のとき code scanning(Security タブ)にも上がる。
`frontend`・`go`・`e2e`・`bundle`・`audit` の 5 つの job が main の required status checks になっている。

action は `.github/workflows/actions.lock` で固定している。workflow の `uses:` を足したり版を上げたりしたら `gh actions-lock` を回して lockfile を同じコミットに含める。
zizmor 1.32 以降は lockfile を読んで `unpinned-uses` を判定するので、`uses:` はタグ参照のままでよく、`.github/zizmor.yml` は置いていない。

## リポジトリ設定

ruleset・environment・secrets などのリポジトリ設定は `gh-infra.yaml` で管理している。secrets の値は `gh-infra.env` に
1Password の参照で書き、`op run` で `ENV_*` に注入して反映する。`gh-infra.env` は commit しない(gitignore 済み)ので、
手元に次の形で作る。`scripts/install-dev.sh` で Developer ID の署名をするときも同じファイルを使う。

```sh
ENV_MACOS_CERTIFICATE_P12=op://<vault>/<item>/MACOS_CERTIFICATE_P12
ENV_MACOS_CERTIFICATE_PASSWORD=op://<vault>/<item>/MACOS_CERTIFICATE_PASSWORD
ENV_APPLE_ID=op://<vault>/<item>/APPLE_ID
ENV_APPLE_TEAM_ID=op://<vault>/<item>/APPLE_TEAM_ID
ENV_APPLE_APP_SPECIFIC_PASSWORD=op://<vault>/<item>/APPLE_APP_SPECIFIC_PASSWORD
```

```sh
op run --env-file=gh-infra.env -- gh infra plan gh-infra.yaml
op run --env-file=gh-infra.env -- gh infra apply gh-infra.yaml
```

既にある secret は値を変えても上書きされないので、値を変えたときは `apply` に `--force-secrets` を付ける。

## リリース

リリースは [tagpr](https://github.com/Songmu/tagpr) が回す。main に変更が積まれると tagpr が release PR(`build/config.yml` と
そこから `scripts/sync-version.sh` が写すビルドアセットの版、`CHANGELOG.md` の更新)を作り、merge すると
`.github/workflows/release.yml` がタグを打ち、次の順に進む。

1. `verify`: タグが main に入っていること、タグと `build/config.yml` の版、ビルドアセットの版の一致を確かめる
2. `create-release`: draft の Release を作る
3. `build`: ad-hoc 署名の universal の `mde.app` を組む(`wails3 task darwin:package:universal`)。並行して `sbom` が SBOM を作る
4. `macos`: `build` と `sbom` の成果物を受け取り、署名・notarize・staple した zip を SBOM と一緒に upload する
5. `packages`: 2 つの npm パッケージを GitHub Packages へ publish する
6. `publish`: draft を解除する

テストは release PR の CI に任せ、release workflow ではやり直さない。リリースビルドはキャッシュを使わない(`cache-mode: none`)。

署名鍵と notarize の資格情報に触れるのは `macos` job だけで、この job では第三者の action も Go・pnpm のビルドも走らせない
(`scripts/release-mac.sh` に `PREBUILT=1` を渡し、`build` job の成果物に署名するだけにしている)。

- 版の正は `build/config.yml` の `info.version`。既定で patch が上がる。minor を上げるなら release PR に `tagpr:minor`、major なら `tagpr:major` ラベルを付ける。それ以外の版にするなら release PR の `build/config.yml` を書き換えて `scripts/sync-version.sh` を実行する。
- notarize 失敗などで焼き直すときは release workflow を `workflow_dispatch` で既存のタグを指定して手動実行する(存在しないタグを指定しても checkout で止まるだけ。main に入っていないコミットのタグは verify job が弾く)。Release は immutable なので、焼き直せるのは draft のまま止まっている間だけ。
- macos job は environment `release` の secrets を使う。`release` の Deployment branches は `main` に限定している。限定しないと、別ブランチからの `workflow_dispatch` でそのブランチの workflow が environment secrets を使えてしまう。
- `macos` job は environment `release` の Required reviewers(`gh-infra.yaml` の `reviewers`)の承認を待つ。run ページの Review deployments で approve するまで始まらず、`publish` は `macos` に依存するので Release も公開されない。`build` job は承認の前に走るので、ビルドが通ったのを見てから承認できる。
- fork からの PR の workflow は、書き込み権限の無い人のものは毎回承認が要る(`gh-infra.yaml` の `fork_pr_approval: all_external_contributors`)。
- tagpr が release PR を作るので、リポジトリ設定の Actions で「Allow GitHub Actions to create and approve pull requests」を有効にしてある(`gh-infra.yaml` の `can_approve_pull_requests`)。

### パッケージ

エディタ部分は `frontend/packages/editor` と `frontend/packages/markdown` の 2 つの npm パッケージに分けてあり、release workflow の
`packages` job が `pnpm build:packages` → `scripts/publish-packages.sh` で GitHub Packages へ publish する(markdown が先)。
`GITHUB_TOKEN` の `packages: write` だけで動く。publish した版は取り消せないので `macos` job の後に回してあり、environment `release` の承認が下りて署名と notarize が通るまで走らない(environment 自体は宣言しないので、Apple の鍵はこの job に渡らない)。既にある版は飛ばすので、同じタグでやり直せる。
`PUBLISH_DRY_RUN=1 scripts/publish-packages.sh` で `pnpm publish --dry-run` になる。

### Releases から入れる

`scripts/install-release.sh` は Releases の zip を `gh` で落として `~/Applications/mde.app` に入れる。
引数なしで最新、タグを渡すとその版になる。同じ版が入っていれば何もしないので、入れ直すときは `-f` を付ける。
mde が起動中なら止めてから実行する。
置き換える前に署名と notarize を検証し、入っている版と Team ID が違えば入れない。
初回(または ad-hoc 署名の開発ビルドが入っているとき)は比べる相手が無いので、署名者を表示して確認を求める。
`MDE_TEAM_ID=<Team ID>` を渡すと、確認の代わりにその Team ID と比べる。

```sh
scripts/install-release.sh          # 最新
scripts/install-release.sh v0.2.0   # 版を指定
```

### Secrets

environment `release` に置く secrets。値の反映は「リポジトリ設定」を参照。

| Secret | 内容 |
|---|---|
| `MACOS_CERTIFICATE_P12` | Developer ID Application 証明書 + 秘密鍵の p12 を base64 化したもの |
| `MACOS_CERTIFICATE_PASSWORD` | p12 のパスワード |
| `APPLE_ID` | notarytool 用 Apple ID |
| `APPLE_TEAM_ID` | Team ID |
| `APPLE_APP_SPECIFIC_PASSWORD` | notarytool 用 app-specific password |

p12 は Keychain Access から書き出すか `security export -k login.keychain -t identities -f pkcs12 -o cert.p12`
で作り、`base64 -i cert.p12 | pbcopy` でコピーして 1Password の項目に貼り付ける。

### 手元で焼く

CI の `macos` job が失敗したときなどに、既存のタグを手元の Mac で焼き直すリトライ経路。タグが存在し、
その Release(draft)が既にあることが前提(`release-mac.sh` が `gh release view` で確認する)。
Release がまだ無ければ先に `gh release create vX.Y.Z --title vX.Y.Z --generate-notes --draft` で
draft を作る。作業ツリーは clean(untracked ファイルも含む)で、HEAD がタグにある必要がある。
SBOM を作るので [syft](https://github.com/anchore/syft) が要る。notarytool の資格情報は一度だけ Keychain に入れる。

```sh
git checkout v0.2.0

xcrun notarytool store-credentials mde-notary \
  --apple-id you@example.test --team-id TEAMID --password <app-specific-password>

SIGN_IDENTITY="Developer ID Application: Your Name (TEAMID)" NOTARY_PROFILE=mde-notary \
  scripts/release-mac.sh v0.2.0
gh release edit v0.2.0 --draft=false
```

## そのほか

- アプリアイコン、Taskfile の `sources`、DMG 用アセットなどビルドアセットの注意は [AGENTS.md](../AGENTS.md) の「開発コマンド」
- 配布しているのは macOS 版だけ。`build/linux` と `build/windows` は Wails のひな形のままで、ビルドも動作も確かめていない
