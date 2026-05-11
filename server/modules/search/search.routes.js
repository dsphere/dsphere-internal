import express from 'express';
import * as searchController from './search.controller.js';

const router = express.Router();

router.get('/', searchController.search);

export default router;
