import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Menu,
  RefreshCw,
  Search,
  ChevronDown,
  ChevronUp,
  Megaphone,
  AlertCircle,
  Loader2,
  X,
  Eye,
  EyeOff,
  Copy,
  Check,
  MessageCircle,
  PlayCircle,
  Users,
  TrendingUp,
  TrendingDown,
  BarChart3,
  Layers,
  LayoutGrid,
} from 'lucide-react';
import type { AppLanguage } from '../types';
import LanguageToggle from './LanguageToggle';

type ViewTab = 'overview' | 'ads' | 'trend' | 'placements';
type AdFilter = 'all' | 'whatsapp' | 'video' | 'active' | 'paused';
type TrendMetricKey = 'spend' | 'waConversations' | 'thruplay' | 'clicks' | 'impressions';

const HIDDEN_STORAGE_KEY = 'fb_ads_hidden_ids';
const NO_DATA = '无数据';

interface FbAdAccount {
  id: string;
  name: string;
  currency: string;
  accountStatus: number;
  timezoneName?: string;
}

interface InsightMetrics {
  spend: number | null;
  impressions: number | null;
  reach: number | null;
  frequency: number | null;
  clicks: number | null;
  linkClicks: number | null;
  ctr: number | null;
  cpc: number | null;
  cpm: number | null;
  waConversations: number | null;
  costPerWaConversation: number | null;
  waConvRate: number | null;
  video3sViews: number | null;
  thruplay: number | null;
  costPerThruplay: number | null;
  thruplayRate: number | null;
  videoP25: number | null;
  videoP50: number | null;
  videoP75: number | null;
  videoP100: number | null;
  waSpend?: number | null;
  waLinkClicks?: number | null;
  blendedCostPerWaConversation?: number | null;
  thruplaySpend?: number | null;
  thruplayImpressions?: number | null;
}

interface FbAdItem extends InsightMetrics {
  id: string;
  name: string;
  status: string;
  effectiveStatus: string;
  campaignId: string;
  campaignName: string;
  campaignObjective: string;
  adsetId: string;
  adsetName: string;
  optimizationGoal: string;
  goalBucket: 'whatsapp' | 'video' | 'other';
  dailyBudget: number | null;
  budgetSource: 'adset' | 'campaign' | null;
  lifetimeBudget: number | null;
}

interface FbPlacementItem {
  publisherPlatform: string;
  platformPosition: string;
  spend: number | null;
  impressions: number | null;
  reach: number | null;
  clicks: number | null;
  linkClicks: number | null;
  waConversations: number | null;
  costPerWaConversation: number | null;
  thruplay: number | null;
  costPerThruplay: number | null;
}

interface FbDailyItem {
  date: string;
  spend: number | null;
  impressions: number | null;
  clicks: number | null;
  linkClicks: number | null;
  waConversations: number | null;
  thruplay: number | null;
}

interface FbAudience2027 {
  id: string;
  name: string;
  subtype: string;
  isLookalike?: boolean;
  lowerBound: number | null;
  upperBound: number | null;
}

interface Comparison7d {
  recent: { since: string; until: string; metrics: InsightMetrics | null };
  previous: { since: string; until: string; metrics: InsightMetrics | null };
}

interface FbAdsApiResponse {
  ok: boolean;
  configured?: boolean;
  error?: string;
  since?: string;
  until?: string;
  account?: FbAdAccount | null;
  accounts?: FbAdAccount[];
  summary?: InsightMetrics | null;
  comparison7d?: Comparison7d | null;
  audience2027?: FbAudience2027[] | null;
  ads?: FbAdItem[];
  placements?: FbPlacementItem[];
  daily?: FbDailyItem[];
}

interface FbAdsViewProps {
  onOpenMenu: () => void;
  lang?: AppLanguage;
  onToggleLang?: (lang: AppLanguage) => void;
}

function getDefaultDateRange(): { since: string; until: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return { since: `${y}-${m}-01`, until: `${y}-${m}-${d}` };
}

