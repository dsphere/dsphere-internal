import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import LicenseList from '../LicenseList';
import { deliveryCenterApi } from '../../api/deliveryCenterApi';
import { LicenseListItem } from '../LicenseList';

jest.mock('../../../../contexts/useLanguage', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

jest.mock('../../../../contexts/useNotification', () => ({
  useNotification: () => ({ showNotification: jest.fn() }),
}));

jest.mock('../../api/deliveryCenterApi', () => ({
  deliveryCenterApi: {
    getLicenses: jest.fn(),
    extendLicense: jest.fn(),
    deleteLicense: jest.fn(),
    downloadLicense: jest.fn(),
  },
}));

// Mock ConfirmDialog to actually call onConfirm/onCancel when buttons are clicked
jest.mock('../../../uicontrols/ConfirmDialog', () => ({
  __esModule: true,
  default: ({ isOpen, onConfirm, onCancel, children }: any) => {
    if (!isOpen) return null;
    return (
      <div data-testid="confirm-dialog">
        {children && <div data-testid="confirm-dialog-children">{children}</div>}
        <button data-testid="confirm-dialog-confirm" onClick={onConfirm}>Confirm</button>
        <button data-testid="confirm-dialog-cancel" onClick={onCancel}>Cancel</button>
      </div>
    );
  },
}));

const mockDeliveryCenterApi = deliveryCenterApi as jest.Mocked<typeof deliveryCenterApi>;

describe('LicenseList', () => {
  const mockLicenses: LicenseListItem[] = [
    {
      id: 'lic-1',
      customerName: 'Active Corp',
      resourceVersion: 'v1.0',
      validFrom: '2020-01-01',
      validUntil: '2030-01-01', // Active - far future
      status: 'Active',
    },
    {
      id: 'lic-2',
      customerName: 'Expiring Corp',
      resourceVersion: 'v2.0',
      validFrom: '2020-01-01',
      validUntil: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], // Expiring - within 30 days
      status: 'Expiring',
    },
    {
      id: 'lic-3',
      customerName: 'Expired Corp',
      resourceVersion: 'v3.0',
      validFrom: '2020-01-01',
      validUntil: '2020-01-02', // Expired - past
      status: 'Expired',
    },
    {
      id: 'lic-4',
      customerName: 'Pending Corp',
      resourceVersion: 'v4.0',
      validFrom: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], // Pending - future
      validUntil: '2030-01-01',
      status: 'Pending',
    },
  ];

  const defaultProps = {
    productLineId: 'pl-1',
    projectId: 1,
    onViewDetail: jest.fn(),
    onEdit: jest.fn(),
    onCreate: jest.fn(),
    onImport: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockDeliveryCenterApi.getLicenses.mockResolvedValue(mockLicenses);
  });

  describe('computeLicenseStatus integration', () => {
    it('should display Active status for license with validUntil > 30 days from now', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      // The status should be rendered with proper styling
      const statusElement = screen.getByText('deliveryCenter.license.active');
      expect(statusElement).toBeInTheDocument();
      expect(statusElement.className).toContain('text-green-700');
    });

    it('should display Expiring status for license expiring within 30 days', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[1]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Expiring Corp')).toBeInTheDocument();
      });

      const statusElement = screen.getByText('deliveryCenter.license.expiring');
      expect(statusElement).toBeInTheDocument();
      expect(statusElement.className).toContain('text-yellow-700');
    });

    it('should display Expired status for license with past validUntil', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[2]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Expired Corp')).toBeInTheDocument();
      });

      const statusElement = screen.getByText('deliveryCenter.license.expired');
      expect(statusElement).toBeInTheDocument();
      expect(statusElement.className).toContain('text-red-700');
    });

    it('should display Pending status for license with future validFrom', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[3]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Pending Corp')).toBeInTheDocument();
      });

      const statusElement = screen.getByText('deliveryCenter.license.pending');
      expect(statusElement).toBeInTheDocument();
      expect(statusElement.className).toContain('text-blue-700');
    });
  });

  describe('status badge styling consistency', () => {
    it('should render all four status types with correct colors', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue(mockLicenses);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      // Check Active (green)
      const activeStatus = screen.getByText('deliveryCenter.license.active');
      expect(activeStatus.className).toContain('bg-green-100');
      expect(activeStatus.className).toContain('text-green-700');

      // Check Expiring (yellow)
      const expiringStatus = screen.getByText('deliveryCenter.license.expiring');
      expect(expiringStatus.className).toContain('bg-yellow-100');
      expect(expiringStatus.className).toContain('text-yellow-700');

      // Check Expired (red)
      const expiredStatus = screen.getByText('deliveryCenter.license.expired');
      expect(expiredStatus.className).toContain('bg-red-100');
      expect(expiredStatus.className).toContain('text-red-700');

      // Check Pending (blue)
      const pendingStatus = screen.getByText('deliveryCenter.license.pending');
      expect(pendingStatus.className).toContain('bg-blue-100');
      expect(pendingStatus.className).toContain('text-blue-700');
    });
  });

  describe('edge cases', () => {
    it('should handle license with missing validFrom and validUntil as Expired', async () => {
      const licenseWithMissingDates: LicenseListItem = {
        id: 'lic-missing',
        customerName: 'Missing Dates Corp',
        resourceVersion: 'v1.0',
        validFrom: undefined,
        validUntil: undefined,
      };
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([licenseWithMissingDates]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Missing Dates Corp')).toBeInTheDocument();
      });

      const statusElement = screen.getByText('deliveryCenter.license.expired');
      expect(statusElement).toBeInTheDocument();
    });

    it('should handle license with invalid date strings as Expired', async () => {
      const licenseWithInvalidDates: LicenseListItem = {
        id: 'lic-invalid',
        customerName: 'Invalid Dates Corp',
        resourceVersion: 'v1.0',
        validFrom: 'not-a-date',
        validUntil: 'also-not-a-date',
      };
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([licenseWithInvalidDates]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Invalid Dates Corp')).toBeInTheDocument();
      });

      const statusElement = screen.getByText('deliveryCenter.license.expired');
      expect(statusElement).toBeInTheDocument();
    });

    it('should handle empty license list', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.noData')).toBeInTheDocument();
      });
    });

    it('should handle API error gracefully', async () => {
      mockDeliveryCenterApi.getLicenses.mockRejectedValue(new Error('API Error'));

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        // Should show empty state on error
        expect(screen.getByText('deliveryCenter.license.noData')).toBeInTheDocument();
      });
    });
  });

  describe('toolbar rendering', () => {
    it('should render create button', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.new')).toBeInTheDocument();
      });
    });

    it('should call onCreate when create button is clicked', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);
      const onCreate = jest.fn();

      render(<LicenseList {...defaultProps} onCreate={onCreate} />);

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.new')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('deliveryCenter.license.new'));
      expect(onCreate).toHaveBeenCalled();
    });

    it('should render import button when onImport is provided', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.importTxt')).toBeInTheDocument();
      });
    });

    it('should call onImport when import button is clicked', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);
      const onImport = jest.fn();

      render(<LicenseList {...defaultProps} onImport={onImport} />);

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.importTxt')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('deliveryCenter.license.importTxt'));
      expect(onImport).toHaveBeenCalled();
    });

    it('should render refresh button', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.refresh')).toBeInTheDocument();
      });
    });

    it('should call fetchLicenses when refresh button is clicked', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.refresh')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('deliveryCenter.license.refresh'));
      // getLicenses should be called again
      expect(mockDeliveryCenterApi.getLicenses).toHaveBeenCalled();
    });
  });

  describe('table rendering', () => {
    it('should render table headers', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.customer')).toBeInTheDocument();
        expect(screen.getByText('deliveryCenter.license.resourceVersion')).toBeInTheDocument();
        expect(screen.getByText('deliveryCenter.license.type')).toBeInTheDocument();
        expect(screen.getByText('deliveryCenter.license.validity')).toBeInTheDocument();
        expect(screen.getByText('deliveryCenter.license.quota')).toBeInTheDocument();
        expect(screen.getByText('deliveryCenter.license.status')).toBeInTheDocument();
        expect(screen.getByText('deliveryCenter.license.actions')).toBeInTheDocument();
      });
    });

    it('should render license type labels', async () => {
      const licensesWithTypes: LicenseListItem[] = [
        { id: 'lic-1', customerName: 'Prod Corp', resourceVersion: 'v1.0', type: 'Production', validFrom: '2020-01-01', validUntil: '2030-01-01' },
        { id: 'lic-2', customerName: 'Trial Corp', resourceVersion: 'v2.0', type: 'Trial', validFrom: '2020-01-01', validUntil: '2030-01-01' },
        { id: 'lic-3', customerName: 'Dev Corp', resourceVersion: 'v3.0', type: 'Development', validFrom: '2020-01-01', validUntil: '2030-01-01' },
        { id: 'lic-4', customerName: 'Unknown Corp', resourceVersion: 'v4.0', type: 'UnknownType', validFrom: '2020-01-01', validUntil: '2030-01-01' },
      ];
      mockDeliveryCenterApi.getLicenses.mockResolvedValue(licensesWithTypes);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('license.list.type.production')).toBeInTheDocument();
        expect(screen.getByText('license.list.type.trial')).toBeInTheDocument();
        expect(screen.getByText('license.list.type.development')).toBeInTheDocument();
        expect(screen.getByText('UnknownType')).toBeInTheDocument();
      });
    });

    it('should render row action buttons on hover', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      // Find the row and hover over it to show action buttons
      const row = screen.getByText('Active Corp').closest('tr');
      if (row) {
        fireEvent.mouseEnter(row);
      }

      // Action buttons should be visible (testid approach would be better but using text for now)
      await waitFor(() => {
        // The view detail button
        const viewBtn = screen.getByTitle('deliveryCenter.license.viewDetail');
        expect(viewBtn).toBeInTheDocument();
      });
    });

    it('should call onViewDetail when row is clicked', async () => {
      const onViewDetail = jest.fn();
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} onViewDetail={onViewDetail} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('Active Corp'));
      expect(onViewDetail).toHaveBeenCalledWith(mockLicenses[0]);
    });

    it('should render validity dates', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      // The validity column should contain both validFrom and validUntil dates
      const row = screen.getByText('Active Corp').closest('tr');
      expect(row?.textContent).toContain('2020-01-01');
    });

    it('should render quota information', async () => {
      const licenseWithQuota: LicenseListItem = {
        id: 'lic-quota',
        customerName: 'Quota Corp',
        resourceVersion: 'v1.0',
        validFrom: '2020-01-01',
        validUntil: '2030-01-01',
        maxUsers: 100,
        maxOrgs: 5,
      };
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([licenseWithQuota]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Quota Corp')).toBeInTheDocument();
      });

      const row = screen.getByText('Quota Corp').closest('tr');
      expect(row?.textContent).toContain('100');
      expect(row?.textContent).toContain('5');
    });
  });

  describe('loading state', () => {
    it('should show loading spinner when loading', async () => {
      mockDeliveryCenterApi.getLicenses.mockImplementation(() => new Promise(() => {}));

      render(<LicenseList {...defaultProps} />);

      // Should show loading spinner initially
      await waitFor(() => {
        // The loading spinner is rendered with animate-spin class
        const spinner = document.querySelector('.animate-spin');
        expect(spinner).toBeInTheDocument();
      });
    });
  });

  describe('handler functions', () => {
    beforeEach(() => {
      // Mock URL.createObjectURL (still used by download)
      const mockCreateObjectURL = jest.fn(() => 'blob:mock-url');
      const mockRevokeObjectURL = jest.fn();
      Object.defineProperty(URL, 'createObjectURL', {
        value: mockCreateObjectURL,
        configurable: true,
      });
      Object.defineProperty(URL, 'revokeObjectURL', {
        value: mockRevokeObjectURL,
        configurable: true,
      });
    });

    it('should handle copy button click', async () => {
      const onEdit = jest.fn();
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} onEdit={onEdit} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      // Find and click copy button
      const row = screen.getByText('Active Corp').closest('tr');
      if (row) {
        fireEvent.mouseEnter(row);
      }

      const copyButton = screen.getByTitle('deliveryCenter.license.copy');
      fireEvent.click(copyButton);

      // onEdit should be called with cloned license (id cleared)
      expect(onEdit).toHaveBeenCalled();
      const clonedLicense = onEdit.mock.calls[0][0];
      expect(clonedLicense.id).toBe('');
      expect(clonedLicense.customerName).toBe(mockLicenses[0].customerName);
    });

    it('should clone all license fields when copying', async () => {
      const onEdit = jest.fn();
      const license = {
        ...mockLicenses[0],
        customerName: 'Clone Test Corp',
        resourceVersion: 'v2.0',
        maxUsers: 500,
      };
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([license]);

      render(<LicenseList {...defaultProps} onEdit={onEdit} />);

      await waitFor(() => {
        expect(screen.getByText('Clone Test Corp')).toBeInTheDocument();
      });

      const row = screen.getByText('Clone Test Corp').closest('tr');
      if (row) fireEvent.mouseEnter(row);

      const copyButton = screen.getByTitle('deliveryCenter.license.copy');
      fireEvent.click(copyButton);

      expect(onEdit).toHaveBeenCalled();
      const clonedLicense = onEdit.mock.calls[0][0];
      expect(clonedLicense.id).toBe('');
      expect(clonedLicense.customerName).toBe('Clone Test Corp');
      expect(clonedLicense.resourceVersion).toBe('v2.0');
      expect(clonedLicense.maxUsers).toBe(500);
    });

    it('should handle delete button click', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      // Find and click delete button
      const row = screen.getByText('Active Corp').closest('tr');
      if (row) {
        fireEvent.mouseEnter(row);
      }

      const deleteButton = screen.getByTitle('deliveryCenter.license.delete');
      fireEvent.click(deleteButton);

      // The ConfirmDialog should be shown (mocked to return null, so we just verify no error)
    });

    it('should call onEdit when edit button is clicked', async () => {
      const onEdit = jest.fn();
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} onEdit={onEdit} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      // Find and click edit button
      const row = screen.getByText('Active Corp').closest('tr');
      if (row) {
        fireEvent.mouseEnter(row);
      }

      const editButton = screen.getByTitle('deliveryCenter.license.edit');
      fireEvent.click(editButton);

      expect(onEdit).toHaveBeenCalled();
    });

    it('should handle download button click', async () => {
      mockDeliveryCenterApi.downloadLicense.mockResolvedValue({ filename: 'license.txt', content: 'test content' });
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      // Find and click download button
      const row = screen.getByText('Active Corp').closest('tr');
      if (row) {
        fireEvent.mouseEnter(row);
      }

      const downloadButton = screen.getByTitle('deliveryCenter.license.download');
      fireEvent.click(downloadButton);

      await waitFor(() => {
        expect(mockDeliveryCenterApi.downloadLicense).toHaveBeenCalled();
      });
    });

    it('should handle download error gracefully', async () => {
      mockDeliveryCenterApi.downloadLicense.mockRejectedValue(new Error('Download failed'));
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      // Find and click download button
      const row = screen.getByText('Active Corp').closest('tr');
      if (row) {
        fireEvent.mouseEnter(row);
      }

      const downloadButton = screen.getByTitle('deliveryCenter.license.download');
      fireEvent.click(downloadButton);

      await waitFor(() => {
        expect(mockDeliveryCenterApi.downloadLicense).toHaveBeenCalled();
      });
    });

    it('should handle extend button click', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      // Find and click extend button
      const row = screen.getByText('Active Corp').closest('tr');
      if (row) {
        fireEvent.mouseEnter(row);
      }

      const extendButton = screen.getByTitle('deliveryCenter.license.extend');
      fireEvent.click(extendButton);

      // The extend dialog should open (ConfirmDialog is mocked)
    });

    it('should call onViewDetail with correct license', async () => {
      const onViewDetail = jest.fn();
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} onViewDetail={onViewDetail} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      // Click on the row directly
      const row = screen.getByText('Active Corp').closest('tr');
      if (row) {
        fireEvent.click(row);
      }

      expect(onViewDetail).toHaveBeenCalledWith(mockLicenses[0]);
    });

    it('should call onViewDetail when view detail button is clicked', async () => {
      const onViewDetail = jest.fn();
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} onViewDetail={onViewDetail} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      // Find and click view detail button
      const row = screen.getByText('Active Corp').closest('tr');
      if (row) fireEvent.mouseEnter(row);

      const viewButton = screen.getByTitle('deliveryCenter.license.viewDetail');
      fireEvent.click(viewButton);

      expect(onViewDetail).toHaveBeenCalledWith(mockLicenses[0]);
    });
  });

  describe('ConfirmDialog interactions', () => {
    it('should call delete API when delete is confirmed', async () => {
      mockDeliveryCenterApi.deleteLicense.mockResolvedValue(undefined);
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      // Click delete button
      const row = screen.getByText('Active Corp').closest('tr');
      if (row) fireEvent.mouseEnter(row);
      fireEvent.click(screen.getByTitle('deliveryCenter.license.delete'));

      // ConfirmDialog should be visible
      await waitFor(() => {
        expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument();
      });

      // Click confirm
      fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

      await waitFor(() => {
        expect(mockDeliveryCenterApi.deleteLicense).toHaveBeenCalledWith('lic-1', 'pl-1');
      });
    });

    it('should not call delete API when delete is cancelled', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      // Click delete button
      const row = screen.getByText('Active Corp').closest('tr');
      if (row) fireEvent.mouseEnter(row);
      fireEvent.click(screen.getByTitle('deliveryCenter.license.delete'));

      // ConfirmDialog should be visible
      await waitFor(() => {
        expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument();
      });

      // Click cancel
      fireEvent.click(screen.getByTestId('confirm-dialog-cancel'));

      expect(mockDeliveryCenterApi.deleteLicense).not.toHaveBeenCalled();
    });

    it('should call extend API when extend is confirmed', async () => {
      mockDeliveryCenterApi.extendLicense.mockResolvedValue(undefined);
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      // Click extend button
      const row = screen.getByText('Active Corp').closest('tr');
      if (row) fireEvent.mouseEnter(row);
      fireEvent.click(screen.getByTitle('deliveryCenter.license.extend'));

      // Wait for the date input to appear in the dialog (proves state is updated)
      await waitFor(() => {
        const dateInput = document.querySelector('input[type="date"]');
        expect(dateInput).toBeInTheDocument();
      });

      // Change the date
      const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
      fireEvent.change(dateInput, { target: { value: '2027-12-31' } });

      // Click confirm
      fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

      await waitFor(() => {
        expect(mockDeliveryCenterApi.extendLicense).toHaveBeenCalledWith('lic-1', '2027-12-31', 'pl-1');
      });
    });

    it('should not call extend API when extend is cancelled', async () => {
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      // Click extend button
      const row = screen.getByText('Active Corp').closest('tr');
      if (row) fireEvent.mouseEnter(row);
      fireEvent.click(screen.getByTitle('deliveryCenter.license.extend'));

      // ConfirmDialog should be visible
      await waitFor(() => {
        expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument();
      });

      // Click cancel
      fireEvent.click(screen.getByTestId('confirm-dialog-cancel'));

      expect(mockDeliveryCenterApi.extendLicense).not.toHaveBeenCalled();
    });

    it('should handle delete API error gracefully', async () => {
      mockDeliveryCenterApi.deleteLicense.mockRejectedValue(new Error('Delete failed'));
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      // Click delete button
      const row = screen.getByText('Active Corp').closest('tr');
      if (row) fireEvent.mouseEnter(row);
      fireEvent.click(screen.getByTitle('deliveryCenter.license.delete'));

      // ConfirmDialog should be visible
      await waitFor(() => {
        expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument();
      });

      // Click confirm - should handle error
      fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

      await waitFor(() => {
        expect(mockDeliveryCenterApi.deleteLicense).toHaveBeenCalled();
      });
    });

    it('should handle extend API error gracefully', async () => {
      mockDeliveryCenterApi.extendLicense.mockRejectedValue(new Error('Extend failed'));
      mockDeliveryCenterApi.getLicenses.mockResolvedValue([mockLicenses[0]]);

      render(<LicenseList {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Active Corp')).toBeInTheDocument();
      });

      // Click extend button
      const row = screen.getByText('Active Corp').closest('tr');
      if (row) fireEvent.mouseEnter(row);
      fireEvent.click(screen.getByTitle('deliveryCenter.license.extend'));

      // ConfirmDialog should be visible
      await waitFor(() => {
        expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument();
      });

      // Click confirm - should handle error
      fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

      await waitFor(() => {
        expect(mockDeliveryCenterApi.extendLicense).toHaveBeenCalled();
      });
    });
  });
});
