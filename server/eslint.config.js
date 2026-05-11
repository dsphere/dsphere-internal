import js from '@eslint/js';
import importPlugin from 'eslint-plugin-import';

const nodeGlobals = {
  // Node.js globals
  require: 'readonly',
  module: 'readonly',
  exports: 'readonly',
  __dirname: 'readonly',
  __filename: 'readonly',
  process: 'readonly',
  console: 'readonly',
  Buffer: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  setInterval: 'readonly',
  clearInterval: 'readonly',
  setImmediate: 'readonly',
  clearImmediate: 'readonly',
  global: 'readonly',
  globalThis: 'readonly',
  // Browser/V8 globals that are available in Node
  URL: 'readonly',
  URLSearchParams: 'readonly',
  fetch: 'readonly',
  TextEncoder: 'readonly',
  TextDecoder: 'readonly',
  AbortController: 'readonly',
  AbortSignal: 'readonly',
  // Jest globals
  jest: 'readonly',
  describe: 'readonly',
  it: 'readonly',
  test: 'readonly',
  expect: 'readonly',
  beforeEach: 'readonly',
  beforeAll: 'readonly',
  afterEach: 'readonly',
  afterAll: 'readonly',
};

export default [
  {
    ignores: ['node_modules/**', 'dist/**', 'build/**', 'node_modules/*', '**/*.d.ts', 'mcp/**', 'mcp/*', '**/@modelcontextprotocol/**', 'public/assets/**', 'public/scripts/**', '.dsphere/**'],
  },
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...js.configs.recommended.globals,
        ...nodeGlobals,
      }
    },
    plugins: {
      import: importPlugin
    },
    rules: {
      // Verify all imports exist
      'import/no-unresolved': 'error',
      // Check that named exports actually exist
      'import/named': 'error',
      // Require file extensions for ESM
      'import/extensions': ['error', 'always', {
        js: 'always',
        mjs: 'always',
        jsx: 'always',
        ts: 'never',
        tsx: 'never'
      }],
      // Catch other common issues
      'no-unused-vars': ['warn', {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_'
      }],
      'no-redeclare': 'error',
      'no-duplicate-imports': 'error'
    },
    settings: {
      'import/resolver': {
        node: {
          extensions: ['.js', '.mjs', '.jsx']
        }
      }
    }
  }
];
