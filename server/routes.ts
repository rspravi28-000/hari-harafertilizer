import crypto from 'node:crypto';
import { Router } from 'express';
import { db, hashPassword, logAudit, runInTransaction, verifyPassword } from './db';
import {
  AuthenticatedRequest,
  createSession,
  destroySession,
  getUserFromRequest,
  requireAuth,
  requireOwner,
} from './auth';
import { getPublicWhatsAppStatus, getWhatsAppConfig, sendWhatsAppReceipt } from './whatsapp';

export const apiRouter = Router();

function roundMoney(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

interface SettingsDbRow {
  id: number;
  shop_name: string;
  country_region: string;
  address: string;
  gstin: string;
  plus_code: string;
  latitude: number;
  longitude: number;
  currency_code: string;
  currency_symbol: string;
  tax_mode: 'configure_later' | 'exclusive' | 'inclusive' | 'exempt';
  tax_label: string;
  default_tax_rate: number;
  units_json: string;
  payment_methods_json: string;
  expense_categories_json: string;
  receipt_footer: string;
  setup_completed: number;
  updated_by: string | null;
  updated_at: string;
}

function getSettingsRow() {
  const row = db.prepare('SELECT * FROM settings WHERE id = 1').get() as unknown as SettingsDbRow;
  return {
    ...row,
    units: JSON.parse(row.units_json || '[]') as string[],
    payment_methods: JSON.parse(row.payment_methods_json || '[]') as string[],
    expense_categories: JSON.parse(row.expense_categories_json || '[]') as string[],
    setup_completed: Boolean(row.setup_completed),
  };
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function handleError(res: any, err: unknown) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  const message = err instanceof Error ? err.message : 'Internal server error';
  if (message.includes('UNIQUE constraint failed')) {
    return res.status(409).json({ error: 'A record with that unique identifier (e.g. SKU, username, or batch) already exists.' });
  }
  return res.status(500).json({ error: message });
}

// ==========================================
// AUTHENTICATION
// ==========================================
apiRouter.get('/auth/me', (req, res) => {
  const user = getUserFromRequest(req);
  const settings = getSettingsRow();
  res.json({
    user,
    shop: {
      shop_name: settings.shop_name,
      country_region: settings.country_region,
      currency_code: settings.currency_code,
      currency_symbol: settings.currency_symbol,
      tax_mode: settings.tax_mode,
      setup_completed: settings.setup_completed,
    },
    settings: user ? settings : null,
    whatsapp: user ? getPublicWhatsAppStatus() : null,
  });
});

// ==========================================
// PUBLIC WHATSAPP CLOUD API WEBHOOKS
// ==========================================
apiRouter.get('/webhooks/whatsapp', (req, res) => {
  const cfg = getWhatsAppConfig();
  const mode = String(req.query['hub.mode'] || '');
  const token = String(req.query['hub.verify_token'] || '');
  const challenge = String(req.query['hub.challenge'] || '');

  if (mode === 'subscribe' && cfg.verifyToken && token.length === cfg.verifyToken.length) {
    const valid = crypto.timingSafeEqual(Buffer.from(token), Buffer.from(cfg.verifyToken));
    if (valid) {
      res.status(200).send(challenge);
      return;
    }
  }
  res.status(403).send('Forbidden');
});

apiRouter.post('/webhooks/whatsapp', (req, res) => {
  try {
    const entries = Array.isArray(req.body?.entry) ? req.body.entry : [];
    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const statuses = Array.isArray(change?.value?.statuses) ? change.value.statuses : [];
        for (const st of statuses) {
          const wamid = String(st?.id || '');
          const statusVal = String(st?.status || '');
          if (!wamid || !statusVal) continue;
          if (statusVal === 'failed') {
            const errText = st?.errors?.[0]?.title || st?.errors?.[0]?.message || 'Delivery failed via WhatsApp webhook';
            db.prepare(
              `UPDATE whatsapp_deliveries
               SET status = 'failed', provider_status_detail = ?, error_message = ?, updated_at = datetime('now')
               WHERE provider_message_id = ?`
            ).run(statusVal, errText, wamid);
          } else {
            db.prepare(
              `UPDATE whatsapp_deliveries
               SET status = 'successful', provider_status_detail = ?, updated_at = datetime('now')
               WHERE provider_message_id = ?`
            ).run(statusVal, wamid);
          }
        }
      }
    }
  } catch {
    // Always acknowledge webhook receipt cleanly
  }
  res.sendStatus(200);
});

apiRouter.post('/auth/login', (req, res) => {
  try {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      throw new HttpError(400, 'Username and password are required.');
    }

    const userRow = db
      .prepare('SELECT id, username, full_name, role, password_hash, active FROM users WHERE username = ?')
      .get(username.trim()) as
      | { id: number; username: string; full_name: string; role: 'owner' | 'staff'; password_hash: string; active: number }
      | undefined;

    if (!userRow || !userRow.active || !verifyPassword(password, userRow.password_hash)) {
      throw new HttpError(401, 'Invalid username or password.');
    }

    createSession(userRow.id, res);
    logAudit(userRow.id, userRow.username, 'login', 'user', userRow.id, { role: userRow.role });

    res.json({
      user: {
        id: userRow.id,
        username: userRow.username,
        full_name: userRow.full_name,
        role: userRow.role,
      },
      settings: getSettingsRow(),
    });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/auth/logout', (req, res) => {
  const user = getUserFromRequest(req);
  if (user) {
    logAudit(user.id, user.username, 'logout', 'user', user.id);
  }
  destroySession(req, res);
  res.json({ ok: true });
});

apiRouter.post('/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const { currentPassword, newPassword } = req.body ?? {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 6) {
      throw new HttpError(400, 'Current password and a new password (min 6 characters) are required.');
    }
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as { password_hash: string };
    if (!verifyPassword(currentPassword, row.password_hash)) {
      throw new HttpError(400, 'Current password is incorrect.');
    }
    db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(
      hashPassword(newPassword),
      req.user!.id
    );
    logAudit(req.user!.id, req.user!.username, 'change_own_password', 'user', req.user!.id);
    res.json({ ok: true });
  } catch (err) {
    handleError(res, err);
  }
});

// Protect all remaining endpoints
apiRouter.use(requireAuth);

// ==========================================
// DASHBOARD
// ==========================================
apiRouter.get('/dashboard', (_req, res) => {
  try {
    const today = new Date().toISOString().slice(0, 10);

    const todaySales = db
      .prepare(
        `SELECT COUNT(*) as count,
                COALESCE(SUM(total_amount), 0) as total_amount,
                COALESCE(SUM(paid_amount), 0) as paid_amount,
                COALESCE(SUM(balance_due), 0) as credit_due
         FROM sales
         WHERE sale_date = ?`
      )
      .get(today);

    const todayExpenses = db
      .prepare(`SELECT COALESCE(SUM(amount), 0) as total FROM expenses WHERE expense_date = ?`)
      .get(today) as { total: number };

    const lowStock = db
      .prepare(
        `SELECT id, name, sku, category, npk_grade, stock_qty, reorder_level, unit
         FROM products
         WHERE active = 1 AND stock_qty <= reorder_level
         ORDER BY (stock_qty - reorder_level) ASC, name ASC`
      )
      .all();

    const expiringBatches = db
      .prepare(
        `SELECT b.id, b.batch_number, b.remaining_qty, b.expiry_date, p.name as product_name, p.unit
         FROM batches b
         JOIN products p ON p.id = b.product_id
         WHERE b.remaining_qty > 0 AND b.expiry_date != '' AND b.expiry_date <= date('now', '+90 days')
         ORDER BY b.expiry_date ASC
         LIMIT 10`
      )
      .all();

    const recentPurchases = db
      .prepare(
        `SELECT pu.id, pu.invoice_no, pu.purchase_date, pu.total_amount, s.name as supplier_name, pu.created_by
         FROM purchases pu
         LEFT JOIN suppliers s ON s.id = pu.supplier_id
         ORDER BY pu.purchase_date DESC, pu.id DESC
         LIMIT 6`
      )
      .all();

    const unpaidCustomers = db
      .prepare(
        `SELECT c.id, c.name, c.phone, COALESCE(SUM(s.balance_due), 0) as balance_due, COUNT(s.id) as open_invoices
         FROM customers c
         JOIN sales s ON s.customer_id = c.id
         WHERE s.balance_due > 0.005
         GROUP BY c.id
         ORDER BY balance_due DESC`
      )
      .all();

    const recentSales = db
      .prepare(
        `SELECT s.id, s.receipt_no, s.sale_date, s.total_amount, s.paid_amount, s.balance_due, s.payment_method,
                COALESCE(c.name, 'Walk-in Customer') as customer_name
         FROM sales s
         LEFT JOIN customers c ON c.id = s.customer_id
         ORDER BY s.id DESC
         LIMIT 6`
      )
      .all();

    const inventoryStats = db
      .prepare(
        `SELECT COUNT(*) as active_products,
                COALESCE(SUM(stock_qty), 0) as total_units,
                COALESCE(SUM(stock_qty * cost_price), 0) as stock_cost_value,
                COALESCE(SUM(stock_qty * selling_price), 0) as stock_retail_value
         FROM products
         WHERE active = 1`
      )
      .get();

    const recentMovements = db
      .prepare(
        `SELECT m.id, m.movement_type, m.qty_delta, m.quantity_after, m.reason, m.created_by, m.created_at,
                p.name as product_name, p.unit, b.batch_number
         FROM stock_movements m
         JOIN products p ON p.id = m.product_id
         LEFT JOIN batches b ON b.id = m.batch_id
         ORDER BY m.id DESC
         LIMIT 8`
      )
      .all();

    const areasRaw = db
      .prepare('SELECT id, code, name, building_type, description, sort_order FROM areas ORDER BY sort_order ASC, id ASC')
      .all() as Array<{
      id: number;
      code: string;
      name: string;
      building_type: string;
      description: string;
      sort_order: number;
    }>;

    const areaBatches = db
      .prepare(
        `SELECT b.id, b.product_id, b.area_id, COALESCE(a.name, 'Unassigned') as area_name,
                b.batch_number, b.manufacturer, b.initial_qty, b.remaining_qty, b.unit_cost,
                b.mfg_date, b.expiry_date, b.received_at, b.notes,
                p.name as product_name, p.sku, p.category, p.npk_grade, p.package_size, p.unit,
                p.stock_qty, p.reorder_level, p.selling_price,
                s.name as supplier_name
         FROM batches b
         JOIN products p ON p.id = b.product_id
         LEFT JOIN areas a ON a.id = b.area_id
         LEFT JOIN suppliers s ON s.id = b.supplier_id
         WHERE p.active = 1 AND b.remaining_qty > 0
         ORDER BY CASE WHEN b.expiry_date = '' THEN 1 ELSE 0 END, b.expiry_date ASC, p.name ASC`
      )
      .all() as Array<{
      id: number;
      product_id: number;
      area_id: number | null;
      area_name: string;
      batch_number: string;
      manufacturer: string;
      initial_qty: number;
      remaining_qty: number;
      unit_cost: number;
      mfg_date: string;
      expiry_date: string;
      received_at: string;
      notes: string;
      product_name: string;
      sku: string;
      category: string;
      npk_grade: string;
      package_size: number;
      unit: string;
      stock_qty: number;
      reorder_level: number;
      selling_price: number;
      supplier_name: string | null;
    }>;

    const soonCutoff = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const areas = areasRaw.map((area) => {
      const batchesInArea = areaBatches.filter((b) => b.area_id === area.id);
      const distinctProdIds = new Set(batchesInArea.map((b) => b.product_id));
      const lowProdIds = new Set(
        batchesInArea.filter((b) => b.stock_qty <= b.reorder_level).map((b) => b.product_id)
      );
      const totalQuantity = roundMoney(batchesInArea.reduce((sum, b) => sum + Number(b.remaining_qty || 0), 0));
      const expiringSoonCount = batchesInArea.filter(
        (b) => b.expiry_date && b.expiry_date >= today && b.expiry_date <= soonCutoff
      ).length;
      const expiredCount = batchesInArea.filter((b) => b.expiry_date && b.expiry_date < today).length;
      const sampleBatchCount = batchesInArea.filter(
        (b) => b.product_name.includes('[SAMPLE]') || b.notes.toLowerCase().includes('sample')
      ).length;

      const health_status: 'normal' | 'warning' | 'critical' =
        expiredCount > 0 || lowProdIds.size > 0 ? 'critical' : expiringSoonCount > 0 ? 'warning' : 'normal';

      return {
        ...area,
        product_count: distinctProdIds.size,
        batch_count: batchesInArea.length,
        total_quantity: totalQuantity,
        low_stock_count: lowProdIds.size,
        expiring_soon_count: expiringSoonCount,
        expired_count: expiredCount,
        sample_batch_count: sampleBatchCount,
        health_status,
      };
    });

    const allProducts = db
      .prepare(
        `SELECT p.id, p.name, p.sku, p.npk_grade, p.unit, p.stock_qty, p.reorder_level,
                (SELECT b.area_id FROM batches b WHERE b.product_id = p.id ORDER BY b.id DESC LIMIT 1) as last_area_id
         FROM products p
         WHERE p.active = 1
         ORDER BY p.name ASC`
      )
      .all();

    res.json({
      today,
      todaySales,
      todayExpenses: todayExpenses.total,
      lowStock,
      expiringBatches,
      recentPurchases,
      unpaidCustomers,
      recentSales,
      inventoryStats,
      recentMovements,
      areas,
      areaBatches,
      allProducts,
    });
  } catch (err) {
    handleError(res, err);
  }
});

