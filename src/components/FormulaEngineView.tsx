import React, { useState, useEffect, useCallback } from 'react';
import { Menu, Maximize2 } from 'lucide-react';
import type { SavedClient } from '../types';
import type { DestinyFormula } from '../types/formula';
import { getStarterFormulaTemplates } from '../utils/formulaEngine';
import FormulaBuilderTab from './formula/FormulaBuilderTab';

const STORAGE_KEYS = {
  INITIALIZED: 'archan_wang_formula_initialized',
  FORMULAS: 'archan_wang_formulas',
} as const;

function readStorageJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function buildInitialSeedFormulas(): DestinyFormula[] {
  const now = Date.now();
  const templates = getStarterFormulaTemplates();

  return [
    {
      id: 'formula_seed_1',
      name: templates[0].name,
      description: templates[0].description,
      yearMode: templates[0].yearMode,
      rootGroup: JSON.parse(JSON.stringify(templates[0].rootGroup)),
      version: 1,
      versions: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'formula_seed_2',
      name: templates[1].name,
      description: templates[1].description,
      yearMode: templates[1].yearMode,
      rootGroup: JSON.parse(JSON.stringify(templates[1].rootGroup)),
      version: 1,
      versions: [],
      createdAt: now,
      updatedAt: now,
    },
  ];
}

interface FormulaEngineViewProps {
  savedClients: SavedClient[];
  onOpenMenu: () => void;
  onInspectClient: (client: SavedClient) => void;
  expandedFormulaId?: string | null;
  onChangeExpandedFormulaId?: (id: string | null) => void;
  selectedYear?: number;
  onChangeSelectedYear?: (year: number) => void;
  selectedMonth?: number;
  onChangeSelectedMonth?: (month: number) => void;
  embedded?: boolean;
  onExpandFull?: () => void;
}

