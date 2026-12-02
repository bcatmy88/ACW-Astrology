export type DestinySystem = 'bazi' | 'astrology' | 'numerology' | 'houses';

export type FieldValueType = 'enum' | 'number' | 'string' | 'string_list' | 'boolean';

export type FormulaOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'contains'
  | 'not_contains'
  | 'in'
  | 'not_in'
  | 'is_true'
  | 'is_false';

export type TriStateResult = 'TRUE' | 'FALSE' | 'UNKNOWN';

export type YearMode = 'dynamic' | 'fixed';

export interface ConditionLeaf {
  id: string;
  type: 'condition';
  fieldKey: string;
  operator: FormulaOperator;
  value: string | number | boolean | string[];
  negate?: boolean;
}

export interface ConditionGroup {
  id: string;
  type: 'group';
  logic: 'AND' | 'OR';
  negate?: boolean;
  children: FormulaNode[];
}

export type FormulaNode = ConditionLeaf | ConditionGroup;

export interface FormulaVersionSnapshot {
  version: number;
  name: string;
  description: string;
  yearMode: YearMode;
  fixedYear?: number;
  fixedMonth?: number;
  rootGroup: ConditionGroup;
  savedAt: number;
  changeNote?: string;
}

export type FormulaCardColor =
  | 'default'
  | 'red'
  | 'cyan'
  | 'amber'
  | 'emerald'
  | 'purple'
  | 'blue';

export interface DestinyFormula {
  id: string;
  name: string;
  description: string;
  color?: FormulaCardColor;
  yearMode: YearMode;
  fixedYear?: number;
  fixedMonth?: number;
  targetClientIds?: string[];
  rootGroup: ConditionGroup;
  version: number;
  versions: FormulaVersionSnapshot[];
  createdAt: number;
  updatedAt: number;
}

export interface ConditionTrace {
  nodeId: string;
  fieldKey: string;
  fieldLabel: string;
  system: DestinySystem;
  operator: FormulaOperator;
  expectedValue: string | number | boolean | string[];
  actualValue: unknown;
  result: TriStateResult;
  reason?: string;
}

export interface ClientEvaluationResult {
  clientId: string;
  clientName: string;
  result: TriStateResult;
  effectiveYear: number;
  effectiveMonth: number;
  traces: ConditionTrace[];
  missingReasons: string[];
  error?: string;
}

export interface DestinyCategory {
  id: string;
  name: string;
  description: string;
  color: 'amber' | 'emerald' | 'sky' | 'rose' | 'purple' | 'zinc';
  formulaId?: string;
  autoSync: boolean;
  autoMemberIds: string[];
  manualMemberIds: string[];
  lastSyncedAt?: number;
  lastSyncedYear?: number;
  lastSyncedMonth?: number;
  createdAt: number;
  updatedAt: number;
}

export interface ExecutionMemberRef {
  id: string;
  name: string;
}

export interface ExecutionClientSummary {
  clientId: string;
  clientName: string;
  result: TriStateResult;
  missingReasons?: string[];
}

export interface FormulaExecutionLog {
  id: string;
  formulaId: string;
  formulaName: string;
  formulaVersion: number;
  triggerType: 'test' | 'category_sync' | 'batch_sync' | 'year_month_snapshot';
  categoryId?: string;
  categoryName?: string;
  executedAt: number;
  durationMs: number;
  targetYear: number;
  targetMonth: number;
  yearMode: YearMode;
  status: 'success' | 'partial' | 'error';
  errorReason?: string;
  scannedCount: number;
  matchedCount: number;
  unmatchedCount: number;
  unknownCount: number;
  addedMembers: ExecutionMemberRef[];
  removedMembers: ExecutionMemberRef[];
  clientSummaries: ExecutionClientSummary[];
}

export interface YearMonthClientKeyMetrics {
  baziLiuNian?: string;
  baziDaYun?: string;
  baziLiuYue?: string;
  numFlowYear?: number;
  numFlowMonth?: number;
  thaiHouseName?: string;
  thaiHouseNature?: string;
  astroSunSign?: string;
  astroTransitJupiterHouse?: number;
}

export interface YearMonthCategorySnapshot {
  categoryId: string;
  categoryName: string;
  formulaId?: string;
  formulaName?: string;
  formulaVersion?: number;
  yearMode?: YearMode;
  effectiveYear: number;
  effectiveMonth: number;
  matchedIds: string[];
  manualIds: string[];
  unknownIds: string[];
}

export interface YearMonthRecord {
  id: string;
  year: number;
  month: number;
  label: string;
  recordedAt: number;
  totalClients: number;
  categorySnapshots: YearMonthCategorySnapshot[];
  clientMetrics: Record<string, YearMonthClientKeyMetrics>;
}

export type FormulaModuleTab = 'formulas' | 'categories' | 'watchlist' | 'history';