// ==========================================
// GLOBAL SEARCH & SUGGESTIONS
// ==========================================
apiRouter.get('/search', (req, res) => {
  try {
    const rawQ = String(req.query.q || '').trim();
    const escaped = rawQ.replace(/[\\%_]/g, '\\$&');
    const like = `%${escaped}%`;
    const limitPerGroup = rawQ ? 8 : 3;

    const products = db
      .prepare(
        `SELECT id, name, sku, category, npk_grade, manufacturer, unit, stock_qty, selling_price, reorder_level
         FROM products
         WHERE (? = '' OR name LIKE ? ESCAPE '\\' OR sku LIKE ? ESCAPE '\\' OR npk_grade LIKE ? ESCAPE '\\' OR category LIKE ? ESCAPE '\\' OR manufacturer LIKE ? ESCAPE '\\')
         ORDER BY active DESC, name ASC
         LIMIT ?`
      )
      .all(rawQ, like, like, like, like, like, limitPerGroup) as Array<{
      id: number;
      name: string;
      sku: string;
      category: string;
      npk_grade: string;
      manufacturer: string;
      unit: string;
      stock_qty: number;
      selling_price: number;
      reorder_level: number;
    }>;

    const customers = db
      .prepare(
        `SELECT c.id, c.name, c.phone, c.address,
                COALESCE((SELECT SUM(s.balance_due) FROM sales s WHERE s.customer_id = c.id), 0) as outstanding_balance
         FROM customers c
         WHERE (? = '' OR c.name LIKE ? ESCAPE '\\' OR c.phone LIKE ? ESCAPE '\\' OR c.address LIKE ? ESCAPE '\\' OR c.email LIKE ? ESCAPE '\\')
         ORDER BY outstanding_balance DESC, c.name ASC
         LIMIT ?`
      )
      .all(rawQ, like, like, like, like, limitPerGroup) as Array<{
      id: number;
      name: string;
      phone: string;
      address: string;
      outstanding_balance: number;
    }>;

    const suppliers = db
      .prepare(
        `SELECT id, name, contact_person, phone, address
         FROM suppliers
         WHERE (? = '' OR name LIKE ? ESCAPE '\\' OR contact_person LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\' OR address LIKE ? ESCAPE '\\')
         ORDER BY name ASC
         LIMIT ?`
      )
      .all(rawQ, like, like, like, like, limitPerGroup) as Array<{
      id: number;
      name: string;
      contact_person: string;
      phone: string;
      address: string;
    }>;

    const batches = db
      .prepare(
        `SELECT b.id, b.batch_number, b.manufacturer, b.remaining_qty, b.expiry_date,
                p.name as product_name, p.unit, COALESCE(a.name, 'Unassigned') as area_name
         FROM batches b
         JOIN products p ON p.id = b.product_id
         LEFT JOIN areas a ON a.id = b.area_id
         WHERE (? = '' OR b.batch_number LIKE ? ESCAPE '\\' OR b.manufacturer LIKE ? ESCAPE '\\' OR p.name LIKE ? ESCAPE '\\' OR COALESCE(a.name, '') LIKE ? ESCAPE '\\')
         ORDER BY b.remaining_qty DESC, b.id DESC
         LIMIT ?`
      )
      .all(rawQ, like, like, like, like, limitPerGroup) as Array<{
      id: number;
      batch_number: string;
      manufacturer: string;
      remaining_qty: number;
      expiry_date: string;
      product_name: string;
      unit: string;
      area_name: string;
    }>;

    const sales = db
      .prepare(
        `SELECT s.id, s.receipt_no, s.sale_date, s.total_amount, s.balance_due, s.payment_method,
                COALESCE(c.name, 'Walk-in Customer') as customer_name
         FROM sales s
         LEFT JOIN customers c ON c.id = s.customer_id
         WHERE (? = '' OR s.receipt_no LIKE ? ESCAPE '\\' OR COALESCE(c.name, 'Walk-in Customer') LIKE ? ESCAPE '\\' OR s.payment_method LIKE ? ESCAPE '\\' OR s.sale_date LIKE ? ESCAPE '\\' OR s.notes LIKE ? ESCAPE '\\')
         ORDER BY s.id DESC
         LIMIT ?`
      )
      .all(rawQ, like, like, like, like, like, limitPerGroup) as Array<{
      id: number;
      receipt_no: string;
      sale_date: string;
      total_amount: number;
      balance_due: number;
      payment_method: string;
      customer_name: string;
    }>;

    const purchases = db
      .prepare(
        `SELECT pu.id, pu.invoice_no, pu.purchase_date, pu.total_amount,
                COALESCE(sup.name, 'Direct / Unlisted') as supplier_name
         FROM purchases pu
         LEFT JOIN suppliers sup ON sup.id = pu.supplier_id
         WHERE (? = '' OR pu.invoice_no LIKE ? ESCAPE '\\' OR COALESCE(sup.name, '') LIKE ? ESCAPE '\\' OR pu.purchase_date LIKE ? ESCAPE '\\' OR pu.notes LIKE ? ESCAPE '\\')
         ORDER BY pu.id DESC
         LIMIT ?`
      )
      .all(rawQ, like, like, like, like, limitPerGroup) as Array<{
      id: number;
      invoice_no: string;
      purchase_date: string;
      total_amount: number;
      supplier_name: string;
    }>;

    const expenses = db
      .prepare(
        `SELECT id, expense_date, category, vendor, amount, notes
         FROM expenses
         WHERE (? = '' OR category LIKE ? ESCAPE '\\' OR vendor LIKE ? ESCAPE '\\' OR notes LIKE ? ESCAPE '\\' OR expense_date LIKE ? ESCAPE '\\')
         ORDER BY id DESC
         LIMIT ?`
      )
      .all(rawQ, like, like, like, like, rawQ ? 6 : 2) as Array<{
      id: number;
      expense_date: string;
      category: string;
      vendor: string;
      amount: number;
      notes: string;
    }>;

    const areas = db
      .prepare(
        `SELECT id, name, description, building_type
         FROM areas
         WHERE (? = '' OR name LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\')
         ORDER BY sort_order ASC`
      )
      .all(rawQ, like, like) as Array<{
      id: number;
      name: string;
      description: string;
      building_type: string;
    }>;

    res.json({
      query: rawQ,
      results: [
        ...products.map((p) => ({
          key: `product-${p.id}`,
          type: 'product',
          badge: 'Product',
          id: p.id,
          title: p.name,
          subtitle: `${p.sku}${p.npk_grade ? ` • ${p.npk_grade}` : ''} • Stock: ${p.stock_qty} ${p.unit}`,
          amount: p.selling_price,
          isLow: p.stock_qty <= p.reorder_level,
          section: 'products',
          filterText: p.name,
        })),
        ...customers.map((c) => ({
          key: `customer-${c.id}`,
          type: 'customer',
          badge: 'Customer',
          id: c.id,
          title: c.name,
          subtitle: `${c.phone || 'No phone'}${c.address ? ` • ${c.address}` : ''}`,
          amount: c.outstanding_balance,
          amountLabel: c.outstanding_balance > 0.005 ? 'Due' : 'Settled',
          section: 'customers',
          filterText: c.name,
        })),
        ...suppliers.map((s) => ({
          key: `supplier-${s.id}`,
          type: 'supplier',
          badge: 'Supplier',
          id: s.id,
          title: s.name,
          subtitle: `${s.contact_person || 'No contact'}${s.phone ? ` • ${s.phone}` : ''}`,
          section: 'suppliers',
          filterText: s.name,
        })),
        ...batches.map((b) => ({
          key: `batch-${b.id}`,
          type: 'batch',
          badge: 'Batch',
          id: b.id,
          title: b.batch_number ? `Lot ${b.batch_number}` : `Batch #${b.id} (No lot #)`,
          subtitle: `${b.product_name} • ${b.area_name} • Rem: ${b.remaining_qty} ${b.unit}${b.expiry_date ? ` • Exp ${b.expiry_date}` : ''}`,
          section: 'batches',
          filterText: b.batch_number || b.product_name,
        })),
        ...sales.map((s) => ({
          key: `sale-${s.id}`,
          type: 'sale',
          badge: 'Receipt',
          id: s.id,
          title: s.receipt_no,
          subtitle: `${s.customer_name} • ${s.sale_date} • ${s.payment_method}`,
          amount: s.total_amount,
          section: 'sales',
          filterText: s.receipt_no,
        })),
        ...purchases.map((pu) => ({
          key: `purchase-${pu.id}`,
          type: 'purchase',
          badge: 'Purchase',
          id: pu.id,
          title: pu.invoice_no,
          subtitle: `${pu.supplier_name} • ${pu.purchase_date}`,
          amount: pu.total_amount,
          section: 'purchases',
          filterText: pu.invoice_no,
        })),
        ...expenses.map((ex) => ({
          key: `expense-${ex.id}`,
          type: 'expense',
          badge: 'Expense',
          id: ex.id,
          title: ex.category,
          subtitle: `${ex.expense_date}${ex.vendor ? ` • ${ex.vendor}` : ''}${ex.notes ? ` • ${ex.notes}` : ''}`,
          amount: ex.amount,
          section: 'expenses',
          filterText: ex.category,
        })),
        ...areas.map((a) => ({
          key: `area-${a.id}`,
          type: 'area',
          badge: 'Shop Area',
          id: a.id,
          title: a.name,
          subtitle: a.description || a.building_type,
          section: 'dashboard',
          filterText: a.name,
        })),
      ],
    });
  } catch (err) {
    handleError(res, err);
  }
});

