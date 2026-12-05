import type { SearchResultItem } from './components/GlobalSearch';
import type {
  AuditLog,
  Batch,
  Customer,
  DashboardAreaBatch,
  DashboardAreaSummary,
  Expense,
  Product,
  Purchase,
  PurchaseItem,
  Sale,
  SaleItem,
  ShopArea,
  ShopSettings,
  StockMovement,
  Supplier,
  User,
  UserRole,
  WhatsAppDelivery,
  WhatsAppStatusInfo,
} from './types';

const STORAGE_KEY = 'hari_hara_fertilizers_demo_v1';

interface CustomerPaymentRecord {
  id: number;
  customer_id: number;
  sale_id: number | null;
  amount: number;
  payment_method: string;
  payment_date: string;
  notes: string;
  created_by: string;
  created_at: string;
}

interface DemoDbState {
  version: number;
  sessionUser: User | null;
  settings: ShopSettings;
  areas: ShopArea[];
  products: Product[];
  batches: Batch[];
  stockMovements: StockMovement[];
  suppliers: Supplier[];
  purchases: Array<Omit<Purchase, 'items'>>;
  purchaseItems: Array<PurchaseItem & { purchase_id: number }>;
  customers: Customer[];
  sales: Sale[];
  saleItems: SaleItem[];
  customerPayments: CustomerPaymentRecord[];
  expenses: Expense[];
  whatsappDeliveries: WhatsAppDelivery[];
  auditLogs: AuditLog[];
  nextIds: Record<string, number>;
}

const DEMO_WHATSAPP_STATUS: WhatsAppStatusInfo = {
  configured: false,
  apiVersion: 'demo-preview',
  messageMode: 'template',
  templateName: 'shop_receipt',
  webhookConfigured: false,
};

