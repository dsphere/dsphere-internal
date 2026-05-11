import express from 'express';
import * as productFeatureController from './productFeature.controller.js';

const router = express.Router();

router.get('/', productFeatureController.getAllProductFeatures);
router.post('/', productFeatureController.createProductFeature);
router.put('/:id', productFeatureController.updateProductFeature);
router.delete('/:id', productFeatureController.deleteProductFeature);

export default router;
