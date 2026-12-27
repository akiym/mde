# mde

Wails v3 + React + TypeScript で構築した Markdown エディタ。CodeMirror をベースにしたエディタで、ダークモード対応、自動バックアップ、チェックボックストグル機能を備える。
開発ビルド・CI・リポジトリ設定・リリースの手順は `docs/development.md`。

## 開発コマンド

```bash
cd frontend && pnpm dev          # Vite開発サーバー（ポート9245、WAILS_VITE_PORTで変更可）
wails3 dev                       # Wailsアプリをデバッグモードで起動（リポジトリルート）
EXTRA_TAGS=private_mac_apis wails3 dev   # macOS で Web Inspector（右クリック→検証 / OpenDevTools）を使う場合。タグ無しでは no-op。Safari の開発メニューからの接続はタグ無しでも可
scripts/dev.sh                   # production ビルドを bin/dev/mde.app に組み、起動中の mde（名前が mde のプロセスすべて）を止めて入れ替え、open する。macOS 専用。ad-hoc 署名
op run --env-file=gh-infra.env -- scripts/install-dev.sh   # 同じビルドを Developer ID で署名して ~/Applications/mde.app に入れる（証明書が無いと失敗。notarize はしない）。組み立てと署名は両方とも scripts/bundle.sh
cd frontend && pnpm test         # vitest
cd frontend && pnpm typecheck    # tsc --noEmit
cd frontend && pnpm lint         # oxlint（lint:fix で自動修正）
cd frontend && pnpm format:check # oxfmt（format で整形）
cd frontend && pnpm test:e2e     # Playwright（VITE_PLATFORM=fake pnpm dev に対して実行。macOSで実行すること）
make check                       # golangci-lint（整形検査 fmt --diff + linters。govet 含む）
make fmt                         # golangci-lint fmt で整形を適用
make test                        # go test ./...
make check-version               # build/config.yml と各ビルドアセットの版の一致（scripts/sync-version.sh）
cd frontend && pnpm bindings     # Goサービスのシグネチャを変えたら実行してコミット
cd frontend && pnpm build:packages  # editor / markdown を dist に emit（publish 用。CI でも走る）
```

- golangci-lint は PATH から使い、バージョンは `mise.toml` に固定し、取得元の URL と checksum は `mise.lock` に固定（ルートで `mise install --locked`）。版を上げたら `mise lock` で `mise.lock` も更新してコミットする。CI の mise 本体は `ci.yml` の `jdx/mise-action` に `version` と `sha256` で固定している。設定は `.golangci.yml`（revive の `exported` は除外。export した識別子に what コメントを強いるのは「非自明な why だけ」の規約と逆行するため）。Makefile にあるのは Go 側の検査だけで、ビルド・パッケージ・dev は Wails の Taskfile（`wails3 task`）に任せている
- Go のフルテスト（`make check` / `make test`）は macOS（または GTK/WebKit 開発ライブラリのある環境）が必要。Linux では Wails が既定で GTK4/webkitgtk-6.0 を要求するので、GTK3 しかない sandbox では `GOFLAGS=-tags=gtk3 make check test`。gcc のない環境では `GOOS=windows make check`（Wails の Windows 実装は cgo 不要なので GUI 側まで型検査できる。テストは `go test ./internal/note/ ./internal/scope/ ./internal/services/ ./internal/watch/` と `go test -tags nogui ./internal/windows/` に絞る）
- アプリアイコンの元は Icon Composer 文書 `build/appicon.icon`（macOS 26 の Liquid Glass 用）と、それ以外の環境向けの平面版 `build/appicon.png`。`wails3 task common:generate:icons` が macOS 26 + Xcode 26 では actool で `build/darwin/Assets.car` と `icons.icns` を作り、それ以外では `appicon.png` から `icons.icns` と `windows/icon.ico` を作る（`Assets.car` は作れない）。CI の macOS runner（macos-15）では後者に落ちるので、`appicon.icon` を変えたら Mac で `common:generate:icons` を走らせ `Assets.car` をコミットする。plist の `CFBundleIconName`（`appicon`）はこの `Assets.car` の中の名前を指す
- `common:build:frontend` の `sources` は `frontend/` 直下・`src`・`bindings`・`packages/*` を列挙している(`**/*` から `node_modules` を除く形にしない)。Task は除外より前に一致した全ファイルを stat し、1 つでも失敗するとそのパターンを黙って捨てる。`node_modules` に切れた symlink が 1 つあるだけでソースが 0 個になり、`dist` がある限りフロントエンドが再ビルドされなくなる(`.task/checksum/build-frontend-*` が `99aa06d3014798d86001c324468d497f` = 空入力のハッシュならこの状態)。`frontend/` 直下にビルド入力のディレクトリを足したら `sources` にも足す
- DMG 用アセット（`build/darwin/dmg-*`）は Wails のロゴ入りだったためコミットしていない。DMG を作る場合は事前に用意する（無いと `create:dmg` は失敗する）。