function roundMoney(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

function nowISO(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function futureDate(daysAhead: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

function allocId(db: DemoDbState, table: string): number {
  const current = db.nextIds[table] ?? 1;
  db.nextIds[table] = current + 1;
  return current;
}

function pushAudit(
  db: DemoDbState,
  action: string,
  entityType: string,
  entityId: number | null,
  details: Record<string, unknown> = {}
): void {
  const actor = db.sessionUser;
  db.auditLogs.unshift({
    id: allocId(db, 'auditLogs'),
    user_id: actor?.id ?? null,
    username: actor?.username ?? 'demo',
    action,
    entity_type: entityType,
    entity_id: entityId,
    details_json: JSON.stringify(details),
    created_at: nowISO(),
  });
  if (db.auditLogs.length > 200) {
    db.auditLogs = db.auditLogs.slice(0, 200);
  }
}

function buildInitialDemoState(): DemoDbState {
  const today = todayStr();
  const timestamp = nowISO();

  const db: DemoDbState = {
    version: 1,
    sessionUser: null,
    settings: {
      shop_name: 'HARI HARA FERTILIZERS',
      country_region: 'Jharasangam, Sangareddy, Telangana, India',
      address: 'Shop no 4-69, Vill. & Mdl. Jharasangam, Dist. Sangareddy, Telangana - 502246, India',
      gstin: '36JHAPS7130H1Z4',
      plus_code: 'Qp77+888',
      latitude: 17.763477,
      longitude: 77.713225,
      currency_code: 'INR',
      currency_symbol: '₹',
      tax_mode: 'configure_later',
      tax_label: 'GST',
      default_tax_rate: 5,
      units: ['kg', 'bag', 'sack', 'ton', 'L', 'ml', 'bottle', 'packet', 'g'],
      payment_methods: ['Cash', 'Card', 'Bank Transfer', 'UPI / Mobile', 'Credit (Pay Later)'],
      expense_categories: [
        'Transport & Freight',
        'Shop Rent',
        'Electricity & Water',
        'Staff Wages',
        'Loading & Unloading',
        'Packaging & Bags',
        'Repairs & Maintenance',
        'Other',
      ],
      receipt_footer: 'Thank you for shopping at HARI HARA FERTILIZERS (Demo Receipt).',
      setup_completed: true,
      updated_by: 'demo-seed',
      updated_at: timestamp,
    },
    areas: [
      {
        id: 1,
        code: 'shop_floor',
        name: 'Shop Floor',
        building_type: 'showroom',
        description: 'Retail counter, hybrid seeds & fast-moving fertilizer display',
        sort_order: 1,
      },
      {
        id: 2,
        code: 'storage_room',
        name: 'Storage Room',
        building_type: 'storage',
        description: 'Pesticides, micronutrients, liquid bio-boosters & small packs',
        sort_order: 2,
      },
      {
        id: 3,
        code: 'warehouse',
        name: 'Warehouse',
        building_type: 'warehouse',
        description: 'Bulk Urea, DAP, NPK, Potash & paddy seed sack pallets',
        sort_order: 3,
      },
      {
        id: 4,
        code: 'receiving',
        name: 'Receiving Area',
        building_type: 'receiving',
        description: 'Inbound delivery bay & batch inspection staging',
        sort_order: 4,
      },
    ],
    suppliers: [
      {
        id: 1,
        name: '[DEMO] Coromandel & GreenField Distributors',
        contact_person: 'R. Mehta',
        phone: '+91-98480-00101',
        email: 'orders@greenfield-demo.local',
        address: 'Agri Input Market Yard, Sangareddy',
        notes: 'Bulk fertilizers (Urea, DAP, NPK, MOP)',
        active: 1,
        created_by: 'demo-seed',
      },
      {
        id: 2,
        name: '[DEMO] Kisan Hybrid Seeds Corp',
        contact_person: 'S. Rao',
        phone: '+91-98480-00202',
        email: 'seeds@kisanseeds-demo.local',
        address: 'Seed Processing Park, Medak Road',
        notes: 'Certified Cotton, Paddy, and Maize hybrid seeds',
        active: 1,
        created_by: 'demo-seed',
      },
      {
        id: 3,
        name: '[DEMO] CropShield AgroChem & Bio Co.',
        contact_person: 'A. Patel',
        phone: '+91-98480-00303',
        email: 'supply@cropshield-demo.local',
        address: 'Agri Logistics Hub, Warehouse 7',
        notes: 'Insecticides, fungicides, herbicides & micronutrients',
        active: 1,
        created_by: 'demo-seed',
      },
    ],
    products: [],
    batches: [],
    stockMovements: [],
    purchases: [],
    purchaseItems: [],
    customers: [
      {
        id: 1,
        name: 'Sunrise Valley Farm',
        phone: '+91-98491-11223',
        email: 'sunrise.farm@demo.local',
        address: 'North Ridge Road, Jharasangam',
        credit_limit: 25000,
        notes: 'Regular seasonal buyer (Cotton & Paddy)',
        active: 1,
      },
      {
        id: 2,
        name: 'Ramesh Reddy Agro Farms',
        phone: '+91-99512-44556',
        email: 'ramesh.farms@demo.local',
        address: 'Bardipur Village, Plot 12',
        credit_limit: 15000,
        notes: 'Prefers UPI or Cash billing',
        active: 1,
      },
    ],
    sales: [],
    saleItems: [],
    customerPayments: [],
    expenses: [
      {
        id: 1,
        expense_date: today,
        category: 'Transport & Freight',
        amount: 650,
        payment_method: 'Cash',
        vendor: 'Sri Sai Transport (Demo)',
        notes: 'Inbound fertilizer & seed bag unloading cartage',
        created_by: 'demo',
      },
    ],
    whatsappDeliveries: [],
    auditLogs: [],
    nextIds: {
      areas: 5,
      suppliers: 4,
      customers: 3,
      expenses: 2,
      products: 1,
      batches: 1,
      purchases: 1,
      purchaseItems: 1,
      stockMovements: 1,
      sales: 1,
      saleItems: 1,
      customerPayments: 1,
      whatsappDeliveries: 1,
      auditLogs: 1,
    },
  };

  const sampleSeedItems: Array<{
    name: string;
    sku: string;
    category: string;
    npk_grade: string;
    package_size: number;
    unit: string;
    manufacturer: string;
    cost_price: number;
    selling_price: number;
    tax_setting: 'default' | 'exempt' | 'custom';
    reorder_level: number;
    qty: number;
    supplier_id: number;
    area_id: number;
    batch_number: string;
    mfg_date: string;
    expiry_date: string;
  }> = [
    // Fertilizers
    {
      name: 'Urea Granular (46% N)',
      sku: 'FER-UREA-46',
      category: 'Nitrogenous',
      npk_grade: '46-0-0',
      package_size: 45,
      unit: 'bag',
      manufacturer: 'IFFCO / NitroCorp (Demo)',
      cost_price: 250,
      selling_price: 280,
      tax_setting: 'default',
      reorder_level: 15,
      qty: 42,
      supplier_id: 1,
      area_id: 3,
      batch_number: 'LOT-UREA-2601',
      mfg_date: '2026-01-15',
      expiry_date: futureDate(420),
    },
    {
      name: 'DAP 18-46-0 (Di-Ammonium Phosphate)',
      sku: 'FER-DAP-1846',
      category: 'Phosphatic',
      npk_grade: '18-46-0',
      package_size: 50,
      unit: 'bag',
      manufacturer: 'Coromandel Gromor (Demo)',
      cost_price: 1260,
      selling_price: 1350,
      tax_setting: 'default',
      reorder_level: 12,
      qty: 9,
      supplier_id: 1,
      area_id: 1,
      batch_number: 'LOT-DAP-2602',
      mfg_date: '2026-02-01',
      expiry_date: futureDate(380),
    },
    {
      name: 'NPK Balanced Complex 19-19-19',
      sku: 'FER-NPK-1919',
      category: 'NPK Complex',
      npk_grade: '19-19-19',
      package_size: 25,
      unit: 'bag',
      manufacturer: 'NutriBlend Agro (Demo)',
      cost_price: 920,
      selling_price: 1050,
      tax_setting: 'default',
      reorder_level: 10,
      qty: 24,
      supplier_id: 1,
      area_id: 3,
      batch_number: 'LOT-NPK-2603',
      mfg_date: '2026-03-10',
      expiry_date: futureDate(260),
    },
    {
      name: 'MOP Muriate of Potash (0-0-60)',
      sku: 'FER-MOP-0060',
      category: 'Potassic',
      npk_grade: '0-0-60',
      package_size: 50,
      unit: 'bag',
      manufacturer: 'IPL Potash (Demo)',
      cost_price: 1520,
      selling_price: 1680,
      tax_setting: 'default',
      reorder_level: 10,
      qty: 22,
      supplier_id: 1,
      area_id: 3,
      batch_number: 'LOT-MOP-2604',
      mfg_date: '2026-02-20',
      expiry_date: futureDate(500),
    },
    {
      name: 'Chelated Zinc EDTA 12%',
      sku: 'MIC-ZN-12',
      category: 'Micronutrients',
      npk_grade: 'Zn 12% EDTA',
      package_size: 1,
      unit: 'kg',
      manufacturer: 'CropShield Bio (Demo)',
      cost_price: 420,
      selling_price: 540,
      tax_setting: 'default',
      reorder_level: 8,
      qty: 6,
      supplier_id: 3,
      area_id: 2,
      batch_number: 'LOT-ZN-2605',
      mfg_date: '2026-04-05',
      expiry_date: futureDate(28),
    },
    {
      name: 'Liquid Seaweed & Humic Bio-Booster',
      sku: 'BIO-HUM-1L',
      category: 'Organic & Bio',
      npk_grade: 'Humic 12% + Seaweed',
      package_size: 1,
      unit: 'L',
      manufacturer: 'CropShield Bio (Demo)',
      cost_price: 380,
      selling_price: 490,
      tax_setting: 'exempt',
      reorder_level: 10,
      qty: 18,
      supplier_id: 3,
      area_id: 2,
      batch_number: 'LOT-BIO-2606',
      mfg_date: '2026-05-01',
      expiry_date: futureDate(210),
    },
    // Seeds
    {
      name: 'Hybrid Bt Cotton Seeds (BG-II)',
      sku: 'SED-COT-450',
      category: 'Seeds',
      npk_grade: 'BG-II • 98% Germ.',
      package_size: 450,
      unit: 'packet',
      manufacturer: 'Kisan Hybrid Seeds (Demo)',
      cost_price: 740,
      selling_price: 864,
      tax_setting: 'exempt',
      reorder_level: 12,
      qty: 35,
      supplier_id: 2,
      area_id: 1,
      batch_number: 'LOT-SED-COT01',
      mfg_date: '2026-04-12',
      expiry_date: futureDate(240),
    },
    {
      name: 'Paddy Rice Seeds (MTU-1010)',
      sku: 'SED-PAD-25KG',
      category: 'Seeds',
      npk_grade: 'Certified Kharif Seed',
      package_size: 25,
      unit: 'bag',
      manufacturer: 'Kisan Hybrid Seeds (Demo)',
      cost_price: 1050,
      selling_price: 1220,
      tax_setting: 'exempt',
      reorder_level: 8,
      qty: 20,
      supplier_id: 2,
      area_id: 3,
      batch_number: 'LOT-SED-PAD02',
      mfg_date: '2026-05-10',
      expiry_date: futureDate(300),
    },
    {
      name: 'Hybrid Maize / Corn Seeds (NK-6240)',
      sku: 'SED-MAI-5KG',
      category: 'Seeds',
      npk_grade: 'F1 High-Yield Hybrid',
      package_size: 5,
      unit: 'bag',
      manufacturer: 'Kisan Hybrid Seeds (Demo)',
      cost_price: 1380,
      selling_price: 1580,
      tax_setting: 'exempt',
      reorder_level: 10,
      qty: 11,
      supplier_id: 2,
      area_id: 1,
      batch_number: 'LOT-SED-MAI03',
      mfg_date: '2026-06-01',
      expiry_date: futureDate(320),
    },
    // Pesticides
    {
      name: 'Imidacloprid 17.8% SL Insecticide',
      sku: 'PES-IMI-500ML',
      category: 'Pesticides',
      npk_grade: 'Systemic Insecticide',
      package_size: 500,
      unit: 'bottle',
      manufacturer: 'CropShield AgroChem (Demo)',
      cost_price: 490,
      selling_price: 620,
      tax_setting: 'default',
      reorder_level: 8,
      qty: 24,
      supplier_id: 3,
      area_id: 2,
      batch_number: 'LOT-PES-IMI01',
      mfg_date: '2026-03-18',
      expiry_date: futureDate(310),
    },
    {
      name: 'Mancozeb 75% WP Fungicide',
      sku: 'PES-MAN-1KG',
      category: 'Pesticides',
      npk_grade: 'Broad-Spectrum Fungicide',
      package_size: 1,
      unit: 'kg',
      manufacturer: 'CropShield AgroChem (Demo)',
      cost_price: 360,
      selling_price: 450,
      tax_setting: 'default',
      reorder_level: 10,
      qty: 7,
      supplier_id: 3,
      area_id: 2,
      batch_number: 'LOT-PES-MAN02',
      mfg_date: '2026-02-25',
      expiry_date: futureDate(36),
    },
    {
      name: 'Glyphosate 41% SL Herbicide',
      sku: 'PES-GLY-1L',
      category: 'Pesticides',
      npk_grade: 'Systemic Weedicide',
      package_size: 1,
      unit: 'bottle',
      manufacturer: 'CropShield AgroChem (Demo)',
      cost_price: 410,
      selling_price: 520,
      tax_setting: 'default',
      reorder_level: 6,
      qty: 16,
      supplier_id: 3,
      area_id: 4,
      batch_number: 'LOT-PES-GLY03',
      mfg_date: '2026-04-22',
      expiry_date: futureDate(395),
    },
  ];

  const poId = allocId(db, 'purchases');
  const openingTotal = roundMoney(sampleSeedItems.reduce((sum, p) => sum + p.qty * p.cost_price, 0));
  db.purchases.push({
    id: poId,
    invoice_no: 'DEMO-PO-001',
    supplier_id: 1,
    purchase_date: today,
    subtotal: openingTotal,
    tax_amount: 0,
    total_amount: openingTotal,
    paid_amount: openingTotal,
    notes: 'Sample opening fertilizer, seed & pesticide stock',
    created_by: 'demo-seed',
  });

  const skuToIds = new Map<string, { productId: number; batchId: number }>();

  for (const item of sampleSeedItems) {
    const productId = allocId(db, 'products');
    db.products.push({
      id: productId,
      name: item.name,
      sku: item.sku,
      category: item.category,
      npk_grade: item.npk_grade,
      package_size: item.package_size,
      unit: item.unit,
      manufacturer: item.manufacturer,
      cost_price: item.cost_price,
      selling_price: item.selling_price,
      tax_setting: item.tax_setting,
      custom_tax_rate: 0,
      reorder_level: item.reorder_level,
      stock_qty: item.qty,
      active: 1,
      created_by: 'demo-seed',
      updated_by: 'demo-seed',
      updated_at: timestamp,
    });

    const batchId = allocId(db, 'batches');
    db.batches.push({
      id: batchId,
      product_id: productId,
      area_id: item.area_id,
      batch_number: item.batch_number,
      manufacturer: item.manufacturer,
      supplier_id: item.supplier_id,
      purchase_id: poId,
      initial_qty: item.qty,
      remaining_qty: item.qty,
      unit_cost: item.cost_price,
      mfg_date: item.mfg_date,
      expiry_date: item.expiry_date,
      received_at: today,
      notes: 'Sample demo stock',
      created_by: 'demo-seed',
    });

    db.purchaseItems.push({
      id: allocId(db, 'purchaseItems'),
      purchase_id: poId,
      product_id: productId,
      batch_id: batchId,
      area_id: item.area_id,
      manufacturer: item.manufacturer,
      batch_number: item.batch_number,
      mfg_date: item.mfg_date,
      expiry_date: item.expiry_date,
      quantity: item.qty,
      unit_cost: item.cost_price,
      line_total: roundMoney(item.qty * item.cost_price),
    });

    db.stockMovements.push({
      id: allocId(db, 'stockMovements'),
      product_id: productId,
      batch_id: batchId,
      movement_type: 'purchase',
      qty_delta: item.qty,
      quantity_before: 0,
      quantity_after: item.qty,
      reference_type: 'purchase',
      reference_id: poId,
      reason: 'Sample opening stock (DEMO-PO-001)',
      created_by: 'demo-seed',
      created_at: timestamp,
    });

    skuToIds.set(item.sku, { productId, batchId });
  }

  // Record a realistic sample credit sale on Sunrise Valley Farm so KPIs and Ledger work out-of-the-box
  const npkRef = skuToIds.get('FER-NPK-1919');
  const cottonRef = skuToIds.get('SED-COT-450');
  if (npkRef && cottonRef) {
    const saleId = allocId(db, 'sales');
    const npkLineTotal = 3 * 1050; // 3150
    const cottonLineTotal = 2 * 864; // 1728
    const saleTotal = npkLineTotal + cottonLineTotal; // 4878
    const paidAmt = 2000;
    const dueAmt = saleTotal - paidAmt; // 2878

    db.sales.push({
      id: saleId,
      receipt_no: 'RCP-DEMO-001',
      customer_id: 1,
      sale_date: today,
      subtotal: saleTotal,
      discount_amount: 0,
      tax_amount: 0,
      total_amount: saleTotal,
      paid_amount: paidAmt,
      balance_due: dueAmt,
      payment_method: 'Credit (Pay Later)',
      status: 'partial',
      allow_negative_override: 0,
      notes: 'Sample Kharif seed + NPK order',
      created_by: 'owner',
      created_at: timestamp,
    });

    const saleLines: Array<{ productId: number; batchId: number; qty: number; price: number }> = [
      { productId: npkRef.productId, batchId: npkRef.batchId, qty: 3, price: 1050 },
      { productId: cottonRef.productId, batchId: cottonRef.batchId, qty: 2, price: 864 },
    ];

    for (const line of saleLines) {
      const prod = db.products.find((p) => p.id === line.productId)!;
      const batch = db.batches.find((b) => b.id === line.batchId)!;
      const lineTotal = roundMoney(line.qty * line.price);
      db.saleItems.push({
        id: allocId(db, 'saleItems'),
        sale_id: saleId,
        product_id: prod.id,
        product_name: prod.name,
        sku: prod.sku,
        npk_grade: prod.npk_grade,
        package_size: prod.package_size,
        unit: prod.unit,
        batch_id: batch.id,
        batch_number: batch.batch_number,
        batch_manufacturer: batch.manufacturer,
        mfg_date: batch.mfg_date,
        expiry_date: batch.expiry_date,
        quantity: line.qty,
        unit_price: line.price,
        tax_rate: 0,
        tax_amount: 0,
        line_total: lineTotal,
      });

      const before = prod.stock_qty;
      prod.stock_qty = roundMoney(prod.stock_qty - line.qty);
      batch.remaining_qty = roundMoney(batch.remaining_qty - line.qty);

      db.stockMovements.push({
        id: allocId(db, 'stockMovements'),
        product_id: prod.id,
        batch_id: batch.id,
        movement_type: 'sale',
        qty_delta: -line.qty,
        quantity_before: before,
        quantity_after: prod.stock_qty,
        reference_type: 'sale',
        reference_id: saleId,
        reason: 'Sample sale RCP-DEMO-001',
        created_by: 'owner',
        created_at: timestamp,
      });
    }

    db.customerPayments.push({
      id: allocId(db, 'customerPayments'),
      customer_id: 1,
      sale_id: saleId,
      amount: paidAmt,
      payment_method: 'Cash',
      payment_date: today,
      notes: 'Sample initial deposit',
      created_by: 'owner',
      created_at: timestamp,
    });
  }

  pushAudit(db, 'seed_demo_data', 'system', null, {
    note: 'Initialized frontend-only localStorage demo catalog (Fertilizers, Seeds & Pesticides)',
  });

  return db;
}

function readState(): DemoDbState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoDbState;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.products) && parsed.settings) {
        return parsed;
      }
    }
  } catch {
    // Fall back to fresh seed if storage is corrupt or unavailable
  }
  const initial = buildInitialDemoState();
  writeState(initial);
  return initial;
}

function writeState(db: DemoDbState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota errors in restricted private browsing modes
  }
}

function areaNameById(db: DemoDbState, areaId: number | null | undefined): string {
  if (!areaId) return 'Unassigned';
  return db.areas.find((a) => a.id === areaId)?.name ?? 'Unassigned';
}

function enrichBatch(db: DemoDbState, b: Batch): Batch {
  const prod = db.products.find((p) => p.id === b.product_id);
  const sup = b.supplier_id ? db.suppliers.find((s) => s.id === b.supplier_id) : undefined;
  return {
    ...b,
    product_name: prod?.name ?? 'Unknown Product',
    sku: prod?.sku ?? '',
    unit: prod?.unit ?? 'unit',
    npk_grade: prod?.npk_grade ?? '',
    area_name: areaNameById(db, b.area_id),
    supplier_name: sup?.name ?? null,
  };
}

function enrichProduct(db: DemoDbState, p: Product): Product {
  const prodBatches = db.batches.filter((b) => b.product_id === p.id && b.remaining_qty > 0);
  const expiries = prodBatches
    .map((b) => b.expiry_date)
    .filter(Boolean)
    .sort();
  return {
    ...p,
    active_batches: prodBatches.length,
    next_expiry: expiries[0] ?? null,
  };
}

