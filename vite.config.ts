import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

/** エディタ。保存すればオフラインでも使えるように、1 つの HTML にまとめる */
export default defineConfig({
  root: path('./src/editor'),
  plugins: [viteSingleFile()],
  build: {
    outDir: path('./site'),
    emptyOutDir: true,
    rolldownOptions: { input: path('./src/editor/editor.html') },
  },
});
