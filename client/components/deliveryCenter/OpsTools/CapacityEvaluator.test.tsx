import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CapacityEvaluator from './CapacityEvaluator';

jest.mock('../api/deliveryCenterApi', () => ({
  deliveryCenterApi: {
    getCapacityTemplates: jest.fn(),
    evaluateCapacity: jest.fn(),
  },
}));

jest.mock('../../../contexts/useLanguage', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

jest.mock('../../../contexts/useNotification', () => ({
  useNotification: () => ({ showNotification: jest.fn() }),
}));

import { deliveryCenterApi } from '../api/deliveryCenterApi';

const mockApi = deliveryCenterApi as jest.Mocked<typeof deliveryCenterApi>;

const mockResult = {
  configVersion: 1,
  resultVersion: 1,
  groups: [
    {
      id: 'app-services',
      title: '应用服务',
      rows: [
        { role: 'ds-pangu-work', cpuCores: 4, memoryGb: 8, instances: 2 },
      ],
    },
    {
      id: 'nginx',
      title: 'Nginx',
      rows: [
        { role: 'Nginx', cpuCores: 4, memoryGb: 8, serverCount: 1 },
      ],
    },
  ],
  meta: { templateCode: 'dsphere-onpremises', isPoc: false, userCount: 500 },
};

describe('CapacityEvaluator', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockApi.getCapacityTemplates.mockResolvedValue([
      { id: '1', code: 'dsphere-onpremises', name: '数影私有化部署' },
    ]);
    mockApi.evaluateCapacity.mockResolvedValue(mockResult);
  });

  it('renders template selector and user count input', async () => {
    render(<CapacityEvaluator />);
    await waitFor(() => {
      expect(screen.getByText('数影私有化部署')).toBeInTheDocument();
    });
    expect(screen.getByRole('spinbutton')).toBeInTheDocument();
  });

  it('shows POC checkbox', async () => {
    render(<CapacityEvaluator />);
    await waitFor(() => {
      expect(screen.getByText('POC 模式')).toBeInTheDocument();
    });
  });

  it('calls evaluateCapacity when evaluate button is clicked', async () => {
    render(<CapacityEvaluator />);
    await waitFor(() => {
      expect(screen.getByText('数影私有化部署')).toBeInTheDocument();
    });

    const userInput = screen.getByRole('spinbutton') as HTMLInputElement;
    fireEvent.change(userInput, { target: { value: '1000' } });

    const evaluateBtn = screen.getByRole('button', { name: /evaluate|评估/i });
    fireEvent.click(evaluateBtn);

    await waitFor(() => {
      expect(mockApi.evaluateCapacity).toHaveBeenCalledWith(
        'dsphere-onpremises',
        expect.objectContaining({ isPoc: false, userCount: 1000, choices: {} })
      );
    });
  });

  it('displays evaluation result in table format', async () => {
    render(<CapacityEvaluator />);
    await waitFor(() => {
      expect(screen.getByText('数影私有化部署')).toBeInTheDocument();
    });

    const evaluateBtn = screen.getByRole('button', { name: /evaluate|评估/i });
    fireEvent.click(evaluateBtn);

    await waitFor(() => {
      expect(screen.getByText('ds-pangu-work')).toBeInTheDocument();
    });
  });

  it('disables user count input when POC is checked', async () => {
    render(<CapacityEvaluator />);
    await waitFor(() => {
      expect(screen.getByText('POC 模式')).toBeInTheDocument();
    });

    const pocCheckbox = screen.getByRole('checkbox');
    fireEvent.click(pocCheckbox);

    await waitFor(() => {
      const userInput = screen.getByRole('spinbutton');
      expect(userInput).toBeDisabled();
    });
  });

  it('passes isPoc=true when POC checkbox is checked', async () => {
    render(<CapacityEvaluator />);
    await waitFor(() => {
      expect(screen.getByText('POC 模式')).toBeInTheDocument();
    });

    const pocCheckbox = screen.getByRole('checkbox');
    fireEvent.click(pocCheckbox);

    const evaluateBtn = screen.getByRole('button', { name: /evaluate|评估/i });
    fireEvent.click(evaluateBtn);

    await waitFor(() => {
      expect(mockApi.evaluateCapacity).toHaveBeenCalledWith(
        'dsphere-onpremises',
        expect.objectContaining({ isPoc: true })
      );
    });
  });
});
