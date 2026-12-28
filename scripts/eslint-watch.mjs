/**
 * eslint を、監視モードで、動かす (eslint には、監視モードがないため。スキル `pnpm-watch` のひな形)。`watch.mjs` が、タスク `lint`
 * として、起動し、出力を `eslint.log` に、書き出す。プロジェクトの `scripts/eslint-watch.mjs` に、コピーして使う。
 * 元は、mycms の `scripts/eslint-watch.ts` (TypeScript 版。変えたら、両方に反映する)。ESLint 9 以上 (flat config)・Node 20 以上。
 *
 * - 起動時に、プロジェクト全体を、1 回、lint する (`eslint .` と同じ対象。キャッシュ `node_modules/.cache/watch/eslint-cache` を、使う)。
 * - そのあとは、`fs.watch` で、変わったファイルだけを、lint し直す (保存が続いても、少し待って、まとめる)。
 *   `CONFIG_FILES` が、変わったら、設定を、読み直して、全体を、lint し直す。
 * - **ファイルごとの結果を、覚えておき、毎回、プロジェクト全体の、合計を出す** (変わったファイルだけでなく、問題が残っている、
 *   ほかのファイルも、一覧に出す)。ほかのファイルに、依存する規則 (型の情報を使う規則) の結果は、そのファイルを、
 *   保存し直すまで、古いままのことがある (気になれば、`pnpm watch restart lint`)。
 * - 1 回の実行の、区切り (`svelte-check --output machine` に、そろえる。行頭は、エポックのミリ秒):
 *     <ms> START <n> FILES <file> <file> …   (lint したファイル。全体のときは `START ALL FILES` で、並べない)
 *     … 問題のあるファイルの、一覧 (stylish の形式) …
 *     <ms> LINTED <n> FILES <e> ERRORS <w> WARNINGS <f> FILES_WITH_PROBLEMS
 *   `LINTED` の数は、プロジェクト全体 (覚えている結果の合計)。最新の結果は `grep LINTED eslint.log | tail -n 1`。
 * - **lint 自体が失敗した** (設定の読み込み・パーサーの失敗など) ときは、`LINTED` の行の末尾に ` FAILED` が付く。
 *   数は、当てにならない (全体の lint の失敗なら、0 になる)。原因は、直前の `ESLINT FAILED:` の行。
 */
import { existsSync, rmSync, statSync, watch } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { ESLint } from 'eslint';

// ---- プロジェクトごとに、書き換える ----

/** lint の対象の、拡張子 (`eslint .` が、見るもの) */
const EXTENSIONS = /\.(?:[cm]?[jt]sx?|svelte|vue)$/;
/** 監視しない、フォルダ (`.gitignore` の除外より、先に、安く、ふるい落とす) */
const SKIP_DIRS = new Set(['node_modules', '.git', '.svelte-kit', 'lib', 'site']);
/** 変えたら、設定を、読み直して、全体を lint し直す、ファイル (ルート直下) */
const CONFIG_FILES = new Set(['eslint.config.js', 'eslint.config.mjs', 'eslint.config.ts', '.gitignore']);

// ---- ここから下は、そのまま ----

const ROOT = process.cwd();
/** 保存が続いたときに、まとめるための、待ち時間 */
const DEBOUNCE_MS = 300;
const CACHE_DIR = join(ROOT, 'node_modules', '.cache', 'watch');
const CACHE_FILE = join(CACHE_DIR, 'eslint-cache');

/**
 * ESLint のキャッシュは、インスタンスが、それまでに lint した、**すべての**ファイルを覚えていて、lint が終わるたびに、
 * それらの mtime を、**その時点の値**に、書き直す (結果は、古いまま。file-entry-cache の `reconcile()`)。
 * 1 つのインスタンスを、使い回すと、ほかのファイルの lint 中に、保存したファイルに、古い結果が、新しい mtime で、残り、
 * 以後、キャッシュに当たり続ける (再起動しても、消えない)。そのため、
 * - 全体の lint は、そのたびに、新しい、キャッシュありの、インスタンスで行う (再起動を、速くするため)
 * - 変わったファイルの lint は、キャッシュなしの、インスタンスで行う (キャッシュの mtime は、古いまま残るので、
 *   次の全体の lint で、lint し直される)
 */
function createFullEslint() {
	return new ESLint({ cache: true, cacheLocation: CACHE_FILE });
}

