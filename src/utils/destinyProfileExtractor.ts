import { Solar } from 'lunar-javascript';
import type { SavedClient } from '../types';
import { calculatePillarShenSha } from './baziShenSha';
import { calculateSixPillarsTips } from './baziSixPillars';
import { calculateCelestialPositions, calculateAspectsList } from './astrologyMultiCharts';
import { calculateTransitPlanets, calculateTransitToNatalAspects } from './astrologyTransits';

// 复用现有 App 的核心基础映射
const SHI_SHEN_MAP: Record<string, string> = {
  '甲甲': '比肩', '甲乙': '劫财', '甲丙': '食神', '甲丁': '伤官', '甲戊': '偏财', '甲己': '正财', '甲庚': '七杀', '甲辛': '正官', '甲壬': '偏印', '甲癸': '正印',
  '乙甲': '劫财', '乙乙': '比肩', '乙丙': '伤官', '乙丁': '食神', '乙戊': '正财', '乙己': '偏财', '乙庚': '正官', '乙辛': '七杀', '乙壬': '正印', '乙癸': '偏印',
  '丙甲': '偏印', '丙乙': '正印', '丙丙': '比肩', '丙丁': '劫财', '丙戊': '食神', '丙己': '伤官', '丙庚': '偏财', '丙辛': '正财', '丙壬': '七杀', '丙癸': '正官',
  '丁甲': '正印', '丁乙': '偏印', '丁丙': '劫财', '丁丁': '比肩', '丁戊': '伤官', '丁己': '食神', '丁庚': '正财', '丁辛': '偏财', '丁壬': '正官', '丁癸': '七杀',
  '戊甲': '七杀', '戊乙': '正官', '戊丙': '偏印', '戊丁': '正印', '戊戊': '比肩', '戊己': '劫财', '戊庚': '食神', '戊辛': '伤官', '戊壬': '偏财', '戊癸': '正财',
  '己甲': '正官', '己乙': '七杀', '己丙': '正印', '己丁': '偏印', '己戊': '劫财', '己己': '比肩', '己庚': '伤官', '己辛': '食神', '己壬': '正财', '己癸': '偏财',
  '庚甲': '偏财', '庚乙': '正财', '庚丙': '七杀', '庚丁': '正官', '庚戊': '偏印', '庚己': '正印', '庚庚': '比肩', '庚辛': '劫财', '庚壬': '食神', '庚癸': '伤官',
  '辛甲': '正财', '辛乙': '偏财', '辛丙': '正官', '辛丁': '七杀', '辛戊': '正印', '辛己': '偏印', '辛庚': '劫财', '辛辛': '比肩', '辛壬': '伤官', '辛癸': '食神',
  '壬甲': '食神', '壬乙': '伤官', '壬丙': '偏财', '壬丁': '正财', '壬戊': '七杀', '壬己': '正官', '壬庚': '偏印', '壬辛': '正印', '壬壬': '比肩', '壬癸': '劫财',
  '癸甲': '伤官', '癸乙': '食神', '癸丙': '正财', '癸丁': '偏财', '癸戊': '正官', '癸己': '七杀', '癸庚': '正印', '癸辛': '偏印', '癸壬': '劫财', '癸癸': '比肩',
};

const CHAR_TO_ELEMENT: Record<string, string> = {
  '甲': '木', '乙': '木', '寅': '木', '卯': '木',
  '丙': '火', '丁': '火', '巳': '火', '午': '火',
  '戊': '土', '己': '土', '辰': '土', '戌': '土', '丑': '土', '未': '土',
  '庚': '金', '辛': '金', '申': '金', '酉': '金',
  '壬': '水', '癸': '水', '亥': '水', '子': '水',
};

const ZHI_TO_ZODIAC: Record<string, string> = {
  '子': '鼠', '丑': '牛', '寅': '虎', '卯': '兔', '辰': '龙', '巳': '蛇',
  '午': '马', '未': '羊', '申': '猴', '酉': '鸡', '戌': '狗', '亥': '猪',
};

const ZHI_HIDE_GAN: Record<string, string[]> = {
  '子': ['癸'], '丑': ['己', '癸', '辛'], '寅': ['甲', '丙', '戊'], '卯': ['乙'],
  '辰': ['戊', '乙', '癸'], '巳': ['丙', '庚', '戊'], '午': ['丁', '己'], '未': ['己', '丁', '乙'],
  '申': ['庚', '壬', '戊'], '酉': ['辛'], '戌': ['戊', '辛', '丁'], '亥': ['壬', '甲'],
};

