tchart-coffee
================

概要
----------------

このようなテキストを入力すると、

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

こんなタイミングチャートを生成する javascript ライブラリとエディタを提供します。

```tchart2svg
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

MIT ライセンスの下、以下のアドレスで公開されています。

+ GitHub : [https://github.com/osamutake/tchart-coffee](https://github.com/osamutake/tchart-coffee)
+ npm: [https://www.npmjs.com/package/tchart-coffee](https://www.npmjs.com/package/tchart-coffee)

ライブラリ
----------------

[![NPM](https://nodei.co/npm/tchart-coffee.png?downloads=true&downloadRank=true)](https://www.npmjs.com/package/tchart-coffee)

### Use with Node.js

```bash
$ npm install tchart-coffee
```

```javascript
import TimingChart from 'tchart-coffee';
const svg = TimingChart.format(source);
```

CommonJS では `const TimingChart = require('tchart-coffee');` とします。

### コマンドラインで使う

```bash
$ npx -p tchart-coffee tchart2svg sample.tchart -o sample.svg
```

`tchart2svg --help` でオプションの一覧を表示します。

### Use on the Web

```html
<script src="https://cdn.jsdelivr.net/npm/tchart-coffee@{{version}}/lib/tchart.min.js"></script>
<script>
  const svg = TimingChart.format(source);
</script>
```

### API

[詳しいライブラリの使い方はこちらです](library.md)

エディタ
----------------

こちらからご利用いただけます。

[https://osamutake.github.io/tchart-coffee/editor.html](https://osamutake.github.io/tchart-coffee/editor.html)

* 清書したタイミングチャートを SVG または PNG 形式で保存したり、クリップボードへコピーしたりできます。
* 入力内容はサーバーに送られることなく、完全にブラウザ上だけで画像を生成しますので、守秘義務の問題も発生しません。心配であればリンク先の html を PC に保存して、そこから立ち上げれば、完全にオフラインの状態でも動作します。

チャート文法
----------------

[こちらをご覧下さい](syntax.md)

謝辞
----------------

熊谷正朗さんの "Timing chart formatter by kumagai" を大いに参考にさせていただきました。→
[http://www.mech.tohoku-gakuin.ac.jp/rde/contents/library/tchart/indexframe.html](http://www.mech.tohoku-gakuin.ac.jp/rde/contents/library/tchart/indexframe.html)

記述文法はほぼ熊谷さんの tchart を踏襲しています。

大変有用なツールをご提供くださったことに感謝いたします。
