import { db, logAudit } from './db';

export interface WhatsAppDeliveryRow {
  id: number;
  sale_id: number;
  receipt_no: string;
  recipient_phone: string;
  message_mode: string;
  message_preview: string;
  status: 'pending' | 'successful' | 'failed';
  provider_message_id: string;
  provider_status_detail: string;
  error_message: string;
  attempt_count: number;
  sent_by: string;
  created_at: string;
  updated_at: string;
  confirmed_at: string;
}

export function getWhatsAppConfig() {
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const apiVersion = (process.env.WHATSAPP_API_VERSION || 'v21.0').trim();
  const templateName = (process.env.WHATSAPP_TEMPLATE_NAME || '').trim();
  const templateLang = (process.env.WHATSAPP_TEMPLATE_LANG || 'en_US').trim();
  const requestedMode = (process.env.WHATSAPP_MESSAGE_MODE || '').trim().toLowerCase();
  const verifyToken = (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim();

  // Official WhatsApp Business Platform uses templates for business-initiated messages,
  // or session text messages when replying inside an active 24h customer window.
  const messageMode: 'template' | 'text' =
    requestedMode === 'text' ? 'text' : templateName ? 'template' : 'text';

  return {
    configured: Boolean(accessToken && phoneNumberId),
    accessToken,
    phoneNumberId,
    apiVersion,
    templateName,
    templateLang,
    messageMode,
    webhookConfigured: Boolean(verifyToken),
    verifyToken,
  };
}

export function getPublicWhatsAppStatus() {
  const cfg = getWhatsAppConfig();
  return {
    configured: cfg.configured,
    apiVersion: cfg.apiVersion,
    messageMode: cfg.messageMode,
    templateName: cfg.templateName || null,
    webhookConfigured: cfg.webhookConfigured,
  };
}

export function normalizeWhatsAppPhone(raw: string): string {
  const cleaned = raw.replace(/[^\d]/g, '');
  if (cleaned.length < 8 || cleaned.length > 15) {
    throw new Error('Enter a valid phone number with country code (8 to 15 digits, e.g. 919876543210).');
  }
  return cleaned;
}

export function buildReceiptMessageBody(saleId: number): {
  receiptNo: string;
  totalFormatted: string;
  saleDate: string;
  shopName: string;
  bodyText: string;
} {
  const settings = db.prepare('SELECT * FROM settings WHERE id = 1').get() as {
    shop_name: string;
    country_region: string;
    currency_symbol: string;
    currency_code: string;
    tax_label: string;
    receipt_footer: string;
  };

  const sale = db
    .prepare(
      `SELECT s.*, COALESCE(c.name, 'Walk-in Customer') as customer_name
       FROM sales s
       LEFT JOIN customers c ON c.id = s.customer_id
       WHERE s.id = ?`
    )
    .get(saleId) as
    | {
        id: number;
        receipt_no: string;
        sale_date: string;
        customer_name: string;
        subtotal: number;
        discount_amount: number;
        tax_amount: number;
        total_amount: number;
        paid_amount: number;
        balance_due: number;
        payment_method: string;
      }
    | undefined;

  if (!sale) {
    throw new Error('Sale not found.');
  }

  const items = db
    .prepare(
      `SELECT si.quantity, si.unit_price, si.line_total, p.name as product_name, p.unit,
              b.batch_number, b.manufacturer, b.mfg_date, b.expiry_date
       FROM sale_items si
       JOIN products p ON p.id = si.product_id
       LEFT JOIN batches b ON b.id = si.batch_id
       WHERE si.sale_id = ?`
    )
    .all(saleId) as Array<{
    quantity: number;
    unit_price: number;
    line_total: number;
    product_name: string;
    unit: string;
    batch_number: string | null;
    manufacturer: string | null;
    mfg_date: string | null;
    expiry_date: string | null;
  }>;

  const sym = settings.currency_symbol === '[CURRENCY]' ? `${settings.currency_code} ` : settings.currency_symbol;
  const fmt = (n: number) => `${sym}${Number(n).toFixed(2)}`;

  const itemLines = items.map((it, idx) => {
    const lot = it.batch_number ? it.batch_number : 'Not entered';
    const mfg = it.manufacturer ? it.manufacturer : 'Not entered';
    const exp = it.expiry_date ? it.expiry_date : 'Not entered';
    return `${idx + 1}. ${it.product_name} — ${it.quantity} ${it.unit} x ${fmt(it.unit_price)} = ${fmt(it.line_total)} (Lot: ${lot}, Mfg: ${mfg}, Exp: ${exp})`;
  });

  const lines = [
    `${settings.shop_name} — Digital Receipt`,
    `Receipt #: ${sale.receipt_no}`,
    `Date: ${sale.sale_date}`,
    `Customer: ${sale.customer_name}`,
    '',
    ...itemLines,
    '',
    `Subtotal: ${fmt(sale.subtotal)}`,
    `${settings.tax_label}: ${fmt(sale.tax_amount)}`,
    ...(sale.discount_amount > 0 ? [`Discount: -${fmt(sale.discount_amount)}`] : []),
    `Total: ${fmt(sale.total_amount)}`,
    `Paid (${sale.payment_method}): ${fmt(sale.paid_amount)}`,
    ...(sale.balance_due > 0.005 ? [`Balance Due: ${fmt(sale.balance_due)}`] : []),
    '',
    settings.receipt_footer,
  ];

  return {
    receiptNo: sale.receipt_no,
    totalFormatted: fmt(sale.total_amount),
    saleDate: sale.sale_date,
    shopName: settings.shop_name,
    bodyText: lines.join('\n'),
  };
}

export async function sendWhatsAppReceipt(options: {
  saleId: number;
  rawPhone: string;
  userId: number;
  username: string;
  retryDeliveryId?: number;
}): Promise<{ delivery: WhatsAppDeliveryRow; needsSetup: boolean }> {
  const phone = normalizeWhatsAppPhone(options.rawPhone);
  const receipt = buildReceiptMessageBody(options.saleId);
  const cfg = getWhatsAppConfig();

  let deliveryId: number;
  if (options.retryDeliveryId) {
    const existing = db
      .prepare('SELECT id, attempt_count FROM whatsapp_deliveries WHERE id = ? AND sale_id = ?')
      .get(options.retryDeliveryId, options.saleId) as { id: number; attempt_count: number } | undefined;
    if (!existing) {
      throw new Error('Original WhatsApp delivery record not found for retry.');
    }
    db.prepare(
      `UPDATE whatsapp_deliveries
       SET recipient_phone = ?, message_mode = ?, message_preview = ?, status = 'pending',
           error_message = '', attempt_count = attempt_count + 1, sent_by = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(phone, cfg.messageMode, receipt.bodyText, options.username, existing.id);
    deliveryId = existing.id;
  } else {
    deliveryId = db
      .prepare(
        `INSERT INTO whatsapp_deliveries (sale_id, receipt_no, recipient_phone, message_mode, message_preview, status, sent_by)
         VALUES (?, ?, ?, ?, ?, 'pending', ?)`
      )
      .run(options.saleId, receipt.receiptNo, phone, cfg.messageMode, receipt.bodyText, options.username)
      .lastInsertRowid as number;
  }

  if (!cfg.configured) {
    const errMsg =
      'WhatsApp delivery needs setup on the server (set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID). Receipt was saved locally.';
    db.prepare(
      `UPDATE whatsapp_deliveries SET status = 'failed', error_message = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(errMsg, deliveryId);

    logAudit(options.userId, options.username, 'whatsapp_send_unconfigured', 'whatsapp_delivery', deliveryId, {
      saleId: options.saleId,
      phone,
    });

    const row = db.prepare('SELECT * FROM whatsapp_deliveries WHERE id = ?').get(deliveryId) as unknown as WhatsAppDeliveryRow;
    return { delivery: row, needsSetup: true };
  }

  const endpoint = `https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`;

  const payload =
    cfg.messageMode === 'template' && cfg.templateName
      ? {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: phone,
          type: 'template',
          template: {
            name: cfg.templateName,
            language: { code: cfg.templateLang },
            components: [
              {
                type: 'body',
                parameters: [
                  { type: 'text', text: receipt.shopName },
                  { type: 'text', text: receipt.receiptNo },
                  { type: 'text', text: receipt.totalFormatted },
                  { type: 'text', text: receipt.saleDate },
                ],
              },
            ],
          },
        }
      : {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: phone,
          type: 'text',
          text: {
            preview_url: false,
            body: receipt.bodyText,
          },
        };

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const json = (await response.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string; message_status?: string }>;
      error?: { message?: string; code?: number; error_subcode?: number };
    };

    const messageId = json?.messages?.[0]?.id;
    if (response.ok && messageId) {
      const statusDetail = json.messages?.[0]?.message_status || 'accepted';
      db.prepare(
        `UPDATE whatsapp_deliveries
         SET status = 'successful', provider_message_id = ?, provider_status_detail = ?,
             error_message = '', confirmed_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ?`
      ).run(messageId, statusDetail, deliveryId);

      logAudit(options.userId, options.username, 'whatsapp_send_success', 'whatsapp_delivery', deliveryId, {
        saleId: options.saleId,
        phone,
        messageId,
      });
    } else {
      const errorMsg =
        json?.error?.message || `WhatsApp Cloud API returned HTTP ${response.status} without a message ID.`;
      db.prepare(
        `UPDATE whatsapp_deliveries
         SET status = 'failed', error_message = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(errorMsg, deliveryId);

      logAudit(options.userId, options.username, 'whatsapp_send_failed', 'whatsapp_delivery', deliveryId, {
        saleId: options.saleId,
        phone,
        errorMsg,
      });
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : 'Network error calling WhatsApp Cloud API.';
    db.prepare(
      `UPDATE whatsapp_deliveries
       SET status = 'failed', error_message = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(errorMsg, deliveryId);

    logAudit(options.userId, options.username, 'whatsapp_send_error', 'whatsapp_delivery', deliveryId, {
      saleId: options.saleId,
      phone,
      errorMsg,
    });
  }

  const row = db.prepare('SELECT * FROM whatsapp_deliveries WHERE id = ?').get(deliveryId) as unknown as WhatsAppDeliveryRow;
  return { delivery: row, needsSetup: false };
}

