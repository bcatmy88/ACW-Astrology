import type { SavedClient } from '../types';
import type {
  ClientEvaluationResult,
  ConditionGroup,
  ConditionLeaf,
  ConditionTrace,
  DestinyFormula,
  ExecutionClientSummary,
  ExecutionMemberRef,
  FormulaExecutionLog,
  FormulaNode,
  FormulaOperator,
  TriStateResult,
} from '../types/formula';
import {
  getFieldByKey,
  OPERATOR_LABELS_ZH,
  SYSTEM_LABELS_ZH,
} from './destinyFieldRegistry';
import {
  extractClientDestinySnapshot,
  type ClientDestinySnapshot,
} from './destinyProfileExtractor';

// =========================================================
// 三值逻辑工具函数（Kleene Strong Three-Valued Logic）
// 严格区分：符合(TRUE)、不符合(FALSE)、数据不足(UNKNOWN)
// =========================================================

export function triNot(v: TriStateResult): TriStateResult {
  if (v === 'TRUE') return 'FALSE';
  if (v === 'FALSE') return 'TRUE';
  return 'UNKNOWN';
}

export function triAnd(values: TriStateResult[]): TriStateResult {
  if (values.length === 0) return 'UNKNOWN';
  let hasUnknown = false;
  for (const v of values) {
    if (v === 'FALSE') return 'FALSE';
    if (v === 'UNKNOWN') hasUnknown = true;
  }
  return hasUnknown ? 'UNKNOWN' : 'TRUE';
}

export function triOr(values: TriStateResult[]): TriStateResult {
  if (values.length === 0) return 'UNKNOWN';
  let hasUnknown = false;
  for (const v of values) {
    if (v === 'TRUE') return 'TRUE';
    if (v === 'UNKNOWN') hasUnknown = true;
  }
  return hasUnknown ? 'UNKNOWN' : 'FALSE';
}

// =========================================================
// 结构化叶子条件求值器（严禁使用 eval）
// =========================================================

