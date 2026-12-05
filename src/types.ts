export type UserRole = 'owner' | 'staff';

export interface User {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
  active?: number;
  created_at?: string;
}

export interface ShopSettings {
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
  units: string[];
  payment_methods: string[];
  expense_categories: string[];
  receipt_footer: string;
  setup_completed: boolean;
  updated_by?: string;
  updated_at?: string;
}

export interface Product {
  id: number;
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
  custom_tax_rate: number;
  reorder_level: number;
  stock_qty: number;
  active: number;
  active_batches?: number;
  next_expiry?: string | null;
  created_by: string;
  updated_by: string;
  updated_at: string;
}

export interface ShopArea {
  id: number;
  code: string;
  name: string;
  building_type: 'showroom' | 'storage' | 'warehouse' | 'receiving' | string;
  description: string;
  sort_order: number;
}

export interface DashboardAreaSummary extends ShopArea {
  product_count: number;
  batch_count: number;
  total_quantity: number;
  low_stock_count: number;
  expiring_soon_count: number;
  expired_count: number;
  sample_batch_count: number;
  health_status: 'normal' | 'warning' | 'critical';
}

export interface DashboardAreaBatch {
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
}

export interface Batch {
  id: number;
  product_id: number;
  area_id?: number | null;
  area_name?: string;
  product_name?: string;
  sku?: string;
  unit?: string;
  npk_grade?: string;
  batch_number: string;
  manufacturer: string;
  supplier_id: number | null;
  supplier_name?: string | null;
  purchase_id: number | null;
  initial_qty: number;
  remaining_qty: number;
  unit_cost: number;
  mfg_date: string;
  expiry_date: string;
  received_at: string;
  notes: string;
  created_by: string;
}

export interface StockMovement {
  id: number;
  product_id: number;
  product_name?: string;
  sku?: string;
  unit?: string;
  batch_id: number | null;
  batch_number?: string | null;
  movement_type: 'purchase' | 'sale' | 'return' | 'damage' | 'expiry' | 'correction';
  qty_delta: number;
  quantity_before: number;
  quantity_after: number;
  reference_type: string;
  reference_id: number | null;
  reason: string;
  created_by: string;
  created_at: string;
}

export interface Supplier {
  id: number;
  name: string;
  contact_person: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  active: number;
  purchase_count?: number;
  total_purchased?: number;
  created_by: string;
}

export interface PurchaseItem {
  id?: number;
  product_id: number;
  product_name?: string;
  sku?: string;
  unit?: string;
  batch_id?: number | null;
  area_id?: number | null;
  area_name?: string;
  manufacturer: string;
  batch_number: string;
  mfg_date: string;
  expiry_date: string;
  quantity: number;
  unit_cost: number;
  line_total?: number;
}

export interface Purchase {
  id: number;
  invoice_no: string;
  supplier_id: number | null;
  supplier_name?: string;
  purchase_date: string;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  paid_amount: number;
  notes: string;
  created_by: string;
  items?: PurchaseItem[];
}

export interface Customer {
  id: number;
  name: string;
  phone: string;
  email: string;
  address: string;
  credit_limit: number;
  notes: string;
  active: number;
  sale_count?: number;
  total_billed?: number;
  outstanding_balance?: number;
}

export interface Sale {
  id: number;
  receipt_no: string;
  customer_id: number | null;
  customer_name?: string;
  customer_phone?: string;
  customer_address?: string;
  sale_date: string;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total_amount: number;
  paid_amount: number;
  balance_due: number;
  payment_method: string;
  status: string;
  allow_negative_override: number;
  notes: string;
  created_by: string;
  created_at: string;
  item_count?: number;
  last_whatsapp_id?: number | null;
  last_whatsapp_status?: 'pending' | 'successful' | 'failed' | null;
  last_whatsapp_phone?: string | null;
  last_whatsapp_error?: string | null;
}

export interface SaleItem {
  id: number;
  sale_id: number;
  product_id: number;
  product_name: string;
  sku: string;
  npk_grade: string;
  package_size: number;
  unit: string;
  batch_id: number | null;
  batch_number: string | null;
  batch_manufacturer: string | null;
  mfg_date: string | null;
  expiry_date: string | null;
  quantity: number;
  unit_price: number;
  tax_rate: number;
  tax_amount: number;
  line_total: number;
}

export interface WhatsAppStatusInfo {
  configured: boolean;
  apiVersion: string;
  messageMode: 'template' | 'text';
  templateName: string | null;
  webhookConfigured: boolean;
}

export interface WhatsAppDelivery {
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

export interface Expense {
  id: number;
  expense_date: string;
  category: string;
  amount: number;
  payment_method: string;
  vendor: string;
  notes: string;
  created_by: string;
}

export interface AuditLog {
  id: number;
  user_id: number | null;
  username: string;
  action: string;
  entity_type: string;
  entity_id: number | null;
  details_json: string;
  created_at: string;
}

export type NavSection =
  | 'dashboard'
  | 'sales'
  | 'products'
  | 'batches'
  | 'purchases'
  | 'customers'
  | 'suppliers'
  | 'expenses'
  | 'reports'
  | 'settings';

