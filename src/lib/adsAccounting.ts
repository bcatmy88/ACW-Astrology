import type {
  AccountingEntry,
  CachedAdCampaign,
  CustomerSource,
  ServiceItem,
} from '../types';
import { resolveAccountingGroup } from '../components/AccountingA4Modal';

export const CAMPAIGNS_CACHE_KEY = 'fb_ads_campaigns_cache';
export const DAILY_SALES_TARGET = 300;
export const UNCLASSIFIED_LABEL = '未分类';

export const CUSTOMER_SOURCE_OPTIONS: Array<{
  value: CustomerSource;
  zh: string;
  shortZh: string;
  en: string;
}> = [
  { value: 'fb_ads', zh: 'FB 广告', shortZh: 'FB广告', en: 'FB Ads' },
  { value: 'returning', zh: '旧客户', shortZh: '旧客户', en: 'Returning' },
  { value: 'referral', zh: '朋友介绍', shortZh: '介绍', en: 'Referral' },
  { value: 'google_web', zh: '网站或 Google', shortZh: '网站', en: 'Website' },
  { value: 'instagram', zh: 'Instagram', shortZh: 'IG', en: 'Instagram' },
  { value: 'other', zh: '其他', shortZh: '其他', en: 'Other' },
];

export const SERVICE_ITEM_OPTIONS: Array<{
  value: ServiceItem;
  zh: string;
  en: string;
}> = [
  { value: 'divination', zh: '算命', en: 'Reading' },
  { value: 'amulet', zh: '佛牌', en: 'Amulet' },
  { value: 'ritual', zh: '法事', en: 'Ritual' },
  { value: 'other', zh: '其他', en: 'Other' },
];

export function getCustomerSourceLabel(
  source: CustomerSource | undefined,
  lang: 'zh' | 'en' = 'zh',
  short = false
): string {
  if (!source) return lang === 'zh' ? UNCLASSIFIED_LABEL : 'Unclassified';
  const match = CUSTOMER_SOURCE_OPTIONS.find(o => o.value === source);
  if (!match) return lang === 'zh' ? UNCLASSIFIED_LABEL : 'Unclassified';
  if (lang === 'en') return match.en;
  return short ? match.shortZh : match.zh;
}

export function getServiceItemLabel(
  item: ServiceItem | undefined,
  lang: 'zh' | 'en' = 'zh'
): string {
  if (!item) return lang === 'zh' ? UNCLASSIFIED_LABEL : 'Unclassified';
  const match = SERVICE_ITEM_OPTIONS.find(o => o.value === item);
  if (!match) return lang === 'zh' ? UNCLASSIFIED_LABEL : 'Unclassified';
  return lang === 'en' ? match.en : match.zh;
}

export function loadCachedCampaigns(): CachedAdCampaign[] {
  try {
    const raw = localStorage.getItem(CAMPAIGNS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is CachedAdCampaign =>
        Boolean(c) && typeof c.id === 'string' && typeof c.name === 'string' && c.id.length > 0
    );
  } catch {
    return [];
  }
}

export function saveCachedCampaigns(campaigns: CachedAdCampaign[]) {
  try {
    const map = new Map<string, CachedAdCampaign>();
    for (const c of campaigns) {
      if (c && c.id && c.name && !map.has(c.id)) {
        map.set(c.id, { id: c.id, name: c.name });
      }
    }
    localStorage.setItem(CAMPAIGNS_CACHE_KEY, JSON.stringify(Array.from(map.values())));
  } catch {
    // Ignore storage errors
  }
}

