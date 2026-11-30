import React, { useState, useMemo } from 'react';
import {
  Plus,
  Trash2,
  Copy,
  FolderPlus,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Search,
  Check,
  Users,
  X,
} from 'lucide-react';
import type { SavedClient } from '../../types';
import type {
  ConditionGroup,
  ConditionLeaf,
  DestinyFormula,
  DestinySystem,
  FormulaNode,
  FormulaOperator,
  YearMode,
} from '../../types/formula';
import {
  getDefaultValueForField,
  getFieldByKey,
  getFieldsBySystem,
  getGroupedFieldsBySystem,
  OPERATOR_LABELS_ZH,
  SYSTEM_LABELS_ZH,
} from '../../utils/destinyFieldRegistry';
import {
  createEmptyCondition,
  createEmptyGroup,
  evaluateFormulaForClient,
  formatFormulaSummaryZh,
  resolveEffectiveYearMonth,
} from '../../utils/formulaEngine';
import { extractClientDestinySnapshot } from '../../utils/destinyProfileExtractor';
import FitText from './FitText';

interface FormulaBuilderTabProps {
  formulas: DestinyFormula[];
  savedClients: SavedClient[];
  onSaveFormula: (formula: DestinyFormula) => void;
  onDuplicateFormula: (formula: DestinyFormula) => void;
  onDeleteFormula: (formulaId: string) => void;
  onInspectClient?: (client: SavedClient) => void;
}

const SYSTEMS: DestinySystem[] = ['bazi', 'astrology', 'numerology', 'houses'];

const HOUSE_NATURE_COLOR: Record<string, string> = {
  大吉: 'text-amber-300',
  吉: 'text-emerald-400',
  中性: 'text-zinc-300',
  凶: 'text-orange-400',
  大凶: 'text-rose-400',
};

function cloneNode<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

// 递归条件组编辑器
interface GroupEditorProps {
  group: ConditionGroup;
  depth: number;
  onChange: (updated: ConditionGroup) => void;
  onRemove?: () => void;
}

