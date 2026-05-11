import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import AiModuleAssignmentTable from './AiModuleAssignmentTable';

// MODULE_KEYS regression — `dsphere_cli_runner_credential` must be present in
// the rendered table. Catches the class of bug where someone drops the
// registration without updating this spec (the row would silently disappear
// from /technical-center/runner → AI 模型 and admins can't bind the CLI
// runner credential from the UI).

const mockShowNotification = jest.fn();
const mockShowApiError = jest.fn();

jest.mock('../../contexts/useNotification', () => ({
    useNotification: () => ({
        showNotification: mockShowNotification,
        showApiError: mockShowApiError,
    }),
}));
jest.mock('../../contexts/useLanguage', () => ({
    useLanguage: () => ({
        t: (k: string) => {
            if (k === 'settings.ai.moduleAssignment.module.dsphere_cli_runner_credential.name') {
                return 'CLI Runner 凭据';
            }
            return k;
        },
    }),
}));
jest.mock('../../services/api', () => ({
    api: {
        getModuleAssignments: jest.fn().mockResolvedValue({ assignments: {}, resolution: {} }),
        getTechnicalVibeCodingRules: jest.fn().mockResolvedValue([]),
        listVibeCodeAgents: jest.fn().mockResolvedValue([]),
        putModuleAssignments: jest.fn().mockResolvedValue({ success: true }),
    },
}));

test('table renders dsphere_cli_runner_credential row', async () => {
    // Component short-circuits to emptyHint when it has zero active models,
    // zero vibe rules and zero code agents. Provide one active model so the
    // table itself renders — we don't care which model, only that the
    // MODULE_KEYS row iteration reaches dsphere_cli_runner_credential.
    const configs = [
        {
            configKey: 'minimax::MiniMax-M2.7-highspeed',
            provider: 'minimax',
            modelName: 'MiniMax-M2.7-highspeed',
            isActive: true,
            hasKey: true,
        },
    ];
    render(<AiModuleAssignmentTable configs={configs} />);
    await waitFor(() =>
        expect(screen.getByText('CLI Runner 凭据')).toBeInTheDocument()
    );
});
