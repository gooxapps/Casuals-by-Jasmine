import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import type { WebsiteSettings } from '../../src/types/store.ts';

export interface InvoiceLineItem {
  description: string;
  variant?: string;
  sku?: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
}

export interface InvoicePdfData {
  invoice_number: string;
  reference: string;
  issued_at: string;
  due_date?: string;
  source: 'order' | 'custom';
  channel?: string;
  payment_method?: string;
  payment_status: string;
  order_status?: string;
  currency: string;
  customer_name: string;
  customer_email?: string;
  customer_phone?: string;
  address_line?: string;
  city?: string;
  province_state?: string;
  country?: string;
  postal_code?: string;
  shipping_method_name?: string;
  notes?: string;
  subtotal_cents: number;
  shipping_cents: number;
  tax_cents: number;
  total_cents: number;
  items: InvoiceLineItem[];
  includePii?: boolean;
}

function formatCad(cents: number): string {
  const amt = (Number(cents || 0) / 100).toFixed(2);
  return `CAD $${amt}`;
}

function formatDateDisplay(raw: string): string {
  if (!raw) return new Date().toLocaleDateString('en-CA', { dateStyle: 'medium' });
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
}

function resolveLocalLogoPath(logoUrl?: string): string | null {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const rootDirs = [
    path.resolve(process.cwd(), 'public'),
    path.resolve(currentDir, '../../public'),
    path.resolve(process.cwd(), 'dist'),
  ];
  const candidates: string[] = [];

  for (const baseDir of rootDirs) {
    if (logoUrl && logoUrl.startsWith('/') && !logoUrl.startsWith('//')) {
      const cleanRel = logoUrl.split('?')[0].replace(/^\/+/, '');
      const candidate = path.resolve(baseDir, cleanRel);
      if (candidate.startsWith(baseDir + path.sep)) {
        candidates.push(candidate);
      }
    }
    const defaultCrest = path.resolve(baseDir, 'assets', 'aistudio', 'image_55b8d6d3.png');
    if (defaultCrest.startsWith(baseDir + path.sep)) {
      candidates.push(defaultCrest);
    }
  }

  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath).toLowerCase();
        if (ext === '.png' || ext === '.jpg' || ext === '.jpeg') {
          return filePath;
        }
      }
    } catch {
      // ignore missing/unreadable candidate
    }
  }
  return null;
}

