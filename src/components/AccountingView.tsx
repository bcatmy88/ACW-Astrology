import React, { useState, useMemo, useRef } from 'react';
import {
  Menu,
  Plus,
  Minus,
  ChevronLeft,
  ChevronRight,
  Search,
  Trash2,
  Download,
  Receipt,
  Edit3,
  X,
  Loader2,
  FileText,
  CheckCircle2,
  Upload,
  Image as ImageIcon,
} from 'lucide-react';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import type {
  AccountingEntry,
  AccountingPaymentMethod,
  AccountingType,
  AppLanguage,
  CompanyInfo,
  SavedClient,
} from '../types';
import LanguageToggle from './LanguageToggle';

interface AccountingViewProps {
  entries: AccountingEntry[];
  savedClients: SavedClient[];
  profileName?: string;
  companyInfo?: CompanyInfo;
  reportLogo?: string;
  onSaveEntry: (entry: AccountingEntry) => void;
  onDeleteEntry: (id: string) => void;
  onOpenMenu: () => void;
  onNavigateToSettings?: () => void;
  lang?: AppLanguage;
  onToggleLang?: (lang: AppLanguage) => void;
}

const PAYMENT_OPTIONS: Array<{ value: AccountingPaymentMethod; label: string; enLabel: string }> = [
  { value: 'cash', label: '现金', enLabel: 'Cash' },
  { value: 'bank', label: '转账', enLabel: 'Bank Transfer' },
  { value: 'ewallet', label: '电子', enLabel: 'E-Wallet' },
  { value: 'card', label: '刷卡', enLabel: 'Card' },
];

function getTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function shiftMonth(monthStr: string, delta: number): string {
  const [y, m] = monthStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthStr: string): string {
  const parts = monthStr.split('-');
  if (parts.length !== 2) return monthStr;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return monthStr;
  return `${year} 年 ${month} 月`;
}

function formatDateDMY(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const [y, m, d] = parts;
  const dayNum = Number(d);
  const monthNum = Number(m);
  if (!Number.isFinite(dayNum) || !Number.isFinite(monthNum)) return dateStr;
  return `${dayNum}-${monthNum}-${y}`;
}

