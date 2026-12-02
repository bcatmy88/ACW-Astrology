import type {
  DestinySystem,
  FieldValueType,
  FormulaOperator,
  TriStateResult,
} from '../types/formula';
import { THAI_HOUSES_ZH } from './destinyProfileExtractor';

export interface DestinyFieldDefinition {
  key: string;
  system: DestinySystem;
  group: string;
  label: string;
  valueType: FieldValueType;
  allowedOperators: FormulaOperator[];
  options?: string[];
  min?: number;
  max?: number;
  placeholder?: string;
  isTimeDependent?: boolean;
  requiresBirthTime?: boolean;
}

export const SYSTEM_LABELS_ZH: Record<DestinySystem, string> = {
  bazi: '八字',
  astrology: '占星',
  numerology: '数字',
  houses: '命宫',
};

export const OPERATOR_LABELS_ZH: Record<FormulaOperator, string> = {
  eq: '等于',
  neq: '不等',
  gt: '大于',
  gte: '≥',
  lt: '小于',
  lte: '≤',
  contains: '包含',
  not_contains: '不含',
  in: '任一',
  not_in: '排除',
  is_true: '为是',
  is_false: '为否',
};

export const TRISTATE_LABELS_ZH: Record<TriStateResult, string> = {
  TRUE: '符合',
  FALSE: '不符',
  UNKNOWN: '缺料',
};

const TIAN_GAN_OPTIONS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
const DI_ZHI_OPTIONS = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const WU_XING_OPTIONS = ['木', '火', '土', '金', '水'];
const SHENG_XIAO_OPTIONS = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];
const SHI_SHEN_OPTIONS = ['比肩', '劫财', '食神', '伤官', '偏财', '正财', '七杀', '正官', '偏印', '正印'];

// 六柱刑冲破害合标准化下拉选项（全选项，免打字）
const SIX_TIAN_GAN_OPTIONS = ['相冲', '合土', '合金', '合水', '合木', '合火'];
const SIX_DI_ZHI_OPTIONS = ['相冲', '相刑', '自刑', '相破', '相害', '六合', '三合', '半合', '拱合', '三会'];
const SIX_ZHENG_ZHU_OPTIONS = [
  '天冲地冲', '天冲地刑', '天冲地合', '天冲地害',
  '天地双合', '天合地冲', '天比地冲', '天比地刑', '伏吟',
  '岁日天冲地冲', '岁日天合地冲', '岁日天地双合',
  '运日天冲地冲', '运日天地双合',
];
const SIX_LIU_YUE_OPTIONS = [
  '冲犯日支', '冲月提纲', '冲年支', '冲时支', '冲运支', '冲岁支',
  '月岁相冲', '月运相冲', '月岁同途', '月运同途',
  '天干冲', '天干合', '地支合', '天冲地冲', '天地双合',
  '相刑', '相害', '引动三合', '半合', '拱合', '伏吟', '气机平和',
];
const SIX_MORE_OPTIONS = ['岁运并临', '魁罡日', '十灵日', '十灵时', '四正全', '四生全', '四库全'];

const ZODIAC_SIGN_OPTIONS = [
  '白羊座', '金牛座', '双子座', '巨蟹座', '狮子座', '处女座',
  '天秤座', '天蝎座', '射手座', '摩羯座', '水瓶座', '双鱼座',
];
const PLANET_ZH_OPTIONS = ['太阳', '月亮', '水星', '金星', '火星', '木星', '土星', '天王星', '海王星', '冥王星'];
const ASTRO_HOUSE_NAMES = Array.from({ length: 12 }, (_, i) => `第${i + 1}宫`);
const NUM_PLANET_OPTIONS = ['太阳', '月亮', '火星', '水星', '木星', '金星', '土星', '天王星', '海王星'];
const NUM_BASE_ITEM_OPTIONS = ['核心', '本质', '智慧', '事业', '情感', '财富', '贵人', '挑战', '因果'];
const THAI_HOUSE_NAME_OPTIONS = THAI_HOUSES_ZH.map(h => h.nameZh);
const THAI_HOUSE_NATURE_OPTIONS = ['大吉', '吉', '中性', '凶', '大凶'];