function createEslint() {
	// cache: false の ESLint は、lint のたびに、cacheLocation のファイルを、消す。
	// 省略すると、既定の `.eslintcache` が、消されるので、作られることのない、専用のパスを渡す
	return new ESLint({ cache: false, cacheLocation: join(CACHE_DIR, 'eslint-cache-unused') });
}

let eslint = createEslint();
/** @type {Map<string, { errors: number; warnings: number; result: import('eslint').ESLint.LintResult }>} ファイル (絶対パス) → 問題。問題のないファイルは、持たない */
const problems = new Map();

/** @param {import('eslint').ESLint.LintResult[]} results 結果を、覚えている表に、反映する */
function remember(results) {
	for (const result of results) {
		const errors = result.errorCount + result.fatalErrorCount;
		const warnings = result.warningCount;
		if (errors + warnings === 0) problems.delete(result.filePath);
		else problems.set(result.filePath, { errors, warnings, result });
	}
}

/**
 * 全体の lint の、最中に、保存されたファイルは、キャッシュに、古い結果が、新しい mtime で、残りうる。
 * そのファイルは、lint し直す (表示を、正しくする) とともに、キャッシュを、捨てる (次の全体の lint が、遅くなるだけ)。
 * lint は、ほぼ同期で、進むので、`fs.watch` の通知は、lint が終わってから、届く。通知ではなく、mtime で、確かめる。
 * @param {import('eslint').ESLint.LintResult[]} results
 * @param {number} startedAt
 */
function discardCacheIfChanged(results, startedAt) {
	lintedMtimes.clear();
	const changed = [];
	for (const { filePath: file } of results) {
		const stat = statSync(file, { throwIfNoEntry: false });
		if (stat === undefined || stat.mtimeMs >= startedAt) changed.push(file);
		else lintedMtimes.set(file, stat.mtimeMs);
	}
	if (changed.length === 0) return;
	rmSync(CACHE_FILE, { force: true });
	for (const file of changed) pending.add(file);
	console.log(
		`lint の最中に、変わったファイルが、あったので、キャッシュを、捨てました: ${changed.map((file) => relative(ROOT, file).replaceAll('\\', '/')).join(' ')}`
	);
}

/**
 * 全体の lint のあと、保存用の、インスタンスで、1 ファイルを、lint しておく。型の情報を使う規則 (`projectService`) では、
 * 型の情報 (プロセスで共有) を、最初に作るとき、30 秒ほど、かかる (mycms)。全体の lint が、すべてキャッシュに当たると、
 * 作られないまま、最初の保存で、待たされるので、保存の前に、済ませる。
 * @param {import('eslint').ESLint.LintResult[]} results
 */