### コミット前のチェック

git フックは使っていないので、コミット前に以下を手で通す。

```bash
cd frontend && pnpm typecheck && pnpm lint && pnpm format:check && pnpm test
make check test                  # 整形は make fmt。環境に応じて上記の GOFLAGS / GOOS に読み替える
```

## CI / リリース（.github/workflows）

job の構成とリリースの流れは `docs/development.md` の「CI」「リリース」。ここには変更するときに守ることだけを書く。

- バージョンの正は `build/config.yml` の `info.version` だけ(tagpr が書き換える)。`Info.plist` / `Info.dev.plist` / `nfpm.yaml` / `windows/` の `info.json`・`wails.exe.manifest`・`nsis/wails_tools.nsh`・`msix/*.xml` / `frontend/package.json` / `frontend/packages/*/package.json` は `scripts/sync-version.sh` で同期する（tagpr の `postVersionCommand`）。バージョンを手で変えたらこのスクリプトを実行する。`CHANGELOG.md` も tagpr が更新するので手で書き換えない
- `uses:` はタグ参照のままにし、commit への固定は `.github/workflows/actions.lock`（`gh actions-lock`）が担う。action を足したり上げたりしたら lockfile も同じコミットで更新する（`workflow-audit.yml` の `audit` job が `--verify` で検証し、続けて zizmor を流す）。サンドボックスの `gh` は 401 で `gh actions-lock` が動かないので、`api.github.com` を無認証の curl で引いて SHA / owner_id / repo_id を手で組み、CI の workflow-audit に最終確認を任せる
- zizmor 1.32 以降は lockfile を読んで `unpinned-uses` を判定するので `.github/zizmor.yml` は置いていない。手元で回すときは `zizmor --no-online-audits .`
- cache は release / workflow-audit に `cache-mode: none`、`ci.yml` は未指定のまま（明示的 write は pull_request の読み取り専用既定を上書きするため書かない）
- `release.yml` の `macos` job は署名鍵を扱う。第三者の action も Go・pnpm のビルドも足さない(ビルドは `build` job、SBOM は `sbom` job で済ませ、artifact で渡す)。`darwin:sign:notarize` task は `package` に依存して universal バイナリを上書きするので使わず、`scripts/release-mac.sh` が codesign / notarytool / stapler を直接呼ぶ
- job を足したり名前を変えたりしたら `gh-infra.yaml` の required status checks(`contexts`)も合わせる

## アーキテクチャ

### フロントエンド構成（frontend/）

