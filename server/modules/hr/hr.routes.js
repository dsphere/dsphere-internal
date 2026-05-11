import express from 'express';
import multer from 'multer';
import * as controller from './hr.controller.js';
import { getMemberStorageStats } from './hr.controller.memberStorage.js';

const router = express.Router();

router.get('/member-storage-stats', getMemberStorageStats);
const upload = multer({ storage: multer.memoryStorage() });

// Sick Leave
router.get('/sick-leave', controller.listSickLeaveRequests);
router.post('/sick-leave', controller.createSickLeave);
router.patch('/sick-leave/:id', controller.updateSickLeave);

// Salary
router.get('/salary/me', controller.getSalaryMe);
router.get('/salary/me/history', controller.getSalaryHistoryMe);
router.get('/salary', controller.listSalary);
router.get('/salary/:id/pdf', controller.downloadSalaryPdf);
router.get('/salary/:employeeId', controller.getSalaryByEmployee);
router.get('/salary/:employeeId/history', controller.getSalaryHistoryByEmployee);
router.post('/salary', controller.createSalary);
router.patch('/salary/:id', controller.updateSalary);
router.delete('/salary/:id', controller.deleteSalary);
router.get('/salary-base', controller.listSalaryBase);
router.post('/salary-base', controller.createSalaryBase);
router.patch('/salary-base/:id', controller.updateSalaryBase);
router.get('/employee-assurance', controller.listEmployeeAssurance);
router.post('/employee-assurance', controller.createEmployeeAssurance);
router.patch('/employee-assurance/:id', controller.updateEmployeeAssurance);
router.get('/asset-hardware', controller.listAssetHardware);
router.post('/asset-hardware', controller.createAssetHardware);
router.patch('/asset-hardware/:id', controller.updateAssetHardware);
router.get('/asset-software', controller.listAssetSoftware);
router.post('/asset-software', controller.createAssetSoftware);
router.patch('/asset-software/:id', controller.updateAssetSoftware);
router.get('/asset-certificate', controller.listAssetCertificate);
router.post('/asset-certificate', controller.createAssetCertificate);
router.patch('/asset-certificate/:id', controller.updateAssetCertificate);
router.post('/asset-certificate/parse-software-copyright', upload.single('file'), controller.parseSoftwareCopyrightCertificate);
router.get('/asset-purchase-contract', controller.listAssetPurchaseContract);
router.post('/asset-purchase-contract', controller.createAssetPurchaseContract);
router.patch('/asset-purchase-contract/:id', controller.updateAssetPurchaseContract);
router.get('/asset-report', controller.listAssetReport);
router.post('/asset-report', controller.createAssetReport);
router.patch('/asset-report/:id', controller.updateAssetReport);

export default router;
