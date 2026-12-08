import React, { useState, useRef, useMemo } from 'react';
import {
  Download,
  UploadCloud,
  Copy,
  Check,
  Menu,
  Database,
  Users,
  Layers,
  BookOpen,
  Calendar as CalendarIcon,
  AlertTriangle,
  Trash2,
  RefreshCw,
  Sparkles,
  ArrowRight,
  Table2,
  Loader2,
  Receipt,
} from 'lucide-react';
import type { SavedClient, CaseItem, NoteItem, AppointmentItem, BackupData, AppLanguage, AccountingEntry, CompanyInfo } from '../types';
import LanguageToggle from './LanguageToggle';
import {
  parseSqliteDatabaseBytes,
  convertSqlTableToClients,
  type ParsedSqliteDatabase,
  type NameOrderMode,
  type GenderMappingMode,
} from '../utils/sqliteBackupImporter';

interface BackupViewProps {
  savedClients: SavedClient[];
  cases: CaseItem[];
  notes: NoteItem[];
  appointments?: AppointmentItem[];
  accounting?: AccountingEntry[];
  companyInfo?: CompanyInfo;
  reportLogo?: string;
  mainUserId: string | null;
  onRestoreData: (backup: BackupData, mode: 'overwrite' | 'merge') => void;
  onClearAllData?: () => void;
  onOpenMenu: () => void;
  lang?: AppLanguage;
  onToggleLang?: (lang: AppLanguage) => void;
}

