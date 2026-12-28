# tchart-coffee

Timing chart formatter that converts a source text of a timing chart into SVG graphics.  
テキストで書かれたタイミングチャートを SVG に変換します。

**[Online editor / オンラインエディタ](https://osamutake.github.io/tchart-coffee/editor.html)** | **[Documents (Japanese) / 説明](https://osamutake.github.io/tchart-coffee/)** | [npm](https://www.npmjs.com/package/tchart-coffee)

It includes a JavaScript library, a command line tool and an online visual editor,
which convert a source text like the following:  
JavaScript のライブラリ、コマンドラインツール、チャートソースエディタを含んでおり、次のようなソースコードを

```nohighlight
aclk    ~_~_~_~_~_~_~_~_~_~_
awaddr  ==?X=A1==X=A2X=A3==X==?=X=A4X=?
awvalid __~~~~~~~~~~____~~__
awready ____[~~~~]__[~~]____[~~]__
wdata   ====?X=D1X=D2X=?X=D3X=?X=D4==X=?
wvalid  ____~~~~__~~__~~~~__
wready  ____~~~~__~~____~~__
bresp   ====00================
bvalid  ____~~~~__~~____~~__
bready  ~~~~~~~~~~~~~~~~~~1~~
```

into a timing chart like:  
次のようなチャートに変換できます。

![example.svg](docs/example.svg)

# Usage / 使い方

```bash
npm install tchart-coffee
```

```javascript
import TimingChart from 'tchart-coffee'; // or: const TimingChart = require('tchart-coffee');
const svg = TimingChart.format(source);
```

In browsers / ブラウザで:

```html
<script src="https://cdn.jsdelivr.net/npm/tchart-coffee/lib/tchart.min.js"></script>
<script>
  const svg = TimingChart.format(source);
</script>
```

On the command line / コマンドラインで:

```bash
npx -p tchart-coffee tchart2svg sample.tchart -o sample.svg
```

# Development / 開発

Node.js (see [.nvmrc](.nvmrc)) and [pnpm](https://pnpm.io/) are required.

| Command | |
| --- | --- |
| `pnpm install` | 依存パッケージの導入 |
| `pnpm dev` | エディタを開発サーバーで開く |
| `pnpm test` | テスト。出力を意図して変えたときは `pnpm test -u` で期待値の SVG を更新する |
| `pnpm build` | `lib/` (npm パッケージ) と `site/` (エディタとドキュメント) を生成 |

`master` に push すると、GitHub Actions がテストし、`site/` を GitHub Pages に公開します。

# 名前について

当初 CoffeeScript で書かれていたため、この名前になりました。現在は TypeScript で書かれていますが、歴史的経緯でそのままにしています。

# 謝辞

熊谷正朗さんの "Timing chart formatter by kumagai"  
[http://www.mech.tohoku-gakuin.ac.jp/rde/contents/library/tchart/indexframe.html](http://www.mech.tohoku-gakuin.ac.jp/rde/contents/library/tchart/indexframe.html)

を大いに参考にさせていただきました。

記述文法はほぼ熊谷さんの tchart を踏襲しています。

大変有用なツールをご提供くださったことに感謝いたします。

# ライセンス

MIT
