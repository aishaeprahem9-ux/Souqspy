import type { MyStoreSnapshot, SyncedStoreProduct } from './storeComparison';

export const MANUAL_REQUIRED_ERROR_AR = 'اكتب اسم المنتج والسعر';
export const MANUAL_SAVED_SUCCESS_AR = 'تم حفظ المنتج';

export interface ManualProductInput {
  name: string;
  priceRaw: string | number;
  stockRaw?: string | number;
  imageUrl?: string;
  productUrl?: string;
  currency?: string;
}

export interface ValidationResult<T> {
  ok: boolean;
  value?: T;
  error?: string;
}

export function sanitizeHttpUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function validateManualProductInput(
  input: ManualProductInput,
  indexSuffix: number = 0
): ValidationResult<SyncedStoreProduct> {
  const name = String(input.name || '').trim().slice(0, 160);
  const priceStr = String(input.priceRaw ?? '').trim();

  if (!name || !priceStr) {
    return { ok: false, error: MANUAL_REQUIRED_ERROR_AR };
  }

  const normalizedPrice = priceStr.replace(/[^\d.,-]/g, '').replace(',', '.');
  const price = Number(normalizedPrice);
  if (!Number.isFinite(price) || price <= 0) {
    return { ok: false, error: 'السعر يجب أن يكون رقماً أكبر من صفر' };
  }

  const stockStr = String(input.stockRaw ?? '').trim();
  let stock: number | null = null;
  if (stockStr !== '') {
    const parsedStock = Number(stockStr.replace(/[^\d.-]/g, ''));
    if (!Number.isFinite(parsedStock) || parsedStock < 0) {
      return { ok: false, error: 'المخزون يجب أن يكون رقماً موجباً أو صفراً' };
    }
    stock = Math.round(parsedStock);
  }

  const currency = String(input.currency || 'EGP').trim().toUpperCase() || 'EGP';

  return {
    ok: true,
    value: {
      id: `man_${Date.now()}_${indexSuffix}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      price,
      stock,
      imageUrl: sanitizeHttpUrl(input.imageUrl),
      productUrl: sanitizeHttpUrl(input.productUrl),
      currency,
      updatedAt: new Date().toISOString(),
    },
  };
}

export interface CsvLineError {
  lineNumber: number;
  lineText: string;
  message: string;
}

export interface StrictCsvParseResult {
  products: SyncedStoreProduct[];
  errors: CsvLineError[];
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function detectLineDelimiter(line: string): string {
  const tabs = (line.match(/\t/g) || []).length;
  const semis = (line.match(/;/g) || []).length;
  const commas = (line.match(/,/g) || []).length;
  const arabicCommas = (line.match(/،/g) || []).length;
  if (tabs >= semis && tabs >= commas && tabs >= arabicCommas && tabs > 0) return '\t';
  if (semis >= commas && semis >= arabicCommas && semis > 0) return ';';
  if (arabicCommas > commas) return '،';
  return ',';
}

function isHeaderLine(cols: string[]): boolean {
  const joined = cols.map((c) => c.toLowerCase().replace(/^\uFEFF/, '')).join(' ');
  const hasNameHeader =
    joined.includes('اسم المنتج') ||
    joined.includes('الاسم') ||
    joined.includes('product name') ||
    joined.includes('product_name') ||
    /\bname\b/.test(joined) ||
    /\btitle\b/.test(joined);
  const hasPriceHeader = joined.includes('السعر') || joined.includes('سعر') || /\bprice\b/.test(joined);
  return hasNameHeader && hasPriceHeader;
}

/**
 * Strictly parses CSV / pasted Excel rows in the format:
 *   Name, Price, Stock [, ImageURL, ProductURL]
 * Skips empty lines and optional header row. Reports line-numbered errors for invalid lines.
 */
export function parseCsvRowsStrict(
  rawText: string,
  currency: string = 'EGP'
): StrictCsvParseResult {
  const clean = String(rawText || '').replace(/^\uFEFF/, '');
  const rawLines = clean.split(/\r?\n/);

  const products: SyncedStoreProduct[] = [];
  const errors: CsvLineError[] = [];
  const nowIso = new Date().toISOString();
  const safeCurrency = String(currency || 'EGP').trim().toUpperCase() || 'EGP';
  let sawFirstNonEmpty = false;

  for (let i = 0; i < rawLines.length; i += 1) {
    const lineNumber = i + 1;
    const trimmed = rawLines[i].trim();
    if (!trimmed) continue; // skip empty lines

    const delimiter = detectLineDelimiter(trimmed);
    const cols = splitDelimitedLine(trimmed, delimiter);

    if (!sawFirstNonEmpty) {
      sawFirstNonEmpty = true;
      if (isHeaderLine(cols)) continue;
    }

    if (cols.length < 2) {
      errors.push({
        lineNumber,
        lineText: trimmed,
        message: `سطر ${lineNumber}: الصيغة غير صحيحة (اكتب: الاسم, السعر, المخزون)`,
      });
      continue;
    }

    const name = (cols[0] || '').trim().slice(0, 160);
    const priceRaw = (cols[1] || '').trim();
    const stockRaw = cols[2] !== undefined ? cols[2].trim() : '';

    if (!name) {
      errors.push({
        lineNumber,
        lineText: trimmed,
        message: `سطر ${lineNumber}: اسم المنتج فارغ`,
      });
      continue;
    }

    const priceNum = Number(priceRaw.replace(/[^\d.,-]/g, '').replace(',', '.'));
    if (!priceRaw || !Number.isFinite(priceNum) || priceNum <= 0) {
      errors.push({
        lineNumber,
        lineText: trimmed,
        message: `سطر ${lineNumber}: السعر غير صحيح (${priceRaw || 'فارغ'})`,
      });
      continue;
    }

    let stock: number | null = null;
    if (stockRaw !== '') {
      const stockNum = Number(stockRaw.replace(/[^\d.-]/g, ''));
      if (!Number.isFinite(stockNum) || stockNum < 0) {
        errors.push({
          lineNumber,
          lineText: trimmed,
          message: `سطر ${lineNumber}: المخزون غير صحيح (${stockRaw})`,
        });
        continue;
      }
      stock = Math.round(stockNum);
    }

    products.push({
      id: `csv_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      price: priceNum,
      stock,
      imageUrl: sanitizeHttpUrl(cols[3]),
      productUrl: sanitizeHttpUrl(cols[4]),
      currency: safeCurrency,
      updatedAt: nowIso,
    });
  }

  return { products, errors };
}

