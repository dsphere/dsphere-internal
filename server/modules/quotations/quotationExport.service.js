import PDFDocument from 'pdfkit';
import prisma from '../../utils/prisma.js';

/**
 * Load quotation with all data needed for export.
 */
export async function getQuotationForExport(id, tenantId = null) {
  const numId = Number(id);
  const q = await prisma.quotations.findFirst({
    where: {
      id: numId,
      ...(tenantId ? { tenant_id: tenantId } : {}),
    },
    include: {
      quotation_lines: { orderBy: { sort_order: 'asc' } },
      quotation_function_selections: true,
      quotation_templates: true,
      quotation_delivery_modes: true,
      customers: { select: { id: true, company_name: true, short_name: true } }
    }
  });
  return q;
}

/**
 * Generate PDF buffer for a quotation. Returns { buffer, filename }.
 */
export async function exportQuotationToPdf(quotationId, tenantId = null) {
  const q = await getQuotationForExport(quotationId, tenantId);
  if (!q) return null;
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50 });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve({ buffer: Buffer.concat(chunks), filename: `quotation-${q.id}.pdf` }));
    doc.on('error', reject);

    doc.fontSize(18).text('Quotation', { align: 'center' });
    doc.moveDown();
    doc.fontSize(10);
    doc.text(`Quotation #${q.id}`);
    doc.text(`Customer: ${q.customers?.company_name ?? q.customers?.short_name ?? '-'}`);
    doc.text(`Delivery: ${q.quotation_delivery_modes?.name ?? '-'}`);
    doc.text(`Template: ${q.quotation_templates?.name ?? '-'}`);
    doc.text(`Status: ${q.status}`);
    doc.moveDown();

    doc.text('Lines:', { continued: false });
    doc.moveDown(0.5);
    const lineHeaders = ['Item', 'Quantity', 'Unit Price', 'Line Total'];
    doc.text(lineHeaders.join(' | '));
    doc.moveDown(0.3);
    for (const line of q.quotation_lines) {
      const qty = String(line.quantity ?? 0);
      const up = String(line.unit_price ?? 0);
      const total = String(line.line_total ?? 0);
      doc.text(`${line.id} | ${qty} | ${up} | ${total}`);
    }
    doc.moveDown();
    doc.text(`Total (before discount): ${q.total_before_discount ?? 0}`);
    doc.text(`Total discount rate: ${q.total_discount_rate ?? 1}`);
    doc.text(`Total amount: ${q.total_amount ?? 0}`);
    doc.end();
  });
}
