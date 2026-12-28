/** 設定値。チャートのソースの `@名前 値` の行でも変更できる */
export interface TimingChartConfig {
  scale: number;
  margin: number;
  w_caption: number;
  w_hold: number;
  w_transient: number;
  h_line: number;
  h_space: number;
  signal_style: string;
  guide_style: string;
  highlight_style: string;
  notcare_style: string;
  /** 未実装 */
  rotate: number;
  caption_font: string;
  signal_font: string;
  grid: string;
  grid_style: string;
  grid_step: number;
  grid_offset: number;
}

type Highlight = [start: number, end: number, style: string];

/** 遷移の線・保持の線をためて、1 つの path 要素にする */
class SvgPath {
  private readonly style: string;
  private d = '';

  constructor(style: string) {
    this.style = style;
  }

  draw(x1: number, y1: number, x2: number, y2: number): void {
    this.d += `M${x1},${y1}`;
    if (x1 === x2 && y1 === y2) return;
    if (x1 === x2) this.d += `V${y2}`;
    else if (y1 === y2) this.d += `H${x2}`;
    else this.d += `L${x2},${y2}`;
  }

  svg(): string {
    return `<path ${this.style} d="${this.d}" />\n`;
  }
}

/** 信号の状態を表す文字。この並び順が状態の番号になる */
const STATE_CODES = ':-~_=/\\X*';

/**
 * 状態から状態への遷移で引く線。行が遷移後、列 (2 文字ずつ) が遷移前の状態。
 * 文字の意味は TRANSITION_LINES を参照。
 *
 *   12 - ~ _ / ` X =
 *   43
 */
const TRANSITIONS = [
  // : - ~ _ =  (遷移前)
  '          ', // :
  '  - 1 4 14', // -
  '  2 ~ / ~/', // ~
  '  3 ` _ _`', // _
  '  23`~/_= ', // =
  '  23`~/_=/', // /
  '  23`~/_=`', // \
  '  23`~/_X ', // X
  '  23`~/_=X', // *
];

/** 遷移部分の線の [始点の y, 終点の y]。y は 0 (下) から 1 (上) */
const TRANSITION_LINES: Record<string, [number, number][]> = {
  ' ': [],
  '~': [[1, 1]],
  '_': [[0, 0]],
  '=': [
    [1, 1],
    [0, 0],
  ],
  'X': [
    [1, 0],
    [0, 1],
  ],
  '`': [[1, 0]],
  '/': [[0, 1]],
  '1': [[1, 0.5]],
  '2': [[0.5, 1]],
  '3': [[0.5, 0]],
  '4': [[0, 0.5]],
  '-': [[0.5, 0.5]],
};

/** 保持部分の線の y。順に : - ~ _ = */
const STATE_LINES = [[], [0.5], [1], [0], [0, 1]];

/** 連続した空白を保つ。&nbsp; は HTML の実体参照なので、単体の SVG (XML) では使えない */
const NBSP = '&#160;';

const escapeText = (text: string): string =>
  text.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 1 本の信号のタイミング定義を SVG にする */
class TimeLine {
  x: number;
  readonly guides: [x: number, style: string][] = [];
  /** 閉じられていないハイライトは、開始位置だけの数値 */
  readonly highlights: (number | Highlight)[] = [];

  private readonly config: TimingChartConfig;
  private readonly y: number;
  private readonly path: SvgPath;
  private current = 0;
  /** 値が切り替わる位置と、そこで引いた斜めの線の種類 */
  private readonly crosses: [x: number, kind: string][] = [];
  private readonly strings: [crossIndex: number, text: string][] = [];

  constructor(config: TimingChartConfig, y: number) {
    this.config = config;
    this.x = config.w_caption;
    this.y = y;
    this.path = new SvgPath(config.signal_style);
  }

  /** 0 (下) から 1 (上) の値を y 座標にする */
  private ys(s: number): number {
    return this.y + (1 - s) * this.config.h_line;
  }
  private xh(): number {
    return this.x + this.config.w_transient / 2;
  }
  private xt(): number {
    return this.x + this.config.w_transient;
  }
  private xr(): number {
    return this.x + this.config.w_transient + this.config.w_hold;
  }

