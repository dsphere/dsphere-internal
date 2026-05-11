import express from 'express';
import * as priceRuleController from './priceRule.controller.js';

const router = express.Router();

router.get('/', priceRuleController.getAllPriceRules);
router.post('/', priceRuleController.savePriceRules);

export default router;
