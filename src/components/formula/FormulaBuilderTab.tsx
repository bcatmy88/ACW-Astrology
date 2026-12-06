import React, { useState, useMemo, useRef } from 'react';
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
  UserPlus,
  Database,
  GripVertical,
} from 'lucide-react';
import type { SavedClient } from '../../types';
import type {
  ConditionGroup,
  ConditionLeaf,
  DestinyFormula,
  DestinySystem,
  FormulaCardColor,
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
  onReorderFormulas: (orderedIds: string[]) => void;
  onInspectClient?: (client: SavedClient) => void;
  expandedFormulaId?: string | null;
  onChangeExpandedFormulaId?: (id: string | null) => void;
  selectedYear?: number;
  onChangeSelectedYear?: (year: number) => void;
  selectedMonth?: number;
  onChangeSelectedMonth?: (month: number) => void;
}

const SYSTEMS: DestinySystem[] = ['bazi', 'astrology', 'numerology', 'houses'];

const CARD_COLOR_THEMES: Record<
  FormulaCardColor,
  {
    label: string;
    swatch: string;
    card: string;
    divider: string;
    tableHead: string;
    titleText: string;
    countText: string;
  }
> = {
  default: {
    label: '默认',
    swatch: 'bg-zinc-500',
    card: 'bg-zinc-900/85 border-zinc-800',
    divider: 'border-zinc-800',
    tableHead: 'bg-zinc-950 border-zinc-800/90 text-zinc-400',
    titleText: 'text-white',
    countText: 'text-amber-400',
  },
  red: {
    label: '红色',
    swatch: 'bg-red-500',
    card: 'bg-red-950/35 border-red-500/45',
    divider: 'border-red-500/30',
    tableHead: 'bg-red-950/60 border-red-500/30 text-red-200',
    titleText: 'text-red-400',
    countText: 'text-red-400',
  },
  cyan: {
    label: '青色',
    swatch: 'bg-cyan-400',
    card: 'bg-cyan-950/35 border-cyan-500/45',
    divider: 'border-cyan-500/30',
    tableHead: 'bg-cyan-950/60 border-cyan-500/30 text-cyan-200',
    titleText: 'text-cyan-400',
    countText: 'text-cyan-400',
  },
  amber: {
    label: '金橙',
    swatch: 'bg-amber-400',
    card: 'bg-amber-950/30 border-amber-500/45',
    divider: 'border-amber-500/30',
    tableHead: 'bg-amber-950/55 border-amber-500/30 text-amber-200',
    titleText: 'text-amber-400',
    countText: 'text-amber-400',
  },
  emerald: {
    label: '绿色',
    swatch: 'bg-emerald-400',
    card: 'bg-emerald-950/35 border-emerald-500/45',
    divider: 'border-emerald-500/30',
    tableHead: 'bg-emerald-950/60 border-emerald-500/30 text-emerald-200',
    titleText: 'text-emerald-400',
    countText: 'text-emerald-400',
  },
  purple: {
    label: '紫色',
    swatch: 'bg-purple-400',
    card: 'bg-purple-950/35 border-purple-500/45',
    divider: 'border-purple-500/30',
    tableHead: 'bg-purple-950/60 border-purple-500/30 text-purple-200',
    titleText: 'text-purple-400',
    countText: 'text-purple-400',
  },
  blue: {
    label: '蓝色',
    swatch: 'bg-blue-400',
    card: 'bg-blue-950/35 border-blue-500/45',
    divider: 'border-blue-500/30',
    tableHead: 'bg-blue-950/60 border-blue-500/30 text-blue-200',
    titleText: 'text-blue-400',
    countText: 'text-blue-400',
  },
};

const COLOR_ORDER: FormulaCardColor[] = [
  'default',
  'red',
  'cyan',
  'amber',
  'emerald',
  'purple',
  'blue',
];