export default function BackupView({
  savedClients,
  cases,
  notes,
  appointments = [],
  accounting = [],
  companyInfo,
  reportLogo,
  mainUserId,
  onRestoreData,
  onClearAllData,
  onOpenMenu,
  lang = 'zh',
  onToggleLang
}: BackupViewProps) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [restoreMode, setRestoreMode] = useState<'overwrite' | 'merge'>('overwrite');
  const [parsedBackup, setParsedBackup] = useState<BackupData | null>(null);
  const [sqliteDb, setSqliteDb] = useState<ParsedSqliteDatabase | null>(null);
  const [selectedTableName, setSelectedTableName] = useState<string>('');
  const [nameOrder, setNameOrder] = useState<NameOrderMode>('auto');
  const [genderMapping, setGenderMapping] = useState<GenderMappingMode>('one_is_male');
  const [isParsingFile, setIsParsingFile] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreSuccess, setRestoreSuccess] = useState(false);
  const [restoredSummary, setRestoredSummary] = useState<string | null>(null);
  const [confirmClearStep, setConfirmClearStep] = useState<0 | 1 | 2>(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Approximate storage usage
  const allImagesCount =
    notes.reduce((acc, n) => acc + (n.images ? n.images.length : 0), 0) +
    accounting.reduce((acc, a) => acc + (a.billImage ? 1 : 0), 0);
  const jsonString = JSON.stringify({
    version: '1.0',
    exportedAt: new Date().toISOString(),
    clients: savedClients,
    mainUserId,
    cases,
    notes,
    appointments,
    accounting,
    companyInfo,
    reportLogo: reportLogo || undefined,
  });
  const dataSizeBytes = new Blob([jsonString]).size;
  const dataSizeKB = (dataSizeBytes / 1024).toFixed(1);

  const selectedSqliteTable = useMemo(() => {
    if (!sqliteDb) return null;
    return (
      sqliteDb.tables.find(t => t.tableName === selectedTableName) ||
      sqliteDb.tables[0] ||
      null
    );
  }, [sqliteDb, selectedTableName]);

  const sqliteConversion = useMemo(() => {
    if (!selectedSqliteTable) return null;
    return convertSqlTableToClients(selectedSqliteTable, {
      nameOrder,
      genderMapping,
    });
  }, [selectedSqliteTable, nameOrder, genderMapping]);

  // Generate backup payload
  const createBackupData = (): BackupData => {
    return {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      clients: savedClients,
      mainUserId,
      cases,
      notes,
      appointments,
      accounting,
      companyInfo,
      reportLogo: reportLogo || undefined,
    };
  };

  // Download JSON file
  const handleDownloadBackup = () => {
    const data = createBackupData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const dateStr = new Date().toISOString().split('T')[0];
    const link = document.createElement('a');
    link.href = url;
    link.download = `backup_${dateStr}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Copy to clipboard
  const handleCopyBackup = async () => {
    setCopyError(null);
    try {
      const data = createBackupData();
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      console.error(e);
      setCopyError(lang === 'zh' ? '复制失败，请使用下载备份文件' : 'Copy failed, please download file instead');
    }
  };

  const parseJsonStringToBackup = (rawText: string): BackupData => {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error(lang === 'zh' ? '备份文件格式不正确' : 'Invalid backup format');
    }

    const normalized: BackupData = {
      version: parsed.version || '1.0',
      exportedAt: parsed.exportedAt || new Date().toISOString(),
      clients: Array.isArray(parsed.clients) ? parsed.clients : [],
      mainUserId: parsed.mainUserId || null,
      cases: Array.isArray(parsed.cases) ? parsed.cases : [],
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
      appointments: Array.isArray(parsed.appointments) ? parsed.appointments : [],
      accounting: Array.isArray(parsed.accounting) ? parsed.accounting : [],
      companyInfo: parsed.companyInfo && typeof parsed.companyInfo === 'object' ? parsed.companyInfo : undefined,
      reportLogo: typeof parsed.reportLogo === 'string' && parsed.reportLogo ? parsed.reportLogo : undefined,
    };

    if (
      normalized.clients.length === 0 &&
      normalized.cases.length === 0 &&
      normalized.notes.length === 0 &&
      (normalized.appointments?.length || 0) === 0 &&
      (normalized.accounting?.length || 0) === 0
    ) {
      throw new Error(lang === 'zh' ? '备份文件中没有可恢复的数据' : 'No data found in backup file');
    }

    return normalized;
  };

  const [isDragOver, setIsDragOver] = useState(false);

  const processSelectedFile = async (file: File) => {
    setRestoreError(null);
    setRestoreSuccess(false);
    setRestoredSummary(null);
    setParsedBackup(null);
    setSqliteDb(null);
    setIsParsingFile(true);

    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const header = new TextDecoder().decode(bytes.slice(0, 15));
      const isSqlite =
        header === 'SQLite format 3' ||
        /\.(db|sqlite|sqlite3)$/i.test(file.name);

      if (header === 'SQLite format 3') {
        const parsedDb = await parseSqliteDatabaseBytes(bytes, file.name);
        setSqliteDb(parsedDb);
        setSelectedTableName(parsedDb.defaultTableName);
        setNameOrder('auto');
        setGenderMapping('one_is_male');
        // 导入 .db 默认采用「与现有数据合并」，防止意外清掉原有笔记/预约
        setRestoreMode('merge');
      } else {
        const text = new TextDecoder().decode(bytes).trim();
        if (!text && isSqlite) {
          throw new Error(lang === 'zh' ? '该 .db 文件为空或无法识别' : 'Empty or unrecognized .db file');
        }
        try {
          const normalized = parseJsonStringToBackup(text);
          setParsedBackup(normalized);
          setRestoreMode('overwrite');
        } catch (jsonErr: any) {
          if (isSqlite) {
            throw new Error(lang === 'zh' ? '该文件不是有效的 SQLite (.db) 数据库文件' : 'Invalid SQLite (.db) file');
          }
          throw jsonErr;
        }
      }
    } catch (err: any) {
      console.error(err);
      setRestoreError(err?.message || (lang === 'zh' ? '文件解析失败' : 'Failed to parse file'));
      setParsedBackup(null);
      setSqliteDb(null);
    } finally {
      setIsParsingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // File selection for restore (.json or .db / .Db / .sqlite / .sqlite3)
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processSelectedFile(file);
  };

  const handleDropFile = async (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (isParsingFile) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await processSelectedFile(file);
    }
  };

  // Execute JSON restore
  const handleExecuteRestore = () => {
    if (!parsedBackup) return;
    onRestoreData(parsedBackup, restoreMode);
    const aptCount = (parsedBackup.appointments || []).length;
    const accCount = (parsedBackup.accounting || []).length;
    setRestoredSummary(
      lang === 'zh'
        ? `已恢复 ${parsedBackup.clients.length} 笔档案、${aptCount} 笔预约、${parsedBackup.cases.length} 笔个案、${parsedBackup.notes.length} 笔笔记、${accCount} 笔记账`
        : `Restored ${parsedBackup.clients.length} archives, ${aptCount} bookings, ${parsedBackup.cases.length} cases, ${parsedBackup.notes.length} notes, ${accCount} accounting entries`
    );
    setRestoreSuccess(true);
    setParsedBackup(null);
    setTimeout(() => setRestoreSuccess(false), 4000);
  };

  // Execute SQLite .db restore
  const handleExecuteSqliteRestore = () => {
    if (!sqliteConversion || sqliteConversion.clients.length === 0) return;

    const payload: BackupData = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      clients: sqliteConversion.clients,
      mainUserId: restoreMode === 'overwrite' ? null : mainUserId,
      cases: restoreMode === 'overwrite' ? [] : cases,
      notes: restoreMode === 'overwrite' ? [] : notes,
      appointments: restoreMode === 'overwrite' ? [] : appointments,
      accounting: restoreMode === 'overwrite' ? [] : accounting,
      companyInfo: restoreMode === 'overwrite' ? undefined : companyInfo,
      reportLogo: restoreMode === 'overwrite' ? undefined : reportLogo,
    };

    onRestoreData(payload, restoreMode);
    setRestoredSummary(
      lang === 'zh'
        ? `已从数据库成功${restoreMode === 'merge' ? '合并导入' : '覆盖恢复'} ${sqliteConversion.clients.length} 笔命盘档案`
        : `${restoreMode === 'merge' ? 'Merged' : 'Restored'} ${sqliteConversion.clients.length} archives from .db`
    );
    setRestoreSuccess(true);
    setSqliteDb(null);
    setTimeout(() => setRestoreSuccess(false), 4500);
  };

  return (
    <div className="max-w-[760px] md:max-w-[1440px] w-full mx-auto flex flex-col gap-4 pb-12">
      {/* HEADER */}
      <header
        className="sticky top-0 lg:static z-40 -mx-4 sm:-mx-8 lg:mx-0 px-4 sm:px-8 lg:px-0 app-safe-header pb-3 bg-zinc-950/90 lg:bg-transparent backdrop-blur-md lg:backdrop-blur-none border-b border-zinc-800/80 flex items-center justify-between"
      >
        <div className="flex items-center gap-3">
          <button
            onClick={onOpenMenu}
            className="lg:hidden w-10 h-10 flex items-center justify-center hover:bg-zinc-800 rounded-xl text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <h1 className="text-base sm:text-lg lg:text-xl font-bold text-white tracking-wide">
            {lang === 'zh' ? '数据备份与还原' : 'Backup & Restore'}
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          {onToggleLang && (
            <div className="lg:hidden">
              <LanguageToggle lang={lang} onToggle={onToggleLang} />
            </div>
          )}
          <span className="text-xs md:text-sm font-bold text-gold px-2.5 py-1 md:px-3.5 md:py-1.5 rounded-xl bg-gold/10 border border-gold/30">
            {dataSizeKB} KB
          </span>
        </div>
      </header>

      {/* DATA OVERVIEW STATS */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 md:gap-3">
        <div className="bg-zinc-900/60 border border-zinc-800 p-2.5 sm:p-3 md:p-4 rounded-2xl flex flex-col items-center text-center">
          <div className="flex items-center gap-1 text-zinc-400 text-xs sm:text-sm font-semibold">
            <Users className="w-3.5 h-3.5 text-gold shrink-0" />
            <span className="truncate">{lang === 'zh' ? '档案' : 'Archives'}</span>
          </div>
          <span className="text-sm sm:text-lg md:text-xl font-bold text-white mt-1 tabular-nums">{savedClients.length}</span>
        </div>

        <div className="bg-zinc-900/60 border border-zinc-800 p-2.5 sm:p-3 md:p-4 rounded-2xl flex flex-col items-center text-center">
          <div className="flex items-center gap-1 text-zinc-400 text-xs sm:text-sm font-semibold">
            <CalendarIcon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">{lang === 'zh' ? '预约' : 'Booking'}</span>
          </div>
          <span className="text-sm sm:text-lg md:text-xl font-bold text-amber-400 mt-1 tabular-nums">{appointments.length}</span>
        </div>

        <div className="bg-zinc-900/60 border border-zinc-800 p-2.5 sm:p-3 md:p-4 rounded-2xl flex flex-col items-center text-center">
          <div className="flex items-center gap-1 text-zinc-400 text-xs sm:text-sm font-semibold">
            <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="truncate">{lang === 'zh' ? '个案' : 'Cases'}</span>
          </div>
          <span className="text-sm sm:text-lg md:text-xl font-bold text-white mt-1 tabular-nums">{cases.length}</span>
        </div>

        <div className="bg-zinc-900/60 border border-zinc-800 p-2.5 sm:p-3 md:p-4 rounded-2xl flex flex-col items-center text-center">
          <div className="flex items-center gap-1 text-zinc-400 text-xs sm:text-sm font-semibold">
            <BookOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">{lang === 'zh' ? '笔记' : 'Notes'}</span>
          </div>
          <span className="text-sm sm:text-lg md:text-xl font-bold text-white mt-1 tabular-nums">{notes.length}</span>
        </div>

        <div className="bg-zinc-900/60 border border-zinc-800 p-2.5 sm:p-3 md:p-4 rounded-2xl flex flex-col items-center text-center">
          <div className="flex items-center gap-1 text-zinc-400 text-xs sm:text-sm font-semibold">
            <Receipt className="w-3.5 h-3.5 text-purple-400 shrink-0" />
            <span className="truncate">{lang === 'zh' ? '记账' : 'Ledger'}</span>
          </div>
          <span className="text-sm sm:text-lg md:text-xl font-bold text-purple-300 mt-1 tabular-nums">{accounting.length}</span>
        </div>

        <div className="bg-zinc-900/60 border border-zinc-800 p-2.5 sm:p-3 md:p-4 rounded-2xl flex flex-col items-center text-center">
          <div className="flex items-center gap-1 text-zinc-400 text-xs sm:text-sm font-semibold">
            <Database className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span className="truncate">{lang === 'zh' ? '相片' : 'Photos'}</span>
          </div>
          <span className="text-sm sm:text-lg md:text-xl font-bold text-white mt-1 tabular-nums">{allImagesCount}</span>
        </div>
      </div>

      {/* MODERN CRM 2-COLUMN WORKSPACE (Mobile: Export -> Restore -> Reset; Desktop: Left 5-col Export+Reset, Right 7-col Restore) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
      {/* SECTION 1: EXPORT DATA */}
      <div className="lg:col-span-5 lg:col-start-1 lg:row-start-1 bg-zinc-900/70 border border-zinc-800 rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5">
        <div className="flex items-center gap-2">
          <Download className="w-4 h-4 text-gold" />
          <h2 className="text-sm sm:text-base font-bold text-white">{lang === 'zh' ? '导出并下载备份' : 'Export & Download'}</h2>
        </div>

        <div className="flex items-center gap-3 flex-col sm:flex-row lg:flex-col">
          <button
            onClick={handleDownloadBackup}
            className="w-full sm:flex-1 lg:w-full min-h-[46px] md:min-h-[50px] flex items-center justify-center gap-2 py-2.5 px-4 bg-gold hover:bg-yellow-400 text-zinc-950 font-bold rounded-xl text-xs sm:text-sm transition-all active:scale-98 cursor-pointer shadow-sm"
          >
            <Download className="w-4 h-4" />
            <span>{lang === 'zh' ? '下载备份文件 (.json)' : 'Download JSON File'}</span>
          </button>

          <button
            onClick={handleCopyBackup}
            className="w-full sm:flex-1 lg:w-full min-h-[46px] md:min-h-[50px] flex items-center justify-center gap-2 py-2.5 px-4 bg-zinc-800 hover:bg-zinc-700 text-white font-semibold rounded-xl text-xs sm:text-sm transition-colors border border-zinc-700 cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-zinc-400" />}
            <span>{copied ? (lang === 'zh' ? '已复制到剪贴板' : 'Copied!') : (lang === 'zh' ? '复制备份文本' : 'Copy JSON Text')}</span>
          </button>
        </div>

        {copyError && (
          <div className="text-xs text-rose-300">{copyError}</div>
        )}
      </div>

      {/* SECTION 2: RESTORE DATA (.json & .db) */}
      <div className="lg:col-span-7 lg:col-start-6 lg:row-start-1 lg:row-span-2 bg-zinc-900/70 border border-zinc-800 rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UploadCloud className="w-4 h-4 text-sky-400" />
            <h2 className="text-sm sm:text-base font-bold text-white">{lang === 'zh' ? '导入并恢复备份' : 'Import & Restore'}</h2>
          </div>
          <span className="text-[11px] font-mono text-zinc-400">支持 .json / .db</span>
        </div>

        {/* 不加 accept 限制，避免安卓手机文件选择器将 .Db / .db 置灰无法点击 */}
        <label
          onDragOver={e => {
            e.preventDefault();
            if (!isParsingFile) setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDropFile}
          className={`min-h-[68px] border border-dashed rounded-xl p-4 flex items-center justify-center gap-2.5 transition-colors cursor-pointer select-none ${
            isDragOver
              ? 'border-gold bg-gold/10'
              : 'border-zinc-700 hover:border-gold/50 bg-black/30 hover:bg-zinc-900/50'
          }`}
        >
          <input
            type="file"
            ref={fileInputRef}
            disabled={isParsingFile}
            onChange={handleFileSelect}
            className="sr-only"
          />
          {isParsingFile ? (
            <>
              <Loader2 className="w-5 h-5 text-gold animate-spin" />
              <span className="text-xs sm:text-sm font-semibold text-gold">
                {lang === 'zh' ? '正在解析备份数据库...' : 'Parsing backup file...'}
              </span>
            </>
          ) : (
            <>
              <UploadCloud className="w-5 h-5 text-zinc-400 shrink-0" />
              <span className="text-xs sm:text-sm font-semibold text-zinc-200 text-center">
                {lang === 'zh'
                  ? '点击选择备份文件 (.json 或 .db / .Db 数据库)'
                  : 'Select backup file (.json or .db / .Db database)'}
              </span>
            </>
          )}
        </label>

        {/* Error message */}
        {restoreError && (
          <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-300 text-xs sm:text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{restoreError}</span>
          </div>
        )}

        {/* Success message */}
        {restoreSuccess && (
          <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-300 text-xs sm:text-sm flex items-center gap-2 font-bold">
            <Check className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>{restoredSummary || (lang === 'zh' ? '数据已成功恢复！' : 'Data restored successfully!')}</span>
          </div>
        )}

        {/* Preview of Parsed JSON Backup */}
        {parsedBackup && (
          <div className="bg-zinc-950 border border-gold/40 rounded-xl p-4 flex flex-col gap-3 shadow-inner">
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-bold text-gold flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" />
                {lang === 'zh' ? '已识别 JSON 备份数据内容' : 'Recognized JSON Backup Data'}
              </span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 text-center">
              <div className="bg-zinc-900 p-2 rounded-xl border border-zinc-800">
                <span className="text-xs text-zinc-400 block">{lang === 'zh' ? '档案' : 'Clients'}</span>
                <span className="text-sm sm:text-base font-bold text-white mt-0.5 tabular-nums">{parsedBackup.clients.length}</span>
              </div>
              <div className="bg-zinc-900 p-2 rounded-xl border border-zinc-800">
                <span className="text-xs text-zinc-400 block">{lang === 'zh' ? '预约' : 'Bookings'}</span>
                <span className="text-sm sm:text-base font-bold text-amber-400 mt-0.5 tabular-nums">{(parsedBackup.appointments || []).length}</span>
              </div>
              <div className="bg-zinc-900 p-2 rounded-xl border border-zinc-800">
                <span className="text-xs text-zinc-400 block">{lang === 'zh' ? '个案' : 'Cases'}</span>
                <span className="text-sm sm:text-base font-bold text-sky-400 mt-0.5 tabular-nums">{parsedBackup.cases.length}</span>
              </div>
              <div className="bg-zinc-900 p-2 rounded-xl border border-zinc-800">
                <span className="text-xs text-zinc-400 block">{lang === 'zh' ? '笔记' : 'Notes'}</span>
                <span className="text-sm sm:text-base font-bold text-emerald-400 mt-0.5 tabular-nums">{parsedBackup.notes.length}</span>
              </div>
              <div className="bg-zinc-900 p-2 rounded-xl border border-zinc-800 col-span-3 sm:col-span-1">
                <span className="text-xs text-zinc-400 block">{lang === 'zh' ? '记账' : 'Ledger'}</span>
                <span className="text-sm sm:text-base font-bold text-purple-300 mt-0.5 tabular-nums">{(parsedBackup.accounting || []).length}</span>
              </div>
            </div>

            {/* Mode selection */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRestoreMode('overwrite')}
                className={`min-h-[42px] px-3 rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                  restoreMode === 'overwrite'
                    ? 'bg-rose-500/15 border-rose-500/60 text-rose-300 font-bold'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                {lang === 'zh' ? '覆盖全部现有数据' : 'Overwrite All Data'}
              </button>
              <button
                type="button"
                onClick={() => setRestoreMode('merge')}
                className={`min-h-[42px] px-3 rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                  restoreMode === 'merge'
                    ? 'bg-gold/15 border-gold/60 text-gold font-bold'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                {lang === 'zh' ? '与现有数据合并' : 'Merge with Existing'}
              </button>
            </div>

            {/* Action buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setParsedBackup(null)}
                className="min-h-[40px] px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white font-semibold rounded-xl text-xs sm:text-sm transition-colors cursor-pointer"
              >
                {lang === 'zh' ? '取消' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleExecuteRestore}
                className="min-h-[40px] px-5 py-2 bg-gold hover:bg-yellow-400 text-zinc-950 font-bold rounded-xl text-xs sm:text-sm transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <RefreshCw className="w-4 h-4" />
                <span>{lang === 'zh' ? '确认恢复' : 'Confirm Restore'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Preview of Parsed SQLite (.db) Backup & Field Pairing */}
        {sqliteDb && selectedSqliteTable && sqliteConversion && (
          <div className="bg-zinc-950 border border-sky-500/45 rounded-xl p-4 flex flex-col gap-3.5 shadow-inner">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-bold text-sky-400 flex items-center gap-1.5">
                <Table2 className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'zh' ? '已读取 .db 数据库' : 'SQLite .db Loaded'} · {sqliteDb.fileName}
                </span>
              </span>
              <span className="text-xs font-mono font-bold text-white bg-zinc-900 border border-zinc-800 px-2.5 py-1 rounded-lg">
                可导入 {sqliteConversion.clients.length} 人
              </span>
            </div>

            {/* 数据表选择（若库中有多张表） */}
            {sqliteDb.tables.length > 1 && (
              <div className="flex items-center justify-between gap-2 bg-zinc-900/70 border border-zinc-800 rounded-lg px-3 py-2">
                <span className="text-xs font-bold text-zinc-400 shrink-0">选择数据表</span>
                <select
                  value={selectedSqliteTable.tableName}
                  onChange={e => setSelectedTableName(e.target.value)}
                  className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1 text-xs font-mono font-bold text-white focus:outline-none focus:border-sky-400"
                >
                  {sqliteDb.tables.map(t => (
                    <option key={t.tableName} value={t.tableName}>
                      {t.tableName} ({t.rows.length} 行)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* 字段配对映射说明 */}
            <div className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-3 flex flex-col gap-2">
              <div className="text-xs font-bold text-zinc-300">
                字段配对映射（数据表：{selectedSqliteTable.tableName}）
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {(sqliteConversion.mapping.firstNameCol || sqliteConversion.mapping.lastNameCol || sqliteConversion.mapping.fullNameCol) && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-zinc-300">
                    <span className="font-mono text-sky-300">
                      {[sqliteConversion.mapping.lastNameCol, sqliteConversion.mapping.firstNameCol, sqliteConversion.mapping.fullNameCol]
                        .filter(Boolean)
                        .join(' + ')}
                    </span>
                    <ArrowRight className="w-3 h-3 text-zinc-500" />
                    <span className="text-white font-bold">姓名</span>
                  </span>
                )}
                {(sqliteConversion.mapping.yearCol || sqliteConversion.mapping.monthCol || sqliteConversion.mapping.dayCol || sqliteConversion.mapping.dateCol) && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-zinc-300">
                    <span className="font-mono text-sky-300">
                      {[sqliteConversion.mapping.yearCol, sqliteConversion.mapping.monthCol, sqliteConversion.mapping.dayCol, sqliteConversion.mapping.dateCol]
                        .filter(Boolean)
                        .join('/')}
                    </span>
                    <ArrowRight className="w-3 h-3 text-zinc-500" />
                    <span className="text-white font-bold">出生日期</span>
                  </span>
                )}
                {(sqliteConversion.mapping.hourCol || sqliteConversion.mapping.minuteCol || sqliteConversion.mapping.timeCol) && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-zinc-300">
                    <span className="font-mono text-sky-300">
                      {[sqliteConversion.mapping.hourCol, sqliteConversion.mapping.minuteCol, sqliteConversion.mapping.timeCol]
                        .filter(Boolean)
                        .join(':')}
                    </span>
                    <ArrowRight className="w-3 h-3 text-zinc-500" />
                    <span className="text-white font-bold">出生时间</span>
                  </span>
                )}
                {sqliteConversion.mapping.genderCol && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-zinc-300">
                    <span className="font-mono text-sky-300">{sqliteConversion.mapping.genderCol}</span>
                    <ArrowRight className="w-3 h-3 text-zinc-500" />
                    <span className="text-white font-bold">性别</span>
                  </span>
                )}
                {sqliteConversion.mapping.remarksCol && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-zinc-300">
                    <span className="font-mono text-sky-300">{sqliteConversion.mapping.remarksCol}</span>
                    <ArrowRight className="w-3 h-3 text-zinc-500" />
                    <span className="text-white font-bold">备注</span>
                  </span>
                )}
                {sqliteConversion.mapping.idCol && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-zinc-300">
                    <span className="font-mono text-sky-300">{sqliteConversion.mapping.idCol}</span>
                    <ArrowRight className="w-3 h-3 text-zinc-500" />
                    <span className="text-white font-bold">唯一编号</span>
                  </span>
                )}
              </div>

              {sqliteConversion.missingMonthColumn && (
                <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                  未检测到月份栏位（如 I_MONTH），出生月份将暂以 01 月代入，导入后可在档案编辑中微调。
                </div>
              )}
            </div>

            {/* 配对格式快速校准（姓名顺序 & 性别代码） */}
            <div className="flex flex-wrap items-center gap-3 text-xs">
              {sqliteConversion.mapping.firstNameCol && sqliteConversion.mapping.lastNameCol && (
                <div className="flex items-center gap-1.5">
                  <span className="text-zinc-400 font-semibold">姓名拼接:</span>
                  <div className="inline-flex bg-zinc-900 border border-zinc-800 rounded-lg p-0.5">
                    {(
                      [
                        ['auto', '自动'],
                        ['last_first', '姓+名'],
                        ['first_last', '名+姓'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setNameOrder(val)}
                        className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                          nameOrder === val
                            ? 'bg-sky-500 text-zinc-950'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {sqliteConversion.hasNumericGender && (
                <div className="flex items-center gap-1.5">
                  <span className="text-zinc-400 font-semibold">性别代码:</span>
                  <div className="inline-flex bg-zinc-900 border border-zinc-800 rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => setGenderMapping('one_is_male')}
                      className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                        genderMapping === 'one_is_male'
                          ? 'bg-sky-500 text-zinc-950'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      1=男 / 0=女
                    </button>
                    <button
                      type="button"
                      onClick={() => setGenderMapping('zero_is_male')}
                      className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                        genderMapping === 'zero_is_male'
                          ? 'bg-sky-500 text-zinc-950'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      0=男 / 1=女
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 前 5 笔配对数据预览 */}
            <div className="border border-zinc-800 rounded-xl overflow-hidden bg-zinc-900/40">
              <div className="px-3 py-1.5 bg-zinc-900 border-b border-zinc-800 text-[11px] font-bold text-zinc-400 flex items-center justify-between">
                <span>配对结果预览（前 {Math.min(5, sqliteConversion.clients.length)} 笔）</span>
                {sqliteConversion.skippedCount > 0 && (
                  <span className="text-zinc-500">已跳过 {sqliteConversion.skippedCount} 笔空记录</span>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800/80 text-zinc-400 text-[11px]">
                      <th className="py-1.5 px-2.5 font-semibold">姓名</th>
                      <th className="py-1.5 px-2 font-semibold text-center">性别</th>
                      <th className="py-1.5 px-2 font-semibold">出生日期</th>
                      <th className="py-1.5 px-2 font-semibold">时间</th>
                      <th className="py-1.5 px-2.5 font-semibold">备注</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60">
                    {sqliteConversion.clients.slice(0, 5).map(c => (
                      <tr key={c.id}>
                        <td className="py-1.5 px-2.5 font-bold text-white whitespace-nowrap">{c.name}</td>
                        <td className="py-1.5 px-2 text-center whitespace-nowrap">
                          <span className={c.gender === 'male' ? 'text-sky-400 font-bold' : 'text-rose-400 font-bold'}>
                            {c.gender === 'male' ? '男' : '女'}
                          </span>
                        </td>
                        <td className="py-1.5 px-2 font-mono tabular-nums text-zinc-200 whitespace-nowrap">{c.birthDate}</td>
                        <td className="py-1.5 px-2 font-mono tabular-nums text-zinc-300 whitespace-nowrap">
                          {c.hasUnknownTime ? '未知' : c.birthTime}
                        </td>
                        <td className="py-1.5 px-2.5 text-zinc-400 truncate max-w-[160px]">{c.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 导入模式选择（合并 vs 覆盖） */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRestoreMode('merge')}
                className={`min-h-[42px] px-3 rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                  restoreMode === 'merge'
                    ? 'bg-gold/15 border-gold/60 text-gold font-bold'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                {lang === 'zh' ? '合并到现有档案库（推荐）' : 'Merge into Archives'}
              </button>
              <button
                type="button"
                onClick={() => setRestoreMode('overwrite')}
                className={`min-h-[42px] px-3 rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                  restoreMode === 'overwrite'
                    ? 'bg-rose-500/15 border-rose-500/60 text-rose-300 font-bold'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                {lang === 'zh' ? '清空现有并全部覆盖' : 'Overwrite All Archives'}
              </button>
            </div>

            {restoreMode === 'overwrite' && (
              <div className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
                注意：.db 仅包含命盘档案，选择“全部覆盖”将会替换现有档案并清空现有个案/笔记/预约/记账。若要保留现有数据请选择“合并到现有档案库”。
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setSqliteDb(null)}
                className="min-h-[40px] px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white font-semibold rounded-xl text-xs sm:text-sm transition-colors cursor-pointer"
              >
                {lang === 'zh' ? '取消' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={sqliteConversion.clients.length === 0}
                onClick={handleExecuteSqliteRestore}
                className="min-h-[40px] px-5 py-2 bg-gold hover:bg-yellow-400 disabled:opacity-40 text-zinc-950 font-bold rounded-xl text-xs sm:text-sm transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <RefreshCw className="w-4 h-4" />
                <span>
                  {restoreMode === 'merge'
                    ? `确认合并导入 (${sqliteConversion.clients.length} 人)`
                    : `确认覆盖恢复 (${sqliteConversion.clients.length} 人)`}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* SECTION 3: DANGER ZONE (内联二次确认，无原生 confirm 弹窗) */}
      {onClearAllData && (
        <div className="lg:col-span-5 lg:col-start-1 lg:row-start-2 bg-zinc-900/40 border border-zinc-800/80 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-zinc-400 text-xs sm:text-sm">
            <AlertTriangle className="w-4 h-4 text-zinc-500" />
            <span className="font-semibold">{lang === 'zh' ? '数据重置' : 'Reset Data'}</span>
          </div>

          {confirmClearStep === 0 ? (
            <button
              type="button"
              onClick={() => setConfirmClearStep(1)}
              className="min-h-[40px] md:min-h-[44px] px-4 py-2 text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 border border-zinc-800 hover:border-rose-500/30 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>{lang === 'zh' ? '清空全部数据' : 'Clear All'}</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-rose-300">
                {confirmClearStep === 1 ? '确定清空所有数据？' : '再次确认：无法撤销！'}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (confirmClearStep === 1) {
                    setConfirmClearStep(2);
                  } else {
                    onClearAllData();
                    setConfirmClearStep(0);
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                {confirmClearStep === 1 ? '继续' : '确定清空'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearStep(0)}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-300 text-xs font-semibold cursor-pointer"
              >
                取消
              </button>
            </div>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
