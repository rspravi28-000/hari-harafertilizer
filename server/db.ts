import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const DB_PATH = process.env.AGRICORE_DB_PATH
  ? path.resolve(process.env.AGRICORE_DB_PATH)
  : path.join(DATA_DIR, 'fertilizer-shop.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function runInTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback error if transaction already closed
    }
    throw err;
  }
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      shop_name TEXT NOT NULL DEFAULT 'HARI HARA FERTILIZERS',
      country_region TEXT NOT NULL DEFAULT 'Jharasangam, Sangareddy, Telangana, India',
      address TEXT NOT NULL DEFAULT 'Shop no 4-69, Vill. & Mdl. Jharasangam, Dist. Sangareddy, Telangana - 502246, India',
      gstin TEXT NOT NULL DEFAULT '36JHAPS7130H1Z4',
      plus_code TEXT NOT NULL DEFAULT 'Qp77+888',
      latitude REAL NOT NULL DEFAULT 17.763477,
      longitude REAL NOT NULL DEFAULT 77.713225,
      currency_code TEXT NOT NULL DEFAULT 'INR',
      currency_symbol TEXT NOT NULL DEFAULT '₹',
      tax_mode TEXT NOT NULL DEFAULT 'configure_later',
      tax_label TEXT NOT NULL DEFAULT 'GST',
      default_tax_rate REAL NOT NULL DEFAULT 0,
      units_json TEXT NOT NULL DEFAULT '["kg","g","L","mL","bag","bottle","packet","ton"]',
      payment_methods_json TEXT NOT NULL DEFAULT '["Cash","Card","Bank / UPI","Mobile Money","Credit (Pay Later)"]',
      expense_categories_json TEXT NOT NULL DEFAULT '["Transport & Freight","Rent & Utilities","Staff Wages","Packaging & Supplies","Maintenance","Other"]',
      receipt_footer TEXT NOT NULL DEFAULT 'HARI HARA FERTILIZERS • Seeds and Pesticides. Store fertilizers in a cool, dry place.',
      setup_completed INTEGER NOT NULL DEFAULT 0,
      updated_by TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('owner', 'staff')),
      password_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      contact_person TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      address TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      sku TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      npk_grade TEXT DEFAULT '',
      package_size REAL NOT NULL DEFAULT 1,
      unit TEXT NOT NULL DEFAULT 'bag',
      manufacturer TEXT DEFAULT '',
      cost_price REAL NOT NULL DEFAULT 0,
      selling_price REAL NOT NULL DEFAULT 0,
      tax_setting TEXT NOT NULL DEFAULT 'default' CHECK (tax_setting IN ('default', 'exempt', 'custom')),
      custom_tax_rate REAL NOT NULL DEFAULT 0,
      reorder_level REAL NOT NULL DEFAULT 10,
      stock_qty REAL NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS purchases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_no TEXT NOT NULL,
      supplier_id INTEGER REFERENCES suppliers(id),
      purchase_date TEXT NOT NULL,
      subtotal REAL NOT NULL DEFAULT 0,
      tax_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      paid_amount REAL NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS areas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      building_type TEXT NOT NULL DEFAULT 'warehouse',
      description TEXT DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      area_id INTEGER REFERENCES areas(id),
      batch_number TEXT NOT NULL DEFAULT '',
      manufacturer TEXT DEFAULT '',
      supplier_id INTEGER REFERENCES suppliers(id),
      purchase_id INTEGER REFERENCES purchases(id),
      initial_qty REAL NOT NULL DEFAULT 0,
      remaining_qty REAL NOT NULL DEFAULT 0,
      unit_cost REAL NOT NULL DEFAULT 0,
      mfg_date TEXT DEFAULT '',
      expiry_date TEXT DEFAULT '',
      received_at TEXT NOT NULL DEFAULT (date('now')),
      notes TEXT DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS purchase_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      purchase_id INTEGER NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      batch_id INTEGER REFERENCES batches(id),
      area_id INTEGER REFERENCES areas(id),
      manufacturer TEXT DEFAULT '',
      batch_number TEXT DEFAULT '',
      mfg_date TEXT DEFAULT '',
      expiry_date TEXT DEFAULT '',
      quantity REAL NOT NULL,
      unit_cost REAL NOT NULL,
      line_total REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      address TEXT DEFAULT '',
      credit_limit REAL NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_no TEXT NOT NULL UNIQUE,
      customer_id INTEGER REFERENCES customers(id),
      sale_date TEXT NOT NULL,
      subtotal REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      tax_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      paid_amount REAL NOT NULL DEFAULT 0,
      balance_due REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'completed',
      allow_negative_override INTEGER NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sale_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      batch_id INTEGER REFERENCES batches(id),
      quantity REAL NOT NULL,
      unit_price REAL NOT NULL,
      tax_rate REAL NOT NULL DEFAULT 0,
      tax_amount REAL NOT NULL DEFAULT 0,
      line_total REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customer_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      sale_id INTEGER REFERENCES sales(id),
      amount REAL NOT NULL,
      payment_method TEXT NOT NULL,
      payment_date TEXT NOT NULL,
      notes TEXT DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      batch_id INTEGER REFERENCES batches(id),
      movement_type TEXT NOT NULL CHECK (movement_type IN ('purchase', 'sale', 'return', 'damage', 'expiry', 'correction')),
      qty_delta REAL NOT NULL,
      quantity_before REAL NOT NULL,
      quantity_after REAL NOT NULL,
      reference_type TEXT DEFAULT '',
      reference_id INTEGER,
      reason TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      expense_date TEXT NOT NULL,
      category TEXT NOT NULL,
      amount REAL NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      vendor TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      username TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      details_json TEXT DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS whatsapp_deliveries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
      receipt_no TEXT NOT NULL,
      recipient_phone TEXT NOT NULL,
      message_mode TEXT NOT NULL DEFAULT 'template',
      message_preview TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'successful', 'failed')),
      provider_message_id TEXT DEFAULT '',
      provider_status_detail TEXT DEFAULT '',
      error_message TEXT DEFAULT '',
      attempt_count INTEGER NOT NULL DEFAULT 1,
      sent_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      confirmed_at TEXT DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_products_sku ON products(sku);
    CREATE INDEX IF NOT EXISTS idx_batches_product ON batches(product_id);
    CREATE INDEX IF NOT EXISTS idx_movements_product ON stock_movements(product_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(sale_date);
    CREATE INDEX IF NOT EXISTS idx_purchases_date ON purchases(purchase_date);
    CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);
    CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_whatsapp_sale ON whatsapp_deliveries(sale_id, id);
  `);

  ensureColumn('settings', 'address', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('settings', 'gstin', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('settings', 'plus_code', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('settings', 'latitude', 'REAL NOT NULL DEFAULT 17.763477');
  ensureColumn('settings', 'longitude', 'REAL NOT NULL DEFAULT 77.713225');
  ensureColumn('products', 'manufacturer', "TEXT DEFAULT ''");
  ensureColumn('batches', 'manufacturer', "TEXT DEFAULT ''");
  ensureColumn('batches', 'mfg_date', "TEXT DEFAULT ''");
  ensureColumn('batches', 'area_id', 'INTEGER REFERENCES areas(id)');
  ensureColumn('purchase_items', 'manufacturer', "TEXT DEFAULT ''");
  ensureColumn('purchase_items', 'mfg_date', "TEXT DEFAULT ''");
  ensureColumn('purchase_items', 'area_id', 'INTEGER REFERENCES areas(id)');

  seedInitialData();
}

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function logAudit(
  userId: number | null,
  username: string,
  action: string,
  entityType: string,
  entityId: number | null,
  details: Record<string, unknown> = {}
): void {
  db.prepare(
    `INSERT INTO audit_logs (user_id, username, action, entity_type, entity_id, details_json)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(userId, username, action, entityType, entityId, JSON.stringify(details));
}