  parse(line: string): string {
    // NOTE: 空白と | [ ] では consumed を更新しない。つまり直前の要素と同じ文字数を読み飛ばすので、
    // `D0|=` のように 2 文字以上の文字列の直後にあると、続く文字も失われる。
    // CoffeeScript 版からの不具合だが、直すと既存のチャートの出力が変わるため、そのまま残している。
    let consumed = 1;
    while (line.length > 0) {
      let matches: RegExpExecArray | null;
      if (/^\s/.test(line)) {
        // 読み飛ばす
      } else if (line.startsWith('|')) {
        this.guides.push([this.xh(), this.config.guide_style]);
      } else if (line.startsWith('[')) {
        if (typeof this.highlights.at(-1) !== 'number') this.highlights.push(this.xh());
      } else if (line.startsWith(']')) {
        const start = this.highlights.at(-1);
        if (typeof start === 'number') {
          this.highlights[this.highlights.length - 1] = [
            start,
            this.xh(),
            this.config.highlight_style,
          ];
        }
      } else if ((matches = /^[:\-~_=/\\X*]/.exec(line))) {
        this.addState(matches[0]);
        consumed = 1;
      } else if ((matches = /^"((?:[^"]|"")*)"/.exec(line))) {
        this.addString(matches[1].replace(/""/g, '"').replace(/ /g, NBSP));
        consumed = matches[0].length;
      } else if ((matches = /^'((?:[^']|'')*)'/.exec(line))) {
        this.addString(matches[1].replace(/''/g, "'").replace(/ /g, NBSP));
        consumed = matches[0].length;
      } else if ((matches = /^[^:\-~_=/\\X*|\][]+/.exec(line))) {
        this.addString(matches[0]);
        consumed = matches[0].length;
      }
      line = line.slice(consumed);
    }
    return this.processStrings() + this.path.svg();
  }

  private addState(code: string): void {
    const target = STATE_CODES.indexOf(code);
    const kind = this.drawTransition(target);
    const state = Math.min(target, 4); // = / \ X * は、遷移のあとはどれも =
    for (const y of STATE_LINES[state]) {
      this.path.draw(this.xt(), this.ys(y), this.xr(), this.ys(y));
    }
    if (kind !== '') this.crosses.push([this.x, kind]);
    if ((this.current === 0) !== (state === 0) || (this.crosses.length === 0 && state === 0)) {
      this.crosses.push([this.x, '|']);
    }
    this.current = state;
    this.x = this.xr();
  }

  private addString(text: string): void {
    // ラベルは直前と直後の値の切り替わりの間に置くので、先に信号の状態が必要
    if (this.crosses.length === 0) {
      throw new SyntaxError(`Label before any signal state: ${text}`);
    }
    this.strings.push([this.crosses.length, text.trim()]);
  }

  /** 遷移の線を引き、斜めの線の種類を並べた文字列を返す */
  private drawTransition(target: number): string {
    let kind = '';
    for (const c of TRANSITIONS[target].substring(2 * this.current, 2 * this.current + 2)) {
      for (const [from, to] of TRANSITION_LINES[c]) {
        this.path.draw(this.x, this.ys(from), this.xt(), this.ys(to));
        if (from !== to) kind += c;
      }
    }
    return kind;
  }

  private processStrings(): string {
    const { w_transient, h_line, signal_font } = this.config;
    let svg = '';
    this.crosses.push([this.x, '|']);
    for (const [index, text] of this.strings) {
      const [x1, kind1] = this.crosses[index - 1];
      const [x2, kind2] = this.crosses[index];

      if (text === '?') svg += this.notCareArea(x1, kind1, x2, kind2);

      let x = (x1 + w_transient / 2 + (x2 + w_transient / 2)) / 2;
      let anchor = 'middle';
      let label = text;
      if (text.startsWith('_<_')) {
        x = x1 + w_transient;
        anchor = 'start';
        label = text.slice(3);
      } else if (text.startsWith('_>_')) {
        x = x2;
        anchor = 'end';
        label = text.slice(3);
      }
      svg +=
        `<text x="${x}" y="${this.ys(0) - 1.5}" text-anchor="${anchor}" ` +
        `font-size="${h_line}" ${signal_font}>${escapeText(label)}</text>\n`;
    }
    return svg;
  }

  /** 不定値の塗りつぶし。両端は、そこでの遷移の線の形に合わせる */
  private notCareArea(x1: number, kind1: string, x2: number, kind2: string): string {
    const { w_transient, notcare_style } = this.config;
    const y0 = this.ys(0);
    const y1 = this.ys(1);
    const yz = this.ys(0.5);
    const x1t = x1 + w_transient;
    const x1h = x1 + w_transient / 2;
    const x2t = x2 + w_transient;
    const x2h = x2 + w_transient / 2;

    const right: Record<string, string> = {
      'XX': `L${x2h},${yz}`,
      '/': `H${x2t}`,
      '`': `L${x2t},${y0}`,
      '23': `H${x2t}L${x2},${yz}L${x2t},${y0}`,
      '14': `L${x2t},${yz}`,
      '1': `L${x2t},${yz}V${y0}`,
      '2': `H${x2t}L${x2},${yz}`,
      '3': `V${yz}L${x2t},${y0}`,
      '4': `H${x2t}V${yz}`,
    };
    const left: Record<string, string> = {
      'XX': `L${x1h},${yz}`,
      '/': `H${x1}`,
      '`': `L${x1},${y1}`,
      '23': `L${x1},${yz}`,
      '14': `H${x1}L${x1t},${yz}L${x1},${y1}`,
      '1': `V${yz}L${x1},${y1}`,
      '2': `H${x1}V${yz}`,
      '3': `L${x1},${yz}V${y1}`,
      '4': `H${x1}L${x1t},${yz}`,
    };
    const d =
      `M${x1t},${y1}H${x2}${right[kind2] ?? ''}` + `L${x2},${y0}H${x1t}${left[kind1] ?? ''}Z`;
    return `\n<path stroke="none" d="${d}" ${notcare_style}/>`;
  }
}

