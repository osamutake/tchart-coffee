# Changelog

## 2.0.0

The project has been rewritten in TypeScript. The syntax of charts and the API are unchanged, but some charts are drawn differently because of the bug fixes below.

### Breaking changes

- Node.js 20 or later is required.
- Characters after a label of two or more characters are no longer skipped when the label is followed by `|`, `[`, `]` or a space ([#4](https://github.com/osamutake/tchart-coffee/issues/4)). Charts that contain such lines, e.g. `s =D0|=X=`, become longer by the characters that used to be lost.
- `<`, `>` and `"` in `%` lines are escaped ([#1](https://github.com/osamutake/tchart-coffee/issues/1)). SVG tags written there are now shown as text.
- A label before any signal state, e.g. `a abc`, throws `SyntaxError` instead of `TypeError`.

### Added

- ES module (`import TimingChart from 'tchart-coffee'`) and type definitions. `require('tchart-coffee')` and `lib/tchart.min.js` still work as before.
- The online editor has moved to <https://osamutake.github.io/tchart-coffee/editor.html>, and can copy SVG and PNG to the clipboard.

### Fixed

- Bare `&` is escaped ([#8](https://github.com/osamutake/tchart-coffee/issues/8)), and `&#160;` is used instead of `&nbsp;`, so that the generated SVG files are well-formed.
- All of the doubled quotes in a quoted signal name are unescaped ([#5](https://github.com/osamutake/tchart-coffee/issues/5)).
- Lines such as `s |_~`, `s [_~]_` and `s _-?_` no longer cause an exception, and `s -_?_` no longer generates broken path data.
- `@grid_step` of 0 or less no longer causes an infinite loop.
- `tchart2svg`: numeric options such as `--w-caption` work correctly, and `--grid-offset` is accepted.
