import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const META_GRAPH_VERSION = 'v21.0';
const ALLOWED_DATE_PRESETS = new Set([
  'today',
  'yesterday',
  'last_7d',
  'last_14d',
  'last_30d',
  'this_month',
  'last_month',
  'maximum',
]);

const ZERO_DECIMAL_CURRENCIES = new Set(['JPY', 'KRW', 'VND', 'CLP', 'IDR', 'TWD']);

const INSIGHT_FIELDS = [
  'spend',
  'impressions',
  'reach',
  'frequency',
  'clicks',
  'inline_link_clicks',
  'ctr',
  'cpc',
  'cpm',
  'actions',
  'cost_per_action_type',
  'video_thruplay_watched_actions',
  'cost_per_thruplay',
  'video_p25_watched_actions',
  'video_p50_watched_actions',
  'video_p75_watched_actions',
  'video_p100_watched_actions',
].join(',');

const WA_CONV_ACTION = 'onsite_conversion.messaging_conversation_started_7d';
const VIDEO_3S_ACTION = 'video_view';

type MetaAction = {
  action_type?: string;
  value?: string;
};

type MetaInsight = {
  date_start?: string;
  date_stop?: string;
  publisher_platform?: string;
  platform_position?: string;
  spend?: string;
  impressions?: string;
  reach?: string;
  frequency?: string;
  clicks?: string;
  inline_link_clicks?: string;
  ctr?: string;
  cpc?: string;
  cpm?: string;
  actions?: MetaAction[];
  cost_per_action_type?: MetaAction[];
  video_thruplay_watched_actions?: MetaAction[];
  cost_per_thruplay?: MetaAction[];
  video_p25_watched_actions?: MetaAction[];
  video_p50_watched_actions?: MetaAction[];
  video_p75_watched_actions?: MetaAction[];
  video_p100_watched_actions?: MetaAction[];
};

/**
 * Strictly preserves missing API fields as null (never coerces missing data to 0).
 */