function evaluateLeafCondition(
  leaf: ConditionLeaf,
  snapshot: ClientDestinySnapshot,
  traces: ConditionTrace[],
  missingReasons: string[]
): TriStateResult {
  const fieldDef = getFieldByKey(leaf.fieldKey);
  if (!fieldDef) {
    const reason = `未注册的数据字段：${leaf.fieldKey}`;
    missingReasons.push(reason);
    traces.push({
      nodeId: leaf.id,
      fieldKey: leaf.fieldKey,
      fieldLabel: leaf.fieldKey,
      system: 'bazi',
      operator: leaf.operator,
      expectedValue: leaf.value,
      actualValue: undefined,
      result: 'UNKNOWN',
      reason,
    });
    return 'UNKNOWN';
  }

  const actual = snapshot.fields[leaf.fieldKey];

  // 数据缺失判断：绝不视为 FALSE，严格返回 UNKNOWN
  if (actual === undefined || actual === null || (typeof actual === 'number' && Number.isNaN(actual))) {
    const reason = snapshot.missingReasonsByKey[leaf.fieldKey] || `缺少「${fieldDef.label}」数据`;
    if (!missingReasons.includes(reason)) missingReasons.push(reason);
    traces.push({
      nodeId: leaf.id,
      fieldKey: leaf.fieldKey,
      fieldLabel: fieldDef.label,
      system: fieldDef.system,
      operator: leaf.operator,
      expectedValue: leaf.value,
      actualValue: undefined,
      result: 'UNKNOWN',
      reason,
    });
    return 'UNKNOWN';
  }

  let rawResult: TriStateResult = 'UNKNOWN';
  const op: FormulaOperator = leaf.operator;
  const expected = leaf.value;

  if (op === 'is_true') {
    rawResult = Boolean(actual) === true ? 'TRUE' : 'FALSE';
  } else if (op === 'is_false') {
    rawResult = Boolean(actual) === false ? 'TRUE' : 'FALSE';
  } else if (fieldDef.valueType === 'number') {
    const actualNum = Number(actual);
    if (Number.isNaN(actualNum)) {
      rawResult = 'UNKNOWN';
    } else if (op === 'in' || op === 'not_in') {
      const targets = (Array.isArray(expected)
        ? expected
        : String(expected ?? '').split(/[,，、\s]+/)
      )
        .map(v => Number(String(v).trim()))
        .filter(n => !Number.isNaN(n));
      if (targets.length === 0) {
        rawResult = 'UNKNOWN';
      } else {
        const matched = targets.includes(actualNum);
        rawResult = op === 'in' ? (matched ? 'TRUE' : 'FALSE') : (!matched ? 'TRUE' : 'FALSE');
      }
    } else {
      const expectedNum = Number(expected);
      if (Number.isNaN(expectedNum)) {
        rawResult = 'UNKNOWN';
      } else {
        switch (op) {
          case 'eq': rawResult = actualNum === expectedNum ? 'TRUE' : 'FALSE'; break;
          case 'neq': rawResult = actualNum !== expectedNum ? 'TRUE' : 'FALSE'; break;
          case 'gt': rawResult = actualNum > expectedNum ? 'TRUE' : 'FALSE'; break;
          case 'gte': rawResult = actualNum >= expectedNum ? 'TRUE' : 'FALSE'; break;
          case 'lt': rawResult = actualNum < expectedNum ? 'TRUE' : 'FALSE'; break;
          case 'lte': rawResult = actualNum <= expectedNum ? 'TRUE' : 'FALSE'; break;
          default: rawResult = 'UNKNOWN';
        }
      }
    }
  } else if (fieldDef.valueType === 'string_list') {
    const list = Array.isArray(actual) ? actual.map(String) : [String(actual)];
    if (op === 'contains') {
      const targetStr = String(expected ?? '').trim();
      if (!targetStr) rawResult = 'UNKNOWN';
      else rawResult = list.some(item => item === targetStr || item.includes(targetStr)) ? 'TRUE' : 'FALSE';
    } else if (op === 'not_contains') {
      const targetStr = String(expected ?? '').trim();
      if (!targetStr) rawResult = 'UNKNOWN';
      else rawResult = !list.some(item => item === targetStr || item.includes(targetStr)) ? 'TRUE' : 'FALSE';
    } else if (op === 'in') {
      const targets = Array.isArray(expected)
        ? expected.map(String).filter(Boolean)
        : String(expected ?? '').split(/[,，、\s]+/).filter(Boolean);
      if (targets.length === 0) rawResult = 'UNKNOWN';
      else rawResult = targets.some(t => list.some(item => item === t || item.includes(t))) ? 'TRUE' : 'FALSE';
    } else if (op === 'not_in') {
      const targets = Array.isArray(expected)
        ? expected.map(String).filter(Boolean)
        : String(expected ?? '').split(/[,，、\s]+/).filter(Boolean);
      if (targets.length === 0) rawResult = 'UNKNOWN';
      else rawResult = !targets.some(t => list.some(item => item === t || item.includes(t))) ? 'TRUE' : 'FALSE';
    } else {
      rawResult = 'UNKNOWN';
    }
  } else {
    // enum 或 string
    const actualStr = String(actual).trim();
    if (op === 'eq') {
      rawResult = actualStr === String(expected ?? '').trim() ? 'TRUE' : 'FALSE';
    } else if (op === 'neq') {
      rawResult = actualStr !== String(expected ?? '').trim() ? 'TRUE' : 'FALSE';
    } else if (op === 'contains') {
      const t = String(expected ?? '').trim();
      rawResult = t ? (actualStr.includes(t) ? 'TRUE' : 'FALSE') : 'UNKNOWN';
    } else if (op === 'not_contains') {
      const t = String(expected ?? '').trim();
      rawResult = t ? (!actualStr.includes(t) ? 'TRUE' : 'FALSE') : 'UNKNOWN';
    } else if (op === 'in') {
      const targets = Array.isArray(expected)
        ? expected.map(String).filter(Boolean)
        : String(expected ?? '').split(/[,，、\s]+/).filter(Boolean);
      rawResult = targets.length > 0 ? (targets.includes(actualStr) ? 'TRUE' : 'FALSE') : 'UNKNOWN';
    } else if (op === 'not_in') {
      const targets = Array.isArray(expected)
        ? expected.map(String).filter(Boolean)
        : String(expected ?? '').split(/[,，、\s]+/).filter(Boolean);
      rawResult = targets.length > 0 ? (!targets.includes(actualStr) ? 'TRUE' : 'FALSE') : 'UNKNOWN';
    } else {
      rawResult = 'UNKNOWN';
    }
  }

  const finalResult = leaf.negate ? triNot(rawResult) : rawResult;

  traces.push({
    nodeId: leaf.id,
    fieldKey: leaf.fieldKey,
    fieldLabel: fieldDef.label,
    system: fieldDef.system,
    operator: op,
    expectedValue: expected,
    actualValue: actual,
    result: finalResult,
    reason: finalResult === 'UNKNOWN' ? '条件参数不完整' : undefined,
  });

  return finalResult;
}