function isCreatedToday(createdAt: unknown, startOfTodayMs: number, endOfTodayMs: number): boolean {
  if (createdAt === undefined || createdAt === null) return false;
  let ms = NaN;
  if (typeof createdAt === 'number') {
    ms = createdAt;
  } else if (typeof createdAt === 'string') {
    const parsed = Date.parse(createdAt);
    ms = Number.isNaN(parsed) ? Number(createdAt) : parsed;
  } else if (typeof createdAt === 'object') {
    const obj = createdAt as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') ms = obj.toMillis();
    else if (typeof obj.seconds === 'number') ms = obj.seconds * 1000;
  }
  return Number.isFinite(ms) && ms >= startOfTodayMs && ms <= endOfTodayMs;
}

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
  onReorderFormulas,
  onInspectClient,
  expandedFormulaId: controlledExpandedFormulaId,
  onChangeExpandedFormulaId,
  selectedYear: controlledSelectedYear,
  onChangeSelectedYear,
  selectedMonth: controlledSelectedMonth,
  onChangeSelectedMonth,
}: FormulaBuilderTabProps) {
  const now = new Date();
  const [localSelectedYear, setLocalSelectedYear] = useState<number>(now.getFullYear());
  const [localSelectedMonth, setLocalSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [localExpandedFormulaId, setLocalExpandedFormulaId] = useState<string | null>(null);
  const [expandedRowLimit, setExpandedRowLimit] = useState<number>(80);
  const [scopeRenderLimit, setScopeRenderLimit] = useState<number>(90);

  const selectedYear = controlledSelectedYear ?? localSelectedYear;
  const selectedMonth = controlledSelectedMonth ?? localSelectedMonth;
  const expandedFormulaId =
    controlledExpandedFormulaId !== undefined
      ? controlledExpandedFormulaId
      : localExpandedFormulaId;

  const setSelectedYear = (val: number | ((prev: number) => number)) => {
    const next = typeof val === 'function' ? val(selectedYear) : val;
    setLocalSelectedYear(next);
    onChangeSelectedYear?.(next);
  };

  const setSelectedMonth = (val: number | ((prev: number) => number)) => {
    const next = typeof val === 'function' ? val(selectedMonth) : val;
    setLocalSelectedMonth(next);
    onChangeSelectedMonth?.(next);
  };

  const setExpandedFormulaId = (val: string | null) => {
    setLocalExpandedFormulaId(val);
    onChangeExpandedFormulaId?.(val);
  };

  // 拖拽排序状态（兼容电脑鼠标与手机触控）
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState<number>(0);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const dragStateRef = useRef<{ id: string; startY: number } | null>(null);

  const handleDragHandlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    formulaId: string
  ) => {
    if (formulas.length < 2) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported
    }
    dragStateRef.current = { id: formulaId, startY: e.clientY };
    setDraggedId(formulaId);
    setDragOffsetY(0);
  };

  const handleDragHandlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    if (!state) return;

    const currentIds = formulas.map(f => f.id);
    const curIdx = currentIds.indexOf(state.id);
    if (curIdx === -1) return;

    const CARD_GAP_PX = 12; // gap-3
    let nextStartY = state.startY;
    let swapped = false;

    if (curIdx > 0) {
      const prevEl = cardRefs.current[currentIds[curIdx - 1]];
      if (prevEl) {
        const prevRect = prevEl.getBoundingClientRect();
        if (e.clientY < prevRect.top + prevRect.height * 0.55) {
          const nextIds = [...currentIds];
          [nextIds[curIdx - 1], nextIds[curIdx]] = [nextIds[curIdx], nextIds[curIdx - 1]];
          onReorderFormulas(nextIds);
          nextStartY -= prevRect.height + CARD_GAP_PX;
          swapped = true;
        }
      }
    }

    if (!swapped && curIdx < currentIds.length - 1) {
      const nextEl = cardRefs.current[currentIds[curIdx + 1]];
      if (nextEl) {
        const nextRect = nextEl.getBoundingClientRect();
        if (e.clientY > nextRect.top + nextRect.height * 0.45) {
          const nextIds = [...currentIds];
          [nextIds[curIdx + 1], nextIds[curIdx]] = [nextIds[curIdx], nextIds[curIdx + 1]];
          onReorderFormulas(nextIds);
          nextStartY += nextRect.height + CARD_GAP_PX;
        }
      }
    }

    state.startY = nextStartY;
    setDragOffsetY(e.clientY - nextStartY);

    // 接近屏幕顶部/底部时轻微跟随滚动
    if (e.clientY < 96) {
      window.scrollBy(0, -10);
    } else if (e.clientY > window.innerHeight - 72) {
      window.scrollBy(0, 10);
    }
  };

  const handleDragHandlePointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragStateRef.current) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    dragStateRef.current = null;
    setDraggedId(null);
    setDragOffsetY(0);
  };

  // 新建/编辑状态
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [formName, setFormName] = useState('');
  const [formColor, setFormColor] = useState<FormulaCardColor>('default');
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

  const todayAddedCount = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    return savedClients.filter(c => isCreatedToday(c.createdAt, start.getTime(), end.getTime())).length;
  }, [savedClients]);

  // 按方程式缓存筛选结果：拖拽调序或界面微调时不重算整个命盘库
  const evalCacheRef = useRef<{
    clientsRef: SavedClient[];
    year: number;
    month: number;
    byKey: Map<
      string,
      {
        effectiveYear: number;
        effectiveMonth: number;
        hasCustomScope: boolean;
        scopeCount: number;
        matchedRows: Array<{
          client: SavedClient;
          liunianShiShen: string;
          liuyueShiShen: string;
          numFlowYear: string;
          numFlowMonth: string;
        }>;
        unknownCount: number;
      }
    >;
  }>({ clientsRef: [], year: -1, month: -1, byKey: new Map() });

  // 实时计算每条方程式在当前年月下的「符合」人物名单：仅保留八字流年/流月十神与数字学流年/流月
  const evaluatedItems = useMemo(() => {
    const cache = evalCacheRef.current;
    if (
      cache.clientsRef !== savedClients ||
      cache.year !== selectedYear ||
      cache.month !== selectedMonth
    ) {
      cache.clientsRef = savedClients;
      cache.year = selectedYear;
      cache.month = selectedMonth;
      cache.byKey.clear();
    }

    return formulas.map(formula => {
      const cacheKey = [
        formula.id,
        formula.updatedAt,
        formula.version,
        formula.yearMode,
        formula.fixedYear ?? '',
        formula.fixedMonth ?? '',
        (formula.targetClientIds || []).join(','),
      ].join('|');

      const cached = cache.byKey.get(cacheKey);
      if (cached) {
        return { formula, ...cached };
      }

      const { year: effY, month: effM } = resolveEffectiveYearMonth(
        formula,
        selectedYear,
        selectedMonth
      );

      // 若方程式指定了手动勾选档案范围，仅在该范围内筛选
      const hasCustomScope =
        Array.isArray(formula.targetClientIds) && formula.targetClientIds.length > 0;
      const scopeClients = hasCustomScope
        ? formula.targetClientIds!
            .map(id => clientMap.get(id))
            .filter((c): c is SavedClient => Boolean(c))
        : savedClients;

      const matchedRows: Array<{
        client: SavedClient;
        liunianShiShen: string;
        liuyueShiShen: string;
        numFlowYear: string;
        numFlowMonth: string;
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
            liuyueShiShen: typeof f['bazi.liuyue.shiShen'] === 'string' ? f['bazi.liuyue.shiShen'] : '—',
            numFlowYear: typeof f['num.flowYear'] === 'number' ? String(f['num.flowYear']) : '—',
            numFlowMonth: typeof f['num.flowMonth'] === 'number' ? String(f['num.flowMonth']) : '—',
          });
        } else if (res.result === 'UNKNOWN') {
          unknownCount += 1;
        }
      }

      const entry = {
        effectiveYear: effY,
        effectiveMonth: effM,
        hasCustomScope,
        scopeCount: scopeClients.length,
        matchedRows,
        unknownCount,
      };
      cache.byKey.set(cacheKey, entry);

      return {
        formula,
        ...entry,
      };
    });
  }, [formulas, savedClients, clientMap, selectedYear, selectedMonth]);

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
    setFormColor('default');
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
    setFormColor(formula.color || 'default');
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
          color: formColor,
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
          color: formColor,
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
    <div className="flex flex-col gap-3.5">
      {/* 顶部左右双栏统计展示：左边命盘总数，右边今日新增命盘 */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl px-4 py-3.5 flex items-center justify-between gap-2 shadow-sm">
          <div className="min-w-0">
            <div className="text-xs font-bold text-zinc-400">命盘总数</div>
            <div className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-white leading-tight mt-0.5">
              {savedClients.length}
              <span className="text-xs font-bold text-zinc-400 ml-1">人</span>
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
            <Database className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl px-4 py-3.5 flex items-center justify-between gap-2 shadow-sm">
          <div className="min-w-0">
            <div className="text-xs font-bold text-zinc-400">今日新增</div>
            <div className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-amber-400 leading-tight mt-0.5">
              +{todayAddedCount}
              <span className="text-xs font-bold text-amber-300/80 ml-1">人</span>
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
            <UserPlus className="w-5 h-5" />
          </div>
        </div>
      </div>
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
              className={`sm:col-span-6 px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm font-bold focus:outline-none focus:border-amber-400 ${
                (CARD_COLOR_THEMES[formColor] || CARD_COLOR_THEMES.default).titleText
              }`}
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

          {/* 分类配色选择 */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-zinc-400 mr-1">分类颜色</span>
            {COLOR_ORDER.map(colorKey => {
              const meta = CARD_COLOR_THEMES[colorKey];
              const active = formColor === colorKey;
              return (
                <button
                  key={colorKey}
                  type="button"
                  onClick={() => setFormColor(colorKey)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer transition-all whitespace-nowrap ${
                    active
                      ? 'bg-zinc-800 border-amber-400 text-white shadow-sm'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span className={`w-2.5 h-2.5 rounded-full ${meta.swatch} shrink-0`} />
                  <span>{meta.label}</span>
                </button>
              );
            })}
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
                      onChange={e => {
                        setClientFilterSearch(e.target.value);
                        setScopeRenderLimit(90);
                      }}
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
                    {filteredClientsForScope.slice(0, scopeRenderLimit).map(client => {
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
                            <div className="text-xs sm:text-[13px] font-bold truncate">
                              {client.name}
                            </div>
                            <div className="text-[10px] font-mono text-zinc-500">{client.birthDate}</div>
                          </div>
                          {checked && <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                        </button>
                      );
                    })}
                    {filteredClientsForScope.length > scopeRenderLimit && (
                      <button
                        type="button"
                        onClick={() => setScopeRenderLimit(prev => prev + 120)}
                        className="col-span-2 sm:col-span-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-amber-500/40 text-xs font-bold text-amber-400 cursor-pointer"
                      >
                        显示更多档案（还有 {filteredClientsForScope.length - scopeRenderLimit} 人）
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 条件组合器 */}
          <ConditionGroupEditor group={formRootGroup} depth={0} onChange={setFormRootGroup} />

          <div className="px-3 py-2 bg-zinc-950/70 border border-zinc-800/70 rounded-lg text-xs text-zinc-300 leading-relaxed break-words">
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

      {/* 方程式卡片列表（已移除符合分布图表；支持自定义栏位配色；默认全部收起） */}
      {evaluatedItems.length === 0 ? (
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
          {evaluatedItems.map(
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
              const isDragging = draggedId === formula.id;
              const theme = CARD_COLOR_THEMES[formula.color || 'default'] || CARD_COLOR_THEMES.default;

              return (
                <div
                  key={formula.id}
                  ref={el => {
                    cardRefs.current[formula.id] = el;
                  }}
                  style={
                    isDragging
                      ? { transform: `translateY(${dragOffsetY}px)` }
                      : undefined
                  }
                  className={`${theme.card} border rounded-2xl overflow-hidden ${
                    isDragging
                      ? 'relative z-20 shadow-2xl ring-1 ring-amber-400/50 opacity-95'
                      : 'transition-transform duration-150'
                  }`}
                >
                  {/* 卡片头部 */}
                  <div className="px-3 sm:px-4 py-3.5 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                      {formulas.length > 1 && (
                        <button
                          type="button"
                          onPointerDown={e => handleDragHandlePointerDown(e, formula.id)}
                          onPointerMove={handleDragHandlePointerMove}
                          onPointerUp={handleDragHandlePointerEnd}
                          onPointerCancel={handleDragHandlePointerEnd}
                          className="p-1 -ml-1 text-zinc-500 hover:text-zinc-200 touch-none cursor-grab active:cursor-grabbing shrink-0 select-none"
                          title="按住上下拖动调整排序"
                          aria-label="拖动排序"
                        >
                          <GripVertical className="w-4 h-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setExpandedRowLimit(80);
                          setExpandedFormulaId(isExpanded ? null : formula.id);
                        }}
                        className="flex-1 flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
                      >
                        <span className="text-xs font-mono font-bold tabular-nums text-zinc-400 shrink-0">
                          {formulaIdx + 1}.
                        </span>
                        <FitText
                          maxPx={17}
                          minPx={12}
                          className={`font-black tracking-tight ${theme.titleText}`}
                        >
                          {formula.name}
                        </FitText>
                      </button>

                      <button
                        type="button"
                        disabled
                        aria-disabled="true"
                        className="px-1.5 py-0.5 rounded-md bg-zinc-950/60 border border-zinc-800/80 text-[10px] sm:text-[11px] font-mono font-medium tabular-nums text-zinc-400 whitespace-nowrap shrink-0 cursor-default pointer-events-none select-none"
                      >
                        {matchedRows.length} 人
                      </button>

                      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditEditor(formula)}
                          className="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg bg-zinc-950/90 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-bold cursor-pointer whitespace-nowrap"
                        >
                          编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateFormula(formula)}
                          className="p-1 sm:p-1.5 rounded-lg bg-zinc-950/90 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
                          title="复制"
                        >
                          <Copy className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        </button>
                        {isDeleting ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteFormula(formula.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                            >
                              删
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded-lg bg-zinc-800 text-zinc-300 text-xs cursor-pointer whitespace-nowrap"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(formula.id)}
                            className="p-1 sm:p-1.5 rounded-lg bg-zinc-950/90 border border-zinc-800 text-zinc-500 hover:text-rose-400 cursor-pointer"
                            title="删除"
                          >
                            <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setExpandedRowLimit(80);
                            setExpandedFormulaId(isExpanded ? null : formula.id);
                          }}
                          className="p-1 sm:p-1.5 text-zinc-400 hover:text-white cursor-pointer"
                        >
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* 规则摘要（最多两行清晰展示） */}
                    <div className="flex items-start justify-between gap-2 text-xs text-zinc-400">
                      <span className="text-[11px] leading-snug text-zinc-400 flex-1 min-w-0 line-clamp-2 break-words">
                        {formatFormulaSummaryZh(formula.rootGroup)}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-zinc-500 whitespace-nowrap shrink-0 pt-0.5">
                        {hasCustomScope ? `指定${scopeCount}人` : '全档案'} ·{' '}
                        {formula.yearMode === 'fixed'
                          ? `${effectiveYear}/${effectiveMonth}`
                          : '动态'}
                      </span>
                    </div>
                  </div>

                  {/* 展开：仅显示八字流年/流月十神 与 数字学流年/流月 */}
                  {isExpanded && (
                    <div className={`border-t ${theme.divider} bg-zinc-950/80`}>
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
                          <div
                            className={`grid grid-cols-[20px_minmax(0,1.25fr)_minmax(0,0.85fr)_minmax(0,0.85fr)_32px_32px_44px] sm:grid-cols-[28px_minmax(0,1.4fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_44px_44px_68px] gap-1.5 sm:gap-2.5 px-2.5 sm:px-4 py-2 border-b text-[11px] sm:text-xs font-bold items-center ${theme.tableHead}`}
                          >
                            <div className="text-center">#</div>
                            <div className="min-w-0 truncate">姓名</div>
                            <div className="min-w-0 truncate">年十神</div>
                            <div className="min-w-0 truncate">月十神</div>
                            <div className="text-center">流年</div>
                            <div className="text-center">流月</div>
                            <div className="text-center">命盘</div>
                          </div>

                          <div className="divide-y divide-zinc-800/60">
                            {matchedRows.slice(0, expandedRowLimit).map((row, rowIdx) => (
                              <div
                                key={row.client.id}
                                className="grid grid-cols-[20px_minmax(0,1.25fr)_minmax(0,0.85fr)_minmax(0,0.85fr)_32px_32px_44px] sm:grid-cols-[28px_minmax(0,1.4fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_44px_44px_68px] gap-1.5 sm:gap-2.5 px-2.5 sm:px-4 py-2.5 items-center hover:bg-zinc-900/60 transition-colors"
                              >
                                <div className="text-center font-mono tabular-nums text-[11px] sm:text-xs font-bold text-zinc-500">
                                  {rowIdx + 1}
                                </div>
                                <div className="min-w-0 overflow-hidden">
                                  <span className="block truncate text-xs sm:text-sm font-bold text-white">
                                    {row.client.name}
                                  </span>
                                </div>
                                <div className="min-w-0 overflow-hidden">
                                  <span className="block truncate text-xs sm:text-sm font-semibold text-zinc-200">
                                    {row.liunianShiShen}
                                  </span>
                                </div>
                                <div className="min-w-0 overflow-hidden">
                                  <span className="block truncate text-xs sm:text-sm text-zinc-300">
                                    {row.liuyueShiShen}
                                  </span>
                                </div>
                                <div className={`text-center font-mono tabular-nums text-xs sm:text-sm font-black ${theme.countText}`}>
                                  {row.numFlowYear}
                                </div>
                                <div className="text-center font-mono tabular-nums text-xs sm:text-sm font-bold text-zinc-200">
                                  {row.numFlowMonth}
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

                          {matchedRows.length > expandedRowLimit && (
                            <div className="px-3.5 sm:px-4 py-2.5 border-t border-zinc-800/70 flex justify-center">
                              <button
                                type="button"
                                onClick={() => setExpandedRowLimit(prev => prev + 100)}
                                className="px-4 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-xs font-bold text-amber-400 cursor-pointer"
                              >
                                显示更多（还有 {matchedRows.length - expandedRowLimit} 人）
                              </button>
                            </div>
                          )}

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
