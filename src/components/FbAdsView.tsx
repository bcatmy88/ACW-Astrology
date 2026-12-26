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
  Lock,
  LogOut,
  BadgeDollarSign,
} from 'lucide-react';
import type { AccountingEntry, AppLanguage } from '../types';
import {
  DAILY_SALES_TARGET,
  computeDealsStats,
  saveCachedCampaigns,
} from '../lib/adsAccounting';
import LanguageToggle from './LanguageToggle';

type ViewTab = 'overview' | 'ads' | 'trend' | 'placements' | 'deals';
type AdFilter = 'all' | 'whatsapp' | 'video' | 'active' | 'paused';
type TrendMetricKey = 'spend' | 'waConversations' | 'thruplay' | 'clicks' | 'impressions';

type AuthState = 'checking' | 'setup_required' | 'login_required' | 'authenticated' | 'error';
type DatePresetKey = 'today' | 'yesterday' | 'week' | 'month' | 'max';

const AdsLangContext = React.createContext<AppLanguage>('zh');
const HIDDEN_STORAGE_KEY = 'fb_ads_hidden_ids';
const SESSION_TOKEN_KEY = 'fb_ads_session_token';
const HOSTED_API_ORIGIN = 'https://acwdestiny.ai.studio';
const NO_DATA = '无数据';

function readStoredSessionToken(): string | null {
  try {
    return (
      localStorage.getItem(SESSION_TOKEN_KEY) ||
      sessionStorage.getItem(SESSION_TOKEN_KEY) ||
      null
    );
  } catch {
    return null;
  }
}

function saveSessionToken(token: string, rememberMe: boolean) {
  try {
    localStorage.removeItem(SESSION_TOKEN_KEY);
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
    if (rememberMe) {
      localStorage.setItem(SESSION_TOKEN_KEY, token);
    } else {
      sessionStorage.setItem(SESSION_TOKEN_KEY, token);
    }
  } catch {
    // Ignore storage errors
  }
}

function clearStoredSessionToken() {
  try {
    localStorage.removeItem(SESSION_TOKEN_KEY);
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // Ignore storage errors
  }
}

function getApiBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  const { protocol, hostname, port } = window.location;
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  const isCapacitorNative =
    typeof cap?.isNativePlatform === 'function' && cap.isNativePlatform();
  const isApkOrigin =
    isCapacitorNative ||
    protocol === 'capacitor:' ||
    protocol === 'file:' ||
    protocol === 'ionic:' ||
    hostname === 'appassets.androidplatform.net' ||
    (hostname === 'localhost' && !port);
  return isApkOrigin ? HOSTED_API_ORIGIN : '';
}

async function safeParseJson(res: Response): Promise<{ ok: boolean; data?: any; code?: 'NO_BACKEND' | 'INVALID_RESPONSE' }> {
  const contentType = res.headers.get('content-type') || '';
  const rawText = await res.text();
  if (!rawText || !contentType.toLowerCase().includes('application/json')) {
    return { ok: false, code: 'NO_BACKEND' };
  }
  try {
    return { ok: true, data: JSON.parse(rawText) };
  } catch {
    return { ok: false, code: 'INVALID_RESPONSE' };
  }
}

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
  accountingEntries?: AccountingEntry[];
}