function enrichSale(db: DemoDbState, s: Sale): Sale {
  const cust = s.customer_id ? db.customers.find((c) => c.id === s.customer_id) : undefined;
  const items = db.saleItems.filter((it) => it.sale_id === s.id);
  const deliveries = db.whatsappDeliveries
    .filter((d) => d.sale_id === s.id)
    .sort((a, b) => b.id - a.id);
  const lastWa = deliveries[0];
  return {
    ...s,
    customer_name: cust?.name ?? 'Walk-in Customer',
    customer_phone: cust?.phone ?? '',
    customer_address: cust?.address ?? '',
    item_count: items.length,
    last_whatsapp_id: lastWa?.id ?? null,
    last_whatsapp_status: lastWa?.status ?? null,
    last_whatsapp_phone: lastWa?.recipient_phone ?? null,
    last_whatsapp_error: lastWa?.error_message ?? null,
  };
}

function enrichCustomer(db: DemoDbState, c: Customer): Customer {
  const custSales = db.sales.filter((s) => s.customer_id === c.id);
  return {
    ...c,
    sale_count: custSales.length,
    total_billed: roundMoney(custSales.reduce((sum, s) => sum + Number(s.total_amount), 0)),
    outstanding_balance: roundMoney(custSales.reduce((sum, s) => sum + Number(s.balance_due), 0)),
  };
}

function recalcProductStockFromBatches(db: DemoDbState, productId: number): void {
  const prod = db.products.find((p) => p.id === productId);
  if (!prod) return;
  const totalRem = db.batches
    .filter((b) => b.product_id === productId)
    .reduce((sum, b) => sum + Number(b.remaining_qty), 0);
  prod.stock_qty = roundMoney(totalRem);
  prod.updated_at = nowISO();
}

function getEffectiveTaxRate(settings: ShopSettings, prod: Product): number {
  if (settings.tax_mode === 'exempt' || settings.tax_mode === 'configure_later') return 0;
  if (prod.tax_setting === 'exempt') return 0;
  if (prod.tax_setting === 'custom') return Number(prod.custom_tax_rate) || 0;
  return Number(settings.default_tax_rate) || 0;
}

function sortBatchesFefo(batches: Batch[]): Batch[] {
  return [...batches].sort((a, b) => {
    const expA = a.expiry_date || '9999-12-31';
    const expB = b.expiry_date || '9999-12-31';
    if (expA !== expB) return expA.localeCompare(expB);
    return a.id - b.id;
  });
}

function buildDashboard(db: DemoDbState) {
  const today = todayStr();
  const soonDate = futureDate(60);

  const todaysSalesList = db.sales.filter((s) => s.sale_date === today);
  const todaySales = {
    count: todaysSalesList.length,
    total_amount: roundMoney(todaysSalesList.reduce((sum, s) => sum + s.total_amount, 0)),
    paid_amount: roundMoney(todaysSalesList.reduce((sum, s) => sum + s.paid_amount, 0)),
    credit_due: roundMoney(todaysSalesList.reduce((sum, s) => sum + s.balance_due, 0)),
  };

  const todayExpenses = roundMoney(
    db.expenses.filter((e) => e.expense_date === today).reduce((sum, e) => sum + Number(e.amount), 0)
  );

  const activeProducts = db.products.filter((p) => p.active);

  const lowStock = activeProducts
    .filter((p) => p.stock_qty <= p.reorder_level)
    .sort((a, b) => a.stock_qty - a.reorder_level - (b.stock_qty - b.reorder_level) || a.name.localeCompare(b.name))
    .map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      npk_grade: p.npk_grade,
      stock_qty: p.stock_qty,
      reorder_level: p.reorder_level,
      unit: p.unit,
    }));

  const expiringBatches = db.batches
    .filter((b) => b.remaining_qty > 0 && b.expiry_date && b.expiry_date <= soonDate)
    .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date))
    .slice(0, 15)
    .map((b) => {
      const prod = db.products.find((p) => p.id === b.product_id);
      return {
        id: b.id,
        batch_number: b.batch_number,
        remaining_qty: b.remaining_qty,
        expiry_date: b.expiry_date,
        product_name: prod?.name ?? 'Unknown',
        unit: prod?.unit ?? 'unit',
      };
    });

  const recentPurchases = [...db.purchases]
    .sort((a, b) => b.id - a.id)
    .slice(0, 8)
    .map((pu) => ({
      id: pu.id,
      invoice_no: pu.invoice_no,
      purchase_date: pu.purchase_date,
      total_amount: pu.total_amount,
      supplier_name: pu.supplier_id ? db.suppliers.find((s) => s.id === pu.supplier_id)?.name ?? null : null,
      created_by: pu.created_by,
    }));

  const unpaidCustomers = db.customers
    .map((c) => {
      const openSales = db.sales.filter((s) => s.customer_id === c.id && s.balance_due > 0.005);
      return {
        id: c.id,
        name: c.name,
        phone: c.phone,
        balance_due: roundMoney(openSales.reduce((sum, s) => sum + s.balance_due, 0)),
        open_invoices: openSales.length,
      };
    })
    .filter((c) => c.balance_due > 0.005)
    .sort((a, b) => b.balance_due - a.balance_due);

  const recentSales = [...db.sales]
    .sort((a, b) => b.id - a.id)
    .slice(0, 10)
    .map((s) => ({
      id: s.id,
      receipt_no: s.receipt_no,
      sale_date: s.sale_date,
      total_amount: s.total_amount,
      paid_amount: s.paid_amount,
      balance_due: s.balance_due,
      payment_method: s.payment_method,
      customer_name: s.customer_id
        ? db.customers.find((c) => c.id === s.customer_id)?.name ?? 'Customer'
        : 'Walk-in Customer',
    }));

  const inventoryStats = {
    active_products: activeProducts.length,
    total_units: roundMoney(activeProducts.reduce((sum, p) => sum + p.stock_qty, 0)),
    stock_cost_value: roundMoney(activeProducts.reduce((sum, p) => sum + p.stock_qty * p.cost_price, 0)),
    stock_retail_value: roundMoney(activeProducts.reduce((sum, p) => sum + p.stock_qty * p.selling_price, 0)),
  };

  const recentMovements = [...db.stockMovements]
    .sort((a, b) => b.id - a.id)
    .slice(0, 12)
    .map((m) => {
      const prod = db.products.find((p) => p.id === m.product_id);
      const batch = m.batch_id ? db.batches.find((b) => b.id === m.batch_id) : undefined;
      return {
        id: m.id,
        movement_type: m.movement_type,
        qty_delta: m.qty_delta,
        quantity_after: m.quantity_after,
        reason: m.reason,
        created_by: m.created_by,
        product_name: prod?.name ?? 'Unknown',
        unit: prod?.unit ?? 'unit',
        batch_number: batch?.batch_number ?? null,
      };
    });

  const areaBatches: DashboardAreaBatch[] = db.batches
    .filter((b) => b.remaining_qty > 0)
    .map((b) => {
      const prod = db.products.find((p) => p.id === b.product_id);
      const sup = b.supplier_id ? db.suppliers.find((s) => s.id === b.supplier_id) : undefined;
      return {
        id: b.id,
        product_id: b.product_id,
        area_id: b.area_id ?? null,
        area_name: areaNameById(db, b.area_id),
        batch_number: b.batch_number,
        manufacturer: b.manufacturer,
        initial_qty: b.initial_qty,
        remaining_qty: b.remaining_qty,
        unit_cost: b.unit_cost,
        mfg_date: b.mfg_date,
        expiry_date: b.expiry_date,
        received_at: b.received_at,
        notes: b.notes,
        product_name: prod?.name ?? 'Unknown',
        sku: prod?.sku ?? '',
        category: prod?.category ?? 'Other',
        npk_grade: prod?.npk_grade ?? '',
        package_size: prod?.package_size ?? 1,
        unit: prod?.unit ?? 'unit',
        stock_qty: prod?.stock_qty ?? 0,
        reorder_level: prod?.reorder_level ?? 0,
        selling_price: prod?.selling_price ?? 0,
        supplier_name: sup?.name ?? null,
      };
    });

  const areas: DashboardAreaSummary[] = [...db.areas]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((area) => {
      const matching = areaBatches.filter((b) => b.area_id === area.id);
      const uniqueProdIds = new Set(matching.map((b) => b.product_id));
      let lowStockCount = 0;
      for (const pid of uniqueProdIds) {
        const prod = db.products.find((p) => p.id === pid);
        if (prod && prod.stock_qty <= prod.reorder_level) {
          lowStockCount += 1;
        }
      }
      const expiringSoonCount = matching.filter(
        (b) => b.expiry_date && b.expiry_date >= today && b.expiry_date <= soonDate
      ).length;
      const expiredCount = matching.filter((b) => b.expiry_date && b.expiry_date < today).length;
      const sampleBatchCount = matching.filter((b) => b.notes.toLowerCase().includes('sample')).length;

      let healthStatus: 'normal' | 'warning' | 'critical' = 'normal';
      if (expiredCount > 0) {
        healthStatus = 'critical';
      } else if (lowStockCount > 0 || expiringSoonCount > 0) {
        healthStatus = 'warning';
      }

      return {
        ...area,
        product_count: uniqueProdIds.size,
        batch_count: matching.length,
        total_quantity: roundMoney(matching.reduce((sum, b) => sum + b.remaining_qty, 0)),
        low_stock_count: lowStockCount,
        expiring_soon_count: expiringSoonCount,
        expired_count: expiredCount,
        sample_batch_count: sampleBatchCount,
        health_status: healthStatus,
      };
    });

  const allProducts = activeProducts.map((p) => {
    const prodBatches = db.batches
      .filter((b) => b.product_id === p.id && b.remaining_qty > 0)
      .sort((a, b) => b.id - a.id);
    return {
      id: p.id,
      name: p.name,
      sku: p.sku,
      npk_grade: p.npk_grade,
      unit: p.unit,
      stock_qty: p.stock_qty,
      reorder_level: p.reorder_level,
      last_area_id: prodBatches[0]?.area_id ?? null,
    };
  });

  return {
    today,
    todaySales,
    todayExpenses,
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
  };
}