/** チャートのソースを SVG に変換する */
export default class TimingChart {
  /** 設定の既定値 */
  static config: TimingChartConfig = {
    scale: 1.0,
    margin: 10,
    w_caption: 40,
    w_hold: 10,
    w_transient: 2,
    h_line: 10,
    h_space: 10,
    signal_style: 'stroke-linecap="round" stroke-width="0.6" stroke="black" fill="none"',
    guide_style: 'stroke-width="0.6" stroke="red"',
    highlight_style: 'stroke="none" fill="#ff8"',
    notcare_style: 'fill="#ccc"',
    rotate: 0,
    caption_font: 'fill="black" font-family="Helvetica"',
    signal_font: 'fill="black" font-family="Helvetica"',
    grid: 'off',
    grid_style: 'stroke-width="0.3" stroke="#ccc"',
    grid_step: 1,
    grid_offset: 0,
  };

  static format(source: string, config: Partial<TimingChartConfig> = {}): string {
    return new TimingChart(config).parse(source);
  }

  config: TimingChartConfig;
  /** 最後に parse した SVG の幅・高さ・ソース */
  width = 0;
  height = 0;
  svg = '';

  private elements: string[] = [];
  private guides: [x: number, style: string][] = [];
  private highlights: (number | Highlight)[] = [];
  private grid: { start: number; interval: number } | null = null;
  private y = -1;
  private xMax = 0;

  constructor(config: Partial<TimingChartConfig> = {}) {
    this.config = { ...TimingChart.config, ...config };
  }

  parse(source: string): string {
    this.elements = [];
    this.guides = [];
    this.highlights = [];
    this.y = -1;
    this.xMax = this.config.w_caption;
    source = source.replace(/^\n+/, '').replace(/\n+$/, '');
    if (this.config.grid === 'on') this.setupGrid();
    for (const line of source.split('\n')) this.parseLine(line);
    this.processGrid();
    this.processGuides();
    this.processHighlights();
    return this.formatSVG(source);
  }

  private setupGrid(): void {
    const { w_caption, w_transient, w_hold } = this.config;
    this.grid = { start: w_caption + w_transient / 2, interval: w_hold + w_transient };
  }

