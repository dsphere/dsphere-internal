import express from 'express';
import * as quotationConfigController from './quotationConfig.controller.js';

const router = express.Router();

router.get('/delivery-modes', quotationConfigController.getDeliveryModes);
router.post('/delivery-modes', quotationConfigController.createDeliveryMode);
router.put('/delivery-modes/:id', quotationConfigController.updateDeliveryMode);
router.delete('/delivery-modes/:id', quotationConfigController.deleteDeliveryMode);

router.get('/selling-units', quotationConfigController.getSellingUnits);
router.post('/selling-units', quotationConfigController.createSellingUnit);
router.put('/selling-units/:id', quotationConfigController.updateSellingUnit);
router.delete('/selling-units/:id', quotationConfigController.deleteSellingUnit);

router.get('/resource-versions', quotationConfigController.getResourceVersions);
router.get('/resource-versions/:id/resources', quotationConfigController.getResourceVersionResources);

router.get('/delivery-modes/:deliveryModeId/function-items', quotationConfigController.getFunctionItems);
router.get('/function-items-by-product-line/:productLineId', quotationConfigController.getFunctionItemsByProductLine);
router.post('/delivery-modes/:deliveryModeId/function-items', quotationConfigController.createFunctionItem);
router.put('/function-items/:id', quotationConfigController.updateFunctionItem);
router.delete('/function-items/:id', quotationConfigController.deleteFunctionItem);

router.get('/amount-rules', quotationConfigController.getAmountRules);
router.put('/amount-rules/:id', quotationConfigController.updateAmountRule);
router.get('/amount-rules/:id/tier-rules', quotationConfigController.getTierRules);
router.put('/amount-rules/:id/tier-rules', quotationConfigController.putTierRules);

router.get('/delivery-modes/:deliveryModeId/templates', quotationConfigController.getTemplates);
router.post('/delivery-modes/:deliveryModeId/templates', quotationConfigController.createTemplate);
router.put('/templates/:id', quotationConfigController.updateTemplate);
router.delete('/templates/:id', quotationConfigController.deleteTemplate);

export default router;