async function warmUp(results) {
	const file = results.find((result) => /\.(?:svelte|vue)$/.test(result.filePath))?.filePath ?? results[0]?.filePath;
	if (file === undefined) return;
	const startedAt = Date.now();
	try {
		remember(await eslint.lintFiles([file]));
		console.log(
			`下準備 (保存用の lint の、型の情報を作った): ${relative(ROOT, file).replaceAll('\\', '/')} ${Date.now() - startedAt}ms`
		);
	} catch (error) {
		console.log(`下準備に、失敗しました: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
	}
}

/**
 * 1 回分を、lint する。全体の lint の、結果を返す (全体でない・失敗したら、空)
 * @param {string[] | null} files null なら、全体
 * @returns {Promise<import('eslint').ESLint.LintResult[]>}
 */
async function lint(files) {
	/** @type {import('eslint').ESLint.LintResult[]} */
	let fullResults = [];
	// 何が lint されたか (誰が、ファイルを、書き換えたか) を、ログから、追えるように、ファイル名を並べる
	const names = files === null ? '' : ` ${files.map((file) => relative(ROOT, file).replaceAll('\\', '/')).join(' ')}`;
	console.log(`${Date.now()} START ${files === null ? 'ALL' : files.length} FILES${names}`);
	if (files === null) problems.clear();
	const startedAt = Date.now();
	for (const file of files ?? []) {
		// lint の前の mtime を覚える (lint の最中に、変わったら、通知で、lint し直される)
		const stat = statSync(file, { throwIfNoEntry: false });
		if (stat === undefined) lintedMtimes.delete(file);
		else lintedMtimes.set(file, stat.mtimeMs);
	}
	let linted = 0;
	let failed = false;
	try {
		const results = await (files === null ? createFullEslint() : eslint).lintFiles(files ?? ['.']);
		linted = results.length;
		remember(results);
		if (files === null) {
			discardCacheIfChanged(results, startedAt);
			fullResults = results;
		}
	} catch (error) {
		// 設定の誤り・パーサーの失敗など。監視は、続ける (直して、保存し直せば、やり直す)。
		// 結果の行に FAILED を付けて、「0 ERRORS」を成功と取り違えないようにする
		failed = true;
		console.log(`ESLINT FAILED: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
	}

	const remaining = [...problems.values()];
	if (remaining.length > 0) {
		const formatter = await eslint.loadFormatter('stylish');
		console.log(await formatter.format(remaining.map((item) => item.result)));
	}
	const errors = remaining.reduce((sum, item) => sum + item.errors, 0);
	const warnings = remaining.reduce((sum, item) => sum + item.warnings, 0);
	console.log(
		`${Date.now()} LINTED ${linted} FILES ${errors} ERRORS ${warnings} WARNINGS ${remaining.length} FILES_WITH_PROBLEMS${failed ? ' FAILED' : ''}`
	);
	return fullResults;
}

// ---- 変更の受け取りと、順番の制御 (同時に、2 つの lint を、走らせない) ----

/** @type {Map<string, number>} ファイル (絶対パス) → lint したときの mtime (変わっていない通知を、無視するため) */
const lintedMtimes = new Map();
/** @type {Set<string>} 次に lint する、ファイル (絶対パス) */
const pending = new Set();
let pendingAll = false;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let timer;
let busy = false;

function trigger() {
	clearTimeout(timer);
	timer = setTimeout(() => void drain(), DEBOUNCE_MS);
}

async function drain() {
	if (busy) return; // 終わったら、もう一度、呼ばれる
	busy = true;
	try {
		while (pendingAll || pending.size > 0) {
			if (pendingAll) {
				pendingAll = false;
				pending.clear();
				eslint = createEslint(); // 設定を、読み直す
				const results = await lint(null); // 最中に、変わったファイルは、lint が、pending に入れる
				await warmUp(results);
				continue;
			}
			const files = [...pending];
			pending.clear();
			// 消えたファイルは、結果を忘れる。除外されたファイルは、lint しない (明示すると、eslint が、警告を出すため)
			const existing = [];
			for (const file of files) {
				if (!existsSync(file)) {
					problems.delete(file);
					lintedMtimes.delete(file);
				} else if (!(await eslint.isPathIgnored(file))) existing.push(file);
			}
			if (existing.length > 0) await lint(existing);
		}
	} finally {
		busy = false;
		// ループを抜けたあとに、届いた変更 (取り残さない)
		if (pendingAll || pending.size > 0) trigger();
	}
}

/** @param {string | null} filename */
function onChange(filename) {
	if (filename === null) {
		// 通知が、あふれた (Windows では、lint で、イベントループが、長く止まると、起こる)。
		// 全体を、lint し直すと、その間に、また、あふれて、繰り返しになる (mycms で、起きた) ので、
		// lint したときの mtime と、比べ直すだけにする (新しく作られたファイルは、次に保存するまで、拾えない)
		let changed = 0;
		for (const [file, mtimeMs] of lintedMtimes) {
			if (statSync(file, { throwIfNoEntry: false })?.mtimeMs === mtimeMs) continue;
			pending.add(file);
			changed++;
		}
		console.log(`ファイルの変更の通知が、あふれたので、mtime で、確かめ直しました (変わったファイル: ${changed})`);
		if (changed > 0) trigger();
		return;
	}
	const parts = filename.split(/[\\/]/);
	if (parts.some((part) => SKIP_DIRS.has(part))) return;
	if (parts.length === 1 && CONFIG_FILES.has(filename)) {
		pendingAll = true;
		trigger();
		return;
	}
	if (!EXTENSIONS.test(filename)) return;
	const file = resolve(ROOT, filename);
	// Windows では、読んだだけ (最終アクセス時刻の更新) でも、通知が来る。mtime が、lint したときと同じなら、無視する
	const stat = statSync(file, { throwIfNoEntry: false });
	if (stat !== undefined && lintedMtimes.get(file) === stat.mtimeMs) return;
	pending.add(file);
	trigger();
}

// 監視を、先に始める (起動時の、全体の lint の、最中の保存も、取りこぼさない)。
// `recursive`: Windows・macOS・Linux (Node 20 以降) で、使える
watch(ROOT, { recursive: true }, (_event, filename) => onChange(filename));
pendingAll = true;
await drain();
console.log('監視を始めました (変わったファイルを、lint し直します)');