function toNullableNum(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function extractActionValue(actions: MetaAction[] | undefined, actionType: string): number | null {
  if (!Array.isArray(actions)) return null;
  const found = actions.find(a => a?.action_type === actionType);
  if (!found) return null;
  return toNullableNum(found.value);
}

function extractVideoActionValue(videoActions: MetaAction[] | undefined): number | null {
  if (!Array.isArray(videoActions) || videoActions.length === 0) return null;
  const videoView = videoActions.find(a => a?.action_type === 'video_view');
  if (videoView) return toNullableNum(videoView.value);
  return toNullableNum(videoActions[0]?.value);
}

function safeDivide(numerator: number | null, denominator: number | null): number | null {
  if (numerator === null || denominator === null || denominator <= 0) return null;
  const val = numerator / denominator;
  return Number.isFinite(val) ? val : null;
}

function safeDividePct(numerator: number | null, denominator: number | null): number | null {
  const ratio = safeDivide(numerator, denominator);
  return ratio === null ? null : ratio * 100;
}

function sumNullable<T>(items: T[], getVal: (item: T) => number | null): number | null {
  let hasAny = false;
  let total = 0;
  for (const item of items) {
    const v = getVal(item);
    if (v !== null && Number.isFinite(v)) {
      total += v;
      hasAny = true;
    }
  }
  return hasAny ? total : null;
}

function formatBudgetMinorUnit(raw: unknown, currency: string): number | null {
  const n = toNullableNum(raw);
  if (n === null) return null;
  const divisor = ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? 1 : 100;
  return n / divisor;
}

function parseInsightMetrics(ins: MetaInsight | undefined | null) {
  const spend = ins ? toNullableNum(ins.spend) : null;
  const impressions = ins ? toNullableNum(ins.impressions) : null;
  const reach = ins ? toNullableNum(ins.reach) : null;
  const frequency = ins ? toNullableNum(ins.frequency) : null;
  const clicks = ins ? toNullableNum(ins.clicks) : null;
  const linkClicks = ins ? toNullableNum(ins.inline_link_clicks) : null;
  const ctr = ins ? toNullableNum(ins.ctr) : null;
  const cpc = ins ? toNullableNum(ins.cpc) : null;
  const cpm = ins ? toNullableNum(ins.cpm) : null;

  const waConversations = ins ? extractActionValue(ins.actions, WA_CONV_ACTION) : null;
  const costPerWaConversation = ins
    ? extractActionValue(ins.cost_per_action_type, WA_CONV_ACTION)
    : null;
  const waConvRate = safeDividePct(waConversations, linkClicks);

  const video3sViews = ins ? extractActionValue(ins.actions, VIDEO_3S_ACTION) : null;
  const thruplay = ins ? extractVideoActionValue(ins.video_thruplay_watched_actions) : null;
  const costPerThruplay = ins ? extractVideoActionValue(ins.cost_per_thruplay) : null;
  const thruplayRate = safeDividePct(thruplay, impressions);
  const videoP25 = ins ? extractVideoActionValue(ins.video_p25_watched_actions) : null;
  const videoP50 = ins ? extractVideoActionValue(ins.video_p50_watched_actions) : null;
  const videoP75 = ins ? extractVideoActionValue(ins.video_p75_watched_actions) : null;
  const videoP100 = ins ? extractVideoActionValue(ins.video_p100_watched_actions) : null;

  return {
    spend,
    impressions,
    reach,
    frequency,
    clicks,
    linkClicks,
    ctr,
    cpc,
    cpm,
    waConversations,
    costPerWaConversation,
    waConvRate,
    video3sViews,
    thruplay,
    costPerThruplay,
    thruplayRate,
    videoP25,
    videoP50,
    videoP75,
    videoP100,
  };
}

function classifyGoalBucket(
  optimizationGoal: string,
  hasWaData: boolean,
  hasThruplayData: boolean
): 'whatsapp' | 'video' | 'other' {
  const g = optimizationGoal.toUpperCase();
  if (
    g === 'CONVERSATIONS' ||
    g === 'REPLIES' ||
    g === 'MESSAGING_PURCHASE_CONVERSION'
  ) {
    return 'whatsapp';
  }
  if (
    g === 'THRUPLAY' ||
    g === 'VIDEO_VIEWS' ||
    g === 'TWO_SECOND_CONTINUOUS_VIDEO_VIEWS'
  ) {
    return 'video';
  }
  if (hasWaData && !hasThruplayData) return 'whatsapp';
  if (hasThruplayData && !hasWaData) return 'video';
  return 'other';
}

function normalizeAdAccountId(raw: string): string | null {
  const trimmed = raw.trim();
  const digits = trimmed.startsWith('act_') ? trimmed.slice(4) : trimmed;
  if (!/^\d{5,30}$/.test(digits)) {
    return null;
  }
  return `act_${digits}`;
}

function isAllowedMetaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname === 'graph.facebook.com';
  } catch {
    return false;
  }
}