const ENUM_OPS: FormulaOperator[] = ['eq', 'neq', 'in', 'not_in'];
const NUMBER_OPS: FormulaOperator[] = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'not_in'];
const LIST_OPS: FormulaOperator[] = ['contains', 'not_contains', 'in', 'not_in'];
const BOOL_OPS: FormulaOperator[] = ['is_true', 'is_false'];

/**
 * 统一命理字段注册表 (Unified Field Registry)
 * 八字大运/流年/流月全面采用十神字段；移除神煞；六柱刑冲破害合全部选项化。
 */
export const DESTINY_FIELD_REGISTRY: DestinyFieldDefinition[] = [
  // ===================== 八字：大运流年流月（十神） =====================
  { key: 'bazi.dayun.shiShen', system: 'bazi', group: '大运流年流月十神', label: '大运天干十神', valueType: 'enum', allowedOperators: ENUM_OPS, options: SHI_SHEN_OPTIONS, isTimeDependent: true },
  { key: 'bazi.dayun.zhiShiShen', system: 'bazi', group: '大运流年流月十神', label: '大运地支十神', valueType: 'enum', allowedOperators: ENUM_OPS, options: SHI_SHEN_OPTIONS, isTimeDependent: true },
  { key: 'bazi.dayun.allShiShen', system: 'bazi', group: '大运流年流月十神', label: '大运十神(含藏干)', valueType: 'string_list', allowedOperators: LIST_OPS, options: SHI_SHEN_OPTIONS, isTimeDependent: true },
  { key: 'bazi.liunian.shiShen', system: 'bazi', group: '大运流年流月十神', label: '流年天干十神', valueType: 'enum', allowedOperators: ENUM_OPS, options: SHI_SHEN_OPTIONS, isTimeDependent: true },
  { key: 'bazi.liunian.zhiShiShen', system: 'bazi', group: '大运流年流月十神', label: '流年地支十神', valueType: 'enum', allowedOperators: ENUM_OPS, options: SHI_SHEN_OPTIONS, isTimeDependent: true },
  { key: 'bazi.liunian.allShiShen', system: 'bazi', group: '大运流年流月十神', label: '流年十神(含藏干)', valueType: 'string_list', allowedOperators: LIST_OPS, options: SHI_SHEN_OPTIONS, isTimeDependent: true },
  { key: 'bazi.liuyue.shiShen', system: 'bazi', group: '大运流年流月十神', label: '流月天干十神', valueType: 'enum', allowedOperators: ENUM_OPS, options: SHI_SHEN_OPTIONS, isTimeDependent: true },
  { key: 'bazi.liuyue.zhiShiShen', system: 'bazi', group: '大运流年流月十神', label: '流月地支十神', valueType: 'enum', allowedOperators: ENUM_OPS, options: SHI_SHEN_OPTIONS, isTimeDependent: true },
  { key: 'bazi.liuyue.allShiShen', system: 'bazi', group: '大运流年流月十神', label: '流月十神(含藏干)', valueType: 'string_list', allowedOperators: LIST_OPS, options: SHI_SHEN_OPTIONS, isTimeDependent: true },

  // ===================== 八字：六柱刑冲破害合（全选项） =====================
  { key: 'bazi.sixPillars.diZhi', system: 'bazi', group: '六柱刑冲破害合', label: '地支刑冲破害合', valueType: 'string_list', allowedOperators: LIST_OPS, options: SIX_DI_ZHI_OPTIONS, isTimeDependent: true },
  { key: 'bazi.sixPillars.tianGan', system: 'bazi', group: '六柱刑冲破害合', label: '天干冲合', valueType: 'string_list', allowedOperators: LIST_OPS, options: SIX_TIAN_GAN_OPTIONS, isTimeDependent: true },
  { key: 'bazi.sixPillars.zhengZhu', system: 'bazi', group: '六柱刑冲破害合', label: '整柱刑冲合', valueType: 'string_list', allowedOperators: LIST_OPS, options: SIX_ZHENG_ZHU_OPTIONS, isTimeDependent: true },
  { key: 'bazi.sixPillars.liuYue', system: 'bazi', group: '六柱刑冲破害合', label: '流月冲合刑害', valueType: 'string_list', allowedOperators: LIST_OPS, options: SIX_LIU_YUE_OPTIONS, isTimeDependent: true },
  { key: 'bazi.sixPillars.more', system: 'bazi', group: '六柱刑冲破害合', label: '特殊格局', valueType: 'string_list', allowedOperators: LIST_OPS, options: SIX_MORE_OPTIONS, isTimeDependent: true },

  // ===================== 八字：原局四柱与十神 =====================
  { key: 'bazi.gender', system: 'bazi', group: '原局四柱', label: '性别', valueType: 'enum', allowedOperators: ['eq', 'neq'], options: ['男', '女'] },
  { key: 'bazi.dayElement', system: 'bazi', group: '原局四柱', label: '日主五行', valueType: 'enum', allowedOperators: ENUM_OPS, options: WU_XING_OPTIONS },
  { key: 'bazi.dayGan', system: 'bazi', group: '原局四柱', label: '日主天干', valueType: 'enum', allowedOperators: ENUM_OPS, options: TIAN_GAN_OPTIONS },
  { key: 'bazi.zodiac', system: 'bazi', group: '原局四柱', label: '生肖', valueType: 'enum', allowedOperators: ENUM_OPS, options: SHENG_XIAO_OPTIONS },
  { key: 'bazi.monthShiShen', system: 'bazi', group: '原局四柱', label: '月干十神', valueType: 'enum', allowedOperators: ENUM_OPS, options: SHI_SHEN_OPTIONS },
  { key: 'bazi.natalShiShenList', system: 'bazi', group: '原局四柱', label: '原局透干十神', valueType: 'string_list', allowedOperators: LIST_OPS, options: SHI_SHEN_OPTIONS },
  { key: 'bazi.monthZhi', system: 'bazi', group: '原局四柱', label: '月支（月令）', valueType: 'enum', allowedOperators: ENUM_OPS, options: DI_ZHI_OPTIONS },
  { key: 'bazi.dayZhi', system: 'bazi', group: '原局四柱', label: '日支（夫妻宫）', valueType: 'enum', allowedOperators: ENUM_OPS, options: DI_ZHI_OPTIONS },
  { key: 'bazi.yearZhi', system: 'bazi', group: '原局四柱', label: '年支', valueType: 'enum', allowedOperators: ENUM_OPS, options: DI_ZHI_OPTIONS },
  { key: 'bazi.hourZhi', system: 'bazi', group: '原局四柱', label: '时支', valueType: 'enum', allowedOperators: ENUM_OPS, options: DI_ZHI_OPTIONS, requiresBirthTime: true },

  // ===================== 八字：五行能量 =====================
  { key: 'bazi.element.wood', system: 'bazi', group: '五行能量', label: '五行木数量', valueType: 'number', allowedOperators: NUMBER_OPS, min: 0, max: 8, requiresBirthTime: true },
  { key: 'bazi.element.fire', system: 'bazi', group: '五行能量', label: '五行火数量', valueType: 'number', allowedOperators: NUMBER_OPS, min: 0, max: 8, requiresBirthTime: true },
  { key: 'bazi.element.earth', system: 'bazi', group: '五行能量', label: '五行土数量', valueType: 'number', allowedOperators: NUMBER_OPS, min: 0, max: 8, requiresBirthTime: true },
  { key: 'bazi.element.metal', system: 'bazi', group: '五行能量', label: '五行金数量', valueType: 'number', allowedOperators: NUMBER_OPS, min: 0, max: 8, requiresBirthTime: true },
  { key: 'bazi.element.water', system: 'bazi', group: '五行能量', label: '五行水数量', valueType: 'number', allowedOperators: NUMBER_OPS, min: 0, max: 8, requiresBirthTime: true },
  { key: 'bazi.element.dominant', system: 'bazi', group: '五行能量', label: '最旺五行', valueType: 'enum', allowedOperators: ENUM_OPS, options: WU_XING_OPTIONS, requiresBirthTime: true },
  { key: 'bazi.element.missing', system: 'bazi', group: '五行能量', label: '缺失五行', valueType: 'string_list', allowedOperators: LIST_OPS, options: WU_XING_OPTIONS, requiresBirthTime: true },

  // ===================== 占星：本命星座 =====================
  { key: 'astro.sun.sign', system: 'astrology', group: '本命星座', label: '太阳星座', valueType: 'enum', allowedOperators: ENUM_OPS, options: ZODIAC_SIGN_OPTIONS },
  { key: 'astro.moon.sign', system: 'astrology', group: '本命星座', label: '月亮星座', valueType: 'enum', allowedOperators: ENUM_OPS, options: ZODIAC_SIGN_OPTIONS },
  { key: 'astro.asc.sign', system: 'astrology', group: '本命星座', label: '上升星座', valueType: 'enum', allowedOperators: ENUM_OPS, options: ZODIAC_SIGN_OPTIONS, requiresBirthTime: true },
  { key: 'astro.mc.sign', system: 'astrology', group: '本命星座', label: '中天星座', valueType: 'enum', allowedOperators: ENUM_OPS, options: ZODIAC_SIGN_OPTIONS, requiresBirthTime: true },
  { key: 'astro.mercury.sign', system: 'astrology', group: '本命星座', label: '水星星座', valueType: 'enum', allowedOperators: ENUM_OPS, options: ZODIAC_SIGN_OPTIONS },
  { key: 'astro.venus.sign', system: 'astrology', group: '本命星座', label: '金星星座', valueType: 'enum', allowedOperators: ENUM_OPS, options: ZODIAC_SIGN_OPTIONS },
  { key: 'astro.mars.sign', system: 'astrology', group: '本命星座', label: '火星星座', valueType: 'enum', allowedOperators: ENUM_OPS, options: ZODIAC_SIGN_OPTIONS },
  { key: 'astro.jupiter.sign', system: 'astrology', group: '本命星座', label: '木星星座', valueType: 'enum', allowedOperators: ENUM_OPS, options: ZODIAC_SIGN_OPTIONS },
  { key: 'astro.saturn.sign', system: 'astrology', group: '本命星座', label: '土星星座', valueType: 'enum', allowedOperators: ENUM_OPS, options: ZODIAC_SIGN_OPTIONS },
  { key: 'astro.uranus.sign', system: 'astrology', group: '本命星座', label: '天王星星座', valueType: 'enum', allowedOperators: ENUM_OPS, options: ZODIAC_SIGN_OPTIONS },
  { key: 'astro.neptune.sign', system: 'astrology', group: '本命星座', label: '海王星星座', valueType: 'enum', allowedOperators: ENUM_OPS, options: ZODIAC_SIGN_OPTIONS },
  { key: 'astro.pluto.sign', system: 'astrology', group: '本命星座', label: '冥王星星座', valueType: 'enum', allowedOperators: ENUM_OPS, options: ZODIAC_SIGN_OPTIONS },

  // ===================== 占星：本命落宫与能量 =====================
  { key: 'astro.sun.house', system: 'astrology', group: '本命宫位', label: '太阳落宫', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 12, requiresBirthTime: true },
  { key: 'astro.moon.house', system: 'astrology', group: '本命宫位', label: '月亮落宫', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 12, requiresBirthTime: true },
  { key: 'astro.venus.house', system: 'astrology', group: '本命宫位', label: '金星落宫', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 12, requiresBirthTime: true },
  { key: 'astro.mars.house', system: 'astrology', group: '本命宫位', label: '火星落宫', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 12, requiresBirthTime: true },
  { key: 'astro.jupiter.house', system: 'astrology', group: '本命宫位', label: '木星落宫', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 12, requiresBirthTime: true },
  { key: 'astro.saturn.house', system: 'astrology', group: '本命宫位', label: '土星落宫', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 12, requiresBirthTime: true },
  { key: 'astro.retrogradeList', system: 'astrology', group: '本命宫位', label: '逆行星体', valueType: 'string_list', allowedOperators: LIST_OPS, options: PLANET_ZH_OPTIONS },
  { key: 'astro.emptyHouses', system: 'astrology', group: '本命宫位', label: '空宫列表', valueType: 'string_list', allowedOperators: LIST_OPS, options: ASTRO_HOUSE_NAMES, requiresBirthTime: true },
  { key: 'astro.element.fire', system: 'astrology', group: '本命宫位', label: '火象数量', valueType: 'number', allowedOperators: NUMBER_OPS, min: 0, max: 10 },
  { key: 'astro.element.earth', system: 'astrology', group: '本命宫位', label: '土象数量', valueType: 'number', allowedOperators: NUMBER_OPS, min: 0, max: 10 },
  { key: 'astro.element.air', system: 'astrology', group: '本命宫位', label: '风象数量', valueType: 'number', allowedOperators: NUMBER_OPS, min: 0, max: 10 },
  { key: 'astro.element.water', system: 'astrology', group: '本命宫位', label: '水象数量', valueType: 'number', allowedOperators: NUMBER_OPS, min: 0, max: 10 },

  // ===================== 占星：流年行运 =====================
  { key: 'astro.transit.jupiter.house', system: 'astrology', group: '流年行运', label: '木星过境宫', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 12, isTimeDependent: true, requiresBirthTime: true },
  { key: 'astro.transit.saturn.house', system: 'astrology', group: '流年行运', label: '土星过境宫', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 12, isTimeDependent: true, requiresBirthTime: true },
  { key: 'astro.transit.uranus.house', system: 'astrology', group: '流年行运', label: '天王过境宫', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 12, isTimeDependent: true, requiresBirthTime: true },
  { key: 'astro.transit.mars.house', system: 'astrology', group: '流年行运', label: '火星过境宫', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 12, isTimeDependent: true, requiresBirthTime: true },
  { key: 'astro.transit.sun.house', system: 'astrology', group: '流年行运', label: '太阳过境宫', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 12, isTimeDependent: true, requiresBirthTime: true },
  { key: 'astro.transit.jupiter.sign', system: 'astrology', group: '流年行运', label: '流年木星座', valueType: 'enum', allowedOperators: ENUM_OPS, options: ZODIAC_SIGN_OPTIONS, isTimeDependent: true },
  { key: 'astro.transit.saturn.sign', system: 'astrology', group: '流年行运', label: '流年土星座', valueType: 'enum', allowedOperators: ENUM_OPS, options: ZODIAC_SIGN_OPTIONS, isTimeDependent: true },

  // ===================== 数字学（流年流月优先，再本命数） =====================
  { key: 'num.flowYear', system: 'numerology', group: '流年流月', label: '流年数', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 9, isTimeDependent: true },
  { key: 'num.flowMonth', system: 'numerology', group: '流年流月', label: '流月数', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 9, isTimeDependent: true },
  { key: 'num.flowYearPlanet', system: 'numerology', group: '流年流月', label: '流年星体', valueType: 'enum', allowedOperators: ENUM_OPS, options: NUM_PLANET_OPTIONS, isTimeDependent: true },
  { key: 'num.flowMonthMatchesBase', system: 'numerology', group: '流年流月', label: '流月命中本命', valueType: 'boolean', allowedOperators: BOOL_OPS, isTimeDependent: true, requiresBirthTime: true },
  { key: 'num.flowMonthMatchedItems', system: 'numerology', group: '流年流月', label: '流月命中项', valueType: 'string_list', allowedOperators: LIST_OPS, options: NUM_BASE_ITEM_OPTIONS, isTimeDependent: true, requiresBirthTime: true },
  { key: 'num.core', system: 'numerology', group: '本命数', label: '核心数', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 9 },
  { key: 'num.corePlanet', system: 'numerology', group: '本命数', label: '核心星体', valueType: 'enum', allowedOperators: ENUM_OPS, options: NUM_PLANET_OPTIONS },
  { key: 'num.essence', system: 'numerology', group: '本命数', label: '本质数', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 9, requiresBirthTime: true },
  { key: 'num.wisdom', system: 'numerology', group: '本命数', label: '智慧数', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 9, requiresBirthTime: true },
  { key: 'num.career', system: 'numerology', group: '本命数', label: '事业数', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 9 },
  { key: 'num.emotion', system: 'numerology', group: '本命数', label: '情感数', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 9 },
  { key: 'num.wealth', system: 'numerology', group: '本命数', label: '财富数', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 9 },
  { key: 'num.noble', system: 'numerology', group: '本命数', label: '贵人数', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 9 },
  { key: 'num.challenge', system: 'numerology', group: '本命数', label: '挑战数', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 9, requiresBirthTime: true },
  { key: 'num.karma', system: 'numerology', group: '本命数', label: '因果数', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 9, requiresBirthTime: true },

  // ===================== 十二命宫（泰式巡环） =====================
  { key: 'houses.symbolName', system: 'houses', group: '十二命宫', label: '命宫名称', valueType: 'enum', allowedOperators: ENUM_OPS, options: THAI_HOUSE_NAME_OPTIONS, isTimeDependent: true },
  { key: 'houses.nature', system: 'houses', group: '十二命宫', label: '命宫吉凶', valueType: 'enum', allowedOperators: ENUM_OPS, options: THAI_HOUSE_NATURE_OPTIONS, isTimeDependent: true },
  { key: 'houses.palaceNumber', system: 'houses', group: '十二命宫', label: '命宫序号', valueType: 'number', allowedOperators: NUMBER_OPS, min: 1, max: 12, isTimeDependent: true },
  { key: 'houses.age', system: 'houses', group: '十二命宫', label: '当年岁数', valueType: 'number', allowedOperators: NUMBER_OPS, min: 0, max: 120, isTimeDependent: true },
];

