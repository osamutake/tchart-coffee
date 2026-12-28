/** ビルドした lib/ を、利用者と同じ方法で読み込んで動くか確認する (pnpm build:lib のあとに実行) */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const require = createRequire(import.meta.url);

const source = read('spec/fixture/all combinations.tchart');
const expected = read('spec/expectation/all combinations.svg');

// パッケージ名での自己参照 (package.json の exports を通る)
const packageName = 'tchart-coffee';
for (const id of [packageName, `${packageName}/lib/tchart.js`, `${packageName}/index.js`]) {
  assert.equal(require(id).format(source), expected, `require('${id}')`);
}
const { default: TimingChart } = await import(packageName);
assert.equal(TimingChart.format(source), expected, 'import');

// script タグ
for (const file of ['lib/tchart.js', 'lib/tchart.min.js']) {
  const context = vm.createContext({});
  vm.runInContext(read(file), context);
  assert.equal(vm.runInContext('TimingChart', context).format(source), expected, file);
}

// コマンドラインツール
const cli = execFileSync(process.execPath, ['bin/tchart2svg.js'], { cwd: root, input: source });
assert.equal(cli.toString(), expected, 'bin/tchart2svg.js');

console.log('The package works.');