// ==========================================
// SHOP AREAS
// ==========================================
apiRouter.get('/areas', (_req, res) => {
  try {
    const areas = db
      .prepare('SELECT id, code, name, building_type, description, sort_order, updated_at FROM areas ORDER BY sort_order ASC, id ASC')
      .all();
    res.json({ areas });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.put('/areas/:id', (req: AuthenticatedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM areas WHERE id = ?').get(id) as
      | { id: number; name: string; description: string }
      | undefined;
    if (!existing) throw new HttpError(404, 'Shop area not found.');

    const { name = existing.name, description = existing.description } = req.body ?? {};
    if (!String(name).trim()) {
      throw new HttpError(400, 'Area name cannot be empty.');
    }

    db.prepare(`UPDATE areas SET name = ?, description = ?, updated_at = datetime('now') WHERE id = ?`).run(
      String(name).trim(),
      String(description ?? '').trim(),
      id
    );

    logAudit(req.user!.id, req.user!.username, 'update_area', 'area', id, {
      previousName: existing.name,
      newName: String(name).trim(),
    });

    res.json({ area: db.prepare('SELECT * FROM areas WHERE id = ?').get(id) });
  } catch (err) {
    handleError(res, err);
  }
});

// ==========================================
// PRODUCTS & STOCK ADJUSTMENTS
// ==========================================
apiRouter.get('/products', (_req, res) => {
  try {
    const products = db
      .prepare(
        `SELECT p.*,
                (SELECT COUNT(*) FROM batches b WHERE b.product_id = p.id AND b.remaining_qty > 0) as active_batches,
                (SELECT MIN(b.expiry_date) FROM batches b WHERE b.product_id = p.id AND b.remaining_qty > 0 AND b.expiry_date != '') as next_expiry
         FROM products p
         ORDER BY p.active DESC, p.name ASC`
      )
      .all();
    res.json({ products });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/products', (req: AuthenticatedRequest, res) => {
  try {
    const {
      name,
      sku,
      category,
      npk_grade = '',
      package_size = 1,
      unit = 'bag',
      manufacturer = '',
      cost_price = 0,
      selling_price = 0,
      tax_setting = 'default',
      custom_tax_rate = 0,
      reorder_level = 10,
      initial_stock = 0,
      initial_area_id = null,
      initial_batch_number = '',
      initial_mfg_date = '',
      initial_expiry_date = '',
    } = req.body ?? {};

    if (!name || !String(name).trim() || !sku || !String(sku).trim() || !category || !String(category).trim()) {
      throw new HttpError(400, 'Product name, SKU, and category are required.');
    }
    const pkgSize = Number(package_size);
    const cost = Number(cost_price);
    const price = Number(selling_price);
    const reorder = Number(reorder_level);
    const customTax = Number(custom_tax_rate);
    const openStock = Number(initial_stock);

    if (
      !Number.isFinite(pkgSize) ||
      pkgSize <= 0 ||
      !Number.isFinite(cost) ||
      cost < 0 ||
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isFinite(reorder) ||
      reorder < 0 ||
      !Number.isFinite(openStock) ||
      openStock < 0
    ) {
      throw new HttpError(400, 'Quantities, package size, cost, selling price, and reorder level must be valid non-negative numbers.');
    }

    const result = runInTransaction(() => {
      const info = db
        .prepare(
          `INSERT INTO products (name, sku, category, npk_grade, package_size, unit, manufacturer, cost_price, selling_price, tax_setting, custom_tax_rate, reorder_level, stock_qty, created_by, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          String(name).trim(),
          String(sku).trim().toUpperCase(),
          String(category).trim(),
          String(npk_grade).trim(),
          pkgSize,
          String(unit).trim() || 'bag',
          String(manufacturer).trim(),
          roundMoney(cost),
          roundMoney(price),
          ['default', 'exempt', 'custom'].includes(tax_setting) ? tax_setting : 'default',
          Number.isFinite(customTax) && customTax >= 0 ? customTax : 0,
          reorder,
          openStock,
          req.user!.username,
          req.user!.username
        );

      const productId = info.lastInsertRowid as number;
      if (openStock > 0) {
        const defaultArea = db.prepare(`SELECT id FROM areas WHERE code = 'warehouse'`).get() as { id: number } | undefined;
        const resolvedAreaId = initial_area_id ? Number(initial_area_id) : (defaultArea?.id ?? null);
        const batchId = db
          .prepare(
            `INSERT INTO batches (product_id, area_id, batch_number, manufacturer, initial_qty, remaining_qty, unit_cost, mfg_date, expiry_date, notes, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Opening stock batch', ?)`
          )
          .run(
            productId,
            resolvedAreaId,
            String(initial_batch_number || '').trim(),
            String(manufacturer || '').trim(),
            openStock,
            openStock,
            roundMoney(cost),
            String(initial_mfg_date || '').trim(),
            String(initial_expiry_date || '').trim(),
            req.user!.username
          ).lastInsertRowid as number;
        db.prepare(
          `INSERT INTO stock_movements (product_id, batch_id, movement_type, qty_delta, quantity_before, quantity_after, reference_type, reference_id, reason, created_by)
           VALUES (?, ?, 'correction', ?, 0, ?, 'product_create', ?, 'Opening stock on product creation', ?)`
        ).run(productId, batchId, openStock, openStock, productId, req.user!.username);
      }

      logAudit(req.user!.id, req.user!.username, 'create_product', 'product', productId, {
        name: String(name).trim(),
        sku: String(sku).trim().toUpperCase(),
        openStock,
      });

      return db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
    });

    res.status(201).json({ product: result });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.put('/products/:id', (req: AuthenticatedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) throw new HttpError(404, 'Product not found.');

    const {
      name = existing.name,
      sku = existing.sku,
      category = existing.category,
      npk_grade = existing.npk_grade,
      package_size = existing.package_size,
      unit = existing.unit,
      manufacturer = existing.manufacturer || '',
      cost_price = existing.cost_price,
      selling_price = existing.selling_price,
      tax_setting = existing.tax_setting,
      custom_tax_rate = existing.custom_tax_rate,
      reorder_level = existing.reorder_level,
      active = existing.active,
    } = req.body ?? {};

    const pkgSize = Number(package_size);
    const cost = Number(cost_price);
    const price = Number(selling_price);
    const reorder = Number(reorder_level);
    const customTax = Number(custom_tax_rate);

    if (
      !String(name).trim() ||
      !String(sku).trim() ||
      !Number.isFinite(pkgSize) ||
      pkgSize <= 0 ||
      !Number.isFinite(cost) ||
      cost < 0 ||
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isFinite(reorder) ||
      reorder < 0
    ) {
      throw new HttpError(400, 'Invalid product details, price, or quantity.');
    }

    db.prepare(
      `UPDATE products
       SET name = ?, sku = ?, category = ?, npk_grade = ?, package_size = ?, unit = ?, manufacturer = ?,
           cost_price = ?, selling_price = ?, tax_setting = ?, custom_tax_rate = ?,
           reorder_level = ?, active = ?, updated_by = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      String(name).trim(),
      String(sku).trim().toUpperCase(),
      String(category).trim(),
      String(npk_grade).trim(),
      pkgSize,
      String(unit).trim(),
      String(manufacturer).trim(),
      roundMoney(cost),
      roundMoney(price),
      ['default', 'exempt', 'custom'].includes(String(tax_setting)) ? String(tax_setting) : 'default',
      Number.isFinite(customTax) && customTax >= 0 ? customTax : 0,
      reorder,
      active ? 1 : 0,
      req.user!.username,
      id
    );

    logAudit(req.user!.id, req.user!.username, 'update_product', 'product', id, {
      name: String(name).trim(),
      selling_price: roundMoney(price),
    });

    const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    res.json({ product: updated });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/products/:id/adjust', (req: AuthenticatedRequest, res) => {
  try {
    const productId = Number(req.params.id);
    const { movement_type, quantity_change, batch_id = null, reason, allow_negative_override = false } = req.body ?? {};

    if (!['return', 'damage', 'expiry', 'correction'].includes(movement_type)) {
      throw new HttpError(400, 'Movement type must be return, damage, expiry, or correction.');
    }
    const deltaInput = Number(quantity_change);
    if (!Number.isFinite(deltaInput) || deltaInput === 0) {
      throw new HttpError(400, 'Quantity change must be a non-zero number.');
    }
    if (!reason || !String(reason).trim()) {
      throw new HttpError(400, 'A reason is required for every stock adjustment.');
    }

    // For damage and expiry, ensure quantity change is negative if user entered a positive count
    let qtyDelta = deltaInput;
    if ((movement_type === 'damage' || movement_type === 'expiry') && qtyDelta > 0) {
      qtyDelta = -qtyDelta;
    }
    if (movement_type === 'return' && qtyDelta < 0) {
      qtyDelta = Math.abs(qtyDelta);
    }

    if (allow_negative_override && req.user!.role !== 'owner') {
      throw new HttpError(403, 'Only an Owner can authorize negative stock.');
    }

    const updated = runInTransaction(() => {
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId) as
        | { id: number; name: string; stock_qty: number }
        | undefined;
      if (!product) throw new HttpError(404, 'Product not found.');

      const nextQty = roundMoney(product.stock_qty + qtyDelta);
      if (nextQty < 0 && !allow_negative_override) {
        throw new HttpError(
          400,
          `Adjustment would reduce ${product.name} stock below zero (${nextQty}). Only an Owner can permit negative stock.`
        );
      }

      let resolvedBatchId: number | null = null;
      if (batch_id) {
        const batch = db
          .prepare('SELECT * FROM batches WHERE id = ? AND product_id = ?')
          .get(Number(batch_id), productId) as { id: number; batch_number: string; remaining_qty: number } | undefined;
        if (!batch) throw new HttpError(404, 'Selected batch not found for this product.');
        const nextBatchQty = roundMoney(batch.remaining_qty + qtyDelta);
        if (nextBatchQty < 0 && !allow_negative_override) {
          throw new HttpError(
            400,
            `Adjustment would reduce batch ${batch.batch_number} below zero (${nextBatchQty}).`
          );
        }
        db.prepare('UPDATE batches SET remaining_qty = ? WHERE id = ?').run(nextBatchQty, batch.id);
        resolvedBatchId = batch.id;
      }

      db.prepare(`UPDATE products SET stock_qty = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`).run(
        nextQty,
        req.user!.username,
        productId
      );

      db.prepare(
        `INSERT INTO stock_movements (product_id, batch_id, movement_type, qty_delta, quantity_before, quantity_after, reference_type, reference_id, reason, created_by)
         VALUES (?, ?, ?, ?, ?, ?, 'manual_adjustment', ?, ?, ?)`
      ).run(
        productId,
        resolvedBatchId,
        movement_type,
        qtyDelta,
        product.stock_qty,
        nextQty,
        productId,
        String(reason).trim(),
        req.user!.username
      );

      logAudit(req.user!.id, req.user!.username, `stock_${movement_type}`, 'product', productId, {
        qtyDelta,
        before: product.stock_qty,
        after: nextQty,
        batchId: resolvedBatchId,
        reason: String(reason).trim(),
        allow_negative_override: Boolean(allow_negative_override),
      });

      return db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
    });

    res.json({ product: updated });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/stock-movements', (req, res) => {
  try {
    const productId = req.query.product_id ? Number(req.query.product_id) : null;
    const type = req.query.type ? String(req.query.type) : null;

    let sql = `
      SELECT m.*, p.name as product_name, p.sku, p.unit, b.batch_number
      FROM stock_movements m
      JOIN products p ON p.id = m.product_id
      LEFT JOIN batches b ON b.id = m.batch_id
      WHERE 1=1
    `;
    const params: (string | number)[] = [];
    if (productId) {
      sql += ' AND m.product_id = ?';
      params.push(productId);
    }
    if (type) {
      sql += ' AND m.movement_type = ?';
      params.push(type);
    }
    sql += ' ORDER BY m.id DESC LIMIT 300';

    const movements = db.prepare(sql).all(...params);
    res.json({ movements });
  } catch (err) {
    handleError(res, err);
  }
});

// ==========================================
// BATCHES
// ==========================================
apiRouter.get('/batches', (req, res) => {
  try {
    const productId = req.query.product_id ? Number(req.query.product_id) : null;
    const areaId = req.query.area_id ? Number(req.query.area_id) : null;
    const onlyAvailable = req.query.available === '1';

    let sql = `
      SELECT b.*, p.name as product_name, p.sku, p.unit, p.npk_grade, s.name as supplier_name,
             COALESCE(a.name, 'Unassigned') as area_name
      FROM batches b
      JOIN products p ON p.id = b.product_id
      LEFT JOIN suppliers s ON s.id = b.supplier_id
      LEFT JOIN areas a ON a.id = b.area_id
      WHERE 1=1
    `;
    const params: number[] = [];
    if (productId) {
      sql += ' AND b.product_id = ?';
      params.push(productId);
    }
    if (areaId) {
      sql += ' AND b.area_id = ?';
      params.push(areaId);
    }
    if (onlyAvailable) {
      sql += ' AND b.remaining_qty > 0';
    }
    sql += ` ORDER BY CASE WHEN b.expiry_date = '' THEN 1 ELSE 0 END, b.expiry_date ASC, b.id DESC`;

    const batches = db.prepare(sql).all(...params);
    res.json({ batches });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/batches', (req: AuthenticatedRequest, res) => {
  try {
    const {
      product_id,
      area_id = null,
      batch_number = '',
      manufacturer = '',
      supplier_id = null,
      quantity,
      unit_cost = 0,
      mfg_date = '',
      expiry_date = '',
      received_at = new Date().toISOString().slice(0, 10),
      notes = '',
    } = req.body ?? {};

    const prodId = Number(product_id);
    const qty = Number(quantity);
    const cost = Number(unit_cost);

    if (!prodId || !Number.isFinite(qty) || qty < 0 || !Number.isFinite(cost) || cost < 0) {
      throw new HttpError(400, 'Product, non-negative quantity, and unit cost are required.');
    }

    const batch = runInTransaction(() => {
      const product = db.prepare('SELECT id, name, stock_qty FROM products WHERE id = ?').get(prodId) as
        | { id: number; name: string; stock_qty: number }
        | undefined;
      if (!product) throw new HttpError(404, 'Product not found.');

      const defaultArea = db.prepare(`SELECT id FROM areas WHERE code = 'warehouse'`).get() as { id: number } | undefined;
      const resolvedAreaId = area_id ? Number(area_id) : (defaultArea?.id ?? null);

      const info = db
        .prepare(
          `INSERT INTO batches (product_id, area_id, batch_number, manufacturer, supplier_id, initial_qty, remaining_qty, unit_cost, mfg_date, expiry_date, received_at, notes, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          prodId,
          resolvedAreaId,
          String(batch_number || '').trim(),
          String(manufacturer || '').trim(),
          supplier_id ? Number(supplier_id) : null,
          qty,
          qty,
          roundMoney(cost),
          String(mfg_date || '').trim(),
          String(expiry_date || '').trim(),
          String(received_at || new Date().toISOString().slice(0, 10)),
          String(notes || '').trim(),
          req.user!.username
        );

      const batchId = info.lastInsertRowid as number;
      if (qty > 0) {
        const nextStock = roundMoney(product.stock_qty + qty);
        db.prepare(`UPDATE products SET stock_qty = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`).run(
          nextStock,
          req.user!.username,
          prodId
        );
        db.prepare(
          `INSERT INTO stock_movements (product_id, batch_id, movement_type, qty_delta, quantity_before, quantity_after, reference_type, reference_id, reason, created_by)
           VALUES (?, ?, 'correction', ?, ?, ?, 'batch_create', ?, ?, ?)`
        ).run(
          prodId,
          batchId,
          qty,
          product.stock_qty,
          nextStock,
          batchId,
          `Added batch ${String(batch_number || '').trim() || '(no lot entered)'}`,
          req.user!.username
        );
      }

      logAudit(req.user!.id, req.user!.username, 'create_batch', 'batch', batchId, {
        productId: prodId,
        areaId: resolvedAreaId,
        batchNumber: String(batch_number || '').trim(),
        qty,
      });

      return db.prepare('SELECT * FROM batches WHERE id = ?').get(batchId);
    });

    res.status(201).json({ batch });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.put('/batches/:id/area', (req: AuthenticatedRequest, res) => {
  try {
    const batchId = Number(req.params.id);
    const { area_id } = req.body ?? {};
    const targetAreaId = area_id ? Number(area_id) : null;
    if (!targetAreaId) throw new HttpError(400, 'Please select a valid shop area.');

    const batch = db.prepare('SELECT id, batch_number, area_id FROM batches WHERE id = ?').get(batchId) as
      | { id: number; batch_number: string; area_id: number | null }
      | undefined;
    if (!batch) throw new HttpError(404, 'Batch not found.');

    const area = db.prepare('SELECT id, name FROM areas WHERE id = ?').get(targetAreaId) as
      | { id: number; name: string }
      | undefined;
    if (!area) throw new HttpError(404, 'Shop area not found.');

    db.prepare('UPDATE batches SET area_id = ? WHERE id = ?').run(area.id, batchId);
    logAudit(req.user!.id, req.user!.username, 'move_batch_area', 'batch', batchId, {
      batchNumber: batch.batch_number,
      fromAreaId: batch.area_id,
      toAreaId: area.id,
      toAreaName: area.name,
    });

    res.json({ ok: true, area });
  } catch (err) {
    handleError(res, err);
  }
});

// ==========================================
// SUPPLIERS & PURCHASES
// ==========================================
apiRouter.get('/suppliers', (_req, res) => {
  try {
    const suppliers = db
      .prepare(
        `SELECT s.*,
                COUNT(p.id) as purchase_count,
                COALESCE(SUM(p.total_amount), 0) as total_purchased
         FROM suppliers s
         LEFT JOIN purchases p ON p.supplier_id = s.id
         GROUP BY s.id
         ORDER BY s.name ASC`
      )
      .all();
    res.json({ suppliers });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/suppliers', (req: AuthenticatedRequest, res) => {
  try {
    const { name, contact_person = '', phone = '', email = '', address = '', notes = '' } = req.body ?? {};
    if (!name || !String(name).trim()) {
      throw new HttpError(400, 'Supplier name is required.');
    }
    const info = db
      .prepare(
        `INSERT INTO suppliers (name, contact_person, phone, email, address, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        String(name).trim(),
        String(contact_person).trim(),
        String(phone).trim(),
        String(email).trim(),
        String(address).trim(),
        String(notes).trim(),
        req.user!.username
      );
    const id = info.lastInsertRowid as number;
    logAudit(req.user!.id, req.user!.username, 'create_supplier', 'supplier', id, { name: String(name).trim() });
    res.status(201).json({ supplier: db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id) });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.put('/suppliers/:id', (req: AuthenticatedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) throw new HttpError(404, 'Supplier not found.');

    const {
      name = existing.name,
      contact_person = existing.contact_person,
      phone = existing.phone,
      email = existing.email,
      address = existing.address,
      notes = existing.notes,
      active = existing.active,
    } = req.body ?? {};

    if (!String(name).trim()) throw new HttpError(400, 'Supplier name is required.');

    db.prepare(
      `UPDATE suppliers SET name = ?, contact_person = ?, phone = ?, email = ?, address = ?, notes = ?, active = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      String(name).trim(),
      String(contact_person).trim(),
      String(phone).trim(),
      String(email).trim(),
      String(address).trim(),
      String(notes).trim(),
      active ? 1 : 0,
      id
    );

    logAudit(req.user!.id, req.user!.username, 'update_supplier', 'supplier', id, { name: String(name).trim() });
    res.json({ supplier: db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id) });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/purchases', (req, res) => {
  try {
    const supplierId = req.query.supplier_id ? Number(req.query.supplier_id) : null;
    let sql = `
      SELECT pu.*, COALESCE(s.name, 'Direct / Unlisted') as supplier_name
      FROM purchases pu
      LEFT JOIN suppliers s ON s.id = pu.supplier_id
      WHERE 1=1
    `;
    const params: number[] = [];
    if (supplierId) {
      sql += ' AND pu.supplier_id = ?';
      params.push(supplierId);
    }
    sql += ' ORDER BY pu.purchase_date DESC, pu.id DESC LIMIT 200';

    const purchases = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    const itemStmt = db.prepare(
      `SELECT pi.*, p.name as product_name, p.sku, p.unit, COALESCE(a.name, 'Unassigned') as area_name
       FROM purchase_items pi
       JOIN products p ON p.id = pi.product_id
       LEFT JOIN areas a ON a.id = pi.area_id
       WHERE pi.purchase_id = ?`
    );
    const enriched = purchases.map((pu) => ({
      ...pu,
      items: itemStmt.all(pu.id as number),
    }));
    res.json({ purchases: enriched });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/purchases', (req: AuthenticatedRequest, res) => {
  try {
    const {
      supplier_id = null,
      invoice_no,
      purchase_date = new Date().toISOString().slice(0, 10),
      default_area_id = null,
      tax_amount = 0,
      paid_amount = 0,
      notes = '',
      update_cost_price = true,
      items,
    } = req.body ?? {};

    if (!invoice_no || !String(invoice_no).trim()) {
      throw new HttpError(400, 'Supplier invoice / purchase reference number is required.');
    }
    if (!Array.isArray(items) || items.length === 0) {
      throw new HttpError(400, 'At least one purchase line item is required.');
    }
    const taxAmt = Number(tax_amount);
    const paidAmt = Number(paid_amount);
    if (!Number.isFinite(taxAmt) || taxAmt < 0 || !Number.isFinite(paidAmt) || paidAmt < 0) {
      throw new HttpError(400, 'Tax and paid amounts must be non-negative numbers.');
    }

    const purchase = runInTransaction(() => {
      let subtotal = 0;
      const fallbackReceivingArea = db.prepare(`SELECT id FROM areas WHERE code = 'receiving'`).get() as
        | { id: number }
        | undefined;
      const headerAreaId = default_area_id ? Number(default_area_id) : (fallbackReceivingArea?.id ?? null);

      const validatedItems: Array<{
        product_id: number;
        area_id: number | null;
        quantity: number;
        unit_cost: number;
        manufacturer: string;
        batch_number: string;
        mfg_date: string;
        expiry_date: string;
        line_total: number;
      }> = [];

      for (const item of items) {
        let prodId = item.product_id ? Number(item.product_id) : 0;

        // Allow inline creation of a new product during Add Stock workflow
        if (!prodId && item.new_product) {
          const np = item.new_product;
          if (!np.name || !String(np.name).trim() || !np.sku || !String(np.sku).trim() || !np.category) {
            throw new HttpError(400, 'New product requires name, SKU, and category.');
          }
          const pkgSize = Number(np.package_size) || 1;
          const sellPrice = Number(np.selling_price) || 0;
          const reorderLvl = Number(np.reorder_level) || 10;
          if (pkgSize <= 0 || sellPrice < 0 || reorderLvl < 0) {
            throw new HttpError(400, 'New product package size, selling price, and reorder level must be valid.');
          }
          prodId = db
            .prepare(
              `INSERT INTO products (name, sku, category, npk_grade, package_size, unit, manufacturer, cost_price, selling_price, tax_setting, custom_tax_rate, reorder_level, stock_qty, created_by, updated_by)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'default', 0, ?, 0, ?, ?)`
            )
            .run(
              String(np.name).trim(),
              String(np.sku).trim().toUpperCase(),
              String(np.category).trim(),
              String(np.npk_grade || '').trim(),
              pkgSize,
              String(np.unit || 'bag').trim(),
              String(item.manufacturer || np.manufacturer || '').trim(),
              roundMoney(Number(item.unit_cost) || 0),
              roundMoney(sellPrice),
              reorderLvl,
              req.user!.username,
              req.user!.username
            ).lastInsertRowid as number;
        }

        const qty = Number(item.quantity);
        const cost = Number(item.unit_cost);
        if (!prodId || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(cost) || cost < 0) {
          throw new HttpError(400, 'Every stock arrival line needs a valid product, quantity > 0, and unit cost >= 0.');
        }
        const lineTotal = roundMoney(qty * cost);
        subtotal = roundMoney(subtotal + lineTotal);
        validatedItems.push({
          product_id: prodId,
          area_id: item.area_id ? Number(item.area_id) : headerAreaId,
          quantity: qty,
          unit_cost: roundMoney(cost),
          manufacturer: String(item.manufacturer || '').trim(),
          batch_number: String(item.batch_number || '').trim(),
          mfg_date: String(item.mfg_date || '').trim(),
          expiry_date: String(item.expiry_date || '').trim(),
          line_total: lineTotal,
        });
      }

      const totalAmount = roundMoney(subtotal + taxAmt);
      const purchaseId = db
        .prepare(
          `INSERT INTO purchases (invoice_no, supplier_id, purchase_date, subtotal, tax_amount, total_amount, paid_amount, notes, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          String(invoice_no).trim(),
          supplier_id ? Number(supplier_id) : null,
          String(purchase_date),
          subtotal,
          roundMoney(taxAmt),
          totalAmount,
          roundMoney(paidAmt),
          String(notes).trim(),
          req.user!.username
        ).lastInsertRowid as number;

      for (const item of validatedItems) {
        const product = db.prepare('SELECT id, name, stock_qty, manufacturer FROM products WHERE id = ?').get(item.product_id) as
          | { id: number; name: string; stock_qty: number; manufacturer: string }
          | undefined;
        if (!product) throw new HttpError(404, `Product ID ${item.product_id} not found.`);

        // Every stock arrival creates a batch record; never invent missing lot, manufacturer, or dates.
        const resolvedManufacturer = item.manufacturer;
        const batchId = db
          .prepare(
            `INSERT INTO batches (product_id, area_id, batch_number, manufacturer, supplier_id, purchase_id, initial_qty, remaining_qty, unit_cost, mfg_date, expiry_date, received_at, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            item.product_id,
            item.area_id,
            item.batch_number,
            resolvedManufacturer,
            supplier_id ? Number(supplier_id) : null,
            purchaseId,
            item.quantity,
            item.quantity,
            item.unit_cost,
            item.mfg_date,
            item.expiry_date,
            String(purchase_date),
            req.user!.username
          ).lastInsertRowid as number;

        db.prepare(
          `INSERT INTO purchase_items (purchase_id, product_id, batch_id, area_id, manufacturer, batch_number, mfg_date, expiry_date, quantity, unit_cost, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          purchaseId,
          item.product_id,
          batchId,
          item.area_id,
          resolvedManufacturer,
          item.batch_number,
          item.mfg_date,
          item.expiry_date,
          item.quantity,
          item.unit_cost,
          item.line_total
        );

        const nextStock = roundMoney(product.stock_qty + item.quantity);
        if (update_cost_price) {
          db.prepare(
            `UPDATE products SET stock_qty = ?, cost_price = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`
          ).run(nextStock, item.unit_cost, req.user!.username, item.product_id);
        } else {
          db.prepare(
            `UPDATE products SET stock_qty = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`
          ).run(nextStock, req.user!.username, item.product_id);
        }

        db.prepare(
          `INSERT INTO stock_movements (product_id, batch_id, movement_type, qty_delta, quantity_before, quantity_after, reference_type, reference_id, reason, created_by)
           VALUES (?, ?, 'purchase', ?, ?, ?, 'purchase', ?, ?, ?)`
        ).run(
          item.product_id,
          batchId,
          item.quantity,
          product.stock_qty,
          nextStock,
          purchaseId,
          `Received stock (${String(invoice_no).trim()})`,
          req.user!.username
        );
      }

      logAudit(req.user!.id, req.user!.username, 'create_purchase', 'purchase', purchaseId, {
        invoice_no: String(invoice_no).trim(),
        totalAmount,
        itemCount: validatedItems.length,
      });

      return db.prepare('SELECT * FROM purchases WHERE id = ?').get(purchaseId);
    });

    res.status(201).json({ purchase });
  } catch (err) {
    handleError(res, err);
  }
});

// ==========================================
// CUSTOMERS & CREDIT PAYMENTS
// ==========================================
apiRouter.get('/customers', (_req, res) => {
  try {
    const customers = db
      .prepare(
        `SELECT c.*,
                COUNT(s.id) as sale_count,
                COALESCE(SUM(s.total_amount), 0) as total_billed,
                COALESCE(SUM(s.balance_due), 0) as outstanding_balance
         FROM customers c
         LEFT JOIN sales s ON s.customer_id = c.id
         GROUP BY c.id
         ORDER BY outstanding_balance DESC, c.name ASC`
      )
      .all();
    res.json({ customers });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/customers/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!customer) throw new HttpError(404, 'Customer not found.');

    const sales = db
      .prepare('SELECT * FROM sales WHERE customer_id = ? ORDER BY sale_date DESC, id DESC')
      .all(id);
    const payments = db
      .prepare('SELECT * FROM customer_payments WHERE customer_id = ? ORDER BY payment_date DESC, id DESC')
      .all(id);

    res.json({ customer, sales, payments });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/customers', (req: AuthenticatedRequest, res) => {
  try {
    const { name, phone = '', email = '', address = '', credit_limit = 0, notes = '' } = req.body ?? {};
    if (!name || !String(name).trim()) throw new HttpError(400, 'Customer name is required.');
    const limit = Number(credit_limit);
    if (!Number.isFinite(limit) || limit < 0) throw new HttpError(400, 'Credit limit must be zero or positive.');

    const id = db
      .prepare(
        `INSERT INTO customers (name, phone, email, address, credit_limit, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        String(name).trim(),
        String(phone).trim(),
        String(email).trim(),
        String(address).trim(),
        roundMoney(limit),
        String(notes).trim(),
        req.user!.username
      ).lastInsertRowid as number;

    logAudit(req.user!.id, req.user!.username, 'create_customer', 'customer', id, { name: String(name).trim() });
    res.status(201).json({ customer: db.prepare('SELECT * FROM customers WHERE id = ?').get(id) });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.put('/customers/:id', (req: AuthenticatedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) throw new HttpError(404, 'Customer not found.');

    const {
      name = existing.name,
      phone = existing.phone,
      email = existing.email,
      address = existing.address,
      credit_limit = existing.credit_limit,
      notes = existing.notes,
      active = existing.active,
    } = req.body ?? {};

    if (!String(name).trim()) throw new HttpError(400, 'Customer name is required.');
    const limit = Number(credit_limit);
    if (!Number.isFinite(limit) || limit < 0) throw new HttpError(400, 'Credit limit must be zero or positive.');

    db.prepare(
      `UPDATE customers SET name = ?, phone = ?, email = ?, address = ?, credit_limit = ?, notes = ?, active = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      String(name).trim(),
      String(phone).trim(),
      String(email).trim(),
      String(address).trim(),
      roundMoney(limit),
      String(notes).trim(),
      active ? 1 : 0,
      id
    );

    logAudit(req.user!.id, req.user!.username, 'update_customer', 'customer', id, { name: String(name).trim() });
    res.json({ customer: db.prepare('SELECT * FROM customers WHERE id = ?').get(id) });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/customers/:id/payments', (req: AuthenticatedRequest, res) => {
  try {
    const customerId = Number(req.params.id);
    const {
      amount,
      payment_method = 'Cash',
      payment_date = new Date().toISOString().slice(0, 10),
      sale_id = null,
      notes = '',
    } = req.body ?? {};

    const payAmt = roundMoney(Number(amount));
    if (!Number.isFinite(payAmt) || payAmt <= 0) {
      throw new HttpError(400, 'Payment amount must be greater than zero.');
    }

    const result = runInTransaction(() => {
      const customer = db.prepare('SELECT id, name FROM customers WHERE id = ?').get(customerId) as
        | { id: number; name: string }
        | undefined;
      if (!customer) throw new HttpError(404, 'Customer not found.');

      const openSales = sale_id
        ? (db
            .prepare('SELECT id, paid_amount, balance_due FROM sales WHERE id = ? AND customer_id = ? AND balance_due > 0.005')
            .all(Number(sale_id), customerId) as Array<{ id: number; paid_amount: number; balance_due: number }>)
        : (db
            .prepare('SELECT id, paid_amount, balance_due FROM sales WHERE customer_id = ? AND balance_due > 0.005 ORDER BY sale_date ASC, id ASC')
            .all(customerId) as Array<{ id: number; paid_amount: number; balance_due: number }>);

      const totalDue = roundMoney(openSales.reduce((acc, s) => acc + s.balance_due, 0));
      if (totalDue <= 0) {
        throw new HttpError(400, 'This customer has no outstanding credit balance to pay.');
      }
      if (payAmt > roundMoney(totalDue + 0.01)) {
        throw new HttpError(400, `Payment (${payAmt}) exceeds outstanding balance (${totalDue}).`);
      }

      let remaining = payAmt;
      for (const s of openSales) {
        if (remaining <= 0) break;
        const apply = roundMoney(Math.min(remaining, s.balance_due));
        const newPaid = roundMoney(s.paid_amount + apply);
        const newDue = roundMoney(Math.max(0, s.balance_due - apply));
        const newStatus = newDue <= 0.005 ? 'completed' : 'partial';
        db.prepare('UPDATE sales SET paid_amount = ?, balance_due = ?, status = ? WHERE id = ?').run(
          newPaid,
          newDue,
          newStatus,
          s.id
        );
        remaining = roundMoney(remaining - apply);
      }

      const paymentId = db
        .prepare(
          `INSERT INTO customer_payments (customer_id, sale_id, amount, payment_method, payment_date, notes, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          customerId,
          sale_id ? Number(sale_id) : null,
          payAmt,
          String(payment_method).trim() || 'Cash',
          String(payment_date),
          String(notes).trim(),
          req.user!.username
        ).lastInsertRowid as number;

      logAudit(req.user!.id, req.user!.username, 'record_customer_payment', 'customer_payment', paymentId, {
        customerId,
        customerName: customer.name,
        amount: payAmt,
        payment_method,
      });

      return db.prepare('SELECT * FROM customer_payments WHERE id = ?').get(paymentId);
    });

    res.status(201).json({ payment: result });
  } catch (err) {
    handleError(res, err);
  }
});

// ==========================================
// SALES & RECEIPTS
// ==========================================
apiRouter.get('/sales', (_req, res) => {
  try {
    const sales = db
      .prepare(
        `SELECT s.*,
                COALESCE(c.name, 'Walk-in Customer') as customer_name,
                c.phone as customer_phone,
                (SELECT COUNT(*) FROM sale_items si WHERE si.sale_id = s.id) as item_count,
                (SELECT wd.id FROM whatsapp_deliveries wd WHERE wd.sale_id = s.id ORDER BY wd.id DESC LIMIT 1) as last_whatsapp_id,
                (SELECT wd.status FROM whatsapp_deliveries wd WHERE wd.sale_id = s.id ORDER BY wd.id DESC LIMIT 1) as last_whatsapp_status,
                (SELECT wd.recipient_phone FROM whatsapp_deliveries wd WHERE wd.sale_id = s.id ORDER BY wd.id DESC LIMIT 1) as last_whatsapp_phone,
                (SELECT wd.error_message FROM whatsapp_deliveries wd WHERE wd.sale_id = s.id ORDER BY wd.id DESC LIMIT 1) as last_whatsapp_error
         FROM sales s
         LEFT JOIN customers c ON c.id = s.customer_id
         ORDER BY s.id DESC
         LIMIT 200`
      )
      .all();
    res.json({ sales });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/sales/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const sale = db
      .prepare(
        `SELECT s.*, COALESCE(c.name, 'Walk-in Customer') as customer_name, c.phone as customer_phone, c.address as customer_address
         FROM sales s
         LEFT JOIN customers c ON c.id = s.customer_id
         WHERE s.id = ?`
      )
      .get(id);
    if (!sale) throw new HttpError(404, 'Sale receipt not found.');

    const items = db
      .prepare(
        `SELECT si.*, p.name as product_name, p.sku, p.npk_grade, p.package_size, p.unit,
                b.batch_number, b.manufacturer as batch_manufacturer, b.mfg_date, b.expiry_date
         FROM sale_items si
         JOIN products p ON p.id = si.product_id
         LEFT JOIN batches b ON b.id = si.batch_id
         WHERE si.sale_id = ?`
      )
      .all(id);

    const deliveries = db
      .prepare('SELECT * FROM whatsapp_deliveries WHERE sale_id = ? ORDER BY id DESC')
      .all(id);

    res.json({ sale, items, deliveries });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/sales', (req: AuthenticatedRequest, res) => {
  try {
    const {
      customer_id = null,
      sale_date = new Date().toISOString().slice(0, 10),
      discount_amount = 0,
      payment_method = 'Cash',
      paid_amount,
      allow_negative_override = false,
      notes = '',
      items,
    } = req.body ?? {};

    if (!Array.isArray(items) || items.length === 0) {
      throw new HttpError(400, 'Add at least one product to complete a sale.');
    }

    const discount = roundMoney(Number(discount_amount) || 0);
    if (discount < 0) throw new HttpError(400, 'Discount cannot be negative.');

    if (allow_negative_override && req.user!.role !== 'owner') {
      throw new HttpError(403, 'Only an Owner can authorize selling below zero stock.');
    }

    const settings = getSettingsRow();

    const createdSale = runInTransaction(() => {
      let subtotal = 0;
      let totalTax = 0;

      const resolvedItems: Array<{
        product_id: number;
        product_name: string;
        batch_id: number | null;
        quantity: number;
        unit_price: number;
        tax_rate: number;
        tax_amount: number;
        line_total: number;
        stock_before: number;
      }> = [];

      // Keep running local stock counts in case the same product or batch appears in two cart lines
      const productStockTracker = new Map<number, number>();
      const batchStockTracker = new Map<number, number>();

      for (const rawItem of items) {
        const prodId = Number(rawItem.product_id);
        const qty = Number(rawItem.quantity);
        const unitPrice = Number(rawItem.unit_price);
        const requestedBatchId = rawItem.batch_id ? Number(rawItem.batch_id) : null;

        if (!prodId || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
          throw new HttpError(400, 'Each line item requires a valid product, quantity > 0, and unit price >= 0.');
        }

        const product = db.prepare('SELECT * FROM products WHERE id = ?').get(prodId) as
          | {
              id: number;
              name: string;
              stock_qty: number;
              tax_setting: 'default' | 'exempt' | 'custom';
              custom_tax_rate: number;
            }
          | undefined;
        if (!product) throw new HttpError(404, `Product ID ${prodId} not found.`);

        const currentProductStock = productStockTracker.has(prodId)
          ? productStockTracker.get(prodId)!
          : product.stock_qty;

        if (currentProductStock - qty < 0 && !allow_negative_override) {
          throw new HttpError(
            400,
            `Insufficient stock for "${product.name}". Available: ${currentProductStock}, requested: ${qty}.`
          );
        }

        // Resolve batch allocations: either the specific batch chosen by staff, or FEFO auto-split across available batches
        const allocations: Array<{ batchId: number | null; allocQty: number }> = [];
        if (requestedBatchId) {
          const batch = db.prepare('SELECT * FROM batches WHERE id = ? AND product_id = ?').get(requestedBatchId, prodId) as
            | { id: number; batch_number: string; remaining_qty: number }
            | undefined;
          if (!batch) throw new HttpError(404, `Batch ID ${requestedBatchId} not found for "${product.name}".`);
          const currentBatchStock = batchStockTracker.has(requestedBatchId)
            ? batchStockTracker.get(requestedBatchId)!
            : batch.remaining_qty;
          if (currentBatchStock - qty < 0 && !allow_negative_override) {
            throw new HttpError(
              400,
              `Insufficient stock in batch "${batch.batch_number || `#${batch.id}`}" for "${product.name}". Available: ${currentBatchStock}, requested: ${qty}. Use FEFO Auto-Split or add another batch line.`
            );
          }
          batchStockTracker.set(requestedBatchId, roundMoney(currentBatchStock - qty));
          allocations.push({ batchId: requestedBatchId, allocQty: qty });
        } else {
          // FEFO allocation: earliest expiry date first, then batches without expiry
          const candidateBatches = db
            .prepare(
              `SELECT id, remaining_qty
               FROM batches
               WHERE product_id = ? AND remaining_qty > 0
               ORDER BY CASE WHEN expiry_date = '' THEN 1 ELSE 0 END, expiry_date ASC, id ASC`
            )
            .all(prodId) as Array<{ id: number; remaining_qty: number }>;

          let needed = qty;
          for (const cb of candidateBatches) {
            if (needed <= 0) break;
            const avail = batchStockTracker.has(cb.id) ? batchStockTracker.get(cb.id)! : cb.remaining_qty;
            if (avail <= 0) continue;
            const take = roundMoney(Math.min(needed, avail));
            batchStockTracker.set(cb.id, roundMoney(avail - take));
            allocations.push({ batchId: cb.id, allocQty: take });
            needed = roundMoney(needed - take);
          }

          if (needed > 0.0001) {
            if (!allow_negative_override) {
              throw new HttpError(
                400,
                `Not enough batch stock for "${product.name}". Remaining needed: ${needed}.`
              );
            }
            // Owner negative-stock override: attach deficit to last batch or product-level
            const fallbackBatch = candidateBatches[candidateBatches.length - 1]?.id ?? null;
            allocations.push({ batchId: fallbackBatch, allocQty: needed });
            if (fallbackBatch) {
              const cur = batchStockTracker.get(fallbackBatch) ?? 0;
              batchStockTracker.set(fallbackBatch, roundMoney(cur - needed));
            }
          }
        }

        let effectiveTaxRate = 0;
        if (settings.tax_mode === 'exclusive' || settings.tax_mode === 'inclusive') {
          if (product.tax_setting === 'default') {
            effectiveTaxRate = Number(settings.default_tax_rate) || 0;
          } else if (product.tax_setting === 'custom') {
            effectiveTaxRate = Number(product.custom_tax_rate) || 0;
          }
        }

        let runningBefore = currentProductStock;
        for (const alloc of allocations) {
          const grossLine = roundMoney(alloc.allocQty * unitPrice);
          let lineTax = 0;
          let lineSubtotal = grossLine;
          let lineTotal = grossLine;

          if (effectiveTaxRate > 0) {
            if (settings.tax_mode === 'exclusive') {
              lineTax = roundMoney((grossLine * effectiveTaxRate) / 100);
              lineTotal = roundMoney(grossLine + lineTax);
            } else if (settings.tax_mode === 'inclusive') {
              lineTax = roundMoney(grossLine - grossLine / (1 + effectiveTaxRate / 100));
              lineSubtotal = roundMoney(grossLine - lineTax);
              lineTotal = grossLine;
            }
          }

          subtotal = roundMoney(subtotal + lineSubtotal);
          totalTax = roundMoney(totalTax + lineTax);

          resolvedItems.push({
            product_id: prodId,
            product_name: product.name,
            batch_id: alloc.batchId,
            quantity: alloc.allocQty,
            unit_price: roundMoney(unitPrice),
            tax_rate: effectiveTaxRate,
            tax_amount: lineTax,
            line_total: lineTotal,
            stock_before: runningBefore,
          });
          runningBefore = roundMoney(runningBefore - alloc.allocQty);
        }

        productStockTracker.set(prodId, roundMoney(currentProductStock - qty));
      }

      const rawTotal = roundMoney(subtotal + totalTax);
      const totalAmount = roundMoney(Math.max(0, rawTotal - discount));
      const paidVal = paid_amount === undefined || paid_amount === null ? totalAmount : roundMoney(Number(paid_amount));
      if (!Number.isFinite(paidVal) || paidVal < 0) {
        throw new HttpError(400, 'Paid amount must be zero or positive.');
      }
      if (paidVal > roundMoney(totalAmount + 0.01)) {
        throw new HttpError(400, `Paid amount (${paidVal}) cannot exceed total amount (${totalAmount}).`);
      }

      const balanceDue = roundMoney(Math.max(0, totalAmount - paidVal));
      if (balanceDue > 0.005 && !customer_id) {
        throw new HttpError(400, 'Please select a customer before completing a credit or partial-payment sale.');
      }

      const receiptNo = `RCP-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
      const status = balanceDue <= 0.005 ? 'completed' : 'partial';

      const saleId = db
        .prepare(
          `INSERT INTO sales (receipt_no, customer_id, sale_date, subtotal, discount_amount, tax_amount, total_amount, paid_amount, balance_due, payment_method, status, allow_negative_override, notes, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          receiptNo,
          customer_id ? Number(customer_id) : null,
          String(sale_date),
          subtotal,
          discount,
          totalTax,
          totalAmount,
          paidVal,
          balanceDue,
          String(payment_method).trim() || 'Cash',
          status,
          allow_negative_override ? 1 : 0,
          String(notes).trim(),
          req.user!.username
        ).lastInsertRowid as number;

      for (const item of resolvedItems) {
        db.prepare(
          `INSERT INTO sale_items (sale_id, product_id, batch_id, quantity, unit_price, tax_rate, tax_amount, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          saleId,
          item.product_id,
          item.batch_id,
          item.quantity,
          item.unit_price,
          item.tax_rate,
          item.tax_amount,
          item.line_total
        );

        const nextStock = roundMoney(item.stock_before - item.quantity);
        db.prepare(`UPDATE products SET stock_qty = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`).run(
          nextStock,
          req.user!.username,
          item.product_id
        );

        if (item.batch_id) {
          db.prepare(`UPDATE batches SET remaining_qty = remaining_qty - ? WHERE id = ?`).run(
            item.quantity,
            item.batch_id
          );
        }

        db.prepare(
          `INSERT INTO stock_movements (product_id, batch_id, movement_type, qty_delta, quantity_before, quantity_after, reference_type, reference_id, reason, created_by)
           VALUES (?, ?, 'sale', ?, ?, ?, 'sale', ?, ?, ?)`
        ).run(
          item.product_id,
          item.batch_id,
          -item.quantity,
          item.stock_before,
          nextStock,
          saleId,
          `Sale ${receiptNo}${allow_negative_override ? ' (Owner negative override)' : ''}`,
          req.user!.username
        );
      }

      if (paidVal > 0 && customer_id) {
        db.prepare(
          `INSERT INTO customer_payments (customer_id, sale_id, amount, payment_method, payment_date, notes, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          Number(customer_id),
          saleId,
          paidVal,
          String(payment_method).trim() || 'Cash',
          String(sale_date),
          `Payment on receipt ${receiptNo}`,
          req.user!.username
        );
      }

      logAudit(req.user!.id, req.user!.username, 'create_sale', 'sale', saleId, {
        receiptNo,
        totalAmount,
        paidVal,
        balanceDue,
        allow_negative_override: Boolean(allow_negative_override),
      });

      return db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId);
    });

    res.status(201).json({ sale: createdSale });
  } catch (err) {
    handleError(res, err);
  }
});

// ==========================================
// WHATSAPP RECEIPT DELIVERY
// ==========================================
apiRouter.post('/sales/:id/whatsapp', async (req: AuthenticatedRequest, res) => {
  try {
    const saleId = Number(req.params.id);
    const { phone } = req.body ?? {};
    if (!phone || !String(phone).trim()) {
      throw new HttpError(400, 'Customer phone number with country code is required.');
    }
    const result = await sendWhatsAppReceipt({
      saleId,
      rawPhone: String(phone),
      userId: req.user!.id,
      username: req.user!.username,
    });
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/whatsapp-deliveries/:id/retry', async (req: AuthenticatedRequest, res) => {
  try {
    const deliveryId = Number(req.params.id);
    const existing = db.prepare('SELECT sale_id, recipient_phone FROM whatsapp_deliveries WHERE id = ?').get(deliveryId) as
      | { sale_id: number; recipient_phone: string }
      | undefined;
    if (!existing) throw new HttpError(404, 'WhatsApp delivery record not found.');

    const overridePhone = req.body?.phone ? String(req.body.phone) : existing.recipient_phone;
    const result = await sendWhatsAppReceipt({
      saleId: existing.sale_id,
      rawPhone: overridePhone,
      userId: req.user!.id,
      username: req.user!.username,
      retryDeliveryId: deliveryId,
    });
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/whatsapp-deliveries', (req, res) => {
  try {
    const saleId = req.query.sale_id ? Number(req.query.sale_id) : null;
    const rows = saleId
      ? db.prepare('SELECT * FROM whatsapp_deliveries WHERE sale_id = ? ORDER BY id DESC').all(saleId)
      : db.prepare('SELECT * FROM whatsapp_deliveries ORDER BY id DESC LIMIT 100').all();
    res.json({ deliveries: rows, whatsapp: getPublicWhatsAppStatus() });
  } catch (err) {
    handleError(res, err);
  }
});

// ==========================================
// EXPENSES
// ==========================================
apiRouter.get('/expenses', (_req, res) => {
  try {
    const expenses = db.prepare('SELECT * FROM expenses ORDER BY expense_date DESC, id DESC LIMIT 300').all();
    res.json({ expenses });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/expenses', (req: AuthenticatedRequest, res) => {
  try {
    const {
      expense_date = new Date().toISOString().slice(0, 10),
      category,
      amount,
      payment_method = 'Cash',
      vendor = '',
      notes = '',
    } = req.body ?? {};

    const amt = roundMoney(Number(amount));
    if (!category || !String(category).trim() || !Number.isFinite(amt) || amt <= 0) {
      throw new HttpError(400, 'Expense category and an amount greater than zero are required.');
    }

    const id = db
      .prepare(
        `INSERT INTO expenses (expense_date, category, amount, payment_method, vendor, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        String(expense_date),
        String(category).trim(),
        amt,
        String(payment_method).trim() || 'Cash',
        String(vendor).trim(),
        String(notes).trim(),
        req.user!.username
      ).lastInsertRowid as number;

    logAudit(req.user!.id, req.user!.username, 'create_expense', 'expense', id, { category, amount: amt });
    res.status(201).json({ expense: db.prepare('SELECT * FROM expenses WHERE id = ?').get(id) });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.delete('/expenses/:id', requireOwner, (req: AuthenticatedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM expenses WHERE id = ?').get(id);
    if (!existing) throw new HttpError(404, 'Expense not found.');
    db.prepare('DELETE FROM expenses WHERE id = ?').run(id);
    logAudit(req.user!.id, req.user!.username, 'delete_expense', 'expense', id, existing as Record<string, unknown>);
    res.json({ ok: true });
  } catch (err) {
    handleError(res, err);
  }
});

// ==========================================
// REPORTS
// ==========================================
apiRouter.get('/reports/:type', (req, res) => {
  try {
    const { type } = req.params;
    const startDate = req.query.startDate ? String(req.query.startDate) : '1900-01-01';
    const endDate = req.query.endDate ? String(req.query.endDate) : '2999-12-31';

    if (type === 'sales') {
      const rows = db
        .prepare(
          `SELECT s.receipt_no, s.sale_date, COALESCE(c.name, 'Walk-in Customer') as customer_name,
                  s.payment_method, s.subtotal, s.discount_amount, s.tax_amount, s.total_amount,
                  s.paid_amount, s.balance_due, s.status, s.created_by
           FROM sales s
           LEFT JOIN customers c ON c.id = s.customer_id
           WHERE s.sale_date BETWEEN ? AND ?
           ORDER BY s.sale_date DESC, s.id DESC`
        )
        .all(startDate, endDate);
      return res.json({ rows });
    }

    if (type === 'purchases') {
      const rows = db
        .prepare(
          `SELECT pu.invoice_no, pu.purchase_date, COALESCE(s.name, 'Direct / Unlisted') as supplier_name,
                  pu.subtotal, pu.tax_amount, pu.total_amount, pu.paid_amount, pu.created_by
           FROM purchases pu
           LEFT JOIN suppliers s ON s.id = pu.supplier_id
           WHERE pu.purchase_date BETWEEN ? AND ?
           ORDER BY pu.purchase_date DESC, pu.id DESC`
        )
        .all(startDate, endDate);
      return res.json({ rows });
    }

    if (type === 'current-stock') {
      const rows = db
        .prepare(
          `SELECT sku, name, category, npk_grade, package_size, unit, stock_qty, reorder_level,
                  cost_price, selling_price, ROUND(stock_qty * cost_price, 2) as stock_cost_value,
                  ROUND(stock_qty * selling_price, 2) as stock_retail_value
           FROM products
           WHERE active = 1
           ORDER BY name ASC`
        )
        .all();
      return res.json({ rows });
    }

    if (type === 'low-stock') {
      const rows = db
        .prepare(
          `SELECT sku, name, category, npk_grade, unit, stock_qty, reorder_level,
                  ROUND(MAX(0, reorder_level - stock_qty), 2) as shortage_qty
           FROM products
           WHERE active = 1 AND stock_qty <= reorder_level
           ORDER BY shortage_qty DESC, name ASC`
        )
        .all();
      return res.json({ rows });
    }

    if (type === 'expenses') {
      const rows = db
        .prepare(
          `SELECT expense_date, category, vendor, payment_method, amount, notes, created_by
           FROM expenses
           WHERE expense_date BETWEEN ? AND ?
           ORDER BY expense_date DESC, id DESC`
        )
        .all(startDate, endDate);
      return res.json({ rows });
    }

    if (type === 'customer-balances') {
      const rows = db
        .prepare(
          `SELECT c.name, c.phone, c.address, c.credit_limit,
                  COALESCE(SUM(s.total_amount), 0) as total_billed,
                  COALESCE(SUM(s.paid_amount), 0) as total_paid,
                  COALESCE(SUM(s.balance_due), 0) as outstanding_balance
           FROM customers c
           LEFT JOIN sales s ON s.customer_id = c.id
           GROUP BY c.id
           HAVING outstanding_balance > 0.005 OR total_billed > 0
           ORDER BY outstanding_balance DESC, c.name ASC`
        )
        .all();
      return res.json({ rows });
    }

    if (type === 'stock-movements') {
      const rows = db
        .prepare(
          `SELECT m.created_at, p.sku, p.name as product_name, COALESCE(b.batch_number, '-') as batch_number,
                  m.movement_type, m.qty_delta, m.quantity_before, m.quantity_after, m.reason, m.created_by
           FROM stock_movements m
           JOIN products p ON p.id = m.product_id
           LEFT JOIN batches b ON b.id = m.batch_id
           WHERE date(m.created_at) BETWEEN ? AND ?
           ORDER BY m.id DESC`
        )
        .all(startDate, endDate);
      return res.json({ rows });
    }

    throw new HttpError(400, 'Unknown report type.');
  } catch (err) {
    handleError(res, err);
  }
});

// ==========================================
// SETTINGS, USERS & AUDIT LOGS
// ==========================================
apiRouter.get('/settings', (_req, res) => {
  res.json({ settings: getSettingsRow(), whatsapp: getPublicWhatsAppStatus() });
});

apiRouter.put('/settings', requireOwner, (req: AuthenticatedRequest, res) => {
  try {
    const current = getSettingsRow() as Record<string, unknown>;
    const {
      shop_name = current.shop_name,
      country_region = current.country_region,
      address = current.address,
      gstin = current.gstin,
      plus_code = current.plus_code,
      latitude = current.latitude,
      longitude = current.longitude,
      currency_code = current.currency_code,
      currency_symbol = current.currency_symbol,
      tax_mode = current.tax_mode,
      tax_label = current.tax_label,
      default_tax_rate = current.default_tax_rate,
      units = current.units,
      payment_methods = current.payment_methods,
      expense_categories = current.expense_categories,
      receipt_footer = current.receipt_footer,
      setup_completed = true,
    } = req.body ?? {};

    const taxRate = Number(default_tax_rate);
    const latNum = Number(latitude);
    const lngNum = Number(longitude);
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
      throw new HttpError(400, 'Default tax rate must be between 0 and 100.');
    }
    if (!Number.isFinite(latNum) || latNum < -90 || latNum > 90 || !Number.isFinite(lngNum) || lngNum < -180 || lngNum > 180) {
      throw new HttpError(400, 'Latitude must be -90 to 90 and Longitude must be -180 to 180.');
    }

    db.prepare(
      `UPDATE settings
       SET shop_name = ?, country_region = ?, address = ?, gstin = ?, plus_code = ?, latitude = ?, longitude = ?,
           currency_code = ?, currency_symbol = ?,
           tax_mode = ?, tax_label = ?, default_tax_rate = ?,
           units_json = ?, payment_methods_json = ?, expense_categories_json = ?,
           receipt_footer = ?, setup_completed = ?, updated_by = ?, updated_at = datetime('now')
       WHERE id = 1`
    ).run(
      String(shop_name).trim() || 'HARI HARA FERTILIZERS',
      String(country_region).trim() || 'Jharasangam, Sangareddy, Telangana, India',
      String(address ?? '').trim(),
      String(gstin ?? '').trim(),
      String(plus_code ?? '').trim(),
      latNum,
      lngNum,
      String(currency_code).trim() || 'INR',
      String(currency_symbol).trim() || '₹',
      ['configure_later', 'exclusive', 'inclusive', 'exempt'].includes(String(tax_mode))
        ? String(tax_mode)
        : 'configure_later',
      String(tax_label).trim() || 'GST',
      taxRate,
      JSON.stringify(Array.isArray(units) && units.length ? units : current.units),
      JSON.stringify(Array.isArray(payment_methods) && payment_methods.length ? payment_methods : current.payment_methods),
      JSON.stringify(
        Array.isArray(expense_categories) && expense_categories.length ? expense_categories : current.expense_categories
      ),
      String(receipt_footer).trim(),
      setup_completed ? 1 : 0,
      req.user!.username
    );

    logAudit(req.user!.id, req.user!.username, 'update_settings', 'settings', 1, {
      shop_name,
      country_region,
      latitude: latNum,
      longitude: lngNum,
      currency_symbol,
      tax_mode,
    });

    res.json({ settings: getSettingsRow() });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/users', requireOwner, (_req, res) => {
  const users = db
    .prepare('SELECT id, username, full_name, role, active, created_at, updated_at FROM users ORDER BY id ASC')
    .all();
  res.json({ users });
});

apiRouter.post('/users', requireOwner, (req: AuthenticatedRequest, res) => {
  try {
    const { username, full_name, role = 'staff', password } = req.body ?? {};
    if (!username || !String(username).trim() || !full_name || !String(full_name).trim()) {
      throw new HttpError(400, 'Username and full name are required.');
    }
    if (typeof password !== 'string' || password.length < 6) {
      throw new HttpError(400, 'Password must be at least 6 characters.');
    }
    if (!['owner', 'staff'].includes(role)) {
      throw new HttpError(400, 'Role must be owner or staff.');
    }

    const id = db
      .prepare('INSERT INTO users (username, full_name, role, password_hash) VALUES (?, ?, ?, ?)')
      .run(String(username).trim().toLowerCase(), String(full_name).trim(), role, hashPassword(password))
      .lastInsertRowid as number;

    logAudit(req.user!.id, req.user!.username, 'create_user', 'user', id, {
      username: String(username).trim().toLowerCase(),
      role,
    });

    res
      .status(201)
      .json({ user: db.prepare('SELECT id, username, full_name, role, active, created_at FROM users WHERE id = ?').get(id) });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.put('/users/:id', requireOwner, (req: AuthenticatedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as
      | { id: number; username: string; full_name: string; role: 'owner' | 'staff'; active: number }
      | undefined;
    if (!existing) throw new HttpError(404, 'User not found.');

    const { full_name = existing.full_name, role = existing.role, active = existing.active, password } = req.body ?? {};
    if (!['owner', 'staff'].includes(role)) throw new HttpError(400, 'Role must be owner or staff.');

    // Protect against locking out the last active owner
    if (existing.role === 'owner' && (role !== 'owner' || !active)) {
      const activeOwners = (
        db.prepare(`SELECT COUNT(*) as cnt FROM users WHERE role = 'owner' AND active = 1 AND id != ?`).get(id) as {
          cnt: number;
        }
      ).cnt;
      if (activeOwners === 0) {
        throw new HttpError(400, 'Cannot remove or deactivate the last active Owner account.');
      }
    }

    if (password !== undefined && password !== '') {
      if (typeof password !== 'string' || password.length < 6) {
        throw new HttpError(400, 'New password must be at least 6 characters.');
      }
      db.prepare(
        `UPDATE users SET full_name = ?, role = ?, active = ?, password_hash = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(String(full_name).trim(), role, active ? 1 : 0, hashPassword(password), id);
    } else {
      db.prepare(`UPDATE users SET full_name = ?, role = ?, active = ?, updated_at = datetime('now') WHERE id = ?`).run(
        String(full_name).trim(),
        role,
        active ? 1 : 0,
        id
      );
    }

    logAudit(req.user!.id, req.user!.username, 'update_user', 'user', id, { role, active: Boolean(active) });
    res.json({
      user: db.prepare('SELECT id, username, full_name, role, active, created_at, updated_at FROM users WHERE id = ?').get(id),
    });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/audit-logs', requireOwner, (_req, res) => {
  const logs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 200').all();
  res.json({ logs });
});
