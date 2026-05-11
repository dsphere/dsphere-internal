import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import {
    createEntryController,
    getEntryController,
    listEntriesController,
    updateEntryController,
    deleteEntryController,
    restoreEntryController,
    createCategoryController,
    getCategoryListController,
    updateCategoryController,
    deleteCategoryController,
    createTagController,
    getTagListController,
    updateTagController,
    deleteTagController,
    getEntryVersionsController,
    restoreVersionController,
    addAttachmentController,
    getAttachmentsController,
    removeAttachmentController,
    searchController,
    getPopularController,
    recordAiFeedbackController,
    submitAiFeedbackController
} from './customerqa.controller.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

// Middleware to populate req.context from headers
router.use((req, res, next) => {
    const userId = req.headers['x-user-id'] ? parseInt(req.headers['x-user-id']) : null;
    const userName = req.headers['x-user-name'];
    const userRole = req.headers['x-user-role'];
    let roleIds = [];
    
    // Parse role IDs if available, otherwise fallback to userRole
    if (req.headers['x-user-role-ids']) {
        try {
            const parsed = JSON.parse(req.headers['x-user-role-ids']);
            roleIds = Array.isArray(parsed) ? parsed : [parsed];
        } catch {
            roleIds = [];
        }
    } else if (userRole) {
        roleIds = [userRole];
    }

    let pageAccess = [];
    if (Array.isArray(req.auth?.pageAccess) && req.auth.pageAccess.length > 0) {
        pageAccess = req.auth.pageAccess;
    } else if (req.headers['x-user-page-access']) {
        try {
            const parsed = JSON.parse(req.headers['x-user-page-access']);
            pageAccess = Array.isArray(parsed) ? parsed : [];
        } catch {
            pageAccess = [];
        }
    }
    
    req.context = {
        id: userId,
        name: userName,
        role: userRole,
        roleIds: roleIds,
        pageAccess: pageAccess
    };
    next();
});

// Ensure upload directory exists (multer does not create it)
const uploadDir = path.join(__dirname, '../../uploads/knowledge/');
try {
    fs.mkdirSync(uploadDir, { recursive: true });
} catch (err) {
    console.warn('Could not create knowledge upload dir:', err.message);
}

// Configure multer for file uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + '-' + file.originalname);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
    fileFilter: (req, file, cb) => {
        // Fix UTF-8 filename: multer parses filename as latin1 (RFC 2388), browser often sends UTF-8
        try {
            file.originalname = Buffer.from(file.originalname, 'latin1').toString('utf8');
        } catch {
            // keep original if decode fails
        }
        // Allow common document and image types
        const allowedTypes = [
            'image/jpeg', 'image/png', 'image/gif', 'image/webp',
            'application/pdf',
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.ms-excel',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'text/plain',
            'text/markdown',
            'video/mp4', 'video/webm', 'video/ogg', 'video/quicktime'
        ];
        if (allowedTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Invalid file type'), false);
        }
    }
});

// ==================== Category Routes ====================

router.get('/categories/list', getCategoryListController);
router.get('/categories', getCategoryListController);
router.post('/categories', createCategoryController);
router.put('/categories/:id(\\d+)', updateCategoryController);
router.delete('/categories/:id(\\d+)', deleteCategoryController);

// ==================== Tag Routes ====================

router.get('/tags/list', getTagListController);
router.get('/tags', getTagListController);
router.post('/tags', createTagController);
router.put('/tags/:id(\\d+)', updateTagController);
router.delete('/tags/:id(\\d+)', deleteTagController);

// ==================== Knowledge Entry Routes ====================

router.get('/', listEntriesController);
router.get('/search', searchController);
router.get('/popular', getPopularController);
router.get('/:id(\\d+)', getEntryController);
router.post('/', upload.array('attachments'), createEntryController);
router.put('/:id(\\d+)', upload.array('attachments'), updateEntryController);
router.delete('/:id(\\d+)', deleteEntryController);
router.post('/:id(\\d+)/restore', restoreEntryController);

// ==================== Version Routes ====================

router.get('/:id(\\d+)/versions', getEntryVersionsController);
router.post('/:id(\\d+)/restore/:version', restoreVersionController);

// ==================== Attachment Routes ====================

router.get('/:id(\\d+)/attachments', getAttachmentsController);
router.post('/:id(\\d+)/attachments', upload.single('file'), addAttachmentController);
router.delete('/attachments/:attachmentId', removeAttachmentController);

// ==================== AI Feedback Routes ====================

router.post('/ai/feedback', recordAiFeedbackController);
router.post('/ai/feedback/:id', submitAiFeedbackController);

export default router;