function runGlobalSearch(db: DemoDbState, qRaw: string): SearchResultItem[] {
  const q = qRaw.trim().toLowerCase();
  const limit = q ? 8 : 3;
  const results: SearchResultItem[] = [];

  const matches = (...fields: Array<string | number | null | undefined>) => {
    if (!q) return true;
    return fields.some((f) => String(f ?? '').toLowerCase().includes(q));
  };

  for (const p of db.products
    .filter((p) => matches(p.name, p.sku, p.npk_grade, p.category, p.manufacturer))
    .slice(0, limit)) {
    results.push({
      key: `product-${p.id}`,
      type: 'product',
      badge: 'Product',
      id: p.id,
      title: p.name,
      subtitle: `${p.sku} • ${p.category}${p.npk_grade ? ` • ${p.npk_grade}` : ''} • Stock: ${p.stock_qty} ${p.unit}`,
      amount: p.selling_price,
      amountLabel: `Stock ${p.stock_qty} ${p.unit}`,
      isLow: p.stock_qty <= p.reorder_level,
      section: 'products',
      filterText: p.name,
    });
  }

  for (const c of db.customers
    .map((c) => enrichCustomer(db, c))
    .filter((c) => matches(c.name, c.phone, c.address, c.email))
    .slice(0, limit)) {
    results.push({
      key: `customer-${c.id}`,
      type: 'customer',
      badge: 'Customer',
      id: c.id,
      title: c.name,
      subtitle: `${c.phone || 'No phone'}${c.address ? ` • ${c.address}` : ''}`,
      amount: c.outstanding_balance || 0,
      amountLabel: (c.outstanding_balance || 0) > 0.005 ? 'Due' : 'Settled',
      isLow: (c.outstanding_balance || 0) > 0.005,
      section: 'customers',
      filterText: c.name,
    });
  }

  for (const s of db.suppliers
    .filter((s) => matches(s.name, s.contact_person, s.phone, s.address))
    .slice(0, limit)) {
    results.push({
      key: `supplier-${s.id}`,
      type: 'supplier',
      badge: 'Supplier',
      id: s.id,
      title: s.name,
      subtitle: `${s.contact_person || 'Supplier'} • ${s.phone || s.address || ''}`,
      section: 'suppliers',
      filterText: s.name,
    });
  }

  for (const b of db.batches
    .map((b) => enrichBatch(db, b))
    .filter((b) => matches(b.batch_number, b.manufacturer, b.product_name, b.area_name))
    .slice(0, limit)) {
    results.push({
      key: `batch-${b.id}`,
      type: 'batch',
      badge: 'Batch',
      id: b.id,
      title: `${b.batch_number || `Batch #${b.id}`} — ${b.product_name}`,
      subtitle: `${b.area_name} • Rem: ${b.remaining_qty} ${b.unit}${b.expiry_date ? ` • Exp ${b.expiry_date}` : ''}`,
      section: 'batches',
      filterText: b.batch_number || b.product_name || '',
    });
  }

  for (const sa of [...db.sales]
    .sort((a, b) => b.id - a.id)
    .map((s) => enrichSale(db, s))
    .filter((s) => matches(s.receipt_no, s.customer_name, s.payment_method, s.sale_date, s.notes))
    .slice(0, limit)) {
    results.push({
      key: `sale-${sa.id}`,
      type: 'sale',
      badge: 'Receipt',
      id: sa.id,
      title: `${sa.receipt_no} — ${sa.customer_name}`,
      subtitle: `${sa.sale_date} • ${sa.payment_method}`,
      amount: sa.total_amount,
      amountLabel: sa.balance_due > 0.005 ? 'Partial Credit' : 'Paid',
      isLow: sa.balance_due > 0.005,
      section: 'sales',
      filterText: sa.receipt_no,
    });
  }

  for (const pu of [...db.purchases]
    .sort((a, b) => b.id - a.id)
    .filter((p) => {
      const supName = p.supplier_id ? db.suppliers.find((s) => s.id === p.supplier_id)?.name ?? '' : '';
      return matches(p.invoice_no, supName, p.purchase_date, p.notes);
    })
    .slice(0, limit)) {
    const supName = pu.supplier_id ? db.suppliers.find((s) => s.id === pu.supplier_id)?.name ?? 'Direct' : 'Direct';
    results.push({
      key: `purchase-${pu.id}`,
      type: 'purchase',
      badge: 'Purchase',
      id: pu.id,
      title: `${pu.invoice_no} — ${supName}`,
      subtitle: `${pu.purchase_date}`,
      amount: pu.total_amount,
      section: 'purchases',
      filterText: pu.invoice_no,
    });
  }

  for (const ex of db.expenses
    .filter((e) => matches(e.category, e.vendor, e.notes, e.expense_date))
    .slice(0, limit)) {
    results.push({
      key: `expense-${ex.id}`,
      type: 'expense',
      badge: 'Expense',
      id: ex.id,
      title: `${ex.category}${ex.vendor ? ` — ${ex.vendor}` : ''}`,
      subtitle: `${ex.expense_date}${ex.notes ? ` • ${ex.notes}` : ''}`,
      amount: ex.amount,
      section: 'expenses',
      filterText: ex.category,
    });
  }

  for (const a of db.areas.filter((a) => matches(a.name, a.code, a.description)).slice(0, limit)) {
    results.push({
      key: `area-${a.id}`,
      type: 'area',
      badge: 'Shop Area',
      id: a.id,
      title: a.name,
      subtitle: a.description,
      section: 'dashboard',
      filterText: a.name,
    });
  }

  return results;
}

function buildReportRows(db: DemoDbState, type: string, startDate: string, endDate: string): Array<Record<string, unknown>> {
  const inRange = (d: string) => d >= startDate && d <= endDate;

  if (type === 'sales') {
    return [...db.sales]
      .filter((s) => inRange(s.sale_date))
      .sort((a, b) => b.sale_date.localeCompare(a.sale_date) || b.id - a.id)
      .map((s) => {
        const es = enrichSale(db, s);
        return {
          receipt_no: es.receipt_no,
          sale_date: es.sale_date,
          customer_name: es.customer_name,
          payment_method: es.payment_method,
          subtotal: es.subtotal,
          discount_amount: es.discount_amount,
          tax_amount: es.tax_amount,
          total_amount: es.total_amount,
          paid_amount: es.paid_amount,
          balance_due: es.balance_due,
          status: es.status,
          created_by: es.created_by,
        };
      });
  }

  if (type === 'purchases') {
    return [...db.purchases]
      .filter((pu) => inRange(pu.purchase_date))
      .sort((a, b) => b.purchase_date.localeCompare(a.purchase_date) || b.id - a.id)
      .map((pu) => ({
        invoice_no: pu.invoice_no,
        purchase_date: pu.purchase_date,
        supplier_name: pu.supplier_id ? db.suppliers.find((s) => s.id === pu.supplier_id)?.name ?? 'Direct' : 'Direct',
        subtotal: pu.subtotal,
        tax_amount: pu.tax_amount,
        total_amount: pu.total_amount,
        paid_amount: pu.paid_amount,
        created_by: pu.created_by,
      }));
  }

  if (type === 'current-stock') {
    return [...db.products]
      .filter((p) => p.active)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => ({
        sku: p.sku,
        name: p.name,
        category: p.category,
        npk_grade: p.npk_grade,
        package_size: p.package_size,
        unit: p.unit,
        stock_qty: p.stock_qty,
        reorder_level: p.reorder_level,
        cost_price: p.cost_price,
        selling_price: p.selling_price,
        stock_cost_value: roundMoney(p.stock_qty * p.cost_price),
        stock_retail_value: roundMoney(p.stock_qty * p.selling_price),
      }));
  }

  if (type === 'low-stock') {
    return [...db.products]
      .filter((p) => p.active && p.stock_qty <= p.reorder_level)
      .map((p) => ({
        sku: p.sku,
        name: p.name,
        category: p.category,
        npk_grade: p.npk_grade,
        unit: p.unit,
        stock_qty: p.stock_qty,
        reorder_level: p.reorder_level,
        shortage_qty: roundMoney(Math.max(0, p.reorder_level - p.stock_qty)),
      }))
      .sort((a, b) => b.shortage_qty - a.shortage_qty || a.name.localeCompare(b.name));
  }

  if (type === 'expenses') {
    return [...db.expenses]
      .filter((ex) => inRange(ex.expense_date))
      .sort((a, b) => b.expense_date.localeCompare(a.expense_date) || b.id - a.id)
      .map((ex) => ({
        expense_date: ex.expense_date,
        category: ex.category,
        vendor: ex.vendor,
        payment_method: ex.payment_method,
        amount: ex.amount,
        notes: ex.notes,
        created_by: ex.created_by,
      }));
  }

  if (type === 'customer-balances') {
    return db.customers
      .map((c) => {
        const custSales = db.sales.filter((s) => s.customer_id === c.id);
        const totalBilled = roundMoney(custSales.reduce((sum, s) => sum + s.total_amount, 0));
        const totalPaid = roundMoney(custSales.reduce((sum, s) => sum + s.paid_amount, 0));
        const outstandingBalance = roundMoney(custSales.reduce((sum, s) => sum + s.balance_due, 0));
        return {
          name: c.name,
          phone: c.phone,
          address: c.address,
          credit_limit: c.credit_limit,
          total_billed: totalBilled,
          total_paid: totalPaid,
          outstanding_balance: outstandingBalance,
        };
      })
      .filter((row) => row.outstanding_balance > 0.005 || row.total_billed > 0)
      .sort((a, b) => b.outstanding_balance - a.outstanding_balance || a.name.localeCompare(b.name));
  }

  if (type === 'stock-movements') {
    return [...db.stockMovements]
      .filter((m) => inRange(m.created_at.slice(0, 10)))
      .sort((a, b) => b.id - a.id)
      .map((m) => {
        const prod = db.products.find((p) => p.id === m.product_id);
        const batch = m.batch_id ? db.batches.find((b) => b.id === m.batch_id) : undefined;
        return {
          created_at: m.created_at,
          sku: prod?.sku ?? '',
          product_name: prod?.name ?? 'Unknown',
          batch_number: batch?.batch_number ?? '-',
          movement_type: m.movement_type,
          qty_delta: m.qty_delta,
          quantity_before: m.quantity_before,
          quantity_after: m.quantity_after,
          reason: m.reason,
          created_by: m.created_by,
        };
      });
  }

  throw new Error('Unknown report type.');
}

function parseUrl(url: string): { path: string; params: URLSearchParams } {
  const [rawPath, queryString = ''] = url.split('?');
  return {
    path: rawPath.replace(/\/+$/, '') || '/',
    params: new URLSearchParams(queryString),
  };
}

function parseBody(options: RequestInit): Record<string, any> {
  if (!options.body || typeof options.body !== 'string') return {};
  try {
    return JSON.parse(options.body) as Record<string, any>;
  } catch {
    return {};
  }
}