function evaluateNode(
  node: FormulaNode,
  snapshot: ClientDestinySnapshot,
  traces: ConditionTrace[],
  missingReasons: string[]
): TriStateResult {
  if (node.type === 'condition') {
    return evaluateLeafCondition(node, snapshot, traces, missingReasons);
  }
  const activeChildren = node.children.filter(
    c => c.type === 'condition' || (c.children && c.children.length > 0)
  );
  if (activeChildren.length === 0) {
    return 'TRUE';
  }
  const childResults = activeChildren.map(child =>
    evaluateNode(child, snapshot, traces, missingReasons)
  );
  const groupRes = node.logic === 'AND' ? triAnd(childResults) : triOr(childResults);
  return node.negate ? triNot(groupRes) : groupRes;
}

export function resolveEffectiveYearMonth(
  formula: Pick<DestinyFormula, 'yearMode' | 'fixedYear' | 'fixedMonth'>,
  requestedYear: number,
  requestedMonth: number
): { year: number; month: number } {
  if (formula.yearMode === 'fixed') {
    return {
      year: formula.fixedYear || requestedYear,
      month: formula.fixedMonth || requestedMonth,
    };
  }
  return { year: requestedYear, month: requestedMonth };
}

/**
 * 评估单个客户是否符合指定方程式
 */
export function evaluateFormulaForClient(
  formula: Pick<DestinyFormula, 'rootGroup' | 'yearMode' | 'fixedYear' | 'fixedMonth'>,
  client: SavedClient,
  requestedYear: number,
  requestedMonth: number
): ClientEvaluationResult {
  const { year, month } = resolveEffectiveYearMonth(formula, requestedYear, requestedMonth);
  const traces: ConditionTrace[] = [];
  const missingReasons: string[] = [];

  try {
    if (!formula.rootGroup || formula.rootGroup.children.length === 0) {
      return {
        clientId: client.id,
        clientName: client.name,
        result: 'TRUE',
        effectiveYear: year,
        effectiveMonth: month,
        traces: [],
        missingReasons: [],
      };
    }

    const snapshot = extractClientDestinySnapshot(client, year, month);
    const result = evaluateNode(formula.rootGroup, snapshot, traces, missingReasons);

    return {
      clientId: client.id,
      clientName: client.name,
      result,
      effectiveYear: year,
      effectiveMonth: month,
      traces,
      missingReasons,
    };
  } catch (err: any) {
    return {
      clientId: client.id,
      clientName: client.name,
      result: 'UNKNOWN',
      effectiveYear: year,
      effectiveMonth: month,
      traces,
      missingReasons: ['计算过程异常'],
      error: err?.message || '未知计算错误',
    };
  }
}

export interface BatchExecutionOutput {
  results: ClientEvaluationResult[];
  matchedIds: string[];
  unmatchedIds: string[];
  unknownIds: string[];
  addedMembers: ExecutionMemberRef[];
  removedMembers: ExecutionMemberRef[];
  log: FormulaExecutionLog;
}

/**
 * 批量扫描人物档案，产出三态匹配结果与完整执行日志
 */
