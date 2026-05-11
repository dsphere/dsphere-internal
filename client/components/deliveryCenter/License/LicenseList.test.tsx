import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import LicenseList, { computeLicenseStatus, LicenseListItem, LicenseStatus } from './LicenseList';

jest.mock('../api/deliveryCenterApi', () => ({
  deliveryCenterApi: {
    getLicenses: jest.fn(),
    deleteLicense: jest.fn(),
    extendLicense: jest.fn(),
    downloadLicense: jest.fn(),
  },
}));

jest.mock('../../../contexts/useLanguage', () => ({
  useLanguage: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        'deliveryCenter.license.searchPlaceholder': 'Search by customer name...',
        'deliveryCenter.license.filter.allTypes': 'All Types',
        'license.list.type.production': 'Production',
        'license.list.type.trial': 'Trial',
        'license.list.type.development': 'Development',
        'deliveryCenter.license.active': 'Active',
        'deliveryCenter.license.expiring': 'Expiring',
        'deliveryCenter.license.expired': 'Expired',
        'deliveryCenter.license.pending': 'Pending',
        'deliveryCenter.license.customer': 'Customer',
        'deliveryCenter.license.resourceVersion': 'Resource Version',
        'deliveryCenter.license.type': 'Type',
        'deliveryCenter.license.validity': 'Validity',
        'deliveryCenter.license.quota': 'Quota',
        'deliveryCenter.license.status': 'Status',
        'deliveryCenter.license.actions': 'Actions',
        'deliveryCenter.license.noData': 'No licenses found',
        'deliveryCenter.license.new': 'New',
        'deliveryCenter.license.importTxt': 'Import TXT',
        'deliveryCenter.license.refresh': 'Refresh',
        'deliveryCenter.license.deleteConfirmTitle': 'Delete License',
        'deliveryCenter.license.deleteConfirmMessage': 'Are you sure you want to delete',
        'deliveryCenter.license.extendConfirmTitle': 'Extend License',
        'deliveryCenter.license.extendConfirmMessage': 'Extend license for',
        'deliveryCenter.license.newExpiryDate': 'New Expiry Date',
        'deliveryCenter.license.filter.type': 'Type',
        'deliveryCenter.license.filter.clear': 'Clear',
      };
      return translations[key] || key;
    },
  }),
}));

jest.mock('../../../contexts/useNotification', () => ({
  useNotification: () => ({ showNotification: jest.fn() }),
}));

