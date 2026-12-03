import { Lunar } from 'lunar-javascript';
import type { SavedClient } from '../types';

export type NameOrderMode = 'auto' | 'last_first' | 'first_last';
export type GenderMappingMode = 'one_is_male' | 'zero_is_male';

export interface SqlTableData {
  tableName: string;
  columns: string[];
  rows: Record<string, unknown>[];
  score: number;
  matchedColumns: string[];
}

export interface ParsedSqliteDatabase {
  fileName: string;
  tables: SqlTableData[];
  defaultTableName: string;
}

export interface FieldMappingSummary {
  idCol: string | null;
  firstNameCol: string | null;
  lastNameCol: string | null;
  fullNameCol: string | null;
  yearCol: string | null;
  monthCol: string | null;
  dayCol: string | null;
  dateCol: string | null;
  hourCol: string | null;
  minuteCol: string | null;
  timeCol: string | null;
  genderCol: string | null;
  remarksCol: string | null;
  phoneCol: string | null;
  latCol: string | null;
  lngCol: string | null;
  lunarCol: string | null;
  leapCol: string | null;
  createdAtCol: string | null;
}

export interface DbConversionResult {
  clients: SavedClient[];
  skippedCount: number;
  missingMonthColumn: boolean;
  hasNumericGender: boolean;
  mapping: FieldMappingSummary;
}

const CJK_REGEX = /[\u4e00-\u9fff\u3400-\u4dbf]/;

const TARGET_COLUMN_ALIASES = {
  id: ['ID', 'CLIENT_ID', 'USER_ID', 'RECORD_ID', '_ID', 'UID'],
  firstName: ['FIRST_NAME', 'FIRSTNAME', 'GIVEN_NAME', 'MING'],
  lastName: ['LAST_NAME', 'LASTNAME', 'SURNAME', 'FAMILY_NAME', 'XING'],
  fullName: ['NAME', 'FULL_NAME', 'FULLNAME', 'CLIENT_NAME', 'DISPLAY_NAME'],
  year: ['I_YEAR', 'YEAR', 'B_YEAR', 'BIRTH_YEAR', 'BYEAR'],
  month: ['I_MONTH', 'MONTH', 'I_MON', 'MON', 'B_MONTH', 'BIRTH_MONTH', 'BMONTH'],
  day: ['I_DAY', 'DAY', 'B_DAY', 'BIRTH_DAY', 'BDAY'],
  date: ['BIRTH_DATE', 'BIRTHDATE', 'DATE', 'DOB'],
  hour: ['I_HOUR', 'HOUR', 'B_HOUR', 'BIRTH_HOUR', 'BHOUR', 'I_HR'],
  minute: ['I_MINUTES', 'I_MINUTE', 'MINUTES', 'MINUTE', 'I_MIN', 'MIN', 'B_MINUTE'],
  time: ['BIRTH_TIME', 'BIRTHTIME', 'TIME'],
  gender: ['I_GENDER', 'GENDER', 'SEX', 'I_SEX'],
  remarks: ['REMARKS', 'REMARK', 'NOTES', 'NOTE', 'MEMO', 'COMMENTS', 'COMMENT', 'DESC', 'DESCRIPTION'],
  phone: ['PHONE', 'MOBILE', 'TEL', 'TELEPHONE', 'CONTACT', 'H_PHONE'],
  lat: ['LATITUDE', 'LAT', 'I_LAT'],
  lng: ['LONGITUDE', 'LNG', 'LON', 'I_LNG', 'I_LON'],
  lunar: ['I_LUNAR', 'IS_LUNAR', 'LUNAR', 'IS_NONG_LI'],
  leap: ['I_LEAP', 'IS_LEAP', 'LEAP', 'IS_LEAP_MONTH'],
  createdAt: ['CREATED_AT', 'CREATE_TIME', 'CREATED', 'DATE_CREATED', 'TIMESTAMP'],
} as const;

function quoteIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}

