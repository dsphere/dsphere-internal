
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import CopyLinkButton from './CopyLinkButton';

// Mock contexts
const mockShowNotification = jest.fn();
const mockT = jest.fn((key) => key);

jest.mock('../../contexts/useNotification', () => ({
  useNotification: () => ({
    showNotification: mockShowNotification,
  }),
}));

jest.mock('../../contexts/useLanguage', () => ({
  useLanguage: () => ({
    t: mockT,
  }),
}));

// Mock clipboard
Object.assign(navigator, {
  clipboard: {
    writeText: jest.fn(),
  },
});

describe('CopyLinkButton', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders correctly', () => {
    const { getByRole } = render(<CopyLinkButton />);
    expect(getByRole('button')).toBeInTheDocument();
  });

  it('copies current url to clipboard when clicked', async () => {
    const { getByRole } = render(<CopyLinkButton />);
    const button = getByRole('button');

    fireEvent.click(button);

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(window.location.href);
    await waitFor(() => {
      expect(mockShowNotification).toHaveBeenCalledWith('common.linkCopied', 'success');
    });
  });

  it('copies provided url when url prop is present', async () => {
    const testUrl = 'https://example.com/test';
    const { getByRole } = render(<CopyLinkButton url={testUrl} />);
    const button = getByRole('button');

    fireEvent.click(button);

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(testUrl);
  });
});
