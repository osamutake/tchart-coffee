# tchart-coffee

テキストのタイミングチャートを SVG に変換するライブラリ・CLI (`tchart2svg`)・エディタ。npm で公開済みで、利用者がいる。

## 構成

- `src/tchart.ts` (本体)、`src/tchart2svg.ts` (CLI。入口は `bin/tchart2svg.js`)、`src/editor/` (エディタ)、`docs/` (文書の原稿)。
- `lib/` (npm パッケージ)・`site/` (GitHub Pages) は生成物で、git の管理外。
- スクリプトは node で `.ts` を直接実行する。`enum` などの、型を消すだけでは動かない構文は使わない。

## 互換性

- **SVG の出力を変えない**。`spec/expectation/` の期待値の更新 (`pnpm test -u`) は、出力を変えるとユーザーが決めたときだけ行う。
- `require('tchart-coffee')` がクラスそのものを返すこと、`lib/tchart.js`・`lib/tchart.min.js` の名前と、グローバル変数 `TimingChart` を変えない (CDN や script タグから直接参照されている)。`pnpm test:package` が確認する。
- `bin/editor-offline.html` は、古い URL (githack など) からの転送ページ。消さない。

## pnpm プロジェクトの共通ルール

- パッケージマネージャは pnpm を使う。`npm run build` ではなく `pnpm build` のように、`pnpm <script>` で実行する。
- 型の確認 (tsc) とテスト (vitest) の結果は、**`pnpm watch` が書き出すログを読んで知る**。自分で `pnpm check`・`pnpm test:unit` などを走らせない (詳しくは、「型の確認・テストの結果 (`pnpm watch`)」の節)。
- ランタイムで実際に使われる (＝ネイティブ依存などで、バンドルされると壊れる) パッケージが、devDependency 経由の間接依存でしかない場合は、`dependencies` に明示する (pnpm の strict な `node_modules` と、Vite の externalize の判定は、トップレベルの direct dependency が基準のため)。
- pnpm の設定 (`overrides`・`patchedDependencies`・`onlyBuiltDependencies` など) は `pnpm-workspace.yaml` に書く (pnpm 11 からは `package.json` の `pnpm` フィールドは読まれない)。

## コミット時の整形

- `prettier` は、`.git/hooks/pre-commit` が、commit 対象のファイルに、自動でかける (`.git/hooks/` は git 管理外。clone し直したら、`node-project-setup` スキルで、入れ直す)。

## 型の確認・テストの結果 (`pnpm watch`)

- `pnpm check`・`pnpm test`・eslint を、毎回走らせる代わりに、ユーザーが `pnpm watch` (`scripts/watch.mjs`) を起動しておき、結果が、プロジェクト直下の `tsc.log`・`vitest.log`・`eslint.log` に、継続的に、追記される。**AI は、これらのログを読んで、結果を知る** (自分で、`pnpm check`・`pnpm test`・eslint を、走らせない。**tsc は、eslint を兼ねない**ので、`eslint.log` も見る)。
- **ログを読む前に、スキル `pnpm-watch` を使う** (「ログの読み方」: どの行を `grep` するか・実行中の見分け方・失敗の探し方。「待ち方と、再起動の提案」: 結果が出ないときに、待たない・固まったときの `pnpm watch restart …`)。ここには、複製しない。

## 開発サーバーと長いコマンドの扱い

- **`pnpm install`・`prisma migrate`・`pnpm dev` などは、ユーザーが、手元の端末で、実行し、結果を貼る**。AI は、Bash で、実行しようとしない (対話の端末なら、警告やプロンプト (`approve-builds` など) を、見落とさない。`CI=true` や `--reporter=append-only` で、非対話にすると、重要な警告が、隠れる)。「こう実行してください」と、コマンドを示して、結果を待つ。**拒否されたら、同じコマンドを、繰り返さない**。拒否の理由に、結果が、添えられていれば、それを、結果として、扱う。設定ファイル (`pnpm-workspace.yaml` など) や、副作用の、大きいコマンドは、実行の前に、確認を取る。
- dev サーバーを起動したら、**そのプロセスの出力 (`Local: http://localhost:XXXX/`) で、実際のポートを確認する**。ポートを推測しない。`curl` が 200 を返しただけで、自分が起動したサーバーだと、判断しない (同じポートで、別のプロセス、例えば、本番への ssh ポートフォワードが、待ち受けていることがある)。
- プロセスを止める (`kill`) 前に、**実体 (名前・パス・起動時刻) を確認する** (Linux・WSL: `ps -o pid,ppid,pgid,lstart,args -p <PID>`、Windows: `Get-Process -Id <PID> | Select ProcessName,Path,StartTime`)。`ssh`・`plink` などの、ポートフォワードや、自分の操作より前に起動していたプロセスは、触らない (本番への接続を、切るおそれがある)。
- `pnpm install` などの、長いコマンドを、`TaskStop` で止めない (孫プロセスの node が残ると、同じ `node_modules` に、同時に書き込んで、固まる)。止めるなら、子孫ごと止める。Linux・WSL: 上の `ps` で PGID を確かめて `kill -TERM -- -<PGID>`。Windows: `taskkill //PID <n> //T //F` (Git Bash では、`/` を、2 つ)。
