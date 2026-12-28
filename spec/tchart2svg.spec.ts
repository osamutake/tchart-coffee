import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import pkg from '../package.json' with { type: 'json' };

const spec = fileURLToPath(new URL('.', import.meta.url));
const fixture = (name: string) => join(spec, 'fixture', `${name}.tchart`);
const expectation = (name: string) =>
  readFileSync(join(spec, 'expectation', `${name}.svg`), 'utf8');

const tchart2svg = (args: string[], input = '') =>
  spawnSync(process.execPath, [join(spec, 'run-cli.ts'), ...args], {
    input,
    encoding: 'utf8',
    timeout: 10_000,
  });

const name1 = 'neglects comment line';
const name2 = 'all combinations';
const source1 = readFileSync(fixture(name1), 'utf8');

describe('tchart2svg', () => {
  let tmp: string;
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'tchart2svg-'));
  });
  afterEach(() => {
    rmSync(tmp, { recursive: true });
  });

  it.each(['-v', '--version'])('shows version with %s', (option) => {
    expect(tchart2svg([option]).stdout).toBe(`v${pkg.version}\n`);
  });

  it.each(['-h', '--help'])('shows help with %s', (option) => {
    expect(tchart2svg([option]).stdout).toMatch(/^Usage/);
  });

  it('converts stdin to stdout', () => {
    const { status, stdout, stderr } = tchart2svg([], source1);
    expect({ status, stdout, stderr }).toEqual({
      status: 0,
      stdout: expectation(name1),
      stderr: '',
    });
  });

  it('converts files to stdout', () => {
    const { status, stdout } = tchart2svg([fixture(name1), fixture(name2)]);
    expect(status).toBe(0);
    expect(stdout).toBe(expectation(name1) + expectation(name2));
  });

  it.each(['-o', '--output'])('writes a file with %s', (option) => {
    const out = join(tmp, 'out.svg');
    expect(tchart2svg([fixture(name1), option, out]).status).toBe(0);
    expect(readFileSync(out, 'utf8')).toBe(expectation(name1));
  });

  it('converts stdin to a file', () => {
    expect(tchart2svg(['-d', tmp, '-o', 'out.svg'], source1).status).toBe(0);
    expect(readFileSync(join(tmp, 'out.svg'), 'utf8')).toBe(expectation(name1));
  });

  it.each([
    ['-d', '-e'],
    ['--output-dir', '--output-ext'],
  ])('writes files with %s and %s', (dir, ext) => {
    expect(tchart2svg([dir, tmp, ext, 'image', fixture(name1), fixture(name2)]).status).toBe(0);
    expect(readFileSync(join(tmp, `${name1}.image`), 'utf8')).toBe(expectation(name1));
    expect(readFileSync(join(tmp, `${name2}.image`), 'utf8')).toBe(expectation(name2));
  });

  it('draws grids with --grid', () => {
    expect(tchart2svg(['--grid', 'on'], source1).stdout).toBe(expectation(`${name1} --grid on`));
  });

  it.each(['--w-caption', '--w_caption'])('treats the value of %s as a number', (option) => {
    // 信号名は w_caption - 5、最初の線は w_caption + w_transient から始まる
    const { stdout } = tchart2svg([option, '60'], 'clk _~');
    expect(stdout).toContain('x="55"');
    expect(stdout).toContain('M62,');
  });

  it('accepts options whose default is 0', () => {
    expect(tchart2svg(['--grid-offset', '1'], source1).status).toBe(0);
  });

  it.each([[['--unknown', '1']], [['--scale']], [['--scale', 'abc']]])('rejects %j', (args) => {
    const { status, stdout } = tchart2svg(args, source1);
    expect(status).not.toBe(0);
    expect(stdout).toBe('');
  });
});
