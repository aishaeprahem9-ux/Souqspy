import type { StorePlatformId, SyncedStoreProduct } from './storeComparison';

export interface OtherStorePlatformOption {
  id: StorePlatformId;
  label: string;
}

export const OTHER_STORE_PLATFORMS: readonly OtherStorePlatformOption[] = [
  { id: 'expandcart', label: 'ExpandCart' },
  { id: 'youcan', label: 'YouCan' },
  { id: 'ecomz', label: 'Ecomz' },
  { id: 'magento', label: 'Magento' },
  { id: 'opencart', label: 'OpenCart' },
  { id: 'custom', label: 'Custom Store' },
  { id: 'other', label: 'Other' },
] as const;

export const GENERIC_API_FAIL_MESSAGE_AR = 'لم نستطع الاتصال التلقائي، جرب الطريقة اليدوية';
export const MANUAL_CSV_SYNC_NOTE_AR = 'يتم تحديث البيانات عند رفع ملف جديد أو إضافة يدوية';
export const UNIVERSAL_STORE_HEADLINE_AR = 'اربط أي متجر عندك، مهما كانت منصته';

export function detectStorePlatformFromUrl(rawUrl: string): StorePlatformId | null {
  const lower = String(rawUrl || '').trim().toLowerCase();
  if (!lower) return null;
  if (lower.includes('myshopify.com') || lower.includes('shopify')) return 'shopify';
  if (lower.includes('salla.sa') || lower.includes('salla.dev')) return 'salla';
  if (lower.includes('zid.store') || lower.includes('zid.sa')) return 'zid';
  if (lower.includes('youcan.shop') || lower.includes('youcan')) return 'youcan';
  if (lower.includes('expandcart')) return 'expandcart';
  if (lower.includes('ecomz')) return 'ecomz';
  if (lower.includes('magento')) return 'magento';
  if (lower.includes('opencart')) return 'opencart';
  if (lower.includes('woocommerce') || lower.includes('wp-json')) return 'woocommerce';
  return null;
}

function sanitizeHttpUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.toString();
  } catch {
    return null;
  }
}

function parseDelimitedLine(line: string, delimiter: string): string[] {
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

function detectDelimiter(headerLine: string): string {
  const tabCount = (headerLine.match(/\t/g) || []).length;
  const semiCount = (headerLine.match(/;/g) || []).length;
  const commaCount = (headerLine.match(/,/g) || []).length;
  if (tabCount >= semiCount && tabCount >= commaCount && tabCount > 0) return '\t';
  if (semiCount > commaCount) return ';';
  return ',';
}

function mapHeaderIndex(headers: string[]): {
  isHeaderRow: boolean;
  nameIdx: number;
  priceIdx: number;
  stockIdx: number;
  imageIdx: number;
  urlIdx: number;
} {
  const norm = headers.map((h) => h.trim().toLowerCase().replace(/^\uFEFF/, ''));
  const find = (patterns: string[]) => norm.findIndex((h) => patterns.some((p) => h.includes(p)));

  const nameIdx = find(['product name', 'product_name', 'اسم المنتج', 'المنتج', 'name', 'title']);
  const priceIdx = find(['price', 'السعر', 'سعر']);
  const stockIdx = find(['stock', 'quantity', 'qty', 'المخزون', 'الكمية']);
  const imageIdx = find(['image', 'img', 'photo', 'صورة']);
  const urlIdx = find(['product url', 'product link', 'url', 'link', 'رابط']);

  const isHeaderRow = nameIdx !== -1 || priceIdx !== -1;
  return {
    isHeaderRow,
    nameIdx: nameIdx !== -1 ? nameIdx : 0,
    priceIdx: priceIdx !== -1 ? priceIdx : 1,
    stockIdx: stockIdx !== -1 ? stockIdx : 2,
    imageIdx: imageIdx !== -1 ? imageIdx : 3,
    urlIdx: urlIdx !== -1 ? urlIdx : 4,
  };
}

function parseNumberSafe(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[^\d.,-]/g, '').replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/**
 * Parses CSV, semicolon-CSV, TSV, or copy-pasted Excel rows into SyncedStoreProduct[].
 */
export function parseProductsCsvOrPaste(
  rawText: string,
  currency: string = 'EGP'
): SyncedStoreProduct[] {
  const clean = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!clean) return [];

  const lines = clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const delimiter = detectDelimiter(lines[0]);
  const firstCols = parseDelimitedLine(lines[0], delimiter);
  const colMap = mapHeaderIndex(firstCols);
  const dataLines = colMap.isHeaderRow ? lines.slice(1) : lines;

  const products: SyncedStoreProduct[] = [];
  const nowIso = new Date().toISOString();

  for (let i = 0; i < dataLines.length; i += 1) {
    const cols = parseDelimitedLine(dataLines[i], delimiter);
    const name = (cols[colMap.nameIdx] || '').trim().slice(0, 160);
    if (!name) continue;

    const price = parseNumberSafe(cols[colMap.priceIdx]);
    const stockRaw = cols[colMap.stockIdx];
    const stock = stockRaw !== undefined && stockRaw !== '' ? Math.round(parseNumberSafe(stockRaw)) : null;
    const imageUrl = sanitizeHttpUrl(cols[colMap.imageIdx]);
    const productUrl = sanitizeHttpUrl(cols[colMap.urlIdx]);

    products.push({
      id: `imp_${Date.now()}_${i}`,
      name,
      price,
      stock,
      imageUrl,
      productUrl,
      currency,
      updatedAt: nowIso,
    });
  }

  return products;
}

export function buildExcelTemplateCsv(): string {
  const rows = [
    ['Product Name', 'Price', 'Stock', 'Image URL', 'Product URL'],
    ['كريم تفتيح البشرة', '299', '40', 'https://example.com/images/cream.jpg', 'https://example.com/products/cream'],
    ['فرشاة ون ستيب للشعر', '650', '25', 'https://example.com/images/brush.jpg', 'https://example.com/products/brush'],
  ];
  return `\uFEFF${rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\r\n')}`;
}

export function downloadExcelTemplateCsv(): void {
  const csv = buildExcelTemplateCsv();
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'souqspy-products-template.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
