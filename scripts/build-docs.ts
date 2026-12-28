/** docs/*.md を site/*.html にする。```tchart2svg のブロックは、ここで SVG に変換して埋め込む */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import MarkdownIt from 'markdown-it';
import pkg from '../package.json' with { type: 'json' };
import TimingChart from '../src/tchart.ts';

const docs = new URL('../docs/', import.meta.url);
const site = new URL('../site/', import.meta.url);

const md = new MarkdownIt({ html: true });
const { escapeHtml } = md.utils;

const defaultFence = md.renderer.rules.fence!;
md.renderer.rules.fence = (tokens, index, ...rest) => {
  const token = tokens[index];
  if (token.info.trim() !== 'tchart2svg') return defaultFence(tokens, index, ...rest);
  return `<div class="tchart">${TimingChart.format(token.content)}</div>\n`;
};

interface Heading {
  level: number;
  id: string;
  html: string;
}

/** 見出しに 1-3 のような番号の id を付ける。以前から #1-3 の形でリンクされているので、変えないこと */
function numberHeadings(tokens: ReturnType<typeof md.parse>): Heading[] {
  const headings: Heading[] = [];
  const counts: number[] = [];
  tokens.forEach((token, index) => {
    if (token.type !== 'heading_open') return;
    const level = Number(token.tag.slice(1));
    while (counts.length < level) counts.push(0);
    counts.length = level;
    counts[level - 1]++;
    const id = counts.join('-');
    token.attrSet('id', id);
    const html = md.renderer.renderInline(tokens[index + 1].children ?? [], md.options, {});
    headings.push({ level, id, html });
  });
  return headings;
}

/** GitHub 上でも辿れるように .md で書いたリンクを、.html に直す */
function convertLinks(tokens: ReturnType<typeof md.parse>): void {
  for (const token of tokens) {
    for (const child of token.children ?? []) {
      const href = child.attrGet('href');
      if (typeof href === 'string')
        child.attrSet('href', href.replace(/^(\w+)\.md(?=#|$)/, '$1.html'));
    }
  }
}

mkdirSync(site, { recursive: true });
const style = readFileSync(new URL('style.css', docs), 'utf8');

for (const file of readdirSync(docs).filter((name) => name.endsWith('.md'))) {
  const source = readFileSync(new URL(file, docs), 'utf8').replaceAll('{{version}}', pkg.version);
  const tokens = md.parse(source, {});
  convertLinks(tokens);
  const headings = numberHeadings(tokens);
  const toc = headings
    .map(({ level, id, html }) => `<li class="level-${level}"><a href="#${id}">${html}</a></li>`)
    .join('\n');
  const body = md.renderer
    .render(tokens, md.options, {})
    .replace('</h1>', () => `</h1>\n<nav><ul>\n${toc}\n</ul></nav>`);
  const title = /^(?:# (.+)|(.+)\n=+)$/m.exec(source);
  writeFileSync(
    new URL(file.replace(/\.md$/, '.html'), site),
    `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${escapeHtml(title?.[1] ?? title?.[2] ?? pkg.name)}</title>
<style>
${style}</style>
</head>
<body>
${body}</body>
</html>
`
  );
}
