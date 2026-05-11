import * as quoteService from './quote.service.js';
import { hasUnscopedSalesFinanceAccess } from '../../config/authz.js';
import { canAccessFinancialCustomer } from '../sales_finance/salesFinance.acl.js';
import PDFDocument from 'pdfkit';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null; // tenantId filter helper

export const getAllQuotes = async (req, res) => {
  const userName = req.headers['x-user-name'];
  const customerId = req.params?.customerId || req.query?.customerId;
  const { page, limit } = req.query || {};
  const isFullAccess = hasUnscopedSalesFinanceAccess(req);
  const tenantId = tenantIdFromReq(req);

  try {
    if (customerId) {
      const hasFinancialAccess = await canAccessFinancialCustomer({ userName, customerId, isFullAccess });
      if (!hasFinancialAccess) {
        return res.status(403).json({ error: 'Unauthorized' });
      }
    }
    const hasScopedFilters = customerId !== undefined || page !== undefined || limit !== undefined;
    const quotes = hasScopedFilters
      ? await quoteService.getAllQuotes(userName, { customerId, page, limit }, isFullAccess, tenantId)
      : await quoteService.getAllQuotes(userName, {}, isFullAccess, tenantId);
    res.json(quotes);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch quotes' });
  }
};

export const createQuote = async (req, res) => {
  const userName = req.headers['x-user-name'] || 'System';
  const customerId = req.body?.customerId;
  const isFullAccess = hasUnscopedSalesFinanceAccess(req);
  const tenantId = tenantIdFromReq(req);

  try {
    if (customerId) {
      const hasFinancialAccess = await canAccessFinancialCustomer({ userName, customerId, isFullAccess });
      if (!hasFinancialAccess) {
        return res.status(403).json({ error: 'Unauthorized' });
      }
    }
    const newQuote = await quoteService.createQuote(req.body, userName, tenantId);
    res.status(201).json(newQuote);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create quote' });
  }
};