function loadHiddenIds(): string[] {
  try {
    const raw = localStorage.getItem(HIDDEN_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function getCurrencyPrefix(currency: string): string {
  if (!currency) return 'RM';
  const upper = currency.toUpperCase();
  if (upper === 'MYR') return 'RM';
  if (upper === 'USD') return 'US$';
  if (upper === 'SGD') return 'S$';
  return upper;
}

function fmtMoney(value: number | null | undefined, currency: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return NO_DATA;
  const abs = Math.abs(value);
  const numStr = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const prefix = getCurrencyPrefix(currency);
  return value < 0 ? `-${prefix} ${numStr}` : `${prefix} ${numStr}`;
}

function fmtInt(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return NO_DATA;
  return Math.round(value).toLocaleString('en-US');
}

function fmtPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return NO_DATA;
  return `${value.toFixed(2)}%`;
}

function fmtDec(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return NO_DATA;
  return value.toFixed(digits);
}

function fmtDeltaPct(recent: number | null | undefined, prev: number | null | undefined): number | null {
  if (
    recent === null ||
    recent === undefined ||
    !Number.isFinite(recent) ||
    prev === null ||
    prev === undefined ||
    !Number.isFinite(prev) ||
    prev <= 0
  ) {
    return null;
  }
  return ((recent - prev) / prev) * 100;
}

function formatShortDate(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

function formatPlatformLabel(platform: string, position: string): string {
  const pMap: Record<string, string> = {
    facebook: 'FB',
    instagram: 'IG',
    audience_network: 'Audience Net',
    messenger: 'Messenger',
    threads: 'Threads',
  };
  const posClean = position
    .replace(/_/g, ' ')
    .replace(/\b\w/g, ch => ch.toUpperCase());
  return `${pMap[platform.toLowerCase()] || platform} · ${posClean}`;
}

function formatOptimizationGoal(goal: string): string {
  if (!goal) return NO_DATA;
  return goal.replace(/_/g, ' ');
}

function resolveStatusMeta(effectiveStatus: string): {
  label: string;
  dotClass: string;
  textClass: string;
  bucket: 'active' | 'paused' | 'other';
} {
  const s = (effectiveStatus || '').toUpperCase();
  if (s === 'ACTIVE') {
    return { label: 'Active', dotClass: 'bg-emerald-400', textClass: 'text-emerald-400', bucket: 'active' };
  }
  if (s === 'PAUSED' || s === 'CAMPAIGN_PAUSED' || s === 'ADSET_PAUSED' || s === 'ARCHIVED') {
    return { label: 'Paused', dotClass: 'bg-zinc-500', textClass: 'text-zinc-400', bucket: 'paused' };
  }
  if (s === 'IN_PROCESS' || s === 'PENDING_REVIEW' || s === 'PREAPPROVED') {
    return { label: 'Review', dotClass: 'bg-amber-400', textClass: 'text-amber-400', bucket: 'other' };
  }
  if (s === 'DISAPPROVED' || s === 'WITH_ISSUES') {
    return { label: 'Issue', dotClass: 'bg-rose-400', textClass: 'text-rose-400', bucket: 'other' };
  }
  return { label: s || 'Other', dotClass: 'bg-zinc-500', textClass: 'text-zinc-400', bucket: 'other' };
}

function MetricLabel({ en, zh, alignRight = false }: { en: string; zh: string; alignRight?: boolean }) {
  return (
    <span
      className={`inline-flex items-baseline gap-1 whitespace-nowrap min-w-0 ${
        alignRight ? 'justify-end' : ''
      }`}
    >
      <span className="text-[11px] font-bold text-zinc-300 leading-none">{en}</span>
      <span className="text-[9px] font-normal text-zinc-500 leading-none">{zh}</span>
    </span>
  );
}

function DeltaBadge({
  recent,
  prev,
  invertGood = false,
}: {
  recent: number | null | undefined;
  prev: number | null | undefined;
  invertGood?: boolean;
}) {
  const pct = fmtDeltaPct(recent, prev);
  if (pct === null) {
    return <span className="text-[10px] text-zinc-500 tabular-nums whitespace-nowrap">{NO_DATA}</span>;
  }
  const isUp = pct > 0;
  const isZero = Math.abs(pct) < 0.05;
  if (isZero) {
    return <span className="text-[10px] text-zinc-400 tabular-nums whitespace-nowrap">0.0%</span>;
  }
  const good = invertGood ? !isUp : isUp;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[10px] font-bold tabular-nums whitespace-nowrap ${
        good ? 'text-emerald-400' : 'text-rose-400'
      }`}
    >
      {isUp ? <TrendingUp className="w-3 h-3 shrink-0" /> : <TrendingDown className="w-3 h-3 shrink-0" />}
      <span>{isUp ? '+' : ''}{pct.toFixed(1)}%</span>
    </span>
  );
}

function copyTextFallback(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export default function FbAdsView({
  onOpenMenu,
  lang = 'zh',
  onToggleLang,
}: FbAdsViewProps) {
  const defaultRange = useMemo(() => getDefaultDateRange(), []);
  const [activeTab, setActiveTab] = useState<ViewTab>('overview');
  const [startDate, setStartDate] = useState<string>(defaultRange.since);
  const [endDate, setEndDate] = useState<string>(defaultRange.until);
  const [adFilter, setAdFilter] = useState<AdFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [hiddenIds, setHiddenIds] = useState<string[]>(() => loadHiddenIds());
  const [showHidden, setShowHidden] = useState(false);
  const [trendMetric, setTrendMetric] = useState<TrendMetricKey>('spend');
  const [selectedDayIdx, setSelectedDayIdx] = useState<number | null>(null);
  const [copiedAi, setCopiedAi] = useState(false);

  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [account, setAccount] = useState<FbAdAccount | null>(null);
  const [accounts, setAccounts] = useState<FbAdAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [summary, setSummary] = useState<InsightMetrics | null>(null);
  const [comparison7d, setComparison7d] = useState<Comparison7d | null>(null);
  const [audience2027, setAudience2027] = useState<FbAudience2027[]>([]);
  const [ads, setAds] = useState<FbAdItem[]>([]);
  const [placements, setPlacements] = useState<FbPlacementItem[]>([]);
  const [daily, setDaily] = useState<FbDailyItem[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(HIDDEN_STORAGE_KEY, JSON.stringify(hiddenIds));
    } catch {
      // Ignore storage quota errors
    }
  }, [hiddenIds]);

  const hiddenSet = useMemo(() => new Set(hiddenIds), [hiddenIds]);

  const toggleHideAd = (adId: string) => {
    setHiddenIds(prev => {
      if (prev.includes(adId)) {
        const next = prev.filter(id => id !== adId);
        if (next.length === 0) setShowHidden(false);
        return next;
      }
      if (expandedId === adId) setExpandedId(null);
      return [...prev, adId];
    });
  };

  const fetchAds = useCallback(async (since: string, until: string, acctId?: string) => {
    if (!since || !until) return;
    if (since > until) {
      setError('开始日期不能晚于结束日期');
      return;
    }
    setLoading(true);
    setError(null);
    setSelectedDayIdx(null);
    try {
      const qs = new URLSearchParams({ since, until });
      if (acctId) qs.set('account_id', acctId);
      const res = await fetch(`/api/fb-ads?${qs.toString()}`);
      const data: FbAdsApiResponse = await res.json();
      if (!res.ok || !data.ok) {
        if (data.configured === false) setConfigured(false);
        throw new Error(data.error || '加载失败');
      }
      if (!data.configured) {
        setConfigured(false);
        setAccount(null);
        setAccounts([]);
        setSummary(null);
        setComparison7d(null);
        setAudience2027([]);
        setAds([]);
        setPlacements([]);
        setDaily([]);
      } else {
        setConfigured(true);
        setAccount(data.account || null);
        setAccounts(Array.isArray(data.accounts) ? data.accounts : []);
        setSummary(data.summary || null);
        setComparison7d(data.comparison7d || null);
        setAudience2027(Array.isArray(data.audience2027) ? data.audience2027 : []);
        setAds(Array.isArray(data.ads) ? data.ads : []);
        setPlacements(Array.isArray(data.placements) ? data.placements : []);
        setDaily(Array.isArray(data.daily) ? data.daily : []);
        if (data.error) setError(data.error);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '网络错误');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAds(startDate, endDate, selectedAccountId || undefined);
  }, [startDate, endDate, selectedAccountId, fetchAds]);

  const currency = account?.currency || 'MYR';

  // Separate counts by optimization_goal (never mixed together)
  const hiddenInListCount = useMemo(
    () => ads.filter(ad => hiddenSet.has(ad.id)).length,
    [ads, hiddenSet]
  );

  const visibleAdsCount = useMemo(
    () => ads.filter(ad => !hiddenSet.has(ad.id)).length,
    [ads, hiddenSet]
  );

  const filteredAds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ads.filter(ad => {
      const isHidden = hiddenSet.has(ad.id);
      if (showHidden) {
        if (!isHidden) return false;
      } else if (isHidden) {
        return false;
      }
      if (adFilter === 'whatsapp' && ad.goalBucket !== 'whatsapp') return false;
      if (adFilter === 'video' && ad.goalBucket !== 'video') return false;
      if (adFilter === 'active' && resolveStatusMeta(ad.effectiveStatus).bucket !== 'active') return false;
      if (adFilter === 'paused' && resolveStatusMeta(ad.effectiveStatus).bucket !== 'paused') return false;
      if (q) {
        const hit =
          ad.campaignName.toLowerCase().includes(q) ||
          ad.adsetName.toLowerCase().includes(q) ||
          ad.name.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [ads, adFilter, searchQuery, hiddenSet, showHidden]);

  const maxPlacementSpend = useMemo(() => {
    let max = 0;
    for (const p of placements) {
      if (p.spend !== null && p.spend > max) max = p.spend;
    }
    return max;
  }, [placements]);

  // Build plain-text Markdown report for "复制给 AI 分析"
  const handleCopyForAi = async () => {
    const lines: string[] = [];
    lines.push(`# FB 广告分析数据`);
    lines.push(`日期范围: ${startDate} 至 ${endDate}`);
    lines.push(`广告账户: ${account?.name || NO_DATA} (${account?.id || NO_DATA}) | 币种: ${currency}`);
    lines.push(`注: Reach 与 Frequency 直接取自 API 所选区间查询，未按日相加；API 未返回字段统一标注「${NO_DATA}」。不同 optimization_goal 的成效已分开列示，未相加。`);
    lines.push('');

    lines.push(`## 一、账户总览 (${startDate} ~ ${endDate})`);
    lines.push(`| Spend 花费 | Reach 覆盖 | Freq. 频次 | Impr. 曝光 | Clicks 点击 | Link 链接点击 | CTR | CPM | CPC |`);
    lines.push(`| --- | --- | --- | --- | --- | --- | --- | --- | --- |`);
    lines.push(
      `| ${fmtMoney(summary?.spend, currency)} | ${fmtInt(summary?.reach)} | ${fmtDec(summary?.frequency)} | ${fmtInt(summary?.impressions)} | ${fmtInt(summary?.clicks)} | ${fmtInt(summary?.linkClicks)} | ${fmtPct(summary?.ctr)} | ${fmtMoney(summary?.cpm, currency)} | ${fmtMoney(summary?.cpc, currency)} |`
    );
    lines.push('');

    lines.push(`### 成效分项（按优化目标分开，不相加；单项成本与转化率仅使用对应类别广告数据）`);
    lines.push(`- WhatsApp 类广告花费: ${fmtMoney(summary?.waSpend, currency)} | WhatsApp 类链接点击: ${fmtInt(summary?.waLinkClicks)}`);
    lines.push(`- WhatsApp 对话数: ${fmtInt(summary?.waConversations)} | WhatsApp 单次成本 (WA花费÷对话): ${fmtMoney(summary?.costPerWaConversation, currency)} | 对话率 (对话÷WA链接点击): ${fmtPct(summary?.waConvRate)}`);
    lines.push(`- 每个对话总成本 (全部广告花费÷对话): ${fmtMoney(summary?.blendedCostPerWaConversation, currency)}`);
    lines.push(`- ThruPlay 类广告花费: ${fmtMoney(summary?.thruplaySpend, currency)} | ThruPlay 类曝光: ${fmtInt(summary?.thruplayImpressions)}`);
    lines.push(`- ThruPlay 数量: ${fmtInt(summary?.thruplay)} | 单次 ThruPlay 成本 (TP花费÷TP): ${fmtMoney(summary?.costPerThruplay, currency)} | ThruPlay 播放率 (TP÷TP曝光): ${fmtPct(summary?.thruplayRate)}`);
    lines.push(`- 3 秒播放 (video_view): ${fmtInt(summary?.video3sViews)} | 25%: ${fmtInt(summary?.videoP25)} | 50%: ${fmtInt(summary?.videoP50)} | 75%: ${fmtInt(summary?.videoP75)} | 100%: ${fmtInt(summary?.videoP100)}`);
    lines.push('');

    if (comparison7d) {
      const r = comparison7d.recent;
      const p = comparison7d.previous;
      lines.push(`## 二、最近 7 天对比之前 7 天`);
      lines.push(`- 最近 7 天: ${r.since} ~ ${r.until}`);
      lines.push(`- 之前 7 天: ${p.since} ~ ${p.until}`);
      lines.push(`| 指标 | 最近7天 | 之前7天 |`);
      lines.push(`| --- | --- | --- |`);
      lines.push(`| Spend 花费 | ${fmtMoney(r.metrics?.spend, currency)} | ${fmtMoney(p.metrics?.spend, currency)} |`);
      lines.push(`| Reach 覆盖 | ${fmtInt(r.metrics?.reach)} | ${fmtInt(p.metrics?.reach)} |`);
      lines.push(`| Freq. 频次 | ${fmtDec(r.metrics?.frequency)} | ${fmtDec(p.metrics?.frequency)} |`);
      lines.push(`| WhatsApp 对话 | ${fmtInt(r.metrics?.waConversations)} | ${fmtInt(p.metrics?.waConversations)} |`);
      lines.push(`| ThruPlay | ${fmtInt(r.metrics?.thruplay)} | ${fmtInt(p.metrics?.thruplay)} |`);
      lines.push(`| Clicks 点击 | ${fmtInt(r.metrics?.clicks)} | ${fmtInt(p.metrics?.clicks)} |`);
      lines.push('');
    }

    lines.push(`## 三、自定义受众「2027」`);
    if (audience2027.length === 0) {
      lines.push(`${NO_DATA}`);
    } else {
      for (const aud of audience2027) {
        const isLla =
          Boolean(aud.isLookalike) ||
          aud.subtype.toUpperCase() === 'LOOKALIKE' ||
          /\blookalike\b/i.test(aud.name);
        const range = isLla
          ? '不适用'
          : aud.lowerBound !== null || aud.upperBound !== null
          ? `${fmtInt(aud.lowerBound)} ~ ${fmtInt(aud.upperBound)}`
          : NO_DATA;
        lines.push(`- ${aud.name}: ${range}`);
      }
    }
    lines.push('');

    lines.push(`## 四、全部广告明细 (${ads.length} 条)`);
    lines.push(
      `| Campaign | Ad Set | Ad Name | Status | Daily Budget | Optimization Goal | Spend | Reach | Freq. | Impr. | Clicks | Link Clicks | CTR | CPC | CPM | WA对话 | WA单次成本 | WA对话÷Link | ThruPlay | TP单次成本 | TP率 | 3s播放 | 25% | 50% | 75% | 100% |`
    );
    lines.push(`| ${Array(26).fill('---').join(' | ')} |`);
    for (const ad of ads) {
      const budgetStr =
        ad.dailyBudget !== null
          ? `${fmtMoney(ad.dailyBudget, currency)}/日${ad.budgetSource === 'campaign' ? '(CBO)' : ''}`
          : NO_DATA;
      const cell = (v: string) => v.replace(/\|/g, '/').replace(/\r?\n/g, ' ');
      lines.push(
        `| ${cell(ad.campaignName || NO_DATA)} | ${cell(ad.adsetName || NO_DATA)} | ${cell(ad.name || NO_DATA)} | ${cell(ad.effectiveStatus || NO_DATA)} | ${budgetStr} | ${cell(ad.optimizationGoal || NO_DATA)} | ${fmtMoney(ad.spend, currency)} | ${fmtInt(ad.reach)} | ${fmtDec(ad.frequency)} | ${fmtInt(ad.impressions)} | ${fmtInt(ad.clicks)} | ${fmtInt(ad.linkClicks)} | ${fmtPct(ad.ctr)} | ${fmtMoney(ad.cpc, currency)} | ${fmtMoney(ad.cpm, currency)} | ${fmtInt(ad.waConversations)} | ${fmtMoney(ad.costPerWaConversation, currency)} | ${fmtPct(ad.waConvRate)} | ${fmtInt(ad.thruplay)} | ${fmtMoney(ad.costPerThruplay, currency)} | ${fmtPct(ad.thruplayRate)} | ${fmtInt(ad.video3sViews)} | ${fmtInt(ad.videoP25)} | ${fmtInt(ad.videoP50)} | ${fmtInt(ad.videoP75)} | ${fmtInt(ad.videoP100)} |`
      );
    }
    lines.push('');

    lines.push(`## 五、版位分析 (publisher_platform, platform_position)`);
    if (placements.length === 0) {
      lines.push(`${NO_DATA}`);
    } else {
      lines.push(`| Platform | Position | Spend | Impr. | Clicks | WA对话 | ThruPlay |`);
      lines.push(`| --- | --- | --- | --- | --- | --- | --- |`);
      for (const p of placements) {
        lines.push(
          `| ${p.publisherPlatform} | ${p.platformPosition} | ${fmtMoney(p.spend, currency)} | ${fmtInt(p.impressions)} | ${fmtInt(p.clicks)} | ${fmtInt(p.waConversations)} | ${fmtInt(p.thruplay)} |`
        );
      }
    }
    lines.push('');

    lines.push(`## 六、每日趋势 (time_increment=1)`);
    if (daily.length === 0) {
      lines.push(`${NO_DATA}`);
    } else {
      lines.push(`| Date | Spend | Impr. | Clicks | WA对话 | ThruPlay |`);
      lines.push(`| --- | --- | --- | --- | --- | --- |`);
      for (const d of daily) {
        lines.push(
          `| ${d.date} | ${fmtMoney(d.spend, currency)} | ${fmtInt(d.impressions)} | ${fmtInt(d.clicks)} | ${fmtInt(d.waConversations)} | ${fmtInt(d.thruplay)} |`
        );
      }
    }

    const reportText = lines.join('\n');
    let ok = false;
    try {
      await navigator.clipboard.writeText(reportText);
      ok = true;
    } catch {
      ok = copyTextFallback(reportText);
    }
    if (ok) {
      setCopiedAi(true);
      setTimeout(() => setCopiedAi(false), 2200);
    }
  };

  // Trend chart computed bars
  const trendChart = useMemo(() => {
    const vals = daily.map(d => d[trendMetric]);
    let maxVal = 0;
    for (const v of vals) {
      if (v !== null && v > maxVal) maxVal = v;
    }
    const barColor =
      trendMetric === 'spend'
        ? '#f59e0b'
        : trendMetric === 'waConversations'
        ? '#10b981'
        : trendMetric === 'thruplay'
        ? '#38bdf8'
        : '#818cf8';
    return { vals, maxVal, barColor };
  }, [daily, trendMetric]);

  const formatTrendVal = (v: number | null) =>
    trendMetric === 'spend' ? fmtMoney(v, currency) : fmtInt(v);

  return (
    <div className="max-w-[820px] mx-auto flex flex-col gap-3.5 pb-16">
      {/* HEADER */}
      <header className="sticky top-0 z-40 -mx-4 sm:-mx-8 px-4 sm:px-8 app-safe-header pb-2.5 bg-zinc-950/95 backdrop-blur-md border-b border-zinc-800/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMenu}
            className="lg:hidden w-9 h-9 flex items-center justify-center bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 rounded-xl text-zinc-300 hover:text-white cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
          <h1 className="text-base sm:text-lg font-bold text-white whitespace-nowrap truncate">
            {lang === 'zh' ? '广告' : 'Ads'}
          </h1>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {configured && !loading && !error && (
            <button
              type="button"
              onClick={handleCopyForAi}
              className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
                copiedAi
                  ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                  : 'bg-zinc-900 hover:bg-zinc-800 border-gold/40 text-gold'
              }`}
              title={copiedAi ? '已复制' : '复制给 AI 分析'}
              aria-label="复制给 AI 分析"
            >
              {copiedAi ? <Check className="w-3.5 h-3.5 shrink-0" /> : <Copy className="w-3.5 h-3.5 shrink-0" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => fetchAds(startDate, endDate, selectedAccountId || undefined)}
            disabled={loading}
            className="w-9 h-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer disabled:opacity-60"
            title="刷新"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-gold ${loading ? 'animate-spin' : ''}`} />
          </button>
          {onToggleLang && <LanguageToggle lang={lang} onToggle={onToggleLang} />}
        </div>
      </header>

      {/* DATE RANGE + ACCOUNT SWITCHER */}
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <input
            type="date"
            value={startDate}
            max={endDate}
            onChange={e => {
              if (e.target.value) setStartDate(e.target.value);
            }}
            aria-label="开始日期"
            className="w-full min-w-0 h-10 px-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-xs sm:text-sm font-mono font-bold text-white focus:outline-none focus:border-gold/60 box-border [color-scheme:dark]"
          />
          <span className="text-zinc-600 text-xs font-bold select-none">—</span>
          <input
            type="date"
            value={endDate}
            min={startDate}
            onChange={e => {
              if (e.target.value) setEndDate(e.target.value);
            }}
            aria-label="结束日期"
            className="w-full min-w-0 h-10 px-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-xs sm:text-sm font-mono font-bold text-white focus:outline-none focus:border-gold/60 box-border [color-scheme:dark]"
          />
        </div>

        {configured && !loading && (account?.name || accounts.length > 1) && (
          <div className="px-0.5 flex items-center justify-between gap-2 text-xs min-w-0">
            {accounts.length > 1 ? (
              <select
                value={account?.id || selectedAccountId}
                onChange={e => setSelectedAccountId(e.target.value)}
                className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1 text-xs font-semibold text-zinc-200 focus:outline-none focus:border-gold/50 max-w-[78%] truncate cursor-pointer"
              >
                {accounts.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.name || a.id}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-zinc-400 font-semibold truncate whitespace-nowrap">
                {account?.name}
              </span>
            )}
            <span className="text-[11px] font-mono text-zinc-500 whitespace-nowrap shrink-0">
              {currency}
            </span>
          </div>
        )}
      </div>

      {/* UNCONFIGURED STATE */}
      {!loading && !configured && (
        <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl px-5 py-10 flex flex-col items-center text-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gold/10 border border-gold/25 flex items-center justify-center">
            <Megaphone className="w-5 h-5 text-gold" />
          </div>
          <span className="text-sm font-bold text-white whitespace-nowrap">
            尚未连接 FB 广告账号
          </span>
          <span className="text-xs text-zinc-400 max-w-sm whitespace-nowrap truncate">
            请在 Secrets 中添加 META_ACCESS_TOKEN
          </span>
          <button
            type="button"
            onClick={() => fetchAds(startDate, endDate, selectedAccountId || undefined)}
            className="mt-1 px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-bold text-white whitespace-nowrap cursor-pointer transition-colors"
          >
            重新检测
          </button>
        </div>
      )}

      {/* ERROR STATE */}
      {!loading && configured && error && (
        <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="text-xs font-bold text-rose-300 truncate">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchAds(startDate, endDate, selectedAccountId || undefined)}
            className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-xs font-bold text-rose-200 whitespace-nowrap cursor-pointer shrink-0"
          >
            重试
          </button>
        </div>
      )}

      {/* LOADING STATE */}
      {loading && (
        <div className="bg-zinc-900/40 border border-zinc-800/80 rounded-2xl py-16 flex items-center justify-center gap-2 text-xs text-zinc-400">
          <Loader2 className="w-4 h-4 text-gold animate-spin shrink-0" />
          <span className="whitespace-nowrap">同步 Meta 广告数据中...</span>
        </div>
      )}

      {/* MAIN CONTENT */}
      {!loading && configured && !error && (
        <>
          {/* 4-TAB NAVIGATION */}
          <div className="grid grid-cols-4 gap-1 bg-zinc-900/90 border border-zinc-800 p-1 rounded-xl">
            {(
              [
                { id: 'overview', label: '总览', icon: LayoutGrid },
                { id: 'ads', label: `广告 (${visibleAdsCount})`, icon: Megaphone },
                { id: 'trend', label: '趋势', icon: BarChart3 },
                { id: 'placements', label: '版位', icon: Layers },
              ] as const
            ).map(t => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`py-2 px-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                    active ? 'bg-gold text-zinc-950 shadow-sm' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0 hidden sm:block" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* ===================== TAB 1: OVERVIEW ===================== */}
          {activeTab === 'overview' && (
            <div className="flex flex-col gap-3">
              {/* SEPARATE OUTCOME HERO CARDS (NEVER SUMMED!) */}
              <div className="grid grid-cols-2 gap-2.5">
                {/* WhatsApp Conversations */}
                <div className="bg-zinc-900/85 border border-zinc-800 border-t-2 border-t-emerald-500 rounded-2xl p-3 sm:p-4 flex flex-col gap-2 sm:gap-2.5 min-w-0">
                  <div className="flex items-center justify-between gap-1.5 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400 shrink-0" />
                      <span className="text-[11px] sm:text-xs font-black text-emerald-300 whitespace-nowrap truncate">
                        WhatsApp 对话
                      </span>
                    </div>
                    <span className="hidden sm:inline text-[10px] text-zinc-500 whitespace-nowrap shrink-0">
                      CONVERSATIONS
                    </span>
                  </div>

                  <span className="text-xl sm:text-3xl font-black text-white tabular-nums whitespace-nowrap leading-none truncate">
                    {fmtInt(summary?.waConversations)}
                  </span>

                  <div className="flex flex-col gap-1.5 sm:grid sm:grid-cols-2 sm:gap-2 pt-2 sm:pt-2.5 border-t border-zinc-800/80">
                    <div className="flex items-center justify-between gap-1 sm:flex-col sm:items-start sm:gap-0.5 min-w-0">
                      <MetricLabel en="Cost" zh="单次成本" />
                      <span className="text-[11px] sm:text-sm font-bold text-emerald-400 tabular-nums whitespace-nowrap truncate">
                        {fmtMoney(summary?.costPerWaConversation, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1 sm:flex-col sm:items-end sm:gap-0.5 min-w-0 sm:text-right">
                      <MetricLabel en="Rate" zh="对话率" alignRight />
                      <span className="text-[11px] sm:text-sm font-bold text-zinc-200 tabular-nums whitespace-nowrap truncate">
                        {fmtPct(summary?.waConvRate)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-auto pt-1.5 border-t border-zinc-800/60 flex items-center justify-between gap-1 min-w-0">
                    <span className="text-[9px] sm:text-[10px] text-zinc-400 whitespace-nowrap truncate">
                      每个对话总成本
                    </span>
                    <span className="text-[11px] sm:text-xs font-bold text-gold tabular-nums whitespace-nowrap shrink-0">
                      {fmtMoney(summary?.blendedCostPerWaConversation, currency)}
                    </span>
                  </div>
                </div>

                {/* Video ThruPlay */}
                <div className="bg-zinc-900/85 border border-zinc-800 border-t-2 border-t-sky-500 rounded-2xl p-3 sm:p-4 flex flex-col gap-2 sm:gap-2.5 min-w-0">
                  <div className="flex items-center justify-between gap-1.5 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <PlayCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400 shrink-0" />
                      <span className="text-[11px] sm:text-xs font-black text-sky-300 whitespace-nowrap truncate">
                        ThruPlay
                      </span>
                    </div>
                    <span className="hidden sm:inline text-[10px] text-zinc-500 whitespace-nowrap shrink-0">
                      VIDEO
                    </span>
                  </div>

                  <span className="text-xl sm:text-3xl font-black text-white tabular-nums whitespace-nowrap leading-none truncate">
                    {fmtInt(summary?.thruplay)}
                  </span>

                  <div className="flex flex-col gap-1.5 sm:grid sm:grid-cols-2 sm:gap-2 pt-2 sm:pt-2.5 border-t border-zinc-800/80">
                    <div className="flex items-center justify-between gap-1 sm:flex-col sm:items-start sm:gap-0.5 min-w-0">
                      <MetricLabel en="Cost" zh="单次成本" />
                      <span className="text-[11px] sm:text-sm font-bold text-sky-400 tabular-nums whitespace-nowrap truncate">
                        {fmtMoney(summary?.costPerThruplay, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1 sm:flex-col sm:items-end sm:gap-0.5 min-w-0 sm:text-right">
                      <MetricLabel en="Rate" zh="播放率" alignRight />
                      <span className="text-[11px] sm:text-sm font-bold text-zinc-200 tabular-nums whitespace-nowrap truncate">
                        {fmtPct(summary?.thruplayRate)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-auto pt-1.5 border-t border-zinc-800/60 flex items-center justify-between gap-1 min-w-0">
                    <span className="text-[9px] sm:text-[10px] text-zinc-400 whitespace-nowrap truncate">
                      同类花费
                    </span>
                    <span className="text-[11px] sm:text-xs font-bold text-zinc-300 tabular-nums whitespace-nowrap shrink-0">
                      {fmtMoney(summary?.thruplaySpend, currency)}
                    </span>
                  </div>
                </div>
              </div>

              {/* CORE DELIVERY STRIP (REACH & FREQ DIRECT FROM API) */}
              <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-3.5 flex flex-col gap-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="flex flex-col gap-1 min-w-0">
                    <MetricLabel en="Spend" zh="花费" />
                    <span className="text-base sm:text-lg font-black text-gold tabular-nums whitespace-nowrap truncate">
                      {fmtMoney(summary?.spend, currency)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 min-w-0">
                    <MetricLabel en="Reach" zh="覆盖" />
                    <span className="text-base sm:text-lg font-black text-white tabular-nums whitespace-nowrap truncate">
                      {fmtInt(summary?.reach)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 min-w-0">
                    <MetricLabel en="Freq." zh="频次" />
                    <span className="text-base sm:text-lg font-black text-white tabular-nums whitespace-nowrap truncate">
                      {fmtDec(summary?.frequency)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 min-w-0">
                    <MetricLabel en="Impr." zh="曝光" />
                    <span className="text-base sm:text-lg font-black text-white tabular-nums whitespace-nowrap truncate">
                      {fmtInt(summary?.impressions)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-zinc-800/80">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <MetricLabel en="Clicks" zh="点击" />
                    <span className="text-sm font-bold text-zinc-200 tabular-nums whitespace-nowrap truncate">
                      {fmtInt(summary?.clicks)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <MetricLabel en="Link" zh="链接点击" />
                    <span className="text-sm font-bold text-zinc-200 tabular-nums whitespace-nowrap truncate">
                      {fmtInt(summary?.linkClicks)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-[11px] font-bold text-zinc-300 leading-none">CTR</span>
                    <span className="text-sm font-bold text-zinc-200 tabular-nums whitespace-nowrap truncate">
                      {fmtPct(summary?.ctr)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-[11px] font-bold text-zinc-300 leading-none">CPM / CPC</span>
                    <span className="text-xs font-bold text-zinc-200 tabular-nums whitespace-nowrap truncate">
                      {fmtMoney(summary?.cpm, currency)} / {fmtMoney(summary?.cpc, currency)}
                    </span>
                  </div>
                </div>
              </div>

              {/* 7D VS PREVIOUS 7D COMPARISON */}
              {comparison7d && (
                <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-3.5 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-black text-white whitespace-nowrap">
                      最近 7 天 vs 之前 7 天
                    </span>
                    <span className="text-[10px] font-mono text-zinc-500 whitespace-nowrap">
                      {formatShortDate(comparison7d.recent.since)}-{formatShortDate(comparison7d.recent.until)}
                      {' vs '}
                      {formatShortDate(comparison7d.previous.since)}-{formatShortDate(comparison7d.previous.until)}
                    </span>
                  </div>

                  <div className="divide-y divide-zinc-800/70">
                    {(
                      [
                        {
                          en: 'Spend',
                          zh: '花费',
                          r: comparison7d.recent.metrics?.spend,
                          p: comparison7d.previous.metrics?.spend,
                          fmt: (v: number | null | undefined) => fmtMoney(v, currency),
                          invert: true,
                        },
                        {
                          en: 'WA Conv',
                          zh: '对话',
                          r: comparison7d.recent.metrics?.waConversations,
                          p: comparison7d.previous.metrics?.waConversations,
                          fmt: fmtInt,
                          invert: false,
                        },
                        {
                          en: 'ThruPlay',
                          zh: '播放',
                          r: comparison7d.recent.metrics?.thruplay,
                          p: comparison7d.previous.metrics?.thruplay,
                          fmt: fmtInt,
                          invert: false,
                        },
                        {
                          en: 'Reach',
                          zh: '覆盖',
                          r: comparison7d.recent.metrics?.reach,
                          p: comparison7d.previous.metrics?.reach,
                          fmt: fmtInt,
                          invert: false,
                        },
                        {
                          en: 'Clicks',
                          zh: '点击',
                          r: comparison7d.recent.metrics?.clicks,
                          p: comparison7d.previous.metrics?.clicks,
                          fmt: fmtInt,
                          invert: false,
                        },
                      ] as const
                    ).map(row => (
                      <div
                        key={row.en}
                        className="py-2 grid grid-cols-[1.15fr_1fr_1fr_auto] items-center gap-2 text-xs"
                      >
                        <MetricLabel en={row.en} zh={row.zh} />
                        <span className="font-bold text-white tabular-nums whitespace-nowrap text-right truncate">
                          {row.fmt(row.r)}
                        </span>
                        <span className="text-zinc-500 tabular-nums whitespace-nowrap text-right truncate">
                          {row.fmt(row.p)}
                        </span>
                        <div className="w-14 flex justify-end">
                          <DeltaBadge recent={row.r} prev={row.p} invertGood={row.invert} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* CUSTOM AUDIENCE 2027 */}
              <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-3.5 flex flex-col gap-2">
                <div className="flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-gold shrink-0" />
                  <span className="text-xs font-black text-white whitespace-nowrap">
                    自定义受众「2027」
                  </span>
                </div>

                {audience2027.length === 0 ? (
                  <span className="text-xs text-zinc-500">{NO_DATA}</span>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {audience2027.map(aud => {
                      const isLla =
                        Boolean(aud.isLookalike) ||
                        aud.subtype.toUpperCase() === 'LOOKALIKE' ||
                        /\blookalike\b/i.test(aud.name);
                      const hasRange = aud.lowerBound !== null || aud.upperBound !== null;
                      return (
                        <div
                          key={aud.id}
                          className="flex items-center justify-between gap-2 text-xs py-1 border-t border-zinc-800/60 first:border-t-0"
                        >
                          <span className="text-zinc-300 font-semibold truncate whitespace-nowrap">
                            {aud.name}
                          </span>
                          <span
                            className={`tabular-nums whitespace-nowrap shrink-0 ${
                              isLla
                                ? 'text-zinc-400 font-medium'
                                : 'font-mono font-bold text-gold'
                            }`}
                          >
                            {isLla
                              ? '不适用'
                              : hasRange
                              ? `${fmtInt(aud.lowerBound)} ~ ${fmtInt(aud.upperBound)}`
                              : NO_DATA}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ===================== TAB 2: ADS LIST ===================== */}
          {activeTab === 'ads' && (
            <div className="flex flex-col gap-2.5">
              {/* Filter + Search + Hidden */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 p-1 rounded-xl overflow-x-auto no-scrollbar shrink-0">
                  {(
                    [
                      ['all', 'All'],
                      ['whatsapp', 'WhatsApp'],
                      ['video', 'Video'],
                      ['active', 'Active'],
                      ['paused', 'Paused'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setShowHidden(false);
                        setAdFilter(val);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                        !showHidden && adFilter === val
                          ? 'bg-gold text-zinc-950'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder="Search campaign / ad..."
                      className="w-full pl-8 pr-8 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-gold/50"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {hiddenInListCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowHidden(prev => !prev)}
                      title={showHidden ? '返回广告列表' : '查看已隐藏广告'}
                      className={`h-[34px] px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        showHidden
                          ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {showHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      <span className="tabular-nums">{hiddenInListCount}</span>
                    </button>
                  )}
                </div>
              </div>

              {filteredAds.length === 0 ? (
                <div className="bg-zinc-900/40 border border-zinc-800/80 rounded-2xl py-10 text-center text-xs text-zinc-500 whitespace-nowrap">
                  {showHidden ? '暂无已隐藏广告' : '暂无广告数据'}
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {filteredAds.map(ad => {
                    const statusMeta = resolveStatusMeta(ad.effectiveStatus);
                    const isExpanded = expandedId === ad.id;
                    const isHidden = hiddenSet.has(ad.id);
                    const title = ad.campaignName || ad.name;
                    const isWa = ad.goalBucket === 'whatsapp';
                    const isVid = ad.goalBucket === 'video';
                    const showWaSection = isWa || ad.waConversations !== null;
                    const showVideoSection =
                      isVid || ad.thruplay !== null || ad.video3sViews !== null;

                    const retentionBase = ad.video3sViews || ad.impressions || 0;
                    const retentionSteps = [
                      { label: '25%', val: ad.videoP25 },
                      { label: '50%', val: ad.videoP50 },
                      { label: '75%', val: ad.videoP75 },
                      { label: '100%', val: ad.videoP100 },
                    ];

                    return (
                      <div
                        key={ad.id}
                        className={`bg-zinc-900/80 border rounded-2xl overflow-hidden ${
                          isHidden
                            ? 'border-zinc-800/60 opacity-75'
                            : isWa
                            ? 'border-zinc-800 border-l-[3px] border-l-emerald-500'
                            : isVid
                            ? 'border-zinc-800 border-l-[3px] border-l-sky-500'
                            : 'border-zinc-800'
                        }`}
                      >
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => setExpandedId(prev => (prev === ad.id ? null : ad.id))}
                          onKeyDown={e => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setExpandedId(prev => (prev === ad.id ? null : ad.id));
                            }
                          }}
                          className="w-full px-3.5 py-3 flex flex-col gap-2.5 text-left cursor-pointer hover:bg-zinc-900 transition-colors"
                        >
                          {/* Row 1: Campaign Title + Goal Tag + Status + Hide + Chevron */}
                          <div className="flex items-start justify-between gap-2 min-w-0">
                            <div className="flex flex-col gap-1 min-w-0 flex-1">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className={`w-2 h-2 rounded-full shrink-0 ${statusMeta.dotClass}`} />
                                <span className="text-sm sm:text-[15px] font-bold text-white whitespace-nowrap truncate">
                                  {title}
                                </span>
                              </div>
                              <div className="pl-4 flex items-center gap-1.5 text-[11px] text-zinc-400 min-w-0">
                                <span
                                  className={`px-1.5 py-0.2 rounded text-[9px] font-bold shrink-0 whitespace-nowrap ${
                                    isWa
                                      ? 'bg-emerald-500/15 text-emerald-300'
                                      : isVid
                                      ? 'bg-sky-500/15 text-sky-300'
                                      : 'bg-zinc-800 text-zinc-300'
                                  }`}
                                >
                                  {isWa ? 'WhatsApp' : isVid ? 'ThruPlay' : formatOptimizationGoal(ad.optimizationGoal)}
                                </span>
                                {ad.adsetName && (
                                  <span className="truncate whitespace-nowrap">{ad.adsetName}</span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0 pt-0.5">
                              <span className={`text-[10px] font-bold whitespace-nowrap ${statusMeta.textClass}`}>
                                {statusMeta.label}
                              </span>
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  toggleHideAd(ad.id);
                                }}
                                title={isHidden ? '取消隐藏' : '隐藏此广告'}
                                className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                                  isHidden
                                    ? 'bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
                                    : 'text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800'
                                }`}
                              >
                                {isHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                              </button>
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5 text-zinc-500" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5 text-zinc-500" />
                              )}
                            </div>
                          </div>

                          {/* Row 2: 3 Spacious Primary Columns */}
                          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-zinc-800/70">
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <MetricLabel en="Spend" zh="花费" />
                              <span className="text-xs sm:text-sm font-black text-gold tabular-nums whitespace-nowrap truncate">
                                {fmtMoney(ad.spend, currency)}
                              </span>
                            </div>

                            {isWa ? (
                              <>
                                <div className="flex flex-col gap-0.5 min-w-0">
                                  <MetricLabel en="WA Conv" zh="对话" />
                                  <span className="text-xs sm:text-sm font-black text-emerald-400 tabular-nums whitespace-nowrap truncate">
                                    {fmtInt(ad.waConversations)}
                                  </span>
                                </div>
                                <div className="flex flex-col gap-0.5 min-w-0 text-right">
                                  <MetricLabel en="Cost/Conv" zh="单次成本" alignRight />
                                  <span className="text-xs sm:text-sm font-bold text-zinc-100 tabular-nums whitespace-nowrap truncate">
                                    {fmtMoney(ad.costPerWaConversation, currency)}
                                  </span>
                                </div>
                              </>
                            ) : isVid ? (
                              <>
                                <div className="flex flex-col gap-0.5 min-w-0">
                                  <MetricLabel en="ThruPlay" zh="播放" />
                                  <span className="text-xs sm:text-sm font-black text-sky-400 tabular-nums whitespace-nowrap truncate">
                                    {fmtInt(ad.thruplay)}
                                  </span>
                                </div>
                                <div className="flex flex-col gap-0.5 min-w-0 text-right">
                                  <MetricLabel en="Cost/TP" zh="单次成本" alignRight />
                                  <span className="text-xs sm:text-sm font-bold text-zinc-100 tabular-nums whitespace-nowrap truncate">
                                    {fmtMoney(ad.costPerThruplay, currency)}
                                  </span>
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="flex flex-col gap-0.5 min-w-0">
                                  <MetricLabel en="Clicks" zh="点击" />
                                  <span className="text-xs sm:text-sm font-black text-zinc-100 tabular-nums whitespace-nowrap truncate">
                                    {fmtInt(ad.clicks)}
                                  </span>
                                </div>
                                <div className="flex flex-col gap-0.5 min-w-0 text-right">
                                  <span className="text-[11px] font-bold text-zinc-300 leading-none">CTR</span>
                                  <span className="text-xs sm:text-sm font-bold text-zinc-100 tabular-nums whitespace-nowrap truncate">
                                    {fmtPct(ad.ctr)}
                                  </span>
                                </div>
                              </>
                            )}
                          </div>
                        </div>

                        {/* EXPANDED DETAILS */}
                        {isExpanded && (
                          <div className="px-3.5 pb-3.5 pt-3 border-t border-zinc-800/70 bg-zinc-950/60 flex flex-col gap-3">
                            {/* Section A: Delivery */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                              <div className="flex flex-col gap-0.5 min-w-0">
                                <MetricLabel en="Reach" zh="覆盖" />
                                <span className="text-xs font-bold text-zinc-200 tabular-nums whitespace-nowrap">
                                  {fmtInt(ad.reach)}
                                </span>
                              </div>
                              <div className="flex flex-col gap-0.5 min-w-0">
                                <MetricLabel en="Freq." zh="频次" />
                                <span className="text-xs font-bold text-zinc-200 tabular-nums whitespace-nowrap">
                                  {fmtDec(ad.frequency)}
                                </span>
                              </div>
                              <div className="flex flex-col gap-0.5 min-w-0">
                                <MetricLabel en="Impr." zh="曝光" />
                                <span className="text-xs font-bold text-zinc-200 tabular-nums whitespace-nowrap">
                                  {fmtInt(ad.impressions)}
                                </span>
                              </div>
                              <div className="flex flex-col gap-0.5 min-w-0">
                                <MetricLabel en="Budget" zh="日预算" />
                                <span className="text-xs font-bold text-zinc-200 tabular-nums whitespace-nowrap">
                                  {ad.dailyBudget !== null
                                    ? `${fmtMoney(ad.dailyBudget, currency)}${ad.budgetSource === 'campaign' ? ' CBO' : ''}`
                                    : NO_DATA}
                                </span>
                              </div>
                              <div className="flex flex-col gap-0.5 min-w-0">
                                <MetricLabel en="Clicks" zh="点击" />
                                <span className="text-xs font-bold text-zinc-200 tabular-nums whitespace-nowrap">
                                  {fmtInt(ad.clicks)}
                                </span>
                              </div>
                              <div className="flex flex-col gap-0.5 min-w-0">
                                <MetricLabel en="Link" zh="链接点击" />
                                <span className="text-xs font-bold text-zinc-200 tabular-nums whitespace-nowrap">
                                  {fmtInt(ad.linkClicks)}
                                </span>
                              </div>
                              <div className="flex flex-col gap-0.5 min-w-0">
                                <span className="text-[11px] font-bold text-zinc-300 leading-none">CPM / CPC</span>
                                <span className="text-xs font-bold text-zinc-200 tabular-nums whitespace-nowrap truncate">
                                  {fmtMoney(ad.cpm, currency)} / {fmtMoney(ad.cpc, currency)}
                                </span>
                              </div>
                              <div className="flex flex-col gap-0.5 min-w-0">
                                <span className="text-[11px] font-bold text-zinc-300 leading-none">CTR</span>
                                <span className="text-xs font-bold text-zinc-200 tabular-nums whitespace-nowrap">
                                  {fmtPct(ad.ctr)}
                                </span>
                              </div>
                            </div>

                            {/* Section B: WhatsApp Funnel */}
                            {showWaSection && (
                              <div className="pt-2.5 border-t border-zinc-800/70 flex flex-col gap-2">
                                <span className="text-[11px] font-bold text-emerald-400">WhatsApp 转化</span>
                                <div className="grid grid-cols-3 gap-2">
                                  <div className="flex flex-col gap-0.5 min-w-0">
                                    <MetricLabel en="Conv." zh="对话数" />
                                    <span className="text-xs font-bold text-emerald-400 tabular-nums whitespace-nowrap">
                                      {fmtInt(ad.waConversations)}
                                    </span>
                                  </div>
                                  <div className="flex flex-col gap-0.5 min-w-0">
                                    <MetricLabel en="Cost/Conv" zh="单次成本" />
                                    <span className="text-xs font-bold text-zinc-200 tabular-nums whitespace-nowrap">
                                      {fmtMoney(ad.costPerWaConversation, currency)}
                                    </span>
                                  </div>
                                  <div className="flex flex-col gap-0.5 min-w-0 text-right">
                                    <MetricLabel en="Rate" zh="对话÷链接" alignRight />
                                    <span className="text-xs font-bold text-zinc-200 tabular-nums whitespace-nowrap">
                                      {fmtPct(ad.waConvRate)}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Section C: Video Retention */}
                            {showVideoSection && (
                              <div className="pt-2.5 border-t border-zinc-800/70 flex flex-col gap-2.5">
                                <span className="text-[11px] font-bold text-sky-400">视频观看与完播</span>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                  <div className="flex flex-col gap-0.5 min-w-0">
                                    <MetricLabel en="ThruPlay" zh="播放" />
                                    <span className="text-xs font-bold text-sky-400 tabular-nums whitespace-nowrap">
                                      {fmtInt(ad.thruplay)}
                                    </span>
                                  </div>
                                  <div className="flex flex-col gap-0.5 min-w-0">
                                    <MetricLabel en="Cost/TP" zh="单次成本" />
                                    <span className="text-xs font-bold text-zinc-200 tabular-nums whitespace-nowrap">
                                      {fmtMoney(ad.costPerThruplay, currency)}
                                    </span>
                                  </div>
                                  <div className="flex flex-col gap-0.5 min-w-0">
                                    <MetricLabel en="TP Rate" zh="÷曝光" />
                                    <span className="text-xs font-bold text-zinc-200 tabular-nums whitespace-nowrap">
                                      {fmtPct(ad.thruplayRate)}
                                    </span>
                                  </div>
                                  <div className="flex flex-col gap-0.5 min-w-0">
                                    <MetricLabel en="3s Views" zh="3秒播放" />
                                    <span className="text-xs font-bold text-zinc-200 tabular-nums whitespace-nowrap">
                                      {fmtInt(ad.video3sViews)}
                                    </span>
                                  </div>
                                </div>

                                <div className="grid grid-cols-4 gap-2">
                                  {retentionSteps.map(step => {
                                    const widthPct =
                                      step.val !== null && retentionBase > 0
                                        ? Math.min(100, Math.round((step.val / retentionBase) * 100))
                                        : 0;
                                    return (
                                      <div key={step.label} className="flex flex-col gap-1 min-w-0">
                                        <div className="flex items-center justify-between text-[10px]">
                                          <span className="font-bold text-zinc-400">{step.label}</span>
                                          <span className="font-mono text-zinc-200 tabular-nums truncate">
                                            {fmtInt(step.val)}
                                          </span>
                                        </div>
                                        <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                                          <div
                                            className="h-full bg-sky-400 rounded-full"
                                            style={{ width: `${widthPct}%` }}
                                          />
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Ad name & Optimization Goal meta line */}
                            <div className="pt-2 border-t border-zinc-800/60 flex items-center justify-between gap-2 text-[11px] text-zinc-500 min-w-0">
                              <span className="truncate whitespace-nowrap">Ad: {ad.name}</span>
                              <span className="font-mono whitespace-nowrap shrink-0">
                                {formatOptimizationGoal(ad.optimizationGoal)}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ===================== TAB 3: DAILY TREND ===================== */}
          {activeTab === 'trend' && (
            <div className="flex flex-col gap-3">
              {/* Metric Switcher */}
              <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 p-1 rounded-xl overflow-x-auto no-scrollbar">
                {(
                  [
                    { key: 'spend', label: 'Spend 花费' },
                    { key: 'waConversations', label: 'WA 对话' },
                    { key: 'thruplay', label: 'ThruPlay' },
                    { key: 'clicks', label: 'Clicks 点击' },
                    { key: 'impressions', label: 'Impr. 曝光' },
                  ] as const
                ).map(m => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => {
                      setTrendMetric(m.key);
                      setSelectedDayIdx(null);
                    }}
                    className={`flex-1 min-w-[68px] py-1.5 px-2 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                      trendMetric === m.key
                        ? 'bg-zinc-100 text-zinc-950'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {/* Clean SVG Bar Chart */}
              <div className="bg-zinc-900/75 border border-zinc-800 rounded-2xl p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3 text-xs min-w-0">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="font-bold text-white whitespace-nowrap">每日趋势</span>
                    <span className="text-[10px] font-mono text-zinc-500 whitespace-nowrap truncate">
                      {startDate === endDate ? startDate : `${startDate} ~ ${endDate}`}
                    </span>
                  </div>
                  {selectedDayIdx !== null && daily[selectedDayIdx] && (
                    <span className="px-2.5 py-1 rounded-lg bg-zinc-800/90 border border-zinc-700/80 font-mono text-[11px] font-bold text-gold tabular-nums whitespace-nowrap shrink-0">
                      {formatShortDate(daily[selectedDayIdx].date)}: {formatTrendVal(daily[selectedDayIdx][trendMetric])}
                    </span>
                  )}
                </div>

                {daily.length === 0 ? (
                  <div className="py-12 text-center text-xs text-zinc-500">{NO_DATA}</div>
                ) : (
                  <div className="w-full overflow-x-auto no-scrollbar">
                    <div
                      className="flex items-end gap-1.5 h-44 pt-4 pb-1"
                      style={{ minWidth: `${Math.max(daily.length * 26, 280)}px` }}
                    >
                      {daily.map((d, idx) => {
                        const v = d[trendMetric];
                        const hPct =
                          v !== null && trendChart.maxVal > 0
                            ? Math.max(4, Math.round((v / trendChart.maxVal) * 100))
                            : 0;
                        const active = selectedDayIdx === idx;
                        return (
                          <button
                            key={d.date}
                            type="button"
                            onClick={() => setSelectedDayIdx(idx === selectedDayIdx ? null : idx)}
                            className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 cursor-pointer group min-w-[18px]"
                            title={`${d.date}: ${formatTrendVal(v)}`}
                          >
                            <div className="w-full flex-1 flex items-end justify-center">
                              {v !== null ? (
                                <div
                                  className="w-full max-w-[26px] rounded-t-md transition-opacity"
                                  style={{
                                    height: `${hPct}%`,
                                    backgroundColor: trendChart.barColor,
                                    opacity: selectedDayIdx === null || active ? 0.92 : 0.35,
                                  }}
                                />
                              ) : (
                                <div className="w-full max-w-[26px] h-[2px] bg-zinc-800 rounded-full" />
                              )}
                            </div>
                            <span
                              className={`text-[9px] font-mono tabular-nums whitespace-nowrap ${
                                active ? 'text-white font-bold' : 'text-zinc-500'
                              }`}
                            >
                              {formatShortDate(d.date)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Compact Daily Table */}
              {daily.length > 0 && (
                <div className="bg-zinc-900/75 border border-zinc-800 rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-zinc-900 border-b border-zinc-800 text-zinc-400">
                          <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">Date</th>
                          <th className="py-2.5 px-2.5 text-right font-bold whitespace-nowrap">Spend</th>
                          <th className="py-2.5 px-2.5 text-right font-bold whitespace-nowrap">WA</th>
                          <th className="py-2.5 px-2.5 text-right font-bold whitespace-nowrap">ThruPlay</th>
                          <th className="py-2.5 px-2.5 text-right font-bold whitespace-nowrap">Clicks</th>
                          <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">Impr.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/60 tabular-nums">
                        {[...daily].reverse().map(d => (
                          <tr key={d.date} className="hover:bg-zinc-800/30">
                            <td className="py-2 px-3 font-mono text-zinc-300 whitespace-nowrap">{d.date}</td>
                            <td className="py-2 px-2.5 text-right font-bold text-gold whitespace-nowrap">{fmtMoney(d.spend, currency)}</td>
                            <td className="py-2 px-2.5 text-right font-bold text-emerald-400 whitespace-nowrap">{fmtInt(d.waConversations)}</td>
                            <td className="py-2 px-2.5 text-right font-bold text-sky-400 whitespace-nowrap">{fmtInt(d.thruplay)}</td>
                            <td className="py-2 px-2.5 text-right text-zinc-200 whitespace-nowrap">{fmtInt(d.clicks)}</td>
                            <td className="py-2 px-3 text-right text-zinc-400 whitespace-nowrap">{fmtInt(d.impressions)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ===================== TAB 4: PLACEMENTS ===================== */}
          {activeTab === 'placements' && (
            <div className="bg-zinc-900/75 border border-zinc-800 rounded-2xl overflow-hidden divide-y divide-zinc-800/70">
              {placements.length === 0 ? (
                <div className="py-12 text-center text-xs text-zinc-500">{NO_DATA}</div>
              ) : (
                placements.map((p, idx) => {
                  const spendBarPct =
                    p.spend !== null && maxPlacementSpend > 0
                      ? Math.max(2, Math.round((p.spend / maxPlacementSpend) * 100))
                      : 0;
                  return (
                    <div key={`${p.publisherPlatform}-${p.platformPosition}-${idx}`} className="px-4 py-3 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <span className="text-xs sm:text-sm font-bold text-white whitespace-nowrap truncate">
                          {formatPlatformLabel(p.publisherPlatform, p.platformPosition)}
                        </span>
                        <span className="text-xs sm:text-sm font-black text-gold tabular-nums whitespace-nowrap shrink-0">
                          {fmtMoney(p.spend, currency)}
                        </span>
                      </div>

                      <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gold/80 rounded-full"
                          style={{ width: `${spendBarPct}%` }}
                        />
                      </div>

                      <div className="grid grid-cols-4 gap-2 text-xs tabular-nums">
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <MetricLabel en="WA Conv" zh="对话" />
                          <span className="font-bold text-emerald-400 whitespace-nowrap truncate">
                            {fmtInt(p.waConversations)}
                          </span>
                        </div>
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <MetricLabel en="ThruPlay" zh="播放" />
                          <span className="font-bold text-sky-400 whitespace-nowrap truncate">
                            {fmtInt(p.thruplay)}
                          </span>
                        </div>
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <MetricLabel en="Clicks" zh="点击" />
                          <span className="font-semibold text-zinc-200 whitespace-nowrap truncate">
                            {fmtInt(p.clicks)}
                          </span>
                        </div>
                        <div className="flex flex-col gap-0.5 min-w-0 text-right">
                          <MetricLabel en="Impr." zh="曝光" alignRight />
                          <span className="font-semibold text-zinc-400 whitespace-nowrap truncate">
                            {fmtInt(p.impressions)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