function findColumn(columns: string[], candidates: readonly string[]): string | null {
  const upperMap = new Map<string, string>();
  for (const col of columns) {
    upperMap.set(col.trim().toUpperCase(), col);
  }
  for (const cand of candidates) {
    const found = upperMap.get(cand);
    if (found) return found;
  }
  return null;
}

export function detectFieldMapping(columns: string[]): FieldMappingSummary {
  return {
    idCol: findColumn(columns, TARGET_COLUMN_ALIASES.id),
    firstNameCol: findColumn(columns, TARGET_COLUMN_ALIASES.firstName),
    lastNameCol: findColumn(columns, TARGET_COLUMN_ALIASES.lastName),
    fullNameCol: findColumn(columns, TARGET_COLUMN_ALIASES.fullName),
    yearCol: findColumn(columns, TARGET_COLUMN_ALIASES.year),
    monthCol: findColumn(columns, TARGET_COLUMN_ALIASES.month),
    dayCol: findColumn(columns, TARGET_COLUMN_ALIASES.day),
    dateCol: findColumn(columns, TARGET_COLUMN_ALIASES.date),
    hourCol: findColumn(columns, TARGET_COLUMN_ALIASES.hour),
    minuteCol: findColumn(columns, TARGET_COLUMN_ALIASES.minute),
    timeCol: findColumn(columns, TARGET_COLUMN_ALIASES.time),
    genderCol: findColumn(columns, TARGET_COLUMN_ALIASES.gender),
    remarksCol: findColumn(columns, TARGET_COLUMN_ALIASES.remarks),
    phoneCol: findColumn(columns, TARGET_COLUMN_ALIASES.phone),
    latCol: findColumn(columns, TARGET_COLUMN_ALIASES.lat),
    lngCol: findColumn(columns, TARGET_COLUMN_ALIASES.lng),
    lunarCol: findColumn(columns, TARGET_COLUMN_ALIASES.lunar),
    leapCol: findColumn(columns, TARGET_COLUMN_ALIASES.leap),
    createdAtCol: findColumn(columns, TARGET_COLUMN_ALIASES.createdAt),
  };
}

function scoreTableColumns(columns: string[]): { score: number; matchedColumns: string[] } {
  const mapping = detectFieldMapping(columns);
  const matchedColumns: string[] = [];
  let score = 0;

  const weighted: Array<[string | null, number]> = [
    [mapping.firstNameCol, 3],
    [mapping.lastNameCol, 3],
    [mapping.fullNameCol, 3],
    [mapping.yearCol, 3],
    [mapping.monthCol, 2],
    [mapping.dayCol, 3],
    [mapping.dateCol, 3],
    [mapping.hourCol, 2],
    [mapping.minuteCol, 2],
    [mapping.genderCol, 3],
    [mapping.remarksCol, 2],
    [mapping.idCol, 1],
  ];

  for (const [col, w] of weighted) {
    if (col) {
      score += w;
      if (!matchedColumns.includes(col)) matchedColumns.push(col);
    }
  }

  return { score, matchedColumns };
}

