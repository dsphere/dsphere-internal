/** Jest config for quotations module only: 80% statements/lines/functions, 60% branches (per design). */
import base from './jest.config.js';

export default {
  ...base,
  collectCoverage: true,
  collectCoverageFrom: ['modules/quotations/**/*.js'],
  coverageThreshold: {
    global: {
      statements: 80,
      branches: 60,
      functions: 80,
      lines: 80,
    },
  },
  testMatch: ['**/modules/quotations/**/*.test.js'],
};
