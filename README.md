# AgriCore Ledger — Fertilizer Shop Management System

A mobile-friendly, database-backed web application for managing daily fertilizer shop operations across phones and desktop computers.

## Quick Start

1. **Install dependencies** (already done if `node_modules` is present):
   ```powershell
   npm install
   ```
2. **Build the frontend and start the production server**:
   ```powershell
   npm run build
   npm start
   ```
   Then open **http://localhost:3000** in your browser (or from a phone on the same Wi-Fi network using your computer's local IP, e.g. `http://192.168.1.x:3000`).

3. **Development mode (hot reload)**:
   ```powershell
   npm run dev
   ```
   Starts the API server on port `3000` and Vite dev server on port `5173`.

## Direct Single-Owner Access

No username or password sign-in is required—opening **http://localhost:3000** takes you straight to your shop dashboard with full owner access.

## Settings to Configure Before Live Use

Go to **10. Settings** and replace the placeholder values:
1. `[SHOP NAME]` — your real fertilizer store name
2. `[COUNTRY OR REGION]` — your country or state
3. `[CURRENCY]` / `CUR` — your currency symbol and code
4. **Tax Setting** (`CONFIGURE LATER` by default) — choose Exempt, Exclusive, or Inclusive tax and enter your local tax rate
5. Review **Units**, **Payment Methods**, and **Expense Categories**
6. Replace or deactivate `[SAMPLE]` products, suppliers, and customer once your real stock is entered.

## Connecting WhatsApp Business Platform (Official Cloud API)

WhatsApp credentials are kept strictly on the server via environment variables (never in browser code):

1. Create a Meta App in the [Meta for Developers](https://developers.facebook.com/) portal and add the **WhatsApp** product.
2. Copy your **Phone Number ID** and generate a permanent System User **Access Token** with `whatsapp_business_messaging` permission.
3. For business-initiated receipt notifications outside a 24-hour customer chat window, create an approved utility template (for example `shop_receipt` in `en_US`) with 4 body variables: `{{1}}` Shop Name, `{{2}}` Receipt Number, `{{3}}` Total Amount, `{{4}}` Sale Date. (Or set `WHATSAPP_MESSAGE_MODE=text` when replying inside an active 24-hour customer session/test sandbox.)
4. Set the environment variables before running `npm start`:
   ```powershell
   $env:WHATSAPP_ACCESS_TOKEN="YOUR_META_PERMANENT_TOKEN"
   $env:WHATSAPP_PHONE_NUMBER_ID="YOUR_PHONE_NUMBER_ID"
   $env:WHATSAPP_API_VERSION="v21.0"
   $env:WHATSAPP_TEMPLATE_NAME="shop_receipt"
   $env:WHATSAPP_TEMPLATE_LANG="en_US"
   # Optional webhook verification token for delivery status callbacks (/api/webhooks/whatsapp):
   $env:WHATSAPP_WEBHOOK_VERIFY_TOKEN="your_random_verify_string"
   npm start
   ```
5. Every WhatsApp attempt is recorded in the `whatsapp_deliveries` table as `pending`, `successful` (only when Meta returns a `wamid`), or `failed` (with retry support from the receipt modal and Sales History).
