/**
 * 型の確認と、単体テストなどを、監視モードで、同時に起動し、結果を、ログファイルに書き出す (スキル `pnpm-watch` のひな形)。
 * **プロジェクトごとに、下の `TASKS` を、書き換える** (コマンド・ログのファイル名)。元は、mycms の `scripts/watch.ts`。
 *
 *   pnpm watch                        起動 (Ctrl+C で終了)
 *   pnpm watch restart <名前>         別の端末から: そのタスクだけを、再起動する (`TASKS` の `name`。`all` で、全部)
 *
 * - 結果は、端末に、`[名前]` の接頭辞つきで出し、プロジェクトのルートの、ログファイルにも、書き出す
 *   (起動・再起動のたびに、そのタスクの分を、作り直す)。ファイルを編集するたびに、結果が、追記される。
 *   **AI のエージェントは、ログを読んで、結果を知る** (`pnpm check`・`pnpm test` を、毎回、走らせない)。
 * - Ctrl+C で、全部 (と、その子プロセス) を止める。どれかが、**予期せず**終了したときも、ほかを止めて、終了する
 *   (`restart` による、止めて起動し直す動きは、除く)。
 * - 標準入力を、`inherit` にしたタスク (`vitest` の、キー操作 `h`・`q` など) が、あるので、**再起動の依頼は、キー操作ではなく、
 *   別の端末のコマンド (`restart`) で行う**: 制御用のファイル (`node_modules/.cache/watch/restart-名前`) を置き、起動中の
 *   `pnpm watch` が、0.5 秒ごとに見て、受け取る。
 * - すでに、`pnpm watch` が起動していれば、2 つ目は、起動しない (ログを、取り合うため)。
 * - `beforeStart`: タスクの、起動・再起動の前に、実行するコマンド (例: `svelte-kit sync`)。失敗したら、そのタスクは、起動しない。
 * - 実行は、`cmd.exe` でも、bash でも、同じように動く (`&` に頼らない)。Node 18 以上。
 */
import { spawn, spawnSync } from 'node:child_process';
import {
	createWriteStream,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';

// ---- プロジェクトごとに、書き換える ----

/**
 * @typedef {object} Task
 * @property {string} name 端末の接頭辞 (`restart` の対象の名前でもある。英数字・`-`・`_`)
 * @property {string} command シェルで実行するコマンド (`pnpm` は `pnpm.cmd` なので、`shell: true` で、起動する)
 * @property {string} log 出力を、書き出すファイル (プロジェクトのルートから)
 * @property {'inherit' | 'ignore'} stdin 標準入力: `vitest` だけ、キー操作のために、`inherit`
 * @property {Record<string, string>} [env] 追加の環境変数
 * @property {string} [beforeStart] 起動・再起動の前に、実行するコマンド
 */

/** @type {Task[]} */
const TASKS = [
	{
		name: 'check',
		command: 'pnpm exec tsc --watch --preserveWatchOutput',
		log: 'tsc.log',
		stdin: 'ignore'
	},
	{
		name: 'test',
		command: 'pnpm exec vitest --watch',
		log: 'vitest.log',
		stdin: 'inherit',
		env: { NO_COLOR: '1' } // ログに、色の制御文字を、入れない
	},
	{
		// eslint (監視モードがないので、`eslint-watch.mjs` を、`scripts/` に、コピーして使う)。eslint がなければ、消す
		name: 'lint',
		command: 'node scripts/eslint-watch.mjs',
		log: 'eslint.log',
		stdin: 'ignore',
		env: { NO_COLOR: '1', FORCE_COLOR: '0' } // stylish の形式の、色の制御文字を、入れない
	}
];

// ---- ここから下は、そのまま ----

const isWindows = process.platform === 'win32';
/** 制御用のファイルの置き場所 (`node_modules` の中。git の管理の外) */
const CONTROL_DIR = join('node_modules', '.cache', 'watch');
const PID_FILE = join(CONTROL_DIR, 'supervisor.pid');
const COMMAND_FILE = /^restart-(.+)$/;
const TARGETS = [...TASKS.map((task) => task.name), 'all'];

/** プロセスが、生きているか (シグナル 0 は、存在の確認だけ) */
function isAlive(pid) {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		if (error instanceof Error && 'code' in error) {
			if (error.code === 'ESRCH') return false;
			if (error.code === 'EPERM') return true; // 生きているが、権限がない
		}
		throw error;
	}
}

/** 起動中の `pnpm watch` の、プロセス ID。なければ `null` */
function readSupervisorPid() {
	try {
		const pid = Number(readFileSync(PID_FILE, 'utf8').trim());
		return Number.isInteger(pid) && pid > 0 ? pid : null;
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
		throw error;
	}
}

/** タスクの、起動・再起動の前の、コマンド。失敗したら、例外 */
function runBeforeStart(task) {
	if (task.beforeStart === undefined) return;
	const result = spawnSync(task.beforeStart, { shell: true, stdio: 'inherit' });
	if (result.status !== 0) throw new Error(`${task.name}: ${task.beforeStart} に失敗しました`);
}

// ---- `restart` (依頼する側。起動中の `pnpm watch` に、制御用のファイルで、伝える) ----

const [command, wanted] = process.argv.slice(2);
if (command !== undefined) {
	if (command !== 'restart' || wanted === undefined || !TARGETS.includes(wanted)) {
		console.error(`使い方: pnpm watch  |  pnpm watch restart ${TARGETS.join('|')}`);
		process.exit(2);
	}
	const pid = readSupervisorPid();
	if (pid === null || !isAlive(pid)) {
		console.error('起動中の pnpm watch が、見つかりません (先に、pnpm watch を起動してください)');
		process.exit(1);
	}
	mkdirSync(CONTROL_DIR, { recursive: true });
	writeFileSync(join(CONTROL_DIR, `restart-${wanted}`), '');
	console.log(`${wanted} の再起動を、依頼しました (pnpm watch の端末に、結果が出ます)`);
	process.exit(0);
}