function toLocalDateStr(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDatePresetRange(preset: DatePresetKey): { since: string; until: string } {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (preset === 'today') {
    const s = toLocalDateStr(today);
    return { since: s, until: s };
  }
  if (preset === 'yesterday') {
    const y = new Date(today);
    y.setDate(y.getDate() - 1);
    const s = toLocalDateStr(y);
    return { since: s, until: s };
  }
  if (preset === 'week') {
    const start = new Date(today);
    start.setDate(start.getDate() - 6);
    return { since: toLocalDateStr(start), until: toLocalDateStr(today) };
  }
  if (preset === 'month' || preset === 'max') {
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    return { since: toLocalDateStr(monthStart), until: toLocalDateStr(today) };
  }
  const s = toLocalDateStr(today);
  return { since: s, until: s };
}

function getDefaultDateRange(): { since: string; until: string } {
  return getDatePresetRange('today');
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
  const lang = React.useContext(AdsLangContext);
  const primary = lang === 'zh' ? zh : en;
  const secondary = lang === 'zh' ? en : zh;
  return (
    <span
      className={`inline-flex items-baseline gap-1 whitespace-nowrap min-w-0 ${
        alignRight ? 'justify-end' : ''
      }`}
    >
      <span className="text-[11px] font-bold text-zinc-300 leading-none">{primary}</span>
      <span className="text-[9px] font-normal text-zinc-500 leading-none">{secondary}</span>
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
  accountingEntries = [],
}: FbAdsViewProps) {
  const defaultRange = useMemo(() => getDefaultDateRange(), []);
  const [activeTab, setActiveTab] = useState<ViewTab>('overview');
  const [startDate, setStartDate] = useState<string>(defaultRange.since);
  const [endDate, setEndDate] = useState<string>(defaultRange.until);
  const [isMaxRange, setIsMaxRange] = useState(false);
  const [maxDisplayRange, setMaxDisplayRange] = useState<{ since: string; until: string } | null>(null);
  const [adFilter, setAdFilter] = useState<AdFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [hiddenIds, setHiddenIds] = useState<string[]>(() => loadHiddenIds());
  const [showHidden, setShowHidden] = useState(false);
  const [trendMetric, setTrendMetric] = useState<TrendMetricKey>('spend');
  const [selectedDayIdx, setSelectedDayIdx] = useState<number | null>(null);
  const [selectedDealDayIdx, setSelectedDealDayIdx] = useState<number | null>(null);
  const [copiedAi, setCopiedAi] = useState(false);

  const apiBaseUrl = useMemo(() => getApiBaseUrl(), []);
  const [authState, setAuthState] = useState<AuthState>('checking');
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [signOutMenuOpen, setSignOutMenuOpen] = useState(false);
  const signOutMenuRef = React.useRef<HTMLDivElement | null>(null);

  const [loading, setLoading] = useState(false);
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

  useEffect(() => {
    if (!signOutMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (signOutMenuRef.current && !signOutMenuRef.current.contains(e.target as Node)) {
        setSignOutMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSignOutMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [signOutMenuOpen]);

  const checkAuthStatus = useCallback(async () => {
    setAuthState('checking');
    setAuthError(null);
    const savedToken = readStoredSessionToken();
    try {
      const res = await fetch(`${apiBaseUrl}/api/auth/status`, {
        headers: savedToken ? { Authorization: `Bearer ${savedToken}` } : undefined,
        cache: 'no-store',
      });
      const parsed = await safeParseJson(res);
      if (!parsed.ok) {
        throw new Error(parsed.code || 'INVALID_RESPONSE');
      }
      if (!res.ok || !parsed.data?.ok) {
        throw new Error(parsed.data?.error || 'LOAD_FAILED');
      }
      if (parsed.data.mode === 'setup_required') {
        clearStoredSessionToken();
        setAuthToken(null);
        setAuthState('setup_required');
      } else if (parsed.data.authenticated && savedToken) {
        setAuthToken(savedToken);
        setAuthState('authenticated');
      } else {
        if (savedToken) clearStoredSessionToken();
        setAuthToken(null);
        setAuthState('login_required');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'NETWORK_ERROR');
      setAuthState('error');
    }
  }, [apiBaseUrl]);

  useEffect(() => {
    checkAuthStatus();
  }, [checkAuthStatus]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authSubmitting) return;
    setAuthError(null);

    const isSetup = authState === 'setup_required';
    if (isSetup) {
      if (passwordInput.length < 8) {
        setAuthError(lang === 'zh' ? '密码至少需要 8 位字符' : 'Password must be at least 8 characters');
        return;
      }
      if (passwordInput !== confirmPasswordInput) {
        setAuthError(lang === 'zh' ? '两次输入的密码不一致' : 'Passwords do not match');
        return;
      }
    } else if (!passwordInput) {
      setAuthError(lang === 'zh' ? '请输入密码' : 'Please enter your password');
      return;
    }

    setAuthSubmitting(true);
    try {
      const endpoint = isSetup ? '/api/auth/setup' : '/api/auth/login';
      const res = await fetch(`${apiBaseUrl}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput, rememberMe }),
        cache: 'no-store',
      });
      const parsed = await safeParseJson(res);
      if (!parsed.ok) {
        throw new Error(parsed.code || 'INVALID_RESPONSE');
      }
      if (!res.ok || !parsed.data?.ok || typeof parsed.data?.token !== 'string') {
        if (parsed.data?.mode === 'setup_required') {
          setAuthState('setup_required');
        }
        throw new Error(parsed.data?.error || 'LOAD_FAILED');
      }

      saveSessionToken(parsed.data.token, rememberMe);
      setAuthToken(parsed.data.token);
      setPasswordInput('');
      setConfirmPasswordInput('');
      setShowPassword(false);
      setAuthState('authenticated');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'NETWORK_ERROR');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const resetLocalSessionState = () => {
    clearStoredSessionToken();
    setSignOutMenuOpen(false);
    setAuthToken(null);
    setAccount(null);
    setAccounts([]);
    setSummary(null);
    setComparison7d(null);
    setAudience2027([]);
    setAds([]);
    setPlacements([]);
    setDaily([]);
    setError(null);
    setAuthError(null);
    setAuthState('login_required');
  };

  const handleLogout = async () => {
    const currentToken = authToken || readStoredSessionToken();
    resetLocalSessionState();
    if (currentToken) {
      try {
        await fetch(`${apiBaseUrl}/api/auth/logout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${currentToken}` },
          cache: 'no-store',
        });
      } catch {
        // Ignore network errors on logout
      }
    }
  };

  const handleLogoutAll = async () => {
    const currentToken = authToken || readStoredSessionToken();
    setSignOutMenuOpen(false);
    if (currentToken) {
      try {
        const res = await fetch(`${apiBaseUrl}/api/auth/logout-all`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${currentToken}` },
          cache: 'no-store',
        });
        resetLocalSessionState();
        if (!res.ok) {
          setAuthError(
            lang === 'zh' ? '退出所有设备请求失败，请重试' : 'Failed to sign out all devices'
          );
        }
        return;
      } catch {
        resetLocalSessionState();
        setAuthError(
          lang === 'zh' ? '网络错误，仅已退出当前设备' : 'Network error. Signed out of this device only.'
        );
        return;
      }
    }
    resetLocalSessionState();
  };

  const fetchAds = useCallback(
    async (since: string, until: string, acctId?: string, useMax = false) => {
      if (!authToken) return;
      if (!useMax && (!since || !until)) return;
      if (!useMax && since > until) {
        setError('开始日期不能晚于结束日期');
        return;
      }
      setLoading(true);
      setError(null);
      setSelectedDayIdx(null);
      try {
        const qs = new URLSearchParams(
          useMax ? { date_preset: 'maximum' } : { since, until }
        );
        if (acctId) qs.set('account_id', acctId);
        const res = await fetch(`${apiBaseUrl}/api/fb-ads?${qs.toString()}`, {
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
          cache: 'no-store',
        });
        const parsed = await safeParseJson(res);
        if (!parsed.ok) {
          throw new Error(parsed.code || 'INVALID_RESPONSE');
        }
        const data = parsed.data as FbAdsApiResponse & { authRequired?: boolean };

        if (res.status === 401 || data.authRequired) {
          clearStoredSessionToken();
          setAuthToken(null);
          setAuthState('login_required');
          setAuthError(lang === 'zh' ? '登录已过期，请重新登录' : 'Session expired. Please sign in again.');
          return;
        }

        if (!res.ok || !data.ok) {
          if (data.configured === false) setConfigured(false);
          throw new Error(data.error || 'LOAD_FAILED');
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
          const loadedAds = Array.isArray(data.ads) ? data.ads : [];
          setAds(loadedAds);
          saveCachedCampaigns(
            loadedAds
              .filter(a => a.campaignId && a.campaignName)
              .map(a => ({ id: a.campaignId, name: a.campaignName }))
          );
          setPlacements(Array.isArray(data.placements) ? data.placements : []);
          setDaily(Array.isArray(data.daily) ? data.daily : []);
          if (useMax && data.since && data.until) {
            setMaxDisplayRange({ since: data.since, until: data.until });
          }
          if (data.error) setError(data.error);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : '网络错误');
      } finally {
        setLoading(false);
      }
    },
    [apiBaseUrl, authToken, lang]
  );

  useEffect(() => {
    if (authState === 'authenticated' && authToken) {
      fetchAds(startDate, endDate, selectedAccountId || undefined, isMaxRange);
    }
  }, [authState, authToken, startDate, endDate, selectedAccountId, isMaxRange, fetchAds]);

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
    const reportSince = isMaxRange ? (maxDisplayRange?.since || startDate) : startDate;
    const reportUntil = isMaxRange ? (maxDisplayRange?.until || endDate) : endDate;
    const lines: string[] = [];
    lines.push(`# FB 广告分析数据`);
    lines.push(`日期范围: ${reportSince} 至 ${reportUntil}`);
    lines.push(`广告账户: ${account?.name || NO_DATA} (${account?.id || NO_DATA}) | 币种: ${currency}`);
    lines.push(`注: Reach 与 Frequency 直接取自 API 所选区间查询，未按日相加；API 未返回字段统一标注「${NO_DATA}」。不同 optimization_goal 的成效已分开列示，未相加。`);
    lines.push('');

    lines.push(`## 一、账户总览 (${reportSince} ~ ${reportUntil})`);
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
    lines.push('');

    // Privacy-safe aggregate deals data (strictly NO client names, phones, or birth info)
    lines.push(`## 七、成交数据（关联记账 · 仅统计汇总，不含客户个资）`);
    lines.push(`注: 仅来源为「FB 广告」的营业收入计入广告成交；全部来源总销售额已分开列示。`);
    lines.push(`- 广告成交人数 (去重): ${dealsStats.fbCustomerCount}`);
    lines.push(`- 广告成交单数: ${dealsStats.fbOrderCount}`);
    lines.push(`- 广告销售额: ${fmtMoney(dealsStats.fbSales, currency)}`);
    lines.push(`- 平均每单 (广告销售额÷广告单数): ${fmtMoney(dealsStats.avgOrderValue, currency)}`);
    lines.push(`- 成交率 (成交人数÷WA对话): ${fmtPct(dealsStats.convRate)}`);
    lines.push(`- 每个付款客户成本 (全部广告花费÷成交人数): ${fmtMoney(dealsStats.costPerBuyer, currency)}`);
    lines.push(`- 广告后利润 (广告销售额−全部广告花费): ${fmtMoney(dealsStats.profitAfterAds, currency)}`);
    lines.push(`- 销售额÷广告费: ${dealsStats.roas !== null ? `${dealsStats.roas.toFixed(2)}x` : NO_DATA}`);
    lines.push('');
    lines.push(`### 每日广告销售额 (目标 RM${DAILY_SALES_TARGET})`);
    if (dealsStats.dailySales.length === 0) {
      lines.push(`${NO_DATA}`);
    } else {
      lines.push(`| 日期 | 广告销售额 | 单数 | 达标(RM${DAILY_SALES_TARGET}) |`);
      lines.push(`| --- | --- | --- | --- |`);
      for (const ds of dealsStats.dailySales) {
        lines.push(`| ${ds.date} | ${fmtMoney(ds.fbSales, currency)} | ${ds.fbOrders} | ${ds.fbSales >= DAILY_SALES_TARGET ? '达标' : '未达标'} |`);
      }
    }
    lines.push('');
    lines.push(`### 全部来源总销售额（与广告销售额分开）`);
    lines.push(`- 全部来源总单数: ${dealsStats.allOrderCount}`);
    lines.push(`- 全部来源总销售额: ${fmtMoney(dealsStats.allSales, currency)}`);
    if (dealsStats.sourceBreakdown.length > 0) {
      lines.push(`| 来源 | 单数 | 金额 |`);
      lines.push(`| --- | --- | --- |`);
      for (const src of dealsStats.sourceBreakdown) {
        lines.push(`| ${src.labelZh} | ${src.count} | ${fmtMoney(src.amount, currency)} |`);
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

  const displayStartDate = isMaxRange ? (maxDisplayRange?.since || startDate) : startDate;
  const displayEndDate = isMaxRange ? (maxDisplayRange?.until || endDate) : endDate;

  const dealsStats = useMemo(
    () =>
      computeDealsStats({
        entries: accountingEntries,
        since: isMaxRange ? '' : displayStartDate,
        until: isMaxRange ? '' : displayEndDate,
        adSpend: summary?.spend,
        waConversations: summary?.waConversations,
        apiDailyDates: daily.map(d => d.date),
      }),
    [accountingEntries, isMaxRange, displayStartDate, displayEndDate, summary?.spend, summary?.waConversations, daily]
  );

  const dealChartMax = useMemo(() => {
    let m = DAILY_SALES_TARGET;
    for (const d of dealsStats.dailySales) {
      if (d.fbSales > m) m = d.fbSales;
    }
    return m * 1.12;
  }, [dealsStats.dailySales]);

  const dealTargetLinePct = Math.round((DAILY_SALES_TARGET / dealChartMax) * 100);

  const activeDatePreset = useMemo<DatePresetKey | null>(() => {
    if (isMaxRange) return 'max';
    const keys: DatePresetKey[] = ['today', 'yesterday', 'week', 'month'];
    for (const key of keys) {
      const r = getDatePresetRange(key);
      if (startDate === r.since && endDate === r.until) return key;
    }
    return null;
  }, [startDate, endDate, isMaxRange]);

  return (
    <AdsLangContext.Provider value={lang}>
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
          {authState === 'authenticated' && configured && !loading && !error && (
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
          {authState === 'authenticated' && (
            <>
              <button
                type="button"
                onClick={() => fetchAds(startDate, endDate, selectedAccountId || undefined, isMaxRange)}
                disabled={loading}
                className="w-9 h-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer disabled:opacity-60"
                title="刷新"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-gold ${loading ? 'animate-spin' : ''}`} />
              </button>
              <div className="relative" ref={signOutMenuRef}>
                <button
                  type="button"
                  onClick={() => setSignOutMenuOpen(prev => !prev)}
                  className={`w-9 h-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 border flex items-center justify-center cursor-pointer transition-colors ${
                    signOutMenuOpen
                      ? 'border-rose-500/50 text-rose-300'
                      : 'border-zinc-800 text-zinc-400 hover:text-rose-300'
                  }`}
                  title={lang === 'zh' ? '退出登录' : 'Sign out'}
                  aria-label={lang === 'zh' ? '退出登录菜单' : 'Sign out menu'}
                  aria-expanded={signOutMenuOpen}
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
                {signOutMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-48 rounded-xl bg-zinc-900 border border-zinc-800 shadow-2xl p-1.5 z-50 flex flex-col gap-1">
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full px-3 py-2 rounded-lg text-left text-xs font-bold text-zinc-200 hover:bg-zinc-800 hover:text-white flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <LogOut className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                      <span>{lang === 'zh' ? '退出登录' : 'Sign out'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleLogoutAll}
                      className="w-full px-3 py-2 rounded-lg text-left text-xs font-bold text-rose-300 hover:bg-rose-500/15 flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <Lock className="w-3.5 h-3.5 shrink-0 text-rose-400" />
                      <span>{lang === 'zh' ? '退出所有设备' : 'Sign out all devices'}</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
          {onToggleLang && <LanguageToggle lang={lang} onToggle={onToggleLang} />}
        </div>
      </header>

      {/* AUTH GATE: CHECKING */}
      {authState === 'checking' && (
        <div className="bg-zinc-900/40 border border-zinc-800/80 rounded-2xl py-16 flex items-center justify-center gap-2 text-xs text-zinc-400">
          <Loader2 className="w-4 h-4 text-gold animate-spin shrink-0" />
          <span className="whitespace-nowrap">
            {lang === 'zh' ? '验证访问权限中...' : 'Checking access...'}
          </span>
        </div>
      )}

      {/* AUTH GATE: CONNECTION ERROR */}
      {authState === 'error' && (
        <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl px-4 py-4 flex items-center justify-between gap-3">
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span className="text-xs font-bold text-rose-300 leading-relaxed break-words">
              {authError === 'NO_BACKEND'
                ? lang === 'zh'
                  ? '无法连接后端服务器，请检查网络或确认 https://acwdestiny.ai.studio 已部署'
                  : 'Cannot reach backend server. Check your connection or ensure https://acwdestiny.ai.studio is deployed.'
                : authError === 'INVALID_RESPONSE'
                ? lang === 'zh'
                  ? '服务器返回格式异常，请稍后重试'
                  : 'Invalid server response. Please try again.'
                : authError || (lang === 'zh' ? '连接失败' : 'Connection failed')}
            </span>
          </div>
          <button
            type="button"
            onClick={checkAuthStatus}
            className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-xs font-bold text-rose-200 whitespace-nowrap cursor-pointer shrink-0"
          >
            {lang === 'zh' ? '重试' : 'Retry'}
          </button>
        </div>
      )}

      {/* AUTH GATE: FIRST-RUN SETUP OR PASSWORD LOGIN */}
      {(authState === 'setup_required' || authState === 'login_required') && (
        <form
          onSubmit={handleAuthSubmit}
          className="bg-zinc-900/75 border border-zinc-800 rounded-2xl p-5 sm:p-6 flex flex-col gap-4 max-w-md mx-auto w-full mt-4"
        >
          <div className="flex flex-col items-center text-center gap-2">
            <div className="w-11 h-11 rounded-2xl bg-gold/10 border border-gold/25 flex items-center justify-center">
              <Lock className="w-5 h-5 text-gold" />
            </div>
            <h2 className="text-sm sm:text-base font-black text-white">
              {authState === 'setup_required'
                ? lang === 'zh'
                  ? '首次设置广告查看密码'
                  : 'Set Ads Access Password'
                : lang === 'zh'
                ? '输入密码查看广告数据'
                : 'Sign In to View Ads'}
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              {authState === 'setup_required'
                ? lang === 'zh'
                  ? '设置至少 8 位密码以保护广告接口，建议同时在 Secrets 中配置 ADS_ADMIN_PASSWORD'
                  : 'Create an 8+ character password to protect your Ads API. For persistence, also set ADS_ADMIN_PASSWORD in Secrets.'
                : lang === 'zh'
                ? '该接口受服务器登录保护，验证通过后才能读取广告数据'
                : 'This endpoint requires server login before returning Ads data.'}
            </p>
          </div>

          <div className="flex flex-col gap-2.5">
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={passwordInput}
                onChange={e => setPasswordInput(e.target.value)}
                placeholder={
                  authState === 'setup_required'
                    ? lang === 'zh'
                      ? '设置密码（至少 8 位）'
                      : 'New password (min 8 chars)'
                    : lang === 'zh'
                    ? '请输入密码'
                    : 'Enter password'
                }
                autoComplete={authState === 'setup_required' ? 'new-password' : 'current-password'}
                className="w-full h-11 pl-3.5 pr-10 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-gold/60"
              />
              <button
                type="button"
                onClick={() => setShowPassword(prev => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer p-1"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {authState === 'setup_required' && (
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPasswordInput}
                onChange={e => setConfirmPasswordInput(e.target.value)}
                placeholder={lang === 'zh' ? '再次确认密码' : 'Confirm password'}
                autoComplete="new-password"
                className="w-full h-11 px-3.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-gold/60"
              />
            )}

            <label className="flex items-center justify-between gap-2 pt-0.5 px-0.5 cursor-pointer select-none">
              <span className="flex items-center gap-2 text-xs font-bold text-zinc-200 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={e => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-zinc-700 bg-zinc-950 accent-[#f59e0b] cursor-pointer"
                />
                <span>{lang === 'zh' ? '记住我' : 'Remember me'}</span>
              </span>
              <span className="text-[11px] text-zinc-500 whitespace-nowrap">
                {rememberMe
                  ? lang === 'zh'
                    ? '30 天内保持登录'
                    : 'Stay signed in 30 days'
                  : lang === 'zh'
                  ? '关闭应用后退出'
                  : 'Until app closes'}
              </span>
            </label>
          </div>

          {authError && (
            <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-bold text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span className="break-words">
                {authError === 'NO_BACKEND'
                  ? lang === 'zh'
                    ? '无法连接后端服务器'
                    : 'Cannot reach backend server'
                  : authError === 'INVALID_RESPONSE'
                  ? lang === 'zh'
                    ? '服务器返回格式异常'
                    : 'Invalid server response'
                  : authError === 'LOAD_FAILED'
                  ? lang === 'zh'
                    ? '验证失败'
                    : 'Verification failed'
                  : authError}
              </span>
            </div>
          )}

          <button
            type="submit"
            disabled={authSubmitting}
            className="h-11 rounded-xl bg-gold hover:bg-amber-400 text-zinc-950 font-black text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
          >
            {authSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              {authState === 'setup_required'
                ? lang === 'zh'
                  ? '保存并进入'
                  : 'Save & Continue'
                : lang === 'zh'
                ? '登录'
                : 'Sign In'}
            </span>
          </button>
        </form>
      )}

      {/* DATE RANGE + ACCOUNT SWITCHER (AUTHENTICATED ONLY) */}
      {authState === 'authenticated' && (
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <input
            type="date"
            value={displayStartDate}
            max={displayEndDate}
            onChange={e => {
              if (e.target.value) {
                setIsMaxRange(false);
                setMaxDisplayRange(null);
                setStartDate(e.target.value);
              }
            }}
            aria-label="开始日期"
            className="w-full min-w-0 h-10 px-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-xs sm:text-sm font-mono font-bold text-white focus:outline-none focus:border-gold/60 box-border [color-scheme:dark]"
          />
          <span className="text-zinc-600 text-xs font-bold select-none">—</span>
          <input
            type="date"
            value={displayEndDate}
            min={displayStartDate}
            onChange={e => {
              if (e.target.value) {
                setIsMaxRange(false);
                setMaxDisplayRange(null);
                setEndDate(e.target.value);
              }
            }}
            aria-label="结束日期"
            className="w-full min-w-0 h-10 px-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-xs sm:text-sm font-mono font-bold text-white focus:outline-none focus:border-gold/60 box-border [color-scheme:dark]"
          />
        </div>

        {/* QUICK DATE PRESETS */}
        <div className="grid grid-cols-5 gap-1.5">
          {(
            [
              { key: 'today', zh: '今天', en: 'Today' },
              { key: 'yesterday', zh: '昨天', en: 'Yesterday' },
              { key: 'week', zh: '七天', en: 'Week' },
              { key: 'month', zh: '整月', en: 'Month' },
              { key: 'max', zh: 'Max', en: 'Max' },
            ] as const
          ).map(p => {
            const active = activeDatePreset === p.key;
            return (
              <button
                key={p.key}
                type="button"
                onClick={() => {
                  if (p.key === 'max') {
                    setIsMaxRange(true);
                  } else {
                    const range = getDatePresetRange(p.key);
                    setIsMaxRange(false);
                    setMaxDisplayRange(null);
                    setStartDate(range.since);
                    setEndDate(range.until);
                  }
                }}
                className={`h-8 rounded-lg border text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-gold text-zinc-950 border-gold'
                    : 'bg-zinc-900/80 text-zinc-400 border-zinc-800 hover:text-white hover:bg-zinc-800'
                }`}
              >
                {lang === 'zh' ? p.zh : p.en}
              </button>
            );
          })}
        </div>

        {/* Show account switcher only when there are multiple accounts (hide single account name) */}
        {configured && !loading && accounts.length > 1 && (
          <div className="px-0.5 flex items-center justify-between gap-2 text-xs min-w-0">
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
            <span className="text-[11px] font-mono text-zinc-500 whitespace-nowrap shrink-0">
              {currency}
            </span>
          </div>
        )}
      </div>
      )}

      {/* AUTHENTICATED CONTENT */}
      {authState === 'authenticated' && (
      <>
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
            onClick={() => fetchAds(startDate, endDate, selectedAccountId || undefined, isMaxRange)}
            className="mt-1 px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-bold text-white whitespace-nowrap cursor-pointer transition-colors"
          >
            重新检测
          </button>
        </div>
      )}

      {/* ERROR STATE */}
      {!loading && configured && error && (
        <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span className="text-xs font-bold text-rose-300 leading-relaxed break-words">
              {error === 'NO_BACKEND'
                ? lang === 'zh'
                  ? '当前 APK/静态环境未连接后端服务器，请使用网页版查看实时广告数据'
                  : 'This APK/static build has no backend server. Please open the web app for live Ads data.'
                : error === 'INVALID_RESPONSE'
                ? lang === 'zh'
                  ? '服务器返回格式异常，请稍后重试'
                  : 'Invalid server response. Please try again.'
                : error === 'LOAD_FAILED'
                ? lang === 'zh'
                  ? '加载失败'
                  : 'Failed to load'
                : error}
            </span>
          </div>
          <button
            type="button"
            onClick={() => fetchAds(startDate, endDate, selectedAccountId || undefined, isMaxRange)}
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
          {/* 5-TAB NAVIGATION (Single row, short 2-char Chinese labels) */}
          <div className="grid grid-cols-5 gap-1 bg-zinc-900/90 border border-zinc-800 p-1 rounded-xl">
            {(
              [
                { id: 'overview', label: lang === 'zh' ? '总览' : 'Home', icon: LayoutGrid },
                { id: 'ads', label: lang === 'zh' ? '广告' : 'Ads', icon: Megaphone, badge: visibleAdsCount },
                { id: 'trend', label: lang === 'zh' ? '趋势' : 'Trend', icon: BarChart3 },
                { id: 'placements', label: lang === 'zh' ? '版位' : 'Place', icon: Layers },
                { id: 'deals', label: lang === 'zh' ? '成交' : 'Deals', icon: BadgeDollarSign },
              ] as Array<{ id: ViewTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }>
            ).map(t => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`py-2 px-1 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                    active ? 'bg-gold text-zinc-950 shadow-sm' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0 hidden sm:block" />
                  <span>{t.label}</span>
                  {typeof t.badge === 'number' && (
                    <span className="hidden sm:inline opacity-75">({t.badge})</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* ===================== TAB 1: OVERVIEW ===================== */}
          {activeTab === 'overview' && (
            <div className="flex flex-col gap-3">
              {/* SEPARATE OUTCOME HERO CARDS (NEVER SUMMED!) */}
              <div className="grid grid-cols-2 gap-2.5">
                {/* Awareness / ThruPlay (Left) */}
                <div className="bg-zinc-900/85 border border-zinc-800 border-t-2 border-t-sky-500 rounded-2xl p-3 sm:p-4 flex flex-col gap-2 sm:gap-2.5 min-w-0">
                  <div className="flex items-center justify-between gap-1.5 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <PlayCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400 shrink-0" />
                      <span className="text-[11px] sm:text-xs font-black text-sky-300 whitespace-nowrap truncate">
                        {lang === 'zh' ? '播种广告' : 'Awareness'}
                      </span>
                    </div>
                    <span className="hidden sm:inline text-[10px] text-zinc-500 whitespace-nowrap shrink-0">
                      THRUPLAY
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
                      {lang === 'zh' ? '同类花费' : 'Category Spend'}
                    </span>
                    <span className="text-[11px] sm:text-xs font-bold text-zinc-300 tabular-nums whitespace-nowrap shrink-0">
                      {fmtMoney(summary?.thruplaySpend, currency)}
                    </span>
                  </div>
                </div>

                {/* Engagement / WhatsApp Conversations (Right) */}
                <div className="bg-zinc-900/85 border border-zinc-800 border-t-2 border-t-emerald-500 rounded-2xl p-3 sm:p-4 flex flex-col gap-2 sm:gap-2.5 min-w-0">
                  <div className="flex items-center justify-between gap-1.5 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400 shrink-0" />
                      <span className="text-[11px] sm:text-xs font-black text-emerald-300 whitespace-nowrap truncate">
                        {lang === 'zh' ? '销售广告' : 'Engagement'}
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
                      {lang === 'zh' ? '每个对话总成本' : 'Blended Cost'}
                    </span>
                    <span className="text-[11px] sm:text-xs font-bold text-gold tabular-nums whitespace-nowrap shrink-0">
                      {fmtMoney(summary?.blendedCostPerWaConversation, currency)}
                    </span>
                  </div>
                </div>
              </div>

              {/* COMPACT DEALS SUMMARY STRIP (links to Deals tab) */}
              <button
                type="button"
                onClick={() => setActiveTab('deals')}
                className="w-full bg-zinc-900/75 hover:bg-zinc-900 border border-zinc-800 hover:border-gold/40 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <BadgeDollarSign className="w-4 h-4 text-gold shrink-0" />
                  <span className="text-xs font-bold text-white whitespace-nowrap">
                    {lang === 'zh' ? '成交' : 'Deals'}
                  </span>
                </div>
                <div className="flex items-center gap-3 tabular-nums shrink-0">
                  <span className="text-xs font-bold text-emerald-400 whitespace-nowrap">
                    {lang === 'zh'
                      ? `${dealsStats.fbCustomerCount} 人`
                      : `${dealsStats.fbCustomerCount}`}
                  </span>
                  <span className="text-xs sm:text-sm font-black text-gold whitespace-nowrap">
                    {fmtMoney(dealsStats.fbSales, currency)}
                  </span>
                </div>
              </button>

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
                <div className="flex items-center gap-0.5 sm:gap-1 bg-zinc-900 border border-zinc-800 p-1 rounded-xl shrink-0">
                  {(
                    [
                      { val: 'all', label: lang === 'zh' ? '全部' : 'All', icon: null, color: '' },
                      { val: 'video', label: lang === 'zh' ? '播种广告' : 'Awareness', icon: PlayCircle, color: 'text-sky-400' },
                      { val: 'whatsapp', label: lang === 'zh' ? '销售广告' : 'Engagement', icon: MessageCircle, color: 'text-emerald-400' },
                      { val: 'active', label: lang === 'zh' ? '投放中' : 'Active', icon: null, color: '' },
                      { val: 'paused', label: lang === 'zh' ? '已暂停' : 'Paused', icon: null, color: '' },
                    ] as const
                  ).map(item => {
                    const active = !showHidden && adFilter === item.val;
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.val}
                        type="button"
                        onClick={() => {
                          setShowHidden(false);
                          setAdFilter(item.val);
                        }}
                        className={`flex-auto px-1.5 sm:px-2.5 py-1.5 rounded-lg text-[10px] sm:text-xs font-bold inline-flex items-center justify-center gap-0.5 sm:gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                          active
                            ? 'bg-gold text-zinc-950'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {Icon && (
                          <Icon className={`w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 ${active ? 'text-zinc-950' : item.color}`} />
                        )}
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder={lang === 'zh' ? '搜索广告' : 'Search Ads'}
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
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 whitespace-nowrap inline-flex items-center gap-1 ${
                                    isWa
                                      ? 'bg-emerald-500/15 text-emerald-300'
                                      : isVid
                                      ? 'bg-sky-500/15 text-sky-300'
                                      : 'bg-zinc-800 text-zinc-300'
                                  }`}
                                >
                                  {isWa ? (
                                    <>
                                      <MessageCircle className="w-2.5 h-2.5 shrink-0" />
                                      <span>{lang === 'zh' ? '销售广告' : 'Engagement'}</span>
                                    </>
                                  ) : isVid ? (
                                    <>
                                      <PlayCircle className="w-2.5 h-2.5 shrink-0" />
                                      <span>{lang === 'zh' ? '播种广告' : 'Awareness'}</span>
                                    </>
                                  ) : (
                                    formatOptimizationGoal(ad.optimizationGoal)
                                  )}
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
              <div className="flex items-center gap-0.5 sm:gap-1 bg-zinc-900 border border-zinc-800 p-1 rounded-xl">
                {(
                  [
                    { key: 'spend', zh: '花费', en: 'Spend' },
                    { key: 'thruplay', zh: '播种广告', en: 'Awareness' },
                    { key: 'waConversations', zh: '销售广告', en: 'Engagement' },
                    { key: 'clicks', zh: '点击', en: 'Clicks' },
                    { key: 'impressions', zh: '曝光', en: 'Impr.' },
                  ] as const
                ).map(m => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => {
                      setTrendMetric(m.key);
                      setSelectedDayIdx(null);
                    }}
                    className={`flex-auto py-1.5 px-1.5 sm:px-2.5 rounded-lg text-[10px] sm:text-xs font-bold text-center whitespace-nowrap cursor-pointer transition-colors ${
                      trendMetric === m.key
                        ? 'bg-zinc-100 text-zinc-950'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {lang === 'zh' ? m.zh : m.en}
                  </button>
                ))}
              </div>

              {/* Clean SVG Bar Chart */}
              <div className="bg-zinc-900/75 border border-zinc-800 rounded-2xl p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3 text-xs min-w-0">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="font-bold text-white whitespace-nowrap">每日趋势</span>
                    <span className="text-[10px] font-mono text-zinc-500 whitespace-nowrap truncate">
                      {displayStartDate === displayEndDate
                        ? displayStartDate
                        : `${displayStartDate} ~ ${displayEndDate}`}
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
                          <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">{lang === 'zh' ? '日期' : 'Date'}</th>
                          <th className="py-2.5 px-2.5 text-right font-bold whitespace-nowrap">{lang === 'zh' ? '花费' : 'Spend'}</th>
                          <th className="py-2.5 px-2.5 text-right font-bold whitespace-nowrap">{lang === 'zh' ? '播种广告' : 'Awareness'}</th>
                          <th className="py-2.5 px-2.5 text-right font-bold whitespace-nowrap">{lang === 'zh' ? '销售广告' : 'Engagement'}</th>
                          <th className="py-2.5 px-2.5 text-right font-bold whitespace-nowrap">{lang === 'zh' ? '点击' : 'Clicks'}</th>
                          <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{lang === 'zh' ? '曝光' : 'Impr.'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/60 tabular-nums">
                        {[...daily].reverse().map(d => (
                          <tr key={d.date} className="hover:bg-zinc-800/30">
                            <td className="py-2 px-3 font-mono text-zinc-300 whitespace-nowrap">{d.date}</td>
                            <td className="py-2 px-2.5 text-right font-bold text-gold whitespace-nowrap">{fmtMoney(d.spend, currency)}</td>
                            <td className="py-2 px-2.5 text-right font-bold text-sky-400 whitespace-nowrap">{fmtInt(d.thruplay)}</td>
                            <td className="py-2 px-2.5 text-right font-bold text-emerald-400 whitespace-nowrap">{fmtInt(d.waConversations)}</td>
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

          {/* ===================== TAB 5: DEALS (成交) ===================== */}
          {activeTab === 'deals' && (
            <div className="flex flex-col gap-3">
              {/* Helpful hint when FB Ads records exist outside the currently selected date range */}
              {dealsStats.fbOrderCount === 0 &&
                dealsStats.fbAllTimeCount > 0 &&
                dealsStats.fbLatestDate && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMaxRange(false);
                      setMaxDisplayRange(null);
                      setStartDate(dealsStats.fbLatestDate);
                      setEndDate(dealsStats.fbLatestDate);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/15 border border-amber-500/35 flex items-center justify-between gap-2 text-xs text-amber-300 font-bold cursor-pointer transition-colors"
                  >
                    <span className="truncate">
                      {lang === 'zh'
                        ? `所选日期无记录，最新在 ${dealsStats.fbLatestDate}`
                        : `No records here; latest on ${dealsStats.fbLatestDate}`}
                    </span>
                    <span className="shrink-0 whitespace-nowrap underline">
                      {lang === 'zh' ? '查看' : 'View'}
                    </span>
                  </button>
                )}

              {/* FB Ads Deals Hero (2 cols, short 2-4 char labels) */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-zinc-900/85 border border-zinc-800 border-t-2 border-t-emerald-500 rounded-2xl p-3 sm:p-4 flex flex-col gap-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-1 min-w-0">
                    <MetricLabel en="Buyers" zh="成交人数" />
                    <span className="text-[10px] font-bold text-zinc-400 whitespace-nowrap shrink-0 tabular-nums">
                      {lang === 'zh' ? `${dealsStats.fbOrderCount} 单` : `${dealsStats.fbOrderCount} orders`}
                    </span>
                  </div>
                  <span className="text-2xl sm:text-3xl font-black text-white tabular-nums whitespace-nowrap leading-none">
                    {dealsStats.fbCustomerCount}
                  </span>
                </div>

                <div className="bg-zinc-900/85 border border-zinc-800 border-t-2 border-t-gold rounded-2xl p-3 sm:p-4 flex flex-col gap-1.5 min-w-0">
                  <MetricLabel en="Ad Sales" zh="销售额" />
                  <span className="text-xl sm:text-3xl font-black text-gold tabular-nums whitespace-nowrap leading-none truncate">
                    {fmtMoney(dealsStats.fbSales, currency)}
                  </span>
                </div>
              </div>

              {/* Balanced 2x2 / 4-col Core FB Ads Deal KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="bg-zinc-900/75 border border-zinc-800 rounded-2xl p-3 flex flex-col gap-1 min-w-0">
                  <MetricLabel en="Avg" zh="平均单价" />
                  <span className="text-base sm:text-lg font-black text-white tabular-nums whitespace-nowrap truncate">
                    {fmtMoney(dealsStats.avgOrderValue, currency)}
                  </span>
                </div>

                <div className="bg-zinc-900/75 border border-zinc-800 rounded-2xl p-3 flex flex-col gap-1 min-w-0">
                  <MetricLabel en="Rate" zh="成交率" />
                  <span className="text-base sm:text-lg font-black text-emerald-400 tabular-nums whitespace-nowrap truncate">
                    {fmtPct(dealsStats.convRate)}
                  </span>
                </div>

                <div className="bg-zinc-900/75 border border-zinc-800 rounded-2xl p-3 flex flex-col gap-1 min-w-0">
                  <MetricLabel en="CAC" zh="获客成本" />
                  <span className="text-base sm:text-lg font-black text-sky-400 tabular-nums whitespace-nowrap truncate">
                    {fmtMoney(dealsStats.costPerBuyer, currency)}
                  </span>
                </div>

                <div className="bg-zinc-900/75 border border-zinc-800 rounded-2xl p-3 flex flex-col gap-1 min-w-0">
                  <MetricLabel en="ROAS" zh="投产比" />
                  <span className="text-base sm:text-lg font-black text-white tabular-nums whitespace-nowrap truncate">
                    {dealsStats.roas !== null ? `${dealsStats.roas.toFixed(2)}x` : NO_DATA}
                  </span>
                </div>
              </div>

              {/* Net Profit Highlight Row */}
              <div className="bg-zinc-900/75 border border-zinc-800 rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5 min-w-0">
                  <MetricLabel en="Profit" zh="广告利润" />
                  <span className="text-[10px] text-zinc-500 whitespace-nowrap">
                    {lang === 'zh' ? '销售额 − 广告费' : 'Sales − Ad Spend'}
                  </span>
                </div>
                <span
                  className={`text-lg sm:text-xl font-black tabular-nums whitespace-nowrap shrink-0 ${
                    dealsStats.profitAfterAds === null
                      ? 'text-zinc-400'
                      : dealsStats.profitAfterAds >= 0
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                  }`}
                >
                  {fmtMoney(dealsStats.profitAfterAds, currency)}
                </span>
              </div>

              {/* Daily Ad Sales Chart with RM300 Target Line */}
              <div className="bg-zinc-900/75 border border-zinc-800 rounded-2xl p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3 text-xs min-w-0">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="font-bold text-white whitespace-nowrap">
                      {lang === 'zh' ? '日销趋势' : 'Daily Sales'}
                    </span>
                    <span className="text-[10px] font-mono text-zinc-500 whitespace-nowrap truncate">
                      {lang === 'zh'
                        ? `目标 RM${DAILY_SALES_TARGET}`
                        : `Target RM${DAILY_SALES_TARGET}`}
                    </span>
                  </div>
                  {selectedDealDayIdx !== null && dealsStats.dailySales[selectedDealDayIdx] && (
                    <span className="px-2.5 py-1 rounded-lg bg-zinc-800/90 border border-zinc-700/80 font-mono text-[11px] font-bold text-gold tabular-nums whitespace-nowrap shrink-0">
                      {formatShortDate(dealsStats.dailySales[selectedDealDayIdx].date)}:{' '}
                      {fmtMoney(dealsStats.dailySales[selectedDealDayIdx].fbSales, currency)}
                    </span>
                  )}
                </div>

                {dealsStats.dailySales.length === 0 ? (
                  <div className="py-12 text-center text-xs text-zinc-500">{NO_DATA}</div>
                ) : (
                  <div className="w-full overflow-x-auto no-scrollbar">
                    <div
                      className="flex flex-col gap-1.5 pt-4 pb-1"
                      style={{ minWidth: `${Math.max(dealsStats.dailySales.length * 28, 280)}px` }}
                    >
                      {/* Bar plot area with exact pixel-aligned RM300 target line */}
                      <div className="relative h-36">
                        <div
                          className="absolute left-0 right-0 border-t border-dashed border-emerald-400/75 pointer-events-none z-10 flex justify-end"
                          style={{ bottom: `${dealTargetLinePct}%` }}
                        >
                          <span className="-mt-4 px-1.5 py-0.5 rounded bg-zinc-950/90 border border-emerald-500/40 text-[9px] font-mono font-bold text-emerald-400 whitespace-nowrap">
                            RM{DAILY_SALES_TARGET}
                          </span>
                        </div>

                        <div className="flex items-end gap-1.5 h-full">
                          {dealsStats.dailySales.map((d, idx) => {
                            const hPct =
                              d.fbSales > 0
                                ? Math.max(4, Math.round((d.fbSales / dealChartMax) * 100))
                                : 0;
                            const hitTarget = d.fbSales >= DAILY_SALES_TARGET;
                            const active = selectedDealDayIdx === idx;
                            return (
                              <button
                                key={d.date}
                                type="button"
                                onClick={() =>
                                  setSelectedDealDayIdx(idx === selectedDealDayIdx ? null : idx)
                                }
                                className="flex-1 h-full flex items-end justify-center cursor-pointer min-w-[20px]"
                                title={`${d.date}: ${fmtMoney(d.fbSales, currency)}`}
                              >
                                {d.fbSales > 0 ? (
                                  <div
                                    className={`w-full max-w-[26px] rounded-t-md transition-opacity ${
                                      hitTarget ? 'bg-emerald-400' : 'bg-amber-400'
                                    }`}
                                    style={{
                                      height: `${hPct}%`,
                                      opacity: selectedDealDayIdx === null || active ? 0.92 : 0.35,
                                    }}
                                  />
                                ) : (
                                  <div className="w-full max-w-[26px] h-[2px] bg-zinc-800 rounded-full" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Date labels row */}
                      <div className="flex items-center gap-1.5">
                        {dealsStats.dailySales.map((d, idx) => {
                          const active = selectedDealDayIdx === idx;
                          return (
                            <button
                              key={d.date}
                              type="button"
                              onClick={() =>
                                setSelectedDealDayIdx(idx === selectedDealDayIdx ? null : idx)
                              }
                              className={`flex-1 text-center text-[9px] font-mono tabular-nums whitespace-nowrap min-w-[20px] cursor-pointer ${
                                active ? 'text-white font-bold' : 'text-zinc-500'
                              }`}
                            >
                              {formatShortDate(d.date)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Strictly Separated All-Sources Total Revenue Card */}
              <div className="bg-zinc-900/50 border border-zinc-700/80 rounded-2xl overflow-hidden mt-1">
                <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-2">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-xs font-bold text-zinc-200 whitespace-nowrap">
                      {lang === 'zh' ? '全部来源' : 'All Sources'}
                    </span>
                    <span className="text-[10px] text-zinc-500 whitespace-nowrap">
                      {lang === 'zh' ? '单独统计，不混入广告销额' : 'Separate from FB Ads sales'}
                    </span>
                  </div>
                  <div className="flex flex-col items-end shrink-0 tabular-nums">
                    <span className="text-base font-black text-white whitespace-nowrap">
                      {fmtMoney(dealsStats.allSales, currency)}
                    </span>
                    <span className="text-[10px] text-zinc-400 whitespace-nowrap">
                      {lang === 'zh'
                        ? `共 ${dealsStats.allOrderCount} 单`
                        : `${dealsStats.allOrderCount} orders`}
                    </span>
                  </div>
                </div>

                {dealsStats.sourceBreakdown.length === 0 ? (
                  <div className="py-6 text-center text-xs text-zinc-500">{NO_DATA}</div>
                ) : (
                  <div className="divide-y divide-zinc-800/60">
                    {dealsStats.sourceBreakdown.map(src => (
                      <div
                        key={src.key}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs tabular-nums"
                      >
                        <span
                          className={`font-bold whitespace-nowrap ${
                            src.key === 'fb_ads'
                              ? 'text-emerald-400'
                              : src.key === 'unclassified'
                              ? 'text-zinc-500'
                              : 'text-zinc-200'
                          }`}
                        >
                          {lang === 'zh' ? src.labelZh : src.labelEn}
                        </span>
                        <div className="flex items-center gap-4 shrink-0">
                          <span className="text-zinc-400 whitespace-nowrap">
                            {lang === 'zh' ? `${src.count} 单` : `${src.count}`}
                          </span>
                          <span className="font-bold text-zinc-100 whitespace-nowrap min-w-[76px] text-right">
                            {fmtMoney(src.amount, currency)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
      </>
      )}
    </div>
    </AdsLangContext.Provider>
  );
}