export function executeFormulaBatch(params: {
  formula: DestinyFormula;
  clients: SavedClient[];
  targetYear: number;
  targetMonth: number;
  triggerType: FormulaExecutionLog['triggerType'];
  previousMemberIds?: string[];
  categoryId?: string;
  categoryName?: string;
}): BatchExecutionOutput {
  const {
    formula,
    clients,
    targetYear,
    targetMonth,
    triggerType,
    previousMemberIds = [],
    categoryId,
    categoryName,
  } = params;

  const startMs = performance.now();
  const { year: effectiveYear, month: effectiveMonth } = resolveEffectiveYearMonth(
    formula,
    targetYear,
    targetMonth
  );

  const results: ClientEvaluationResult[] = [];
  const matchedIds: string[] = [];
  const unmatchedIds: string[] = [];
  const unknownIds: string[] = [];
  let fatalError: string | undefined;

  for (const client of clients) {
    const res = evaluateFormulaForClient(formula, client, targetYear, targetMonth);
    results.push(res);
    if (res.error && !fatalError) {
      fatalError = res.error;
    }
    if (res.result === 'TRUE') matchedIds.push(client.id);
    else if (res.result === 'FALSE') unmatchedIds.push(client.id);
    else unknownIds.push(client.id);
  }

  const clientNameMap = new Map(clients.map(c => [c.id, c.name]));
  const prevSet = new Set(previousMemberIds);
  const nextSet = new Set(matchedIds);

  const addedMembers: ExecutionMemberRef[] = matchedIds
    .filter(id => !prevSet.has(id))
    .map(id => ({ id, name: clientNameMap.get(id) || '未知人物' }));

  const removedMembers: ExecutionMemberRef[] = previousMemberIds
    .filter(id => !nextSet.has(id))
    .map(id => ({ id, name: clientNameMap.get(id) || '已删除档案' }));

  const durationMs = Math.max(1, Math.round(performance.now() - startMs));

  const status: FormulaExecutionLog['status'] = fatalError
    ? 'error'
    : unknownIds.length > 0
      ? 'partial'
      : 'success';

  const clientSummaries: ExecutionClientSummary[] = results.map(r => ({
    clientId: r.clientId,
    clientName: r.clientName,
    result: r.result,
    missingReasons: r.missingReasons.length > 0 ? r.missingReasons : undefined,
  }));

  const log: FormulaExecutionLog = {
    id: `exec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    formulaId: formula.id,
    formulaName: formula.name,
    formulaVersion: formula.version,
    triggerType,
    categoryId,
    categoryName,
    executedAt: Date.now(),
    durationMs,
    targetYear: effectiveYear,
    targetMonth: effectiveMonth,
    yearMode: formula.yearMode,
    status,
    errorReason: fatalError,
    scannedCount: clients.length,
    matchedCount: matchedIds.length,
    unmatchedCount: unmatchedIds.length,
    unknownCount: unknownIds.length,
    addedMembers,
    removedMembers,
    clientSummaries,
  };

  return {
    results,
    matchedIds,
    unmatchedIds,
    unknownIds,
    addedMembers,
    removedMembers,
    log,
  };
}

/**
 * 将结构化条件树转成直观的全华语规则摘要
 */
export function formatFormulaSummaryZh(node: FormulaNode): string {
  if (node.type === 'condition') {
    const field = getFieldByKey(node.fieldKey);
    const sysLabel = field ? SYSTEM_LABELS_ZH[field.system] : '未知';
    const fieldLabel = field ? field.label : node.fieldKey;
    const opShortMap: Record<FormulaOperator, string> = {
      eq: '=',
      neq: '≠',
      gt: '>',
      gte: '≥',
      lt: '<',
      lte: '≤',
      contains: '含',
      not_contains: '不含',
      in: '属',
      not_in: '非属',
      is_true: '为是',
      is_false: '为否',
    };
    const opLabel = opShortMap[node.operator] || OPERATOR_LABELS_ZH[node.operator] || node.operator;
    const valStr =
      node.operator === 'is_true' || node.operator === 'is_false'
        ? ''
        : Array.isArray(node.value)
          ? `[${node.value.join('、')}]`
          : `${String(node.value ?? '')}`;
    const prefix = node.negate ? '非(' : '';
    const suffix = node.negate ? ')' : '';
    return `${prefix}${sysLabel}·${fieldLabel}${opLabel}${valStr}${suffix}`;
  }

  if (!node.children || node.children.length === 0) {
    return '全部显示（未加条件）';
  }

  const connector = node.logic === 'AND' ? ' 且 ' : ' 或 ';
  const joined = node.children.map(formatFormulaSummaryZh).join(connector);
  if (node.negate) {
    return `非(${joined})`;
  }
  return node.children.length > 1 ? `(${joined})` : joined;
}

export function formatActualValueZh(val: unknown): string {
  if (val === undefined || val === null) return '数据不足';
  if (typeof val === 'boolean') return val ? '是' : '否';
  if (Array.isArray(val)) {
    if (val.length === 0) return '无';
    return val.slice(0, 6).join('、') + (val.length > 6 ? ` 等${val.length}项` : '');
  }
  return String(val);
}

export function createEmptyCondition(fieldKey = 'bazi.liunian.shiShen'): ConditionLeaf {
  const field = getFieldByKey(fieldKey);
  const op = field?.allowedOperators[0] || 'eq';
  const defaultVal =
    op === 'is_true'
      ? true
      : op === 'is_false'
        ? false
        : field?.options?.[0] ?? (field?.valueType === 'number' ? 1 : '');

  return {
    id: `cond_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: 'condition',
    fieldKey,
    operator: op,
    value: defaultVal,
    negate: false,
  };
}

