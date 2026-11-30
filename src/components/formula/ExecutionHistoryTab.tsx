import React, { useState, useMemo } from 'react';
import {
  Search,
  Trash2,
  ChevronDown,
  ChevronUp,
  UserPlus,
  UserMinus,
  HelpCircle,
} from 'lucide-react';
import type { DestinyFormula, FormulaExecutionLog } from '../../types/formula';
import FitText from './FitText';

interface ExecutionHistoryTabProps {
  executionLogs: FormulaExecutionLog[];
  formulas: DestinyFormula[];
  onClearLogs: () => void;
}

const TRIGGER_LABELS_ZH: Record<FormulaExecutionLog['triggerType'], string> = {
  test: '测试',
  category_sync: '筛选',
  batch_sync: '同步',
  year_month_snapshot: '快照',
};

const STATUS_META: Record<FormulaExecutionLog['status'], { label: string; colorClass: string }> = {
  success: { label: '正常', colorClass: 'text-emerald-400' },
  partial: { label: '缺料', colorClass: 'text-amber-400' },
  error: { label: '异常', colorClass: 'text-rose-400' },
};

function formatShortTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ExecutionHistoryTab({
  executionLogs,
  formulas,
  onClearLogs,
}: ExecutionHistoryTabProps) {
  const [filterFormulaId, setFilterFormulaId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const [detailFilter, setDetailFilter] = useState<'TRUE' | 'UNKNOWN'>('TRUE');
  const [confirmClear, setConfirmClear] = useState(false);

  const formulaOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of formulas) map.set(f.id, f.name);
    for (const log of executionLogs) {
      if (!map.has(log.formulaId)) map.set(log.formulaId, log.formulaName);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [formulas, executionLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return executionLogs.filter(log => {
      if (filterFormulaId !== 'all' && log.formulaId !== filterFormulaId) return false;
      if (q) {
        const hitName = log.formulaName.toLowerCase().includes(q);
        const hitCat = (log.categoryName || '').toLowerCase().includes(q);
        const hitMember = log.clientSummaries.some(
          s => s.result !== 'FALSE' && s.clientName.toLowerCase().includes(q)
        );
        if (!hitName && !hitCat && !hitMember) return false;
      }
      return true;
    });
  }, [executionLogs, filterFormulaId, searchQuery]);

  const latest = executionLogs[0];

  return (
    <div className="flex flex-col gap-3">
      {/* 极简三格统计条（已去除不符合） */}
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-xl px-3 py-2 flex items-baseline justify-between">
          <span className="text-[11px] text-zinc-400 font-bold">次数</span>
          <span className="text-base font-black text-zinc-100 font-mono tabular-nums">
            {executionLogs.length}
          </span>
        </div>
        <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-xl px-3 py-2 flex items-baseline justify-between">
          <span className="text-[11px] text-zinc-400 font-bold">扫描</span>
          <span className="text-base font-black text-amber-300 font-mono tabular-nums">
            {latest?.scannedCount ?? 0}
          </span>
        </div>
        <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-xl px-3 py-2 flex items-baseline justify-between">
          <span className="text-[11px] text-emerald-400/90 font-bold">符合</span>
          <span className="text-base font-black text-emerald-400 font-mono tabular-nums">
            {latest?.matchedCount ?? 0}
          </span>
        </div>
      </div>

      {/* 单排筛选条 */}
      <div className="flex items-center gap-1.5 bg-zinc-900/70 border border-zinc-800/80 rounded-xl px-2.5 py-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="搜记录..."
            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg pl-7 pr-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-amber-400"
          />
        </div>

        <select
          value={filterFormulaId}
          onChange={e => setFilterFormulaId(e.target.value)}
          className="max-w-[120px] bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-xs text-zinc-200 focus:outline-none focus:border-amber-400"
        >
          <option value="all" className="bg-zinc-950">全部</option>
          {formulaOptions.map(f => (
            <option key={f.id} value={f.id} className="bg-zinc-950">
              {f.name}
            </option>
          ))}
        </select>

        {executionLogs.length > 0 && (
          confirmClear ? (
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => {
                  onClearLogs();
                  setConfirmClear(false);
                  setExpandedLogId(null);
                }}
                className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
              >
                确认
              </button>
              <button
                onClick={() => setConfirmClear(false)}
                className="px-2 py-1 rounded bg-zinc-800 text-zinc-300 text-[11px] cursor-pointer whitespace-nowrap"
              >
                取消
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmClear(true)}
              className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-rose-400 cursor-pointer shrink-0"
              title="清空"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )
        )}
      </div>

      {/* 扁平执行记录列表 */}
      {filteredLogs.length === 0 ? (
        <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-6 text-center text-xs text-zinc-500">
          暂无执行记录
        </div>
      ) : (
        <div className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl overflow-hidden">
          <div className="grid grid-cols-12 gap-1.5 px-3 py-2 bg-zinc-950/90 border-b border-zinc-800 text-[11px] font-bold text-zinc-400">
            <div className="col-span-4">方程式</div>
            <div className="col-span-3">时间</div>
            <div className="col-span-2 text-center">符合/扫</div>
            <div className="col-span-2 text-center">状态</div>
            <div className="col-span-1 text-right" />
          </div>

          <div className="divide-y divide-zinc-800/70">
            {filteredLogs.map(log => {
              const isExpanded = expandedLogId === log.id;
              const statusMeta = STATUS_META[log.status];

              // 严格不展示「不符合」分组
              const visibleSummaries = isExpanded
                ? log.clientSummaries.filter(s => s.result === detailFilter)
                : [];

              return (
                <div key={log.id} className="flex flex-col">
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedLogId(isExpanded ? null : log.id);
                      setDetailFilter('TRUE');
                    }}
                    className="w-full grid grid-cols-12 gap-1.5 px-3 py-2.5 items-center text-left hover:bg-zinc-900/90 transition-colors cursor-pointer"
                  >
                    <div className="col-span-4 min-w-0">
                      <FitText maxPx={13} minPx={9} className="font-bold text-zinc-100">
                        {log.formulaName}
                      </FitText>
                      <FitText maxPx={10} minPx={8} className="text-zinc-500 font-mono">
                        V{log.formulaVersion} · {TRIGGER_LABELS_ZH[log.triggerType]} · {log.targetYear}/{log.targetMonth}
                      </FitText>
                    </div>

                    <div className="col-span-3 min-w-0 font-mono tabular-nums">
                      <FitText maxPx={11} minPx={9} className="text-zinc-300">
                        {formatShortTime(log.executedAt)}
                      </FitText>
                      <span className="text-[10px] text-zinc-500">{log.durationMs}ms</span>
                    </div>

                    <div className="col-span-2 text-center font-mono tabular-nums text-xs whitespace-nowrap">
                      <span className="font-bold text-emerald-400">{log.matchedCount}</span>
                      <span className="text-zinc-600">/{log.scannedCount}</span>
                    </div>

                    <div className={`col-span-2 text-center text-xs font-bold whitespace-nowrap ${statusMeta.colorClass}`}>
                      {statusMeta.label}
                    </div>

                    <div className="col-span-1 flex justify-end text-zinc-500">
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-zinc-800/70 bg-zinc-950/60 px-3 py-2.5 flex flex-col gap-2">
                      {log.errorReason && (
                        <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
                          异常：{log.errorReason}
                        </div>
                      )}

                      {(log.addedMembers.length > 0 || log.removedMembers.length > 0) && (
                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          {log.addedMembers.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-emerald-400">
                              <UserPlus className="w-3 h-3" />
                              新增：{log.addedMembers.map(m => m.name).join('、')}
                            </span>
                          )}
                          {log.removedMembers.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-rose-400">
                              <UserMinus className="w-3 h-3" />
                              移出：{log.removedMembers.map(m => m.name).join('、')}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-zinc-400">
                          名单明细
                        </span>
                        {log.unknownCount > 0 && (
                          <div className="inline-flex bg-zinc-900 border border-zinc-800 rounded-lg p-0.5">
                            <button
                              type="button"
                              onClick={() => setDetailFilter('TRUE')}
                              className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                                detailFilter === 'TRUE' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
                              }`}
                            >
                              符合 {log.matchedCount}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDetailFilter('UNKNOWN')}
                              className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                                detailFilter === 'UNKNOWN' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
                              }`}
                            >
                              缺料 {log.unknownCount}
                            </button>
                          </div>
                        )}
                      </div>

                      {visibleSummaries.length === 0 ? (
                        <div className="text-xs text-zinc-500 py-1">无人物</div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {visibleSummaries.map(item => (
                            <span
                              key={item.clientId}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold ${
                                item.result === 'TRUE'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-amber-500/15 text-amber-300'
                              }`}
                              title={item.missingReasons?.join('；')}
                            >
                              {item.result === 'UNKNOWN' && <HelpCircle className="w-3 h-3" />}
                              <span>{item.clientName}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
