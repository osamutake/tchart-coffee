/** コマンドラインツール tchart2svg の本体 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, parse } from 'node:path';
import { text } from 'node:stream/consumers';
import pkg from '../package.json' with { type: 'json' };
import TimingChart, { type TimingChartConfig } from './tchart.ts';

const HELP = `Usage: tchart2svg [options] source1 [source2, ...]

options:
  -o, --output     - file name to store the result
  -d, --output-dir - directory to store the result
  -e, --output-ext - output file extension (default 'svg')
  -v, --version    - show the current version
  -h, --help       - display this help and exit

  --scale
  --margin
  --w-caption
  --w-hold
  --w-transient
  --h-line
  --h-space
  --signal-style
  --grid
  --grid-offset
  --grid-step
  --grid-style
  --guide-style
  --highlight-style
  --notcare-style
  --caption-font
  --signal-font

example:
  tchart2svg sample.tchart -o sample.svg
  tchart2svg *.tchart --output-dir svg
  tchart2svg sample.tchart --grid on -o sample.svg
`;

const ALIASES: Record<string, string> = {
  '-o': '--output',
  '-v': '--version',
  '-h': '--help',
  '-e': '--output-ext',
  '-d': '--output-dir',
};

interface Options {
  inputs: string[];
  output?: string;
  outputDir?: string;
  outputExt: string;
  config: Partial<TimingChartConfig>;
}

/** 引数を解釈する。--help・--version なら、表示する文字列を返す */
function parseArgs(args: string[]): Options | string {
  const options: Options = { inputs: [], outputExt: 'svg', config: {} };
  const config: Record<string, string | number> = {};
  const rest = [...args];
  let arg: string | undefined;
  while ((arg = rest.shift()) !== undefined) {
    arg = ALIASES[arg] ?? arg;
    if (!arg.startsWith('--')) {
      options.inputs.push(arg);
      continue;
    }
    const name = arg.slice(2).replaceAll('_', '-');
    if (name === 'help') return HELP;
    if (name === 'version') return `v${pkg.version}\n`;

    const value = rest.shift();
    if (value === undefined) throw new Error(`No value is given to option '${arg}'`);

    if (name === 'output') options.output = value;
    else if (name === 'output-dir') options.outputDir = value;
    else if (name === 'output-ext') options.outputExt = value;
    else {
      const key = name.replaceAll('-', '_');
      if (!Object.hasOwn(TimingChart.config, key)) {
        throw new Error(`Illegal option '${arg}' is specified.`);
      }
      // 数値の設定を文字列のまま渡すと、座標の足し算が文字列の連結になってしまう
      if (typeof TimingChart.config[key as keyof TimingChartConfig] === 'number') {
        config[key] = Number(value);
        if (Number.isNaN(config[key])) {
          throw new Error(`Option '${arg}' requires a number, but '${value}' is given.`);
        }
      } else {
        config[key] = value;
      }
    }
  }
  options.config = config as Partial<TimingChartConfig>;
  return options;
}

export async function run(args: string[] = process.argv.slice(2)): Promise<void> {
  const options = parseArgs(args);
  if (typeof options === 'string') {
    process.stdout.write(options);
    process.exitCode = 255; // 以前の版から 0 以外を返している
    return;
  }

  const { inputs, output, outputDir, outputExt, config } = options;
  const convert = (source: string) => TimingChart.format(source, config);
  const convertFile = (path: string) => convert(readFileSync(path, 'utf8'));

  if (inputs.length > 0 && output === undefined && outputDir !== undefined) {
    // 入力ごとに別のファイルへ
    for (const input of inputs) {
      writeFileSync(join(outputDir, `${parse(input).name}.${outputExt}`), convertFile(input));
    }
    return;
  }

  const svg =
    inputs.length > 0 ? inputs.map(convertFile).join('') : convert(await text(process.stdin));
  if (output === undefined) process.stdout.write(svg);
  else writeFileSync(outputDir === undefined ? output : join(outputDir, output), svg);
}