export function createEmptyGroup(
  logic: 'AND' | 'OR' = 'AND',
  withDefaultCondition = true
): ConditionGroup {
  return {
    id: `grp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: 'group',
    logic,
    negate: false,
    children: withDefaultCondition ? [createEmptyCondition()] : [],
  };
}

/**
 * 预置跨体系方程式模板（全选项、十神与六柱刑冲破害组合）
 */
export function getStarterFormulaTemplates(): Array<{
  name: string;
  description: string;
  yearMode: 'dynamic' | 'fixed';
  rootGroup: ConditionGroup;
}> {
  return [
    {
      name: '吉运爆发',
      description: '十二命宫大吉/吉，且流年财官十神或流年数旺',
      yearMode: 'dynamic',
      rootGroup: {
        id: 'tpl_g1',
        type: 'group',
        logic: 'AND',
        children: [
          {
            id: 'tpl_c1',
            type: 'condition',
            fieldKey: 'houses.nature',
            operator: 'in',
            value: ['大吉', '吉'],
          },
          {
            id: 'tpl_g1_sub',
            type: 'group',
            logic: 'OR',
            children: [
              {
                id: 'tpl_c2',
                type: 'condition',
                fieldKey: 'bazi.liunian.shiShen',
                operator: 'in',
                value: ['正财', '偏财', '正官'],
              },
              {
                id: 'tpl_c3',
                type: 'condition',
                fieldKey: 'num.flowYear',
                operator: 'in',
                value: ['1', '5', '6', '8'],
              },
            ],
          },
        ],
      },
    },
    {
      name: '刑冲警示',
      description: '十二命宫落凶宫或六柱地支逢相冲/相刑/相破',
      yearMode: 'dynamic',
      rootGroup: {
        id: 'tpl_g2',
        type: 'group',
        logic: 'OR',
        children: [
          {
            id: 'tpl_c4',
            type: 'condition',
            fieldKey: 'houses.symbolName',
            operator: 'in',
            value: ['断头宫', '罗睺宫', '囚徒宫'],
          },
          {
            id: 'tpl_c5',
            type: 'condition',
            fieldKey: 'bazi.sixPillars.diZhi',
            operator: 'in',
            value: ['相冲', '相刑', '相破'],
          },
        ],
      },
    },
    {
      name: '财官共振',
      description: '大运十神逢财官、核心数≥5 且占星带火象',
      yearMode: 'dynamic',
      rootGroup: {
        id: 'tpl_g3',
        type: 'group',
        logic: 'AND',
        children: [
          {
            id: 'tpl_c6',
            type: 'condition',
            fieldKey: 'bazi.dayun.shiShen',
            operator: 'in',
            value: ['正财', '偏财', '正官', '七杀'],
          },
          {
            id: 'tpl_c7',
            type: 'condition',
            fieldKey: 'num.core',
            operator: 'gte',
            value: 5,
          },
          {
            id: 'tpl_c8',
            type: 'condition',
            fieldKey: 'astro.element.fire',
            operator: 'gte',
            value: 1,
          },
        ],
      },
    },
  ];
}