- **frontend/src/App.tsx**: アプリケーションのルート。設定パネルとMarkdownエディタを統合し、メニューイベントリスナーやバックアップ復元ロジックを管理
- **frontend/src/main.tsx / root.tsx**: `platform.window.name` で `App` と `NoteApp`（フローティングノート。名前は `note`）を出し分ける。`NoteApp` は `App` の起動処理（last-file 復元・バックアップ・サイドバー等）を走らせない。フォントと行高さはエディタの設定に従うが、大きさだけノート専用（`mde-note-font-size`、既定 13px、`Cmd+=` / `Cmd+-` / `Cmd+0` でズーム。ノートは折りたたみを無効にしているので同じキーの折りたたみとは衝突しない）。本文は localStorage の `mde-note-content`（Clear App Data では本文は `localStorage.clear()` で消え、`App` が別に `platform.note.reset()` でホットキーと枠を既定へ戻す。保存待ちの本文は 500ms の遅延のほか、隠れたとき・blur・pagehide でも書き出す）。`--note-drag-height`（`App.css`）は上端のドラッグ帯で、Go の `InvisibleTitleBarHeight` と揃える
- **frontend/src/components/MarkdownEditor.tsx**: `@akiym/mde-editor` の `createMarkdownEditor` を呼ぶ薄い React ラッパー。自動保存・バックアップ・ステータスバー・メニュー購読を担う
- **frontend/src/components/SettingsPanel.tsx**: フォント設定とテーマモードの設定UI
- **frontend/src/platform/**: プラットフォーム抽象層。`wails.ts` が本実装、`fake.ts` がテスト用。**Wails のランタイム/バインディングを `platform/` 以外から import しない**
- **frontend/bindings/**: `wails3 generate bindings -ts` の生成物（`pnpm bindings`）。手で編集しない。コミットする。oxlint/oxfmt は `ignorePatterns` で除外済み。Goサービスのシグネチャを変えたら再生成してコミット
- **frontend/dist/.gitkeep**: `//go:embed all:frontend/dist` をコンパイルできるようにするためだけに存在する（dist はそれ以外 ignore）

### エディタパッケージ（frontend/packages/editor、`@akiym/mde-editor`）

- CodeMirror のプラグイン・キーマップ・テーマ・検索パネルはすべてここにある。`createMarkdownEditor({ parent, appearance, host?, ... })` が公開 API
- **`react` / `react-dom` / `@wailsio/*` / `frontend/src/**` を import しない**（oxlint の `no-restricted-imports` と `tsconfig` の `rootDir` で機械的に禁止）。OS 依存は `EditorHost`（`openUrl` / `imageUrl` / `attachSaveSvgMenu`）で注入し、Wails 版の実装は `frontend/src/lib/editorHost.ts`
- CSS は `@akiym/mde-editor/styles.css`（`App.css` が import）。`document.body` 直下に出す要素の暗色化は `html.dark` ではなく `EditorView.darkTheme` から付ける `cm-dark` クラス
- 開閉状態は `FoldState`(`{ line, text }[]`)として `folds` / `onFoldChange` / `getFolds` / `setFolds` / `setDoc` の `folds` で出し入れする。エディタは保存先を持たない。mde アプリは `frontend/src/lib/foldStorage.ts` が localStorage の `mde-fold-state` にファイルパスごと(200 件まで)で持つ。照合は行番号 + 行の文字列で、ファイルは外で書き換わるので文字オフセットの `foldState.toJSON` は使わない
- テストはルートの `pnpm test` で一緒に走る。`pnpm typecheck` もルートとパッケージの両方を検査する
- `@akiym/mde-editor` / `@akiym/mde-markdown` として GitHub Packages に publish している。開発時の `exports` は `src/index.ts` を指したままで、tarball だけ `publishConfig.exports` が `dist/` を指す（pnpm が publish 時に差し替える）。`dist/` は `pnpm build:packages`（`tsconfig.build.json`、editor は markdown を project references で参照）で emit する。版は `build/config.yml` から `scripts/sync-version.sh` で同期されるので手で変えない
- 利用側は `.npmrc` に `@akiym:registry=https://npm.pkg.github.com` と `//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}`（`read:packages` 権限の PAT）を置いて `pnpm add @akiym/mde-editor` する。CodeMirror と lezer は `instanceof` で拡張を判定するので、利用側のバンドラでも `@codemirror/*` / `@lezer/*` を 1 本に dedupe すること（`frontend/vite.config.ts` の `CODEMIRROR_PACKAGES` と同じ理由）

### Markdown 描画パッケージ（frontend/packages/markdown、`@akiym/mde-markdown`）

- 装飾の計算(`DecorationSource`)と、それを CodeMirror 無しで HTML にする描画器 `renderMarkdown(doc, { dark?, plugins?, headingIds? })`。`defaultSources` の先頭は `highlightSource`(editor の `syntaxHighlighting` が `Prec.high` なのに合わせる)で、順序が優先順位
- **`@codemirror/view` を import しない**(DOM の構築は `src/compose.ts` が `RangeSet.spans` の手順を写している)。editor 側は `@akiym/mde-editor` の `decorationPlugin(source, mount?)`(複数行の replace は `decorationField`)で同じ source を拡張にする
- 描画結果を DOM に入れたら `hydrateCheckboxes(root)` を呼ぶ。コードフェンスの言語は `renderMarkdown` が先読みする(同期版は `renderMarkdownSync` + `preloadCodeLanguages`)
- editor との一致は 2 段で確かめる。`packages/editor/src/renderParity.test.ts`(jsdom で実 `EditorView` の DOM と比較)と、画素比較の e2e `pnpm test:e2e -- compare.spec.ts`(`frontend/e2e/compare/`)。後者は macOS でだけ走らせる

### カスタムフック

- **useFileOperations**: ファイルの開く・保存・名前を付けて保存を管理。`platform` 層（Go の `DialogService` と `FileService`）を使用
- **useFontSettings**: フォントファミリー、サイズ、行高さの設定をlocalStorageで永続化
- **useExternalChanges**: 開いているファイルが外で書き換えられたら読み直す。Go の監視(`internal/watch`)から届く `file-changed` は「何か起きた」という合図だけで、取りこぼしも自分の保存による空振りもあるので、変わったかどうかは `platform.fs.stat` の mtime と内容で決める(ウィンドウの focus 時にも同じ確認をする)。未編集なら黙って読み込み、未保存の編集があれば尋ねる。消されたら本文を残して未保存扱い(`useFileOperations` の `isMissing`)。エディタからの保存(自動保存・Cmd+S)は `saveUnlessChanged` を通し、直前に同じ確認をして、確認と書き込みを 1 列に並べる(待っている間に本文が読み直された保存は捨てる)。読み直しは `setContent` + `setSavedContent` で、エディタは `setDoc` の行単位の差分(`replacedRanges`)で当てるのでカーソル・畳み・undo が残る。`MarkdownEditor` は本文が `savedContent` と同じになる差し替えを保存し直さない(書き戻すと、その間に外で入った次の変更を上書きする)
- **useBackup**: エディタの内容を1秒間隔で自動バックアップ。アプリ起動時にバックアップからの復元を提案
- **useDarkMode**: ダークモード設定(system/light/dark)を管理しシステム設定の変更を監視

### Goバックエンド

- **main.go**: `application.New`、サービス登録、メニュー設定、最初のウィンドウ `main` の生成
- **internal/menu**: メニュー構築。クリックは `app.Window.Current().EmitEvent("menu-xxx")`
- **internal/windows**: ウィンドウ生成、クローズ承認フック（`close-requested` → フロントエンドが `WindowService.CloseCurrent`）、ファイルドロップ（`file-drop`。emit 前に `acceptDropped` がスコープ外のファイルをネイティブの確認ダイアログで尋ね、承認されたファイルだけをスコープへ追加。Wails はネイティブのドロップを webview のスクリプト経由で Go に戻す（runtime の `Window` method 50）ので、届くパスは webview が自称したものでしかない。確認なしに許可しないこと）、`Prompter`（Wails のネイティブファイルダイアログ）
- **OS からのファイルオープン**（`open -a mde foo.md`）: `main.go` が `ApplicationOpenedWithFile` を `Manager.OpenFile` へ渡す。Go は通常ファイルとディレクトリだけを受け付け、スコープへ追加して（ファイルはその 1 つ、ディレクトリは配下を再帰で）`OpenQueue`（`internal/windows/opened.go`。ファイル用とディレクトリ用の 2 本）に積み、エディタウィンドウ 1 つへ `open-files` を送る。イベントは合図だけで、パスは `WindowService.TakeOpenedFiles` / `TakeOpenedDirectories` で取り出す。ディレクトリ（`open -a mde notes/`）は Open Folder と同じくそのウィンドウのサイドバーのルートになり（`useSidebar` の `openFolderAt`）、まとめて届いたら最後の 1 つを使う（アプリを起動した依頼はフロントエンドが購読する前に届くので、`useWindowLifecycle` が起動時の復元の後にも一度取りに行く）。`.md` の関連付け（`fileAssociations`）は入れていない
- **internal/services**: `FileService`（fs。許可の追加は公開しない。`ForgetAllowedDirectories` は Clear App Data 用）、`DialogService`（ファイルダイアログを Go で開き、選ばれたパスだけをスコープへ追加）、`LocalFileService`（`/local-file` で画像だけを配信。`image/*` 以外は 404、`nosniff` と `CSP: sandbox` 付き）。読み書きの前に `requireRegular` で通常ファイルか確かめる（FIFO は open が戻らない）
- **`services.RuntimeGuard`**（`Assets.Middleware`）: `/wails/runtime` への要求のうち、POST かつ `x-wails-client-id` ヘッダ付きで、`Origin` が無いかアプリ自身のもの以外を 403 にする。Wails はこのエンドポイントでメソッドもオリジンも見ず、ボディが空ならクエリから呼び出しを読むので、ガードが無いと画像・CSS の `url()`・遷移先のページの GET だけで Go のサービスを呼べる（スクリプト不要なので CSP では止まらない）。dev で runtime 呼び出しが 403 になるなら `appOrigins` を確認する
- **internal/watch**: GUI 非依存のファイル監視。`rjeczalik/notify`(macOS は FSEvents、Linux は inotify、Windows は ReadDirectoryChangesW。Wails に実行時の監視 API は無い)で、ファイルではなく親ディレクトリを見る(rename による保存でファイルが入れ替わっても監視が切れないように)。キー(ウィンドウ名)ごとに 1 ファイルで、100ms の間の通知を 1 回にまとめる。`WindowService.WatchCurrentFile` が呼び出し元のウィンドウの監視先を差し替え(スコープを確認する。空文字でやめる)、`Manager` がそのウィンドウへ `file-changed` を送り、close 承認時に監視を外す。イベントにパスも内容も載せず、読むのは `FileService` 経由だけ
- **internal/scope**: ファイルとディレクトリの許可リスト。ファイルを選ぶ経路（`OpenFile` / `SaveFile` / 確認済みのドロップ / OS からのオープン）は `AllowFile` でそのファイル 1 つだけを、フォルダを選ぶ経路（`OpenDirectory` / OS からのディレクトリのオープン）だけが `Allow` で配下を再帰で許可する（`~/todo.md` を開いただけでホーム全体を渡さないため）。`Checked` は読み書き用、`CheckedAsset` は `/local-file` の画像用で、許可したファイルのディレクトリ以下も通す（本文の相対パスの画像のため。読み取り専用で `image/*` に限る経路以外では使わない）。`scope.Load` で `os.UserConfigDir()/mde/allowed-directories.json`（`{"directories":[],"files":[]}`。以前の版が書いた配列だけの形はディレクトリの一覧として読む）に永続化し、再起動後の last-file / サイドバー復元で再許可を要求しなくて済むようにしている。**フロントエンドからスコープを広げる API は無い**（webview 上の XSS がホーム全体を読めないようにするため）。広げるのはダイアログ・確認済みのドロップ・OS からのオープンだけ。Windows では、許可の無い共有（`\\host\share`）のパスは解決する前に断る（`EvalSymlinks` が触れるだけで相手のホストへ接続し、資格情報を送るため）
- **internal/note**: GUI 非依存のノートの状態。`os.UserConfigDir()/mde/note.json`（枠・表示中か・ホットキー）、枠が画面と重なるかの判定、グローバルホットキーの付け替え（新しい方を登録してから古い方を外す。失敗しても動いている方を残す）。ホットキーは `ValidateAccelerator` で絞る（F1〜F12 は修飾キー 1 つ以上、それ以外は 2 つ以上で、macOS の Cmd+Shift だけは不可。設定画面の `acceleratorFromKeyEvent` も同じ規則。規則に反する保存値は `Start` が登録せず `Status().Error` に出す）
- **internal/windows のノートパネル**（`note.go`、macOS では NSPanel）: `Manager.Create` とは別経路で作り、閉じずに隠す（`WindowClosing` を `Cancel` して `Hide`）。名前 `note` は予約で、`WindowService` はこの名前のウィンドウを作らせない。保存枠は起動後（`RestoreVisibility`）に `SetSize` → `SetPosition` で当て直す。作成時のオプションの幅と高さは内容領域で、`Bounds()` の枠（タイトルバー込み）と違うので、作成時に渡すのは近似だけ（アプリ開始前は `SetSize` / `SetPosition` も画面一覧も使えない）。画面との照合は表示のたびと、起動時（画面一覧が空なら最大 2 秒待つ）に行い、外れていれば既定枠の中央へ戻す。`Toggle` / `Hide` は mutex で直列化していて、Wails のメインスレッド待ち呼び出しを抱えたまま持つので、メインスレッドから呼ぶと詰まる（ホットキー・メニュー・ウィンドウフック・バインド済みサービス・アプリイベントはどれも別 goroutine）。終了時は `quitting` を立てて close を通し、非表示として保存しない
- **`windows.NoteService`**: ホットキーの取得・設定、`Reset`（ホットキーと枠を既定へ。表示状態は触らない）、`Hide`。`application.New` の後に `Note` を差す
- 隠したノートがアプリを生かし続けるので、`ApplicationShouldTerminateAfterLastWindowClosed` は効かない。`Manager` は最後のエディタウィンドウの close 承認後（`Closings`。ほぼ同時に閉じたウィンドウ同士が互いを残っているとみなさないよう、閉じかけのものを除いて数える）に `app.Quit` を明示的に呼ぶ（フック外の goroutine で）
- ホットキーは `ApplicationStarted` 後に登録する。開始前の登録はキューに積まれるだけで OS の拒否が返らず、`Status().Error` に載らない
- `github.com/wailsapp/wails/v3/pkg/application` を import するのは `main`、`internal/menu`、`internal/windows` のみ。`internal/note`、`internal/scope`、`internal/services`、`internal/watch` は GUI 非依存（`DialogService` は `services.FilePrompter` インターフェイス越しに `windows.Prompter` を使う）。`internal/windows/{manager,service,prompter,note,noteservice}.go` は `//go:build !nogui`
- Wails の `Window.EmitEvent` は `sender` 付きで**全ウィンドウ**に配信される。`frontend/src/platform/wails.ts` が sender で絞り込む（`isForThisWindow`）。Go→JS のイベントを追加するときもこの不変条件を守ること
- `wails3 task common:update:build-assets` は `build/ios/` を再生成し、`build/linux/nfpm/nfpm.yaml`・`build/windows/info.json`・`build/windows/nsis/wails_tools.nsh` をテンプレートで上書きする。実行した場合は `build/ios` を再削除し、上書きされたファイルを git から復元すること（できれば実行しない）

### エディタの特殊機能

1〜3 は `frontend/packages/editor/src/` に、4（自動バックアップ）はアプリ側のラッパー（`frontend/src/components/MarkdownEditor.tsx` / `useBackup`）に実装されている。

1. **空白文字可視化**:
   - タブ文字は `»` で表示
   - 行末の2個以上の連続スペース(Markdown改行記号)は青い `·` で表示（コードブロックの中は改行にならないので赤）
   - その他の行末スペースは赤い `·` で表示

2. **チェックボックストグル**:
   - `Cmd+Shift+U`: `[ ]` ↔ `[x]` の切り替え

3. **チェックボックスのTab処理**:
   - 空のチェックボックス行末でTabを押すと2スペースのインデントを追加

4. **自動バックアップ**:
   - コンテンツ変更後1秒で自動バックアップ
   - アプリ起動時にバックアップがあれば復元を提案

5. **修飾キー無しの矢印キーはリスト操作**（意図した仕様。バグではない）:
   - `↑` / `↓` はリスト項目の入れ替え、`→` / `←` は行のインデント / アウトデント。カーソル移動には使わない
   - 非リスト行では `↑` / `↓` はキーを消費して何もしない。`→` / `←` は通常の行もインデントする
   - `packages/editor/src/editor.test.ts` の「修飾キー無しの矢印キーはリスト操作（仕様）」で固定している。変えるときはそこと SettingsPanel のヘルプを合わせて更新する

6. **リストの記号で開閉**（`listFoldHandles.ts`。範囲の計算は `foldRange.ts`、ガターとプレースホルダは `foldGutter.ts`、キー操作とカーソル補正は `listFolding.ts`）:
   - 子を持つリスト項目の記号（`•` や `1.`、カーソルのある行では生の `-`）を押すと開閉する。Option を押しながらだと子孫ごと
   - リストの畳みは親の行末から最後の子まで。親の行は普通に編集できる行のまま残り、プレースホルダは出さず、記号の後ろの薄い円で示す（見出しの畳みは行頭からで、プレースホルダを出す。`isListFold` は始点が行末かどうかで見分ける）
   - 畳んだ項目の行末では、Enter は隠れた子の後ろに次の項目を作り、Delete / Ctrl+D / Ctrl+K は子を消さずに開く（`foldedListItemKeymap`）

## 技術スタック

- **ビルドツール**: Vite, pnpm, Task (wails3 task)
- **フロントエンド**: React 19, TypeScript, Tailwind CSS v4
- **エディタ**: CodeMirror 6
- **デスクトップフレームワーク**: Wails v3 (v3.2.0)
- **バックエンド**: Go
- **Linter**: oxlint（整形は oxfmt）

## 注意事項

- ビルド(`pnpm build`, `wails3 build`, `wails3 package`, `wails3 dev`, `scripts/dev.sh`, `scripts/install-dev.sh`等)は実行しないこと
- TypeScriptは厳格モード有効(`strict: true`)
- エディタテーマとハイライトはダークモード対応で動的に切り替え可能
- localStorageを使用した設定とバックアップの永続化
- メニューイベントは `platform.window.onMenu` で購読する（実装は `@wailsio/runtime` の `Events.On`）
- ノートがキーウィンドウのとき、メニューイベントはノートに届く。ノートが購読するのは `menu-close-window`（隠す）だけ。キーウィンドウが無いときの送り先（`menu.emit` のフォールバック）からはノートを除く
- codemirrorのkeymapを追加した場合はSettingsPanelにヘルプを追加すること
- 本番ビルドでは devtools が無効（必要なら `-tags devtools`）
- `platform.dialog.ask` の `kind` は Wails では表示に反映されない
