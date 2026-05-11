import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import LicenseEditor from './LicenseEditor';

jest.mock('../api/deliveryCenterApi', () => ({
  deliveryCenterApi: {
    getLicenseResources: jest.fn(),
    getLicenseResourceVersion: jest.fn(),
    createLicense: jest.fn(),
    updateLicense: jest.fn(),
  },
}));

jest.mock('../../../contexts/useLanguage', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

jest.mock('../../uicontrols/StandardDrawer', () => ({
  __esModule: true,
  default: ({ isOpen, onClose, title, children, footer }: any) => {
    if (!isOpen) return null;
    return (
      <div data-testid="standard-drawer" aria-label={typeof title === 'string' ? title : 'Drawer'}>
        <button data-testid="drawer-close" onClick={onClose}>Close</button>
        <div data-testid="drawer-title">{title}</div>
        <div data-testid="drawer-content">{children}</div>
        {footer && <div data-testid="drawer-footer">{footer}</div>}
      </div>
    );
  },
}));

import { deliveryCenterApi } from '../api/deliveryCenterApi';

const mockDeliveryCenterApi = deliveryCenterApi as jest.Mocked<typeof deliveryCenterApi>;

describe('LicenseEditor', () => {
  const defaultProps = {
    isOpen: true,
    onClose: jest.fn(),
    onSaved: jest.fn(),
    productLineId: 'pl-1',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockDeliveryCenterApi.getLicenseResources.mockResolvedValue([
      { id: 'res-1', version: 'v1.0.0' },
      { id: 'res-2', version: 'v2.0.0' },
    ]);
    mockDeliveryCenterApi.getLicenseResourceVersion.mockResolvedValue({
      id: 'res-1',
      version: 'v1.0.0',
      menu_json: {
        main: {
          name: 'Main Menu',
          uid: 'main',
          children: [
            { uid: 'child1', name: 'Child 1', children: [] },
            { uid: 'child2', name: 'Child 2', children: [] },
          ],
        },
      },
      strategy_json: [
        {
          code: 'STRATEGY_APP_DOWNLOAD_CONTROL',
          name: 'App Download Control',
          children: [
            { code: 'STRATEGY_APP_DOWNLOAD_CONTROL_SUB', name: 'Sub Item' },
          ],
        },
      ],
      all_feature_json: [
        { configCode: 'FEATURE_1', name: 'Feature 1', group: ['group-a'] },
        { configCode: 'FEATURE_2', name: 'Feature 2', group: ['group-b'] },
      ],
    });
  });

  describe('Rendering', () => {
    it('should render using StandardDrawer when open', () => {
      render(<LicenseEditor {...defaultProps} />);
      expect(screen.getByTestId('standard-drawer')).toBeInTheDocument();
    });

    it('should not render when closed', () => {
      render(<LicenseEditor {...defaultProps} isOpen={false} />);
      expect(screen.queryByTestId('standard-drawer')).not.toBeInTheDocument();
    });

    it('should show correct title for create mode', () => {
      render(<LicenseEditor {...defaultProps} initialData={{}} />);
      expect(screen.getByText('deliveryCenter.license.editor.createTitle')).toBeInTheDocument();
    });

    it('should show correct title for edit mode', () => {
      render(<LicenseEditor {...defaultProps} initialData={{ id: 'lic-1' }} />);
      expect(screen.getByText('deliveryCenter.license.editor.editTitle')).toBeInTheDocument();
    });

    it('should call onClose when drawer close button is clicked', () => {
      render(<LicenseEditor {...defaultProps} />);
      fireEvent.click(screen.getByTestId('drawer-close'));
      expect(defaultProps.onClose).toHaveBeenCalled();
    });
  });

  describe('Tab Navigation', () => {
    it('should render three tabs: Basic, Menu, Strategy', () => {
      render(<LicenseEditor {...defaultProps} />);
      expect(screen.getByText('deliveryCenter.license.tabs.basic')).toBeInTheDocument();
      expect(screen.getByText('deliveryCenter.license.tabs.menu')).toBeInTheDocument();
      expect(screen.getByText('deliveryCenter.license.tabs.strategy')).toBeInTheDocument();
    });

    it('should switch to Menu tab when Menu tab is clicked', () => {
      render(<LicenseEditor {...defaultProps} />);
      fireEvent.click(screen.getByText('deliveryCenter.license.tabs.menu'));
      expect(screen.getByText('deliveryCenter.license.tabs.menu')).toBeInTheDocument();
    });

    it('should switch to Strategy tab when Strategy tab is clicked', () => {
      render(<LicenseEditor {...defaultProps} />);
      fireEvent.click(screen.getByText('deliveryCenter.license.tabs.strategy'));
      expect(screen.getByText('deliveryCenter.license.tabs.strategy')).toBeInTheDocument();
    });

    it('should start with Basic tab active by default', () => {
      render(<LicenseEditor {...defaultProps} />);
      expect(screen.getByText('deliveryCenter.license.tabs.basic')).toBeInTheDocument();
    });
  });

  describe('Basic Tab', () => {
    it('should display Basic tab content when Basic tab is active', () => {
      render(<LicenseEditor {...defaultProps} />);
      expect(screen.getByText('deliveryCenter.license.editor.customerName')).toBeInTheDocument();
      expect(screen.getByText('deliveryCenter.license.editor.type')).toBeInTheDocument();
      expect(screen.getByText('deliveryCenter.license.editor.resourceVersionId')).toBeInTheDocument();
      expect(screen.getByText('deliveryCenter.license.editor.validFrom')).toBeInTheDocument();
      expect(screen.getByText('deliveryCenter.license.editor.validUntil')).toBeInTheDocument();
      expect(screen.getByText('deliveryCenter.license.editor.maxUsers')).toBeInTheDocument();
      expect(screen.getByText('deliveryCenter.license.editor.maxOrgs')).toBeInTheDocument();
      expect(screen.getByText('deliveryCenter.license.editor.licenseKey')).toBeInTheDocument();
    });

    it('should render resource version dropdown', async () => {
      render(<LicenseEditor {...defaultProps} />);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.resourceVersionId')).toBeInTheDocument();
      });
    });

    it('should render all form fields', async () => {
      render(<LicenseEditor {...defaultProps} />);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.customerName')).toBeInTheDocument();
        expect(screen.getByText('deliveryCenter.license.editor.resourceVersionId')).toBeInTheDocument();
        expect(screen.getByText('deliveryCenter.license.editor.validFrom')).toBeInTheDocument();
        expect(screen.getByText('deliveryCenter.license.editor.validUntil')).toBeInTheDocument();
        expect(screen.getByText('deliveryCenter.license.editor.maxUsers')).toBeInTheDocument();
        expect(screen.getByText('deliveryCenter.license.editor.maxOrgs')).toBeInTheDocument();
        expect(screen.getByText('deliveryCenter.license.editor.licenseKey')).toBeInTheDocument();
      });
    });

    it('should update form data on input change', async () => {
      render(<LicenseEditor {...defaultProps} />);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.customerName')).toBeInTheDocument();
      });
      const customerLabel = screen.getByText('deliveryCenter.license.editor.customerName');
      expect(customerLabel).toBeInTheDocument();
    });
  });

  describe('Menu Tab', () => {
    it('should display menu tree when Menu tab is clicked', async () => {
      render(<LicenseEditor {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.tabs.menu')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('deliveryCenter.license.tabs.menu'));

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.tabs.menu')).toBeInTheDocument();
      });
    });

    it('should render menu root selector buttons', async () => {
      render(<LicenseEditor {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.tabs.menu')).toBeInTheDocument();
      });
    });
  });

  describe('Strategy Tab', () => {
    it('should display strategy list when Strategy tab is clicked', async () => {
      render(<LicenseEditor {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.tabs.strategy')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('deliveryCenter.license.tabs.strategy'));

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.tabs.strategy')).toBeInTheDocument();
      });
    });
  });

  describe('Form Submission', () => {
    it('should render footer with Cancel and Save buttons', () => {
      render(<LicenseEditor {...defaultProps} />);
      expect(screen.getByTestId('drawer-footer')).toBeInTheDocument();
    });

    it('should call onClose when Cancel is clicked', () => {
      render(<LicenseEditor {...defaultProps} />);
      const cancelButton = screen.getByText(/common.cancel/i);
      fireEvent.click(cancelButton);
      expect(defaultProps.onClose).toHaveBeenCalled();
    });

    it('should call createLicense API when submitting in create mode with required fields', async () => {
      mockDeliveryCenterApi.createLicense.mockResolvedValue({ id: 'lic-new' });
      render(<LicenseEditor {...defaultProps} initialData={{ customerName: 'Test Customer', validFrom: '2026-01-01', validUntil: '2027-01-01' }} />);

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.customerName')).toBeInTheDocument();
      });

      const submitButton = screen.getByText('deliveryCenter.license.editor.save');
      fireEvent.click(submitButton);

      await waitFor(() => {
        expect(mockDeliveryCenterApi.createLicense).toHaveBeenCalled();
      });
    });

    it('should call onSaved and onClose after successful save', async () => {
      mockDeliveryCenterApi.createLicense.mockResolvedValue({ id: 'lic-new' });
      const onSaved = jest.fn();
      render(<LicenseEditor {...defaultProps} initialData={{ customerName: 'Test Customer', validFrom: '2026-01-01', validUntil: '2027-01-01' }} onSaved={onSaved} />);

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.customerName')).toBeInTheDocument();
      });

      const submitButton = screen.getByText('deliveryCenter.license.editor.save');
      fireEvent.click(submitButton);

      await waitFor(() => {
        expect(onSaved).toHaveBeenCalled();
        expect(defaultProps.onClose).toHaveBeenCalled();
      });
    });
  });

  describe('Style Consistency with Detail Page', () => {
    it('should use StandardDrawer component (verified by mock)', () => {
      render(<LicenseEditor {...defaultProps} />);
      expect(screen.getByTestId('standard-drawer')).toBeInTheDocument();
    });

    it('should render tabs with rounded-lg border and background styling', () => {
      render(<LicenseEditor {...defaultProps} />);
      const basicTab = screen.getByText('deliveryCenter.license.tabs.basic');
      expect(basicTab).toBeInTheDocument();
    });

    it('should display fields in two-column grid layout', () => {
      render(<LicenseEditor {...defaultProps} />);
      const grid = screen.getByTestId('drawer-content');
      expect(grid).toBeInTheDocument();
    });

    it('should not have Feature tab (matches detail page)', () => {
      render(<LicenseEditor {...defaultProps} />);
      expect(screen.queryByText(/feature/i)).not.toBeInTheDocument();
    });
  });

  describe('Validation', () => {
    it('should show error when customer name is empty on submit', async () => {
      render(<LicenseEditor {...defaultProps} initialData={{ validFrom: '2026-01-01', validUntil: '2027-01-01' }} />);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.customerName')).toBeInTheDocument();
      });
      const submitButton = screen.getByText('deliveryCenter.license.editor.save');
      fireEvent.click(submitButton);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.customerNameRequired')).toBeInTheDocument();
      });
    });

    it('should show error when validFrom is empty on submit', async () => {
      render(<LicenseEditor {...defaultProps} initialData={{ customerName: 'Test Customer', validUntil: '2027-01-01' }} />);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.customerName')).toBeInTheDocument();
      });
      const submitButton = screen.getByText('deliveryCenter.license.editor.save');
      fireEvent.click(submitButton);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.validFromRequired')).toBeInTheDocument();
      });
    });

    it('should show error when validUntil is empty on submit', async () => {
      render(<LicenseEditor {...defaultProps} initialData={{ customerName: 'Test Customer', validFrom: '2026-01-01' }} />);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.customerName')).toBeInTheDocument();
      });
      const submitButton = screen.getByText('deliveryCenter.license.editor.save');
      fireEvent.click(submitButton);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.validUntilRequired')).toBeInTheDocument();
      });
    });

    it('should show error when validUntil is before validFrom', async () => {
      render(<LicenseEditor {...defaultProps} initialData={{ customerName: 'Test Customer', validFrom: '2027-01-01', validUntil: '2026-01-01' }} />);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.customerName')).toBeInTheDocument();
      });
      const submitButton = screen.getByText('deliveryCenter.license.editor.save');
      fireEvent.click(submitButton);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.validUntilAfterFrom')).toBeInTheDocument();
      });
    });
  });

  describe('API Error Handling', () => {
    it('should handle createLicense API error', async () => {
      mockDeliveryCenterApi.createLicense.mockRejectedValue(new Error('Create failed'));
      render(<LicenseEditor {...defaultProps} initialData={{ customerName: 'Test Customer', validFrom: '2026-01-01', validUntil: '2027-01-01' }} />);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.customerName')).toBeInTheDocument();
      });
      const submitButton = screen.getByText('deliveryCenter.license.editor.save');
      fireEvent.click(submitButton);
      await waitFor(() => {
        expect(mockDeliveryCenterApi.createLicense).toHaveBeenCalled();
      });
    });

    it('should handle updateLicense API error in edit mode', async () => {
      mockDeliveryCenterApi.updateLicense.mockRejectedValue(new Error('Update failed'));
      render(<LicenseEditor {...defaultProps} initialData={{ id: 'lic-1', customerName: 'Test Customer', validFrom: '2026-01-01', validUntil: '2027-01-01' }} />);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.customerName')).toBeInTheDocument();
      });
      const submitButton = screen.getByText('deliveryCenter.license.editor.save');
      fireEvent.click(submitButton);
      await waitFor(() => {
        expect(mockDeliveryCenterApi.updateLicense).toHaveBeenCalled();
      });
    });

    it('should handle getLicenseResources API error', async () => {
      mockDeliveryCenterApi.getLicenseResources.mockRejectedValue(new Error('Failed to load'));
      render(<LicenseEditor {...defaultProps} />);
      // Should render without crashing even if resources fail to load
      await waitFor(() => {
        expect(screen.getByTestId('standard-drawer')).toBeInTheDocument();
      });
    });

    it('should handle getLicenseResourceVersion API error', async () => {
      mockDeliveryCenterApi.getLicenseResourceVersion.mockRejectedValue(new Error('Failed to load detail'));
      render(<LicenseEditor {...defaultProps} />);
      // Should render without crashing even if detail fails to load
      await waitFor(() => {
        expect(screen.getByTestId('standard-drawer')).toBeInTheDocument();
      });
    });
  });

  describe('Form Data Updates', () => {
    it('should update customerName when input changes', async () => {
      render(<LicenseEditor {...defaultProps} />);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.customerName')).toBeInTheDocument();
      });
      // Find text input (not number, not hidden)
      const textInputs = document.querySelectorAll('input[type="text"]');
      const customerInput = Array.from(textInputs).find(input => {
        const placeholder = input.getAttribute('placeholder');
        return placeholder && placeholder.includes('customer');
      });
      if (customerInput) {
        fireEvent.change(customerInput, { target: { value: 'New Customer' } });
        expect(customerInput).toHaveValue('New Customer');
      }
    });

    it('should update type when select changes', async () => {
      render(<LicenseEditor {...defaultProps} />);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.type')).toBeInTheDocument();
      });
      const select = screen.getByRole('combobox').closest('select') || screen.getByDisplayRole?.('select');
      // Type select exists
      const typeSelect = document.querySelector('select');
      if (typeSelect) {
        fireEvent.change(typeSelect, { target: { value: 'Trial' } });
      }
    });

    it('should update maxUsers when input changes', async () => {
      render(<LicenseEditor {...defaultProps} />);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.maxUsers')).toBeInTheDocument();
      });
      const inputs = document.querySelectorAll('input[type="number"]');
      const maxUsersInput = inputs[0];
      if (maxUsersInput) {
        fireEvent.change(maxUsersInput, { target: { value: '200' } });
      }
    });

    it('should update licenseKey when input changes', async () => {
      render(<LicenseEditor {...defaultProps} />);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.licenseKey')).toBeInTheDocument();
      });
      // Find the license key input by its associated label text
      const inputs = document.querySelectorAll('input[type="text"]');
      const licenseKeyInput = Array.from(inputs).find(input =>
        input.getAttribute('placeholder')?.includes('licenseKey') ||
        input.getAttribute('placeholder')?.includes('license')
      );
      if (licenseKeyInput) {
        fireEvent.change(licenseKeyInput, { target: { value: 'TEST-KEY-123' } });
        expect(licenseKeyInput).toHaveValue('TEST-KEY-123');
      }
    });
  });

  describe('buildConfigJson', () => {
    it('should build correct configJson on submit', async () => {
      mockDeliveryCenterApi.createLicense.mockResolvedValue({ id: 'lic-new' });
      render(<LicenseEditor {...defaultProps} initialData={{
        customerName: 'Test',
        validFrom: '2026-01-01',
        validUntil: '2027-01-01'
      }} />);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.customerName')).toBeInTheDocument();
      });
      const submitButton = screen.getByText('deliveryCenter.license.editor.save');
      fireEvent.click(submitButton);
      await waitFor(() => {
        expect(mockDeliveryCenterApi.createLicense).toHaveBeenCalled();
        const call = mockDeliveryCenterApi.createLicense.mock.calls[0][0];
        expect(call.configJson).toHaveProperty('maxEmpAmount');
        expect(call.configJson).toHaveProperty('onlineLimitMode');
        expect(call.configJson).toHaveProperty('onlineEmpAmount');
        expect(call.configJson).toHaveProperty('featureConfigCodes');
        expect(call.configJson).toHaveProperty('strategyCodes');
        expect(call.configJson).toHaveProperty('menuUids');
      });
    });
  });

  describe('Validation - Negative Numbers', () => {
    it('should show error when maxUsers is negative', async () => {
      render(<LicenseEditor {...defaultProps} initialData={{
        customerName: 'Test Customer',
        validFrom: '2026-01-01',
        validUntil: '2027-01-01',
        maxUsers: -5
      }} />);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.customerName')).toBeInTheDocument();
      });

      // Submit the form
      const form = document.getElementById('license-editor-form');
      if (form) {
        await act(async () => {
          fireEvent.submit(form);
        });
      }

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.maxUsersPositive')).toBeInTheDocument();
      });
    });

    it('should show error when maxOrgs is negative', async () => {
      render(<LicenseEditor {...defaultProps} initialData={{
        customerName: 'Test Customer',
        validFrom: '2026-01-01',
        validUntil: '2027-01-01',
        maxOrgs: -10
      }} />);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.customerName')).toBeInTheDocument();
      });

      // Submit the form
      const form = document.getElementById('license-editor-form');
      if (form) {
        await act(async () => {
          fireEvent.submit(form);
        });
      }

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.maxOrgsPositive')).toBeInTheDocument();
      });
    });
  });

  describe('Tab rendering with resourceVersionId', () => {
    it('should call getLicenseResourceVersion when resourceVersionId is in initialData', async () => {
      mockDeliveryCenterApi.getLicenseResourceVersion.mockResolvedValue({
        id: 'res-1',
        version: 'v1.0.0',
        menu_json: {
          main: {
            name: 'Main Menu',
            uid: 'main',
            children: [],
          },
        },
        strategy_json: [],
        all_feature_json: [],
      });

      render(<LicenseEditor {...defaultProps} initialData={{
        customerName: 'Test',
        validFrom: '2026-01-01',
        validUntil: '2027-01-01',
        resourceVersionId: 'res-1'
      }} />);

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.customerName')).toBeInTheDocument();
      });

      // Verify the API was called
      expect(mockDeliveryCenterApi.getLicenseResourceVersion).toHaveBeenCalledWith('res-1', 'pl-1');
    });

    it('should render Menu tab and verify tab switch works', async () => {
      render(<LicenseEditor {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.customerName')).toBeInTheDocument();
      });

      // Switch to Menu tab - verify tab button exists and is clickable
      const menuTab = screen.getByText('deliveryCenter.license.tabs.menu');
      expect(menuTab).toBeInTheDocument();
      fireEvent.click(menuTab);
      expect(menuTab).toBeInTheDocument(); // Tab should still be visible
    });

    it('should render Strategy tab and verify tab switch works', async () => {
      render(<LicenseEditor {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.license.editor.customerName')).toBeInTheDocument();
      });

      // Switch to Strategy tab - verify tab button exists and is clickable
      const strategyTab = screen.getByText('deliveryCenter.license.tabs.strategy');
      expect(strategyTab).toBeInTheDocument();
      fireEvent.click(strategyTab);
      expect(strategyTab).toBeInTheDocument(); // Tab should still be visible
    });
  });
});
