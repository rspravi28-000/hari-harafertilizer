import { jsPDF } from 'jspdf';
import { formatMoney } from './api';
import type { Sale, SaleItem, ShopSettings } from './types';

export function downloadReceiptPdf(sale: Sale, items: SaleItem[], settings: ShopSettings): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 44;

  const lineBreak = (space = 16) => {
    y += space;
    if (y > 760) {
      doc.addPage();
      y = 44;
    }
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(settings.shop_name, pageWidth / 2, y, { align: 'center' });
  lineBreak(16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(settings.address || settings.country_region, pageWidth / 2, y, { align: 'center' });
  lineBreak(14);
  if (settings.gstin) {
    doc.text(`GSTIN: ${settings.gstin}`, pageWidth / 2, y, { align: 'center' });
    lineBreak(14);
  }
  lineBreak(4);

  doc.setDrawColor(180);
  doc.line(40, y, pageWidth - 40, y);
  lineBreak(18);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`Receipt #: ${sale.receipt_no}`, 40, y);
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${sale.sale_date}`, pageWidth - 40, y, { align: 'right' });
  lineBreak(15);

  doc.text(`Customer: ${sale.customer_name || 'Walk-in Customer'}${sale.customer_phone ? ` (${sale.customer_phone})` : ''}`, 40, y);
  doc.text(`Cashier: ${sale.created_by}`, pageWidth - 40, y, { align: 'right' });
  lineBreak(18);

  doc.line(40, y, pageWidth - 40, y);
  lineBreak(16);

  // Table header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Product & Batch Details', 40, y);
  doc.text('Qty', 340, y, { align: 'right' });
  doc.text('Unit Price', 440, y, { align: 'right' });
  doc.text('Line Total', pageWidth - 40, y, { align: 'right' });
  lineBreak(8);
  doc.line(40, y, pageWidth - 40, y);
  lineBreak(14);

  for (const it of items) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(`${it.product_name} (${it.npk_grade || it.sku})`, 40, y);
    doc.setFont('helvetica', 'normal');
    doc.text(`${it.quantity} ${it.unit}`, 340, y, { align: 'right' });
    doc.text(formatMoney(it.unit_price, settings), 440, y, { align: 'right' });
    doc.text(formatMoney(it.line_total, settings), pageWidth - 40, y, { align: 'right' });
    lineBreak(13);

    const lot = it.batch_number ? it.batch_number : '[Not entered]';
    const mfr = it.batch_manufacturer ? it.batch_manufacturer : '[Not entered]';
    const mfg = it.mfg_date ? it.mfg_date : '[Not entered]';
    const exp = it.expiry_date ? it.expiry_date : '[Not entered]';
    doc.setFontSize(8.5);
    doc.setTextColor(80);
    doc.text(`Lot: ${lot}  |  Mfr: ${mfr}  |  Mfg: ${mfg}  |  Exp: ${exp}`, 48, y);
    doc.setTextColor(0);
    lineBreak(16);
  }

  doc.line(40, y, pageWidth - 40, y);
  lineBreak(18);

  doc.setFontSize(10);
  doc.text(`Subtotal: ${formatMoney(sale.subtotal, settings)}`, pageWidth - 40, y, { align: 'right' });
  lineBreak(14);
  doc.text(`${settings.tax_label}: ${formatMoney(sale.tax_amount, settings)}`, pageWidth - 40, y, { align: 'right' });
  lineBreak(14);
  if (sale.discount_amount > 0) {
    doc.text(`Discount: -${formatMoney(sale.discount_amount, settings)}`, pageWidth - 40, y, { align: 'right' });
    lineBreak(14);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`Total: ${formatMoney(sale.total_amount, settings)}`, pageWidth - 40, y, { align: 'right' });
  lineBreak(16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Paid (${sale.payment_method}): ${formatMoney(sale.paid_amount, settings)}`, pageWidth - 40, y, {
    align: 'right',
  });
  lineBreak(14);

  if (sale.balance_due > 0.005) {
    doc.setFont('helvetica', 'bold');
    doc.text(`Balance Due: ${formatMoney(sale.balance_due, settings)}`, pageWidth - 40, y, { align: 'right' });
    lineBreak(16);
  }

  if (sale.notes) {
    lineBreak(8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Note: ${sale.notes}`, 40, y);
    lineBreak(14);
  }

  lineBreak(16);
  doc.setFontSize(8.5);
  doc.setTextColor(90);
  doc.text(settings.receipt_footer, pageWidth / 2, y, { align: 'center' });

  doc.save(`Receipt-${sale.receipt_no}.pdf`);
}