export async function renderInvoicePdfBuffer(
  invoice: InvoicePdfData,
  settings: WebsiteSettings
): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'LETTER', margin: 48, info: { Title: `Invoice ${invoice.invoice_number}` } });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const primary = '#D4145A';
      const ink = '#111111';
      const muted = '#555555';
      const border = '#E5E7EB';
      const softPink = '#FFF1F6';
      const pageWidth = doc.page.width;
      const contentWidth = pageWidth - 96;

      // Top CBJ Pink Accent Bar
      doc.rect(0, 0, pageWidth, 10).fill(primary);

      // Header: Brand Crest + Store Details (Left) | INVOICE Title + Metadata (Right)
      const logoPath = resolveLocalLogoPath(settings.logo_url);
      let brandX = 48;
      if (logoPath) {
        try {
          doc.image(logoPath, 48, 30, { fit: [54, 54] });
          brandX = 112;
        } catch {
          brandX = 48;
        }
      }

      doc
        .fillColor(ink)
        .font('Helvetica-Bold')
        .fontSize(17)
        .text(settings.store_name || 'Casuals by Jasmine', brandX, 32);

      doc
        .fillColor(primary)
        .font('Helvetica-Oblique')
        .fontSize(9.5)
        .text(settings.tagline || 'Elegance. Confidence. Comfort.', brandX, 53);

      const contactParts = [
        settings.business_address || 'Canada',
        settings.contact_email,
        settings.contact_phone,
      ].filter(Boolean);
      doc
        .fillColor(muted)
        .font('Helvetica')
        .fontSize(8.5)
        .text(contactParts.join(' · '), brandX, 68, { width: 250 });

      // Right-aligned Invoice Header Block
      doc
        .fillColor(primary)
        .font('Helvetica-Bold')
        .fontSize(22)
        .text('INVOICE', 360, 28, { width: 204, align: 'right' });

      doc
        .fillColor(ink)
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text(`Invoice No: ${invoice.invoice_number}`, 360, 56, { width: 204, align: 'right' });

      doc
        .fillColor(muted)
        .font('Helvetica')
        .fontSize(8.5)
        .text(`Reference: ${invoice.reference}`, 360, 70, { width: 204, align: 'right' })
        .text(`Issued: ${formatDateDisplay(invoice.issued_at)}`, 360, 82, { width: 204, align: 'right' });

      if (invoice.due_date) {
        doc.text(`Due Date: ${formatDateDisplay(invoice.due_date)}`, 360, 94, { width: 204, align: 'right' });
      }

      // Divider
      const metaStartY = 118;
      doc.moveTo(48, metaStartY).lineTo(pageWidth - 48, metaStartY).strokeColor(border).lineWidth(1).stroke();

      // Bill To & Payment Status Cards
      const showPii = invoice.includePii !== false;
      const boxY = metaStartY + 14;
      doc.roundedRect(48, boxY, 270, 86, 6).fillAndStroke('#FAFAFA', border);
      doc.roundedRect(330, boxY, 234, 86, 6).fillAndStroke(softPink, '#F5C2D4');

      doc
        .fillColor(primary)
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('BILLED TO', 60, boxY + 10);

      doc
        .fillColor(ink)
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .text(invoice.customer_name || 'Valued Customer', 60, boxY + 24, { width: 246 });

      const addressLines: string[] = [];
      if (showPii && invoice.customer_email) addressLines.push(invoice.customer_email);
      if (showPii && invoice.customer_phone) addressLines.push(invoice.customer_phone);
      const locationStr = [
        showPii ? invoice.address_line : '',
        invoice.city,
        invoice.province_state,
        invoice.country,
        showPii ? invoice.postal_code : '',
      ]
        .filter(Boolean)
        .join(', ');
      if (locationStr) addressLines.push(locationStr);

      doc
        .fillColor(muted)
        .font('Helvetica')
        .fontSize(8.5)
        .text(addressLines.join('\n') || 'Canada / USA Delivery', 60, boxY + 40, { width: 246 });

      doc
        .fillColor(primary)
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('PAYMENT & ORDER SUMMARY', 342, boxY + 10);

      const statusRows = [
        ['Payment Status:', invoice.payment_status || 'Pending'],
        ['Order Status:', invoice.order_status || (invoice.payment_status === 'Successful' ? 'Paid' : 'Open')],
        ['Channel:', (invoice.channel || invoice.source || 'store').toUpperCase()],
        ['Currency:', invoice.currency || 'CAD'],
      ];
      let srY = boxY + 26;
      for (const [label, val] of statusRows) {
        doc.fillColor(muted).font('Helvetica').fontSize(8.5).text(label, 342, srY, { width: 95 });
        doc.fillColor(ink).font('Helvetica-Bold').fontSize(8.5).text(val, 438, srY, { width: 114, align: 'right' });
        srY += 13;
      }

      // Line Items Table Header
      let tableY = boxY + 106;
      const drawTableHeader = (y: number) => {
        doc.roundedRect(48, y, contentWidth, 24, 4).fill(ink);
        doc
          .fillColor('#FFFFFF')
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .text('ITEM', 58, y + 7, { width: 220 })
          .text('SIZE / COLOUR', 280, y + 7, { width: 105 })
          .text('QTY', 388, y + 7, { width: 35, align: 'center' })
          .text('UNIT PRICE', 428, y + 7, { width: 65, align: 'right' })
          .text('TOTAL', 498, y + 7, { width: 58, align: 'right' });
      };

      drawTableHeader(tableY);
      tableY += 30;

      // Table Rows
      for (let i = 0; i < invoice.items.length; i++) {
        const item = invoice.items[i];
        const descHeight = doc.heightOfString(item.description || 'Garment', { width: 215 });
        const rowHeight = Math.max(24, descHeight + 12);

        if (tableY + rowHeight > doc.page.height - 170) {
          doc.addPage();
          tableY = 48;
          drawTableHeader(tableY);
          tableY += 30;
        }

        if (i % 2 === 1) {
          doc.rect(48, tableY - 4, contentWidth, rowHeight).fill('#FAFAFA');
        }

        doc
          .fillColor(ink)
          .font('Helvetica-Bold')
          .fontSize(9)
          .text(item.description || 'CBJ Garment', 58, tableY, { width: 215 });

        doc
          .fillColor(muted)
          .font('Helvetica')
          .fontSize(8.5)
          .text(item.variant || 'Standard', 280, tableY, { width: 105 })
          .text(String(item.quantity || 1), 388, tableY, { width: 35, align: 'center' })
          .text(formatCad(item.unit_price_cents), 428, tableY, { width: 65, align: 'right' });

        doc
          .fillColor(ink)
          .font('Helvetica-Bold')
          .fontSize(9)
          .text(formatCad(item.line_total_cents), 498, tableY, { width: 58, align: 'right' });

        doc
          .moveTo(48, tableY + rowHeight - 4)
          .lineTo(pageWidth - 48, tableY + rowHeight - 4)
          .strokeColor(border)
          .lineWidth(0.5)
          .stroke();

        tableY += rowHeight;
      }

      // Totals Section
      if (tableY + 135 > doc.page.height - 48) {
        doc.addPage();
        tableY = 48;
      }

      const summaryY = tableY + 14;

      if (invoice.notes) {
        doc
          .fillColor(primary)
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .text('NOTES', 48, summaryY);
        doc
          .fillColor(muted)
          .font('Helvetica')
          .fontSize(8.5)
          .text(invoice.notes, 48, summaryY + 14, { width: 270 });
      }

      const totalsX = 350;
      const totalsW = 214;
      const drawTotalLine = (label: string, val: string, y: number, bold = false) => {
        doc
          .fillColor(bold ? ink : muted)
          .font(bold ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(9.5)
          .text(label, totalsX, y, { width: 115 });
        doc
          .fillColor(ink)
          .font(bold ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(9.5)
          .text(val, totalsX + 115, y, { width: 99, align: 'right' });
      };

      drawTotalLine('Subtotal', formatCad(invoice.subtotal_cents), summaryY);
      drawTotalLine(
        invoice.shipping_method_name ? `Shipping (${invoice.shipping_method_name})` : 'Shipping',
        formatCad(invoice.shipping_cents),
        summaryY + 18
      );
      drawTotalLine('Tax', formatCad(invoice.tax_cents), summaryY + 36);

      // Highlighted Total Bar
      doc.roundedRect(totalsX - 6, summaryY + 56, totalsW + 6, 30, 5).fill(primary);
      doc
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(11)
        .text('Total Due / Paid', totalsX + 4, summaryY + 65, { width: 110 });
      doc
        .fontSize(11.5)
        .text(formatCad(invoice.total_cents), totalsX + 114, summaryY + 65, { width: 92, align: 'right' });

      // Footer Thank You Banner
      const footerY = doc.page.height - 76;
      doc.moveTo(48, footerY).lineTo(pageWidth - 48, footerY).strokeColor(border).lineWidth(1).stroke();
      doc
        .fillColor(primary)
        .font('Helvetica-Bold')
        .fontSize(10)
        .text('Thank you for shopping with Casuals by Jasmine!', 48, footerY + 12, {
          width: contentWidth,
          align: 'center',
        });
      doc
        .fillColor(muted)
        .font('Helvetica')
        .fontSize(8)
        .text(
          `${settings.store_name || 'Casuals by Jasmine (CBJ)'} · ${settings.tagline || 'Elegance. Confidence. Comfort.'} · Official CAD Tax Invoice`,
          48,
          footerY + 28,
          { width: contentWidth, align: 'center' }
        );

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
