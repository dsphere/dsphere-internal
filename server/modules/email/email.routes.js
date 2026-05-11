import express from 'express';
import * as emailController from './email.controller.js';

const router = express.Router();

const authenticate = (req, res, next) => {
    const userId = req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Not authenticated' });
    }
    req.user = { id: userId };
    next();
};

router.get('/config', authenticate, emailController.getConfig);
router.post('/config', authenticate, emailController.saveConfig);
router.delete('/config', authenticate, emailController.disconnectMailbox);
router.get('/configs', authenticate, emailController.getConfigs);
router.post('/configs', authenticate, emailController.createConfig);
router.put('/configs/:configId', authenticate, emailController.updateConfig);
router.post('/configs/:configId/switch', authenticate, emailController.switchConfig);
router.delete('/configs/:configId', authenticate, emailController.deleteConfig);
router.post('/test-connection', authenticate, emailController.testConnection);
router.get('/inbox', authenticate, emailController.getInboxEmails);
router.post('/send', authenticate, emailController.sendEmail);
router.post('/sync-folders', authenticate, emailController.syncFolders);
router.get('/folders', authenticate, emailController.getFolders);
router.get('/folders/:folderPath/emails', authenticate, emailController.getFolderEmails);
router.post('/folders/:folderPath/sync', authenticate, emailController.syncFolder);
router.get('/emails', authenticate, emailController.getMailboxEmails);
router.get('/labels', authenticate, emailController.getLabels);
router.patch('/emails/:emailId/labels', authenticate, emailController.setLabels);
router.get('/threads/:threadId/emails', authenticate, emailController.getThreadEmails);
router.get('/categories/:categoryKey/emails', authenticate, emailController.getCategoryEmails);
router.post('/emails/batch', authenticate, emailController.runBatchAction);
router.patch('/emails/:emailId/read-status', authenticate, emailController.setReadStatus);
router.patch('/emails/:emailId/star-status', authenticate, emailController.setStarStatus);
router.post('/emails/:emailId/move', authenticate, emailController.moveEmail);
router.post('/emails/:emailId/trash', authenticate, emailController.moveEmailToTrash);
router.post('/metadata/sync', authenticate, emailController.syncMetadata);
router.post('/sync-all', authenticate, emailController.syncAllFolders);
router.get('/sync-status', authenticate, emailController.getSyncStatus);
router.post('/invoice-monitor/run', authenticate, emailController.runInvoiceMonitor);

export default router;
