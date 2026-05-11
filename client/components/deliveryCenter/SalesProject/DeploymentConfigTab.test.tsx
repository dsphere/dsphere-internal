import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DeploymentConfigTab from '../SalesProject/DeploymentConfigTab';

jest.mock('../api/deliveryProcessApi', () => ({
  deliveryProcessApi: {
    getDeliveryPhase: jest.fn(),
    updateStageOutput: jest.fn(),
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

import { deliveryProcessApi } from '../api/deliveryProcessApi';

const mockGetDeliveryPhase = deliveryProcessApi.getDeliveryPhase as jest.MockedFunction<typeof deliveryProcessApi.getDeliveryPhase>;
const mockUpdateStageOutput = deliveryProcessApi.updateStageOutput as jest.MockedFunction<typeof deliveryProcessApi.updateStageOutput>;

describe('DeploymentConfigTab', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should show loading state initially', async () => {
    mockGetDeliveryPhase.mockReturnValue(new Promise(() => {}));
    render(<DeploymentConfigTab projectId={1} />);

    expect(screen.getByText('deliveryCenter.loading')).toBeInTheDocument();
  });

  it('should load and display existing config', async () => {
    const config = {
      dbHost: '192.168.1.100',
      dbPort: '3306',
      dbName: 'testdb',
      redisHost: '192.168.1.200',
      redisPort: '6379',
      domain: 'app.example.com',
      sslEnabled: true,
      middleware: 'Nginx',
      notes: 'Test notes',
    };
    mockGetDeliveryPhase.mockResolvedValue({
      currentStage: 'poc',
      stages: {},
      outputs: {
        pre_poc: {},
        poc: {},
        pre_prod: {},
        prod: {},
        maintenance: {},
        deployment_config: { markdown_doc: JSON.stringify(config) },
      },
      checklists: {},
      transitions: [],
    });

    render(<DeploymentConfigTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByDisplayValue('192.168.1.100')).toBeInTheDocument();
    }, { timeout: 3000 });
    expect(screen.getByDisplayValue('testdb')).toBeInTheDocument();
    expect(screen.getByDisplayValue('192.168.1.200')).toBeInTheDocument();
    expect(screen.getByDisplayValue('app.example.com')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Nginx')).toBeInTheDocument();
  });

  it('should handle non-JSON config as notes', async () => {
    mockGetDeliveryPhase.mockResolvedValue({
      outputs: {
        deployment_config: { markdown_doc: 'Just plain text notes' },
      },
    });

    render(<DeploymentConfigTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByDisplayValue('Just plain text notes')).toBeInTheDocument();
    });
  });

  it('should handle missing phase data gracefully', async () => {
    mockGetDeliveryPhase.mockResolvedValue(null);

    render(<DeploymentConfigTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.deploymentConfig.title')).toBeInTheDocument();
    });
  });

  it('should handle load error gracefully', async () => {
    mockGetDeliveryPhase.mockRejectedValue(new Error('Network error'));

    render(<DeploymentConfigTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.deploymentConfig.title')).toBeInTheDocument();
    });
  });

  it('should save config on button click', async () => {
    mockGetDeliveryPhase.mockResolvedValue({ outputs: {} });
    mockUpdateStageOutput.mockResolvedValue({ success: true });

    render(<DeploymentConfigTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('common.save')).toBeInTheDocument();
    });

    const saveButton = screen.getByText('common.save');
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(mockUpdateStageOutput).toHaveBeenCalledWith(
        1,
        'deployment_config',
        expect.any(String)
      );
    });

    const savedData = JSON.parse(mockUpdateStageOutput.mock.calls[0][2]);
    expect(savedData).toHaveProperty('dbHost');
    expect(savedData).toHaveProperty('redisHost');
    expect(savedData).toHaveProperty('domain');
  });

  it('should update field values on input change', async () => {
    mockGetDeliveryPhase.mockResolvedValue({ outputs: {} });

    render(<DeploymentConfigTab projectId={1} />);

    await waitFor(() => {
      const dbHostInputs = screen.getAllByPlaceholderText('192.168.1.100');
      expect(dbHostInputs.length).toBeGreaterThanOrEqual(1);
    });

    const dbHostInputs = screen.getAllByPlaceholderText('192.168.1.100');
    fireEvent.change(dbHostInputs[0], { target: { value: '10.0.0.1' } });

    expect(dbHostInputs[0]).toHaveValue('10.0.0.1');
  });

  it('should toggle SSL checkbox', async () => {
    mockGetDeliveryPhase.mockResolvedValue({ outputs: {} });

    render(<DeploymentConfigTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('SSL / HTTPS')).toBeInTheDocument();
    });

    const sslCheckbox = screen.getByRole('checkbox');
    expect(sslCheckbox).not.toBeChecked();

    fireEvent.click(sslCheckbox);
    expect(sslCheckbox).toBeChecked();
  });

  it('should show saving state during save', async () => {
    mockGetDeliveryPhase.mockResolvedValue({ outputs: {} });
    mockUpdateStageOutput.mockReturnValue(new Promise(() => {}));

    render(<DeploymentConfigTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('common.save')).toBeInTheDocument();
    });

    const saveButton = screen.getByText('common.save');
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(screen.getByText('common.saving')).toBeInTheDocument();
    });
  });

  it('should handle save error', async () => {
    mockGetDeliveryPhase.mockResolvedValue({ outputs: {} });
    mockUpdateStageOutput.mockRejectedValue(new Error('Save failed'));

    render(<DeploymentConfigTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('common.save')).toBeInTheDocument();
    });

    const saveButton = screen.getByText('common.save');
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(mockUpdateStageOutput).toHaveBeenCalled();
    });
  });
});