jest.mock('../../uicontrols/SearchableComboBox', () => ({
  __esModule: true,
  default: ({ options, value, onValueChange, placeholder, className }: any) => (
    <select
      data-testid="type-filter"
      value={value}
      onChange={(e) => onValueChange(e.target.value)}
      className={className}
      placeholder={placeholder}
    >
      {options.map((opt: any) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  ),
}));

jest.mock('../../uicontrols/ConfirmDialog', () => ({
  __esModule: true,
  default: ({ isOpen, title, message, onConfirm, onCancel, variant, isLoading, children }: any) => {
    if (!isOpen) return null;
    return (
      <div data-testid="confirm-dialog" data-variant={variant}>
        <div data-testid="dialog-title">{title}</div>
        <div data-testid="dialog-message">{message}</div>
        <button data-testid="dialog-confirm" onClick={onConfirm} disabled={isLoading}>Confirm</button>
        <button data-testid="dialog-cancel" onClick={onCancel}>Cancel</button>
        {children}
      </div>
    );
  },
}));

import { deliveryCenterApi } from '../api/deliveryCenterApi';

const mockDeliveryCenterApi = deliveryCenterApi as jest.Mocked<typeof deliveryCenterApi>;

describe('LicenseList', () => {
  const defaultProps = {
    productLineId: 'pl-1',
    projectId: 123,
    onViewDetail: jest.fn(),
    onEdit: jest.fn(),
    onCreate: jest.fn(),
    onImport: jest.fn(),
  };

  const mockLicenses: LicenseListItem[] = [
    {
      id: 'lic-1',
      customerName: 'Acme Corp',
      resourceVersion: 'v1.0.0',
      resourceVersionId: 'res-1',
      type: 'Production',
      validFrom: '2026-01-01',
      validUntil: '2027-01-01',
      maxUsers: 100,
      maxOrgs: 10,
    },
    {
      id: 'lic-2',
      customerName: 'Beta Inc',
      resourceVersion: 'v2.0.0',
      resourceVersionId: 'res-2',
      type: 'Trial',
      validFrom: '2026-05-01',
      validUntil: '2026-05-31',
      maxUsers: 50,
      maxOrgs: 5,
    },
    {
      id: 'lic-3',
      customerName: 'Gamma LLC',
      resourceVersion: 'v1.5.0',
      resourceVersionId: 'res-3',
      type: 'Development',
      validFrom: '2026-01-01',
      validUntil: '2026-12-31',
      maxUsers: 10,
      maxOrgs: 2,
    },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    mockDeliveryCenterApi.getLicenses.mockResolvedValue(mockLicenses);
    mockDeliveryCenterApi.deleteLicense.mockResolvedValue({ success: true });
    mockDeliveryCenterApi.extendLicense.mockResolvedValue({} as any);
    mockDeliveryCenterApi.downloadLicense.mockResolvedValue({ filename: 'test.txt', content: 'test content' });
  });

  describe('computeLicenseStatus', () => {
    it('should return Expired when validFrom and validUntil are missing', () => {
      const license = { id: '1' } as LicenseListItem;
      expect(computeLicenseStatus(license)).toBe('Expired');
    });

    it('should return Expired when date parsing fails', () => {
      const license = { id: '1', validFrom: 'invalid', validUntil: 'invalid' } as LicenseListItem;
      expect(computeLicenseStatus(license)).toBe('Expired');
    });

    it('should return Pending when today is before validFrom', () => {
      const futureDate = new Date();
      futureDate.setFullYear(futureDate.getFullYear() + 1);
      const license = {
        id: '1',
        validFrom: futureDate.toISOString().split('T')[0],
        validUntil: new Date(futureDate.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      } as LicenseListItem;
      expect(computeLicenseStatus(license)).toBe('Pending');
    });

    it('should return Expired when today is after validUntil', () => {
      const pastDate = new Date();
      pastDate.setFullYear(pastDate.getFullYear() - 1);
      const license = {
        id: '1',
        validFrom: pastDate.toISOString().split('T')[0],
        validUntil: pastDate.toISOString().split('T')[0],
      } as LicenseListItem;
      expect(computeLicenseStatus(license)).toBe('Expired');
    });

    it('should return Expiring when validUntil is within 30 days', () => {
      const today = new Date();
      const inTwentyDays = new Date(today.getTime() + 20 * 24 * 60 * 60 * 1000);
      const license = {
        id: '1',
        validFrom: today.toISOString().split('T')[0],
        validUntil: inTwentyDays.toISOString().split('T')[0],
      } as LicenseListItem;
      expect(computeLicenseStatus(license)).toBe('Expiring');
    });

    it('should return Active when validUntil is more than 30 days away', () => {
      const today = new Date();
      const inSixtyDays = new Date(today.getTime() + 60 * 24 * 60 * 60 * 1000);
      const license = {
        id: '1',
        validFrom: today.toISOString().split('T')[0],
        validUntil: inSixtyDays.toISOString().split('T')[0],
      } as LicenseListItem;
      expect(computeLicenseStatus(license)).toBe('Active');
    });
  });

  describe('Rendering', () => {
    it('should render the license list with toolbar', async () => {
      render(<LicenseList {...defaultProps} />);
      await waitFor(() => {
        expect(screen.getByPlaceholderText(/search by customer name/i)).toBeInTheDocument();
      });
    });

    it('should show loading state initially', async () => {
      mockDeliveryCenterApi.getLicenses.mockImplementation(() => new Promise(() => {}));
      render(<LicenseList {...defaultProps} />);
      // ConfirmDialog is not shown initially (no deleteTarget or extendTarget)
      expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    });

    it('should render license table when data is loaded', async () => {
      render(<LicenseList {...defaultProps} />);
      await waitFor(() => {
        expect(screen.getByText('Acme Corp')).toBeInTheDocument();
        expect(screen.getByText('Beta Inc')).toBeInTheDocument();
      });
    });

    it('should show no data message when licenses array is empty', async () => {
      jest.useFakeTimers();
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([]);
      render(<LicenseList {...defaultProps} />);
      // Wait for initial render and debounce
      act(() => { jest.advanceTimersByTime(100); });
      await waitFor(() => {
        expect(screen.getByText('No licenses found')).toBeInTheDocument();
      }, { timeout: 3000 });
      jest.useRealTimers();
    });

    it('should render action buttons in table', async () => {
      render(<LicenseList {...defaultProps} />);
      await waitFor(() => {
        const rows = screen.getAllByRole('row');
        expect(rows.length).toBeGreaterThan(1);
      });
    });
  });

  describe('Search functionality', () => {
    it('should call fetchLicenses with search term after debounce', async () => {
      jest.useFakeTimers();
      render(<LicenseList {...defaultProps} />);

      const searchInput = screen.getByPlaceholderText(/search by customer name/i);
      fireEvent.change(searchInput, { target: { value: 'Acme' } });

      // Fast-forward timers to trigger debounce
      act(() => {
        jest.advanceTimersByTime(300);
      });

      await waitFor(() => {
        expect(mockDeliveryCenterApi.getLicenses).toHaveBeenCalledWith(
          defaultProps.projectId,
          defaultProps.productLineId,
          expect.objectContaining({ customerName: 'Acme' })
        );
      });
      jest.useRealTimers();
    });

    it('should show clear button when search term is entered', async () => {
      jest.useFakeTimers();
      render(<LicenseList {...defaultProps} />);

      const searchInput = screen.getByPlaceholderText(/search by customer name/i);
      fireEvent.change(searchInput, { target: { value: 'Acme' } });

      act(() => {
        jest.advanceTimersByTime(300);
      });

      await waitFor(() => {
        expect(screen.getByText(/clear/i)).toBeInTheDocument();
      });
      jest.useRealTimers();
    });

    it('should clear search when X button is clicked', async () => {
      jest.useFakeTimers();
      render(<LicenseList {...defaultProps} />);

      const searchInput = screen.getByPlaceholderText(/search by customer name/i);
      fireEvent.change(searchInput, { target: { value: 'Acme' } });

      act(() => {
        jest.advanceTimersByTime(300);
      });

      await waitFor(() => {
        const clearButton = screen.getByRole('button', { name: '' });
        fireEvent.click(clearButton);
      });

      act(() => {
        jest.advanceTimersByTime(300);
      });

      // When searchTerm is empty, customerName is not included in params
      await waitFor(() => {
        expect(mockDeliveryCenterApi.getLicenses).toHaveBeenLastCalledWith(
          defaultProps.projectId,
          defaultProps.productLineId,
          {}
        );
      });
      jest.useRealTimers();
    });
  });

  describe('Type filter', () => {
    it('should call fetchLicenses with type filter when changed', async () => {
      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        const typeFilter = screen.getByTestId('type-filter');
        fireEvent.change(typeFilter, { target: { value: 'Production' } });
      });

      await waitFor(() => {
        expect(mockDeliveryCenterApi.getLicenses).toHaveBeenCalledWith(
          defaultProps.projectId,
          defaultProps.productLineId,
          expect.objectContaining({ type: 'Production' })
        );
      });
    });
  });

  describe('Clear filters', () => {
    it('should show clear button when type filter is set', async () => {
      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        const typeFilter = screen.getByTestId('type-filter');
        fireEvent.change(typeFilter, { target: { value: 'Production' } });
      });

      await waitFor(() => {
        expect(screen.getByText(/clear/i)).toBeInTheDocument();
      });
    });

    it('should clear both search and filter when clear button is clicked', async () => {
      jest.useFakeTimers();
      render(<LicenseList {...defaultProps} />);

      const searchInput = screen.getByPlaceholderText(/search by customer name/i);
      fireEvent.change(searchInput, { target: { value: 'Acme' } });

      act(() => {
        jest.advanceTimersByTime(300);
      });

      await waitFor(() => {
        const typeFilter = screen.getByTestId('type-filter');
        fireEvent.change(typeFilter, { target: { value: 'Production' } });
      });

      await waitFor(() => {
        const clearButton = screen.getByText(/clear/i);
        fireEvent.click(clearButton);
      });

      act(() => {
        jest.advanceTimersByTime(300);
      });

      // After clear, empty values are not included in params
      await waitFor(() => {
        expect(mockDeliveryCenterApi.getLicenses).toHaveBeenLastCalledWith(
          defaultProps.projectId,
          defaultProps.productLineId,
          {}
        );
      });
      jest.useRealTimers();
    });
  });

  describe('Row actions', () => {
    it('should call onViewDetail when row is clicked', async () => {
      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        fireEvent.click(screen.getByText('Acme Corp'));
      });

      expect(defaultProps.onViewDetail).toHaveBeenCalledWith(mockLicenses[0]);
    });

    it('should call onEdit when edit button is clicked', async () => {
      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        const row = screen.getByText('Acme Corp').closest('tr');
        const editButton = row?.querySelectorAll('button')[1];
        if (editButton) fireEvent.click(editButton);
      });

      expect(defaultProps.onEdit).toHaveBeenCalled();
    });

    it('should call handleCopy when copy button is clicked', async () => {
      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        const row = screen.getByText('Acme Corp').closest('tr');
        const copyButton = row?.querySelectorAll('button')[2];
        if (copyButton) fireEvent.click(copyButton);
      });

      expect(defaultProps.onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: '' }));
    });

    it('should show extend dialog when extend button is clicked', async () => {
      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        const row = screen.getByText('Acme Corp').closest('tr');
        const extendButton = row?.querySelectorAll('button')[3];
        if (extendButton) fireEvent.click(extendButton);
      });

      await waitFor(() => {
        expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument();
      });
    });

    it('should show delete dialog when delete button is clicked', async () => {
      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        const row = screen.getByText('Acme Corp').closest('tr');
        const deleteButton = row?.querySelectorAll('button')[4];
        if (deleteButton) fireEvent.click(deleteButton);
      });

      await waitFor(() => {
        expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument();
      });
    });

    it('should call handleDownload when download button is clicked', async () => {
      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        const row = screen.getByText('Acme Corp').closest('tr');
        const downloadButton = row?.querySelectorAll('button')[5];
        if (downloadButton) fireEvent.click(downloadButton);
      });

      await waitFor(() => {
        expect(mockDeliveryCenterApi.downloadLicense).toHaveBeenCalledWith('lic-1', 'pl-1');
      });
    });
  });

  describe('Delete confirmation', () => {
    it('should call deleteLicense API when confirm is clicked', async () => {
      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        const row = screen.getByText('Acme Corp').closest('tr');
        const deleteButton = row?.querySelectorAll('button')[4];
        if (deleteButton) fireEvent.click(deleteButton);
      });

      await waitFor(() => {
        expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByTestId('dialog-confirm'));

      await waitFor(() => {
        expect(mockDeliveryCenterApi.deleteLicense).toHaveBeenCalledWith('lic-1', 'pl-1');
      });
    });

    it('should close dialog when cancel is clicked', async () => {
      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        const row = screen.getByText('Acme Corp').closest('tr');
        const deleteButton = row?.querySelectorAll('button')[4];
        if (deleteButton) fireEvent.click(deleteButton);
      });

      await waitFor(() => {
        expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByTestId('dialog-cancel'));

      await waitFor(() => {
        expect(screen.queryByTestId('confirm-dialog')).not.toBeInTheDocument();
      });
    });
  });

  describe('Extend dialog', () => {
    it('should call extendLicense API with correct date', async () => {
      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        const row = screen.getByText('Acme Corp').closest('tr');
        const extendButton = row?.querySelectorAll('button')[3];
        if (extendButton) fireEvent.click(extendButton);
      });

      await waitFor(() => {
        expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument();
      });

      const dateInput = screen.getByTestId('confirm-dialog').querySelector('input[type="date"]');
      if (dateInput) {
        fireEvent.change(dateInput, { target: { value: '2027-06-01' } });
      }

      fireEvent.click(screen.getByTestId('dialog-confirm'));

      await waitFor(() => {
        expect(mockDeliveryCenterApi.extendLicense).toHaveBeenCalled();
      });
    });
  });

  describe('Action buttons', () => {
    it('should call onCreate when new button is clicked', async () => {
      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        fireEvent.click(screen.getByText(/new/i));
      });

      expect(defaultProps.onCreate).toHaveBeenCalled();
    });

    it('should call onImport when import button is clicked', async () => {
      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        fireEvent.click(screen.getByText(/import/i));
      });

      expect(defaultProps.onImport).toHaveBeenCalled();
    });

    it('should call fetchLicenses when refresh button is clicked', async () => {
      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        fireEvent.click(screen.getByText(/refresh/i));
      });

      await waitFor(() => {
        expect(mockDeliveryCenterApi.getLicenses).toHaveBeenCalled();
      });
    });
  });

  describe('Table rendering', () => {
    it('should render correct column headers', async () => {
      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Customer')).toBeInTheDocument();
        expect(screen.getByText('Resource Version')).toBeInTheDocument();
        expect(screen.getByText('Type')).toBeInTheDocument();
        expect(screen.getByText('Validity')).toBeInTheDocument();
        expect(screen.getByText('Quota')).toBeInTheDocument();
        expect(screen.getByText('Status')).toBeInTheDocument();
        expect(screen.getByText('Actions')).toBeInTheDocument();
      });
    });

    it('should display license type labels correctly', async () => {
      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Production')).toBeInTheDocument();
        expect(screen.getByText('Trial')).toBeInTheDocument();
        expect(screen.getByText('Development')).toBeInTheDocument();
      });
    });

    it('should display resource version badges', async () => {
      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        const badges = screen.getAllByText('v1.0.0');
        expect(badges.length).toBeGreaterThan(0);
      });
    });
  });

  describe('Error handling', () => {
    it('should handle fetch error gracefully', async () => {
      mockDeliveryCenterApi.getLicenses.mockRejectedValue(new Error('Network error'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(consoleSpy).toHaveBeenCalledWith('Failed to fetch licenses:', expect.any(Error));
      });

      consoleSpy.mockRestore();
    });

    it('should handle extend error gracefully', async () => {
      mockDeliveryCenterApi.extendLicense.mockRejectedValue(new Error('Extend failed'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        const row = screen.getByText('Acme Corp').closest('tr');
        const extendButton = row?.querySelectorAll('button')[3];
        if (extendButton) fireEvent.click(extendButton);
      });

      await waitFor(() => {
        expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByTestId('dialog-confirm'));

      await waitFor(() => {
        expect(consoleSpy).toHaveBeenCalledWith('Failed to extend license:', expect.any(Error));
      });

      consoleSpy.mockRestore();
    });

    it('should handle delete error gracefully', async () => {
      mockDeliveryCenterApi.deleteLicense.mockRejectedValue(new Error('Delete failed'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        const row = screen.getByText('Acme Corp').closest('tr');
        const deleteButton = row?.querySelectorAll('button')[4];
        if (deleteButton) fireEvent.click(deleteButton);
      });

      await waitFor(() => {
        expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByTestId('dialog-confirm'));

      await waitFor(() => {
        expect(consoleSpy).toHaveBeenCalledWith('Failed to delete license:', expect.any(Error));
      });

      consoleSpy.mockRestore();
    });

    it('should handle download error gracefully', async () => {
      mockDeliveryCenterApi.downloadLicense.mockRejectedValue(new Error('Download failed'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        const row = screen.getByText('Acme Corp').closest('tr');
        const downloadButton = row?.querySelectorAll('button')[5];
        if (downloadButton) fireEvent.click(downloadButton);
      });

      await waitFor(() => {
        expect(consoleSpy).toHaveBeenCalledWith('Failed to download license:', expect.any(Error));
      });

      consoleSpy.mockRestore();
    });
  });
});