function isTruthyFlag(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val === 1;
  const s = String(val ?? '').trim().toLowerCase();
  return s === '1' || s === 'true' || s === 'yes' || s === 'y';
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toFiniteInt(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

function parseDateFallback(raw: unknown): { year: number; month: number; day: number } | null {
  if (!raw) return null;
  const s = String(raw).trim();
  const m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (!m) return null;
  return {
    year: Number(m[1]),
    month: Number(m[2]),
    day: Number(m[3]),
  };
}

function parseTimeFallback(raw: unknown): { hour: number; minute: number } | null {
  if (!raw) return null;
  const s = String(raw).trim();
  const m = s.match(/^(\d{1,2}):(\d{1,2})/);
  if (!m) return null;
  return {
    hour: Number(m[1]),
    minute: Number(m[2]),
  };
}

function buildClientName(
  firstRaw: unknown,
  lastRaw: unknown,
  fullRaw: unknown,
  fallbackId: string,
  nameOrder: NameOrderMode
): string {
  const first = String(firstRaw ?? '').trim();
  const last = String(lastRaw ?? '').trim();
  const full = String(fullRaw ?? '').trim();

  if (first && last) {
    if (nameOrder === 'last_first') {
      return CJK_REGEX.test(last + first) ? `${last}${first}` : `${last} ${first}`;
    }
    if (nameOrder === 'first_last') {
      return CJK_REGEX.test(last + first) ? `${first}${last}` : `${first} ${last}`;
    }
    // auto: 中文姓在前名在后，英文名在前姓在后
    if (CJK_REGEX.test(last) || CJK_REGEX.test(first)) {
      return `${last}${first}`;
    }
    return `${first} ${last}`;
  }

  if (first) return first;
  if (last) return last;
  if (full) return full;
  return `档案 #${fallbackId}`;
}

function resolveGender(raw: unknown, mode: GenderMappingMode): { gender: 'male' | 'female'; isNumeric: boolean } {
  if (raw === null || raw === undefined || raw === '') {
    return { gender: 'male', isNumeric: false };
  }
  const s = String(raw).trim().toLowerCase();
  if (s === '男' || s === 'm' || s === 'male' || s === 'man' || s === 'boy' || s === '乾') {
    return { gender: 'male', isNumeric: false };
  }
  if (s === '女' || s === 'f' || s === 'female' || s === 'woman' || s === 'girl' || s === '坤') {
    return { gender: 'female', isNumeric: false };
  }

  const num = Number(s);
  if (Number.isFinite(num)) {
    if (mode === 'zero_is_male') {
      return { gender: num === 0 ? 'male' : 'female', isNumeric: true };
    }
    return { gender: num === 1 ? 'male' : 'female', isNumeric: true };
  }

  return { gender: 'male', isNumeric: false };
}

export async function parseSqliteDatabaseBytes(
  bytes: Uint8Array,
  fileName: string
): Promise<ParsedSqliteDatabase> {
  // Check SQLite 3 magic header ("SQLite format 3\0")
  const header = new TextDecoder().decode(bytes.slice(0, 15));
  if (header !== 'SQLite format 3') {
    throw new Error('该文件不是有效的 SQLite (.db) 数据库文件');
  }

  const sqlJsModule = (await import('sql.js')) as any;
  const initSqlJs =
    typeof sqlJsModule?.default === 'function'
      ? sqlJsModule.default
      : typeof sqlJsModule?.default?.default === 'function'
        ? sqlJsModule.default.default
        : sqlJsModule;

  if (typeof initSqlJs !== 'function') {
    throw new Error('SQLite 解析引擎加载失败，请刷新页面后重试');
  }

  const isBrowser = typeof window !== 'undefined';
  const baseUrl = (import.meta as any).env?.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;

  let wasmBinary: ArrayBuffer | undefined;
  if (isBrowser) {
    try {
      const wasmUrl = `${normalizedBase}sql-wasm-browser.wasm`;
      const resp = await fetch(wasmUrl);
      if (resp.ok) {
        const buf = await resp.arrayBuffer();
        const magic = new Uint8Array(buf.slice(0, 4));
        // WASM magic: \0asm (0x00 0x61 0x73 0x6d)
        if (magic[0] === 0x00 && magic[1] === 0x61 && magic[2] === 0x73 && magic[3] === 0x6d) {
          wasmBinary = buf;
        }
      }
    } catch {
      // fallback to locateFile below
    }
  }

  const SQL = await initSqlJs(
    isBrowser
      ? wasmBinary
        ? { wasmBinary }
        : { locateFile: (file: string) => `${normalizedBase}${file}` }
      : undefined
  );

  const db = new SQL.Database(bytes);
  try {
    const tablesRes = db.exec(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    );
    const rawTableNames =
      tablesRes[0]?.values
        .map(v => String(v[0] ?? '').trim())
        .filter(name => name && name !== 'android_metadata' && name !== 'room_master_table') || [];

    if (rawTableNames.length === 0) {
      throw new Error('数据库中未找到可用数据表');
    }

    const tables: SqlTableData[] = [];

    for (const tableName of rawTableNames) {
      const safeName = quoteIdent(tableName);
      const infoRes = db.exec(`PRAGMA table_info(${safeName})`);
      const pragmaCols = (infoRes[0]?.values || []).map(v => String(v[1] ?? '').trim()).filter(Boolean);

      const res = db.exec(`SELECT * FROM ${safeName}`);
      const columns = res[0]?.columns?.length ? res[0].columns : pragmaCols;
      const values = res[0]?.values || [];

      const rows: Record<string, unknown>[] = values.map(rowVals => {
        const obj: Record<string, unknown> = {};
        columns.forEach((colName, idx) => {
          obj[colName] = rowVals[idx];
        });
        return obj;
      });

      const { score, matchedColumns } = scoreTableColumns(columns);
      tables.push({
        tableName,
        columns,
        rows,
        score: score + (rows.length > 0 ? 10 : 0),
        matchedColumns,
      });
    }

    tables.sort((a, b) => b.score - a.score || b.rows.length - a.rows.length);

    const nonEmptyTables = tables.filter(t => t.rows.length > 0);
    if (nonEmptyTables.length === 0) {
      throw new Error('数据库中的所有数据表均为空');
    }

    return {
      fileName,
      tables: nonEmptyTables,
      defaultTableName: nonEmptyTables[0].tableName,
    };
  } finally {
    db.close();
  }
}

export function convertSqlTableToClients(
  table: SqlTableData,
  options?: {
    nameOrder?: NameOrderMode;
    genderMapping?: GenderMappingMode;
  }
): DbConversionResult {
  const nameOrder = options?.nameOrder ?? 'auto';
  const genderMapping = options?.genderMapping ?? 'one_is_male';
  const mapping = detectFieldMapping(table.columns);

  const clients: SavedClient[] = [];
  let skippedCount = 0;
  let hasNumericGender = false;
  const now = Date.now();

  table.rows.forEach((row, idx) => {
    const rawIdVal = mapping.idCol ? row[mapping.idCol] : null;
    const rawIdStr =
      rawIdVal !== null && rawIdVal !== undefined && String(rawIdVal).trim() !== ''
        ? String(rawIdVal).trim()
        : `${table.tableName}_${idx + 1}`;

    const name = buildClientName(
      mapping.firstNameCol ? row[mapping.firstNameCol] : '',
      mapping.lastNameCol ? row[mapping.lastNameCol] : '',
      mapping.fullNameCol ? row[mapping.fullNameCol] : '',
      rawIdStr,
      nameOrder
    );

    let year = mapping.yearCol ? toFiniteInt(row[mapping.yearCol]) : null;
    let month = mapping.monthCol ? toFiniteInt(row[mapping.monthCol]) : null;
    let day = mapping.dayCol ? toFiniteInt(row[mapping.dayCol]) : null;

    if ((year === null || month === null || day === null) && mapping.dateCol) {
      const fb = parseDateFallback(row[mapping.dateCol]);
      if (fb) {
        if (year === null) year = fb.year;
        if (month === null) month = fb.month;
        if (day === null) day = fb.day;
      }
    }

    // 若整行连年份和姓名都没有，视为无效占位行
    if (
      (year === null || year <= 0) &&
      (!mapping.firstNameCol || !String(row[mapping.firstNameCol] ?? '').trim()) &&
      (!mapping.lastNameCol || !String(row[mapping.lastNameCol] ?? '').trim()) &&
      (!mapping.fullNameCol || !String(row[mapping.fullNameCol] ?? '').trim())
    ) {
      skippedCount += 1;
      return;
    }

    const safeYear = year !== null && year >= 1900 && year <= 2100 ? year : 1990;
    const safeMonth = month !== null && month >= 1 && month <= 12 ? month : 1;
    const safeDay = day !== null && day >= 1 && day <= 31 ? day : 1;

    let birthDate = `${safeYear}-${pad2(safeMonth)}-${pad2(safeDay)}`;

    // 如数据库明确标记为农历，自动转换为阳历日期以匹配本系统排盘引擎
    const isLunar = mapping.lunarCol ? isTruthyFlag(row[mapping.lunarCol]) : false;
    if (isLunar && year !== null && month !== null && day !== null) {
      try {
        const isLeap = mapping.leapCol ? isTruthyFlag(row[mapping.leapCol]) : false;
        const lunarObj = Lunar.fromYmd(safeYear, isLeap ? -safeMonth : safeMonth, safeDay);
        const solarObj = lunarObj.getSolar();
        birthDate = `${solarObj.getYear()}-${pad2(solarObj.getMonth())}-${pad2(solarObj.getDay())}`;
      } catch {
        // 若农历日期转换失败，保留公历格式
      }
    }

    // 出生时间处理
    let hour = mapping.hourCol ? toFiniteInt(row[mapping.hourCol]) : null;
    let minute = mapping.minuteCol ? toFiniteInt(row[mapping.minuteCol]) : null;
    if (hour === null && mapping.timeCol) {
      const tfb = parseTimeFallback(row[mapping.timeCol]);
      if (tfb) {
        hour = tfb.hour;
        if (minute === null) minute = tfb.minute;
      }
    }

    let birthTime = '12:00';
    let hasUnknownTime = false;
    if (hour === null || hour < 0 || hour > 23) {
      hasUnknownTime = true;
    } else {
      const safeHour = Math.max(0, Math.min(23, hour));
      const safeMinute = minute !== null && minute >= 0 && minute <= 59 ? minute : 0;
      birthTime = `${pad2(safeHour)}:${pad2(safeMinute)}`;
    }

    const genderRes = resolveGender(
      mapping.genderCol ? row[mapping.genderCol] : null,
      genderMapping
    );
    if (genderRes.isNumeric) hasNumericGender = true;

    const remarksRaw = mapping.remarksCol ? String(row[mapping.remarksCol] ?? '').trim() : '';
    const phoneRaw = mapping.phoneCol ? String(row[mapping.phoneCol] ?? '').trim() : '';

    const rawLat = mapping.latCol ? Number(row[mapping.latCol]) : NaN;
    const rawLng = mapping.lngCol ? Number(row[mapping.lngCol]) : NaN;
    const latitude = Number.isFinite(rawLat) && rawLat !== 0 ? rawLat : 3.139;
    const longitude = Number.isFinite(rawLng) && rawLng !== 0 ? rawLng : 101.6869;

    let createdAt = now;
    if (mapping.createdAtCol && row[mapping.createdAtCol] !== null && row[mapping.createdAtCol] !== undefined) {
      const rawCreated = row[mapping.createdAtCol];
      if (typeof rawCreated === 'number' && Number.isFinite(rawCreated)) {
        createdAt = rawCreated < 1e12 ? rawCreated * 1000 : rawCreated;
      } else {
        const parsedTs = Date.parse(String(rawCreated));
        if (!Number.isNaN(parsedTs)) createdAt = parsedTs;
      }
    }

    clients.push({
      id: `db_${rawIdStr}`,
      name,
      phone: phoneRaw,
      birthDate,
      birthTime,
      ...(hasUnknownTime ? { hasUnknownTime: true } : {}),
      latitude,
      longitude,
      gender: genderRes.gender,
      ...(remarksRaw ? { notes: remarksRaw } : {}),
      createdAt,
    });
  });

  return {
    clients,
    skippedCount,
    missingMonthColumn: !mapping.monthCol && !mapping.dateCol,
    hasNumericGender,
    mapping,
  };
}
