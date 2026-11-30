import React, { useState, useMemo } from 'react';
import {
  Plus,
  RefreshCw,
  Edit3,
  Trash2,
  UserPlus,
  UserMinus,
  Search,
  ExternalLink,
  X,
  Check,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { SavedClient } from '../../types';
import type {
  DestinyCategory,
  DestinyFormula,
  FormulaExecutionLog,
} from '../../types/formula';
import { executeFormulaBatch } from '../../utils/formulaEngine';
import FitText from './FitText';

interface CategoryManagerTabProps {
  categories: DestinyCategory[];
  formulas: DestinyFormula[];
  savedClients: SavedClient[];
  onSaveCategory: (category: DestinyCategory) => void;
  onDeleteCategory: (categoryId: string) => void;
  onBatchUpdateCategories: (updatedCategories: DestinyCategory[], logs: FormulaExecutionLog[]) => void;
  onInspectClient?: (client: SavedClient) => void;
}

const COLOR_OPTIONS: Array<{
  key: DestinyCategory['color'];
  label: string;
  textClass: string;
  barClass: string;
  dotClass: string;
}> = [
  { key: 'amber', label: '金橙', textClass: 'text-amber-400', barClass: 'from-amber-400 to-orange-500', dotClass: 'bg-amber-400' },
  { key: 'emerald', label: '翠绿', textClass: 'text-emerald-400', barClass: 'from-emerald-400 to-teal-500', dotClass: 'bg-emerald-400' },
  { key: 'sky', label: '天蓝', textClass: 'text-sky-400', barClass: 'from-sky-400 to-blue-500', dotClass: 'bg-sky-400' },
  { key: 'rose', label: '朱红', textClass: 'text-rose-400', barClass: 'from-rose-400 to-red-500', dotClass: 'bg-rose-400' },
  { key: 'purple', label: '紫韵', textClass: 'text-purple-400', barClass: 'from-purple-400 to-violet-500', dotClass: 'bg-purple-400' },
  { key: 'zinc', label: '玄灰', textClass: 'text-zinc-300', barClass: 'from-zinc-400 to-zinc-500', dotClass: 'bg-zinc-400' },
];

export default function CategoryManagerTab({
  categories,
  formulas,
  savedClients,
  onSaveCategory,
  onDeleteCategory,
  onBatchUpdateCategories,
  onInspectClient,
}: CategoryManagerTabProps) {
  const now = new Date();
  const [syncYear, setSyncYear] = useState<number>(now.getFullYear());
  const [syncMonth, setSyncMonth] = useState<number>(now.getMonth() + 1);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formColor, setFormColor] = useState<DestinyCategory['color']>('amber');
  const [formFormulaId, setFormFormulaId] = useState<string>('');
  const [formAutoSync, setFormAutoSync] = useState<boolean>(true);
  const [formError, setFormError] = useState<string | null>(null);

  const [addingMemberCatId, setAddingMemberCatId] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [expandedCatId, setExpandedCatId] = useState<string | null>(categories[0]?.id || null);

  const clientMap = useMemo(() => new Map(savedClients.map(c => [c.id, c])), [savedClients]);
  const formulaMap = useMemo(() => new Map(formulas.map(f => [f.id, f])), [formulas]);

  const categoryStats = useMemo(() => {
    const rows = categories.map(cat => {
      const validAuto = cat.autoMemberIds.filter(id => clientMap.has(id));
      const validManual = cat.manualMemberIds.filter(id => clientMap.has(id));
      const allIds = Array.from(new Set([...validAuto, ...validManual]));
      const colorCfg = COLOR_OPTIONS.find(o => o.key === cat.color) || COLOR_OPTIONS[0];
      return { cat, validAuto, validManual, allIds, colorCfg };
    });
    const maxCount = Math.max(1, ...rows.map(r => r.allIds.length));
    return { rows, maxCount };
  }, [categories, clientMap]);

  const openCreateModal = () => {
    setEditingCategoryId(null);
    setFormName('');
    setFormDesc('');
    setFormColor('amber');
    setFormFormulaId('');
    setFormAutoSync(true);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (cat: DestinyCategory) => {
    setEditingCategoryId(cat.id);
    setFormName(cat.name);
    setFormDesc(cat.description);
    setFormColor(cat.color);
    setFormFormulaId(cat.formulaId || '');
    setFormAutoSync(cat.autoSync);
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSaveModal = () => {
    if (!formName.trim()) {
      setFormError('请输入名称');
      return;
    }
    const existing = editingCategoryId
      ? categories.find(c => c.id === editingCategoryId)
      : undefined;
    const timestamp = Date.now();

    const nextCat: DestinyCategory = existing
      ? {
          ...existing,
          name: formName.trim(),
          description: formDesc.trim(),
          color: formColor,
          formulaId: formFormulaId || undefined,
          autoSync: Boolean(formFormulaId) && formAutoSync,
          updatedAt: timestamp,
        }
      : {
          id: `cat_${timestamp}_${Math.random().toString(36).slice(2, 7)}`,
          name: formName.trim(),
          description: formDesc.trim(),
          color: formColor,
          formulaId: formFormulaId || undefined,
          autoSync: Boolean(formFormulaId) && formAutoSync,
          autoMemberIds: [],
          manualMemberIds: [],
          createdAt: timestamp,
          updatedAt: timestamp,
        };

    onSaveCategory(nextCat);
    setExpandedCatId(nextCat.id);
    setIsModalOpen(false);
  };

  const handleSyncSingleCategory = (cat: DestinyCategory) => {
    if (!cat.formulaId) return;
    const formula = formulaMap.get(cat.formulaId);
    if (!formula) {
      setSyncFeedback('关联方程式不存在');
      return;
    }

    const batch = executeFormulaBatch({
      formula,
      clients: savedClients,
      targetYear: syncYear,
      targetMonth: syncMonth,
      triggerType: 'category_sync',
      previousMemberIds: cat.autoMemberIds,
      categoryId: cat.id,
      categoryName: cat.name,
    });

    const updatedCat: DestinyCategory = {
      ...cat,
      autoMemberIds: batch.matchedIds,
      lastSyncedAt: Date.now(),
      lastSyncedYear: batch.log.targetYear,
      lastSyncedMonth: batch.log.targetMonth,
      updatedAt: Date.now(),
    };

    onBatchUpdateCategories(
      categories.map(c => (c.id === cat.id ? updatedCat : c)),
      [batch.log]
    );
    setExpandedCatId(cat.id);
    setSyncFeedback(`${cat.name}：符合 ${batch.matchedIds.length} 人（+${batch.addedMembers.length} / -${batch.removedMembers.length}）`);
  };

  const handleSyncAllCategories = () => {
    const linked = categories.filter(c => c.formulaId && formulaMap.has(c.formulaId));
    if (linked.length === 0) {
      setSyncFeedback('暂无可同步分类');
      return;
    }

    const logs: FormulaExecutionLog[] = [];
    let totalMatched = 0;

    const updatedList = categories.map(cat => {
      if (!cat.formulaId) return cat;
      const formula = formulaMap.get(cat.formulaId);
      if (!formula) return cat;

      const batch = executeFormulaBatch({
        formula,
        clients: savedClients,
        targetYear: syncYear,
        targetMonth: syncMonth,
        triggerType: 'batch_sync',
        previousMemberIds: cat.autoMemberIds,
        categoryId: cat.id,
        categoryName: cat.name,
      });

      logs.push(batch.log);
      totalMatched += batch.matchedIds.length;

      return {
        ...cat,
        autoMemberIds: batch.matchedIds,
        lastSyncedAt: Date.now(),
        lastSyncedYear: batch.log.targetYear,
        lastSyncedMonth: batch.log.targetMonth,
        updatedAt: Date.now(),
      };
    });

    onBatchUpdateCategories(updatedList, logs);
    setSyncFeedback(`已同步 ${logs.length} 组，共符合 ${totalMatched} 人次`);
  };

  const handleToggleManualMember = (cat: DestinyCategory, clientId: string) => {
    const exists = cat.manualMemberIds.includes(clientId);
    const nextManual = exists
      ? cat.manualMemberIds.filter(id => id !== clientId)
      : [...cat.manualMemberIds, clientId];
    onSaveCategory({
      ...cat,
      manualMemberIds: nextManual,
      updatedAt: Date.now(),
    });
  };

  const addingCategory = addingMemberCatId
    ? categories.find(c => c.id === addingMemberCatId) || null
    : null;

  const filteredClientsForPicker = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return savedClients;
    return savedClients.filter(
      c => c.name.toLowerCase().includes(q) || (c.phone && c.phone.includes(q))
    );
  }, [savedClients, memberSearch]);

  return (
    <div className="flex flex-col gap-3">
      {/* 单排控制条：年月 + 同步 + 新建 */}
      <div className="flex items-center justify-between gap-2 bg-zinc-900/70 border border-zinc-800/80 rounded-xl px-3 py-2">
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={1950}
            max={2100}
            value={syncYear}
            onChange={e => setSyncYear(Number(e.target.value) || now.getFullYear())}
            className="w-16 px-2 py-1 bg-zinc-950 border border-zinc-800 rounded-lg text-xs font-mono tabular-nums text-amber-300 font-bold text-center focus:outline-none focus:border-amber-400"
          />
          <select
            value={syncMonth}
            onChange={e => setSyncMonth(Number(e.target.value))}
            className="px-2 py-1 bg-zinc-950 border border-zinc-800 rounded-lg text-xs font-mono text-zinc-200 focus:outline-none focus:border-amber-400"
          >
            {Array.from({ length: 12 }, (_, i) => i + 1).map(m => (
              <option key={m} value={m}>
                {m}月
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleSyncAllCategories}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-amber-300 text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>同步</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-105 text-zinc-950 text-xs font-black cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新建</span>
          </button>
        </div>
      </div>

      {syncFeedback && (
        <div className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center justify-between gap-2">
          <FitText maxPx={12} minPx={9}>{syncFeedback}</FitText>
          <button
            type="button"
            onClick={() => setSyncFeedback(null)}
            className="text-emerald-400 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 一眼可见的分类人数分布图表 */}
      {categories.length > 0 && (
        <div className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-3.5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-zinc-200">分布图</span>
            <span className="text-[11px] font-mono tabular-nums text-zinc-500">
              {categories.length} 组 · 档案 {savedClients.length} 人
            </span>
          </div>

          <div className="flex flex-col gap-2">
            {categoryStats.rows.map(({ cat, allIds, colorCfg }) => {
              const pct = savedClients.length > 0
                ? Math.round((allIds.length / Math.max(1, categoryStats.maxCount)) * 100)
                : 0;
              const isSelected = expandedCatId === cat.id;

              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setExpandedCatId(isSelected ? null : cat.id)}
                  className="w-full grid grid-cols-12 items-center gap-2 text-left group cursor-pointer"
                >
                  <div className="col-span-4 sm:col-span-3 min-w-0">
                    <FitText
                      maxPx={12}
                      minPx={9}
                      className={`font-bold ${isSelected ? colorCfg.textClass : 'text-zinc-300 group-hover:text-white'}`}
                    >
                      {cat.name}
                    </FitText>
                  </div>

                  <div className="col-span-6 sm:col-span-7 h-2.5 bg-zinc-950 rounded-full overflow-hidden border border-zinc-800/80">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${colorCfg.barClass} transition-all duration-300`}
                      style={{ width: `${allIds.length > 0 ? Math.max(8, pct) : 0}%` }}
                    />
                  </div>

                  <div className="col-span-2 text-right font-mono tabular-nums text-xs font-bold text-zinc-200 whitespace-nowrap">
                    {allIds.length} 人
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 扁平分类清单 */}
      {categories.length === 0 ? (
        <div className="bg-zinc-900/50 border border-dashed border-zinc-800 rounded-xl p-8 text-center flex flex-col items-center gap-2.5">
          <div className="text-sm font-bold text-zinc-300">暂无分类</div>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 text-zinc-950 text-xs font-black cursor-pointer"
          >
            新建
          </button>
        </div>
      ) : (
        <div className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl divide-y divide-zinc-800/80 overflow-hidden">
          {categoryStats.rows.map(({ cat, validAuto, validManual, allIds, colorCfg }) => {
            const linkedFormula = cat.formulaId ? formulaMap.get(cat.formulaId) : undefined;
            const isExpanded = expandedCatId === cat.id;
            const isDeleting = confirmDeleteId === cat.id;
            const validMembers = allIds
              .map(id => ({
                client: clientMap.get(id)!,
                isAuto: validAuto.includes(id),
                isManual: validManual.includes(id),
              }))
              .filter(m => Boolean(m.client));

            return (
              <div key={cat.id} className="flex flex-col">
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-zinc-900/90 transition-colors">
                  <button
                    type="button"
                    onClick={() => setExpandedCatId(isExpanded ? null : cat.id)}
                    className="flex-1 flex items-center gap-2 min-w-0 text-left cursor-pointer"
                  >
                    <span className={`w-2 h-2 rounded-sm shrink-0 ${colorCfg.dotClass}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <FitText maxPx={14} minPx={10} className={`font-bold ${colorCfg.textClass}`}>
                          {cat.name}
                        </FitText>
                        <span className="text-xs font-mono tabular-nums text-zinc-300 font-bold whitespace-nowrap shrink-0">
                          {allIds.length}人
                        </span>
                        {linkedFormula && (
                          <span className="text-[11px] text-zinc-500 truncate hidden sm:inline">
                            · {linkedFormula.name}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    {linkedFormula && (
                      <button
                        type="button"
                        onClick={() => handleSyncSingleCategory(cat)}
                        className="px-2 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>筛选</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAddingMemberCatId(cat.id);
                        setMemberSearch('');
                      }}
                      className="px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <UserPlus className="w-3 h-3" />
                      <span>加人</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(cat)}
                      className="p-1.5 rounded-md bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
                      title="编辑"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    {isDeleting ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteCategory(cat.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                        >
                          删
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 rounded bg-zinc-800 text-zinc-300 text-[11px] cursor-pointer"
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(cat.id)}
                        className="p-1.5 rounded-md text-zinc-500 hover:text-rose-400 cursor-pointer"
                        title="删除"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpandedCatId(isExpanded ? null : cat.id)}
                      className="p-1 text-zinc-500 hover:text-white cursor-pointer"
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* 展开成员紧凑表格 */}
                {isExpanded && (
                  <div className="bg-zinc-950/60 border-t border-zinc-800/70 px-3.5 py-2">
                    {validMembers.length === 0 ? (
                      <div className="py-3 text-center text-xs text-zinc-500">
                        暂无名单，点「{linkedFormula ? '筛选' : '加人'}」更新
                      </div>
                    ) : (
                      <div className="divide-y divide-zinc-800/50">
                        {validMembers.map(({ client, isAuto, isManual }) => (
                          <div
                            key={client.id}
                            className="py-1.5 grid grid-cols-12 items-center gap-2 text-xs"
                          >
                            <div className="col-span-4 min-w-0">
                              <FitText maxPx={13} minPx={10} className="font-bold text-zinc-100">
                                {client.name}
                              </FitText>
                            </div>
                            <div className="col-span-4 font-mono tabular-nums text-[11px] text-zinc-400 whitespace-nowrap">
                              {client.birthDate}
                            </div>
                            <div className="col-span-2 text-[11px] text-zinc-400 whitespace-nowrap">
                              {isAuto && isManual ? '自+手' : isAuto ? '自动' : '手动'}
                            </div>
                            <div className="col-span-2 flex items-center justify-end gap-1">
                              {onInspectClient && (
                                <button
                                  type="button"
                                  onClick={() => onInspectClient(client)}
                                  className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-amber-300 hover:border-amber-500/50 text-[11px] font-bold cursor-pointer whitespace-nowrap"
                                >
                                  看盘
                                </button>
                              )}
                              {isManual && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleManualMember(cat, client.id)}
                                  className="p-1 text-zinc-500 hover:text-rose-400 cursor-pointer"
                                  title="移出"
                                >
                                  <UserMinus className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 新建/编辑分类弹窗 */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {editingCategoryId ? '编辑分类' : '新建分类'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 flex flex-col gap-3">
              {formError && (
                <div className="px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-semibold">
                  {formError}
                </div>
              )}

              <input
                type="text"
                value={formName}
                onChange={e => setFormName(e.target.value)}
                placeholder="分类名称 *"
                className="px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
              />

              <div className="grid grid-cols-6 gap-1.5">
                {COLOR_OPTIONS.map(opt => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setFormColor(opt.key)}
                    className={`py-1.5 rounded-lg border text-[11px] font-bold flex flex-col items-center gap-1 cursor-pointer ${
                      formColor === opt.key
                        ? 'bg-zinc-800 border-amber-400 text-white'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                    }`}
                  >
                    <span className={`w-2.5 h-2.5 rounded-sm ${opt.dotClass}`} />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>

              <select
                value={formFormulaId}
                onChange={e => setFormFormulaId(e.target.value)}
                className="px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
              >
                <option value="">纯手动（不关联方程式）</option>
                {formulas.map(f => (
                  <option key={f.id} value={f.id}>
                    {f.name}（V{f.version} · {f.yearMode === 'fixed' ? '指定' : '动态'}）
                  </option>
                ))}
              </select>

              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-300 text-xs font-bold cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleSaveModal}
                  className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 text-zinc-950 text-xs font-black cursor-pointer"
                >
                  保存
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 手动加人弹窗 */}
      {addingCategory && (
        <div className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[80vh]">
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
              <FitText maxPx={14} minPx={11} className="font-bold text-white">
                加人 · {addingCategory.name}
              </FitText>
              <button
                type="button"
                onClick={() => setAddingMemberCatId(null)}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-2.5 border-b border-zinc-800">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={e => setMemberSearch(e.target.value)}
                  placeholder="搜姓名..."
                  className="w-full pl-8 pr-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="p-2 overflow-y-auto flex-1 divide-y divide-zinc-800/60">
              {filteredClientsForPicker.length === 0 ? (
                <div className="py-6 text-center text-xs text-zinc-500">无档案</div>
              ) : (
                filteredClientsForPicker.map(client => {
                  const isManual = addingCategory.manualMemberIds.includes(client.id);
                  return (
                    <button
                      key={client.id}
                      type="button"
                      onClick={() => handleToggleManualMember(addingCategory, client.id)}
                      className="w-full px-2.5 py-2 text-left flex items-center justify-between gap-2 hover:bg-zinc-800/60 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <FitText maxPx={13} minPx={10} className="font-bold text-zinc-100">
                          {client.name}
                        </FitText>
                        <div className="text-[11px] text-zinc-500 font-mono">{client.birthDate}</div>
                      </div>
                      <span
                        className={`text-xs font-bold shrink-0 flex items-center gap-1 whitespace-nowrap ${
                          isManual ? 'text-amber-400' : 'text-zinc-500'
                        }`}
                      >
                        {isManual ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>已加</span>
                          </>
                        ) : (
                          <span>加入</span>
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="p-2.5 border-t border-zinc-800 flex justify-end">
              <button
                type="button"
                onClick={() => setAddingMemberCatId(null)}
                className="px-4 py-1.5 rounded-lg bg-amber-500 text-zinc-950 text-xs font-black cursor-pointer"
              >
                完成
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
