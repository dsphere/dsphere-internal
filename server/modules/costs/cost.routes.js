import express from 'express';
import * as costController from './cost.controller.js';

const router = express.Router();

router.get('/customers-with-credentials', costController.getCustomersWithCredentials);
router.get('/:customerId/credentials', costController.getCredentials);
router.post('/:customerId/credentials', costController.saveCredential);
router.delete('/:customerId/credentials/:credentialId', costController.deleteCredential);
router.get('/:customerId/aliyun/balance', costController.getAliyunBalance);
router.get('/:customerId/aliyun/packages', costController.getAliyunPackages);
router.get('/:customerId/aliyun/package-stats', costController.getAliyunPackageStats);
router.get('/:customerId/aliyun/package/:instanceId', costController.getAliyunPackageDetail);
router.get('/:customerId/aliyun/package/:instanceId/usage', costController.getAliyunPackageUsage);
router.get('/:customerId/aliyun/savings', costController.getAliyunSavingsPlans);
router.get('/:customerId/aliyun/commodities', costController.getAliyunCommodityList);
router.get('/:customerId/aliyun/savings/deduct-log', costController.getAliyunSavingsDeductLog);
router.get('/:customerId/aliyun/savings/discount', costController.getAliyunSavingsDiscount);
router.get('/:customerId/aliyun/alerts/config', costController.getAliyunBalanceAlertConfig);
router.post('/:customerId/aliyun/alerts/config', costController.saveAliyunBalanceAlertConfig);
router.get('/:customerId', costController.getCostAnalytics);
router.post('/:customerId/import', costController.importCosts);

export default router;