const ZHI_PO_PAIRS: [string, string][] = [
  ['子', '酉'], ['午', '卯'], ['辰', '丑'], ['戌', '未'], ['寅', '亥'], ['巳', '申'],
];

const NUM_PLANET_MAP: Record<number, string> = {
  1: '太阳', 2: '月亮', 3: '火星', 4: '水星', 5: '木星',
  6: '金星', 7: '土星', 8: '天王星', 9: '海王星',
};

// 全华语泰式十二命宫对照（与 App.tsx 中 THAI_DESTINY_SYMBOLS 12 宫一一对应）
export const THAI_HOUSES_ZH = [
  { id: 0, palaceNo: 1, nameZh: '佛塔宫', natureZh: '吉', descZh: '平静安稳、小事顺遂、积善功德' },
  { id: 1, palaceNo: 2, nameZh: '龙王宫', natureZh: '大吉', descZh: '权势地位、影响力大、偏财机遇' },
  { id: 2, palaceNo: 3, nameZh: '女巫宫', natureZh: '中性', descZh: '魅力神秘、直觉敏锐、暗藏波动' },
  { id: 3, palaceNo: 4, nameZh: '老医宫', natureZh: '吉', descZh: '智慧治愈、贵人良言、化解忧患' },
  { id: 4, palaceNo: 5, nameZh: '囚徒宫', natureZh: '凶', descZh: '受限困顿、防官非合约与压力' },
  { id: 5, palaceNo: 6, nameZh: '龟仙宫', natureZh: '吉', descZh: '稳步前行、慢工出细活、福寿安康' },
  { id: 6, palaceNo: 7, nameZh: '金伞宫', natureZh: '大吉', descZh: '名望显赫、事业繁荣、极大成功' },
  { id: 7, palaceNo: 8, nameZh: '罗睺宫', natureZh: '凶', descZh: '变动阻力、防小人是非与突发状况' },
  { id: 8, palaceNo: 9, nameZh: '宫殿宫', natureZh: '大吉', descZh: '高贵显达、事业扩张、投资有成' },
  { id: 9, palaceNo: 10, nameZh: '皇室宫', natureZh: '吉', descZh: '家宅安稳、置产得禄、荣誉提升' },
  { id: 10, palaceNo: 11, nameZh: '断头宫', natureZh: '大凶', descZh: '高风险警讯、防意外破耗与剧烈波动' },
  { id: 11, palaceNo: 12, nameZh: '银伞宫', natureZh: '吉', descZh: '顺遂护佑、声誉良好、稳定收获' },
];

function getRootDigit(val: string | number): number {
  const s = String(val).replace(/[^0-9]/g, '');
  if (!s) return 0;
  let sum = s.split('').reduce((acc, d) => acc + parseInt(d, 10), 0);
  while (sum > 9) {
    sum = String(sum).split('').reduce((acc, d) => acc + parseInt(d, 10), 0);
  }
  return sum;
}

export interface ClientDestinySnapshot {
  clientId: string;
  clientName: string;
  targetYear: number;
  targetMonth: number;
  hasBirthDate: boolean;
  hasBirthTime: boolean;
  hasGender: boolean;
  hasLocation: boolean;
  // 按统一字段路径直接存取，缺失字段为 undefined（触发 UNKNOWN 数据不足）
  fields: Record<string, string | number | boolean | string[] | undefined>;
  missingReasonsByKey: Record<string, string>;
}

const snapshotCache = new Map<string, ClientDestinySnapshot>();
const MAX_CACHE_SIZE = 5000;

export function clearDestinySnapshotCache() {
  snapshotCache.clear();
}

/**
 * 直接调用现有 App 体系的八字、占星、数字学、十二命宫计算引擎，
 * 提取某位人物在指定目标年份与月份下的统一命理快照。
 */