function isValidDateStr(raw: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const [y, m, d] = raw.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function shiftDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function getTodayUtcStr(): string {
  const dt = new Date();
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

async function fetchMetaJson(url: string, accessToken: string): Promise<any> {
  if (!isAllowedMetaUrl(url)) {
    throw new Error('Blocked non-Meta API URL');
  }
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    signal: AbortSignal.timeout(18000),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const apiMsg =
      body && typeof body === 'object' && body.error && typeof body.error.message === 'string'
        ? body.error.message
        : `HTTP ${res.status}`;
    throw new Error(apiMsg);
  }
  return body;
}

async function fetchAllPages(
  firstUrl: string,
  accessToken: string,
  maxPages = 15
): Promise<any[]> {
  const collected: any[] = [];
  let nextUrl: string | null = firstUrl;
  let pageCount = 0;

  while (nextUrl && pageCount < maxPages) {
    if (!isAllowedMetaUrl(nextUrl)) break;
    const pageData = await fetchMetaJson(nextUrl, accessToken);
    if (Array.isArray(pageData?.data)) {
      collected.push(...pageData.data);
    }
    const pagingNext = pageData?.paging?.next;
    nextUrl =
      typeof pagingNext === 'string' && isAllowedMetaUrl(pagingNext) ? pagingNext : null;
    pageCount += 1;
  }

  return collected;
}

function buildTimeRangeQuery(since: string, until: string): string {
  return `time_range=${encodeURIComponent(JSON.stringify({ since, until }))}`;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Server-side Meta/Facebook Marketing API proxy (keeps token strictly on server)
  app.get('/api/fb-ads', async (req, res) => {
    const rawSince = typeof req.query.since === 'string' ? req.query.since.trim() : '';
    const rawUntil = typeof req.query.until === 'string' ? req.query.until.trim() : '';
    const hasCustomRange = Boolean(rawSince || rawUntil);

    let insightParamQuery = '';
    let insightNestedParam = '';
    let rawPreset = 'this_month';
    let effectiveSince = '';
    let effectiveUntil = '';

    if (hasCustomRange) {
      if (!isValidDateStr(rawSince) || !isValidDateStr(rawUntil)) {
        return res.status(400).json({ ok: false, error: '日期格式不正确' });
      }
      if (rawSince > rawUntil) {
        return res.status(400).json({ ok: false, error: '开始日期不能晚于结束日期' });
      }
      effectiveSince = rawSince;
      effectiveUntil = rawUntil;
      insightParamQuery = buildTimeRangeQuery(rawSince, rawUntil);
      insightNestedParam = `time_range(${encodeURIComponent(
        JSON.stringify({ since: rawSince, until: rawUntil })
      )})`;
    } else {
      rawPreset =
        typeof req.query.date_preset === 'string' ? req.query.date_preset.trim() : 'this_month';
      if (!ALLOWED_DATE_PRESETS.has(rawPreset)) {
        return res.status(400).json({ ok: false, error: '无效的日期范围参数' });
      }
      insightParamQuery = `date_preset=${encodeURIComponent(rawPreset)}`;
      insightNestedParam = `date_preset(${encodeURIComponent(rawPreset)})`;
    }

    const accessToken = (process.env.META_ACCESS_TOKEN || '').trim();
    const envAccountRaw = (process.env.META_AD_ACCOUNT_ID || '').trim();
    const requestedAccountRaw =
      typeof req.query.account_id === 'string' ? req.query.account_id.trim() : '';

    if (!accessToken) {
      return res.status(200).json({
        ok: true,
        configured: false,
        datePreset: hasCustomRange ? undefined : rawPreset,
        since: hasCustomRange ? rawSince : undefined,
        until: hasCustomRange ? rawUntil : undefined,
        account: null,
        accounts: [],
        summary: null,
        comparison7d: null,
        audience2027: null,
        ads: [],
        placements: [],
        daily: [],
      });
    }

    if (requestedAccountRaw && !normalizeAdAccountId(requestedAccountRaw)) {
      return res.status(400).json({
        ok: false,
        configured: true,
        error: '无效的广告账户 ID',
      });
    }

    try {
      let availableAccounts: Array<{
        id: string;
        name: string;
        currency: string;
        accountStatus: number;
      }> = [];

      const shouldDiscover = !envAccountRaw || Boolean(requestedAccountRaw);
      if (shouldDiscover) {
        const adAccountsUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/me/adaccounts?fields=id,name,currency,account_status&limit=50`;
        const acctsRes = await fetchMetaJson(adAccountsUrl, accessToken);
        if (Array.isArray(acctsRes?.data)) {
          availableAccounts = acctsRes.data
            .map((a: any) => ({
              id: normalizeAdAccountId(String(a?.id || '')) || '',
              name: String(a?.name || a?.id || ''),
              currency: String(a?.currency || 'MYR'),
              accountStatus: Number(a?.account_status ?? 1),
            }))
            .filter(a => Boolean(a.id));
        }
      }

      let adAccountId: string | null = null;
      if (requestedAccountRaw) {
        const normalizedReq = normalizeAdAccountId(requestedAccountRaw);
        const envNormalized = envAccountRaw ? normalizeAdAccountId(envAccountRaw) : null;
        if (
          normalizedReq &&
          (normalizedReq === envNormalized || availableAccounts.some(a => a.id === normalizedReq))
        ) {
          adAccountId = normalizedReq;
        } else {
          return res.status(403).json({
            ok: false,
            configured: true,
            error: '无权访问该广告账户',
          });
        }
      } else if (envAccountRaw) {
        adAccountId = normalizeAdAccountId(envAccountRaw);
        if (!adAccountId) {
          return res.status(400).json({
            ok: false,
            configured: false,
            error: 'META_AD_ACCOUNT_ID 格式不正确',
          });
        }
      } else if (availableAccounts.length > 0) {
        const firstActive = availableAccounts.find(a => a.accountStatus === 1);
        adAccountId = (firstActive || availableAccounts[0]).id;
      } else {
        return res.status(200).json({
          ok: true,
          configured: true,
          account: null,
          accounts: [],
          summary: null,
          comparison7d: null,
          audience2027: null,
          ads: [],
          placements: [],
          daily: [],
          error: '未找到可用的广告账户',
        });
      }

      const base = `https://graph.facebook.com/${META_GRAPH_VERSION}/${adAccountId}`;
      const accountUrl = `${base}?fields=id,name,currency,account_status,timezone_name`;
      const summaryUrl = `${base}/insights?${insightParamQuery}&fields=${INSIGHT_FIELDS}`;
      const firstAdsUrl = `${base}/ads?fields=id,name,status,effective_status,campaign{id,name,objective,daily_budget,lifetime_budget},adset{id,name,optimization_goal,daily_budget,lifetime_budget},insights.${insightNestedParam}{${INSIGHT_FIELDS}}&limit=100`;
      const placementsUrl = `${base}/insights?${insightParamQuery}&breakdowns=publisher_platform,platform_position&fields=spend,impressions,reach,clicks,inline_link_clicks,actions,cost_per_action_type,video_thruplay_watched_actions,cost_per_thruplay&limit=100`;
      const dailyUrl = `${base}/insights?${insightParamQuery}&time_increment=1&fields=spend,impressions,clicks,inline_link_clicks,actions,video_thruplay_watched_actions&limit=100`;
      const audiencesUrl = `${base}/customaudiences?fields=id,name,approximate_count_lower_bound,approximate_count_upper_bound,subtype&limit=100`;

      // Fixed 7-day vs previous 7-day windows ending on today (UTC)
      const todayUtc = getTodayUtcStr();
      const recent7Start = shiftDateStr(todayUtc, -6);
      const recent7End = todayUtc;
      const prev7Start = shiftDateStr(todayUtc, -13);
      const prev7End = shiftDateStr(todayUtc, -7);

      const recent7Url = `${base}/insights?${buildTimeRangeQuery(recent7Start, recent7End)}&fields=${INSIGHT_FIELDS}`;
      const prev7Url = `${base}/insights?${buildTimeRangeQuery(prev7Start, prev7End)}&fields=${INSIGHT_FIELDS}`;

      // Core required requests
      const [accountData, summaryRes, allRawAds] = await Promise.all([
        fetchMetaJson(accountUrl, accessToken),
        fetchMetaJson(summaryUrl, accessToken),
        fetchAllPages(firstAdsUrl, accessToken, 20),
      ]);

      // Secondary enrichment requests (gracefully fall back to null/empty so core view never breaks)
      const [placementsRes, dailyRes, recent7Res, prev7Res, audiencesRes] =
        await Promise.allSettled([
          fetchAllPages(placementsUrl, accessToken, 5),
          fetchAllPages(dailyUrl, accessToken, 5),
          fetchMetaJson(recent7Url, accessToken),
          fetchMetaJson(prev7Url, accessToken),
          fetchAllPages(audiencesUrl, accessToken, 5),
        ]);

      const currency = String(accountData?.currency || 'MYR');
      const rawSummary: MetaInsight | undefined = Array.isArray(summaryRes?.data)
        ? summaryRes.data[0]
        : undefined;

      // Exact account-level base summary directly from API (Reach & Frequency NEVER summed!)
      const baseSummary = rawSummary ? parseInsightMetrics(rawSummary) : null;

      // Ads array (with optimization_goal, daily_budget, WhatsApp & video fields)
      const ads = allRawAds
        .map(ad => {
          const ins: MetaInsight | undefined = Array.isArray(ad?.insights?.data)
            ? ad.insights.data[0]
            : undefined;
          const metrics = parseInsightMetrics(ins);
          const optimizationGoal = String(ad?.adset?.optimization_goal || '');
          const adsetDailyBudget = formatBudgetMinorUnit(ad?.adset?.daily_budget, currency);
          const campaignDailyBudget = formatBudgetMinorUnit(ad?.campaign?.daily_budget, currency);
          const dailyBudget = adsetDailyBudget !== null ? adsetDailyBudget : campaignDailyBudget;
          const budgetSource: 'adset' | 'campaign' | null =
            adsetDailyBudget !== null ? 'adset' : campaignDailyBudget !== null ? 'campaign' : null;
          const adsetLifetimeBudget = formatBudgetMinorUnit(ad?.adset?.lifetime_budget, currency);
          const campaignLifetimeBudget = formatBudgetMinorUnit(
            ad?.campaign?.lifetime_budget,
            currency
          );
          const lifetimeBudget =
            adsetLifetimeBudget !== null ? adsetLifetimeBudget : campaignLifetimeBudget;

          const goalBucket = classifyGoalBucket(
            optimizationGoal,
            metrics.waConversations !== null,
            metrics.thruplay !== null
          );

          return {
            id: String(ad?.id || ''),
            name: String(ad?.name || '无数据'),
            status: String(ad?.status || ''),
            effectiveStatus: String(ad?.effective_status || ad?.status || ''),
            campaignId: String(ad?.campaign?.id || ''),
            campaignName: String(ad?.campaign?.name || ''),
            campaignObjective: String(ad?.campaign?.objective || ''),
            adsetId: String(ad?.adset?.id || ''),
            adsetName: String(ad?.adset?.name || ''),
            optimizationGoal,
            goalBucket,
            dailyBudget,
            budgetSource,
            lifetimeBudget,
            ...metrics,
          };
        })
        .sort((a, b) => (b.spend ?? -1) - (a.spend ?? -1) || (b.impressions ?? -1) - (a.impressions ?? -1));

      // Category-scoped summary metrics:
      // 1) WhatsApp cost & rate use ONLY WhatsApp-class ads' spend, linkClicks, and conversations.
      // 2) ThruPlay count, cost & rate use ONLY ThruPlay-class ads' thruplay, spend, and impressions.
      // 3) Blended cost per WA conversation = total account spend (all ads) ÷ WA conversations.
      // Note: Reach, Frequency, Spend, Impr., Clicks, Link, CTR, CPC, CPM remain direct from account API.
      const waAds = ads.filter(a => a.goalBucket === 'whatsapp');
      const videoAds = ads.filter(a => a.goalBucket === 'video');

      const waSpend = sumNullable(waAds, a => a.spend);
      const waLinkClicks = sumNullable(waAds, a => a.linkClicks);
      const waConversationsScoped = sumNullable(waAds, a => a.waConversations);
      const costPerWaScoped = safeDivide(waSpend, waConversationsScoped);
      const waConvRateScoped = safeDividePct(waConversationsScoped, waLinkClicks);

      const thruplaySpend = sumNullable(videoAds, a => a.spend);
      const thruplayImpressions = sumNullable(videoAds, a => a.impressions);
      const thruplayScoped = sumNullable(videoAds, a => a.thruplay);
      const costPerThruplayScoped = safeDivide(thruplaySpend, thruplayScoped);
      const thruplayRateScoped = safeDividePct(thruplayScoped, thruplayImpressions);

      const totalSpendAllAds = baseSummary?.spend ?? sumNullable(ads, a => a.spend);
      const blendedCostPerWaConversation = safeDivide(totalSpendAllAds, waConversationsScoped);

      const summary = baseSummary
        ? {
            ...baseSummary,
            waSpend,
            waLinkClicks,
            waConversations: waConversationsScoped,
            costPerWaConversation: costPerWaScoped,
            waConvRate: waConvRateScoped,
            blendedCostPerWaConversation,
            thruplaySpend,
            thruplayImpressions,
            thruplay: thruplayScoped,
            costPerThruplay: costPerThruplayScoped,
            thruplayRate: thruplayRateScoped,
          }
        : null;

      // Placements breakdown
      const rawPlacements: MetaInsight[] =
        placementsRes.status === 'fulfilled' ? placementsRes.value : [];
      const placements = rawPlacements
        .map(p => {
          const metrics = parseInsightMetrics(p);
          return {
            publisherPlatform: String(p?.publisher_platform || 'unknown'),
            platformPosition: String(p?.platform_position || 'unknown'),
            spend: metrics.spend,
            impressions: metrics.impressions,
            reach: metrics.reach,
            clicks: metrics.clicks,
            linkClicks: metrics.linkClicks,
            waConversations: metrics.waConversations,
            costPerWaConversation: metrics.costPerWaConversation,
            thruplay: metrics.thruplay,
            costPerThruplay: metrics.costPerThruplay,
          };
        })
        .sort((a, b) => (b.spend ?? -1) - (a.spend ?? -1));

      // Daily trend (time_increment=1)
      const rawDaily: MetaInsight[] = dailyRes.status === 'fulfilled' ? dailyRes.value : [];
      const daily = rawDaily
        .map(d => {
          const metrics = parseInsightMetrics(d);
          return {
            date: String(d?.date_start || ''),
            spend: metrics.spend,
            impressions: metrics.impressions,
            clicks: metrics.clicks,
            linkClicks: metrics.linkClicks,
            waConversations: metrics.waConversations,
            thruplay: metrics.thruplay,
          };
        })
        .filter(d => Boolean(d.date))
        .sort((a, b) => a.date.localeCompare(b.date));

      // 7-day vs previous 7-day comparison (direct API calls, no summing)
      const recent7Raw: MetaInsight | undefined =
        recent7Res.status === 'fulfilled' && Array.isArray(recent7Res.value?.data)
          ? recent7Res.value.data[0]
          : undefined;
      const prev7Raw: MetaInsight | undefined =
        prev7Res.status === 'fulfilled' && Array.isArray(prev7Res.value?.data)
          ? prev7Res.value.data[0]
          : undefined;

      const comparison7d = {
        recent: {
          since: recent7Start,
          until: recent7End,
          metrics: recent7Raw ? parseInsightMetrics(recent7Raw) : null,
        },
        previous: {
          since: prev7Start,
          until: prev7End,
          metrics: prev7Raw ? parseInsightMetrics(prev7Raw) : null,
        },
      };

      // Custom Audience containing "2027"
      const rawAudiences: any[] =
        audiencesRes.status === 'fulfilled' ? audiencesRes.value : [];
      const audience2027Matches = rawAudiences
        .filter(aud => String(aud?.name || '').toLowerCase().includes('2027'))
        .map(aud => {
          const name = String(aud?.name || '');
          const subtype = String(aud?.subtype || '');
          const isLookalike =
            subtype.toUpperCase() === 'LOOKALIKE' || /\blookalike\b/i.test(name);
          return {
            id: String(aud?.id || ''),
            name,
            subtype,
            isLookalike,
            lowerBound: isLookalike ? null : toNullableNum(aud?.approximate_count_lower_bound),
            upperBound: isLookalike ? null : toNullableNum(aud?.approximate_count_upper_bound),
          };
        });

      const activeAccount = {
        id: String(accountData?.id || adAccountId),
        name: String(accountData?.name || ''),
        currency,
        accountStatus: Number(accountData?.account_status ?? 1),
        timezoneName: String(accountData?.timezone_name || ''),
      };

      return res.status(200).json({
        ok: true,
        configured: true,
        since: effectiveSince || rawSummary?.date_start || '',
        until: effectiveUntil || rawSummary?.date_stop || '',
        account: activeAccount,
        accounts: availableAccounts.length > 0 ? availableAccounts : [activeAccount],
        summary,
        comparison7d,
        audience2027: audience2027Matches,
        ads,
        placements,
        daily,
      });
    } catch (err: any) {
      return res.status(502).json({
        ok: false,
        configured: true,
        error: err instanceof Error ? err.message : '读取 FB 广告数据失败',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
