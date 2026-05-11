import express from 'express';
import { getAllQuotes, createQuote, updateQuote, deleteQuote, generateQuotePdf } from './quote.controller.js';

const router = express.Router();

router.get('/customer/:customerId', getAllQuotes);
router.get('/', getAllQuotes);
router.post('/', createQuote);
router.put('/:id', updateQuote);
router.delete('/:id', deleteQuote);
router.get('/:id/pdf', generateQuotePdf);

export default router;
