import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['lib', 'site']),
  js.configs.recommended,
  tseslint.configs.recommended,
  { files: ['scripts/**', 'bin/**'], languageOptions: { globals: globals.node } }
);