  private formatSVG(source: string): string {
    const { margin, scale } = this.config;
    const w = this.xMax + 2 * margin;
    const h = this.y + 2 * margin;
    this.width = w * scale * 1.3;
    this.height = h * scale * 1.3;
    this.svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
  width="${this.width}px" height="${this.height}px" viewBox="${-margin} ${-margin} ${w} ${h}" version="1.1">
<![CDATA[
${source.replace(/\]\]>/g, ']]&gt;')}
]]>
<g>
${this.elements.join('\n')}
</g>
</svg>
`;
    return this.svg;
  }

  private processConfiguration(name: string, value: string, line: string): void {
    if (name === 'grid') {
      if (value === 'on') this.setupGrid();
      else if (value === 'off') this.grid = null;
      else throw new SyntaxError(`Illegal Line: ${line}`);
      return;
    }
    // 未知の名前もエラーにせず、受け入れて無視する
    const config = this.config as unknown as Record<string, string | number>;
    config[name] = typeof config[name] === 'number' ? Number(value) : value;
  }

  private parseLine(line: string): void {
    if (line.startsWith('#')) return; // コメント

    let matches: RegExpExecArray | null;
    if (line.startsWith('@')) {
      // 設定
      matches = /^@([^\s]+)\s+([^\s].*?)\s*$/.exec(line);
      if (!matches) throw new SyntaxError(`Illegal Line: ${line}`);
      this.processConfiguration(matches[1], matches[2], line);
      return;
    }

    if (line.startsWith('%')) {
      // 自由な位置の文字列
      matches = /^%(-?[\d.]+)\s+(-?[\d.]+)\s+?(.*)$/.exec(line);
      if (!matches) throw new SyntaxError(`Illegal Line: ${line}`);
      this.elements.push(
        `<text x="${matches[1]}" y="${matches[2]}" text-anchor="middle" ` +
          `font-size="${this.config.h_line}" ${this.config.signal_font}>${matches[3]}</text>`
      );
      return;
    }

    if (this.y < 0) this.y = 0;
    else this.y += this.config.h_space;

    line = line.trimEnd();
    if (line === '') return; // 空行

    // 信号名とタイミング定義
    if ((matches = /^"((?:[^"]|"")+)"\s+([^\s].*)$/.exec(line))) {
      this.formatCaption(matches[1].replace(/""/, '"'));
    } else if ((matches = /^'((?:[^']|'')+)'\s+([^\s].*)$/.exec(line))) {
      this.formatCaption(matches[1].replace(/''/, "'"));
    } else if ((matches = /^([^\s]+)\s+([^\s].*)$/.exec(line))) {
      this.formatCaption(matches[1]);
    } else {
      throw new SyntaxError(`Illegal Line: ${line}`);
    }
    this.formatTimeline(matches[2]);

    this.y += this.config.h_line;
  }

  private formatCaption(caption: string): void {
    const { w_caption, h_line, caption_font } = this.config;
    this.elements.push(
      `<text x="${w_caption - 5}" y="${this.y + h_line - 1.5}" text-anchor="end" ` +
        `font-size="${h_line}" ${caption_font}>${escapeText(caption)}</text>`
    );
  }

  private formatTimeline(line: string): void {
    const timeline = new TimeLine(this.config, this.y);
    this.elements.push(timeline.parse(line));
    if (timeline.x > this.xMax) this.xMax = timeline.x;
    this.guides.push(...timeline.guides);
    this.highlights.push(...timeline.highlights);
  }

  /** グリッド・ガイド・ハイライトの、上端と下端の y 座標 */
  private verticalRange(): [top: number, bottom: number] {
    const half = this.config.margin / 2;
    return [-half, this.y + half];
  }

  private processGrid(): void {
    if (!this.grid) return;
    const { grid_offset, grid_step, grid_style } = this.config;
    const [top, bottom] = this.verticalRange();
    const step = this.grid.interval * grid_step;
    if (step <= 0) return; // 無限ループになる
    for (let x = this.grid.start + this.grid.interval * grid_offset; x < this.xMax; x += step) {
      this.elements.unshift(`<path d="M${x},${top}V${bottom}" ${grid_style} />`);
    }
  }

  private processGuides(): void {
    const [top, bottom] = this.verticalRange();
    for (const [x, style] of this.guides) {
      this.elements.push(`<path d="M${x},${top}V${bottom}" ${style} />`);
    }
  }

  private processHighlights(): void {
    const [top, bottom] = this.verticalRange();
    for (const highlight of this.highlights) {
      if (typeof highlight === 'number') continue; // ] で閉じられていない
      const [start, end, style] = highlight;
      this.elements.unshift(`<path d="M${start},${top}V${bottom}H${end}V${top}Z" ${style} />`);
    }
  }
}