export async function handleDemoRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const { path, params } = parseUrl(url);
  const body = parseBody(options);
  const db = readState();
  const actorName = db.sessionUser?.username ?? 'demo-owner';

  // --- AUTH / SESSION (DEMO ONLY) ---
  if (method === 'GET' && path === '/api/auth/me') {
    return {
      user: db.sessionUser,
      shop: {
        shop_name: db.settings.shop_name,
        country_region: db.settings.country_region,
        currency_code: db.settings.currency_code,
        currency_symbol: db.settings.currency_symbol,
        tax_mode: db.settings.tax_mode,
        setup_completed: db.settings.setup_completed,
      },
      settings: db.settings,
      whatsapp: DEMO_WHATSAPP_STATUS,
    } as T;
  }

  if (method === 'POST' && path === '/api/auth/login') {
    const rawUsername = String(body.username ?? '').trim() || 'owner';
    const role: UserRole = body.role === 'staff' || rawUsername.toLowerCase() === 'staff' ? 'staff' : 'owner';
    const user: User = {
      id: role === 'owner' ? 1 : 2,
      username: rawUsername,
      full_name:
        String(body.full_name ?? '').trim() || (role === 'owner' ? 'Demo Shop Owner' : 'Demo Counter Staff'),
      role,
    };
    db.sessionUser = user;
    pushAudit(db, 'demo_login', 'user', user.id, { username: user.username, role: user.role });
    writeState(db);
    return { user, settings: db.settings, whatsapp: DEMO_WHATSAPP_STATUS } as T;
  }

  if (method === 'POST' && path === '/api/auth/logout') {
    if (db.sessionUser) {
      pushAudit(db, 'demo_logout', 'user', db.sessionUser.id, { username: db.sessionUser.username });
    }
    db.sessionUser = null;
    writeState(db);
    return { ok: true } as T;
  }

  if (method === 'POST' && path === '/api/demo/reset') {
    const currentSession = db.sessionUser;
    const fresh = buildInitialDemoState();
    fresh.sessionUser = currentSession;
    writeState(fresh);
    return { ok: true, settings: fresh.settings } as T;
  }

  // --- DASHBOARD & SEARCH ---
  if (method === 'GET' && path === '/api/dashboard') {
    return buildDashboard(db) as T;
  }

  if (method === 'GET' && path === '/api/search') {
    return { results: runGlobalSearch(db, params.get('q') || '') } as T;
  }

  // --- SHOP AREAS ---
  if (method === 'GET' && path === '/api/areas') {
    return { areas: [...db.areas].sort((a, b) => a.sort_order - b.sort_order) } as T;
  }

  const areaMatch = path.match(/^\/api\/areas\/(\d+)$/);
  if (method === 'PUT' && areaMatch) {
    const id = Number(areaMatch[1]);
    const area = db.areas.find((a) => a.id === id);
    if (!area) throw new Error('Shop area not found.');
    if (typeof body.name === 'string' && body.name.trim()) area.name = body.name.trim();
    if (typeof body.description === 'string') area.description = body.description.trim();
    pushAudit(db, 'update_area', 'area', id, { name: area.name });
    writeState(db);
    return { area } as T;
  }

  // --- PRODUCTS & ADJUSTMENTS ---
  if (method === 'GET' && path === '/api/products') {
    const products = [...db.products]
      .map((p) => enrichProduct(db, p))
      .sort((a, b) => b.active - a.active || a.name.localeCompare(b.name));
    return { products } as T;
  }

  if (method === 'POST' && path === '/api/products') {
    const name = String(body.name ?? '').trim();
    const sku = String(body.sku ?? '').trim();
    if (!name || !sku) throw new Error('Product name and SKU are required.');
    if (db.products.some((p) => p.sku.toLowerCase() === sku.toLowerCase())) {
      throw new Error(`SKU "${sku}" already exists.`);
    }

    const openingQty = Math.max(0, Number(body.initial_stock ?? body.stock_qty ?? 0) || 0);
    const prodId = allocId(db, 'products');
    const newProd: Product = {
      id: prodId,
      name,
      sku,
      category: String(body.category ?? 'Nitrogenous').trim() || 'Other',
      npk_grade: String(body.npk_grade ?? '').trim(),
      package_size: Number(body.package_size ?? 1) || 1,
      unit: String(body.unit ?? 'kg').trim() || 'kg',
      manufacturer: String(body.manufacturer ?? '').trim(),
      cost_price: Number(body.cost_price ?? 0) || 0,
      selling_price: Number(body.selling_price ?? 0) || 0,
      tax_setting: body.tax_setting === 'exempt' || body.tax_setting === 'custom' ? body.tax_setting : 'default',
      custom_tax_rate: Number(body.custom_tax_rate ?? 0) || 0,
      reorder_level: Number(body.reorder_level ?? 0) || 0,
      stock_qty: roundMoney(openingQty),
      active: body.active === 0 || body.active === false ? 0 : 1,
      created_by: actorName,
      updated_by: actorName,
      updated_at: nowISO(),
    };
    db.products.push(newProd);

    if (openingQty > 0) {
      const batchId = allocId(db, 'batches');
      db.batches.push({
        id: batchId,
        product_id: prodId,
        area_id: db.areas[0]?.id ?? null,
        batch_number: String(body.batch_number ?? `LOT-${prodId}`).trim(),
        manufacturer: newProd.manufacturer,
        supplier_id: null,
        purchase_id: null,
        initial_qty: openingQty,
        remaining_qty: openingQty,
        unit_cost: newProd.cost_price,
        mfg_date: String(body.mfg_date ?? ''),
        expiry_date: String(body.expiry_date ?? ''),
        received_at: todayStr(),
        notes: 'Initial opening stock',
        created_by: actorName,
      });

      db.stockMovements.push({
        id: allocId(db, 'stockMovements'),
        product_id: prodId,
        batch_id: batchId,
        movement_type: 'correction',
        qty_delta: openingQty,
        quantity_before: 0,
        quantity_after: openingQty,
        reference_type: 'product',
        reference_id: prodId,
        reason: 'Opening stock entered with product',
        created_by: actorName,
        created_at: nowISO(),
      });
    }

    pushAudit(db, 'create_product', 'product', prodId, { name, sku });
    writeState(db);
    return { product: enrichProduct(db, newProd) } as T;
  }

  const productMatch = path.match(/^\/api\/products\/(\d+)$/);
  if (method === 'PUT' && productMatch) {
    const id = Number(productMatch[1]);
    const prod = db.products.find((p) => p.id === id);
    if (!prod) throw new Error('Product not found.');

    const nextSku = String(body.sku ?? prod.sku).trim();
    if (db.products.some((p) => p.id !== id && p.sku.toLowerCase() === nextSku.toLowerCase())) {
      throw new Error(`SKU "${nextSku}" already exists.`);
    }

    prod.name = String(body.name ?? prod.name).trim() || prod.name;
    prod.sku = nextSku;
    prod.category = String(body.category ?? prod.category);
    prod.npk_grade = String(body.npk_grade ?? prod.npk_grade);
    prod.package_size = Number(body.package_size ?? prod.package_size) || prod.package_size;
    prod.unit = String(body.unit ?? prod.unit);
    prod.manufacturer = String(body.manufacturer ?? prod.manufacturer);
    prod.cost_price = Number(body.cost_price ?? prod.cost_price) || 0;
    prod.selling_price = Number(body.selling_price ?? prod.selling_price) || 0;
    prod.tax_setting = body.tax_setting ?? prod.tax_setting;
    prod.custom_tax_rate = Number(body.custom_tax_rate ?? prod.custom_tax_rate) || 0;
    prod.reorder_level = Number(body.reorder_level ?? prod.reorder_level) || 0;
    if (body.active !== undefined) {
      prod.active = body.active ? 1 : 0;
    }
    prod.updated_by = actorName;
    prod.updated_at = nowISO();

    pushAudit(db, 'update_product', 'product', id, { name: prod.name, sku: prod.sku });
    writeState(db);
    return { product: enrichProduct(db, prod) } as T;
  }

  if (method === 'DELETE' && productMatch) {
    const id = Number(productMatch[1]);
    const idx = db.products.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error('Product not found.');
    const removed = db.products[idx];
    db.products.splice(idx, 1);
    db.batches = db.batches.filter((b) => b.product_id !== id);
    db.stockMovements = db.stockMovements.filter((m) => m.product_id !== id);
    pushAudit(db, 'delete_product', 'product', id, { name: removed.name, sku: removed.sku });
    writeState(db);
    return { ok: true } as T;
  }

  const adjustMatch = path.match(/^\/api\/products\/(\d+)\/adjust$/);
  if (method === 'POST' && adjustMatch) {
    const productId = Number(adjustMatch[1]);
    const prod = db.products.find((p) => p.id === productId);
    if (!prod) throw new Error('Product not found.');

    const movementType = String(body.movement_type ?? 'correction') as StockMovement['movement_type'];
    let qtyChange = Number(body.quantity_change);
    if (!Number.isFinite(qtyChange) || qtyChange === 0) {
      throw new Error('Adjustment quantity must be non-zero.');
    }

    if ((movementType === 'damage' || movementType === 'expiry') && qtyChange > 0) {
      qtyChange = -qtyChange;
    } else if (movementType === 'return' && qtyChange < 0) {
      qtyChange = Math.abs(qtyChange);
    }

    const after = roundMoney(prod.stock_qty + qtyChange);
    if (after < 0 && !body.allow_negative_override) {
      throw new Error(`Insufficient stock (${prod.stock_qty} ${prod.unit}).`);
    }

    const chosenBatchId = body.batch_id ? Number(body.batch_id) : null;
    if (chosenBatchId) {
      const batch = db.batches.find((b) => b.id === chosenBatchId && b.product_id === productId);
      if (batch) {
        batch.remaining_qty = roundMoney(Math.max(0, batch.remaining_qty + qtyChange));
      }
    } else if (qtyChange < 0) {
      let left = Math.abs(qtyChange);
      for (const batch of sortBatchesFefo(db.batches.filter((b) => b.product_id === productId && b.remaining_qty > 0))) {
        if (left <= 0) break;
        const deduct = Math.min(batch.remaining_qty, left);
        batch.remaining_qty = roundMoney(batch.remaining_qty - deduct);
        left = roundMoney(left - deduct);
      }
    } else if (qtyChange > 0) {
      const existing = db.batches.find((b) => b.product_id === productId);
      if (existing) {
        existing.remaining_qty = roundMoney(existing.remaining_qty + qtyChange);
      }
    }

    const before = prod.stock_qty;
    prod.stock_qty = after;
    prod.updated_by = actorName;
    prod.updated_at = nowISO();

    db.stockMovements.push({
      id: allocId(db, 'stockMovements'),
      product_id: productId,
      batch_id: chosenBatchId,
      movement_type: movementType,
      qty_delta: qtyChange,
      quantity_before: before,
      quantity_after: after,
      reference_type: 'adjustment',
      reference_id: null,
      reason: String(body.reason ?? '').trim() || `Manual ${movementType} adjustment`,
      created_by: actorName,
      created_at: nowISO(),
    });

    pushAudit(db, 'adjust_stock', 'product', productId, { movementType, qtyChange, reason: body.reason });
    writeState(db);
    return { product: enrichProduct(db, prod) } as T;
  }

  // --- STOCK MOVEMENTS ---
  if (method === 'GET' && path === '/api/stock-movements') {
    const movements = [...db.stockMovements]
      .sort((a, b) => b.id - a.id)
      .slice(0, 150)
      .map((m) => {
        const prod = db.products.find((p) => p.id === m.product_id);
        const batch = m.batch_id ? db.batches.find((b) => b.id === m.batch_id) : undefined;
        return {
          ...m,
          product_name: prod?.name ?? 'Deleted Product',
          sku: prod?.sku ?? '',
          unit: prod?.unit ?? 'unit',
          batch_number: batch?.batch_number ?? null,
        };
      });
    return { movements } as T;
  }

  // --- BATCHES ---
  if (method === 'GET' && path === '/api/batches') {
    const onlyAvailable = params.get('available') === '1';
    const filtered = db.batches.filter((b) => (!onlyAvailable ? true : b.remaining_qty > 0));
    const sorted = sortBatchesFefo(filtered).map((b) => enrichBatch(db, b));
    return { batches: sorted } as T;
  }

  if (method === 'POST' && path === '/api/batches') {
    const productId = Number(body.product_id);
    const prod = db.products.find((p) => p.id === productId);
    if (!prod) throw new Error('Select a valid product.');

    const qty = Number(body.quantity);
    if (!Number.isFinite(qty) || qty <= 0) throw new Error('Batch quantity must be greater than zero.');

    const batchId = allocId(db, 'batches');
    const newBatch: Batch = {
      id: batchId,
      product_id: productId,
      area_id: body.area_id ? Number(body.area_id) : db.areas[0]?.id ?? null,
      batch_number: String(body.batch_number ?? '').trim(),
      manufacturer: String(body.manufacturer ?? prod.manufacturer ?? '').trim(),
      supplier_id: body.supplier_id ? Number(body.supplier_id) : null,
      purchase_id: null,
      initial_qty: qty,
      remaining_qty: qty,
      unit_cost: Number(body.unit_cost ?? prod.cost_price) || 0,
      mfg_date: String(body.mfg_date ?? ''),
      expiry_date: String(body.expiry_date ?? ''),
      received_at: String(body.received_at ?? todayStr()) || todayStr(),
      notes: String(body.notes ?? ''),
      created_by: actorName,
    };
    db.batches.push(newBatch);

    const before = prod.stock_qty;
    prod.stock_qty = roundMoney(prod.stock_qty + qty);
    prod.updated_at = nowISO();

    db.stockMovements.push({
      id: allocId(db, 'stockMovements'),
      product_id: productId,
      batch_id: batchId,
      movement_type: 'purchase',
      qty_delta: qty,
      quantity_before: before,
      quantity_after: prod.stock_qty,
      reference_type: 'batch',
      reference_id: batchId,
      reason: `Direct batch added (${newBatch.batch_number || `#${batchId}`})`,
      created_by: actorName,
      created_at: nowISO(),
    });

    pushAudit(db, 'create_batch', 'batch', batchId, { productId, batch_number: newBatch.batch_number, qty });
    writeState(db);
    return { batch: enrichBatch(db, newBatch) } as T;
  }

  const batchAreaMatch = path.match(/^\/api\/batches\/(\d+)\/area$/);
  if (method === 'PUT' && batchAreaMatch) {
    const batchId = Number(batchAreaMatch[1]);
    const batch = db.batches.find((b) => b.id === batchId);
    if (!batch) throw new Error('Batch not found.');
    const areaId = body.area_id ? Number(body.area_id) : null;
    const area = areaId ? db.areas.find((a) => a.id === areaId) : null;
    batch.area_id = area?.id ?? null;
    pushAudit(db, 'move_batch_area', 'batch', batchId, { area: area?.name ?? 'Unassigned' });
    writeState(db);
    return {
      area: area ?? { id: 0, code: 'unassigned', name: 'Unassigned', building_type: 'storage', description: '', sort_order: 99 },
      batch: enrichBatch(db, batch),
    } as T;
  }

  const batchMatch = path.match(/^\/api\/batches\/(\d+)$/);
  if (method === 'PUT' && batchMatch) {
    const batchId = Number(batchMatch[1]);
    const batch = db.batches.find((b) => b.id === batchId);
    if (!batch) throw new Error('Batch not found.');
    const oldRem = batch.remaining_qty;
    if (body.batch_number !== undefined) batch.batch_number = String(body.batch_number).trim();
    if (body.manufacturer !== undefined) batch.manufacturer = String(body.manufacturer).trim();
    if (body.area_id !== undefined) batch.area_id = body.area_id ? Number(body.area_id) : null;
    if (body.mfg_date !== undefined) batch.mfg_date = String(body.mfg_date);
    if (body.expiry_date !== undefined) batch.expiry_date = String(body.expiry_date);
    if (body.unit_cost !== undefined) batch.unit_cost = Number(body.unit_cost) || 0;
    if (body.notes !== undefined) batch.notes = String(body.notes);
    if (body.remaining_qty !== undefined) {
      const nextRem = Math.max(0, Number(body.remaining_qty) || 0);
      batch.remaining_qty = nextRem;
      if (nextRem > batch.initial_qty) batch.initial_qty = nextRem;
      if (nextRem !== oldRem) {
        recalcProductStockFromBatches(db, batch.product_id);
      }
    }
    pushAudit(db, 'update_batch', 'batch', batchId, { batch_number: batch.batch_number });
    writeState(db);
    return { batch: enrichBatch(db, batch) } as T;
  }

  if (method === 'DELETE' && batchMatch) {
    const batchId = Number(batchMatch[1]);
    const idx = db.batches.findIndex((b) => b.id === batchId);
    if (idx === -1) throw new Error('Batch not found.');
    const [removed] = db.batches.splice(idx, 1);
    recalcProductStockFromBatches(db, removed.product_id);
    pushAudit(db, 'delete_batch', 'batch', batchId, { batch_number: removed.batch_number });
    writeState(db);
    return { ok: true } as T;
  }

  // --- SUPPLIERS ---
  if (method === 'GET' && path === '/api/suppliers') {
    const suppliers = db.suppliers
      .map((s) => {
        const supPurchases = db.purchases.filter((pu) => pu.supplier_id === s.id);
        return {
          ...s,
          purchase_count: supPurchases.length,
          total_purchased: roundMoney(supPurchases.reduce((sum, pu) => sum + pu.total_amount, 0)),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    return { suppliers } as T;
  }

  if (method === 'POST' && path === '/api/suppliers') {
    const name = String(body.name ?? '').trim();
    if (!name) throw new Error('Supplier name is required.');
    const sup: Supplier = {
      id: allocId(db, 'suppliers'),
      name,
      contact_person: String(body.contact_person ?? ''),
      phone: String(body.phone ?? ''),
      email: String(body.email ?? ''),
      address: String(body.address ?? ''),
      notes: String(body.notes ?? ''),
      active: 1,
      created_by: actorName,
    };
    db.suppliers.push(sup);
    pushAudit(db, 'create_supplier', 'supplier', sup.id, { name });
    writeState(db);
    return { supplier: sup } as T;
  }

  const supplierMatch = path.match(/^\/api\/suppliers\/(\d+)$/);
  if (method === 'PUT' && supplierMatch) {
    const id = Number(supplierMatch[1]);
    const sup = db.suppliers.find((s) => s.id === id);
    if (!sup) throw new Error('Supplier not found.');
    sup.name = String(body.name ?? sup.name).trim() || sup.name;
    sup.contact_person = String(body.contact_person ?? sup.contact_person);
    sup.phone = String(body.phone ?? sup.phone);
    sup.email = String(body.email ?? sup.email);
    sup.address = String(body.address ?? sup.address);
    sup.notes = String(body.notes ?? sup.notes);
    pushAudit(db, 'update_supplier', 'supplier', id, { name: sup.name });
    writeState(db);
    return { supplier: sup } as T;
  }

  if (method === 'DELETE' && supplierMatch) {
    const id = Number(supplierMatch[1]);
    const idx = db.suppliers.findIndex((s) => s.id === id);
    if (idx === -1) throw new Error('Supplier not found.');
    const [removed] = db.suppliers.splice(idx, 1);
    pushAudit(db, 'delete_supplier', 'supplier', id, { name: removed.name });
    writeState(db);
    return { ok: true } as T;
  }

  // --- PURCHASES ---
  if (method === 'GET' && path === '/api/purchases') {
    const filterSup = params.get('supplier_id') ? Number(params.get('supplier_id')) : null;
    const purchases = [...db.purchases]
      .filter((pu) => (!filterSup ? true : pu.supplier_id === filterSup))
      .sort((a, b) => b.id - a.id)
      .map((pu) => {
        const items = db.purchaseItems
          .filter((it) => it.purchase_id === pu.id)
          .map((it) => {
            const prod = db.products.find((p) => p.id === it.product_id);
            return {
              ...it,
              product_name: prod?.name ?? 'Product',
              sku: prod?.sku ?? '',
              unit: prod?.unit ?? 'unit',
              area_name: areaNameById(db, it.area_id),
            };
          });
        return {
          ...pu,
          supplier_name: pu.supplier_id ? db.suppliers.find((s) => s.id === pu.supplier_id)?.name ?? '' : '',
          items,
        };
      });
    return { purchases } as T;
  }

  if (method === 'POST' && path === '/api/purchases') {
    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0) throw new Error('At least one product line is required.');

    const invoiceNo = String(body.invoice_no ?? '').trim() || `PO-${Date.now()}`;
    const purchaseDate = String(body.purchase_date ?? todayStr()) || todayStr();
    const supplierId = body.supplier_id ? Number(body.supplier_id) : null;
    const taxAmount = Math.max(0, Number(body.tax_amount ?? 0) || 0);

    let subtotal = 0;
    for (const line of rawItems) {
      const qty = Number(line.quantity);
      const cost = Number(line.unit_cost);
      if (!Number.isFinite(qty) || qty <= 0) throw new Error('Purchase quantity must be positive.');
      if (!Number.isFinite(cost) || cost < 0) throw new Error('Unit cost must be non-negative.');
      subtotal = roundMoney(subtotal + qty * cost);
    }

    const totalAmount = roundMoney(subtotal + taxAmount);
    const paidAmount = Math.max(0, Number(body.paid_amount ?? totalAmount) || 0);
    const poId = allocId(db, 'purchases');

    const newPurchase = {
      id: poId,
      invoice_no: invoiceNo,
      supplier_id: supplierId,
      purchase_date: purchaseDate,
      subtotal,
      tax_amount: taxAmount,
      total_amount: totalAmount,
      paid_amount: paidAmount,
      notes: String(body.notes ?? ''),
      created_by: actorName,
    };
    db.purchases.push(newPurchase);

    for (const line of rawItems) {
      let prod = line.product_id ? db.products.find((p) => p.id === Number(line.product_id)) : undefined;
      if (!prod && line.new_product && typeof line.new_product === 'object') {
        const np = line.new_product as Record<string, any>;
        const npName = String(np.name ?? '').trim();
        const npSku = String(np.sku ?? '').trim();
        if (!npName || !npSku) throw new Error('New product name and SKU are required.');
        if (db.products.some((p) => p.sku.toLowerCase() === npSku.toLowerCase())) {
          throw new Error(`SKU "${npSku}" already exists.`);
        }
        const newProdId = allocId(db, 'products');
        prod = {
          id: newProdId,
          name: npName,
          sku: npSku,
          category: String(np.category ?? 'Nitrogenous'),
          npk_grade: String(np.npk_grade ?? ''),
          package_size: Number(np.package_size ?? 1) || 1,
          unit: String(np.unit ?? 'kg') || 'kg',
          manufacturer: String(np.manufacturer ?? line.manufacturer ?? ''),
          cost_price: Number(line.unit_cost ?? 0) || 0,
          selling_price: Number(np.selling_price ?? 0) || 0,
          tax_setting: 'default',
          custom_tax_rate: 0,
          reorder_level: Number(np.reorder_level ?? 10) || 0,
          stock_qty: 0,
          active: 1,
          created_by: actorName,
          updated_by: actorName,
          updated_at: nowISO(),
        };
        db.products.push(prod);
      }
      if (!prod) throw new Error('Selected product not found.');
      const qty = Number(line.quantity);
      const cost = Number(line.unit_cost);
      const areaId = line.area_id ? Number(line.area_id) : db.areas[0]?.id ?? null;

      const batchId = allocId(db, 'batches');
      db.batches.push({
        id: batchId,
        product_id: prod.id,
        area_id: areaId,
        batch_number: String(line.batch_number ?? '').trim(),
        manufacturer: String(line.manufacturer ?? prod.manufacturer ?? '').trim(),
        supplier_id: supplierId,
        purchase_id: poId,
        initial_qty: qty,
        remaining_qty: qty,
        unit_cost: cost,
        mfg_date: String(line.mfg_date ?? ''),
        expiry_date: String(line.expiry_date ?? ''),
        received_at: purchaseDate,
        notes: `Received via ${invoiceNo}`,
        created_by: actorName,
      });

      db.purchaseItems.push({
        id: allocId(db, 'purchaseItems'),
        purchase_id: poId,
        product_id: prod.id,
        batch_id: batchId,
        area_id: areaId,
        manufacturer: String(line.manufacturer ?? prod.manufacturer ?? ''),
        batch_number: String(line.batch_number ?? ''),
        mfg_date: String(line.mfg_date ?? ''),
        expiry_date: String(line.expiry_date ?? ''),
        quantity: qty,
        unit_cost: cost,
        line_total: roundMoney(qty * cost),
      });

      const before = prod.stock_qty;
      prod.stock_qty = roundMoney(prod.stock_qty + qty);
      prod.cost_price = cost > 0 ? cost : prod.cost_price;
      prod.updated_at = nowISO();

      db.stockMovements.push({
        id: allocId(db, 'stockMovements'),
        product_id: prod.id,
        batch_id: batchId,
        movement_type: 'purchase',
        qty_delta: qty,
        quantity_before: before,
        quantity_after: prod.stock_qty,
        reference_type: 'purchase',
        reference_id: poId,
        reason: `Purchase ${invoiceNo}`,
        created_by: actorName,
        created_at: nowISO(),
      });
    }

    pushAudit(db, 'create_purchase', 'purchase', poId, { invoiceNo, totalAmount });
    writeState(db);
    return { purchase: newPurchase } as T;
  }

  const purchaseMatch = path.match(/^\/api\/purchases\/(\d+)$/);
  if (method === 'DELETE' && purchaseMatch) {
    const poId = Number(purchaseMatch[1]);
    const idx = db.purchases.findIndex((p) => p.id === poId);
    if (idx === -1) throw new Error('Purchase not found.');
    const [removed] = db.purchases.splice(idx, 1);
    const poItems = db.purchaseItems.filter((it) => it.purchase_id === poId);
    db.purchaseItems = db.purchaseItems.filter((it) => it.purchase_id !== poId);
    for (const item of poItems) {
      if (item.batch_id) {
        db.batches = db.batches.filter((b) => b.id !== item.batch_id);
      }
      recalcProductStockFromBatches(db, item.product_id);
    }
    pushAudit(db, 'delete_purchase', 'purchase', poId, { invoice_no: removed.invoice_no });
    writeState(db);
    return { ok: true } as T;
  }

  // --- CUSTOMERS & LEDGER & PAYMENTS ---
  if (method === 'GET' && path === '/api/customers') {
    const customers = db.customers
      .map((c) => enrichCustomer(db, c))
      .sort((a, b) => (b.outstanding_balance || 0) - (a.outstanding_balance || 0) || a.name.localeCompare(b.name));
    return { customers } as T;
  }

  const customerMatch = path.match(/^\/api\/customers\/(\d+)$/);
  if (method === 'GET' && customerMatch) {
    const id = Number(customerMatch[1]);
    const cust = db.customers.find((c) => c.id === id);
    if (!cust) throw new Error('Customer not found.');
    const sales = db.sales
      .filter((s) => s.customer_id === id)
      .sort((a, b) => b.id - a.id)
      .map((s) => enrichSale(db, s));
    const payments = db.customerPayments.filter((p) => p.customer_id === id).sort((a, b) => b.id - a.id);
    return { customer: enrichCustomer(db, cust), sales, payments } as T;
  }

  if (method === 'POST' && path === '/api/customers') {
    const name = String(body.name ?? '').trim();
    if (!name) throw new Error('Customer name is required.');
    const cust: Customer = {
      id: allocId(db, 'customers'),
      name,
      phone: String(body.phone ?? ''),
      email: String(body.email ?? ''),
      address: String(body.address ?? ''),
      credit_limit: Math.max(0, Number(body.credit_limit ?? 0) || 0),
      notes: String(body.notes ?? ''),
      active: 1,
    };
    db.customers.push(cust);
    pushAudit(db, 'create_customer', 'customer', cust.id, { name });
    writeState(db);
    return { customer: enrichCustomer(db, cust) } as T;
  }

  if (method === 'PUT' && customerMatch) {
    const id = Number(customerMatch[1]);
    const cust = db.customers.find((c) => c.id === id);
    if (!cust) throw new Error('Customer not found.');
    cust.name = String(body.name ?? cust.name).trim() || cust.name;
    cust.phone = String(body.phone ?? cust.phone);
    cust.email = String(body.email ?? cust.email);
    cust.address = String(body.address ?? cust.address);
    cust.credit_limit = Math.max(0, Number(body.credit_limit ?? cust.credit_limit) || 0);
    cust.notes = String(body.notes ?? cust.notes);
    pushAudit(db, 'update_customer', 'customer', id, { name: cust.name });
    writeState(db);
    return { customer: enrichCustomer(db, cust) } as T;
  }

  if (method === 'DELETE' && customerMatch) {
    const id = Number(customerMatch[1]);
    const idx = db.customers.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Customer not found.');
    const [removed] = db.customers.splice(idx, 1);
    for (const s of db.sales) {
      if (s.customer_id === id) s.customer_id = null;
    }
    db.customerPayments = db.customerPayments.filter((p) => p.customer_id !== id);
    pushAudit(db, 'delete_customer', 'customer', id, { name: removed.name });
    writeState(db);
    return { ok: true } as T;
  }

  const custPayMatch = path.match(/^\/api\/customers\/(\d+)\/payments$/);
  if (method === 'POST' && custPayMatch) {
    const custId = Number(custPayMatch[1]);
    const cust = db.customers.find((c) => c.id === custId);
    if (!cust) throw new Error('Customer not found.');
    let remaining = roundMoney(Number(body.amount));
    if (!Number.isFinite(remaining) || remaining <= 0) throw new Error('Payment amount must be positive.');

    const openSales = db.sales
      .filter((s) => s.customer_id === custId && s.balance_due > 0.005)
      .sort((a, b) => a.sale_date.localeCompare(b.sale_date) || a.id - b.id);

    for (const sale of openSales) {
      if (remaining <= 0) break;
      const apply = roundMoney(Math.min(sale.balance_due, remaining));
      sale.paid_amount = roundMoney(sale.paid_amount + apply);
      sale.balance_due = roundMoney(Math.max(0, sale.balance_due - apply));
      sale.status = sale.balance_due <= 0.005 ? 'paid' : 'partial';
      remaining = roundMoney(remaining - apply);
    }

    const payment: CustomerPaymentRecord = {
      id: allocId(db, 'customerPayments'),
      customer_id: custId,
      sale_id: openSales[0]?.id ?? null,
      amount: roundMoney(Number(body.amount)),
      payment_method: String(body.payment_method ?? 'Cash'),
      payment_date: String(body.payment_date ?? todayStr()) || todayStr(),
      notes: String(body.notes ?? ''),
      created_by: actorName,
      created_at: nowISO(),
    };
    db.customerPayments.push(payment);

    pushAudit(db, 'record_customer_payment', 'customer', custId, { amount: payment.amount });
    writeState(db);
    return { payment, customer: enrichCustomer(db, cust) } as T;
  }

  // --- SALES & RECEIPTS ---
  if (method === 'GET' && path === '/api/sales') {
    const sales = [...db.sales].sort((a, b) => b.id - a.id).map((s) => enrichSale(db, s));
    return { sales } as T;
  }

  const saleMatch = path.match(/^\/api\/sales\/(\d+)$/);
  if (method === 'GET' && saleMatch) {
    const id = Number(saleMatch[1]);
    const sale = db.sales.find((s) => s.id === id);
    if (!sale) throw new Error('Receipt not found.');
    const items = db.saleItems.filter((it) => it.sale_id === id);
    const deliveries = db.whatsappDeliveries.filter((d) => d.sale_id === id).sort((a, b) => b.id - a.id);
    return { sale: enrichSale(db, sale), items, deliveries } as T;
  }

  if (method === 'POST' && path === '/api/sales') {
    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0) throw new Error('Cart is empty.');

    const customerId = body.customer_id ? Number(body.customer_id) : null;
    const customer = customerId ? db.customers.find((c) => c.id === customerId) : null;
    const saleDate = String(body.sale_date ?? todayStr()) || todayStr();
    const discountAmount = Math.max(0, Number(body.discount_amount ?? 0) || 0);
    const paymentMethod = String(body.payment_method ?? 'Cash');
    const allowNegative = Boolean(body.allow_negative_override);
    const receiptNo = `RCP-${String(db.nextIds.sales ?? 1).padStart(4, '0')}`;
    const saleId = allocId(db, 'sales');

    let subtotal = 0;
    let taxTotal = 0;
    const pendingSaleItems: SaleItem[] = [];
    const pendingMovements: StockMovement[] = [];
    const batchUpdates: Array<{ batch: Batch; delta: number }> = [];
    const prodUpdates = new Map<number, number>();

    for (const line of rawItems) {
      let prod = line.product_id ? db.products.find((p) => p.id === Number(line.product_id)) : undefined;
      if (!prod && line.new_product && typeof line.new_product === 'object') {
        const np = line.new_product as Record<string, any>;
        const npName = String(np.name ?? '').trim();
        const npSku = String(np.sku ?? '').trim();
        if (!npName || !npSku) throw new Error('New product name and SKU are required.');
        if (db.products.some((p) => p.sku.toLowerCase() === npSku.toLowerCase())) {
          throw new Error(`SKU "${npSku}" already exists.`);
        }
        const newProdId = allocId(db, 'products');
        prod = {
          id: newProdId,
          name: npName,
          sku: npSku,
          category: String(np.category ?? 'Nitrogenous'),
          npk_grade: String(np.npk_grade ?? ''),
          package_size: Number(np.package_size ?? 1) || 1,
          unit: String(np.unit ?? 'kg') || 'kg',
          manufacturer: String(np.manufacturer ?? line.manufacturer ?? ''),
          cost_price: Number(line.unit_cost ?? 0) || 0,
          selling_price: Number(np.selling_price ?? 0) || 0,
          tax_setting: 'default',
          custom_tax_rate: 0,
          reorder_level: Number(np.reorder_level ?? 10) || 0,
          stock_qty: 0,
          active: 1,
          created_by: actorName,
          updated_by: actorName,
          updated_at: nowISO(),
        };
        db.products.push(prod);
      }
      if (!prod) throw new Error('Selected product not found.');
      const qty = Number(line.quantity);
      const unitPrice = Number(line.unit_price ?? prod.selling_price);
      if (!Number.isFinite(qty) || qty <= 0) throw new Error(`Invalid quantity for ${prod.name}.`);
      if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new Error(`Invalid price for ${prod.name}.`);

      const currentStock = prodUpdates.has(prod.id) ? prodUpdates.get(prod.id)! : prod.stock_qty;
      if (qty > currentStock && !allowNegative) {
        throw new Error(`Insufficient stock for ${prod.name}. Available: ${currentStock} ${prod.unit}`);
      }

      const taxRate = getEffectiveTaxRate(db.settings, prod);
      const allocations: Array<{ batch: Batch | null; takeQty: number }> = [];
      let qtyLeft = qty;

      if (line.batch_id) {
        const chosen = db.batches.find((b) => b.id === Number(line.batch_id) && b.product_id === prod.id);
        if (!chosen) throw new Error('Selected batch does not match product.');
        const pendingUsed = batchUpdates.filter((u) => u.batch.id === chosen.id).reduce((s, u) => s + u.delta, 0);
        const avail = roundMoney(chosen.remaining_qty - pendingUsed);
        const take = allowNegative ? qtyLeft : Math.min(avail, qtyLeft);
        if (take < qtyLeft && !allowNegative) {
          throw new Error(`Batch ${chosen.batch_number} only has ${avail} ${prod.unit}. Switch to FEFO Auto-Split.`);
        }
        allocations.push({ batch: chosen, takeQty: take });
        qtyLeft = roundMoney(qtyLeft - take);
      } else {
        const availableBatches = sortBatchesFefo(db.batches.filter((b) => b.product_id === prod.id && b.remaining_qty > 0));
        for (const b of availableBatches) {
          if (qtyLeft <= 0) break;
          const pendingUsed = batchUpdates.filter((u) => u.batch.id === b.id).reduce((s, u) => s + u.delta, 0);
          const avail = roundMoney(b.remaining_qty - pendingUsed);
          if (avail <= 0) continue;
          const take = Math.min(avail, qtyLeft);
          allocations.push({ batch: b, takeQty: take });
          qtyLeft = roundMoney(qtyLeft - take);
        }
        if (qtyLeft > 0) {
          if (!allowNegative) {
            throw new Error(`Not enough batch stock for ${prod.name}.`);
          }
          allocations.push({ batch: null, takeQty: qtyLeft });
        }
      }

      for (const alloc of allocations) {
        const gross = roundMoney(alloc.takeQty * unitPrice);
        let lineTax = 0;
        let lineSubtotal = gross;
        if (db.settings.tax_mode === 'exclusive' && taxRate > 0) {
          lineTax = roundMoney((gross * taxRate) / 100);
        } else if (db.settings.tax_mode === 'inclusive' && taxRate > 0) {
          lineTax = roundMoney((gross * taxRate) / (100 + taxRate));
          lineSubtotal = roundMoney(gross - lineTax);
        }
        const lineTotal = db.settings.tax_mode === 'exclusive' ? roundMoney(gross + lineTax) : gross;
        subtotal = roundMoney(subtotal + lineSubtotal);
        taxTotal = roundMoney(taxTotal + lineTax);

        pendingSaleItems.push({
          id: allocId(db, 'saleItems'),
          sale_id: saleId,
          product_id: prod.id,
          product_name: prod.name,
          sku: prod.sku,
          npk_grade: prod.npk_grade,
          package_size: prod.package_size,
          unit: prod.unit,
          batch_id: alloc.batch?.id ?? null,
          batch_number: alloc.batch?.batch_number ?? null,
          batch_manufacturer: alloc.batch?.manufacturer ?? null,
          mfg_date: alloc.batch?.mfg_date ?? null,
          expiry_date: alloc.batch?.expiry_date ?? null,
          quantity: alloc.takeQty,
          unit_price: unitPrice,
          tax_rate: taxRate,
          tax_amount: lineTax,
          line_total: lineTotal,
        });

        if (alloc.batch) {
          batchUpdates.push({ batch: alloc.batch, delta: alloc.takeQty });
        }

        const before = prodUpdates.has(prod.id) ? prodUpdates.get(prod.id)! : prod.stock_qty;
        const after = roundMoney(before - alloc.takeQty);
        prodUpdates.set(prod.id, after);

        pendingMovements.push({
          id: allocId(db, 'stockMovements'),
          product_id: prod.id,
          batch_id: alloc.batch?.id ?? null,
          movement_type: 'sale',
          qty_delta: -alloc.takeQty,
          quantity_before: before,
          quantity_after: after,
          reference_type: 'sale',
          reference_id: saleId,
          reason: `Demo sale ${receiptNo}`,
          created_by: actorName,
          created_at: nowISO(),
        });
      }
    }

    const totalAmount = roundMoney(Math.max(0, subtotal + taxTotal - discountAmount));
    const isCreditMethod = paymentMethod.toLowerCase().includes('credit');
    let paidAmount =
      body.paid_amount !== undefined && body.paid_amount !== ''
        ? roundMoney(Math.max(0, Number(body.paid_amount) || 0))
        : isCreditMethod
        ? 0
        : totalAmount;
    if (paidAmount > totalAmount) paidAmount = totalAmount;
    const balanceDue = roundMoney(Math.max(0, totalAmount - paidAmount));

    if (balanceDue > 0.005) {
      if (!customer) throw new Error('Please select a customer for credit / partial payment sales.');
      if (customer.credit_limit > 0) {
        const currentDue = enrichCustomer(db, customer).outstanding_balance || 0;
        if (currentDue + balanceDue > customer.credit_limit) {
          throw new Error(`Sale exceeds ${customer.name}'s credit limit.`);
        }
      }
    }

    for (const u of batchUpdates) {
      u.batch.remaining_qty = roundMoney(u.batch.remaining_qty - u.delta);
    }
    for (const [pid, nextQty] of prodUpdates.entries()) {
      const prod = db.products.find((p) => p.id === pid);
      if (prod) {
        prod.stock_qty = nextQty;
        prod.updated_at = nowISO();
      }
    }

    const sale: Sale = {
      id: saleId,
      receipt_no: receiptNo,
      customer_id: customerId,
      sale_date: saleDate,
      subtotal,
      discount_amount: discountAmount,
      tax_amount: taxTotal,
      total_amount: totalAmount,
      paid_amount: paidAmount,
      balance_due: balanceDue,
      payment_method: paymentMethod,
      status: balanceDue <= 0.005 ? 'paid' : paidAmount > 0 ? 'partial' : 'credit',
      allow_negative_override: allowNegative ? 1 : 0,
      notes: String(body.notes ?? ''),
      created_by: actorName,
      created_at: nowISO(),
    };
    db.sales.push(sale);
    db.saleItems.push(...pendingSaleItems);
    db.stockMovements.push(...pendingMovements);

    if (customerId && paidAmount > 0) {
      db.customerPayments.push({
        id: allocId(db, 'customerPayments'),
        customer_id: customerId,
        sale_id: saleId,
        amount: paidAmount,
        payment_method: paymentMethod,
        payment_date: saleDate,
        notes: `Paid at billing (${receiptNo})`,
        created_by: actorName,
        created_at: nowISO(),
      });
    }

    pushAudit(db, 'create_sale', 'sale', saleId, { receiptNo, totalAmount, balanceDue });
    writeState(db);
    return { sale: enrichSale(db, sale) } as T;
  }

  if (method === 'DELETE' && saleMatch) {
    const saleId = Number(saleMatch[1]);
    const idx = db.sales.findIndex((s) => s.id === saleId);
    if (idx === -1) throw new Error('Sale not found.');
    const [removed] = db.sales.splice(idx, 1);
    const lines = db.saleItems.filter((it) => it.sale_id === saleId);
    db.saleItems = db.saleItems.filter((it) => it.sale_id !== saleId);
    db.customerPayments = db.customerPayments.filter((p) => p.sale_id !== saleId);

    for (const line of lines) {
      const prod = db.products.find((p) => p.id === line.product_id);
      if (line.batch_id) {
        const batch = db.batches.find((b) => b.id === line.batch_id);
        if (batch) batch.remaining_qty = roundMoney(batch.remaining_qty + line.quantity);
      }
      if (prod) {
        const before = prod.stock_qty;
        prod.stock_qty = roundMoney(prod.stock_qty + line.quantity);
        db.stockMovements.push({
          id: allocId(db, 'stockMovements'),
          product_id: prod.id,
          batch_id: line.batch_id,
          movement_type: 'return',
          qty_delta: line.quantity,
          quantity_before: before,
          quantity_after: prod.stock_qty,
          reference_type: 'sale_void',
          reference_id: saleId,
          reason: `Voided/deleted demo receipt ${removed.receipt_no}`,
          created_by: actorName,
          created_at: nowISO(),
        });
      }
    }

    pushAudit(db, 'delete_sale', 'sale', saleId, { receipt_no: removed.receipt_no });
    writeState(db);
    return { ok: true } as T;
  }

  // --- DEMO WHATSAPP SIMULATION ---
  const waSaleMatch = path.match(/^\/api\/sales\/(\d+)\/whatsapp$/);
  if (method === 'POST' && waSaleMatch) {
    const saleId = Number(waSaleMatch[1]);
    const sale = db.sales.find((s) => s.id === saleId);
    if (!sale) throw new Error('Sale not found.');
    const phone = String(body.phone ?? '').trim();
    if (!phone) throw new Error('WhatsApp phone number is required.');

    const delivery: WhatsAppDelivery = {
      id: allocId(db, 'whatsappDeliveries'),
      sale_id: saleId,
      receipt_no: sale.receipt_no,
      recipient_phone: phone,
      message_mode: 'demo-preview',
      message_preview: `${db.settings.shop_name} Receipt ${sale.receipt_no} — Total ${db.settings.currency_symbol}${sale.total_amount}`,
      status: 'successful',
      provider_message_id: `demo-wamid-${Date.now()}`,
      provider_status_detail: 'Simulated in frontend demo mode (no external WhatsApp API call)',
      error_message: '',
      attempt_count: 1,
      sent_by: actorName,
      created_at: nowISO(),
      updated_at: nowISO(),
      confirmed_at: nowISO(),
    };
    db.whatsappDeliveries.push(delivery);
    writeState(db);
    return { delivery, needsSetup: false } as T;
  }

  const waRetryMatch = path.match(/^\/api\/whatsapp-deliveries\/(\d+)\/retry$/);
  if (method === 'POST' && waRetryMatch) {
    const delivId = Number(waRetryMatch[1]);
    const delivery = db.whatsappDeliveries.find((d) => d.id === delivId);
    if (!delivery) throw new Error('Delivery record not found.');
    delivery.status = 'successful';
    delivery.attempt_count += 1;
    delivery.provider_status_detail = 'Simulated retry succeeded in demo mode';
    delivery.updated_at = nowISO();
    delivery.confirmed_at = nowISO();
    writeState(db);
    return { delivery, needsSetup: false } as T;
  }

  // --- EXPENSES ---
  if (method === 'GET' && path === '/api/expenses') {
    const expenses = [...db.expenses].sort((a, b) => b.expense_date.localeCompare(a.expense_date) || b.id - a.id);
    return { expenses } as T;
  }

  if (method === 'POST' && path === '/api/expenses') {
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Expense amount must be positive.');
    const ex: Expense = {
      id: allocId(db, 'expenses'),
      expense_date: String(body.expense_date ?? todayStr()) || todayStr(),
      category: String(body.category ?? 'Other'),
      amount: roundMoney(amount),
      payment_method: String(body.payment_method ?? 'Cash'),
      vendor: String(body.vendor ?? ''),
      notes: String(body.notes ?? ''),
      created_by: actorName,
    };
    db.expenses.push(ex);
    pushAudit(db, 'create_expense', 'expense', ex.id, { category: ex.category, amount: ex.amount });
    writeState(db);
    return { expense: ex } as T;
  }

  const expenseMatch = path.match(/^\/api\/expenses\/(\d+)$/);
  if (method === 'PUT' && expenseMatch) {
    const id = Number(expenseMatch[1]);
    const ex = db.expenses.find((e) => e.id === id);
    if (!ex) throw new Error('Expense not found.');
    const amount = Number(body.amount ?? ex.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Expense amount must be positive.');
    ex.expense_date = String(body.expense_date ?? ex.expense_date);
    ex.category = String(body.category ?? ex.category);
    ex.amount = roundMoney(amount);
    ex.payment_method = String(body.payment_method ?? ex.payment_method);
    ex.vendor = String(body.vendor ?? ex.vendor);
    ex.notes = String(body.notes ?? ex.notes);
    pushAudit(db, 'update_expense', 'expense', id, { category: ex.category, amount: ex.amount });
    writeState(db);
    return { expense: ex } as T;
  }

  if (method === 'DELETE' && expenseMatch) {
    const id = Number(expenseMatch[1]);
    const idx = db.expenses.findIndex((e) => e.id === id);
    if (idx === -1) throw new Error('Expense not found.');
    const [removed] = db.expenses.splice(idx, 1);
    pushAudit(db, 'delete_expense', 'expense', id, { category: removed.category, amount: removed.amount });
    writeState(db);
    return { ok: true } as T;
  }

  // --- REPORTS ---
  const reportMatch = path.match(/^\/api\/reports\/([a-z-]+)$/);
  if (method === 'GET' && reportMatch) {
    const startDate = params.get('startDate') || '1900-01-01';
    const endDate = params.get('endDate') || '2999-12-31';
    return { rows: buildReportRows(db, reportMatch[1], startDate, endDate) } as T;
  }

  // --- SETTINGS & AUDIT LOGS ---
  if (method === 'GET' && path === '/api/settings') {
    return { settings: db.settings, whatsapp: DEMO_WHATSAPP_STATUS } as T;
  }

  if (method === 'PUT' && path === '/api/settings') {
    db.settings = {
      ...db.settings,
      shop_name: String(body.shop_name ?? db.settings.shop_name).trim() || db.settings.shop_name,
      country_region: String(body.country_region ?? db.settings.country_region),
      address: String(body.address ?? db.settings.address),
      gstin: String(body.gstin ?? db.settings.gstin),
      plus_code: String(body.plus_code ?? db.settings.plus_code),
      latitude: Number(body.latitude ?? db.settings.latitude) || db.settings.latitude,
      longitude: Number(body.longitude ?? db.settings.longitude) || db.settings.longitude,
      currency_code: String(body.currency_code ?? db.settings.currency_code),
      currency_symbol: String(body.currency_symbol ?? db.settings.currency_symbol),
      tax_mode: body.tax_mode ?? db.settings.tax_mode,
      tax_label: String(body.tax_label ?? db.settings.tax_label),
      default_tax_rate: Number(body.default_tax_rate ?? db.settings.default_tax_rate) || 0,
      units: Array.isArray(body.units) ? body.units : db.settings.units,
      payment_methods: Array.isArray(body.payment_methods) ? body.payment_methods : db.settings.payment_methods,
      expense_categories: Array.isArray(body.expense_categories)
        ? body.expense_categories
        : db.settings.expense_categories,
      receipt_footer: String(body.receipt_footer ?? db.settings.receipt_footer),
      setup_completed: true,
      updated_by: actorName,
      updated_at: nowISO(),
    };
    pushAudit(db, 'update_settings', 'settings', 1, { shop_name: db.settings.shop_name });
    writeState(db);
    return { settings: db.settings } as T;
  }

  if (method === 'GET' && path === '/api/audit-logs') {
    return { logs: db.auditLogs } as T;
  }

  throw new Error(`Unsupported demo operation: ${method} ${path}`);
}
