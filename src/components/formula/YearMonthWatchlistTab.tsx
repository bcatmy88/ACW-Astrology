import React, { useState, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Save,
  Trash2,
  ArrowRight,
  ExternalLink,
  X,
} from 'lucide-react';
import type { SavedClient } from '../../types';
import type {
  DestinyCategory,
  DestinyFormula,
  FormulaExecutionLog,
  YearMonthCategorySnapshot,
  YearMonthClientKeyMetrics,
  YearMonthRecord,
} from '../../types/formula';
import {
  evaluateFormulaForClient,
  executeFormulaBatch,
  resolveEffectiveYearMonth,
} from '../../utils/formulaEngine';
import { extractClientDestinySnapshot } from '../../utils/destinyProfileExtractor';
import FitText from './FitText';

interface YearMonthWatchlistTabProps {
  formulas: DestinyFormula[];
  categories: DestinyCategory[];
  savedClients: SavedClient[];
  yearMonthRecords: YearMonthRecord[];
  onSaveYearMonthRecord: (record: YearMonthRecord, logs: FormulaExecutionLog[]) => void;
  onDeleteYearMonthRecord: (recordId: string) => void;
  onInspectClient?: (client: SavedClient) => void;
}

const COLOR_BAR_MAP: Record<DestinyCategory['color'], string> = {
  amber: 'from-amber-400 to-orange-500',
  emerald: 'from-emerald-400 to-teal-500',
  sky: 'from-sky-400 to-blue-500',
  rose: 'from-rose-400 to-red-500',
  purple: 'from-purple-400 to-violet-500',
  zinc: 'from-zinc-400 to-zinc-500',
};

const COLOR_TEXT_MAP: Record<DestinyCategory['color'], string> = {
  amber: 'text-amber-400',
  emerald: 'text-emerald-400',
  sky: 'text-sky-400',
  rose: 'text-rose-400',
  purple: 'text-purple-400',
  zinc: 'text-zinc-300',
};

const HOUSE_NATURE_COLOR: Record<string, string> = {
  大吉: 'text-amber-300',
  吉: 'text-emerald-400',
  中性: 'text-zinc-300',
  凶: 'text-orange-400',
  大凶: 'text-rose-400',
};

interface EnrichedMetrics extends YearMonthClientKeyMetrics {
  liunianShiShen?: string;
  dayunShiShen?: string;
}

function extractKeyMetrics(client: SavedClient, year: number, month: number): EnrichedMetrics {
  const snap = extractClientDestinySnapshot(client, year, month);
  const f = snap.fields;
  return {
    baziLiuNian: typeof f['bazi.liunian.ganZhi'] === 'string' ? f['bazi.liunian.ganZhi'] : undefined,
    baziDaYun: typeof f['bazi.dayun.ganZhi'] === 'string' ? f['bazi.dayun.ganZhi'] : undefined,
    baziLiuYue: typeof f['bazi.liuyue.ganZhi'] === 'string' ? f['bazi.liuyue.ganZhi'] : undefined,
    liunianShiShen: typeof f['bazi.liunian.shiShen'] === 'string' ? f['bazi.liunian.shiShen'] : undefined,
    dayunShiShen: typeof f['bazi.dayun.shiShen'] === 'string' ? f['bazi.dayun.shiShen'] : undefined,
    numFlowYear: typeof f['num.flowYear'] === 'number' ? f['num.flowYear'] : undefined,
    numFlowMonth: typeof f['num.flowMonth'] === 'number' ? f['num.flowMonth'] : undefined,
    thaiHouseName: typeof f['houses.symbolName'] === 'string' ? f['houses.symbolName'] : undefined,
    thaiHouseNature: typeof f['houses.nature'] === 'string' ? f['houses.nature'] : undefined,
    astroSunSign: typeof f['astro.sun.sign'] === 'string' ? f['astro.sun.sign'] : undefined,
    astroTransitJupiterHouse:
      typeof f['astro.transit.jupiter.house'] === 'number'
        ? f['astro.transit.jupiter.house']
        : undefined,
  };
}

function formatShortTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function YearMonthWatchlistTab({
  formulas,
  categories,
  savedClients,
  yearMonthRecords,
  onSaveYearMonthRecord,
  onDeleteYearMonthRecord,
  onInspectClient,
}: YearMonthWatchlistTabProps) {
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [subMode, setSubMode] = useState<'overview' | 'person' | 'records'>('overview');
  const [activeCatId, setActiveCatId] = useState<string>('all');

  const [selectedClientId, setSelectedClientId] = useState<string>(savedClients[0]?.id || '');
  const [compareYear, setCompareYear] = useState<number>(now.getFullYear() - 1);
  const [compareMonth, setCompareMonth] = useState<number>(now.getMonth() + 1);

  const [expandedRecordId, setExpandedRecordId] = useState<string | null>(null);
  const [confirmDeleteRecId, setConfirmDeleteRecId] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const clientMap = useMemo(() => new Map(savedClients.map(c => [c.id, c])), [savedClients]);
  const formulaMap = useMemo(() => new Map(formulas.map(f => [f.id, f])), [formulas]);

  const activeClient = useMemo(() => {
    if (selectedClientId && clientMap.has(selectedClientId)) {
      return clientMap.get(selectedClientId) || null;
    }
    return savedClients[0] || null;
  }, [selectedClientId, clientMap, savedClients]);

  const liveOverviewData = useMemo(() => {
    const metricsMap = new Map<string, EnrichedMetrics>();
    for (const c of savedClients) {
      metricsMap.set(c.id, extractKeyMetrics(c, selectedYear, selectedMonth));
    }

    const categoryRows = categories.map(cat => {
      const formula = cat.formulaId ? formulaMap.get(cat.formulaId) : undefined;
      const validManualIds = cat.manualMemberIds.filter(id => clientMap.has(id));

      if (!formula) {
        return {
          category: cat,
          formula: undefined,
          effectiveYear: selectedYear,
          effectiveMonth: selectedMonth,
          matchedIds: [] as string[],
          manualIds: validManualIds,
          combinedIds: validManualIds,
          unknownCount: 0,
        };
      }

      const { year: effY, month: effM } = resolveEffectiveYearMonth(
        formula,
        selectedYear,
        selectedMonth
      );
      const matchedIds: string[] = [];
      let unknownCount = 0;

      for (const client of savedClients) {
        const res = evaluateFormulaForClient(formula, client, selectedYear, selectedMonth);
        if (res.result === 'TRUE') matchedIds.push(client.id);
        else if (res.result === 'UNKNOWN') unknownCount += 1;
      }

      const combinedIds = Array.from(new Set([...matchedIds, ...validManualIds]));

      return {
        category: cat,
        formula,
        effectiveYear: effY,
        effectiveMonth: effM,
        matchedIds,
        manualIds: validManualIds,
        combinedIds,
        unknownCount,
      };
    });

    const maxCount = Math.max(1, ...categoryRows.map(r => r.combinedIds.length));

    // 汇总当前筛选分类下的人物列表（去重，并附上命中分类列表）
    const clientCatsMap = new Map<string, DestinyCategory[]>();
    for (const row of categoryRows) {
      if (activeCatId !== 'all' && row.category.id !== activeCatId) continue;
      for (const cid of row.combinedIds) {
        if (!clientCatsMap.has(cid)) clientCatsMap.set(cid, []);
        clientCatsMap.get(cid)!.push(row.category);
      }
    }

    const flatRows = Array.from(clientCatsMap.entries())
      .map(([cid, cats]) => ({
        client: clientMap.get(cid)!,
        cats,
        metrics: metricsMap.get(cid),
      }))
      .filter(r => Boolean(r.client));

    return { categoryRows, maxCount, flatRows };
  }, [categories, formulaMap, savedClients, clientMap, selectedYear, selectedMonth, activeCatId]);

  const personTrackingData = useMemo(() => {
    if (!activeClient) return null;

    const evalForDate = (y: number, m: number) => {
      const metrics = extractKeyMetrics(activeClient, y, m);
      const matchedCatIds: string[] = [];

      for (const cat of categories) {
        const isManual = cat.manualMemberIds.includes(activeClient.id);
        const formula = cat.formulaId ? formulaMap.get(cat.formulaId) : undefined;
        if (!formula) {
          if (isManual) matchedCatIds.push(cat.id);
          continue;
        }
        const res = evaluateFormulaForClient(formula, activeClient, y, m);
        if (res.result === 'TRUE' || isManual) {
          matchedCatIds.push(cat.id);
        }
      }

      return { year: y, month: m, metrics, matchedCatIds };
    };

    const currentData = evalForDate(selectedYear, selectedMonth);
    const compareData = evalForDate(compareYear, compareMonth);

    const prevSet = new Set(compareData.matchedCatIds);
    const currSet = new Set(currentData.matchedCatIds);
    const catMap = new Map(categories.map(c => [c.id, c]));

    const enteredCategories = currentData.matchedCatIds
      .filter(id => !prevSet.has(id))
      .map(id => catMap.get(id)!)
      .filter(Boolean);
    const exitedCategories = compareData.matchedCatIds
      .filter(id => !currSet.has(id))
      .map(id => catMap.get(id)!)
      .filter(Boolean);
    const persistedCategories = currentData.matchedCatIds
      .filter(id => prevSet.has(id))
      .map(id => catMap.get(id)!)
      .filter(Boolean);

    const multiYearTimeline = [-1, 0, 1, 2, 3].map(offset => {
      const y = selectedYear + offset;
      const d = evalForDate(y, selectedMonth);
      return {
        year: y,
        metrics: d.metrics,
        matchedCategories: d.matchedCatIds.map(id => catMap.get(id)!).filter(Boolean),
      };
    });

    return {
      enteredCategories,
      exitedCategories,
      persistedCategories,
      multiYearTimeline,
    };
  }, [activeClient, categories, formulaMap, selectedYear, selectedMonth, compareYear, compareMonth]);

  const handleSaveSnapshot = () => {
    const logs: FormulaExecutionLog[] = [];
    const categorySnapshots: YearMonthCategorySnapshot[] = [];

    for (const cat of categories) {
      const formula = cat.formulaId ? formulaMap.get(cat.formulaId) : undefined;
      const validManualIds = cat.manualMemberIds.filter(id => clientMap.has(id));

      if (!formula) {
        categorySnapshots.push({
          categoryId: cat.id,
          categoryName: cat.name,
          effectiveYear: selectedYear,
          effectiveMonth: selectedMonth,
          matchedIds: [],
          manualIds: validManualIds,
          unknownIds: [],
        });
        continue;
      }

      const output = executeFormulaBatch({
        formula,
        clients: savedClients,
        targetYear: selectedYear,
        targetMonth: selectedMonth,
        triggerType: 'year_month_snapshot',
        previousMemberIds: cat.autoMemberIds,
        categoryId: cat.id,
        categoryName: cat.name,
      });

      logs.push(output.log);
      categorySnapshots.push({
        categoryId: cat.id,
        categoryName: cat.name,
        formulaId: formula.id,
        formulaName: formula.name,
        formulaVersion: formula.version,
        yearMode: formula.yearMode,
        effectiveYear: output.log.targetYear,
        effectiveMonth: output.log.targetMonth,
        matchedIds: output.matchedIds,
        manualIds: validManualIds,
        unknownIds: output.unknownIds,
      });
    }

    const clientMetrics: Record<string, YearMonthClientKeyMetrics> = {};
    for (const c of savedClients) {
      clientMetrics[c.id] = extractKeyMetrics(c, selectedYear, selectedMonth);
    }

    const record: YearMonthRecord = {
      id: `ym_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      year: selectedYear,
      month: selectedMonth,
      label: `${selectedYear}年${selectedMonth}月`,
      recordedAt: Date.now(),
      totalClients: savedClients.length,
      categorySnapshots,
      clientMetrics,
    };

    onSaveYearMonthRecord(record, logs);
    setSaveFeedback(`已存 ${selectedYear}年${selectedMonth}月 快照`);
    setTimeout(() => setSaveFeedback(null), 3500);
  };

  return (
    <div className="flex flex-col gap-3">
      {/* 单排年月控制栏 */}
      <div className="flex items-center justify-between gap-1.5 bg-zinc-900/70 border border-zinc-800/80 rounded-xl px-2.5 py-2">
        <div className="flex items-center gap-1 min-w-0">
          <button
            onClick={() => setSelectedYear(y => Math.max(1900, y - 1))}
            className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white cursor-pointer shrink-0"
            title="上一年"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <input
            type="number"
            min={1900}
            max={2100}
            value={selectedYear}
            onChange={e => {
              const v = parseInt(e.target.value, 10);
              if (!Number.isNaN(v)) setSelectedYear(v);
            }}
            className="w-14 bg-zinc-950 border border-zinc-800 rounded-lg py-1 text-center text-xs font-mono font-bold text-amber-300 tabular-nums focus:outline-none focus:border-amber-400"
          />

          <select
            value={selectedMonth}
            onChange={e => setSelectedMonth(Number(e.target.value))}
            className="bg-zinc-950 border border-zinc-800 rounded-lg px-1.5 py-1 text-xs font-mono font-bold text-zinc-100 focus:outline-none focus:border-amber-400"
          >
            {Array.from({ length: 12 }, (_, idx) => idx + 1).map(m => (
              <option key={m} value={m} className="bg-zinc-950">
                {m}月
              </option>
            ))}
          </select>

          <button
            onClick={() => setSelectedYear(y => Math.min(2100, y + 1))}
            className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white cursor-pointer shrink-0"
            title="下一年"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => {
              const d = new Date();
              setSelectedYear(d.getFullYear());
              setSelectedMonth(d.getMonth() + 1);
            }}
            className="px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] font-bold text-amber-400 hover:border-amber-500/50 cursor-pointer whitespace-nowrap shrink-0"
          >
            本月
          </button>
        </div>

        <button
          onClick={handleSaveSnapshot}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-black text-zinc-950 bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-105 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Save className="w-3.5 h-3.5" />
          <span>快照</span>
        </button>
      </div>

      {saveFeedback && (
        <div className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center justify-between">
          <span>{saveFeedback}</span>
          <button onClick={() => setSaveFeedback(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 三格极简切换 */}
      <div className="grid grid-cols-3 gap-1 p-1 bg-zinc-900/80 border border-zinc-800/80 rounded-xl">
        {(
          [
            { id: 'overview', label: '总览' },
            { id: 'person', label: '追踪' },
            { id: 'records', label: `快照 ${yearMonthRecords.length}` },
          ] as const
        ).map(tab => (
          <button
            key={tab.id}
            onClick={() => setSubMode(tab.id)}
            className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              subMode === tab.id
                ? 'bg-zinc-800 text-amber-300'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 子视图 1：总览（图表 + 扁平单行名单表） */}
      {subMode === 'overview' && (
        <div className="flex flex-col gap-3">
          {categories.length > 0 && (
            <div className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-zinc-200">
                  {selectedYear}年{selectedMonth}月 分布
                </span>
                {activeCatId !== 'all' && (
                  <button
                    onClick={() => setActiveCatId('all')}
                    className="text-[11px] text-amber-400 font-bold cursor-pointer whitespace-nowrap"
                  >
                    看全部
                  </button>
                )}
              </div>

              {liveOverviewData.categoryRows.map(row => {
                const count = row.combinedIds.length;
                const pct = Math.round((count / liveOverviewData.maxCount) * 100);
                const isSelected = activeCatId === row.category.id;
                return (
                  <button
                    key={row.category.id}
                    type="button"
                    onClick={() => setActiveCatId(isSelected ? 'all' : row.category.id)}
                    className={`w-full grid grid-cols-12 items-center gap-2 py-0.5 rounded text-left cursor-pointer ${
                      isSelected ? 'opacity-100' : activeCatId === 'all' ? 'opacity-95 hover:opacity-100' : 'opacity-45 hover:opacity-80'
                    }`}
                  >
                    <div className="col-span-4 sm:col-span-3 min-w-0">
                      <FitText
                        maxPx={12}
                        minPx={9}
                        className={`font-bold ${COLOR_TEXT_MAP[row.category.color]}`}
                      >
                        {row.category.name}
                      </FitText>
                    </div>
                    <div className="col-span-6 sm:col-span-7 h-2 bg-zinc-950 rounded-full overflow-hidden border border-zinc-800/80">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${COLOR_BAR_MAP[row.category.color]}`}
                        style={{ width: `${count > 0 ? Math.max(8, pct) : 0}%` }}
                      />
                    </div>
                    <div className="col-span-2 text-right font-mono tabular-nums text-xs font-bold text-zinc-200 whitespace-nowrap">
                      {count}人
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* 扁平表格：一目了然 */}
          {liveOverviewData.flatRows.length === 0 ? (
            <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-6 text-center text-xs text-zinc-500">
              {selectedYear}年{selectedMonth}月暂无符合名单
            </div>
          ) : (
            <div className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl overflow-hidden">
              <div className="grid grid-cols-12 gap-1.5 px-3 py-2 bg-zinc-950/90 border-b border-zinc-800 text-[11px] font-bold text-zinc-400">
                <div className="col-span-3">姓名</div>
                <div className="col-span-2">流年</div>
                <div className="col-span-2">大运</div>
                <div className="col-span-1 text-center">数</div>
                <div className="col-span-2">命宫</div>
                <div className="col-span-2 text-right">操作</div>
              </div>
              <div className="divide-y divide-zinc-800/60">
                {liveOverviewData.flatRows.map(({ client, cats, metrics }) => (
                  <div
                    key={client.id}
                    className="grid grid-cols-12 gap-1.5 px-3 py-2 items-center hover:bg-zinc-900/90 transition-colors"
                  >
                    <div className="col-span-3 min-w-0">
                      <FitText maxPx={13} minPx={10} className="font-bold text-zinc-100">
                        {client.name}
                      </FitText>
                      <FitText maxPx={10} minPx={8} className="text-amber-400/90">
                        {cats.map(c => c.name).join('·')}
                      </FitText>
                    </div>
                    <div className="col-span-2 min-w-0">
                      <FitText maxPx={12} minPx={9} className="text-zinc-200 font-semibold">
                        {metrics?.liunianShiShen || '—'}
                      </FitText>
                    </div>
                    <div className="col-span-2 min-w-0">
                      <FitText maxPx={12} minPx={9} className="text-zinc-300">
                        {metrics?.dayunShiShen || '—'}
                      </FitText>
                    </div>
                    <div className="col-span-1 text-center font-mono tabular-nums text-xs font-bold text-amber-300">
                      {metrics?.numFlowYear ?? '—'}
                    </div>
                    <div className="col-span-2 min-w-0">
                      <FitText
                        maxPx={12}
                        minPx={9}
                        className={`font-semibold ${
                          (metrics?.thaiHouseNature && HOUSE_NATURE_COLOR[metrics.thaiHouseNature]) ||
                          'text-zinc-300'
                        }`}
                      >
                        {metrics?.thaiHouseName || '—'}
                      </FitText>
                    </div>
                    <div className="col-span-2 flex items-center justify-end gap-1">
                      <button
                        onClick={() => {
                          setSelectedClientId(client.id);
                          setSubMode('person');
                        }}
                        className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[10px] font-bold cursor-pointer whitespace-nowrap"
                      >
                        追踪
                      </button>
                      {onInspectClient && (
                        <button
                          onClick={() => onInspectClient(client)}
                          className="p-1 rounded bg-zinc-950 border border-zinc-800 text-amber-400 hover:border-amber-500/50 cursor-pointer"
                          title="看盘"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 子视图 2：人物五年追踪 */}
      {subMode === 'person' && (
        <div className="flex flex-col gap-3">
          {savedClients.length === 0 ? (
            <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-6 text-center text-xs text-zinc-500">
              暂无档案
            </div>
          ) : (
            <>
              {/* 单行选人与对比年 */}
              <div className="flex flex-wrap items-center gap-2 bg-zinc-900/70 border border-zinc-800/80 rounded-xl p-2.5">
                <select
                  value={activeClient?.id || ''}
                  onChange={e => setSelectedClientId(e.target.value)}
                  className="flex-1 min-w-[140px] bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs font-bold text-zinc-100 focus:outline-none focus:border-amber-400"
                >
                  {savedClients.map(c => (
                    <option key={c.id} value={c.id} className="bg-zinc-950">
                      {c.name}（{c.birthDate}）
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1 text-xs shrink-0">
                  <span className="text-zinc-500">对比</span>
                  <input
                    type="number"
                    min={1900}
                    max={2100}
                    value={compareYear}
                    onChange={e => {
                      const v = parseInt(e.target.value, 10);
                      if (!Number.isNaN(v)) setCompareYear(v);
                    }}
                    className="w-14 bg-zinc-950 border border-zinc-800 rounded-lg py-1 text-center text-xs font-mono font-bold text-zinc-200 tabular-nums"
                  />
                  <select
                    value={compareMonth}
                    onChange={e => setCompareMonth(Number(e.target.value))}
                    className="bg-zinc-950 border border-zinc-800 rounded-lg px-1.5 py-1 text-xs font-mono text-zinc-200"
                  >
                    {Array.from({ length: 12 }, (_, idx) => idx + 1).map(m => (
                      <option key={m} value={m} className="bg-zinc-950">
                        {m}月
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {activeClient && personTrackingData && (
                <>
                  {/* 分类变化三格单排 */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="bg-zinc-900/70 border border-emerald-500/25 rounded-xl p-2.5">
                      <div className="text-[11px] font-bold text-emerald-400 mb-1 flex items-center justify-between">
                        <span>新进</span>
                        <span className="font-mono">{personTrackingData.enteredCategories.length}</span>
                      </div>
                      <FitText maxPx={12} minPx={9} className="text-zinc-200 font-semibold">
                        {personTrackingData.enteredCategories.length > 0
                          ? personTrackingData.enteredCategories.map(c => c.name).join('、')
                          : '无'}
                      </FitText>
                    </div>

                    <div className="bg-zinc-900/70 border border-rose-500/25 rounded-xl p-2.5">
                      <div className="text-[11px] font-bold text-rose-400 mb-1 flex items-center justify-between">
                        <span>移出</span>
                        <span className="font-mono">{personTrackingData.exitedCategories.length}</span>
                      </div>
                      <FitText maxPx={12} minPx={9} className="text-zinc-200 font-semibold">
                        {personTrackingData.exitedCategories.length > 0
                          ? personTrackingData.exitedCategories.map(c => c.name).join('、')
                          : '无'}
                      </FitText>
                    </div>

                    <div className="bg-zinc-900/70 border border-amber-500/25 rounded-xl p-2.5">
                      <div className="text-[11px] font-bold text-amber-400 mb-1 flex items-center justify-between">
                        <span>持续</span>
                        <span className="font-mono">{personTrackingData.persistedCategories.length}</span>
                      </div>
                      <FitText maxPx={12} minPx={9} className="text-zinc-200 font-semibold">
                        {personTrackingData.persistedCategories.length > 0
                          ? personTrackingData.persistedCategories.map(c => c.name).join('、')
                          : '无'}
                      </FitText>
                    </div>
                  </div>

                  {/* 五年轨迹扁平表 */}
                  <div className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl overflow-hidden">
                    <div className="px-3 py-2 border-b border-zinc-800 flex items-center justify-between text-xs">
                      <span className="font-bold text-zinc-200">五年轨迹</span>
                      <span className="text-[11px] text-zinc-500 font-mono flex items-center gap-1">
                        {compareYear}/{compareMonth} <ArrowRight className="w-3 h-3" /> {selectedYear}/{selectedMonth}
                      </span>
                    </div>

                    <div className="grid grid-cols-12 gap-1.5 px-3 py-1.5 bg-zinc-950/80 border-b border-zinc-800 text-[11px] font-bold text-zinc-400">
                      <div className="col-span-2">年份</div>
                      <div className="col-span-2">流年</div>
                      <div className="col-span-2">大运</div>
                      <div className="col-span-1 text-center">数</div>
                      <div className="col-span-2">命宫</div>
                      <div className="col-span-3">分类</div>
                    </div>

                    <div className="divide-y divide-zinc-800/60">
                      {personTrackingData.multiYearTimeline.map(row => {
                        const isCur = row.year === selectedYear;
                        return (
                          <div
                            key={row.year}
                            className={`grid grid-cols-12 gap-1.5 px-3 py-2 items-center ${
                              isCur ? 'bg-amber-500/10' : ''
                            }`}
                          >
                            <div className="col-span-2 font-mono tabular-nums text-xs font-bold text-zinc-100 whitespace-nowrap">
                              {row.year}
                            </div>
                            <div className="col-span-2 min-w-0">
                              <FitText maxPx={12} minPx={9} className="text-zinc-200">
                                {row.metrics.liunianShiShen || '—'}
                              </FitText>
                            </div>
                            <div className="col-span-2 min-w-0">
                              <FitText maxPx={12} minPx={9} className="text-zinc-300">
                                {row.metrics.dayunShiShen || '—'}
                              </FitText>
                            </div>
                            <div className="col-span-1 text-center font-mono tabular-nums text-xs font-bold text-amber-300">
                              {row.metrics.numFlowYear ?? '—'}
                            </div>
                            <div className="col-span-2 min-w-0">
                              <FitText
                                maxPx={12}
                                minPx={9}
                                className={
                                  (row.metrics.thaiHouseNature &&
                                    HOUSE_NATURE_COLOR[row.metrics.thaiHouseNature]) ||
                                  'text-zinc-300'
                                }
                              >
                                {row.metrics.thaiHouseName || '—'}
                              </FitText>
                            </div>
                            <div className="col-span-3 min-w-0">
                              <FitText maxPx={11} minPx={9} className="text-amber-300 font-semibold">
                                {row.matchedCategories.length > 0
                                  ? row.matchedCategories.map(c => c.name).join('·')
                                  : '—'}
                              </FitText>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* 子视图 3：历史快照 */}
      {subMode === 'records' && (
        <div className="flex flex-col gap-2">
          {yearMonthRecords.length === 0 ? (
            <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-6 text-center text-xs text-zinc-500">
              暂无快照，点右上「快照」保存
            </div>
          ) : (
            <div className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl divide-y divide-zinc-800/80 overflow-hidden">
              {yearMonthRecords.map(rec => {
                const isOpen = expandedRecordId === rec.id;
                return (
                  <div key={rec.id} className="flex flex-col">
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <button
                        onClick={() => setExpandedRecordId(isOpen ? null : rec.id)}
                        className="flex-1 flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                      >
                        <span className="font-mono tabular-nums text-xs font-black text-amber-300 whitespace-nowrap shrink-0">
                          {rec.year}/{rec.month}
                        </span>
                        <FitText maxPx={12} minPx={9} className="text-zinc-300">
                          {rec.categorySnapshots.length}组 · 档案{rec.totalClients}人 · {formatShortTime(rec.recordedAt)}
                        </FitText>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {confirmDeleteRecId === rec.id ? (
                          <>
                            <button
                              onClick={() => {
                                onDeleteYearMonthRecord(rec.id);
                                setConfirmDeleteRecId(null);
                              }}
                              className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                            >
                              删
                            </button>
                            <button
                              onClick={() => setConfirmDeleteRecId(null)}
                              className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[11px] cursor-pointer"
                            >
                              取消
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => setConfirmDeleteRecId(rec.id)}
                            className="p-1 text-zinc-500 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => setExpandedRecordId(isOpen ? null : rec.id)}
                          className="p-1 text-zinc-400 hover:text-white cursor-pointer"
                        >
                          {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="border-t border-zinc-800/70 px-3.5 py-2 bg-zinc-950/50 divide-y divide-zinc-800/50">
                        {rec.categorySnapshots.map(snap => {
                          const allIds = Array.from(new Set([...snap.matchedIds, ...snap.manualIds]));
                          return (
                            <div key={snap.categoryId} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                              <FitText maxPx={12} minPx={9} className="font-bold text-amber-300 max-w-[35%]">
                                {snap.categoryName}
                              </FitText>
                              <FitText maxPx={11} minPx={9} className="text-zinc-300 text-right flex-1">
                                {allIds.length > 0
                                  ? allIds.map(id => clientMap.get(id)?.name || '已删').join('、')
                                  : '无'}
                              </FitText>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