export const updateQuote = async (req, res) => {
  const { id } = req.params;
  const userName = req.headers['x-user-name'] || 'System';
  const customerId = req.body?.customerId;
  const isFullAccess = hasUnscopedSalesFinanceAccess(req);
  const tenantId = tenantIdFromReq(req);

  try {
    if (customerId) {
      const hasFinancialAccess = await canAccessFinancialCustomer({ userName, customerId, isFullAccess });
      if (!hasFinancialAccess) {
        return res.status(403).json({ error: 'Unauthorized' });
      }
    }
    const updatedQuote = await quoteService.updateQuote(id, req.body, userName, isFullAccess, tenantId);
    res.json(updatedQuote);
  } catch (error) {
    console.error(error);
    if (error.message === 'Quote not found') {
      return res.status(404).json({ error: 'Quote not found' });
    }
    if (error.message === 'Unauthorized') {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    res.status(500).json({ error: 'Failed to update quote' });
  }
};

export const deleteQuote = async (req, res) => {
  const { id } = req.params;
  const userName = req.headers['x-user-name'] || 'System';
  const isFullAccess = hasUnscopedSalesFinanceAccess(req);
  const tenantId = tenantIdFromReq(req);

  try {
    await quoteService.deleteQuote(id, userName, isFullAccess, tenantId);
    res.json({ message: 'Quote deleted successfully' });
  } catch (error) {
    console.error(error);
    if (error.message === 'Quote not found') {
      return res.status(404).json({ error: 'Quote not found' });
    }
    if (error.message === 'Unauthorized') {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    if (error.message === 'Cannot delete quote that is linked to an order') {
      return res.status(400).json({ error: error.message });
    }
    res.status(500).json({ error: 'Failed to delete quote' });
  }
};

const PDF_LABELS = {
  en: {
    title: 'QUOTATION',
    deployment: 'DEPLOYMENT',
    unitType: 'UNIT TYPE',
    quoteNumber: 'QUOTE #',
    billTo: 'BILL TO:',
    quoteNumberLabel: 'Quote Number:',
    issueDate: 'Issue Date:',
    validUntil: 'Valid Until:',
    userQuantity: 'User Quantity:',
    preparedBy: 'Prepared By:',
    featureName: 'Feature Name',
    description: 'Description',
    qty: 'Qty',
    unitPrice: 'Unit Price',
    amount: 'Amount',
    upgradeUnitPrice: 'Upgrade Unit Price:',
    upgradeUnitPriceDesc: 'Price per additional unit within service period',
    paymentPlan: 'Payment Plan (One-Time):',
    firstYearPrice: '1st Year Price (Purchase):',
    secondYearMaint: (pct) => `2nd Year Maintenance (${pct}%):`,
    total: 'Total:',
    termsTitle: 'Terms & Conditions / Notes:',
    defaultTerms: 'Payment due within 30 days. Please include invoice number on payment.',
    authorizedSignature: 'Authorized Signature',
    date: 'Date:',
  },
  zh: {
    title: '报价单',
    deployment: '部署方式',
    unitType: '计量类型',
    quoteNumber: '报价编号',
    billTo: '客户:',
    quoteNumberLabel: '报价编号:',
    issueDate: '签发日期:',
    validUntil: '有效期至:',
    userQuantity: '用户数量:',
    preparedBy: '报价人:',
    featureName: '功能名称',
    description: '描述',
    qty: '数量',
    unitPrice: '单价',
    amount: '金额',
    upgradeUnitPrice: '扩容单价:',
    upgradeUnitPriceDesc: '服务期内新增单位价格',
    paymentPlan: '一次性付款方案:',
    firstYearPrice: '首年购买价格:',
    secondYearMaint: (pct) => `次年维护费 (${pct}%):`,
    total: '合计:',
    termsTitle: '条款与备注:',
    defaultTerms: '请于30日内付款，付款时请注明发票号码。',
    authorizedSignature: '授权签名',
    date: '日期:',
  }
};

export const generateQuotePdf = async (req, res) => {
  const { id } = req.params;
  const rawUserName = req.headers['x-user-name'] || 'System';
  const userName = decodeURIComponent(rawUserName);
  const userEmail = req.headers['x-user-email'] ? decodeURIComponent(req.headers['x-user-email']) : '';
  const lang = (req.query.lang || 'en').toLowerCase() === 'zh' ? 'zh' : 'en';
  const L = PDF_LABELS[lang];
  const isFullAccess = hasUnscopedSalesFinanceAccess(req);
  const tenantId = tenantIdFromReq(req);
  try {
    const quote = await quoteService.getQuoteById(id, rawUserName, isFullAccess, tenantId);
    if (!quote) return res.status(404).json({ error: 'Quote not found' });

    const settings = await quoteService.getSystemSettings(tenantId);
    const oneTimeRules = await quoteService.getOneTimeRules(tenantId);

    const companyName = settings.company_name || 'Your Company Name';
    const _companyAddress = settings.company_address || '123 Business Street';
    const _companyEmail = settings.company_email || 'support@example.com';
    const _companyPhone = settings.company_phone || '';
    const companyLogoUrl = settings.company_logo;

    // Look up user email from DB if not in header
    let effectiveEmail = userEmail;
    if (!effectiveEmail) {
      try {
        const { default: { PrismaClient } } = await import('@prisma/client');
        const prisma = new PrismaClient();
        const dbUser = await prisma.users.findFirst({ where: { name: userName }, select: { email: true } });
        if (dbUser?.email) effectiveEmail = dbUser.email;
        await prisma.$disconnect();
      } catch { /* ignore */ }
    }

    const doc = new PDFDocument({ margin: 50, size: 'A4' });

    let hasCustomFont = false;
    try {
      const fontPath = path.resolve(__dirname, '../../fonts/NotoSansSC-Regular.ttf');
      if (fs.existsSync(fontPath)) {
        doc.font(fontPath);
        hasCustomFont = true;
      } else {
        doc.font('Helvetica');
      }
    } catch {
      doc.font('Helvetica');
    }

    // --- FILENAME: DSPHERE-QUOTATION-{customer}-{quoteNumber}-{date} ---
    const currentDate = new Date().toISOString().split('T')[0];
    const sanitize = (str) => (str || 'unknown').replace(/[^a-zA-Z0-9\u4e00-\u9fa5\-_]/g, '-');
    const fnCustName = sanitize(quote.customerName);
    const fnQuoteNum = sanitize(quote.quoteNumber);

    const filename = `DSPHERE-QUOTATION-${fnCustName}-${fnQuoteNum}-${currentDate}.pdf`;
    const encodedFilename = encodeURIComponent(filename).replace(/['()]/g, escape).replace(/\*/g, '%2A');
    const asciiFilename = filename.replace(/[^\p{ASCII}]/gu, '_');

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodedFilename}`);

    doc.pipe(res);

    // --- LOGO + COMPANY NAME (inline) ---
    let logoBuffer = null;
    if (companyLogoUrl) {
      try {
        if (companyLogoUrl.startsWith('http')) {
          const logoResponse = await fetch(companyLogoUrl);
          if (logoResponse.ok) {
            const ab = await logoResponse.arrayBuffer();
            logoBuffer = Buffer.from(ab);
          }
        }
      } catch (e) {
        console.error("Failed to fetch logo for PDF", e.message);
      }
    }

    const companyY = 50;
    let companyNameX = 50;
    if (logoBuffer) {
      doc.image(logoBuffer, 50, companyY - 5, { height: 30 });
      companyNameX = 90;
    }
    doc.fontSize(14).text(companyName, companyNameX, companyY);

    const companyDetailY = companyY + 22;
    doc.fontSize(10);
    doc.text(userName, 50, companyDetailY);
    if (effectiveEmail) doc.text(effectiveEmail, 50);

    // --- TOP RIGHT: QUOTATION title, pay mode, deployment, unit type, quote number ---
    doc.fontSize(24).text(L.title, 0, 50, { align: 'right', width: 545 });

    const payModeDisplay = (quote.payMode === 'OneTime' ? 'One-Time Payment' : quote.payMode).toUpperCase();
    if (!hasCustomFont) doc.font('Helvetica-Bold');
    doc.fillColor('red');
    doc.fontSize(10).text(payModeDisplay, 0, 80, { align: 'right', width: 545, characterSpacing: 1 });

    doc.fillColor('black');
    if (!hasCustomFont) doc.font('Helvetica');
    let rightY = 95;
    doc.fontSize(10).text(`${L.deployment}: ${quote.deploymentType.toUpperCase()}`, 0, rightY, { align: 'right', width: 545, characterSpacing: 1 });
    rightY += 15;

    if (quote.unitCategory) {
      doc.text(`${L.unitType}: ${quote.unitCategory.toUpperCase()}`, 0, rightY, { align: 'right', width: 545, characterSpacing: 1 });
      rightY += 15;
    }

    doc.text(`${L.quoteNumber}: ${quote.quoteNumber}`, 0, rightY, { align: 'right', width: 545, characterSpacing: 1 });

    // --- INFO GRID ---
    const infoTop = 200;

    // Left: Bill To (customer name only)
    doc.fontSize(10).text(L.billTo, 50, infoTop);
    doc.fontSize(11).text(quote.customerName, 50, infoTop + 15);

    // Right: Details
    const rightColX = 350;
    const rightValX = 450;

    doc.fontSize(10).text(L.issueDate, rightColX, infoTop);
    doc.text(quote.issueDate, rightValX, infoTop, { align: 'right' });

    doc.text(L.validUntil, rightColX, infoTop + 15);
    doc.text(quote.validUntil, rightValX, infoTop + 15, { align: 'right' });

    const isCustomized = quote.quoteType === 'Customized';

    if (isCustomized) {
      doc.text(L.userQuantity, rightColX, infoTop + 30);
      doc.text(String(quote.userCount || '-'), rightValX, infoTop + 30, { align: 'right' });
    }

    // --- TABLE ---
    const tableTop = 310;
    const itemX = 50;
    const descX = 100;
    const descCol2X = 260;
    const qtyX = 325;
    const priceX = 375;
    const totalX = 455;

    doc.rect(itemX, tableTop - 5, 500, 20).fill('#f3f4f6');
    doc.fillColor('black');

    doc.fontSize(10);
    if (!hasCustomFont) doc.font('Helvetica-Bold');

    doc.text('#', itemX + 5, tableTop);

    if (isCustomized) {
      doc.text(L.featureName, descX, tableTop);
      doc.text(L.description, descCol2X, tableTop);
    } else {
      doc.text(L.description, descX, tableTop);
      doc.text(L.qty, qtyX, tableTop, { width: 40, align: 'center' });
      doc.text(L.unitPrice, priceX, tableTop, { width: 70, align: 'right' });
      doc.text(L.amount, totalX, tableTop, { width: 90, align: 'right' });
    }

    doc.moveTo(itemX, tableTop + 15).lineTo(550, tableTop + 15).strokeColor('#e5e7eb').stroke();

    let y = tableTop + 25;
    if (!hasCustomFont) doc.font('Helvetica');

    quote.items.forEach((item, index) => {
      doc.text(index + 1, itemX + 5, y);

      let rowHeight = 20;

      if (isCustomized) {
        const featureName = item.description || '';
        const description = '';

        doc.text(featureName, descX, y, { width: 150 });
        doc.text(description, descCol2X, y, { width: 280 });

        const h1 = doc.heightOfString(featureName, { width: 150 });
        const h2 = doc.heightOfString(description, { width: 280 });
        rowHeight = Math.max(20, h1 + 10, h2 + 10);
      } else {
        const texts = [];
        if (item.productFeature) texts.push(item.productFeature);
        if (item.description && item.description !== item.productFeature) texts.push(item.description);
        const itemDesc = texts.length > 0 ? texts.join('\n') : (item.description || '');

        doc.text(itemDesc, descX, y, { width: 215 });
        const h = doc.heightOfString(itemDesc, { width: 215 });
        rowHeight = Math.max(20, h + 10);

        doc.text(item.quantity, qtyX, y, { width: 40, align: 'center' });
        doc.text(`¥${item.unitPrice.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, priceX, y, { width: 70, align: 'right' });
        doc.text(`¥${item.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, totalX, y, { width: 90, align: 'right' });
      }

      y += rowHeight;
      doc.moveTo(itemX, y - 5).lineTo(550, y - 5).strokeColor('#f9fafb').stroke();
    });

    // Upgrade Unit Price
    if (quote.upgradeUnitPrice && quote.upgradeUnitPrice > 0) {
      y += 10;
      doc.rect(itemX, y, 500, 25).fill('#e0f2fe');
      doc.fillColor('#0369a1');

      if (!hasCustomFont) doc.font('Helvetica-Bold');
      doc.text(L.upgradeUnitPrice, itemX + 10, y + 8);

      if (!hasCustomFont) doc.font('Helvetica');
      doc.text(L.upgradeUnitPriceDesc, itemX + 180, y + 8, { oblique: true, size: 9 });

      if (!hasCustomFont) doc.font('Helvetica-Bold');
      doc.fontSize(11).text(`¥${quote.upgradeUnitPrice.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, totalX, y + 7, { width: 90, align: 'right' });

      doc.fillColor('black');
      if (!hasCustomFont) doc.font('Helvetica');
      y += 30;
    }

    // Totals
    let totalsTop = y + 20;

    if (quote.payMode === 'OneTime') {
      doc.fontSize(10);
      if (!hasCustomFont) doc.font('Helvetica-Bold');
      doc.text(L.paymentPlan, itemX, totalsTop);

      if (!hasCustomFont) doc.font('Helvetica');
      totalsTop += 15;

      const firstYearPrice = quote.totalAmount * oneTimeRules.firstYearMultiplier;
      const secondYearMaintenance = firstYearPrice * (oneTimeRules.secondYearMaintenance / 100);
      const planX = itemX + 20;

      doc.text(L.firstYearPrice, planX, totalsTop);
      doc.text(`¥${firstYearPrice.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, planX + 200, totalsTop, { align: 'right', width: 100 });
      totalsTop += 15;

      doc.text(L.secondYearMaint(oneTimeRules.secondYearMaintenance), planX, totalsTop);
      doc.text(`¥${secondYearMaintenance.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, planX + 200, totalsTop, { align: 'right', width: 100 });
      totalsTop += 25;
    }

    doc.moveTo(350, totalsTop - 10).lineTo(550, totalsTop - 10).strokeColor('#e5e7eb').stroke();

    if (!hasCustomFont) doc.font('Helvetica-Bold');
    doc.text(L.total, 350, totalsTop, { align: 'right', width: 100 });
    doc.fontSize(12).text(`¥${quote.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, 460, totalsTop - 2, { align: 'right', width: 90 });

    // Notes / Terms
    const notesTop = totalsTop + 50;
    doc.fontSize(10).text(L.termsTitle, 50, notesTop);

    if (!hasCustomFont) doc.font('Helvetica');
    doc.fontSize(9).text(quote.notes || L.defaultTerms, 50, notesTop + 15, { width: 500 });

    // Signature
    const sigTop = notesTop + 100;
    doc.moveTo(50, sigTop).lineTo(250, sigTop).strokeColor('black').stroke();
    doc.text(L.authorizedSignature, 50, sigTop + 10);

    doc.moveTo(350, sigTop).lineTo(550, sigTop).stroke();
    doc.text(`${L.date} ${new Date().toISOString().split('T')[0]}`, 350, sigTop + 10);

    doc.end();

  } catch (error) {
    if (error.message === 'Unauthorized') {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    console.error("PDF Generation Error:", error);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to generate PDF', details: error.message });
    }
  }
};