function formatMoney(n: number): string {
  return `RM ${n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatMoneyCompact(n: number): string {
  return `RM ${n.toLocaleString('en-US', {
    minimumFractionDigits: n % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function generateReceiptNo(dateStr: string, existing: AccountingEntry[]): string {
  const compact = (dateStr || getTodayStr()).replace(/-/g, '');
  const seq = existing.filter(e => e.type === 'income' && e.date === dateStr).length + 1;
  return `REC-${compact}-${String(seq).padStart(3, '0')}`;
}

async function compressBillImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_DIM = 1100;
        let { width, height } = img;
        if (width > MAX_DIM || height > MAX_DIM) {
          if (width > height) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = reject;
      img.src = e.target?.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function AccountingView({
  entries,
  savedClients,
  profileName = 'Archan Wang',
  companyInfo,
  reportLogo = '',
  onSaveEntry,
  onDeleteEntry,
  onOpenMenu,
  onNavigateToSettings,
  lang = 'zh',
  onToggleLang,
}: AccountingViewProps) {
  const todayStr = useMemo(() => getTodayStr(), []);
  const currentMonthPrefix = todayStr.slice(0, 7);

  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthPrefix);
  const [typeFilter, setTypeFilter] = useState<'all' | AccountingType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Entry Modal State
  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<AccountingEntry | null>(null);
  const [entryType, setEntryType] = useState<AccountingType>('income');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryCategory, setEntryCategory] = useState('');
  const [entryDate, setEntryDate] = useState(todayStr);
  const [entryPayment, setEntryPayment] = useState<AccountingPaymentMethod>('cash');
  const [entryClientId, setEntryClientId] = useState('');
  const [entryClientName, setEntryClientName] = useState('');
  const [entryClientPhone, setEntryClientPhone] = useState('');
  const [entryNote, setEntryNote] = useState('');
  const [entryBillImage, setEntryBillImage] = useState<string>('');
  const [isUploadingBill, setIsUploadingBill] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);

  // Receipt & Bill Preview Modals
  const [receiptEntry, setReceiptEntry] = useState<AccountingEntry | null>(null);
  const [billPreviewEntry, setBillPreviewEntry] = useState<AccountingEntry | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const receiptRef = useRef<HTMLDivElement | null>(null);

  // Top Dashboard KPIs (本月业绩 / 今日业绩)
  const { currentMonthRevenue, todayRevenue } = useMemo(() => {
    let monthSum = 0;
    let todaySum = 0;
    for (const e of entries) {
      if (e.type !== 'income') continue;
      if (e.date === todayStr) todaySum += e.amount;
      if (e.date.startsWith(currentMonthPrefix)) monthSum += e.amount;
    }
    return { currentMonthRevenue: monthSum, todayRevenue: todaySum };
  }, [entries, todayStr, currentMonthPrefix]);

  // Monthly totals
  const monthSummary = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const e of entries) {
      if (!e.date.startsWith(selectedMonth)) continue;
      if (e.type === 'income') income += e.amount;
      else expense += e.amount;
    }
    return { income, expense, net: income - expense };
  }, [entries, selectedMonth]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries
      .filter(e => {
        if (!e.date.startsWith(selectedMonth)) return false;
        if (typeFilter !== 'all' && e.type !== typeFilter) return false;
        if (q) {
          const hit =
            e.category.toLowerCase().includes(q) ||
            (e.clientName || '').toLowerCase().includes(q) ||
            (e.note || '').toLowerCase().includes(q) ||
            (e.receiptNumber || '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [entries, selectedMonth, typeFilter, searchQuery]);

  const openNewEntry = (type: AccountingType) => {
    setEditingEntry(null);
    setEntryType(type);
    setEntryAmount('');
    setEntryCategory('');
    setEntryDate(todayStr);
    setEntryPayment('cash');
    setEntryClientId('');
    setEntryClientName('');
    setEntryClientPhone('');
    setEntryNote('');
    setEntryBillImage('');
    setEntryError(null);
    setConfirmDeleteId(null);
    setIsEntryModalOpen(true);
  };

  const openEditEntry = (entry: AccountingEntry) => {
    setEditingEntry(entry);
    setEntryType(entry.type);
    setEntryAmount(String(entry.amount));
    setEntryCategory(entry.category);
    setEntryDate(entry.date);
    setEntryPayment(entry.paymentMethod);
    setEntryClientId(entry.clientId || '');
    setEntryClientName(entry.clientName || '');
    setEntryClientPhone(entry.clientPhone || '');
    setEntryNote(entry.note || '');
    setEntryBillImage(entry.billImage || '');
    setEntryError(null);
    setConfirmDeleteId(null);
    setIsEntryModalOpen(true);
  };

  const handleBillFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingBill(true);
    setEntryError(null);
    try {
      const compressed = await compressBillImage(file);
      setEntryBillImage(compressed);
    } catch (err) {
      console.error('Failed to process bill image:', err);
      setEntryError('账单图片读取失败');
    } finally {
      setIsUploadingBill(false);
      e.target.value = '';
    }
  };

  const saveEntryCore = (openReceiptAfter: boolean) => {
    const num = Number(entryAmount);
    if (!Number.isFinite(num) || num <= 0) {
      setEntryError('请填写有效金额');
      return;
    }
    const cat = entryCategory.trim();
    if (!cat) {
      setEntryError('请填写分类标记');
      return;
    }

    const now = Date.now();
    const targetDate = entryDate || todayStr;
    const receiptNo =
      entryType === 'income'
        ? editingEntry?.receiptNumber || generateReceiptNo(targetDate, entries)
        : editingEntry?.receiptNumber;

    const saved: AccountingEntry = {
      id: editingEntry ? editingEntry.id : crypto.randomUUID(),
      type: entryType,
      amount: Math.round(num * 100) / 100,
      category: cat,
      date: targetDate,
      paymentMethod: entryPayment,
      receiptNumber: receiptNo,
      clientId: entryClientId || undefined,
      clientName: entryClientName.trim() || undefined,
      clientPhone: entryClientPhone.trim() || undefined,
      note: entryNote.trim() || undefined,
      billImage: entryType === 'expense' && entryBillImage ? entryBillImage : undefined,
      createdAt: editingEntry ? editingEntry.createdAt : now,
      updatedAt: now,
    };

    onSaveEntry(saved);
    setIsEntryModalOpen(false);
    if (openReceiptAfter && saved.type === 'income') {
      setReceiptEntry(saved);
    }
  };

  const handleOpenReceipt = (entry: AccountingEntry) => {
    if (!entry.receiptNumber) {
      const updated: AccountingEntry = {
        ...entry,
        receiptNumber: generateReceiptNo(entry.date, entries),
        updatedAt: Date.now(),
      };
      onSaveEntry(updated);
      setReceiptEntry(updated);
    } else {
      setReceiptEntry(entry);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['日期', '收据号', '类型', '分类', '金额', '方式', '客户', '备注'],
      ...filteredEntries.map(e => [
        e.date,
        e.receiptNumber || '',
        e.type === 'income' ? '进账' : '出账',
        e.category,
        String(e.amount),
        PAYMENT_OPTIONS.find(p => p.value === e.paymentMethod)?.label || e.paymentMethod,
        e.clientName || '',
        (e.note || '').replace(/[\r\n,]/g, ' '),
      ]),
    ];
    const csv = '\uFEFF' + rows.map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `记账_${selectedMonth}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportReceipt = async (format: 'png' | 'pdf') => {
    if (!receiptRef.current || !receiptEntry) return;
    setIsExportingPdf(true);
    try {
      const canvas = await html2canvas(receiptRef.current, {
        scale: 2.5,
        backgroundColor: '#ffffff',
        useCORS: true,
      });
      const fileBase = receiptEntry.receiptNumber || `Receipt_${receiptEntry.date}`;
      if (format === 'png') {
        const url = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = url;
        link.download = `${fileBase}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } else {
        const imgData = canvas.toDataURL('image/jpeg', 0.96);
        const pdf = new jsPDF({
          orientation: 'portrait',
          unit: 'mm',
          format: 'a4',
        });
        const pageW = pdf.internal.pageSize.getWidth();
        const pageH = pdf.internal.pageSize.getHeight();
        const margin = 12;
        const maxW = pageW - margin * 2;
        const imgH = (canvas.height * maxW) / canvas.width;
        const finalH = Math.min(imgH, pageH - margin * 2);
        const finalW = finalH < imgH ? (canvas.width * finalH) / canvas.height : maxW;
        const xOffset = (pageW - finalW) / 2;
        pdf.addImage(imgData, 'JPEG', xOffset, margin, finalW, finalH);
        pdf.save(`${fileBase}.pdf`);
      }
    } catch (err) {
      console.error('Receipt export failed:', err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const displayCompanyName = companyInfo?.name?.trim() || profileName || 'Archan Wang';
  const hasCompanyDetails = Boolean(companyInfo?.name?.trim() || companyInfo?.ssm?.trim() || companyInfo?.address?.trim());

  return (
    <div className="max-w-[760px] mx-auto flex flex-col gap-3.5 pb-16">
      {/* HEADER */}
      <header
        className="sticky top-0 z-40 -mx-4 sm:-mx-8 px-4 sm:px-8 pt-12 sm:pt-12 pb-2.5 bg-zinc-950/90 backdrop-blur-md border-b border-zinc-800/80 flex items-center justify-between"
        style={{ paddingTop: 'max(3rem, calc(env(safe-area-inset-top, 0px) + 0.75rem))' }}
      >
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMenu}
            className="w-10 h-10 flex items-center justify-center bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 rounded-xl text-zinc-300 hover:text-white cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <h1 className="text-base sm:text-lg font-bold text-white whitespace-nowrap">
            {lang === 'zh' ? '记账' : 'Accounts'}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold text-zinc-300 flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-gold" />
            <span>{lang === 'zh' ? '导出' : 'CSV'}</span>
          </button>
          {onToggleLang && <LanguageToggle lang={lang} onToggle={onToggleLang} />}
        </div>
      </header>

      {/* TOP SUMMARY: 1 ROW 2 COLUMNS (本月业绩 / 今日业绩) */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-3.5 sm:p-4 flex flex-col gap-1">
          <span className="text-xs font-semibold text-zinc-400 whitespace-nowrap">
            {lang === 'zh' ? '本月业绩' : 'Month'}
          </span>
          <span className="text-lg sm:text-2xl font-black text-gold tabular-nums whitespace-nowrap truncate">
            {formatMoneyCompact(currentMonthRevenue)}
          </span>
        </div>

        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-3.5 sm:p-4 flex flex-col gap-1">
          <span className="text-xs font-semibold text-zinc-400 whitespace-nowrap">
            {lang === 'zh' ? '今日业绩' : 'Today'}
          </span>
          <span className="text-lg sm:text-2xl font-black text-emerald-400 tabular-nums whitespace-nowrap truncate">
            {formatMoneyCompact(todayRevenue)}
          </span>
        </div>
      </div>

      {/* LARGE PRIMARY ACTION BUTTONS: 青色(绿色)进账 & 出账 */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => openNewEntry('income')}
          className="min-h-[56px] py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-green-500 hover:from-emerald-400 hover:to-green-400 text-zinc-950 text-base font-black flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer active:scale-[0.98] transition-all shadow-lg shadow-emerald-500/20"
        >
          <Plus className="w-5 h-5 stroke-[2.75] shrink-0" />
          <span>进账</span>
        </button>

        <button
          type="button"
          onClick={() => openNewEntry('expense')}
          className="min-h-[56px] py-3.5 px-4 rounded-2xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-200 text-base font-black flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer active:scale-[0.98] transition-all"
        >
          <Minus className="w-5 h-5 stroke-[2.75] shrink-0" />
          <span>出账</span>
        </button>
      </div>

      {/* MONTH PICKER + MONTHLY TOTALS */}
      <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-3 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSelectedMonth(m => shiftMonth(m, -1))}
            className="w-8 h-8 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-sm font-bold text-white whitespace-nowrap">
            {formatMonthLabel(selectedMonth)}
          </span>
          <button
            type="button"
            onClick={() => setSelectedMonth(m => shiftMonth(m, 1))}
            className="w-8 h-8 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center pt-2 border-t border-zinc-800/80">
          <div className="flex flex-col">
            <span className="text-[11px] text-zinc-400 whitespace-nowrap">进账</span>
            <span className="text-xs sm:text-sm font-bold text-emerald-400 tabular-nums whitespace-nowrap truncate">
              {formatMoneyCompact(monthSummary.income)}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="text-[11px] text-zinc-400 whitespace-nowrap">出账</span>
            <span className="text-xs sm:text-sm font-bold text-rose-400 tabular-nums whitespace-nowrap truncate">
              {formatMoneyCompact(monthSummary.expense)}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="text-[11px] text-zinc-400 whitespace-nowrap">净额</span>
            <span className={`text-xs sm:text-sm font-bold tabular-nums whitespace-nowrap truncate ${monthSummary.net >= 0 ? 'text-gold' : 'text-rose-400'}`}>
              {formatMoneyCompact(monthSummary.net)}
            </span>
          </div>
        </div>
      </div>

      {/* FILTER + SEARCH */}
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 p-1 rounded-xl shrink-0">
          {(
            [
              ['all', '全部'],
              ['income', '进账'],
              ['expense', '出账'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setTypeFilter(val)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                typeFilter === val
                  ? 'bg-gold text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="搜分类 / 客户 / 收据号"
            className="w-full pl-8 pr-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-gold/50"
          />
        </div>
      </div>

      {/* LEDGER LIST (SPACIOUS 2-ROW LAYOUT SO TEXT NEVER SQUISHES) */}
      {filteredEntries.length === 0 ? (
        <div className="bg-zinc-900/40 border border-zinc-800/80 rounded-2xl py-10 text-center text-xs text-zinc-500">
          本月暂无记录
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {filteredEntries.map(entry => {
            const payLabel = PAYMENT_OPTIONS.find(p => p.value === entry.paymentMethod)?.label || '现金';
            const isConfirmingDel = confirmDeleteId === entry.id;
            return (
              <div
                key={entry.id}
                className="bg-zinc-900/75 border border-zinc-800 rounded-2xl px-4 py-3.5 flex flex-col gap-2.5"
              >
                {/* Row 1: Badge + Category + Client | Amount */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span
                      className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black shrink-0 ${
                        entry.type === 'income'
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/35'
                          : 'bg-rose-500/15 text-rose-400 border border-rose-500/35'
                      }`}
                    >
                      {entry.type === 'income' ? '进' : '出'}
                    </span>

                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="text-sm sm:text-base font-bold text-white whitespace-nowrap shrink-0">
                        {entry.category}
                      </span>
                      {entry.clientName && (
                        <span className="text-xs sm:text-sm text-zinc-300 truncate">
                          {entry.clientName}
                        </span>
                      )}
                    </div>
                  </div>

                  <span
                    className={`text-base font-black font-mono tabular-nums whitespace-nowrap shrink-0 ${
                      entry.type === 'income' ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {entry.type === 'income' ? '+' : '-'}{formatMoneyCompact(entry.amount)}
                  </span>
                </div>

                {/* Row 2: Date, Payment, Note | Action Buttons */}
                <div className="pt-2.5 border-t border-zinc-800/70 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-zinc-400 min-w-0 flex-1">
                    <span className="font-mono text-zinc-400 whitespace-nowrap shrink-0">
                      {formatDateDMY(entry.date)}
                    </span>
                    <span className="text-zinc-600 shrink-0">·</span>
                    <span className="whitespace-nowrap shrink-0">{payLabel}</span>
                    {entry.note && (
                      <>
                        <span className="text-zinc-600 shrink-0">·</span>
                        <span className="truncate text-zinc-300">{entry.note}</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {entry.type === 'income' && (
                      <button
                        type="button"
                        onClick={() => handleOpenReceipt(entry)}
                        className="px-2.5 py-1.5 rounded-xl bg-gold/15 hover:bg-gold hover:text-zinc-950 border border-gold/40 text-gold text-xs font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors"
                        title="开收据"
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        <span>收据</span>
                      </button>
                    )}

                    {entry.type === 'expense' && entry.billImage && (
                      <button
                        type="button"
                        onClick={() => setBillPreviewEntry(entry)}
                        className="px-2.5 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500 hover:text-zinc-950 border border-sky-500/40 text-sky-300 text-xs font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors"
                        title="查看账单"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>账单</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openEditEntry(entry)}
                      className="p-2 rounded-xl bg-zinc-800/80 text-zinc-300 hover:text-white hover:bg-zinc-700 cursor-pointer"
                      title="改"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    {isConfirmingDel ? (
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteEntry(entry.id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                      >
                        删
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(entry.id)}
                        className="p-2 rounded-xl bg-zinc-800/80 text-zinc-400 hover:text-rose-400 hover:bg-zinc-800 cursor-pointer"
                        title="删"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL 1: ADD / EDIT ENTRY (SELF-WRITTEN CATEGORY + EXPENSE BILL UPLOAD) */}
      {isEntryModalOpen && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[110] flex items-center justify-center p-3">
          <div className="bg-zinc-950 border border-zinc-800 w-full max-w-md rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
            <div className="px-4 py-3 border-b border-zinc-800 bg-zinc-900/70 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white whitespace-nowrap">
                {editingEntry ? '改账目' : entryType === 'income' ? '记进账' : '记出账'}
              </h2>
              <button
                type="button"
                onClick={() => setIsEntryModalOpen(false)}
                className="w-7 h-7 rounded-lg bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex flex-col gap-3">
              {/* Type Toggle */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setEntryType('income')}
                  className={`py-2.5 rounded-xl text-sm font-black border whitespace-nowrap cursor-pointer ${
                    entryType === 'income'
                      ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                  }`}
                >
                  进账
                </button>
                <button
                  type="button"
                  onClick={() => setEntryType('expense')}
                  className={`py-2.5 rounded-xl text-sm font-black border whitespace-nowrap cursor-pointer ${
                    entryType === 'expense'
                      ? 'bg-rose-500/20 border-rose-500/60 text-rose-300'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                  }`}
                >
                  出账
                </button>
              </div>

              {/* Amount & Date */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold text-zinc-400">金额 (RM)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={entryAmount}
                    onChange={e => setEntryAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-base font-mono font-bold text-white focus:outline-none focus:border-gold"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold text-zinc-400">日期</label>
                  <input
                    type="date"
                    value={entryDate}
                    onChange={e => setEntryDate(e.target.value)}
                    className="w-full px-2.5 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-xs font-mono text-white focus:outline-none focus:border-gold"
                  />
                </div>
              </div>

              {/* Self-written Category */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold text-zinc-400">分类标记</label>
                <input
                  type="text"
                  value={entryCategory}
                  onChange={e => setEntryCategory(e.target.value)}
                  placeholder={entryType === 'income' ? '自填，如：法事 / 供奉 / 排盘' : '自填，如：香火 / 供品 / 租金'}
                  className="w-full px-3 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-gold"
                />
              </div>

              {/* Payment Method */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold text-zinc-400">方式</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {PAYMENT_OPTIONS.map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setEntryPayment(opt.value)}
                      className={`py-2 rounded-xl text-xs font-bold border whitespace-nowrap cursor-pointer ${
                        entryPayment === opt.value
                          ? 'bg-gold/20 border-gold/60 text-gold'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Expense Bill Photo Upload (出账账单) */}
              {entryType === 'expense' && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-bold text-zinc-400">账单图片（选填）</label>
                  {entryBillImage ? (
                    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2.5 flex items-center gap-3">
                      <img
                        src={entryBillImage}
                        alt="账单预览"
                        className="w-16 h-16 rounded-lg object-cover border border-zinc-700 shrink-0"
                      />
                      <div className="flex items-center gap-2 flex-wrap">
                        <label className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200 flex items-center gap-1 cursor-pointer whitespace-nowrap">
                          <Upload className="w-3.5 h-3.5 text-gold" />
                          <span>重传</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleBillFileChange}
                            className="sr-only"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => setEntryBillImage('')}
                          className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-xs font-bold text-rose-300 cursor-pointer whitespace-nowrap"
                        >
                          删图
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="w-full py-3 px-3 rounded-xl border border-dashed border-zinc-700 hover:border-gold/50 bg-zinc-900/60 flex items-center justify-center gap-2 text-xs font-bold text-zinc-300 cursor-pointer transition-colors">
                      {isUploadingBill ? (
                        <Loader2 className="w-4 h-4 animate-spin text-gold" />
                      ) : (
                        <Upload className="w-4 h-4 text-gold" />
                      )}
                      <span>{isUploadingBill ? '处理中...' : '上传账单 / 单据照片'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleBillFileChange}
                        className="sr-only"
                      />
                    </label>
                  )}
                </div>
              )}

              {/* Client */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold text-zinc-400">
                  {entryType === 'income' ? '客户（选填）' : '对象 / 商家（选填）'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={entryClientId}
                    onChange={e => {
                      const id = e.target.value;
                      setEntryClientId(id);
                      const found = savedClients.find(c => c.id === id);
                      if (found) {
                        setEntryClientName(found.name);
                        setEntryClientPhone(found.phone || '');
                      }
                    }}
                    className="px-2.5 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-zinc-200 focus:outline-none focus:border-gold"
                  >
                    <option value="">选档案</option>
                    {savedClients.slice(0, 200).map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={entryClientName}
                    onChange={e => setEntryClientName(e.target.value)}
                    placeholder={entryType === 'income' ? '客户名' : '商家 / 名称'}
                    className="px-2.5 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-gold"
                  />
                </div>
              </div>

              {/* Note */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold text-zinc-400">备注</label>
                <input
                  type="text"
                  value={entryNote}
                  onChange={e => setEntryNote(e.target.value)}
                  placeholder="写项目详情或备注..."
                  className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-gold"
                />
              </div>

              {entryError && (
                <div className="text-xs font-bold text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
                  {entryError}
                </div>
              )}
            </div>

            <div className="px-4 py-3 border-t border-zinc-800 bg-zinc-900/70 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEntryModalOpen(false)}
                className="px-3.5 py-2 rounded-xl bg-zinc-800 text-zinc-300 text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => saveEntryCore(false)}
                className="px-4 py-2 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-black whitespace-nowrap cursor-pointer"
              >
                保存
              </button>
              {entryType === 'income' && (
                <button
                  type="button"
                  onClick={() => saveEntryCore(true)}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-green-500 hover:from-emerald-400 hover:to-green-400 text-zinc-950 text-xs font-black flex items-center gap-1 whitespace-nowrap cursor-pointer shadow-md"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>开收据</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: EXPENSE BILL IMAGE PREVIEW */}
      {billPreviewEntry && billPreviewEntry.billImage && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[120] flex items-center justify-center p-3">
          <div className="bg-zinc-950 border border-zinc-800 w-full max-w-md rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
            <div className="px-4 py-3 border-b border-zinc-800 bg-zinc-900/80 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ImageIcon className="w-4 h-4 text-sky-400 shrink-0" />
                <span className="text-xs sm:text-sm font-bold text-white truncate">
                  {billPreviewEntry.category} · {formatMoneyCompact(billPreviewEntry.amount)}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={billPreviewEntry.billImage}
                  download={`Bill_${billPreviewEntry.date}_${billPreviewEntry.category}.jpg`}
                  className="px-2.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-gold" />
                  <span>存图</span>
                </a>
                <button
                  type="button"
                  onClick={() => setBillPreviewEntry(null)}
                  className="w-8 h-8 rounded-xl bg-zinc-800 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-y-auto flex items-center justify-center bg-zinc-900">
              <img
                src={billPreviewEntry.billImage}
                alt="账单"
                className="max-w-full max-h-[70vh] rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: PROFESSIONAL RECEIPT PDF PREVIEW */}
      {receiptEntry && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[120] flex items-center justify-center p-3 overflow-y-auto">
          <div className="bg-zinc-950 border border-zinc-800 w-full max-w-xl rounded-2xl overflow-hidden shadow-2xl flex flex-col my-auto max-h-[92vh]">
            {/* Modal Top Action Bar */}
            <div className="px-4 py-3 border-b border-zinc-800 bg-zinc-900/80 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Receipt className="w-4 h-4 text-gold shrink-0" />
                <span className="text-xs sm:text-sm font-bold text-white whitespace-nowrap truncate">
                  {receiptEntry.receiptNumber || '正式收据'}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={() => handleExportReceipt('png')}
                  className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  {isExportingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5 text-gold" />}
                  <span>存图</span>
                </button>
                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={() => handleExportReceipt('pdf')}
                  className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-zinc-950 text-xs font-black flex items-center gap-1 whitespace-nowrap cursor-pointer shadow-md"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReceiptEntry(null)}
                  className="w-8 h-8 rounded-xl bg-zinc-800 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {!hasCompanyDetails && onNavigateToSettings && (
              <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 flex items-center justify-between gap-2 text-xs">
                <span className="text-amber-300">尚未填写公司名 / SSM / 地址</span>
                <button
                  type="button"
                  onClick={() => {
                    setReceiptEntry(null);
                    onNavigateToSettings();
                  }}
                  className="text-gold font-bold underline whitespace-nowrap cursor-pointer"
                >
                  去设置
                </button>
              </div>
            )}

            {/* Printable Corporate Receipt Sheet */}
            <div className="p-4 sm:p-5 overflow-y-auto bg-zinc-900">
              <div
                ref={receiptRef}
                className="bg-white text-slate-900 rounded-lg overflow-hidden shadow-xl border border-slate-200"
              >
                {/* Top Gold Accent Bar */}
                <div className="h-2.5 bg-gradient-to-r from-amber-600 via-amber-500 to-yellow-500" />

                <div className="p-6 sm:p-8 flex flex-col gap-6">
                  {/* Company Header & Receipt Title */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-slate-200 pb-5">
                    <div className="flex items-start gap-3.5">
                      {reportLogo && (
                        <img
                          src={reportLogo}
                          alt="Logo"
                          className="w-14 h-14 object-contain rounded-lg border border-slate-200 p-1 bg-white shrink-0"
                        />
                      )}
                      <div className="flex flex-col gap-1">
                        <div className="text-lg sm:text-xl font-black tracking-tight text-slate-900 leading-snug">
                          {displayCompanyName}
                        </div>
                        {companyInfo?.ssm?.trim() && (
                          <div className="text-xs font-mono font-semibold text-slate-600">
                            SSM Reg. No: {companyInfo.ssm.trim()}
                          </div>
                        )}
                        {companyInfo?.address?.trim() && (
                          <div className="text-xs text-slate-600 whitespace-pre-line leading-relaxed max-w-xs">
                            {companyInfo.address.trim()}
                          </div>
                        )}
                        {companyInfo?.phone?.trim() && (
                          <div className="text-xs font-mono text-slate-600">
                            Tel: {companyInfo.phone.trim()}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="sm:text-right flex flex-col items-start sm:items-end gap-1 shrink-0">
                      <span className="text-xs font-black tracking-[0.2em] uppercase text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded">
                        OFFICIAL RECEIPT
                      </span>
                      <div className="text-base font-black text-slate-900 tracking-wide mt-0.5">
                        正式收据
                      </div>
                      <div className="text-xs font-mono font-bold text-slate-700 mt-1">
                        {receiptEntry.receiptNumber || `REC-${receiptEntry.date.replace(/-/g, '')}`}
                      </div>
                    </div>
                  </div>

                  {/* Metadata Grid: Received From & Receipt Info */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Received From / 付款人
                      </span>
                      <span className="text-sm font-black text-slate-900">
                        {receiptEntry.clientName || '尊贵客户 · Valued Customer'}
                      </span>
                      {receiptEntry.clientPhone && (
                        <span className="text-xs font-mono text-slate-600">
                          {receiptEntry.clientPhone}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col gap-1.5 sm:items-end sm:text-right">
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500">开单日期 Date:</span>
                        <span className="font-mono font-bold text-slate-900">{formatDateDMY(receiptEntry.date)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500">付款方式 Method:</span>
                        <span className="font-bold text-slate-900">
                          {(() => {
                            const found = PAYMENT_OPTIONS.find(p => p.value === receiptEntry.paymentMethod);
                            return found ? `${found.label} (${found.enLabel})` : '现金 (Cash)';
                          })()}
                        </span>
                      </div>
                      <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-[11px] mt-0.5">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>PAID · 已付款</span>
                      </div>
                    </div>
                  </div>

                  {/* Itemized Table */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-900 text-white">
                          <th className="py-2.5 px-3 text-left font-bold w-10">#</th>
                          <th className="py-2.5 px-3 text-left font-bold">项目分类 / Description</th>
                          <th className="py-2.5 px-3 text-right font-bold w-32">金额 Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="border-t border-slate-200">
                          <td className="py-3.5 px-3 font-mono text-slate-500 align-top">01</td>
                          <td className="py-3.5 px-3 align-top">
                            <div className="font-bold text-slate-900 text-sm">{receiptEntry.category}</div>
                            {receiptEntry.note && (
                              <div className="text-xs text-slate-600 mt-1 leading-relaxed">
                                {receiptEntry.note}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono font-bold text-slate-900 text-sm align-top whitespace-nowrap">
                            {formatMoney(receiptEntry.amount)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Summary Totals Block */}
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2">
                    <div className="text-[11px] text-slate-500 leading-relaxed max-w-xs">
                      感谢您的信任与支持。<br />
                      Thank you for your patronage.
                    </div>

                    <div className="bg-amber-50/70 border border-amber-300/70 rounded-xl px-5 py-3.5 min-w-[210px] flex flex-col gap-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                        Total Paid · 实收总额
                      </span>
                      <span className="text-2xl font-black font-mono text-slate-950 whitespace-nowrap">
                        {formatMoney(receiptEntry.amount)}
                      </span>
                    </div>
                  </div>

                  {/* Signature & Footer */}
                  <div className="border-t border-slate-200 pt-4 flex items-end justify-between text-[10px] text-slate-400">
                    <div>
                      此收据由电脑系统生成，经核对无误即具效力。<br />
                      This is a computer-generated receipt and requires no signature.
                    </div>
                    <div className="text-right font-semibold text-slate-500">
                      {displayCompanyName}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
