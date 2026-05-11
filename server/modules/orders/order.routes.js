import express from 'express';
import { getAllOrders, getOrderById, createOrder, updateOrder, deleteOrder } from './order.controller.js';
import * as orderDocCtrl from './orderDocument.controller.js';

const router = express.Router();

router.get('/customer/:customerId', getAllOrders);
router.get('/', getAllOrders);

// Order document routes (before /:id to avoid conflicts)
router.get('/:orderId/documents', orderDocCtrl.getOrderDocuments);
router.post('/:orderId/documents/upload', orderDocCtrl.upload.single('file'), orderDocCtrl.createUploadDocument);
router.post('/:orderId/documents/url', orderDocCtrl.createUrlDocument);
router.put('/documents/:id', orderDocCtrl.updateDocument);
router.delete('/documents/:id', orderDocCtrl.deleteDocument);

router.get('/:id', getOrderById);
router.post('/', createOrder);
router.put('/:id', updateOrder);
router.delete('/:id', deleteOrder);

export default router;