// ---- 起動 (監視する側) ----

const existing = readSupervisorPid();
if (existing !== null && existing !== process.pid && isAlive(existing)) {
	console.error(
		`pnpm watch は、すでに起動しています (pid ${existing})。再起動は、pnpm watch restart ${TARGETS.join('|')}。` +
			`古い記録が残っているだけなら、${PID_FILE} を、消してください`
	);
	process.exit(1);
}
mkdirSync(CONTROL_DIR, { recursive: true });
writeFileSync(PID_FILE, String(process.pid));
// 前回の、受け取られなかった依頼は、捨てる
for (const name of readdirSync(CONTROL_DIR)) {
	if (COMMAND_FILE.test(name)) rmSync(join(CONTROL_DIR, name), { force: true });
}

/** 子プロセス (と、その子孫) を止める。すでに終わっていれば、何もしない */
function stop(child) {
	if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
	if (isWindows) {
		// `shell: true` で起動した子の、さらに、子 (node) までを、止める
		spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
		return;
	}
	try {
		process.kill(-child.pid, 'SIGTERM'); // 起動時に `detached: true` にした、プロセスグループ全体
	} catch (error) {
		// すでに終わっていた (ESRCH) 場合だけ、無視する
		if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH')) throw error;
	}
}

/** 子プロセスを止めて、終了するまで、待つ (最大 5 秒) */
function terminate(child) {
	if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
	return new Promise((resolve) => {
		const timer = setTimeout(resolve, 5000);
		child.once('exit', () => {
			clearTimeout(timer);
			resolve();
		});
		stop(child);
	});
}

/** 出力を、行ごとに、接頭辞つきで、端末に出し、ファイルには、そのまま書く */
function relay(stream, prefix, log) {
	stream.setEncoding('utf8');
	let pending = '';
	stream.on('data', (chunk) => {
		log.write(chunk);
		pending += chunk;
		const lines = pending.split(/\r?\n/);
		pending = lines.pop() ?? '';
		for (const line of lines) process.stdout.write(`[${prefix}] ${line}\n`);
	});
	stream.on('end', () => {
		if (pending !== '') process.stdout.write(`[${prefix}] ${pending}\n`);
	});
}

/** 動いているタスク (名前 → 子プロセスとログ) */
const running = new Map();
/** 再起動の途中のタスク (止めたことを、予期せぬ終了と、取り違えないため) */
const restarting = new Set();
let stopping = false;

function stopAll(code) {
	if (stopping) return;
	stopping = true;
	for (const { child } of running.values()) stop(child);
	rmSync(PID_FILE, { force: true });
	process.exit(code);
}

function start(task) {
	runBeforeStart(task);
	const log = createWriteStream(task.log, { flags: 'w' });
	const child = spawn(task.command, {
		shell: true,
		stdio: [task.stdin, 'pipe', 'pipe'],
		env: { ...process.env, ...task.env },
		detached: !isWindows
	});
	running.set(task.name, { child, log });
	if (child.stdout) relay(child.stdout, task.name, log);
	if (child.stderr) relay(child.stderr, task.name, log);
	child.on('error', (error) => {
		console.error(`[${task.name}] 起動に失敗しました: ${error.message}`);
		stopAll(1);
	});
	child.on('exit', (code, signal) => {
		if (stopping || restarting.has(task.name)) return;
		console.error(`[${task.name}] 終了しました (code: ${code ?? '-'}, signal: ${signal ?? '-'})`);
		stopAll(code ?? 1);
	});
}

/** 1 つのタスクを、止めて、起動し直す (ログは、作り直す) */
async function restart(task) {
	restarting.add(task.name);
	try {
		const current = running.get(task.name);
		if (current !== undefined) {
			await terminate(current.child);
			current.log.end();
		}
		start(task);
		console.log(`[watch] ${task.name} を再起動しました`);
	} finally {
		restarting.delete(task.name);
	}
}

/** 再起動の依頼は、順に 1 つずつ、処理する (同時に、止めたり、起動したりしない) */
let queue = Promise.resolve();
function enqueueRestart(target) {
	for (const task of TASKS) {
		if (target !== 'all' && target !== task.name) continue;
		queue = queue
			.then(() => restart(task))
			.catch((error) => {
				console.error(
					`[watch] ${task.name} の再起動に失敗しました: ${error instanceof Error ? error.message : String(error)}`
				);
			});
	}
}

/** 制御用のファイル (`restart-名前`) を、見つけたら、消して、依頼を受け取る */
function pollControl() {
	let names;
	try {
		names = readdirSync(CONTROL_DIR);
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return;
		throw error;
	}
	for (const name of names) {
		const target = COMMAND_FILE.exec(name)?.[1];
		if (target === undefined || !TARGETS.includes(target)) continue;
		rmSync(join(CONTROL_DIR, name), { force: true });
		console.log(`[watch] ${target} の再起動を、受け取りました`);
		enqueueRestart(target);
	}
}

try {
	for (const task of TASKS) start(task);
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	stopAll(1);
}

setInterval(pollControl, 500);
process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
process.on('exit', () => rmSync(PID_FILE, { force: true }));
console.log(
	`監視を始めました (Ctrl+C で終了)。結果: ${TASKS.map((task) => task.log).join('、')}\n` +
		`再起動 (別の端末で): pnpm watch restart ${TARGETS.join(' | ')}`
);
