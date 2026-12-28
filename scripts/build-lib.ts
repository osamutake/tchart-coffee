/**
 * npm パッケージに入れる lib/ を作る。
 *
 * lib/tchart.js・lib/tchart.min.js は、以前の版から require や script タグで直接参照されているので、
 * 名前と形式 (CommonJS と、グローバル変数 TimingChart の両対応) を変えないこと。
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build, type BuildOptions } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);
rmSync('lib', { recursive: true, force: true });

const run = (options: BuildOptions) =>
  build({
    configFile: false,
    publicDir: false,
    build: { outDir: 'lib', emptyOutDir: false, sourcemap: true, target: 'es2020', ...options },
  });

const entry = 'src/tchart.ts';
const name = 'TimingChart';

await run({
  minify: false,
  lib: {
    entry,
    name,
    formats: ['umd', 'es'],
    fileName: (format) => (format === 'es' ? 'tchart.mjs' : 'tchart.js'),
  },
});
await run({
  minify: true,
  lib: { entry, name, formats: ['umd'], fileName: () => 'tchart.min.js' },
});
// コマンドラインツール
await run({
  minify: false,
  target: 'node20',
  ssr: 'src/tchart2svg.ts',
  rolldownOptions: { output: { format: 'es', entryFileNames: 'tchart2svg.mjs' } },
});

// ルートの package.json は "type": "module" なので、lib の .js を CommonJS として読ませる
writeFileSync('lib/package.json', '{ "type": "commonjs" }\n');

// 型定義。CommonJS 側は module.exports = TimingChart に合わせて export = にする
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
execFileSync(process.execPath, [tsc, '-p', 'tsconfig.types.json'], { stdio: 'inherit' });
const types = readFileSync('lib/tchart.d.ts', 'utf8');
const classDeclaration = 'export default class TimingChart';
if (!types.includes(classDeclaration)) throw new Error('Unexpected format of lib/tchart.d.ts');
writeFileSync('lib/tchart.d.mts', types);
writeFileSync(
  'lib/tchart.d.ts',
  types
    .replace(classDeclaration, 'declare class TimingChart')
    .replaceAll('export interface', 'interface')
    .replace(/^export \{\};?\n/m, '') + 'export = TimingChart;\n'
);
