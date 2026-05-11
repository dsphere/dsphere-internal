import React from 'react';
import { describe, it, expect } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import { renderAssertionSummary } from './step-workflow/assertionSummary';

describe('QATestCaseDetailPage assertion summary rendering', () => {
  it('renders pass summary when assertion report exists', () => {
    render(
      <div>
        {renderAssertionSummary({
          assertionSummary: { total: 2, passed: 2, failed: 0, skipped: 0, requiredFailures: 0 },
          assertionReport: {
            rules: [
              { id: 'url-target', status: 'passed', required: true, message: 'URL assertion passed' }
            ]
          }
        })}
      </div>
    );

    expect(screen.getByText('Assertions: 2/2 passed')).toBeInTheDocument();
  });

  it('renders failed rule details when failures exist', () => {
    render(
      <div>
        {renderAssertionSummary({
          assertionSummary: { total: 2, passed: 1, failed: 1, skipped: 0, requiredFailures: 1 },
          assertionReport: {
            rules: [
              { id: 'url-target', status: 'failed', required: true, message: 'URL assertion failed' }
            ]
          }
        })}
      </div>
    );

    expect(screen.getByText('Assertions: 1/2 passed')).toBeInTheDocument();
    expect(screen.getByText('Failed: URL assertion failed')).toBeInTheDocument();
  });
});
