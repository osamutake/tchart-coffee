import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import TimingChart from '../src/tchart.ts';

const fixtureDir = new URL('./fixture/', import.meta.url);
const fixtures = readdirSync(fixtureDir)
  .filter((file) => file.endsWith('.tchart'))
  .map((file) => file.replace(/\.tchart$/, ''));

const read = (name: string) => readFileSync(new URL(`${name}.tchart`, fixtureDir), 'utf8');

describe('TimingChart', () => {
  // 出力を意図して変えたときは `pnpm test -u` で期待値を更新し、git の差分で図を確認する
  it.each(fixtures)('converts %s', async (name) => {
    await expect(TimingChart.format(read(name))).toMatchFileSnapshot(`./expectation/${name}.svg`);
  });

  it('accepts config', async () => {
    await expect(
      TimingChart.format(read('neglects comment line'), { grid: 'on' })
    ).toMatchFileSnapshot('./expectation/neglects comment line --grid on.svg');
  });

  it('keeps the result in the instance', () => {
    const chart = new TimingChart({ scale: 2 });
    expect(chart.parse('clk _~_~')).toBe(chart.svg);
    expect(chart.svg).toContain(`width="${chart.width}px" height="${chart.height}px"`);
  });

  it('does not share config changes between instances', () => {
    TimingChart.format('@w_hold 99\nclk _~');
    expect(new TimingChart().config.w_hold).toBe(10);
  });

  it.each(['clk', '@scale', '@grid maybe', '%10 text'])('rejects illegal line %j', (line) => {
    expect(() => TimingChart.format(line)).toThrow(SyntaxError);
  });

  it.each(['a abc', 'a "x"', '"     -======" ""A"" = ""B"" "-'])(
    'rejects %j, which has a label before any signal state',
    (line) => {
      expect(() => TimingChart.format(line)).toThrow(SyntaxError);
    }
  );

  it.each([
    [`"a""b""c" _~`, 'a&quot;b&quot;c'],
    [`'a''b''c' _~`, `a'b'c`],
  ])('unescapes all the doubled quotes in the caption of %j', (line, caption) => {
    expect(TimingChart.format(line)).toContain(`>${caption}</text>`);
  });

  it('escapes special characters in free text', () => {
    expect(TimingChart.format('%200 10 <-clock "A"')).toContain('>&lt;-clock &quot;A&quot;</text>');
  });

  it('keeps character references in free text', () => {
    expect(TimingChart.format('%200 10 &lt;-clock')).toContain('>&lt;-clock</text>');
  });

  it.each(['A&B _~', 's =A&B=', 's ="A&B"=', '%20 10 A&B'])('escapes & in %j', (line) => {
    expect(TimingChart.format(line)).toContain('>A&amp;B</text>');
  });

  it.each(['&lt;', '&#160;', '&#xA0;'])('keeps the character reference %s', (reference) => {
    expect(TimingChart.format(`${reference} _~`)).toContain(`>${reference}</text>`);
  });

  // 図の部分だけを比べる (SVG にはソースも埋め込まれるため)
  const drawing = (line: string) => TimingChart.format(line).split(']]>')[1];

  it.each([
    ['s =D0|=X=', 's =|D0=X='],
    ['s =D0[=X=]=', 's =[D0=X=]='],
    ['s =[=D0]=X=', 's =[=]D0=X='],
    ['s ="D0" =X=', 's ="D0"=X='],
  ])('does not skip characters after a label: %j', (line, equivalent) => {
    expect(drawing(line)).toBe(drawing(equivalent));
  });

  it('does not use HTML entities, which are invalid in standalone SVG files', () => {
    expect(TimingChart.format('a ="x  y"=')).not.toContain('&nbsp;');
  });

  it.each(['s |_~', 's [_~]_', 's _-?_', 's -_?_'])('draws %j without broken values', (line) => {
    expect(TimingChart.format(line)).not.toMatch(/undefined|NaN|\{/);
  });

  it.each(['0', '-1'])('does not hang with @grid_step %s', (step) => {
    expect(TimingChart.format(`@grid on\n@grid_step ${step}\nclk _~`)).toContain('</svg>');
  });
});