export function formatImportedCountMessageAr(count: number): string {
  if (count === 1) return 'تم استيراد منتج واحد';
  if (count === 2) return 'تم استيراد منتجين';
  if (count >= 3 && count <= 10) return `تم استيراد ${count} منتجات`;
  return `تم استيراد ${count} منتج`;
}

export function computeStoreTotals(store: MyStoreSnapshot): {
  productsCount: number;
  totalStock: number;
} {
  const products = Array.isArray(store.products) ? store.products : [];
  const totalStock = products.reduce((sum, p) => sum + (typeof p.stock === 'number' && p.stock > 0 ? p.stock : 0), 0);
  return {
    productsCount: products.length,
    totalStock,
  };
}

export function getUserStoresStorageKey(uid: string): string | null {
  const clean = typeof uid === 'string' ? uid.trim() : '';
  return clean ? `souqspy_user_stores_${clean}` : null;
}

export function readStoresFromStorage(uid: string): MyStoreSnapshot[] {
  try {
    const key = getUserStoresStorageKey(uid);
    if (!key || typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is MyStoreSnapshot =>
        Boolean(s) && typeof s === 'object' && typeof s.storeId === 'string' && typeof s.storeName === 'string'
    );
  } catch {
    return [];
  }
}

export function writeStoresToStorage(uid: string, stores: MyStoreSnapshot[]): void {
  try {
    const key = getUserStoresStorageKey(uid);
    if (!key || typeof window === 'undefined') return;
    window.localStorage.setItem(key, JSON.stringify(stores));
  } catch {
    // ignore quota errors
  }
}
