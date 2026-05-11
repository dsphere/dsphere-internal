/**
 * Unit tests for delivery phase service (mocked Prisma).
 */

import { jest } from '@jest/globals';

const mockProjectsFindUnique = jest.fn();
const mockPhaseFindUnique = jest.fn();
const mockPhaseCreate = jest.fn();
const mockPhaseUpdate = jest.fn();
const mockOutputsFindMany = jest.fn();
const mockOutputsUpsert = jest.fn();
const mockChecklistCount = jest.fn();
const mockChecklistCreateMany = jest.fn();
const mockChecklistFindMany = jest.fn();
const mockChecklistUpdateMany = jest.fn();
const mockChecklistCreate = jest.fn();
const mockChecklistDeleteMany = jest.fn();
const mockChecklistTemplatesFindMany = jest.fn();
const mockChecklistTemplatesFindFirst = jest.fn();
const mockChecklistTemplatesCreate = jest.fn();
const mockChecklistTemplatesFindUnique = jest.fn();
const mockChecklistTemplatesUpdate = jest.fn();
const mockChecklistTemplatesDeleteMany = jest.fn();
const mockTransitionsFindMany = jest.fn();
const mockTransitionsCount = jest.fn();
const mockTransitionsCreate = jest.fn();
const mockUsersFindMany = jest.fn();
const mockTransaction = jest.fn((f) => (Array.isArray(f) ? Promise.all(f) : f()));

jest.unstable_mockModule('../../utils/prisma.js', () => ({
    default: {
        projects: { findUnique: mockProjectsFindUnique },
        project_delivery_phase: {
            findUnique: mockPhaseFindUnique,
            create: mockPhaseCreate,
            update: mockPhaseUpdate
        },
        project_delivery_phase_outputs: {
            findMany: mockOutputsFindMany,
            upsert: mockOutputsUpsert
        },
        project_delivery_phase_checklist: {
            count: mockChecklistCount,
            createMany: mockChecklistCreateMany,
            findMany: mockChecklistFindMany,
            updateMany: mockChecklistUpdateMany,
            create: mockChecklistCreate,
            deleteMany: mockChecklistDeleteMany
        },
        project_delivery_phase_checklist_templates: {
            findMany: mockChecklistTemplatesFindMany,
            findFirst: mockChecklistTemplatesFindFirst,
            create: mockChecklistTemplatesCreate,
            findUnique: mockChecklistTemplatesFindUnique,
            update: mockChecklistTemplatesUpdate,
            deleteMany: mockChecklistTemplatesDeleteMany
        },
        project_delivery_phase_transitions: {
            findMany: mockTransitionsFindMany,
            count: mockTransitionsCount,
            create: mockTransitionsCreate
        },
        users: { findMany: mockUsersFindMany },
        $transaction: mockTransaction
    }
}));

const deliveryPhaseService = await import('./deliveryPhase.service.js');

describe('deliveryPhase.service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('getOrCreatePhase', () => {
        it('returns null when project does not exist', async () => {
            mockProjectsFindUnique.mockResolvedValue(null);
            const result = await deliveryPhaseService.getOrCreatePhase('99999');
            expect(result).toBeNull();
            expect(mockPhaseFindUnique).not.toHaveBeenCalled();
        });

        it('returns phase when project and phase exist', async () => {
            mockProjectsFindUnique.mockResolvedValue({ id: 1 });
            mockPhaseFindUnique.mockResolvedValue({
                id: 1,
                project_id: 1,
                current_stage: 'pre_poc',
                pre_poc_entered_at: new Date(),
                poc_entered_at: null,
                pre_prod_entered_at: null,
                prod_entered_at: null,
                pre_poc_updated_at: null,
                poc_updated_at: null,
                pre_prod_updated_at: null,
                prod_updated_at: null,
                created_at: new Date(),
                updated_at: new Date()
            });
            const result = await deliveryPhaseService.getOrCreatePhase('1');
            expect(result).not.toBeNull();
            expect(result.currentStage).toBe('pre_poc');
            expect(result.projectId).toBe(1);
        });
    });

    describe('getPhaseOverview', () => {
        it('returns null when project does not exist', async () => {
            mockProjectsFindUnique.mockResolvedValue(null);
            mockPhaseFindUnique.mockResolvedValue(null);
            const result = await deliveryPhaseService.getPhaseOverview('99999');
            expect(result).toBeNull();
        });
    });

    describe('saveOutputs', () => {
        it('throws INVALID_STAGE for invalid stage', async () => {
            mockProjectsFindUnique.mockResolvedValue({ id: 1 });
            await expect(deliveryPhaseService.saveOutputs('1', 'invalid_stage', { requirements_summary: 'x' }))
                .rejects.toThrow('INVALID_STAGE');
        });

        it('throws PROJECT_NOT_FOUND when project missing', async () => {
            mockProjectsFindUnique.mockResolvedValue(null);
            await expect(deliveryPhaseService.saveOutputs('99999', 'pre_poc', { requirements_summary: 'x' }))
                .rejects.toThrow('PROJECT_NOT_FOUND');
        });
    });

    describe('getChecklistByStage', () => {
        it('throws INVALID_STAGE for invalid stage', async () => {
            await expect(deliveryPhaseService.getChecklistByStage('1', 'invalid'))
                .rejects.toThrow('INVALID_STAGE');
        });
    });

    describe('advanceStage', () => {
        it('throws PROJECT_NOT_FOUND when project missing', async () => {
            mockProjectsFindUnique.mockResolvedValue(null);
            await expect(deliveryPhaseService.advanceStage('99999', 'poc', 1, null, false))
                .rejects.toThrow('PROJECT_NOT_FOUND');
        });

        it('throws INVALID_STAGE when toStage is not next stage', async () => {
            mockProjectsFindUnique.mockResolvedValue({ id: 1 });
            mockPhaseFindUnique.mockResolvedValue({
                id: 1,
                project_id: 1,
                current_stage: 'pre_poc'
            });
            await expect(deliveryPhaseService.advanceStage('1', 'pre_prod', 1, null, false))
                .rejects.toThrow('INVALID_STAGE');
        });
    });

    describe('getTransitions', () => {
        it('returns null when project does not exist', async () => {
            mockProjectsFindUnique.mockResolvedValue(null);
            const result = await deliveryPhaseService.getTransitions('99999');
            expect(result).toBeNull();
        });
    });

    describe('buildExportMarkdown', () => {
        it('returns null when project has no phase/overview', async () => {
            mockProjectsFindUnique.mockResolvedValue(null);
            mockPhaseFindUnique.mockResolvedValue(null);
            const result = await deliveryPhaseService.buildExportMarkdown('99999');
            expect(result).toBeNull();
        });
    });

    describe('template APIs', () => {
        it('throws INVALID_STAGE on create template with bad stage', async () => {
            await expect(deliveryPhaseService.createChecklistTemplate({ stage: 'oops', title: 'x' }))
                .rejects.toThrow('INVALID_STAGE');
        });
    });
});
