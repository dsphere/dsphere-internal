import tseslint from 'typescript-eslint';
import boundaries from 'eslint-plugin-boundaries';
import reactHooks from 'eslint-plugin-react-hooks';

const uiGuardPhase = process.env.UI_GUARD_PHASE === 'error' ? 'error' : 'warn';

export default [
  {
    ignores: ['dist/**', 'node_modules/**', 'coverage/**'],
  },
  {
    files: ['**/*.{ts,tsx,js,jsx}'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
      },
    },
    plugins: {
      '@typescript-eslint': tseslint.plugin,
      boundaries,
      'react-hooks': reactHooks,
    },
    settings: {
      'boundaries/elements': [
        { type: 'uikit', pattern: 'components/uicontrols/**' },
        { type: 'feature', pattern: 'components/*/**', mode: 'folder' },
        { type: 'shared', pattern: '{services,hooks,utils,contexts,lib,config}/**' },
      ],
    },
    rules: {
      'no-restricted-imports': [
        uiGuardPhase,
        {
          patterns: [
            {
              group: ['*/components/uicontrols/*', '@/components/uicontrols/*'],
              message: 'Import UI controls only from the public barrel: "@/components/uicontrols".',
            },
          ],
        },
      ],
      'boundaries/element-types': [
        uiGuardPhase,
        {
          default: 'allow',
          rules: [
            { from: 'feature', allow: ['feature', 'uikit', 'shared'] },
            { from: 'uikit', allow: ['uikit', 'shared'] },
            { from: 'shared', allow: ['shared', 'uikit'] },
          ],
        },
      ],
    },
  },
  {
    files: ['components/**/*.{ts,tsx,js,jsx}'],
    ignores: ['components/uicontrols/**'],
    rules: {
      'no-restricted-syntax': [
        uiGuardPhase,
        {
          selector: "JSXAttribute[name.name='style']",
          message: 'Avoid inline styles in feature modules; use UI controls and tokenized classes.',
        },
        {
          selector: "JSXOpeningElement[name.name='button']",
          message: 'Use standard Button from uicontrols instead of raw <button>.',
        },
        {
          selector: "JSXOpeningElement[name.name='input']",
          message: 'Use standard input controls from uicontrols instead of raw <input>.',
        },
        {
          selector: "JSXOpeningElement[name.name='select']",
          message: 'Use standard select controls from uicontrols instead of raw <select>.',
        },
      ],
    },
  },
];
