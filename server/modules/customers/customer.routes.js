import express from 'express';
import {
  getCustomers,
  getCustomerById,
  getCustomerInteractions,
  getCustomerContacts,
  createCustomer,
  batchCreateCustomers,
  updateCustomer,
  addContact,
  getCustomerFollowUps,
  createCustomerFollowUp,
  updateCustomerFollowUp,
  deleteCustomerFollowUp,
  getCustomerDirectory,
  deleteCustomer
} from './customer.controller.js';
import * as marketingDocCtrl from './customerMarketingDoc.controller.js';
import * as deployLogCtrl from './customerDeployLog.controller.js';
import * as customerRegistrationMailConfigCtrl from './customerRegistrationMailConfig.controller.js';

const router = express.Router();

router.get('/', getCustomers);
router.get('/directory', getCustomerDirectory);
router.post('/', createCustomer);
router.post('/batch', batchCreateCustomers);
router.get('/registration-mail-configs', customerRegistrationMailConfigCtrl.getRegistrationMailConfigs);
router.post('/registration-mail-configs', customerRegistrationMailConfigCtrl.createRegistrationMailConfig);
router.put('/registration-mail-configs/:configId', customerRegistrationMailConfigCtrl.updateRegistrationMailConfig);
router.delete('/registration-mail-configs/:configId', customerRegistrationMailConfigCtrl.deleteRegistrationMailConfig);

// Marketing Docs (before /:id to avoid param clash)
router.get('/marketing-docs', marketingDocCtrl.getAllDocuments);
router.post('/marketing-docs/upload', marketingDocCtrl.upload.single('file'), marketingDocCtrl.createUploadDocument);
router.post('/marketing-docs/url', marketingDocCtrl.createUrlDocument);
router.get('/marketing-docs/:id', marketingDocCtrl.getDocument);
router.put('/marketing-docs/:id', marketingDocCtrl.updateDocument);
router.delete('/marketing-docs/:id', marketingDocCtrl.deleteDocument);

router.get('/:id', getCustomerById);
router.put('/:id', updateCustomer);
router.delete('/:id', deleteCustomer);
router.get('/:id/interactions', getCustomerInteractions);
router.get('/:id/contacts', getCustomerContacts);
router.post('/:id/contacts', addContact);
router.get('/:id/follow-ups', getCustomerFollowUps);
router.post('/:id/follow-ups', createCustomerFollowUp);
router.put('/:id/follow-ups/:followUpId', updateCustomerFollowUp);
router.delete('/:id/follow-ups/:followUpId', deleteCustomerFollowUp);

// Deploy Logs (AES-encrypted deployment memos)
router.get('/:id/deploy-logs', deployLogCtrl.getDeployLogs);
router.post('/:id/deploy-logs', deployLogCtrl.createDeployLog);
router.put('/:id/deploy-logs/:logId', deployLogCtrl.updateDeployLog);
router.delete('/:id/deploy-logs/:logId', deployLogCtrl.deleteDeployLog);

export default router;
