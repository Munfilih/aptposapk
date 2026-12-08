import * as db from '../../server/db';
import {
  activateStandaloneDemo,
  activateStandaloneRegistration,
  getCurrentStandaloneDemoAccess,
  submitStandaloneDemoRequest,
  translateTextToArabicNative,
} from './registrationPortal';
import { flushVirtualFs, getStoredDbBytes } from './vfsStore';

type LocalRouteResult = { status: number; body: unknown; binary?: Uint8Array; contentType?: string };

const sseListeners = new Set<(resource: string) => void>();

function emitLocalChange(resource: string): void {
  for (const listener of sseListeners) {
    try {
      listener(resource);
    } catch {
      // ignore listener errors
    }
  }
}

function resourceForPath(pathname: string): string | null {
  if (pathname.startsWith('/api/products') || pathname.startsWith('/api/inventory-options')) return 'products';
  if (pathname.startsWith('/api/sales')) return 'sales';
  if (pathname.startsWith('/api/purchases') || pathname.startsWith('/api/purchase-returns') || pathname.startsWith('/api/goods-receipts') || pathname.startsWith('/api/repackings') || pathname.startsWith('/api/scrap-buying')) return 'purchases';
  if (pathname.startsWith('/api/customers')) return 'customers';
  if (pathname.startsWith('/api/vendors')) return 'vendors';
  if (pathname.startsWith('/api/cashbook')) return 'cashbook';
  if (pathname.startsWith('/api/banking')) return 'banking';
  if (pathname.startsWith('/api/accounts') || pathname.startsWith('/api/ledger')) return 'accounts';
  if (pathname.startsWith('/api/settings') || pathname.startsWith('/api/version-control')) return 'settings';
  if (pathname.startsWith('/api/shifts')) return 'shifts';
  if (pathname.startsWith('/api/restaurant')) return 'restaurant';
  return null;
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function parseJsonBody(init?: RequestInit): Promise<Record<string, unknown>> {
  if (!init?.body) return {};
  if (typeof init.body === 'string') {
    try {
      const parsed = JSON.parse(init.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return {};
}

async function dispatchLocalApi(
  method: string,
  url: URL,
  init?: RequestInit
): Promise<LocalRouteResult> {
  const p = url.pathname;
  const q = url.searchParams;
  const m = method.toUpperCase();

  try {
    // ── HEALTH / NETWORK / REGISTRATION ───────────────────────────────
    if (m === 'GET' && p === '/api/health') {
      return { status: 200, body: { ok: true, mode: 'android-standalone', engine: 'sql.js' } };
    }
    if (m === 'GET' && p === '/api/network/info') {
      return { status: 200, body: { addresses: ['127.0.0.1'], port: 0, standalone: true } };
    }
    if (m === 'GET' && p === '/api/terminals/status') {
      return { status: 200, body: { authorized: true, isPrimary: true, standalone: true } };
    }
    if (m === 'GET' && p === '/api/terminals') {
      return { status: 200, body: [] };
    }
    if (m === 'POST' && p === '/api/terminals/heartbeat') {
      return { status: 200, body: { ok: true, standalone: true } };
    }
    if (m === 'GET' && p === '/api/dashboard/summary') {
      return { status: 200, body: await db.getDashboardSummary() };
    }
    if (m === 'GET' && p === '/api/registration/system-code') {
      const systemCode = await db.getRegistrationSystemCode();
      return { status: 200, body: { systemCode } };
    }
    if (m === 'GET' && p === '/api/registration/demo-access') {
      return { status: 200, body: await getCurrentStandaloneDemoAccess('check') };
    }
    if (m === 'POST' && p === '/api/registration/activate') {
      const body = await parseJsonBody(init);
      const key = typeof body.registrationKey === 'string' ? body.registrationKey : '';
      return await activateStandaloneRegistration(key);
    }
    if (m === 'POST' && p === '/api/registration/demo-requests') {
      const body = await parseJsonBody(init);
      return await submitStandaloneDemoRequest(body);
    }
    if (m === 'POST' && p === '/api/registration/demo-activate') {
      const body = await parseJsonBody(init);
      return await activateStandaloneDemo(body);
    }
    if (m === 'POST' && p === '/api/registration/requests') {
      const body = await parseJsonBody(init);
      if (body.requestType !== 'demo' && body.requestType !== 'license') {
        return { status: 400, body: { error: 'Choose demo activation or license registration.' } };
      }
      const reqRecord = await db.createRegistrationRequest({
        requestType: body.requestType,
        systemCode: typeof body.systemCode === 'string' ? body.systemCode : '',
        submittedKey: typeof body.submittedKey === 'string' ? body.submittedKey : '',
        requestedBy: typeof body.requestedBy === 'string' ? body.requestedBy : '',
      });
      return {
        status: 201,
        body: {
          requestId: reqRecord.id,
          status: reqRecord.status,
          message: 'Your request was received and is awaiting approval.',
        },
      };
    }
    if (m === 'POST' && p === '/api/registration/admin/list') {
      const body = await parseJsonBody(init);
      const admin = typeof body.password === 'string' ? await db.authenticateUser('aptadmin', body.password) : null;
      if (!admin || admin.username.toLowerCase() !== 'aptadmin') {
        return { status: 401, body: { error: 'Enter the valid aptadmin password to view requests.' } };
      }
      return { status: 200, body: await db.listRegistrationRequests() };
    }
    if (m === 'POST' && /^\/api\/registration\/admin\/\d+\/review$/.test(p)) {
      const body = await parseJsonBody(init);
      const admin = typeof body.password === 'string' ? await db.authenticateUser('aptadmin', body.password) : null;
      if (!admin || admin.username.toLowerCase() !== 'aptadmin') {
        return { status: 401, body: { error: 'Enter the valid aptadmin password to review requests.' } };
      }
      const id = Number(p.split('/')[4]);
      const status = body.status;
      if (status !== 'approved' && status !== 'rejected') {
        return { status: 400, body: { error: 'Choose a valid review status.' } };
      }
      const reviewed = await db.reviewRegistrationRequest(id, status);
      if (!reviewed) return { status: 404, body: { error: 'Request not found or already reviewed.' } };
      return { status: 200, body: reviewed };
    }
    if (m === 'POST' && p === '/api/translate/ar') {
      const body = await parseJsonBody(init);
      const text = typeof body.text === 'string' ? body.text : '';
      const translation = await translateTextToArabicNative(text);
      return { status: 200, body: { translation } };
    }
    if (m === 'POST' && p === '/api/settings/activate-version') {
      const body = await parseJsonBody(init);
      const updated = await db.updateSettings(body as Parameters<typeof db.updateSettings>[0]);
      return { status: 200, body: updated };
    }
    if (m === 'GET' && p === '/api/shifts/daily-report') {
      const date = q.get('date') || new Date().toISOString().slice(0, 10);
      return { status: 200, body: await db.getDailyCounterShiftReport(date) };
    }

    // ── AUTH / LOGIN / USERS ──────────────────────────────────────────
    if (m === 'POST' && p === '/api/login') {
      const body = await parseJsonBody(init);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      if (username.toLowerCase() === 'demo') {
        const settings = await db.getSettings();
        return {
          status: 200,
          body: {
            user: {
              id: 0,
              username: 'demo',
              displayName: 'Van Sales Demo',
              role: 'admin',
              demoMode: true,
              registeredSystem: settings.registeredSystem === true,
            },
          },
        };
      }
      const user = await db.authenticateUser(username, password);
      if (!user) return { status: 401, body: { error: 'Invalid username or password.' } };
      return { status: 200, body: { user } };
    }
    if (m === 'GET' && p === '/api/users') {
      return { status: 200, body: await db.listUsers() };
    }
    if (m === 'POST' && p === '/api/users') {
      return { status: 201, body: await db.createUser((await parseJsonBody(init)) as never) };
    }
    const userIdMatch = p.match(/^\/api\/users\/(\d+)$/);
    if (userIdMatch) {
      const id = Number(userIdMatch[1]);
      if (m === 'PUT') {
        const updated = await db.updateUser(id, (await parseJsonBody(init)) as never);
        return updated ? { status: 200, body: updated } : { status: 404, body: { error: 'User not found.' } };
      }
      if (m === 'DELETE') {
        await db.deleteUser(id);
        return { status: 200, body: { deleted: true } };
      }
    }

    // ── INVENTORY OPTIONS (CATEGORIES, BRANDS, UNITS, TAX) ────────────
    if (m === 'GET' && p === '/api/inventory-options') {
      return { status: 200, body: await db.listInventoryOptions() };
    }
    if (m === 'POST' && p === '/api/inventory-options') {
      return { status: 201, body: await db.createInventoryOption((await parseJsonBody(init)) as never) };
    }
    if (m === 'PUT' && p === '/api/inventory-options/reorder') {
      const body = await parseJsonBody(init);
      return { status: 200, body: await db.reorderInventoryOptions(body.type, body.orderedIds) };
    }
    const optMatch = p.match(/^\/api\/inventory-options\/(\d+)$/);
    if (optMatch) {
      const id = Number(optMatch[1]);
      if (m === 'PUT') {
        const updated = await db.updateInventoryOption(id, (await parseJsonBody(init)) as never);
        return updated ? { status: 200, body: updated } : { status: 404, body: { error: 'Option not found.' } };
      }
      if (m === 'DELETE') {
        await db.deleteInventoryOption(id);
        return { status: 200, body: { deleted: true } };
      }
    }

    // ── PRODUCTS ──────────────────────────────────────────────────────
    if (m === 'GET' && p === '/api/products') {
      return {
        status: 200,
        body: await db.listProducts({
          search: q.get('search') || undefined,
          category: q.get('category') || undefined,
          stockStatus: q.get('stockStatus') || undefined,
        }),
      };
    }
    if (m === 'POST' && p === '/api/products') {
      return { status: 201, body: await db.createProduct((await parseJsonBody(init)) as never) };
    }
    if (m === 'POST' && p === '/api/products/import') {
      const body = await parseJsonBody(init);
      const items = Array.isArray(body.items)
        ? body.items
        : Array.isArray(body.rows)
          ? body.rows
          : Array.isArray(body.products)
            ? body.products
            : [];
      if (items.length === 0) {
        return { status: 400, body: { error: 'No product rows provided for import.' } };
      }
      return { status: 200, body: await db.importProducts(items as never) };
    }
    const prodMergeMatch = p.match(/^\/api\/products\/(\d+)\/merge$/);
    if (m === 'POST' && prodMergeMatch) {
      const body = await parseJsonBody(init);
      return { status: 200, body: await db.mergeProduct(Number(prodMergeMatch[1]), body as never) };
    }
    const prodStockMatch = p.match(/^\/api\/products\/(\d+)\/stock$/);
    if (m === 'PATCH' && prodStockMatch) {
      const body = await parseJsonBody(init);
      const updated = await db.adjustProductStock(Number(prodStockMatch[1]), Number(body.delta));
      return updated ? { status: 200, body: updated } : { status: 404, body: { error: 'Product not found.' } };
    }
    const prodMatch = p.match(/^\/api\/products\/(\d+)$/);
    if (prodMatch) {
      const id = Number(prodMatch[1]);
      if (m === 'PUT') {
        const updated = await db.updateProduct(id, (await parseJsonBody(init)) as never);
        return updated ? { status: 200, body: updated } : { status: 404, body: { error: 'Product not found.' } };
      }
      if (m === 'DELETE') {
        const deleted = await db.deleteProduct(id);
        return deleted ? { status: 200, body: { deleted: true } } : { status: 404, body: { error: 'Product not found.' } };
      }
    }

    // ── SALES & INVOICE NUMBERS & RETURNS & DRAFTS ────────────────────
    if (m === 'POST' && p === '/api/invoice-numbers') {
      const invoiceNumber = await db.createInvoiceNumber();
      return { status: 201, body: { invoiceNumber } };
    }
    if (m === 'GET' && p === '/api/sales') {
      return { status: 200, body: await db.listSales() };
    }
    if (m === 'POST' && p === '/api/sales') {
      return { status: 201, body: await db.createSale((await parseJsonBody(init)) as never) };
    }
    const saleVoidMatch = p.match(/^\/api\/sales\/(\d+)\/void$/);
    if (m === 'POST' && saleVoidMatch) {
      const voided = await db.voidSale(Number(saleVoidMatch[1]));
      return voided ? { status: 200, body: voided } : { status: 404, body: { error: 'Sale not found.' } };
    }
    const saleRetMatch = p.match(/^\/api\/sales\/(\d+)\/returns$/);
    if (m === 'POST' && saleRetMatch) {
      return { status: 201, body: await db.createSaleReturn(Number(saleRetMatch[1]), (await parseJsonBody(init)) as never) };
    }
    const saleInvEditMatch = p.match(/^\/api\/sales\/(\d+)\/invoice$/);
    if (m === 'PUT' && saleInvEditMatch) {
      const updated = await db.updateSaleInvoice(Number(saleInvEditMatch[1]), (await parseJsonBody(init)) as never);
      return updated ? { status: 200, body: updated } : { status: 404, body: { error: 'Sale not found.' } };
    }
    const saleMatch = p.match(/^\/api\/sales\/(\d+)$/);
    if (saleMatch) {
      const id = Number(saleMatch[1]);
      if (m === 'PUT') {
        const updated = await db.updateSale(id, (await parseJsonBody(init)) as never);
        return updated ? { status: 200, body: updated } : { status: 404, body: { error: 'Sale not found.' } };
      }
      if (m === 'DELETE') {
        const deleted = await db.deleteSale(id);
        return deleted ? { status: 200, body: { deleted: true } } : { status: 404, body: { error: 'Sale not found.' } };
      }
    }

    if (m === 'GET' && p === '/api/sales-returns') {
      return { status: 200, body: await db.listSalesReturnVouchers() };
    }
    if (m === 'POST' && p === '/api/sales-returns') {
      return { status: 201, body: await db.createSalesReturnVoucher((await parseJsonBody(init)) as never) };
    }
    const srMatch = p.match(/^\/api\/sales-returns\/(\d+)$/);
    if (srMatch) {
      const id = Number(srMatch[1]);
      if (m === 'PUT') {
        const updated = await db.updateSalesReturnVoucher(id, (await parseJsonBody(init)) as never);
        return updated ? { status: 200, body: updated } : { status: 404, body: { error: 'Not found.' } };
      }
      if (m === 'DELETE') {
        const deleted = await db.deleteSalesReturnVoucher(id);
        return deleted ? { status: 200, body: { deleted: true } } : { status: 404, body: { error: 'Not found.' } };
      }
    }

    if (m === 'GET' && p === '/api/sales-drafts') {
      return { status: 200, body: await db.listSalesDrafts() };
    }
    if (m === 'POST' && p === '/api/sales-drafts') {
      return { status: 201, body: await db.createSalesDraft((await parseJsonBody(init)) as never) };
    }
    const sdMatch = p.match(/^\/api\/sales-drafts\/(\d+)$/);
    if (sdMatch) {
      const id = Number(sdMatch[1]);
      if (m === 'PUT') {
        const updated = await db.updateSalesDraft(id, (await parseJsonBody(init)) as never);
        return updated ? { status: 200, body: updated } : { status: 404, body: { error: 'Draft not found.' } };
      }
      if (m === 'DELETE') {
        const deleted = await db.deleteSalesDraft(id);
        return deleted ? { status: 200, body: { deleted: true } } : { status: 404, body: { error: 'Draft not found.' } };
      }
    }

    // ── SALES ORDERS & QUOTATIONS ─────────────────────────────────────
    if (m === 'GET' && p === '/api/sales-orders') {
      return { status: 200, body: await db.getSalesOrders() };
    }
    if (m === 'POST' && p === '/api/sales-orders') {
      return { status: 201, body: await db.createSalesOrder((await parseJsonBody(init)) as never) };
    }
    const soConvertMatch = p.match(/^\/api\/sales-orders\/(\d+)\/convert-to-sale$/);
    if (m === 'POST' && soConvertMatch) {
      return { status: 201, body: await db.convertSalesOrderToSale(Number(soConvertMatch[1]), (await parseJsonBody(init)) as never) };
    }
    const soStatusMatch = p.match(/^\/api\/sales-orders\/(\d+)\/status$/);
    if (m === 'PATCH' && soStatusMatch) {
      const body = await parseJsonBody(init);
      const updated = await db.updateSalesOrderStatus(Number(soStatusMatch[1]), body.status as never);
      return updated ? { status: 200, body: updated } : { status: 404, body: { error: 'Not found.' } };
    }
    const soMatch = p.match(/^\/api\/sales-orders\/(\d+)$/);
    if (soMatch) {
      const id = Number(soMatch[1]);
      if (m === 'PUT') return { status: 200, body: await db.updateSalesOrder(id, (await parseJsonBody(init)) as never) };
      if (m === 'DELETE') {
        const deleted = await db.deleteSalesOrder(id);
        return deleted ? { status: 200, body: { deleted: true } } : { status: 404, body: { error: 'Not found.' } };
      }
    }

    if (m === 'GET' && p === '/api/sales-quotations') {
      return { status: 200, body: await db.getSalesQuotations() };
    }
    if (m === 'POST' && p === '/api/sales-quotations') {
      return { status: 201, body: await db.createSalesQuotation((await parseJsonBody(init)) as never) };
    }
    const sqConvertMatch = p.match(/^\/api\/sales-quotations\/(\d+)\/convert-to-order$/);
    if (m === 'POST' && sqConvertMatch) {
      return { status: 201, body: await db.convertSalesQuotationToSalesOrder(Number(sqConvertMatch[1])) };
    }
    const sqMatch = p.match(/^\/api\/sales-quotations\/(\d+)$/);
    if (sqMatch) {
      const id = Number(sqMatch[1]);
      if (m === 'PUT') return { status: 200, body: await db.updateSalesQuotation(id, (await parseJsonBody(init)) as never) };
      if (m === 'DELETE') {
        const deleted = await db.deleteSalesQuotation(id);
        return deleted ? { status: 200, body: { deleted: true } } : { status: 404, body: { error: 'Not found.' } };
      }
    }

    // ── CUSTOMERS & VENDORS ───────────────────────────────────────────
    if (m === 'GET' && p === '/api/customers') {
      return { status: 200, body: await db.listCustomers(q.get('search') || undefined) };
    }
    if (m === 'POST' && p === '/api/customers') {
      return { status: 201, body: await db.createCustomer((await parseJsonBody(init)) as never) };
    }
    const custMatch = p.match(/^\/api\/customers\/(\d+)$/);
    if (custMatch) {
      const id = Number(custMatch[1]);
      if (m === 'PUT') {
        const updated = await db.updateCustomer(id, (await parseJsonBody(init)) as never);
        return updated ? { status: 200, body: updated } : { status: 404, body: { error: 'Not found.' } };
      }
      if (m === 'DELETE') {
        const deleted = await db.deleteCustomer(id);
        return deleted ? { status: 200, body: { deleted: true } } : { status: 404, body: { error: 'Not found.' } };
      }
    }

    if (m === 'GET' && p === '/api/vendors') {
      return { status: 200, body: await db.listVendors(q.get('search') || undefined) };
    }
    if (m === 'POST' && p === '/api/vendors') {
      return { status: 201, body: await db.createVendor((await parseJsonBody(init)) as never) };
    }
    const vendMatch = p.match(/^\/api\/vendors\/(\d+)$/);
    if (vendMatch) {
      const id = Number(vendMatch[1]);
      if (m === 'PUT') {
        const updated = await db.updateVendor(id, (await parseJsonBody(init)) as never);
        return updated ? { status: 200, body: updated } : { status: 404, body: { error: 'Not found.' } };
      }
      if (m === 'DELETE') {
        const deleted = await db.deleteVendor(id);
        return deleted ? { status: 200, body: { deleted: true } } : { status: 404, body: { error: 'Not found.' } };
      }
    }

    // ── PURCHASES, RETURNS, GRN, REPACKING, SCRAP BUYING ──────────────
    if (m === 'GET' && p === '/api/purchases') {
      return { status: 200, body: await db.listPurchases() };
    }
    if (m === 'POST' && p === '/api/purchases') {
      return { status: 201, body: await db.createPurchaseEntry((await parseJsonBody(init)) as never) };
    }
    const purMatch = p.match(/^\/api\/purchases\/(\d+)$/);
    if (purMatch) {
      const id = Number(purMatch[1]);
      if (m === 'PUT') {
        const updated = await db.updatePurchase(id, (await parseJsonBody(init)) as never);
        return updated ? { status: 200, body: updated } : { status: 404, body: { error: 'Not found.' } };
      }
      if (m === 'DELETE') {
        const deleted = await db.deletePurchase(id);
        return deleted ? { status: 200, body: { deleted: true } } : { status: 404, body: { error: 'Not found.' } };
      }
    }

    if (m === 'GET' && p === '/api/purchase-returns') {
      return { status: 200, body: await db.listPurchaseReturnVouchers() };
    }
    if (m === 'POST' && p === '/api/purchase-returns') {
      return { status: 201, body: await db.createPurchaseReturnVoucher((await parseJsonBody(init)) as never) };
    }
    const prMatch = p.match(/^\/api\/purchase-returns\/(\d+)$/);
    if (m === 'DELETE' && prMatch) {
      const deleted = await db.deletePurchaseReturnVoucher(Number(prMatch[1]));
      return deleted ? { status: 200, body: { deleted: true } } : { status: 404, body: { error: 'Not found.' } };
    }

    if (m === 'GET' && p === '/api/goods-receipts') {
      return { status: 200, body: await db.listGoodsReceipts() };
    }
    if (m === 'POST' && p === '/api/goods-receipts') {
      return { status: 201, body: await db.createGoodsReceipt((await parseJsonBody(init)) as never) };
    }
    const grnCancelMatch = p.match(/^\/api\/goods-receipts\/(\d+)\/cancel$/);
    if (m === 'POST' && grnCancelMatch) {
      return { status: 200, body: await db.cancelGoodsReceipt(Number(grnCancelMatch[1])) };
    }
    const grnMatch = p.match(/^\/api\/goods-receipts\/(\d+)$/);
    if (grnMatch) {
      const id = Number(grnMatch[1]);
      if (m === 'PUT') return { status: 200, body: await db.updateGoodsReceipt(id, (await parseJsonBody(init)) as never) };
      if (m === 'DELETE') {
        const deleted = await db.deleteGoodsReceipt(id);
        return deleted ? { status: 200, body: { deleted: true } } : { status: 404, body: { error: 'Not found.' } };
      }
    }

    if (m === 'GET' && p === '/api/repackings') {
      return { status: 200, body: await db.listRepackings() };
    }
    if (m === 'POST' && p === '/api/repackings') {
      return { status: 201, body: await db.createRepacking((await parseJsonBody(init)) as never) };
    }
    const repCancelMatch = p.match(/^\/api\/repackings\/(\d+)\/cancel$/);
    if (m === 'POST' && repCancelMatch) {
      return { status: 200, body: await db.cancelRepacking(Number(repCancelMatch[1])) };
    }

    if (m === 'GET' && p === '/api/scrap-buying') {
      return { status: 200, body: await db.listScrapBuyings() };
    }
    if (m === 'POST' && p === '/api/scrap-buying') {
      return { status: 201, body: await db.createScrapBuying((await parseJsonBody(init)) as never) };
    }
    if (m === 'POST' && p === '/api/scrap-buying/finalize') {
      return { status: 201, body: await db.finalizeScrapBuyings((await parseJsonBody(init)) as never) };
    }
    const sbCancelMatch = p.match(/^\/api\/scrap-buying\/(\d+)\/cancel$/);
    if (m === 'POST' && sbCancelMatch) {
      return { status: 200, body: await db.cancelScrapBuying(Number(sbCancelMatch[1])) };
    }

    // ── CASHBOOK, BANKING, LEDGER, ACCOUNTS, SHIFTS ───────────────────
    if (m === 'GET' && p === '/api/cashbook') {
      return { status: 200, body: await db.getCashbookData() };
    }
    if (m === 'POST' && p === '/api/cashbook/entries') {
      return { status: 201, body: await db.createCashbookEntry((await parseJsonBody(init)) as never) };
    }
    const cbAllocMatch = p.match(/^\/api\/cashbook\/entries\/(\d+)\/allocations$/);
    if (m === 'POST' && cbAllocMatch) {
      const body = await parseJsonBody(init);
      return { status: 200, body: await db.adjustCashbookEntryAllocations(Number(cbAllocMatch[1]), (body.allocations || []) as never) };
    }
    const cbMatch = p.match(/^\/api\/cashbook\/entries\/(\d+)$/);
    if (cbMatch) {
      const id = Number(cbMatch[1]);
      if (m === 'PUT') {
        const updated = await db.updateCashbookEntry(id, (await parseJsonBody(init)) as never);
        return updated ? { status: 200, body: updated } : { status: 404, body: { error: 'Not found.' } };
      }
      if (m === 'DELETE') {
        const deleted = await db.deleteCashbookEntry(id);
        return deleted ? { status: 200, body: { deleted: true } } : { status: 404, body: { error: 'Not found.' } };
      }
    }
    if (m === 'PUT' && p === '/api/cashbook/opening-balance') {
      return { status: 200, body: await db.setCashbookOpeningBalance((await parseJsonBody(init)) as never) };
    }

    if (m === 'GET' && p === '/api/banking/accounts') {
      return { status: 200, body: await db.listBankAccounts() };
    }
    if (m === 'POST' && p === '/api/banking/accounts') {
      return { status: 201, body: await db.createBankAccount((await parseJsonBody(init)) as never) };
    }
    const baMatch = p.match(/^\/api\/banking\/accounts\/(\d+)$/);
    if (baMatch) {
      const id = Number(baMatch[1]);
      if (m === 'PUT') return { status: 200, body: await db.updateBankAccount(id, (await parseJsonBody(init)) as never) };
      if (m === 'DELETE') return { status: 200, body: { deleted: await db.deleteBankAccount(id) } };
    }

    if (m === 'GET' && p === '/api/ledger/opening-balances') {
      return { status: 200, body: await db.listLedgerOpeningBalances() };
    }
    if (m === 'PUT' && p === '/api/ledger/opening-balances') {
      return { status: 200, body: await db.setLedgerOpeningBalance((await parseJsonBody(init)) as never) };
    }

    if (m === 'GET' && p === '/api/accounts/chart') {
      return { status: 200, body: await db.listChartAccounts() };
    }
    if (m === 'POST' && p === '/api/accounts/chart') {
      return { status: 201, body: await db.createChartAccount((await parseJsonBody(init)) as never) };
    }
    const caMatch = p.match(/^\/api\/accounts\/chart\/(\d+)$/);
    if (caMatch) {
      const id = Number(caMatch[1]);
      if (m === 'PUT') return { status: 200, body: await db.updateChartAccount(id, (await parseJsonBody(init)) as never) };
      if (m === 'DELETE') return { status: 200, body: { deleted: await db.deleteChartAccount(id) } };
    }

    if (m === 'GET' && p === '/api/banking/terminals') return { status: 200, body: await db.listBankTerminals() };
    if (m === 'POST' && p === '/api/banking/terminals') return { status: 201, body: await db.createBankTerminal((await parseJsonBody(init)) as never) };
    if (m === 'GET' && p === '/api/banking/terminal-settlements') return { status: 200, body: await db.listTerminalSettlements() };
    if (m === 'GET' && p === '/api/banking/statements') return { status: 200, body: await db.listBankStatementEntries(q.get('bankAccountId') ? Number(q.get('bankAccountId')) : undefined) };

    if (m === 'GET' && p === '/api/shifts') {
      const userId = q.get('userId') ? Number(q.get('userId')) : 0;
      return { status: 200, body: await db.listCashierShifts(userId) };
    }
    if (m === 'POST' && p === '/api/shifts') {
      return { status: 201, body: await db.openCashierShift((await parseJsonBody(init)) as never) };
    }
    const shiftCloseMatch = p.match(/^\/api\/shifts\/(\d+)\/close$/);
    if (m === 'POST' && shiftCloseMatch) {
      const body = await parseJsonBody(init);
      return { status: 200, body: await db.closeCashierShift({ ...body, shiftId: Number(shiftCloseMatch[1]) } as never) };
    }
    const shiftRepMatch = p.match(/^\/api\/shifts\/(\d+)\/report$/);
    if (m === 'GET' && shiftRepMatch) {
      const userId = q.get('userId') ? Number(q.get('userId')) : 0;
      return { status: 200, body: await db.getCashierShiftReport(Number(shiftRepMatch[1]), userId) };
    }

    // ── WARRANTY CLAIMS ───────────────────────────────────────────────
    if (m === 'GET' && p === '/api/warranty-claims') return { status: 200, body: await db.listWarrantyClaims() };
    if (m === 'POST' && p === '/api/warranty-claims') return { status: 201, body: await db.createWarrantyClaim((await parseJsonBody(init)) as never) };

    // ── RESTAURANT TABLES & RUNNING ORDERS ────────────────────────────
    if (m === 'GET' && p === '/api/restaurant/floors') return { status: 200, body: await db.listRestaurantFloors() };
    if (m === 'POST' && p === '/api/restaurant/floors') return { status: 201, body: await db.createRestaurantFloor((await parseJsonBody(init)) as never) };
    const flMatch = p.match(/^\/api\/restaurant\/floors\/(\d+)$/);
    if (flMatch) {
      const id = Number(flMatch[1]);
      if (m === 'PUT') return { status: 200, body: await db.updateRestaurantFloor(id, (await parseJsonBody(init)) as never) };
      if (m === 'DELETE') {
        await db.deleteRestaurantFloor(id);
        return { status: 200, body: { deleted: true } };
      }
    }
    if (m === 'GET' && p === '/api/restaurant/tables') return { status: 200, body: await db.listRestaurantTables() };
    if (m === 'POST' && p === '/api/restaurant/tables') return { status: 201, body: await db.createRestaurantTable((await parseJsonBody(init)) as never) };
    if (m === 'POST' && p === '/api/restaurant/tables/bulk') return { status: 201, body: await db.bulkCreateRestaurantTables((await parseJsonBody(init)) as never) };
    const tbMatch = p.match(/^\/api\/restaurant\/tables\/(\d+)$/);
    if (tbMatch) {
      const id = Number(tbMatch[1]);
      if (m === 'PUT') return { status: 200, body: await db.updateRestaurantTable(id, (await parseJsonBody(init)) as never) };
      if (m === 'DELETE') {
        await db.deleteRestaurantTable(id);
        return { status: 200, body: { deleted: true } };
      }
    }
    if (m === 'GET' && p === '/api/restaurant/orders') return { status: 200, body: await db.listRunningOrders() };
    if (m === 'POST' && p === '/api/restaurant/orders') return { status: 201, body: await db.saveRunningOrder((await parseJsonBody(init)) as never) };
    if (m === 'POST' && p === '/api/restaurant/orders/merge') {
      const body = await parseJsonBody(init);
      return { status: 200, body: await db.mergeRunningOrders(Number(body.sourceOrderId), Number(body.targetOrderId)) };
    }
    const roStatusMatch = p.match(/^\/api\/restaurant\/orders\/(\d+)\/status$/);
    if (m === 'PUT' && roStatusMatch) {
      const body = await parseJsonBody(init);
      return { status: 200, body: await db.updateRunningOrderStatus(Number(roStatusMatch[1]), body.status as never) };
    }
    const roBillMatch = p.match(/^\/api\/restaurant\/orders\/(\d+)\/bill-printed$/);
    if (m === 'PUT' && roBillMatch) {
      return { status: 200, body: await db.markRunningOrderBillPrinted(Number(roBillMatch[1])) };
    }
    const roTransMatch = p.match(/^\/api\/restaurant\/orders\/(\d+)\/transfer$/);
    if (m === 'PUT' && roTransMatch) {
      const body = await parseJsonBody(init);
      return { status: 200, body: await db.transferRunningOrderTable(Number(roTransMatch[1]), Number(body.targetTableId)) };
    }
    const roMatch = p.match(/^\/api\/restaurant\/orders\/(\d+)$/);
    if (m === 'DELETE' && roMatch) {
      await db.deleteRunningOrder(Number(roMatch[1]));
      return { status: 200, body: { deleted: true } };
    }

    // ── SETTINGS, PRINT QUEUE, ZATCA, DATABASE BACKUP/RESTORE ─────────
    if (m === 'GET' && p === '/api/settings') return { status: 200, body: await db.getSettings() };
    if (m === 'PUT' && p === '/api/settings') return { status: 200, body: await db.updateSettings((await parseJsonBody(init)) as never) };
    if (m === 'GET' && p === '/api/print-queue') return { status: 200, body: await db.listPrintQueue() };
    if (m === 'GET' && p === '/api/zatca/status') return { status: 200, body: { onboarded: false, mode: 'phase1-offline' } };
    if (m === 'GET' && p === '/api/zatca/invoices') return { status: 200, body: [] };
    if (m === 'GET' && p === '/api/database/backup') {
      const bytes = getStoredDbBytes() || (await db.getDb()).export();
      return { status: 200, body: null, binary: new Uint8Array(bytes), contentType: 'application/octet-stream' };
    }
    if (m === 'POST' && p === '/api/database/reset') {
      const body = await parseJsonBody(init);
      const ok = body.mode === 'products-vouchers'
        ? await db.resetProductsAndVouchers()
        : await db.resetDatabase();
      return { status: 200, body: { reset: ok } };
    }

    return { status: 404, body: { error: `Standalone route not found: ${m} ${p}` } };
  } catch (err) {
    return { status: 400, body: { error: err instanceof Error ? err.message : String(err) } };
  }
}

let installed = false;

export function installStandaloneLocalApiInterceptor(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  // Lightweight local EventSource shim for /api/events so SSE listeners never error offline
  const NativeEventSource = window.EventSource;
  class StandaloneEventSource extends EventTarget {
    readonly url: string;
    readonly withCredentials = false;
    readonly CONNECTING = 0;
    readonly OPEN = 1;
    readonly CLOSED = 2;
    readyState = 1;
    onopen: ((ev: Event) => unknown) | null = null;
    onmessage: ((ev: MessageEvent) => unknown) | null = null;
    onerror: ((ev: Event) => unknown) | null = null;
    private readonly handler: (resource: string) => void;

    constructor(url: string | URL) {
      super();
      this.url = String(url);
      this.handler = (resource: string) => {
        const ev = new MessageEvent('change', {
          data: JSON.stringify({ resource, timestamp: Date.now() }),
        });
        this.dispatchEvent(ev);
      };
      sseListeners.add(this.handler);
      window.setTimeout(() => {
        const openEv = new Event('open');
        this.onopen?.(openEv);
        this.dispatchEvent(openEv);
      }, 0);
    }

    close(): void {
      this.readyState = 2;
      sseListeners.delete(this.handler);
    }
  }

  (window as unknown as { EventSource: unknown }).EventSource = function (
    url: string | URL,
    init?: EventSourceInit
  ) {
    const str = String(url);
    if (str.includes('/api/events')) {
      return new StandaloneEventSource(str);
    }
    return new NativeEventSource(url, init);
  };

  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;

    // Intercept local /api/* calls (relative or same-origin absolute) and route directly to on-device SQLite
    let isLocalApi = rawUrl.startsWith('/api/') || rawUrl.startsWith('./api/');
    let parsedUrl: URL | null = null;
    if (isLocalApi) {
      parsedUrl = new URL(rawUrl.replace(/^\.\//, '/'), window.location.origin);
    } else if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
      try {
        const candidate = new URL(rawUrl);
        if (candidate.origin === window.location.origin && candidate.pathname.startsWith('/api/')) {
          isLocalApi = true;
          parsedUrl = candidate;
        }
      } catch {
        // ignore invalid URL
      }
    }
    if (isLocalApi && parsedUrl) {
      const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
      const result = await dispatchLocalApi(method, parsedUrl, init);
      if (method !== 'GET' && result.status >= 200 && result.status < 300) {
        await flushVirtualFs();
        const resName = resourceForPath(parsedUrl.pathname);
        if (resName) emitLocalChange(resName);
      }
      if (result.binary) {
        return new Response(new Uint8Array(result.binary), {
          status: result.status,
          headers: { 'Content-Type': result.contentType || 'application/octet-stream' },
        });
      }
      return jsonResponse(result.status, result.body);
    }

    return nativeFetch(input, init);
  };
}
