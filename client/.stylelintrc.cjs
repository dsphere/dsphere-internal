const phase = process.env.UI_GUARD_PHASE === 'error' ? 'error' : 'warning';

module.exports = {
  extends: ['stylelint-config-standard'],
  ignoreFiles: ['dist/**', 'node_modules/**'],
  plugins: ['stylelint-declaration-strict-value'],
  rules: {
    'import-notation': null,
    'comment-empty-line-before': null,
    'selector-class-pattern': null,
    'media-feature-range-notation': null,
    'custom-property-empty-line-before': null,
    'color-hex-length': null,
    'scale-unlimited/declaration-strict-value': [
      [
        'color',
        'background-color',
        'border-color',
        'box-shadow',
        'font-size',
        'line-height',
        'border-radius',
        'z-index',
      ],
      {
        severity: phase,
        ignoreValues: [
          'inherit',
          'transparent',
          'currentColor',
          'none',
          '0',
          '1px',
          '100%',
          'auto',
          'normal',
        ],
        disableFix: true,
        message: 'Use design tokens/CSS variables instead of hard-coded style values.',
      },
    ],
    'color-no-hex': [true, { severity: phase }],
  },
};