function seedInitialData(): void {
  const settingsRow = db.prepare('SELECT id, shop_name FROM settings WHERE id = 1').get() as
    | { id: number; shop_name: string }
    | undefined;
  if (!settingsRow) {
    db.prepare(`INSERT INTO settings (id, updated_by) VALUES (1, 'system')`).run();
  } else if (settingsRow.shop_name === '[SHOP NAME]') {
    // Upgrade unconfigured placeholder settings to the owner's real shop details from photo
    db.prepare(
      `UPDATE settings
       SET shop_name = 'HARI HARA FERTILIZERS',
           country_region = 'Jharasangam, Sangareddy, Telangana, India',
           address = 'Shop no 4-69, Vill. & Mdl. Jharasangam, Dist. Sangareddy, Telangana - 502246, India',
           gstin = '36JHAPS7130H1Z4',
           plus_code = 'Qp77+888',
           latitude = 17.763477,
           longitude = 77.713225,
           currency_code = 'INR',
           currency_symbol = '₹',
           tax_label = 'GST'
       WHERE id = 1`
    ).run();
  }

  const userCount = (db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number }).cnt;
  if (userCount === 0) {
    db.prepare(
      `INSERT INTO users (username, full_name, role, password_hash) VALUES (?, ?, ?, ?)`
    ).run('owner', 'Shop Owner (Sample)', 'owner', hashPassword('owner123'));

    db.prepare(
      `INSERT INTO users (username, full_name, role, password_hash) VALUES (?, ?, ?, ?)`
    ).run('staff', 'Counter Staff (Sample)', 'staff', hashPassword('staff123'));
  }

  const areaCount = (db.prepare('SELECT COUNT(*) as cnt FROM areas').get() as { cnt: number }).cnt;
  if (areaCount === 0) {
    const defaultAreas = [
      {
        code: 'shop_floor',
        name: 'Shop Floor',
        building_type: 'showroom',
        description: 'Retail counter & fast-moving fertilizer display',
        sort_order: 1,
      },
      {
        code: 'storage_room',
        name: 'Storage Room',
        building_type: 'storage',
        description: 'Micronutrients, liquid bio-boosters & packaged stock',
        sort_order: 2,
      },
      {
        code: 'warehouse',
        name: 'Warehouse',
        building_type: 'warehouse',
        description: 'Bulk Urea, DAP, NPK & Potash pallet storage',
        sort_order: 3,
      },
      {
        code: 'receiving',
        name: 'Receiving Area',
        building_type: 'receiving',
        description: 'Inbound delivery bay & batch inspection staging',
        sort_order: 4,
      },
    ];
    for (const a of defaultAreas) {
      db.prepare(
        `INSERT INTO areas (code, name, building_type, description, sort_order) VALUES (?, ?, ?, ?, ?)`
      ).run(a.code, a.name, a.building_type, a.description, a.sort_order);
    }
  }

  const areaByCode = (code: string): number | null => {
    const row = db.prepare('SELECT id FROM areas WHERE code = ?').get(code) as { id: number } | undefined;
    return row?.id ?? null;
  };

  // Backfill any unlocated [SAMPLE] batches in an existing DB so the campus buildings show accurate sample state
  const shopFloorId = areaByCode('shop_floor');
  const storageRoomId = areaByCode('storage_room');
  const warehouseId = areaByCode('warehouse');
  if (shopFloorId && storageRoomId && warehouseId) {
    db.prepare(
      `UPDATE batches SET area_id = ?
       WHERE area_id IS NULL AND notes = 'Sample batch'
         AND product_id IN (SELECT id FROM products WHERE sku IN ('FER-DAP-1846'))`
    ).run(shopFloorId);
    db.prepare(
      `UPDATE batches SET area_id = ?
       WHERE area_id IS NULL AND notes = 'Sample batch'
         AND product_id IN (SELECT id FROM products WHERE sku IN ('MIC-ZN-12', 'BIO-HUM-1L'))`
    ).run(storageRoomId);
    db.prepare(
      `UPDATE batches SET area_id = ?
       WHERE area_id IS NULL AND notes = 'Sample batch'`
    ).run(warehouseId);
  }

  const productCount = (db.prepare('SELECT COUNT(*) as cnt FROM products').get() as { cnt: number }).cnt;
  if (productCount === 0) {
    runInTransaction(() => {
      const sup1 = db
        .prepare(
          `INSERT INTO suppliers (name, contact_person, phone, email, address, notes, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          '[SAMPLE] GreenField Agro Distributors',
          'R. Mehta',
          '+00-000-000-0101',
          'orders@greenfield-sample.local',
          'Industrial Agri Park, Plot 14',
          'Sample supplier record — edit or replace with your real distributor.',
          'system'
        ).lastInsertRowid as number;

      const sup2 = db
        .prepare(
          `INSERT INTO suppliers (name, contact_person, phone, email, address, notes, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          '[SAMPLE] BioTerra Nutrients Co.',
          'A. Patel',
          '+00-000-000-0202',
          'supply@bioterra-sample.local',
          'Agri Logistics Hub, Warehouse 7',
          'Sample supplier for micronutrients and bio-fertilizers.',
          'system'
        ).lastInsertRowid as number;

      const sampleProducts = [
        {
          name: '[SAMPLE] Urea Granular (46% N)',
          sku: 'FER-UREA-46',
          category: 'Nitrogenous',
          npk_grade: '46-0-0',
          package_size: 50,
          unit: 'kg',
          manufacturer: '[SAMPLE] NitroCorp Agro',
          cost_price: 22.0,
          selling_price: 26.5,
          tax_setting: 'default',
          reorder_level: 15,
          stock_qty: 42,
          batch_number: 'LOT-UREA-2601',
          supplier_id: sup1,
          mfg_date: '2026-01-15',
          expiry_date: '2028-06-30',
        },
        {
          name: '[SAMPLE] DAP 18-46-0',
          sku: 'FER-DAP-1846',
          category: 'Phosphatic',
          npk_grade: '18-46-0',
          package_size: 50,
          unit: 'kg',
          manufacturer: '[SAMPLE] PhosAgro Works',
          cost_price: 31.0,
          selling_price: 36.0,
          tax_setting: 'default',
          reorder_level: 12,
          stock_qty: 9,
          batch_number: 'LOT-DAP-2602',
          supplier_id: sup1,
          mfg_date: '2026-02-01',
          expiry_date: '2028-09-15',
        },
        {
          name: '[SAMPLE] NPK Balanced Complex 19-19-19',
          sku: 'FER-NPK-1919',
          category: 'NPK Complex',
          npk_grade: '19-19-19',
          package_size: 25,
          unit: 'kg',
          manufacturer: '[SAMPLE] NutriBlend Industries',
          cost_price: 24.0,
          selling_price: 29.0,
          tax_setting: 'default',
          reorder_level: 10,
          stock_qty: 24,
          batch_number: 'LOT-NPK-2603',
          supplier_id: sup1,
          mfg_date: '2026-03-10',
          expiry_date: '2027-11-20',
        },
        {
          name: '[SAMPLE] Chelated Zinc EDTA 12%',
          sku: 'MIC-ZN-12',
          category: 'Micronutrients',
          npk_grade: 'Zn 12% EDTA',
          package_size: 1,
          unit: 'kg',
          manufacturer: '[SAMPLE] BioTerra Nutrients Co.',
          cost_price: 8.5,
          selling_price: 12.0,
          tax_setting: 'default',
          reorder_level: 8,
          stock_qty: 6,
          batch_number: 'LOT-ZN-2604',
          supplier_id: sup2,
          mfg_date: '2026-04-05',
          expiry_date: '2027-02-15',
        },
        {
          name: '[SAMPLE] Liquid Seaweed & Humic Bio-Booster',
          sku: 'BIO-HUM-1L',
          category: 'Organic & Bio',
          npk_grade: 'Humic 12% + Seaweed',
          package_size: 1,
          unit: 'L',
          manufacturer: '[SAMPLE] BioTerra Nutrients Co.',
          cost_price: 6.2,
          selling_price: 9.5,
          tax_setting: 'exempt',
          reorder_level: 10,
          stock_qty: 18,
          batch_number: 'LOT-BIO-2605',
          supplier_id: sup2,
          mfg_date: '',
          expiry_date: '2027-04-01',
        },
      ];

      const sampleProductIds = new Map<string, number>();
      const sampleBatchIds = new Map<string, number>();
      const samplePurchaseTotal = Math.round(
        sampleProducts.reduce((total, product) => total + product.stock_qty * product.cost_price, 0) * 100
      ) / 100;
      const today = new Date().toISOString().slice(0, 10);
      const purId = db
        .prepare(
          `INSERT INTO purchases (invoice_no, supplier_id, purchase_date, subtotal, tax_amount, total_amount, paid_amount, notes, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          'SAMPLE-PO-001',
          sup1,
          today,
          samplePurchaseTotal,
          0,
          samplePurchaseTotal,
          samplePurchaseTotal,
          'Initial sample opening stock purchase',
          'system'
        )
        .lastInsertRowid as number;

      for (const p of sampleProducts) {
        const prodId = db
          .prepare(
            `INSERT INTO products (name, sku, category, npk_grade, package_size, unit, manufacturer, cost_price, selling_price, tax_setting, custom_tax_rate, reorder_level, stock_qty, created_by, updated_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'system', 'system')`
          )
          .run(
            p.name,
            p.sku,
            p.category,
            p.npk_grade,
            p.package_size,
            p.unit,
            p.manufacturer,
            p.cost_price,
            p.selling_price,
            p.tax_setting,
            p.reorder_level,
            p.stock_qty
          ).lastInsertRowid as number;
        sampleProductIds.set(p.sku, prodId);

        const sampleAreaId =
          p.sku === 'FER-DAP-1846'
            ? shopFloorId
            : p.sku === 'MIC-ZN-12' || p.sku === 'BIO-HUM-1L'
            ? storageRoomId
            : warehouseId;

        const batchId = db
          .prepare(
            `INSERT INTO batches (product_id, area_id, batch_number, manufacturer, supplier_id, purchase_id, initial_qty, remaining_qty, unit_cost, mfg_date, expiry_date, received_at, notes, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'system')`
          )
          .run(
            prodId,
            sampleAreaId,
            p.batch_number,
            p.manufacturer,
            p.supplier_id,
            purId,
            p.stock_qty,
            p.stock_qty,
            p.cost_price,
            p.mfg_date,
            p.expiry_date,
            today,
            'Sample batch'
          ).lastInsertRowid as number;
        sampleBatchIds.set(p.sku, batchId);

        db.prepare(
          `INSERT INTO purchase_items (purchase_id, product_id, batch_id, area_id, manufacturer, batch_number, mfg_date, expiry_date, quantity, unit_cost, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          purId,
          prodId,
          batchId,
          sampleAreaId,
          p.manufacturer,
          p.batch_number,
          p.mfg_date,
          p.expiry_date,
          p.stock_qty,
          p.cost_price,
          p.stock_qty * p.cost_price
        );

        db.prepare(
          `INSERT INTO stock_movements (product_id, batch_id, movement_type, qty_delta, quantity_before, quantity_after, reference_type, reference_id, reason, created_by)
           VALUES (?, ?, 'purchase', ?, 0, ?, 'purchase', ?, 'Sample opening stock', 'system')`
        ).run(prodId, batchId, p.stock_qty, p.stock_qty, purId);
      }

      const cust1 = db
        .prepare(
          `INSERT INTO customers (name, phone, address, credit_limit, notes, created_by)
           VALUES (?, ?, ?, ?, ?, 'system')`
        )
        .run(
          '[SAMPLE] Sunrise Valley Farm',
          '+00-000-000-0303',
          'North Ridge Road, Plot 4',
          500,
          'Sample credit customer'
        ).lastInsertRowid as number;

      // Sample partial-credit sale so unpaid customer balance is visible on Dashboard
      const sampleNpkProductId = sampleProductIds.get('FER-NPK-1919');
      const sampleNpkBatchId = sampleBatchIds.get('FER-NPK-1919');
      if (sampleNpkProductId === undefined || sampleNpkBatchId === undefined) {
        throw new Error('NPK sample product or batch was not created.');
      }
      const saleId = db
        .prepare(
          `INSERT INTO sales (receipt_no, customer_id, sale_date, subtotal, discount_amount, tax_amount, total_amount, paid_amount, balance_due, payment_method, status, notes, created_by)
           VALUES (?, ?, ?, ?, 0, 0, ?, ?, ?, 'Credit (Pay Later)', 'partial', 'Sample credit sale for demonstration', 'system')`
        )
        .run('RCP-SAMPLE-001', cust1, today, 145, 145, 60, 85).lastInsertRowid as number;

      db.prepare(
        `INSERT INTO sale_items (sale_id, product_id, batch_id, quantity, unit_price, tax_rate, tax_amount, line_total)
         VALUES (?, ?, ?, 5, 29, 0, 0, 145)`
      ).run(saleId, sampleNpkProductId, sampleNpkBatchId);

      // Update NPK product & batch stock for that sample sale
      db.prepare(`UPDATE batches SET remaining_qty = remaining_qty - 5 WHERE id = ?`).run(sampleNpkBatchId);
      db.prepare(`UPDATE products SET stock_qty = stock_qty - 5 WHERE id = ?`).run(sampleNpkProductId);
      db.prepare(
        `INSERT INTO stock_movements (product_id, batch_id, movement_type, qty_delta, quantity_before, quantity_after, reference_type, reference_id, reason, created_by)
         VALUES (?, ?, 'sale', -5, 24, 19, 'sale', ?, 'Sample sale RCP-SAMPLE-001', 'system')`
      ).run(sampleNpkProductId, sampleNpkBatchId, saleId);

      db.prepare(
        `INSERT INTO customer_payments (customer_id, sale_id, amount, payment_method, payment_date, notes, created_by)
         VALUES (?, ?, 60, 'Cash', ?, 'Sample initial deposit', 'system')`
      ).run(cust1, saleId, today);

      db.prepare(
        `INSERT INTO expenses (expense_date, category, amount, payment_method, vendor, notes, created_by)
         VALUES (?, 'Transport & Freight', 45.0, 'Cash', 'Local Carrier (Sample)', 'Sample fertilizer delivery cartage', 'system')`
      ).run(today);

      logAudit(null, 'system', 'seed_sample_data', 'system', null, {
        note: 'Created clearly labeled [SAMPLE] records for demonstration',
      });
    });
  }
}

