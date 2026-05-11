import express from 'express';
import { requireApiPermission } from '../../middleware/pageAccess.js';
import * as controller from './capacityAssessment.controller.js';

const router = express.Router();

/** Evaluate + template reads: `API_CAPACITY_*` or legacy QUOTES/PROJECTS (architecture §5.4). */
const evalPerm = requireApiPermission(['CAPACITY', 'QUOTES', 'PROJECTS']);
/** Admin routes: `API_CAPACITY_RULES_*` or full SETTINGS (architecture §5.4). */
const rulesAdminPerm = requireApiPermission(['CAPACITY_RULES', 'SETTINGS']);

router.post('/evaluate', evalPerm, controller.evaluate);
router.get('/templates', evalPerm, controller.listTemplates);
router.get('/templates/:id', evalPerm, controller.getTemplate);

router.get('/saved-snapshots', evalPerm, controller.listSavedSnapshots);
router.post('/saved-snapshots', evalPerm, controller.createSavedSnapshot);
router.get('/saved-snapshots/:id', evalPerm, controller.getSavedSnapshot);
router.patch('/saved-snapshots/:id', evalPerm, controller.updateSavedSnapshot);
router.delete('/saved-snapshots/:id', evalPerm, controller.deleteSavedSnapshot);

router.get('/admin/readiness', rulesAdminPerm, controller.adminReadiness);
router.get('/admin/versions', rulesAdminPerm, controller.adminListVersions);
router.post('/admin/versions/publish', rulesAdminPerm, controller.adminPublishVersion);
router.post('/admin/versions/:id/rollback', rulesAdminPerm, controller.adminRollbackVersion);
router.get('/admin/versions/:id', rulesAdminPerm, controller.adminGetVersion);

router.get('/admin/config-export', rulesAdminPerm, controller.adminExportConfig);
router.post('/admin/config-import', rulesAdminPerm, controller.adminImportConfig);
router.post('/admin/evaluate-preview', rulesAdminPerm, controller.adminEvaluatePreview);
router.post('/admin/duplicate', rulesAdminPerm, controller.adminDuplicateRecord);

router.get('/admin/resource-specs', rulesAdminPerm, controller.adminListResourceSpecs);
router.post('/admin/resource-specs', rulesAdminPerm, controller.adminCreateResourceSpec);
router.put('/admin/resource-specs/:id', rulesAdminPerm, controller.adminUpdateResourceSpec);
router.delete('/admin/resource-specs/:id', rulesAdminPerm, controller.adminDeleteResourceSpec);

router.get('/admin/app-services', rulesAdminPerm, controller.adminListAppServices);
router.post('/admin/app-services', rulesAdminPerm, controller.adminCreateAppService);
router.put('/admin/app-services/:id', rulesAdminPerm, controller.adminUpdateAppService);
router.delete('/admin/app-services/:id', rulesAdminPerm, controller.adminDeleteAppService);

router.get('/admin/component-types', rulesAdminPerm, controller.adminListComponentTypes);
router.post('/admin/component-types', rulesAdminPerm, controller.adminCreateComponentType);
router.put('/admin/component-types/:id', rulesAdminPerm, controller.adminUpdateComponentType);
router.delete('/admin/component-types/:id', rulesAdminPerm, controller.adminDeleteComponentType);

router.get('/admin/condition-branches', rulesAdminPerm, controller.adminListConditionBranches);
router.post('/admin/condition-branches', rulesAdminPerm, controller.adminCreateConditionBranch);
router.put('/admin/condition-branches/:id', rulesAdminPerm, controller.adminUpdateConditionBranch);
router.delete('/admin/condition-branches/:id', rulesAdminPerm, controller.adminDeleteConditionBranch);

router.get('/admin/calculation-rules', rulesAdminPerm, controller.adminListCalculationRules);
router.post('/admin/calculation-rules', rulesAdminPerm, controller.adminCreateCalculationRule);
router.put('/admin/calculation-rules/:id', rulesAdminPerm, controller.adminUpdateCalculationRule);
router.delete('/admin/calculation-rules/:id', rulesAdminPerm, controller.adminDeleteCalculationRule);

router.get('/admin/templates', rulesAdminPerm, controller.adminListTemplates);
router.post('/admin/templates', rulesAdminPerm, controller.adminCreateTemplate);
router.put('/admin/templates/:id', rulesAdminPerm, controller.adminUpdateTemplate);
router.delete('/admin/templates/:id', rulesAdminPerm, controller.adminDeleteTemplate);

export default router;
