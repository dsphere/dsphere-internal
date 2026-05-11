import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import LicenseImportModal from '../License/LicenseImportModal';

jest.mock('../api/deliveryCenterApi', () => ({
  deliveryCenterApi: {
    importLicenseTxt: jest.fn(),
  },
}));

jest.mock('../../../contexts/useLanguage', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

jest.mock('../../../contexts/useNotification', () => ({
  useNotification: () => ({
    showNotification: jest.fn(),
  }),
}));

jest.mock('../../uicontrols/StandardDrawer', () => ({
  __esModule: true,
  default: ({ isOpen, onClose, title, children, footerRightActions }: any) => {
    if (!isOpen) return null;
    return (
      <div data-testid="drawer" aria-label={title}>
        <button data-testid="drawer-close" onClick={onClose}>Close</button>
        <div>{title}</div>
        {children}
        {footerRightActions && footerRightActions.map((a: any) => (
          <button key={a.id} data-testid={`drawer-action-${a.id}`} onClick={a.onClick} disabled={a.disabled}>
            {a.label}
          </button>
        ))}
      </div>
    );
  },
}));

import { deliveryCenterApi } from '../api/deliveryCenterApi';

const mockImportTxt = deliveryCenterApi.importLicenseTxt as jest.MockedFunction<typeof deliveryCenterApi.importLicenseTxt>;

describe('LicenseImportModal', () => {
  const defaultProps = {
    open: true,
    onClose: jest.fn(),
    onImported: jest.fn(),
    productLineId: 'pl-1',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should render when open', () => {
    render(<LicenseImportModal {...defaultProps} />);

    expect(screen.getByTestId('drawer')).toBeInTheDocument();
    expect(screen.getByText('deliveryCenter.license.importTxtTitle')).toBeInTheDocument();
  });

  it('should not render when closed', () => {
    render(<LicenseImportModal {...defaultProps} open={false} />);

    expect(screen.queryByTestId('drawer')).not.toBeInTheDocument();
  });

  it('should have textarea for content input', () => {
    render(<LicenseImportModal {...defaultProps} />);

    const textarea = screen.getByPlaceholderText(/customer: Example Corp/);
    expect(textarea).toBeInTheDocument();
  });

  it('should update textarea value on input', () => {
    render(<LicenseImportModal {...defaultProps} />);

    const textarea = screen.getByPlaceholderText(/customer: Example Corp/);
    fireEvent.change(textarea, { target: { value: 'customer: Test Corp' } });

    expect(textarea).toHaveValue('customer: Test Corp');
  });

  it('should show preview when valid content is entered', () => {
    render(<LicenseImportModal {...defaultProps} />);

    const textarea = screen.getByPlaceholderText(/customer: Example Corp/);
    fireEvent.change(textarea, {
      target: {
        value: 'customer: Test Corp\ncontract: CN-001\nvalid_from: 2026-01-01\nvalid_until: 2027-01-01\nmax_users: 100\n---\ncustomer: Another Corp',
      },
    });

    expect(screen.getByText(/deliveryCenter.license.previewCount/)).toBeInTheDocument();
  });

  it('should disable import button when content is empty', () => {
    render(<LicenseImportModal {...defaultProps} />);

    const importButton = screen.getByTestId('drawer-action-import');
    expect(importButton).toBeDisabled();
  });

  it('should enable import button when content is entered', () => {
    render(<LicenseImportModal {...defaultProps} />);

    const textarea = screen.getByPlaceholderText(/customer: Example Corp/);
    fireEvent.change(textarea, { target: { value: 'customer: Test' } });

    const importButton = screen.getByTestId('drawer-action-import');
    expect(importButton).not.toBeDisabled();
  });

  it('should call import API on import click', async () => {
    mockImportTxt.mockResolvedValue({ id: 'lic-1' });

    render(<LicenseImportModal {...defaultProps} />);

    const textarea = screen.getByPlaceholderText(/customer: Example Corp/);
    fireEvent.change(textarea, { target: { value: 'customer: Test Corp\nversion: v1.0.0' } });

    const importButton = screen.getByTestId('drawer-action-import');
    fireEvent.click(importButton);

    await waitFor(() => {
      expect(mockImportTxt).toHaveBeenCalledWith(
        'customer: Test Corp\nversion: v1.0.0',
        'pl-1'
      );
    });
  });

  it('should call onImported and onClose on successful import', async () => {
    mockImportTxt.mockResolvedValue({ id: 'lic-1' });
    const onImported = jest.fn();
    const onClose = jest.fn();

    render(<LicenseImportModal {...defaultProps} onImported={onImported} onClose={onClose} />);

    const textarea = screen.getByPlaceholderText(/customer: Example Corp/);
    fireEvent.change(textarea, { target: { value: 'customer: Test' } });

    const importButton = screen.getByTestId('drawer-action-import');
    fireEvent.click(importButton);

    await waitFor(() => {
      expect(onImported).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('should handle import error', async () => {
    mockImportTxt.mockRejectedValue(new Error('Import failed'));

    render(<LicenseImportModal {...defaultProps} />);

    const textarea = screen.getByPlaceholderText(/customer: Example Corp/);
    fireEvent.change(textarea, { target: { value: 'customer: Test' } });

    const importButton = screen.getByTestId('drawer-action-import');
    fireEvent.click(importButton);

    await waitFor(() => {
      expect(mockImportTxt).toHaveBeenCalled();
    });
  });

  it('should clear content on close', () => {
    const onClose = jest.fn();
    render(<LicenseImportModal {...defaultProps} onClose={onClose} />);

    const textarea = screen.getByPlaceholderText(/customer: Example Corp/);
    fireEvent.change(textarea, { target: { value: 'some content' } });

    const closeButton = screen.getByTestId('drawer-close');
    fireEvent.click(closeButton);

    expect(onClose).toHaveBeenCalled();
  });

  it('should not import when productLineId is null', async () => {
    render(<LicenseImportModal {...defaultProps} productLineId={null} />);

    const textarea = screen.getByPlaceholderText(/customer: Example Corp/);
    fireEvent.change(textarea, { target: { value: 'customer: Test' } });

    const importButton = screen.getByTestId('drawer-action-import');
    fireEvent.click(importButton);

    expect(mockImportTxt).not.toHaveBeenCalled();
  });

  it('should show file upload button', () => {
    render(<LicenseImportModal {...defaultProps} />);

    expect(screen.getByText('deliveryCenter.license.selectTxtFile')).toBeInTheDocument();
  });
});