function ConditionGroupEditor({ group, depth, onChange, onRemove }: GroupEditorProps) {
  const updateChild = (idx: number, nextChild: FormulaNode) => {
    const nextChildren = [...group.children];
    nextChildren[idx] = nextChild;
    onChange({ ...group, children: nextChildren });
  };

  const removeChild = (idx: number) => {
    const nextChildren = group.children.filter((_, i) => i !== idx);
    onChange({ ...group, children: nextChildren });
  };

  const addCondition = () => {
    onChange({ ...group, children: [...group.children, createEmptyCondition()] });
  };

  const addSubGroup = () => {
    const nextLogic = group.logic === 'AND' ? 'OR' : 'AND';
    onChange({ ...group, children: [...group.children, createEmptyGroup(nextLogic)] });
  };

  return (
    <div
      className={`rounded-xl border p-2.5 sm:p-3 flex flex-col gap-2.5 ${
        depth === 0
          ? 'bg-zinc-950/70 border-amber-500/35'
          : 'bg-zinc-900/70 border-amber-500/25'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex bg-zinc-950 border border-zinc-800 rounded-lg p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onChange({ ...group, logic: 'AND' })}
              className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                group.logic === 'AND'
                  ? 'bg-gold-gradient text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              且
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...group, logic: 'OR' })}
              className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                group.logic === 'OR'
                  ? 'bg-gold-gradient text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              或
            </button>
          </div>

          <button
            type="button"
            onClick={() => onChange({ ...group, negate: !group.negate })}
            className={`px-3 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              group.negate
                ? 'bg-red-600 border-red-500 text-white shadow-sm'
                : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'
            }`}
          >
            非
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={addCondition}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>加条件</span>
          </button>
          {depth < 2 && (
            <button
              type="button"
              onClick={addSubGroup}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-amber-300 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5 shrink-0" />
              <span>加组</span>
            </button>
          )}
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
              title="删除组"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {group.children.length === 0 ? (
        <div className="py-3 px-2 text-center text-xs text-zinc-400">
          未加条件（可直接保存显示所选名单，或点「加条件」筛选）
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {group.children.map((child, idx) => (
            <div key={child.id} className="flex flex-col gap-1.5">
              {idx > 0 && (
                <div className="flex items-center gap-2 px-1">
                  <div className="h-px flex-1 bg-zinc-800/80" />
                  <span className="text-[11px] font-bold text-amber-400">
                    {group.logic === 'AND' ? '且' : '或'}
                  </span>
                  <div className="h-px flex-1 bg-zinc-800/80" />
                </div>
              )}
              {child.type === 'group' ? (
                <ConditionGroupEditor
                  group={child}
                  depth={depth + 1}
                  onChange={updated => updateChild(idx, updated)}
                  onRemove={() => removeChild(idx)}
                />
              ) : (
                <ConditionLeafRow
                  leaf={child}
                  onChange={updated => updateChild(idx, updated)}
                  onRemove={() => removeChild(idx)}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface LeafRowProps {
  leaf: ConditionLeaf;
  onChange: (updated: ConditionLeaf) => void;
  onRemove: () => void;
}

function ConditionLeafRow({ leaf, onChange, onRemove }: LeafRowProps) {
  const fieldDef = getFieldByKey(leaf.fieldKey);
  const currentSystem: DestinySystem = fieldDef?.system || 'bazi';
  const groupedFields = useMemo(() => getGroupedFieldsBySystem(currentSystem), [currentSystem]);
  const allowedOps = fieldDef?.allowedOperators || ['eq', 'neq'];

  const handleSystemChange = (nextSystem: DestinySystem) => {
    const sysFields = getFieldsBySystem(nextSystem);
    const firstField = sysFields[0];
    if (!firstField) return;
    const nextOp = firstField.allowedOperators[0] || 'eq';
    onChange({
      ...leaf,
      fieldKey: firstField.key,
      operator: nextOp,
      value: getDefaultValueForField(firstField, nextOp),
    });
  };

  const handleFieldChange = (nextKey: string) => {
    const nextField = getFieldByKey(nextKey);
    if (!nextField) return;
    const nextOp = nextField.allowedOperators.includes(leaf.operator)
      ? leaf.operator
      : nextField.allowedOperators[0];
    onChange({
      ...leaf,
      fieldKey: nextKey,
      operator: nextOp,
      value: getDefaultValueForField(nextField, nextOp),
    });
  };

  const handleOperatorChange = (nextOp: FormulaOperator) => {
    if (!fieldDef) {
      onChange({ ...leaf, operator: nextOp });
      return;
    }
    let nextVal = leaf.value;
    if (nextOp === 'is_true') nextVal = true;
    else if (nextOp === 'is_false') nextVal = false;
    else if (nextOp === 'in' || nextOp === 'not_in') {
      if (!Array.isArray(leaf.value)) {
        const s = String(leaf.value ?? '').trim();
        nextVal = s ? [s] : fieldDef.options?.[0] ? [fieldDef.options[0]] : [];
      }
    } else if (Array.isArray(leaf.value)) {
      nextVal = leaf.value[0] ?? getDefaultValueForField(fieldDef, nextOp);
    }
    onChange({ ...leaf, operator: nextOp, value: nextVal });
  };

  const toggleMultiOption = (opt: string) => {
    const curArr = Array.isArray(leaf.value) ? leaf.value.map(String) : [];
    const exists = curArr.includes(opt);
    const nextArr = exists ? curArr.filter(v => v !== opt) : [...curArr, opt];
    onChange({ ...leaf, value: nextArr });
  };

  const isMultiOp = leaf.operator === 'in' || leaf.operator === 'not_in';
  const isBoolOp = leaf.operator === 'is_true' || leaf.operator === 'is_false';

  return (
    <div className="bg-zinc-900/90 border border-zinc-800/90 rounded-xl p-2.5 flex flex-col gap-2">
      <div className="grid grid-cols-12 gap-2 items-center">
        {/* 1. 体系 */}
        <div className="col-span-4 sm:col-span-2 min-w-0">
          <select
            value={currentSystem}
            onChange={e => handleSystemChange(e.target.value as DestinySystem)}
            className="w-full min-w-0 px-2 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs sm:text-sm font-bold text-amber-300 focus:outline-none focus:border-amber-400"
          >
            {SYSTEMS.map(sys => (
              <option key={sys} value={sys}>
                {SYSTEM_LABELS_ZH[sys]}
              </option>
            ))}
          </select>
        </div>

        {/* 2. 字段 */}
        <div className="col-span-8 sm:col-span-3 min-w-0">
          <select
            value={leaf.fieldKey}
            onChange={e => handleFieldChange(e.target.value)}
            className="w-full min-w-0 px-2.5 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs sm:text-sm font-semibold text-zinc-100 focus:outline-none focus:border-amber-400"
          >
            {Object.keys(groupedFields).map(grpName => (
              <optgroup key={grpName} label={`── ${grpName} ──`}>
                {groupedFields[grpName].map(f => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        {/* 3. 条件 */}
        <div className="col-span-5 sm:col-span-2 min-w-0">
          <select
            value={leaf.operator}
            onChange={e => handleOperatorChange(e.target.value as FormulaOperator)}
            className="w-full min-w-0 px-2 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs sm:text-sm font-bold text-zinc-200 focus:outline-none focus:border-amber-400"
          >
            {allowedOps.map(op => (
              <option key={op} value={op}>
                {OPERATOR_LABELS_ZH[op]}
              </option>
            ))}
          </select>
        </div>

        {/* 4. 参数值 */}
        <div className="col-span-7 sm:col-span-3 min-w-0">
          {isBoolOp ? (
            <div className="px-2.5 py-2 rounded-lg bg-zinc-950/60 border border-zinc-800 text-xs sm:text-sm text-zinc-400 whitespace-nowrap">
              {leaf.operator === 'is_true' ? '为是' : '为否'}
            </div>
          ) : isMultiOp && fieldDef?.options && fieldDef.options.length > 0 ? (
            <div className="px-2.5 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs sm:text-sm text-zinc-200 truncate">
              {Array.isArray(leaf.value) && leaf.value.length > 0
                ? leaf.value.join('、')
                : '点选下方'}
            </div>
          ) : fieldDef?.options && fieldDef.options.length > 0 && !isMultiOp ? (
            <select
              value={String(leaf.value ?? '')}
              onChange={e => onChange({ ...leaf, value: e.target.value })}
              className="w-full min-w-0 px-2.5 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs sm:text-sm font-semibold text-white focus:outline-none focus:border-amber-400"
            >
              {fieldDef.options.map(opt => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          ) : fieldDef?.valueType === 'number' && !isMultiOp ? (
            <input
              type="number"
              min={fieldDef.min}
              max={fieldDef.max}
              value={String(leaf.value ?? '')}
              onChange={e =>
                onChange({
                  ...leaf,
                  value: e.target.value === '' ? '' : Number(e.target.value),
                })
              }
              placeholder="数值"
              className="w-full min-w-0 px-2.5 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs sm:text-sm font-mono tabular-nums text-white focus:outline-none focus:border-amber-400"
            />
          ) : (
            <input
              type="text"
              value={Array.isArray(leaf.value) ? leaf.value.join('、') : String(leaf.value ?? '')}
              onChange={e =>
                onChange({
                  ...leaf,
                  value: isMultiOp
                    ? e.target.value.split(/[,，、\s]+/).filter(Boolean)
                    : e.target.value,
                })
              }
              placeholder={isMultiOp ? '如：1,5,8' : '数值'}
              className="w-full min-w-0 px-2.5 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs sm:text-sm text-white focus:outline-none focus:border-amber-400"
            />
          )}
        </div>

        {/* 5. 非 & 删除（充裕宽度，绝不挤压遮挡） */}
        <div className="col-span-12 sm:col-span-2 flex items-center justify-end gap-1.5 pt-1 sm:pt-0 border-t border-zinc-800/60 sm:border-t-0">
          <button
            type="button"
            onClick={() => onChange({ ...leaf, negate: !leaf.negate })}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              leaf.negate
                ? 'bg-red-600 border-red-500 text-white shadow-sm'
                : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
            title="取反"
          >
            非
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-rose-400 cursor-pointer shrink-0"
            title="删除"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 多选参数快速点选区 */}
      {isMultiOp && fieldDef?.options && fieldDef.options.length > 0 && (
        <div className="pt-2 border-t border-zinc-800/70 flex flex-wrap gap-1.5">
          {fieldDef.options.map(opt => {
            const selected = Array.isArray(leaf.value) && leaf.value.map(String).includes(opt);
            return (
              <button
                key={opt}
                type="button"
                onClick={() => toggleMultiOption(opt)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  selected
                    ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                {opt}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function FormulaBuilderTab({
  formulas,
  savedClients,
  onSaveFormula,
  onDuplicateFormula,
  onDeleteFormula,
  onInspectClient,
}: FormulaBuilderTabProps) {
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [expandedFormulaId, setExpandedFormulaId] = useState<string | null>(null);

  // 新建/编辑状态
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [formName, setFormName] = useState('');
  const [formYearMode, setFormYearMode] = useState<YearMode>('dynamic');
  const [formFixedYear, setFormFixedYear] = useState<number>(now.getFullYear());
  const [formFixedMonth, setFormFixedMonth] = useState<number>(now.getMonth() + 1);
  const [formScopeMode, setFormScopeMode] = useState<'all' | 'selected'>('all');
  const [formSelectedClientIds, setFormSelectedClientIds] = useState<string[]>([]);
  const [clientFilterSearch, setClientFilterSearch] = useState('');
  const [formRootGroup, setFormRootGroup] = useState<ConditionGroup>(() => createEmptyGroup('AND', false));
  const [formError, setFormError] = useState<string | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const clientMap = useMemo(() => new Map(savedClients.map(c => [c.id, c])), [savedClients]);

  // 实时计算每条方程式在当前年月下的「符合」人物名单与核心命理字段
  const evaluatedFormulas = useMemo(() => {
    const items = formulas.map(formula => {
      const { year: effY, month: effM } = resolveEffectiveYearMonth(
        formula,
        selectedYear,
        selectedMonth
      );

      // 若方程式指定了手动勾选档案范围，仅在该范围内筛选
      const hasCustomScope =
        Array.isArray(formula.targetClientIds) && formula.targetClientIds.length > 0;
      const scopeClients = hasCustomScope
        ? savedClients.filter(c => formula.targetClientIds!.includes(c.id))
        : savedClients;

      const matchedRows: Array<{
        client: SavedClient;
        liunianShiShen: string;
        dayunShiShen: string;
        numFlowYear: string;
        thaiHouseName: string;
        thaiHouseNature: string;
      }> = [];
      let unknownCount = 0;

      for (const client of scopeClients) {
        const res = evaluateFormulaForClient(formula, client, selectedYear, selectedMonth);
        if (res.result === 'TRUE') {
          const snap = extractClientDestinySnapshot(client, effY, effM);
          const f = snap.fields;
          matchedRows.push({
            client,
            liunianShiShen: typeof f['bazi.liunian.shiShen'] === 'string' ? f['bazi.liunian.shiShen'] : '—',
            dayunShiShen: typeof f['bazi.dayun.shiShen'] === 'string' ? f['bazi.dayun.shiShen'] : '—',
            numFlowYear: typeof f['num.flowYear'] === 'number' ? String(f['num.flowYear']) : '—',
            thaiHouseName: typeof f['houses.symbolName'] === 'string' ? f['houses.symbolName'] : '—',
            thaiHouseNature: typeof f['houses.nature'] === 'string' ? f['houses.nature'] : '',
          });
        } else if (res.result === 'UNKNOWN') {
          unknownCount += 1;
        }
      }

      return {
        formula,
        effectiveYear: effY,
        effectiveMonth: effM,
        hasCustomScope,
        scopeCount: scopeClients.length,
        matchedRows,
        unknownCount,
      };
    });

    const maxMatched = Math.max(1, ...items.map(i => i.matchedRows.length));
    return { items, maxMatched };
  }, [formulas, savedClients, selectedYear, selectedMonth]);

  const filteredClientsForScope = useMemo(() => {
    const q = clientFilterSearch.trim().toLowerCase();
    if (!q) return savedClients;
    return savedClients.filter(
      c =>
        c.name.toLowerCase().includes(q) ||
        (c.birthDate || '').includes(q) ||
        (c.phone || '').includes(q)
    );
  }, [savedClients, clientFilterSearch]);

  const openCreateEditor = () => {
    setEditingId(null);
    setFormName('');
    setFormYearMode('dynamic');
    setFormFixedYear(selectedYear);
    setFormFixedMonth(selectedMonth);
    setFormScopeMode('all');
    setFormSelectedClientIds([]);
    setClientFilterSearch('');
    setFormRootGroup(createEmptyGroup('AND', false));
    setFormError(null);
    setIsEditorOpen(true);
  };

  const openEditEditor = (formula: DestinyFormula) => {
    setEditingId(formula.id);
    setFormName(formula.name);
    setFormYearMode(formula.yearMode);
    setFormFixedYear(formula.fixedYear || selectedYear);
    setFormFixedMonth(formula.fixedMonth || selectedMonth);
    const validIds = (formula.targetClientIds || []).filter(id => clientMap.has(id));
    setFormScopeMode(validIds.length > 0 ? 'selected' : 'all');
    setFormSelectedClientIds(validIds);
    setClientFilterSearch('');
    setFormRootGroup(cloneNode(formula.rootGroup));
    setFormError(null);
    setIsEditorOpen(true);
  };

  const toggleScopeClient = (clientId: string) => {
    setFormSelectedClientIds(prev =>
      prev.includes(clientId) ? prev.filter(id => id !== clientId) : [...prev, clientId]
    );
  };

  const handleSave = () => {
    if (!formName.trim()) {
      setFormError('请输入方程式名称');
      return;
    }
    if (formScopeMode === 'selected' && formSelectedClientIds.length === 0) {
      setFormError('请至少勾选一位档案人物，或切换为「全部档案」');
      return;
    }

    const existing = editingId ? formulas.find(f => f.id === editingId) : undefined;
    const timestamp = Date.now();
    const nextId = existing
      ? existing.id
      : `formula_${timestamp}_${Math.random().toString(36).slice(2, 7)}`;

    const formulaToSave: DestinyFormula = existing
      ? {
          ...existing,
          name: formName.trim(),
          yearMode: formYearMode,
          fixedYear: formYearMode === 'fixed' ? formFixedYear : undefined,
          fixedMonth: formYearMode === 'fixed' ? formFixedMonth : undefined,
          targetClientIds:
            formScopeMode === 'selected' ? [...formSelectedClientIds] : undefined,
          rootGroup: cloneNode(formRootGroup),
          updatedAt: timestamp,
        }
      : {
          id: nextId,
          name: formName.trim(),
          description: '',
          yearMode: formYearMode,
          fixedYear: formYearMode === 'fixed' ? formFixedYear : undefined,
          fixedMonth: formYearMode === 'fixed' ? formFixedMonth : undefined,
          targetClientIds:
            formScopeMode === 'selected' ? [...formSelectedClientIds] : undefined,
          rootGroup: cloneNode(formRootGroup),
          version: 1,
          versions: [],
          createdAt: timestamp,
          updatedAt: timestamp,
        };

    onSaveFormula(formulaToSave);
    setIsEditorOpen(false);
    setFormError(null);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* 顶部年月控制 + 新建 */}
      <div className="flex items-center justify-between gap-2 bg-zinc-900/75 border border-zinc-800 rounded-xl px-3 py-2.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => setSelectedYear(y => Math.max(1900, y - 1))}
            className="p-2 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white cursor-pointer shrink-0"
            title="上一年"
          >
            <ChevronLeft className="w-4 h-4" />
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
            className="w-16 bg-zinc-950 border border-zinc-800 rounded-lg py-1.5 text-center text-sm font-mono font-black text-amber-300 tabular-nums focus:outline-none focus:border-amber-400"
          />

          <select
            value={selectedMonth}
            onChange={e => setSelectedMonth(Number(e.target.value))}
            className="bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-sm font-mono font-bold text-zinc-100 focus:outline-none focus:border-amber-400"
          >
            {Array.from({ length: 12 }, (_, idx) => idx + 1).map(m => (
              <option key={m} value={m} className="bg-zinc-950">
                {m}月
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setSelectedYear(y => Math.min(2100, y + 1))}
            className="p-2 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white cursor-pointer shrink-0"
            title="下一年"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              const d = new Date();
              setSelectedYear(d.getFullYear());
              setSelectedMonth(d.getMonth() + 1);
            }}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-bold text-amber-400 hover:border-amber-500/50 cursor-pointer whitespace-nowrap shrink-0 hidden sm:inline-flex"
          >
            本月
          </button>
        </div>

        <button
          type="button"
          onClick={openCreateEditor}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-105 text-zinc-950 text-sm font-black cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>新建</span>
        </button>
      </div>

      {/* 方程式新建/编辑区（支持先手动勾选目标档案再建方程式） */}
      {isEditorOpen && (
        <div className="bg-zinc-900 border border-amber-500/45 rounded-2xl p-4 flex flex-col gap-3.5 shadow-xl">
          <div className="flex items-center justify-between pb-2.5 border-b border-zinc-800">
            <span className="text-base font-black text-white">
              {editingId ? '编辑方程式' : '新建方程式'}
            </span>
            <button
              type="button"
              onClick={() => setIsEditorOpen(false)}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {formError && (
            <div className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-semibold">
              {formError}
            </div>
          )}

          {/* 名称 + 年份模式 */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
            <input
              type="text"
              value={formName}
              onChange={e => setFormName(e.target.value)}
              placeholder="输入名称，例如：吉运爆发 *"
              className="sm:col-span-6 px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm font-bold text-white focus:outline-none focus:border-amber-400"
            />
            <div className="sm:col-span-6 flex flex-wrap items-center gap-2">
              <div className="inline-flex bg-zinc-950 border border-zinc-800 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setFormYearMode('dynamic')}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer whitespace-nowrap ${
                    formYearMode === 'dynamic'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  动态年
                </button>
                <button
                  type="button"
                  onClick={() => setFormYearMode('fixed')}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer whitespace-nowrap ${
                    formYearMode === 'fixed'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  指定年
                </button>
              </div>
              {formYearMode === 'fixed' && (
                <>
                  <input
                    type="number"
                    min={1950}
                    max={2100}
                    value={formFixedYear}
                    onChange={e => setFormFixedYear(Number(e.target.value) || now.getFullYear())}
                    className="w-20 px-2 py-1.5 bg-zinc-950 border border-zinc-700 rounded-lg text-xs font-mono tabular-nums text-amber-300 font-bold"
                  />
                  <select
                    value={formFixedMonth}
                    onChange={e => setFormFixedMonth(Number(e.target.value))}
                    className="px-2 py-1.5 bg-zinc-950 border border-zinc-700 rounded-lg text-xs font-mono text-white"
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map(m => (
                      <option key={m} value={m}>
                        {m}月
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>
          </div>

          {/* 筛选范围：支持先手动勾选指定档案后再套用方程式 */}
          <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-3 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="text-xs sm:text-sm font-bold text-zinc-200">档案范围</span>
              </div>

              <div className="inline-flex bg-zinc-900 border border-zinc-800 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setFormScopeMode('all')}
                  className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer whitespace-nowrap ${
                    formScopeMode === 'all'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  全部档案 ({savedClients.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFormScopeMode('selected')}
                  className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer whitespace-nowrap ${
                    formScopeMode === 'selected'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  手动选人 ({formSelectedClientIds.length})
                </button>
              </div>
            </div>

            {formScopeMode === 'selected' && (
              <div className="flex flex-col gap-2 pt-1">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={clientFilterSearch}
                      onChange={e => setClientFilterSearch(e.target.value)}
                      placeholder="搜姓名或生日..."
                      className="w-full pl-8 pr-3 py-1.5 bg-zinc-900 border border-zinc-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setFormSelectedClientIds(savedClients.map(c => c.id))}
                    className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    全选
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormSelectedClientIds([])}
                    className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-400 text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    清空
                  </button>
                </div>

                {filteredClientsForScope.length === 0 ? (
                  <div className="py-4 text-center text-xs text-zinc-500">无匹配档案</div>
                ) : (
                  <div className="max-h-44 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 pr-0.5">
                    {filteredClientsForScope.map(client => {
                      const checked = formSelectedClientIds.includes(client.id);
                      return (
                        <button
                          key={client.id}
                          type="button"
                          onClick={() => toggleScopeClient(client.id)}
                          className={`px-2.5 py-2 rounded-lg border text-left flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${
                            checked
                              ? 'bg-amber-500/15 border-amber-500/60 text-white'
                              : 'bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          <div className="min-w-0">
                            <FitText maxPx={13} minPx={10} className="font-bold">
                              {client.name}
                            </FitText>
                            <div className="text-[10px] font-mono text-zinc-500">{client.birthDate}</div>
                          </div>
                          {checked && <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 条件组合器 */}
          <ConditionGroupEditor group={formRootGroup} depth={0} onChange={setFormRootGroup} />

          <div className="px-3 py-2 bg-zinc-950/70 border border-zinc-800/70 rounded-lg text-xs text-zinc-300 truncate">
            {formatFormulaSummaryZh(formRootGroup)}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
            <button
              type="button"
              onClick={() => setIsEditorOpen(false)}
              className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-5 py-2 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-105 text-zinc-950 text-xs sm:text-sm font-black cursor-pointer whitespace-nowrap"
            >
              保存
            </button>
          </div>
        </div>
      )}

      {/* 一眼可见的分类人数分布图表（深黑炭灰底 + 金橙强调条） */}
      {evaluatedFormulas.items.length > 0 && (
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-black text-zinc-100">
              {selectedYear}年{selectedMonth}月 符合分布
            </span>
            <span className="text-xs font-mono text-zinc-400 tabular-nums">
              共 {evaluatedFormulas.items.length} 组
            </span>
          </div>

          <div className="flex flex-col gap-2.5">
            {evaluatedFormulas.items.map(({ formula, matchedRows }) => {
              const count = matchedRows.length;
              const pct = Math.round((count / evaluatedFormulas.maxMatched) * 100);
              const isSelected = expandedFormulaId === formula.id;

              return (
                <button
                  key={formula.id}
                  type="button"
                  onClick={() => setExpandedFormulaId(isSelected ? null : formula.id)}
                  className="w-full grid grid-cols-12 items-center gap-2.5 text-left group cursor-pointer"
                >
                  <div className="col-span-4 sm:col-span-4 min-w-0">
                    <FitText
                      maxPx={15}
                      minPx={11}
                      className={`font-black ${
                        isSelected ? 'text-amber-400' : 'text-zinc-100 group-hover:text-amber-300'
                      }`}
                    >
                      {formula.name}
                    </FitText>
                  </div>

                  <div className="col-span-6 sm:col-span-6 h-3 bg-zinc-950 rounded-full overflow-hidden border border-zinc-800">
                    <div
                      className="h-full rounded-full bg-gold-gradient transition-all duration-300"
                      style={{ width: `${count > 0 ? Math.max(8, pct) : 0}%` }}
                    />
                  </div>

                  <div className="col-span-2 text-right font-mono tabular-nums text-sm font-black text-amber-400 whitespace-nowrap">
                    {count} 人
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 方程式卡片列表：深黑炭灰底 + 金橙点缀 + 默认折叠 */}
      {evaluatedFormulas.items.length === 0 ? (
        <div className="bg-zinc-900/60 border border-dashed border-zinc-800 rounded-2xl p-10 text-center flex flex-col items-center gap-3">
          <div className="text-base font-bold text-zinc-200">暂无方程式</div>
          <button
            type="button"
            onClick={openCreateEditor}
            className="px-5 py-2 rounded-xl bg-gold-gradient text-zinc-950 text-sm font-black cursor-pointer"
          >
            新建方程式
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {evaluatedFormulas.items.map(
            (
              {
                formula,
                effectiveYear,
                effectiveMonth,
                hasCustomScope,
                scopeCount,
                matchedRows,
                unknownCount,
              },
              formulaIdx
            ) => {
              const isExpanded = expandedFormulaId === formula.id;
              const isDeleting = confirmDeleteId === formula.id;

              return (
                <div
                  key={formula.id}
                  className="bg-zinc-900/85 border border-zinc-800 rounded-2xl overflow-hidden"
                >
                  {/* 卡片头部：深灰沉稳底 + 显眼大标题 + 金橙人数 */}
                  <div className="px-3.5 sm:px-4 py-3.5 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedFormulaId(isExpanded ? null : formula.id)}
                        className="flex-1 flex items-center gap-2 min-w-0 text-left cursor-pointer"
                      >
                        <span className="text-xs font-mono font-bold tabular-nums text-zinc-500 shrink-0">
                          {formulaIdx + 1}.
                        </span>
                        <FitText
                          maxPx={18}
                          minPx={13}
                          className="font-black text-white tracking-tight"
                        >
                          {formula.name}
                        </FitText>
                        <span className="text-base font-black font-mono tabular-nums text-amber-400 whitespace-nowrap shrink-0">
                          {matchedRows.length} 人
                        </span>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditEditor(formula)}
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-bold cursor-pointer whitespace-nowrap"
                        >
                          编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateFormula(formula)}
                          className="p-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
                          title="复制"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        {isDeleting ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteFormula(formula.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                            >
                              删
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1.5 rounded-lg bg-zinc-800 text-zinc-300 text-xs cursor-pointer whitespace-nowrap"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(formula.id)}
                            className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-500 hover:text-rose-400 cursor-pointer"
                            title="删除"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpandedFormulaId(isExpanded ? null : formula.id)}
                          className="p-1.5 text-zinc-400 hover:text-white cursor-pointer"
                        >
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* 次要元数据与规则一行清晰展示 */}
                    <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                      <FitText maxPx={12} minPx={10} className="text-zinc-400 flex-1">
                        {formatFormulaSummaryZh(formula.rootGroup)}
                      </FitText>
                      <span className="font-mono tabular-nums text-[11px] text-zinc-500 whitespace-nowrap shrink-0">
                        {hasCustomScope ? `指定${scopeCount}人` : '全档案'} ·{' '}
                        {formula.yearMode === 'fixed'
                          ? `${effectiveYear}/${effectiveMonth}`
                          : '动态'}
                      </span>
                    </div>
                  </div>

                  {/* 展开：沉稳深灰列头 + 带排序号码的防挤压列表 */}
                  {isExpanded && (
                    <div className="border-t border-zinc-800 bg-zinc-950/75">
                      {matchedRows.length === 0 ? (
                        <div className="py-6 text-center text-sm text-zinc-500">
                          {effectiveYear}年{effectiveMonth}月暂无符合人物
                          {unknownCount > 0 && (
                            <span className="block text-xs text-amber-400/80 mt-1">
                              另有 {unknownCount} 人因缺出生时辰/性别未计入
                            </span>
                          )}
                        </div>
                      ) : (
                        <>
                          {/* 精确列宽布局，避免手机端任何文字重叠或挤成一团 */}
                          <div className="grid grid-cols-[20px_minmax(0,1.25fr)_minmax(0,0.85fr)_minmax(0,0.85fr)_22px_minmax(0,1.05fr)_44px] sm:grid-cols-[28px_minmax(0,1.4fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_30px_minmax(0,1.1fr)_68px] gap-1.5 sm:gap-2.5 px-2.5 sm:px-4 py-2 bg-zinc-950 border-b border-zinc-800/90 text-[11px] sm:text-xs font-bold text-zinc-400 items-center">
                            <div className="text-center">#</div>
                            <div className="min-w-0 truncate">姓名</div>
                            <div className="min-w-0 truncate">流年</div>
                            <div className="min-w-0 truncate">大运</div>
                            <div className="text-center">数</div>
                            <div className="min-w-0 truncate">命宫</div>
                            <div className="text-center">命盘</div>
                          </div>

                          <div className="divide-y divide-zinc-800/60">
                            {matchedRows.map((row, rowIdx) => (
                              <div
                                key={row.client.id}
                                className="grid grid-cols-[20px_minmax(0,1.25fr)_minmax(0,0.85fr)_minmax(0,0.85fr)_22px_minmax(0,1.05fr)_44px] sm:grid-cols-[28px_minmax(0,1.4fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_30px_minmax(0,1.1fr)_68px] gap-1.5 sm:gap-2.5 px-2.5 sm:px-4 py-2.5 items-center hover:bg-zinc-900/60 transition-colors"
                              >
                                <div className="text-center font-mono tabular-nums text-[11px] sm:text-xs font-bold text-zinc-500">
                                  {rowIdx + 1}
                                </div>
                                <div className="min-w-0 overflow-hidden">
                                  <FitText maxPx={14} minPx={10} className="font-bold text-white">
                                    {row.client.name}
                                  </FitText>
                                </div>
                                <div className="min-w-0 overflow-hidden">
                                  <FitText maxPx={13} minPx={9} className="font-semibold text-zinc-200">
                                    {row.liunianShiShen}
                                  </FitText>
                                </div>
                                <div className="min-w-0 overflow-hidden">
                                  <FitText maxPx={13} minPx={9} className="text-zinc-300">
                                    {row.dayunShiShen}
                                  </FitText>
                                </div>
                                <div className="text-center font-mono tabular-nums text-xs sm:text-sm font-black text-amber-400">
                                  {row.numFlowYear}
                                </div>
                                <div className="min-w-0 overflow-hidden">
                                  <FitText
                                    maxPx={13}
                                    minPx={9}
                                    className={`font-semibold ${
                                      HOUSE_NATURE_COLOR[row.thaiHouseNature] || 'text-zinc-300'
                                    }`}
                                  >
                                    {row.thaiHouseName}
                                  </FitText>
                                </div>
                                <div className="flex justify-center">
                                  {onInspectClient && (
                                    <button
                                      type="button"
                                      onClick={() => onInspectClient(row.client)}
                                      className="w-full inline-flex items-center justify-center gap-1 px-1.5 sm:px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-amber-500/60 text-amber-400 text-[11px] sm:text-xs font-bold cursor-pointer whitespace-nowrap"
                                    >
                                      <span>看盘</span>
                                      <ExternalLink className="w-3 h-3 hidden sm:inline shrink-0" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>

                          {unknownCount > 0 && (
                            <div className="px-3.5 sm:px-4 py-2 border-t border-zinc-800/70 text-xs text-amber-400/80">
                              另有 {unknownCount} 人因缺出生时辰或性别资料未判定
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            }
          )}
        </div>
      )}
    </div>
  );
}