function getCustomerDedupKey(entry: AccountingEntry): string {
  if (entry.clientId && entry.clientId.trim()) {
    return `id:${entry.clientId.trim()}`;
  }
  const digits = (entry.clientPhone || '').replace(/\D+/g, '');
  if (digits.length >= 6) {
    return `phone:${digits}`;
  }
  const name = (entry.clientName || '').trim().toLowerCase();
  if (name) {
    return `name:${name}`;
  }
  // Anonymous record without identifier counts as its own customer
  return `entry:${entry.id}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function normalizeDateYmd(raw: string | undefined | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const s = raw.trim();
  // YYYY-MM-DD or YYYY-M-D or YYYY/MM/DD or ISO timestamp
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }
  // D-M-YYYY or DD/MM/YYYY
  m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s);
  if (m) {
    return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return s;
}

function parseYmd(dateStr: string): Date | null {
  const norm = normalizeDateYmd(dateStr);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(norm);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function fmtYmd(dt: Date): string {
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export interface ItemBreakdownRow {
  key: ServiceItem | 'unclassified';
  labelZh: string;
  labelEn: string;
  count: number;
  amount: number;
}

export interface SourceBreakdownRow {
  key: CustomerSource | 'unclassified';
  labelZh: string;
  labelEn: string;
  count: number;
  amount: number;
}

export interface DailySalesPoint {
  date: string;
  fbSales: number;
  allSales: number;
  fbOrders: number;
}

export interface DealsStats {
  since: string;
  until: string;
  fbOrderCount: number;
  fbCustomerCount: number;
  fbSales: number;
  avgOrderValue: number | null;
  convRate: number | null;
  costPerBuyer: number | null;
  filledGoodsCost: number;
  missingCostCount: number;
  hasMissingCost: boolean;
  profitAfterAds: number | null;
  roas: number | null;
  itemBreakdown: ItemBreakdownRow[];
  dailySales: DailySalesPoint[];
  allOrderCount: number;
  allSales: number;
  sourceBreakdown: SourceBreakdownRow[];
  fbAllTimeCount: number;
  fbLatestDate: string;
}

export function computeDealsStats(params: {
  entries: AccountingEntry[];
  since: string;
  until: string;
  adSpend: number | null | undefined;
  waConversations: number | null | undefined;
  apiDailyDates?: string[];
}): DealsStats {
  const { entries, since, until, adSpend, waConversations, apiDailyDates = [] } = params;
  const normSince = normalizeDateYmd(since);
  const normUntil = normalizeDateYmd(until);
  const loDate = normSince && normUntil && normSince > normUntil ? normUntil : normSince;
  const hiDate = normSince && normUntil && normSince > normUntil ? normSince : normUntil;

  let fbAllTimeCount = 0;
  let fbLatestDate = '';
  for (const e of entries) {
    if (e.type !== 'income') continue;
    if (resolveAccountingGroup(e) !== 'revenue') continue;
    if (e.source === 'fb_ads') {
      fbAllTimeCount += 1;
      const d = normalizeDateYmd(e.date);
      if (d && (!fbLatestDate || d > fbLatestDate)) fbLatestDate = d;
    }
  }

  const revenueEntries = entries.filter(e => {
    if (e.type !== 'income') return false;
    if (resolveAccountingGroup(e) !== 'revenue') return false;
    const d = normalizeDateYmd(e.date);
    if (loDate && d < loDate) return false;
    if (hiDate && d > hiDate) return false;
    return true;
  });

  const fbEntries = revenueEntries.filter(e => e.source === 'fb_ads');

  // Unique customers for FB Ads deals
  const uniqueCustomers = new Set<string>();
  let fbSalesRaw = 0;
  let filledGoodsCostRaw = 0;
  let missingCostCount = 0;

  const itemTotals = new Map<ServiceItem | 'unclassified', { count: number; amount: number }>([
    ['divination', { count: 0, amount: 0 }],
    ['amulet', { count: 0, amount: 0 }],
    ['ritual', { count: 0, amount: 0 }],
    ['other', { count: 0, amount: 0 }],
    ['unclassified', { count: 0, amount: 0 }],
  ]);

  const fbDailyMap = new Map<string, { sales: number; orders: number }>();

  for (const e of fbEntries) {
    const amt = Number.isFinite(Number(e.amount)) ? Number(e.amount) : 0;
    fbSalesRaw += amt;
    uniqueCustomers.add(getCustomerDedupKey(e));

    if (typeof e.goodsCost === 'number' && Number.isFinite(e.goodsCost) && e.goodsCost >= 0) {
      filledGoodsCostRaw += e.goodsCost;
    } else {
      missingCostCount += 1;
    }

    const itemKey: ServiceItem | 'unclassified' = e.serviceItem || 'unclassified';
    const cur = itemTotals.get(itemKey)!;
    cur.count += 1;
    cur.amount += amt;

    const dNorm = normalizeDateYmd(e.date) || e.date;
    const dEntry = fbDailyMap.get(dNorm) || { sales: 0, orders: 0 };
    dEntry.sales += amt;
    dEntry.orders += 1;
    fbDailyMap.set(dNorm, dEntry);
  }

  // All sources totals (kept strictly separate from FB Ads metrics)
  let allSalesRaw = 0;
  const sourceTotals = new Map<CustomerSource | 'unclassified', { count: number; amount: number }>();
  const allDailyMap = new Map<string, number>();

  for (const e of revenueEntries) {
    const amt = Number.isFinite(Number(e.amount)) ? Number(e.amount) : 0;
    allSalesRaw += amt;
    const srcKey: CustomerSource | 'unclassified' = e.source || 'unclassified';
    const cur = sourceTotals.get(srcKey) || { count: 0, amount: 0 };
    cur.count += 1;
    cur.amount += amt;
    sourceTotals.set(srcKey, cur);
    const dNorm = normalizeDateYmd(e.date) || e.date;
    allDailyMap.set(dNorm, (allDailyMap.get(dNorm) || 0) + amt);
  }

  const fbOrderCount = fbEntries.length;
  const fbCustomerCount = uniqueCustomers.size;
  const fbSales = round2(fbSalesRaw);
  const filledGoodsCost = round2(filledGoodsCostRaw);
  const allSales = round2(allSalesRaw);

  const validAdSpend =
    typeof adSpend === 'number' && Number.isFinite(adSpend) ? adSpend : null;
  const validWa =
    typeof waConversations === 'number' && Number.isFinite(waConversations)
      ? waConversations
      : null;

  const avgOrderValue = fbOrderCount > 0 ? round2(fbSales / fbOrderCount) : null;
  const convRate = validWa !== null && validWa > 0 ? (fbCustomerCount / validWa) * 100 : null;
  const costPerBuyer =
    validAdSpend !== null && fbCustomerCount > 0 ? round2(validAdSpend / fbCustomerCount) : null;
  const profitAfterAds =
    validAdSpend !== null ? round2(fbSales - validAdSpend) : null;
  const roas = validAdSpend !== null && validAdSpend > 0 ? round2(fbSales / validAdSpend) : null;

  const itemBreakdown: ItemBreakdownRow[] = SERVICE_ITEM_OPTIONS.map(opt => {
    const row = itemTotals.get(opt.value)!;
    return {
      key: opt.value,
      labelZh: opt.zh,
      labelEn: opt.en,
      count: row.count,
      amount: round2(row.amount),
    };
  });
  const unclassifiedItem = itemTotals.get('unclassified')!;
  if (unclassifiedItem.count > 0) {
    itemBreakdown.push({
      key: 'unclassified',
      labelZh: UNCLASSIFIED_LABEL,
      labelEn: 'Unclassified',
      count: unclassifiedItem.count,
      amount: round2(unclassifiedItem.amount),
    });
  }

  const sourceBreakdown: SourceBreakdownRow[] = [];
  for (const opt of CUSTOMER_SOURCE_OPTIONS) {
    const row = sourceTotals.get(opt.value);
    if (row && row.count > 0) {
      sourceBreakdown.push({
        key: opt.value,
        labelZh: opt.zh,
        labelEn: opt.en,
        count: row.count,
        amount: round2(row.amount),
      });
    }
  }
  const unclassSrc = sourceTotals.get('unclassified');
  if (unclassSrc && unclassSrc.count > 0) {
    sourceBreakdown.push({
      key: 'unclassified',
      labelZh: UNCLASSIFIED_LABEL,
      labelEn: 'Unclassified',
      count: unclassSrc.count,
      amount: round2(unclassSrc.amount),
    });
  }

  // Build daily sales series across the selected range (continuous for <= 92 days)
  const dateSet = new Set<string>();
  const dtStart = parseYmd(since);
  const dtEnd = parseYmd(until);
  if (dtStart && dtEnd && dtStart <= dtEnd) {
    const diffDays = Math.round((dtEnd.getTime() - dtStart.getTime()) / 86400000);
    if (diffDays <= 92) {
      const cursor = new Date(dtStart);
      while (cursor <= dtEnd) {
        dateSet.add(fmtYmd(cursor));
        cursor.setDate(cursor.getDate() + 1);
      }
    }
  }
  for (const d of apiDailyDates) {
    if (d) dateSet.add(d);
  }
  for (const d of fbDailyMap.keys()) {
    dateSet.add(d);
  }

  const sortedDates = Array.from(dateSet).sort((a, b) => a.localeCompare(b));
  const dailySales: DailySalesPoint[] = sortedDates.map(date => {
    const fb = fbDailyMap.get(date);
    return {
      date,
      fbSales: round2(fb?.sales || 0),
      allSales: round2(allDailyMap.get(date) || 0),
      fbOrders: fb?.orders || 0,
    };
  });

  return {
    since,
    until,
    fbOrderCount,
    fbCustomerCount,
    fbSales,
    avgOrderValue,
    convRate,
    costPerBuyer,
    filledGoodsCost,
    missingCostCount,
    hasMissingCost: missingCostCount > 0,
    profitAfterAds,
    roas,
    itemBreakdown,
    dailySales,
    allOrderCount: revenueEntries.length,
    allSales,
    sourceBreakdown,
    fbAllTimeCount,
    fbLatestDate,
  };
}