export default function FormulaEngineView({
  savedClients,
  onOpenMenu,
  onInspectClient,
  expandedFormulaId,
  onChangeExpandedFormulaId,
  selectedYear,
  onChangeSelectedYear,
  selectedMonth,
  onChangeSelectedMonth,
  embedded = false,
  onExpandFull,
}: FormulaEngineViewProps) {
  const [formulas, setFormulas] = useState<DestinyFormula[]>(() => {
    const initialized = localStorage.getItem(STORAGE_KEYS.INITIALIZED);
    if (!initialized) {
      const seed = buildInitialSeedFormulas();
      try {
        localStorage.setItem(STORAGE_KEYS.FORMULAS, JSON.stringify(seed));
        localStorage.setItem(STORAGE_KEYS.INITIALIZED, '1');
      } catch {
        // ignore
      }
      return seed;
    }
    return readStorageJson<DestinyFormula[]>(STORAGE_KEYS.FORMULAS, []);
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.FORMULAS, JSON.stringify(formulas));
    } catch {
      // ignore
    }
  }, [formulas]);

  const handleSaveFormula = useCallback((incoming: DestinyFormula) => {
    setFormulas(prev => {
      const existing = prev.find(f => f.id === incoming.id);
      const now = Date.now();

      if (!existing) {
        return [
          {
            ...incoming,
            version: 1,
            versions: [],
            createdAt: now,
            updatedAt: now,
          },
          ...prev,
        ];
      }

      const snapshot = {
        version: existing.version,
        name: existing.name,
        description: existing.description,
        yearMode: existing.yearMode,
        fixedYear: existing.fixedYear,
        fixedMonth: existing.fixedMonth,
        rootGroup: JSON.parse(JSON.stringify(existing.rootGroup)),
        savedAt: existing.updatedAt || now,
      };

      const updated: DestinyFormula = {
        ...incoming,
        version: existing.version + 1,
        versions: [snapshot, ...(existing.versions || [])].slice(0, 20),
        createdAt: existing.createdAt,
        updatedAt: now,
      };

      return prev.map(f => (f.id === incoming.id ? updated : f));
    });
  }, []);

  const handleDuplicateFormula = useCallback((source: DestinyFormula) => {
    const now = Date.now();
    const copy: DestinyFormula = {
      id: `formula_${now}_${Math.random().toString(36).slice(2, 7)}`,
      name: `${source.name}副本`,
      description: source.description,
      color: source.color,
      yearMode: source.yearMode,
      fixedYear: source.fixedYear,
      fixedMonth: source.fixedMonth,
      targetClientIds: source.targetClientIds ? [...source.targetClientIds] : undefined,
      rootGroup: JSON.parse(JSON.stringify(source.rootGroup)),
      version: 1,
      versions: [],
      createdAt: now,
      updatedAt: now,
    };
    setFormulas(prev => [copy, ...prev]);
  }, []);

  const handleDeleteFormula = useCallback((formulaId: string) => {
    setFormulas(prev => prev.filter(f => f.id !== formulaId));
  }, []);

  const handleReorderFormulas = useCallback((orderedIds: string[]) => {
    setFormulas(prev => {
      const map = new Map<string, DestinyFormula>(prev.map(f => [f.id, f]));
      const reordered: DestinyFormula[] = [];
      for (const id of orderedIds) {
        const item = map.get(id);
        if (item) {
          reordered.push(item);
          map.delete(id);
        }
      }
      for (const leftover of map.values()) {
        reordered.push(leftover);
      }
      return reordered;
    });
  }, []);

  if (embedded) {
    return (
      <div className="w-full bg-zinc-900/45 border border-zinc-800/90 rounded-2xl p-4 lg:p-5 flex flex-col gap-4 shadow-xl">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-zinc-800/80">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h2 className="text-base lg:text-lg font-black tracking-tight text-gold-gradient whitespace-nowrap">
              大数据
            </h2>
            <span className="text-xs font-mono font-semibold tabular-nums text-zinc-400 whitespace-nowrap">
              {savedClients.length} 人
            </span>
          </div>
          {onExpandFull && (
            <button
              type="button"
              onClick={onExpandFull}
              className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-200 hover:text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              title="全屏查看大数据"
            >
              <Maximize2 className="w-3.5 h-3.5 text-gold shrink-0" />
              <span>全屏</span>
            </button>
          )}
        </div>

        <FormulaBuilderTab
          formulas={formulas}
          savedClients={savedClients}
          onSaveFormula={handleSaveFormula}
          onDuplicateFormula={handleDuplicateFormula}
          onDeleteFormula={handleDeleteFormula}
          onReorderFormulas={handleReorderFormulas}
          onInspectClient={onInspectClient}
          expandedFormulaId={expandedFormulaId}
          onChangeExpandedFormulaId={onChangeExpandedFormulaId}
          selectedYear={selectedYear}
          onChangeSelectedYear={onChangeSelectedYear}
          selectedMonth={selectedMonth}
          onChangeSelectedMonth={onChangeSelectedMonth}
        />
      </div>
    );
  }

  return (
    <div className="max-w-[840px] md:max-w-[1440px] w-full mx-auto flex flex-col gap-4 pb-16">
      {/* 顶部栏：单一聚焦视图，无多余页签 */}
      <header
        className="sticky top-0 lg:static z-40 -mx-4 sm:-mx-8 lg:mx-0 px-4 sm:px-8 lg:px-0 app-safe-header pb-3 bg-zinc-950/92 lg:bg-transparent backdrop-blur-md lg:backdrop-blur-none border-b border-zinc-800/80 flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onOpenMenu}
            className="lg:hidden p-2 -ml-2 text-zinc-400 hover:text-white transition-colors rounded-xl hover:bg-zinc-900 cursor-pointer shrink-0"
            title="菜单"
          >
            <Menu className="w-5 h-5" />
          </button>
          <h1 className="text-lg lg:text-xl font-black tracking-tight text-gold-gradient whitespace-nowrap">
            大数据
          </h1>
        </div>

        <span className="text-sm font-mono font-bold tabular-nums text-zinc-300 whitespace-nowrap shrink-0">
          档案 {savedClients.length} 人
        </span>
      </header>

      <FormulaBuilderTab
        formulas={formulas}
        savedClients={savedClients}
        onSaveFormula={handleSaveFormula}
        onDuplicateFormula={handleDuplicateFormula}
        onDeleteFormula={handleDeleteFormula}
        onReorderFormulas={handleReorderFormulas}
        onInspectClient={onInspectClient}
        expandedFormulaId={expandedFormulaId}
        onChangeExpandedFormulaId={onChangeExpandedFormulaId}
        selectedYear={selectedYear}
        onChangeSelectedYear={onChangeSelectedYear}
        selectedMonth={selectedMonth}
        onChangeSelectedMonth={onChangeSelectedMonth}
      />
    </div>
  );
}