export function extractClientDestinySnapshot(
  client: SavedClient,
  targetYear: number,
  targetMonth: number
): ClientDestinySnapshot {
  const safeYear = Number.isFinite(targetYear) ? Math.floor(targetYear) : new Date().getFullYear();
  const safeMonth = Number.isFinite(targetMonth) ? Math.min(12, Math.max(1, Math.floor(targetMonth))) : (new Date().getMonth() + 1);

  const nowForCache = new Date();
  const todayCacheStr = `${nowForCache.getFullYear()}-${nowForCache.getMonth() + 1}-${nowForCache.getDate()}`;
  const cacheKey = [
    client.id,
    client.birthDate || '',
    client.birthTime || '',
    client.hasUnknownTime ? '1' : '0',
    client.gender || '',
    client.latitude ?? '',
    client.longitude ?? '',
    safeYear,
    safeMonth,
    todayCacheStr,
  ].join('|');

  const cached = snapshotCache.get(cacheKey);
  if (cached) return cached;

  const fields: Record<string, string | number | boolean | string[] | undefined> = {};
  const missingReasonsByKey: Record<string, string> = {};

  const hasBirthDate = Boolean(client.birthDate && /^\d{4}-\d{1,2}-\d{1,2}$/.test(client.birthDate.trim()));
  const hasBirthTime = Boolean(!client.hasUnknownTime && client.birthTime && /^\d{1,2}:\d{1,2}/.test(client.birthTime.trim()));
  const hasGender = client.gender === 'male' || client.gender === 'female';
  const hasLocation = typeof client.latitude === 'number' && !Number.isNaN(client.latitude) && typeof client.longitude === 'number' && !Number.isNaN(client.longitude);

  const markMissing = (key: string, reason: string) => {
    fields[key] = undefined;
    missingReasonsByKey[key] = reason;
  };

  // 基础人物信息
  if (hasGender) {
    fields['bazi.gender'] = client.gender === 'male' ? '男' : '女';
  } else {
    markMissing('bazi.gender', '未填写性别');
  }

  if (!hasBirthDate) {
    const snapshot: ClientDestinySnapshot = {
      clientId: client.id,
      clientName: client.name,
      targetYear: safeYear,
      targetMonth: safeMonth,
      hasBirthDate,
      hasBirthTime,
      hasGender,
      hasLocation,
      fields,
      missingReasonsByKey,
    };
    return snapshot;
  }

  const [y, m, d] = client.birthDate.split('-').map(Number);
  const [hh, mm] = hasBirthTime ? client.birthTime.split(':').map(Number) : [12, 0];
  const genderNum = client.gender === 'male' ? 1 : 0;

  // =========================================================
  // 1. 八字体系 (复用 lunar-javascript + baziShenSha + baziSixPillars)
  // =========================================================
  try {
    const solar = Solar.fromYmdHms(y, m, d, hh, mm, 0);
    const lunar = solar.getLunar();
    const eightChar = lunar.getEightChar();

    const yGan = eightChar.getYearGan();
    const yZhi = eightChar.getYearZhi();
    const mGan = eightChar.getMonthGan();
    const mZhi = eightChar.getMonthZhi();
    const dGan = eightChar.getDayGan();
    const dZhi = eightChar.getDayZhi();
    const hGan = hasBirthTime ? eightChar.getTimeGan() : '';
    const hZhi = hasBirthTime ? eightChar.getTimeZhi() : '';

    fields['bazi.dayGan'] = dGan;
    fields['bazi.dayElement'] = CHAR_TO_ELEMENT[dGan];
    fields['bazi.yearGan'] = yGan;
    fields['bazi.yearZhi'] = yZhi;
    fields['bazi.yearGanZhi'] = `${yGan}${yZhi}`;
    fields['bazi.monthGan'] = mGan;
    fields['bazi.monthZhi'] = mZhi;
    fields['bazi.monthGanZhi'] = `${mGan}${mZhi}`;
    fields['bazi.dayZhi'] = dZhi;
    fields['bazi.dayGanZhi'] = `${dGan}${dZhi}`;
    fields['bazi.zodiac'] = ZHI_TO_ZODIAC[yZhi];
    fields['bazi.taiYuan'] = eightChar.getTaiYuan();
    fields['bazi.monthShiShen'] = SHI_SHEN_MAP[`${dGan}${mGan}`];

    if (hasBirthTime) {
      fields['bazi.hourGan'] = hGan;
      fields['bazi.hourZhi'] = hZhi;
      fields['bazi.hourGanZhi'] = `${hGan}${hZhi}`;
      fields['bazi.mingGong'] = eightChar.getMingGong();
      fields['bazi.shenGong'] = eightChar.getShenGong();
    } else {
      markMissing('bazi.hourGan', '出生时辰未知');
      markMissing('bazi.hourZhi', '出生时辰未知');
      markMissing('bazi.hourGanZhi', '出生时辰未知');
      markMissing('bazi.mingGong', '出生时辰未知，无法排命宫');
      markMissing('bazi.shenGong', '出生时辰未知，无法排身宫');
    }

    // 五行计数（若有出生时辰则算八字，无出生时辰则标记五行能量数据不足以避免误判）
    if (hasBirthTime) {
      const counts: Record<string, number> = { '木': 0, '火': 0, '土': 0, '金': 0, '水': 0 };
      [yGan, yZhi, mGan, mZhi, dGan, dZhi, hGan, hZhi].forEach(c => {
        const el = CHAR_TO_ELEMENT[c];
        if (el && counts[el] !== undefined) counts[el]++;
      });
      fields['bazi.element.wood'] = counts['木'];
      fields['bazi.element.fire'] = counts['火'];
      fields['bazi.element.earth'] = counts['土'];
      fields['bazi.element.metal'] = counts['金'];
      fields['bazi.element.water'] = counts['水'];

      const sortedElems = Object.entries(counts).sort((a, b) => b[1] - a[1]);
      fields['bazi.element.dominant'] = sortedElems[0]?.[0];
      fields['bazi.element.missing'] = Object.entries(counts).filter(([, c]) => c === 0).map(([k]) => k);
    } else {
      markMissing('bazi.element.wood', '出生时辰未知，五行计数不完整');
      markMissing('bazi.element.fire', '出生时辰未知，五行计数不完整');
      markMissing('bazi.element.earth', '出生时辰未知，五行计数不完整');
      markMissing('bazi.element.metal', '出生时辰未知，五行计数不完整');
      markMissing('bazi.element.water', '出生时辰未知，五行计数不完整');
      markMissing('bazi.element.dominant', '出生时辰未知，五行计数不完整');
      markMissing('bazi.element.missing', '出生时辰未知，五行计数不完整');
    }

    // 透干十神列表
    const stemShiShens = [
      SHI_SHEN_MAP[`${dGan}${yGan}`],
      SHI_SHEN_MAP[`${dGan}${mGan}`],
      ...(hasBirthTime ? [SHI_SHEN_MAP[`${dGan}${hGan}`]] : []),
    ].filter(Boolean);
    fields['bazi.natalShiShenList'] = Array.from(new Set(stemShiShens));

    // 原局神煞（复用 calculatePillarShenSha）
    const pillarsCtx = {
      year: { gan: yGan, zhi: yZhi },
      month: { gan: mGan, zhi: mZhi },
      day: { gan: dGan, zhi: dZhi },
      hour: { gan: hGan, zhi: hZhi },
      gender: genderNum,
    };
    const yearSS = calculatePillarShenSha(pillarsCtx.year, 'year', pillarsCtx);
    const monthSS = calculatePillarShenSha(pillarsCtx.month, 'month', pillarsCtx);
    const daySS = calculatePillarShenSha(pillarsCtx.day, 'day', pillarsCtx);
    const hourSS = hasBirthTime ? calculatePillarShenSha(pillarsCtx.hour, 'hour', pillarsCtx) : [];
    fields['bazi.dayShenShaList'] = daySS.map(s => s.name);
    fields['bazi.natalShenShaList'] = Array.from(new Set([...yearSS, ...monthSS, ...daySS, ...hourSS].map(s => s.name)));

    // 流年干支与十神（采用目标年年中 6 月 15 日以确保已过立春）
    const targetSolarMid = Solar.fromYmd(safeYear, 6, 15);
    const liuNianGanZhi = targetSolarMid.getLunar().getEightChar().getYear();
    const suiGan = liuNianGanZhi.substring(0, 1);
    const suiZhi = liuNianGanZhi.substring(1, 2);
    const suiGanSS = SHI_SHEN_MAP[`${dGan}${suiGan}`];
    const suiZhiHides = (ZHI_HIDE_GAN[suiZhi] || []).map(g => SHI_SHEN_MAP[`${dGan}${g}`]).filter(Boolean);
    fields['bazi.liunian.ganZhi'] = liuNianGanZhi;
    fields['bazi.liunian.gan'] = suiGan;
    fields['bazi.liunian.zhi'] = suiZhi;
    fields['bazi.liunian.shiShen'] = suiGanSS;
    fields['bazi.liunian.zhiShiShen'] = suiZhiHides[0];
    fields['bazi.liunian.allShiShen'] = Array.from(new Set([suiGanSS, ...suiZhiHides].filter(Boolean)));

    // 流月干支与十神（取目标年目标月 15 日作为该月节气中段）
    const targetMonthSolar = Solar.fromYmd(safeYear, safeMonth, 15);
    const liuYueGanZhi = targetMonthSolar.getLunar().getEightChar().getMonth();
    const yueGan = liuYueGanZhi.substring(0, 1);
    const yueZhi = liuYueGanZhi.substring(1, 2);
    const yueGanSS = SHI_SHEN_MAP[`${dGan}${yueGan}`];
    const yueZhiHides = (ZHI_HIDE_GAN[yueZhi] || []).map(g => SHI_SHEN_MAP[`${dGan}${g}`]).filter(Boolean);
    fields['bazi.liuyue.ganZhi'] = liuYueGanZhi;
    fields['bazi.liuyue.gan'] = yueGan;
    fields['bazi.liuyue.zhi'] = yueZhi;
    fields['bazi.liuyue.shiShen'] = yueGanSS;
    fields['bazi.liuyue.zhiShiShen'] = yueZhiHides[0];
    fields['bazi.liuyue.allShiShen'] = Array.from(new Set([yueGanSS, ...yueZhiHides].filter(Boolean)));

    // 大运（依赖性别，产出天干十神、地支十神及全藏干十神）
    let yunGan = '';
    let yunZhi = '';
    if (hasGender) {
      const yun = eightChar.getYun(genderNum);
      const daYunList = yun.getDaYun();
      let matchedDaYun = daYunList.find((dy: any) => safeYear >= dy.getStartYear() && safeYear <= dy.getEndYear());
      if (!matchedDaYun && daYunList.length > 0) {
        if (daYunList[1] && safeYear < daYunList[1].getStartYear()) matchedDaYun = daYunList[0];
        else matchedDaYun = daYunList[daYunList.length - 1];
      }
      let dyGz = matchedDaYun?.getGanZhi ? matchedDaYun.getGanZhi() : '';
      if (!dyGz && matchedDaYun?.getXiaoYun) {
        const xyList = matchedDaYun.getXiaoYun();
        const xy = xyList.find((item: any) => item.getYear() === safeYear) || xyList[0];
        dyGz = xy?.getGanZhi ? xy.getGanZhi() : '';
      }
      if (dyGz && dyGz.length >= 2) {
        yunGan = dyGz.substring(0, 1);
        yunZhi = dyGz.substring(1, 2);
        const yunGanSS = SHI_SHEN_MAP[`${dGan}${yunGan}`];
        const yunZhiHides = (ZHI_HIDE_GAN[yunZhi] || []).map(g => SHI_SHEN_MAP[`${dGan}${g}`]).filter(Boolean);
        fields['bazi.dayun.ganZhi'] = dyGz;
        fields['bazi.dayun.gan'] = yunGan;
        fields['bazi.dayun.zhi'] = yunZhi;
        fields['bazi.dayun.shiShen'] = yunGanSS;
        fields['bazi.dayun.zhiShiShen'] = yunZhiHides[0];
        fields['bazi.dayun.allShiShen'] = Array.from(new Set([yunGanSS, ...yunZhiHides].filter(Boolean)));
      } else {
        markMissing('bazi.dayun.ganZhi', '该年份不在大运覆盖范围内');
        markMissing('bazi.dayun.shiShen', '该年份不在大运覆盖范围内');
        markMissing('bazi.dayun.zhiShiShen', '该年份不在大运覆盖范围内');
        markMissing('bazi.dayun.allShiShen', '该年份不在大运覆盖范围内');
      }
    } else {
      markMissing('bazi.dayun.ganZhi', '未填写性别，无法推算大运');
      markMissing('bazi.dayun.shiShen', '未填写性别，无法推算大运');
      markMissing('bazi.dayun.zhiShiShen', '未填写性别，无法推算大运');
      markMissing('bazi.dayun.allShiShen', '未填写性别，无法推算大运');
    }

    // 细盘六柱提示（复用 calculateSixPillarsTips，并补齐地支六破与六合标准标签）
    const sixTips = calculateSixPillarsTips(
      {
        year: { gan: yGan, zhi: yZhi },
        month: { gan: mGan, zhi: mZhi },
        day: { gan: dGan, zhi: dZhi },
        hour: { gan: hGan, zhi: hZhi },
        yun: { gan: yunGan, zhi: yunZhi },
        sui: { gan: suiGan, zhi: suiZhi },
      },
      { gan: yueGan, zhi: yueZhi }
    );

    const enrichedDiZhi = [...sixTips.diZhi];
    const presentZhis = [yZhi, mZhi, dZhi, hasBirthTime ? hZhi : '', yunZhi, suiZhi].filter(Boolean);
    for (let i = 0; i < presentZhis.length; i++) {
      for (let j = i + 1; j < presentZhis.length; j++) {
        for (const [a, b] of ZHI_PO_PAIRS) {
          if ((presentZhis[i] === a && presentZhis[j] === b) || (presentZhis[i] === b && presentZhis[j] === a)) {
            const tag = `${a}${b}相破`;
            if (!enrichedDiZhi.includes(tag)) enrichedDiZhi.push(tag);
          }
        }
      }
    }
    if (sixTips.diZhi.some(item => /可合[木火土金水]$/.test(item)) && !enrichedDiZhi.includes('六合')) {
      enrichedDiZhi.push('六合');
    }
    if (sixTips.diZhi.some(item => item.includes('三刑')) && !enrichedDiZhi.includes('相刑')) {
      enrichedDiZhi.push('相刑');
    }

    const enrichedLiuYue = [...sixTips.liuYue];
    const addLiuYueTag = (tag: string) => {
      if (!enrichedLiuYue.includes(tag)) enrichedLiuYue.push(tag);
    };
    sixTips.liuYue.forEach(item => {
      if (item.includes('冲年支')) addLiuYueTag('冲年支');
      if (item.includes('冲时支')) addLiuYueTag('冲时支');
      if (item.includes('冲运支')) addLiuYueTag('冲运支');
      if (item.includes('冲岁支')) addLiuYueTag('冲岁支');
      if (/天干.+冲/.test(item)) addLiuYueTag('天干冲');
      if (/天干.+合/.test(item)) addLiuYueTag('天干合');
      if (/地支.+合/.test(item)) addLiuYueTag('地支合');
    });

    fields['bazi.sixPillars.tianGan'] = sixTips.tianGan;
    fields['bazi.sixPillars.diZhi'] = enrichedDiZhi;
    fields['bazi.sixPillars.zhengZhu'] = sixTips.zhengZhu;
    fields['bazi.sixPillars.liuYue'] = enrichedLiuYue;
    fields['bazi.sixPillars.more'] = sixTips.more;
  } catch (err) {
    console.error('Bazi extraction error:', err);
  }

  // =========================================================
  // 2. 占星体系 (复用 astrologyMultiCharts + astrologyTransits)
  // =========================================================
  try {
    const tz = 8; // 默认东八区（与现有 App 默认设置一致）
    const lat = hasLocation ? client.latitude : 3.139;
    const lng = hasLocation ? client.longitude : 101.6869;
    const utcDate = new Date(Date.UTC(y, m - 1, d, hh - tz, mm));
    const natal = calculateCelestialPositions(utcDate, lat, lng);

    const planetKeyMap: Record<string, string> = {
      Sun: 'sun', Moon: 'moon', Mercury: 'mercury', Venus: 'venus', Mars: 'mars',
      Jupiter: 'jupiter', Saturn: 'saturn', Uranus: 'uranus', Neptune: 'neptune', Pluto: 'pluto',
    };

    const retrogradeNames: string[] = [];
    let fireCount = 0, earthCount = 0, airCount = 0, waterCount = 0;
    let yangCount = 0, yinCount = 0;

    natal.planets.forEach(p => {
      const k = planetKeyMap[p.id];
      if (!k) return;
      fields[`astro.${k}.sign`] = p.sign.name;

      if (hasBirthTime) {
        fields[`astro.${k}.house`] = p.house;
      } else {
        markMissing(`astro.${k}.house`, '出生时辰未知，无法计算占星宫位');
      }

      if (p.isRetrograde) retrogradeNames.push(p.name);
      if (p.signIndex % 2 === 0) yangCount++; else yinCount++;
      const elem = p.signIndex % 4;
      if (elem === 0) fireCount++;
      else if (elem === 1) earthCount++;
      else if (elem === 2) airCount++;
      else waterCount++;
    });

    if (hasBirthTime) {
      fields['astro.asc.sign'] = natal.ascSign.name;
      fields['astro.mc.sign'] = natal.mcSign.name;
      const occupiedHouses = new Set(natal.planets.map(p => p.house).filter(Boolean));
      const emptyHouses: string[] = [];
      for (let h = 1; h <= 12; h++) {
        if (!occupiedHouses.has(h)) emptyHouses.push(`第${h}宫`);
      }
      fields['astro.emptyHouses'] = emptyHouses;
    } else {
      const reason = '出生时辰未知，无法计算上升/中天与空宫';
      markMissing('astro.asc.sign', reason);
      markMissing('astro.mc.sign', reason);
      markMissing('astro.emptyHouses', reason);
    }

    fields['astro.retrogradeList'] = retrogradeNames;
    fields['astro.element.fire'] = fireCount;
    fields['astro.element.earth'] = earthCount;
    fields['astro.element.air'] = airCount;
    fields['astro.element.water'] = waterCount;
    fields['astro.polarity.yang'] = yangCount;
    fields['astro.polarity.yin'] = yinCount;

    const natalAspects = calculateAspectsList(natal.planets);
    fields['astro.natalAspects'] = natalAspects.map(
      a => `${a.planet1.name}${a.aspect.shortName}${a.planet2.name}`
    );

    // 目标年月行运过境（复用 calculateTransitPlanets & calculateTransitToNatalAspects）
    const transitDateStr = `${safeYear}-${String(safeMonth).padStart(2, '0')}-15`;
    const transitPlanets = calculateTransitPlanets(transitDateStr, '12:00', tz, natal.ascSignIdx);
    const transitMap = new Map(transitPlanets.map(tp => [tp.id, tp]));

    const tJup = transitMap.get('Jupiter');
    const tSat = transitMap.get('Saturn');
    const tUra = transitMap.get('Uranus');
    const tMar = transitMap.get('Mars');
    const tSun = transitMap.get('Sun');

    if (tJup) fields['astro.transit.jupiter.sign'] = tJup.signName;
    if (tSat) fields['astro.transit.saturn.sign'] = tSat.signName;

    if (hasBirthTime) {
      if (tJup) fields['astro.transit.jupiter.house'] = tJup.natalHouse;
      if (tSat) fields['astro.transit.saturn.house'] = tSat.natalHouse;
      if (tUra) fields['astro.transit.uranus.house'] = tUra.natalHouse;
      if (tMar) fields['astro.transit.mars.house'] = tMar.natalHouse;
      if (tSun) fields['astro.transit.sun.house'] = tSun.natalHouse;
    } else {
      const reason = '出生时辰未知，无法计算行运过境本命宫位';
      markMissing('astro.transit.jupiter.house', reason);
      markMissing('astro.transit.saturn.house', reason);
      markMissing('astro.transit.uranus.house', reason);
      markMissing('astro.transit.mars.house', reason);
      markMissing('astro.transit.sun.house', reason);
    }

    const natalPoints = [
      ...natal.planets.map(p => ({ id: p.id, name: p.name, symbol: p.symbol, longitude: p.longitude })),
      ...(hasBirthTime
        ? [
            { id: 'ASC', name: '上升', symbol: 'ASC', longitude: natal.asc },
            { id: 'MC', name: '中天', symbol: 'MC', longitude: natal.mc },
          ]
        : []),
    ];
    const transitAspects = calculateTransitToNatalAspects(transitPlanets, natalPoints);
    fields['astro.transitAspects'] = transitAspects.map(
      a => `流年${a.transitPlanet.name}${a.aspect.shortName}本命${a.natalPlanet.name}`
    );
  } catch (err) {
    console.error('Astrology extraction error:', err);
  }

  // =========================================================
  // 3. 数字学体系 (完全复用 App.tsx 的归元数公式)
  // =========================================================
  try {
    const yearVal = String(y);
    const monthVal = String(m).padStart(2, '0');
    const dayVal = String(d).padStart(2, '0');

    const yearRoot = getRootDigit(yearVal);
    const monthRoot = getRootDigit(monthVal);
    const dayRoot = getRootDigit(dayVal);
    const coreVal = getRootDigit(yearRoot + monthRoot + dayRoot);

    let wealthVal = yearRoot - 1;
    if (wealthVal <= 0) wealthVal = 9;
    const nobleVal = getRootDigit(coreVal + 2);

    fields['num.core'] = coreVal;
    fields['num.corePlanet'] = NUM_PLANET_MAP[coreVal];
    fields['num.career'] = monthRoot;
    fields['num.emotion'] = dayRoot;
    fields['num.wealth'] = wealthVal;
    fields['num.noble'] = nobleVal;

    const flowYearVal = getRootDigit(coreVal.toString() + safeYear.toString());
    const flowMonthVal = getRootDigit(coreVal.toString() + safeYear.toString() + safeMonth.toString());
    fields['num.flowYear'] = flowYearVal;
    fields['num.flowYearPlanet'] = NUM_PLANET_MAP[flowYearVal];
    fields['num.flowMonth'] = flowMonthVal;

    if (hasBirthTime) {
      const hourRoot = getRootDigit(String(hh));
      const challengeVal = getRootDigit(dayRoot + hourRoot);
      const karmaVal = getRootDigit(hourRoot + monthRoot);

      fields['num.essence'] = hourRoot;
      fields['num.wisdom'] = hourRoot;
      fields['num.challenge'] = challengeVal;
      fields['num.karma'] = karmaVal;

      const baseItems: Array<{ label: string; val: number }> = [
        { label: '核心', val: coreVal },
        { label: '本质', val: hourRoot },
        { label: '智慧', val: hourRoot },
        { label: '事业', val: monthRoot },
        { label: '情感', val: dayRoot },
        { label: '财富', val: wealthVal },
        { label: '贵人', val: nobleVal },
        { label: '挑战', val: challengeVal },
        { label: '因果', val: karmaVal },
      ];
      const matchedItems = baseItems.filter(it => it.val === flowMonthVal).map(it => it.label);
      fields['num.flowMonthMatchesBase'] = matchedItems.length > 0;
      fields['num.flowMonthMatchedItems'] = matchedItems;
    } else {
      markMissing('num.essence', '出生时辰未知，无法计算本质数');
      markMissing('num.wisdom', '出生时辰未知，无法计算智慧数');
      markMissing('num.challenge', '出生时辰未知，无法计算挑战数');
      markMissing('num.karma', '出生时辰未知，无法计算因果数');
      // 即使无时辰，仍可基于核心/事业/情感/财富/贵人计算部分，但为严谨起见标记为数据不足
      markMissing('num.flowMonthMatchesBase', '出生时辰未知，本命数字矩阵不完整');
      markMissing('num.flowMonthMatchedItems', '出生时辰未知，本命数字矩阵不完整');
    }
  } catch (err) {
    console.error('Numerology extraction error:', err);
  }

  // =========================================================
  // 4. 十二命宫体系 (过了当年阳历生日才进入新岁数宫位)
  // =========================================================
  try {
    const today = new Date();
    const isCurrentMonth =
      safeYear === today.getFullYear() && safeMonth === today.getMonth() + 1;
    const refDay = isCurrentMonth ? today.getDate() : 15;
    let targetAge = safeYear - y;
    if (safeMonth < m || (safeMonth === m && refDay < d)) {
      targetAge -= 1;
    }
    targetAge = Math.max(0, targetAge);
    fields['houses.age'] = targetAge;

    if (hasGender) {
      const count = targetAge === 0 ? 1 : targetAge;
      const houseIdx = genderNum === 1
        ? (12 - ((count - 1) % 12)) % 12
        : (count - 1) % 12;
      const houseInfo = THAI_HOUSES_ZH[houseIdx];
      fields['houses.palaceNumber'] = houseInfo.palaceNo;
      fields['houses.symbolName'] = houseInfo.nameZh;
      fields['houses.nature'] = houseInfo.natureZh;
    } else {
      markMissing('houses.palaceNumber', '未填写性别，无法判定十二命宫顺逆方向');
      markMissing('houses.symbolName', '未填写性别，无法判定十二命宫顺逆方向');
      markMissing('houses.nature', '未填写性别，无法判定十二命宫顺逆方向');
    }
  } catch (err) {
    console.error('Thai 12 houses extraction error:', err);
  }

  const snapshot: ClientDestinySnapshot = {
    clientId: client.id,
    clientName: client.name,
    targetYear: safeYear,
    targetMonth: safeMonth,
    hasBirthDate,
    hasBirthTime,
    hasGender,
    hasLocation,
    fields,
    missingReasonsByKey,
  };

  if (snapshotCache.size >= MAX_CACHE_SIZE) {
    const firstKey = snapshotCache.keys().next().value;
    if (firstKey) snapshotCache.delete(firstKey);
  }
  snapshotCache.set(cacheKey, snapshot);
  return snapshot;
}
