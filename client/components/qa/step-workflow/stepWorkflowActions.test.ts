import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { createStepWorkflowActions, StepFormState } from './stepWorkflowActions';
import { api } from '../../../services/api';

jest.mock('../../../services/api', () => ({
  api: {
    dispatchQATestStepWorkflowReplay: jest.fn(),
    dispatchQATestStepWorkflowRecordStart: jest.fn()
  }
}));

const baseStepForm: StepFormState = {
  stepDescription: '',
  expectedResult: '',
  notes: '',
  workflowRecordings: [],
  activeWorkflowRecordingId: '',
  workflowFilterParamOverrides: []
};

const makeDeps = (formOverrides: Record<string, unknown> = {}) => ({
  isReadonly: false,
  form: {
    id: 'case-1',
    testSteps: [
      {
        stepNumber: 1,
        stepDescription: 'Replay step',
        workflowRecordings: [{ recordingId: 'rec-1', taskDescription: 'Replay', recordedAt: '' }],
        activeWorkflowRecordingId: 'rec-1',
        ...formOverrides
      }
    ]
  },
  stepForm: baseStepForm,
  editingStepIndex: null,
  testCaseId: 'case-1',
  userId: '7',
  workflowDetailId: undefined,
  stepWorkflowRows: [],
  setErrorDialog: jest.fn(),
  persistStepRelayState: jest.fn(),
  persistTestSteps: jest.fn(async () => {}),
  setStepForm: jest.fn(),
  setWorkflowDetail: jest.fn(),
  openWorkflowDetail: jest.fn(async () => {}),
  t: (key: string) => key,
  stripHtml: (value?: string) => String(value || ''),
  normalizeRelayStatus: () => 'queued' as const
});

describe('stepWorkflowActions replay dispatch', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (api.dispatchQATestStepWorkflowReplay as jest.Mock).mockResolvedValue({
      relayJob: {
        clientRequestId: 'relay-1',
        status: 'queued',
        exitCode: null,
        updatedAt: null,
        assertionSummary: null
      }
    });
  });

  it('includes assertionOverrides when step has assertion config', async () => {
    const assertionOverrides = {
      assertionsVersion: 1 as const,
      assertions: [{ id: 'url-target', type: 'url' as const, operator: 'includes' as const, expected: '/customers' }]
    };
    const deps = makeDeps({ workflowAssertionOverrides: assertionOverrides });
    const actions = createStepWorkflowActions(deps as any);

    await actions.dispatchReplayForStep(0);

    expect(api.dispatchQATestStepWorkflowReplay).toHaveBeenCalledWith(
      expect.objectContaining({
        recordingId: 'rec-1',
        assertionOverrides: assertionOverrides
      })
    );
  });

  it('merges whole-workflow assertions with per-step overrides for replay', async () => {
    const deps = makeDeps({
      workflowAssertionOverrides: {
        assertionsVersion: 1,
        assertions: [{ id: 'url-target', type: 'url', operator: 'includes', expected: '/customers' }]
      },
      workflowAssertionOverridesByStep: [
        {
          recordingId: 'rec-1',
          stepOrder: 1,
          assertions: {
            assertionsVersion: 1,
            assertions: [{ id: 'title-target', type: 'title', operator: 'includes', expected: 'Customers' }]
          }
        }
      ]
    });
    const actions = createStepWorkflowActions(deps as any);

    await actions.dispatchReplayForStep(0);

    expect(api.dispatchQATestStepWorkflowReplay).toHaveBeenCalledWith(
      expect.objectContaining({
        recordingId: 'rec-1',
        assertionOverrides: {
          assertionsVersion: 1,
          assertions: expect.arrayContaining([
            expect.objectContaining({ id: 'url-target' }),
            expect.objectContaining({ id: 'title-target' })
          ])
        }
      })
    );
  });

  it('includes replayStepOverrides when step route overrides exist', async () => {
    const deps = makeDeps({
      workflowRouteStepOverrides: [
        { recordingId: 'rec-1', stepOrder: 2, description: 'Type customer name' },
        { recordingId: 'rec-1', stepOrder: 4, deleted: true }
      ]
    });
    const actions = createStepWorkflowActions(deps as any);

    await actions.dispatchReplayForStep(0);

    expect(api.dispatchQATestStepWorkflowReplay).toHaveBeenCalledWith(
      expect.objectContaining({
        recordingId: 'rec-1',
        replayStepOverrides: [
          { stepOrder: 2, description: 'Type customer name' },
          { stepOrder: 4, deleted: true }
        ]
      })
    );
  });

  it('keeps assertionOverrides undefined when no assertion config exists', async () => {
    const deps = makeDeps();
    const actions = createStepWorkflowActions(deps as any);

    await actions.dispatchReplayForStep(0);

    expect(api.dispatchQATestStepWorkflowReplay).toHaveBeenCalledWith(
      expect.objectContaining({
        recordingId: 'rec-1',
        assertionOverrides: undefined
      })
    );
  });
});
