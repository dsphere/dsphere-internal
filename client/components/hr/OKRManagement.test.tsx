import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import OKRManagement from './OKRManagement';
import { PAGE_OKR } from '../../constants/permissions';
import { useAuth } from '../../contexts/useAuth';
import { useNotification } from '../../contexts/useNotification';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';

jest.mock('../../contexts/useAuth');
jest.mock('../../contexts/useNotification');
jest.mock('../../contexts/useLanguage');
jest.mock('../../services/api', () => ({
  api: {
    getHROkrObjectives: jest.fn(),
    getHROkrKeyResults: jest.fn(),
    getMembers: jest.fn(),
    getOkrDirectoryMembers: jest.fn(),
    getTeams: jest.fn(),
    createHROkrObjective: jest.fn(),
    updateHROkrObjective: jest.fn(),
    archiveHROkrObjective: jest.fn(),
    createHROkrKeyResult: jest.fn(),
    updateHROkrKeyResult: jest.fn(),
    deleteHROkrKeyResult: jest.fn()
  }
}));

describe('OKRManagement', () => {
  const showNotification = jest.fn();
  const showApiError = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (useLanguage as jest.Mock).mockReturnValue({
      t: (key: string) => key,
      language: 'en',
      setLanguage: jest.fn()
    });
    (useNotification as jest.Mock).mockReturnValue({ showNotification, showApiError });
    (useAuth as jest.Mock).mockReturnValue({
      user: {
        id: 1,
        name: 'Admin User',
        role: 'Admin',
        pageAccess: ['HR'],
        permissions: Object.values(PAGE_OKR),
      },
    });
    (api.getMembers as jest.Mock).mockResolvedValue([
      { id: '1', name: 'Admin User' },
      { id: '2', name: 'Member User' }
    ]);
    (api.getOkrDirectoryMembers as jest.Mock).mockResolvedValue([
      { id: '1', name: 'Admin User' },
      { id: '2', name: 'Member User' }
    ]);
    (api.getTeams as jest.Mock).mockResolvedValue([
      { id: '10', name: 'Team Alpha', managerId: '1' }
    ]);
    (api.getHROkrObjectives as jest.Mock).mockResolvedValue({
      data: [
        {
          id: 'obj-1',
          title: 'Company Growth',
          level: 'COMPANY',
          ownerUserId: 1,
          ownerName: 'Admin User',
          createdBy: 1,
          createdByName: 'Admin User',
          periodStart: '2026-01-01',
          periodEnd: '2026-03-31',
          status: 'Active',
          progress: 40
        }
      ],
      pagination: { total: 1, page: 1, limit: 100, totalPages: 1 }
    });
    (api.getHROkrKeyResults as jest.Mock).mockResolvedValue([
      {
        id: 'kr-1',
        objectiveId: 'obj-1',
        title: 'Reach target',
        unit: '%',
        startValue: 0,
        currentValue: 40,
        targetValue: 100,
        weight: 1,
        status: 'On Track'
      }
    ]);
    (api.createHROkrObjective as jest.Mock).mockResolvedValue({ id: 'obj-2' });
    (api.createHROkrKeyResult as jest.Mock).mockResolvedValue({ id: 'kr-2' });
  });

  test('loads objectives and key results on page open', async () => {
    render(<OKRManagement />);

    expect(await screen.findByText('OKR Management')).toBeInTheDocument();
    expect(await screen.findByText('Company Growth')).toBeInTheDocument();
    expect(await screen.findByText('Reach target')).toBeInTheDocument();

    await waitFor(() => {
      expect(api.getHROkrObjectives).toHaveBeenCalledWith({ level: 'COMPANY', page: 1, limit: 100 });
      expect(api.getHROkrKeyResults).toHaveBeenCalledWith('obj-1');
    });
  });

  test('My OKR tab loads objectives owned by current user across readable levels', async () => {
    render(<OKRManagement />);
    await screen.findByText('Company Growth');
    (api.getHROkrObjectives as jest.Mock).mockClear();
    (api.getHROkrKeyResults as jest.Mock).mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'okr.tab.myOkr' }));

    await waitFor(() => {
      expect(api.getHROkrObjectives).toHaveBeenCalledWith(
        expect.objectContaining({ level: 'COMPANY', ownerUserId: 1, page: 1, limit: 100 })
      );
      expect(api.getHROkrObjectives).toHaveBeenCalledWith(
        expect.objectContaining({ level: 'TEAM', ownerUserId: 1, page: 1, limit: 100 })
      );
      expect(api.getHROkrObjectives).toHaveBeenCalledWith(
        expect.objectContaining({ level: 'MEMBER', ownerUserId: 1, page: 1, limit: 100 })
      );
    });
  });

  test('creates a new objective from drawer', async () => {
    render(<OKRManagement />);
    await screen.findByText('Company Growth');

    fireEvent.click(screen.getByRole('button', { name: 'New Objective' }));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Team Delivery Excellence' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(api.createHROkrObjective).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'OBJ - Team Delivery Excellence',
          level: 'COMPANY',
          ownerUserId: 1
        })
      );
    });
  });

  test('creates key result for selected objective', async () => {
    render(<OKRManagement />);
    await screen.findByText('Company Growth');

    fireEvent.click(screen.getAllByRole('button', { name: 'Add KR' })[0]);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Win 10 enterprise clients' } });
    fireEvent.change(screen.getByLabelText('Current Value'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Target Value'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(api.createHROkrKeyResult).toHaveBeenCalledWith(
        'obj-1',
        expect.objectContaining({
          title: 'KEY - Win 10 enterprise clients',
          currentValue: 2,
          targetValue: 10
        })
      );
    });
  });

  test('clicking objective row opens objective drawer', async () => {
    render(<OKRManagement />);
    const titleNode = await screen.findByText('Company Growth');

    fireEvent.click(titleNode);

    expect(await screen.findByRole('heading', { name: 'Edit Objective' })).toBeInTheDocument();
  });
});