const FIELD_MAP = new Map<string, DestinyFieldDefinition>(
  DESTINY_FIELD_REGISTRY.map(f => [f.key, f])
);

export function getFieldByKey(key: string): DestinyFieldDefinition | undefined {
  return FIELD_MAP.get(key);
}

export function getFieldsBySystem(system: DestinySystem): DestinyFieldDefinition[] {
  return DESTINY_FIELD_REGISTRY.filter(f => f.system === system);
}

export function getGroupedFieldsBySystem(system: DestinySystem): Record<string, DestinyFieldDefinition[]> {
  const groups: Record<string, DestinyFieldDefinition[]> = {};
  getFieldsBySystem(system).forEach(f => {
    if (!groups[f.group]) groups[f.group] = [];
    groups[f.group].push(f);
  });
  return groups;
}

export function getDefaultValueForField(field: DestinyFieldDefinition, operator: FormulaOperator): string | number | boolean | string[] {
  if (operator === 'is_true') return true;
  if (operator === 'is_false') return false;
  if (operator === 'in' || operator === 'not_in') {
    return field.options && field.options.length > 0 ? [field.options[0]] : [];
  }
  if (field.valueType === 'number') {
    return field.min !== undefined ? Math.max(1, field.min) : 1;
  }
  if (field.valueType === 'boolean') return true;
  if (field.options && field.options.length > 0) return field.options[0];
  return '';
}
