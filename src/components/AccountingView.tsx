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
  Upload,
  Image as ImageIcon,
  Banknote,
  Landmark,
  TrendingUp,
  Scale,
  Lock,
  Calendar,
} from 'lucide-react';
import type {
  AccountingEntry,
  AccountingGroup,
  AccountingPaymentMethod,
  AccountingType,
  AppLanguage,
  CompanyInfo,
  CustomerSource,
  SavedClient,
} from '../types';
import {
  CUSTOMER_SOURCE_OPTIONS,
  getCustomerSourceLabel,
} from '../lib/adsAccounting';
import LanguageToggle from './LanguageToggle';
import AccountingA4Modal, {
  type A4ReportMode,
  resolveAccountingGroup,
  getGroupLabelZh,
  getMonthEndDate,
  roundMoney,
} from './AccountingA4Modal';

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

const PAYMENT_OPTIONS: Array<{
  value: AccountingPaymentMethod;
  label: string;
  enLabel: string;
  icon: 'cash' | 'bank';
}> = [
  { value: 'cash', label: '现金', enLabel: 'Cash', icon: 'cash' },
  { value: 'bank', label: '转账', enLabel: 'Bank Transfer', icon: 'bank' },
];

const PAYMENT_LABEL_MAP: Record<AccountingPaymentMethod, string> = {
  cash: '现金',
  bank: '转账',
  ewallet: '电子',
  card: '刷卡',
};

function renderPaymentIcon(iconType: 'cash' | 'bank') {
  return iconType === 'cash' ? (
    <Banknote className="w-4 h-4 shrink-0" />
  ) : (
    <Landmark className="w-4 h-4 shrink-0" />
  );
}

const INCOME_GROUP_OPTIONS: Array<{ value: AccountingGroup; label: string }> = [
  { value: 'revenue', label: '营业收入' },
  { value: 'capital_in', label: '本金投入' },
  { value: 'asset', label: '资产' },
];

const EXPENSE_GROUP_OPTIONS: Array<{ value: AccountingGroup; label: string }> = [
  { value: 'expense', label: '开销' },
  { value: 'capital_out', label: '本金提款' },
  { value: 'asset', label: '资产' },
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
  const safe = roundMoney(n);
  const abs = Math.abs(safe);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return safe < 0 ? `-RM ${formatted}` : `RM ${formatted}`;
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
  const [selectedDateFilter, setSelectedDateFilter] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<'all' | AccountingType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const dateFilterInputRef = useRef<HTMLInputElement | null>(null);

  // Entry Modal State
  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<AccountingEntry | null>(null);
  const [entryType, setEntryType] = useState<AccountingType>('income');
  const [entryGroup, setEntryGroup] = useState<AccountingGroup>('revenue');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryCategory, setEntryCategory] = useState('');
  const [entryDate, setEntryDate] = useState(todayStr);
  const [entryPayment, setEntryPayment] = useState<AccountingPaymentMethod>('cash');
  const [entryClientName, setEntryClientName] = useState('');
  const [entrySource, setEntrySource] = useState<CustomerSource | ''>('');
  const [entryNote, setEntryNote] = useState('');
  const [entryBillImage, setEntryBillImage] = useState<string>('');
  const [isUploadingBill, setIsUploadingBill] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);

  // A4 Report / Receipt & Bill Preview & Account Statement Modals
  const [a4ModalMode, setA4ModalMode] = useState<A4ReportMode | null>(null);
  const [receiptEntry, setReceiptEntry] = useState<AccountingEntry | null>(null);
  const [billPreviewEntry, setBillPreviewEntry] = useState<AccountingEntry | null>(null);
  const [statementAccount, setStatementAccount] = useState<'bank' | 'cash' | null>(null);

  // Top Dashboard KPIs (本月业绩 / 今月盈利 — 严格遵循会计准则，仅计入营业收入与营业开销，排除本金及资产)
  const { currentMonthRevenue, currentMonthNetProfit } = useMemo(() => {
    let monthRev = 0;
    let monthExp = 0;
    for (const e of entries) {
      if (!e.date.startsWith(currentMonthPrefix)) continue;
      const grp = resolveAccountingGroup(e);
      const amt = Number.isFinite(Number(e.amount)) ? Number(e.amount) : 0;
      if (grp === 'revenue') monthRev += amt;
      else if (grp === 'expense') monthExp += amt;
    }
    const rev = roundMoney(monthRev);
    const exp = roundMoney(monthExp);
    return {
      currentMonthRevenue: rev,
      currentMonthNetProfit: roundMoney(rev - exp),
    };
  }, [entries, currentMonthPrefix]);

  // Monthly P&L Summary (进账=营业收入, 出账=营业开销, 净额=营业净利) + Cumulative Cash & Bank Balances as of selectedMonth end
  const monthSummary = useMemo(() => {
    const cutoffDate = getMonthEndDate(selectedMonth);
    let operatingIncome = 0;
    let operatingExpense = 0;
    let bankBalance = 0;
    let cashBalance = 0;

    for (const e of entries) {
      const amt = Number.isFinite(Number(e.amount)) ? Number(e.amount) : 0;
      const grp = resolveAccountingGroup(e);

      // 1. 资金账户余额（资产负债表口径：截至该月末累计，所有实际资金进出均变动银行或现金余额）
      if (e.date <= cutoffDate) {
        const signed = e.type === 'income' ? amt : -amt;
        if (e.paymentMethod === 'bank') {
          bankBalance += signed;
        } else if (e.paymentMethod === 'cash' || !e.paymentMethod) {
          cashBalance += signed;
        }
      }

      // 2. 当月损益统计（损益表口径：仅营业收入与营业开销计入当月进账/出账/净额）
      if (!e.date.startsWith(selectedMonth)) continue;
      if (grp === 'revenue') {
        operatingIncome += amt;
      } else if (grp === 'expense') {
        operatingExpense += amt;
      }
    }

    const income = roundMoney(operatingIncome);
    const expense = roundMoney(operatingExpense);
    return {
      income,
      expense,
      net: roundMoney(income - expense),
      bank: roundMoney(bankBalance),
      cash: roundMoney(cashBalance),
    };
  }, [entries, selectedMonth]);

  // Bank / Cash Monthly Statement with Opening Balance, In/Out, and Running Balance after each transaction
  const accountStatement = useMemo(() => {
    if (!statementAccount) return null;
    const monthStart = `${selectedMonth}-01`;
    let opening = 0;
    const monthTx: AccountingEntry[] = [];

    for (const e of entries) {
      const matchesAccount =
        statementAccount === 'bank'
          ? e.paymentMethod === 'bank'
          : e.paymentMethod === 'cash' || !e.paymentMethod;
      if (!matchesAccount) continue;

      const amt = Number.isFinite(Number(e.amount)) ? Number(e.amount) : 0;
      if (e.date < monthStart) {
        opening += e.type === 'income' ? amt : -amt;
      } else if (e.date.startsWith(selectedMonth)) {
        monthTx.push(e);
      }
    }

    monthTx.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

    const openingBalance = roundMoney(opening);
    let running = openingBalance;
    let totalIn = 0;
    let totalOut = 0;

    const rows = monthTx.map(e => {
      const amt = Number.isFinite(Number(e.amount)) ? roundMoney(Number(e.amount)) : 0;
      const inAmount = e.type === 'income' ? amt : 0;
      const outAmount = e.type === 'expense' ? amt : 0;
      totalIn += inAmount;
      totalOut += outAmount;
      running = roundMoney(running + inAmount - outAmount);
      return {
        entry: e,
        group: resolveAccountingGroup(e),
        inAmount,
        outAmount,
        balanceAfter: running,
      };
    });

    const sumIn = roundMoney(totalIn);
    const sumOut = roundMoney(totalOut);
    const closingBalance = roundMoney(openingBalance + sumIn - sumOut);

    return {
      account: statementAccount,
      openingBalance,
      totalIn: sumIn,
      totalOut: sumOut,
      closingBalance,
      rows,
    };
  }, [entries, selectedMonth, statementAccount]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries
      .filter(e => {
        if (selectedDateFilter) {
          if (e.date !== selectedDateFilter) return false;
        } else if (!e.date.startsWith(selectedMonth)) {
          return false;
        }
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
  }, [entries, selectedMonth, selectedDateFilter, typeFilter, searchQuery]);

  const openNewEntry = (type: AccountingType) => {
    setEditingEntry(null);
    setEntryType(type);
    setEntryGroup(type === 'income' ? 'revenue' : 'expense');
    setEntryAmount('');
    setEntryCategory('');
    setEntryDate(todayStr);
    setEntryPayment('cash');
    setEntryClientName('');
    setEntrySource('');
    setEntryNote('');
    setEntryBillImage('');
    setEntryError(null);
    setConfirmDeleteId(null);
    setIsEntryModalOpen(true);
  };

  const openEditEntry = (entry: AccountingEntry) => {
    const resolvedGroup = resolveAccountingGroup(entry);
    setEditingEntry(entry);
    setEntryType(entry.type);
    setEntryGroup(resolvedGroup);
    setEntryAmount(roundMoney(entry.amount).toFixed(2));
    setEntryCategory(
      resolvedGroup === 'capital_in'
        ? '本金投入'
        : resolvedGroup === 'capital_out'
        ? '本金提款'
        : entry.category
    );
    setEntryDate(entry.date);
    setEntryPayment(entry.paymentMethod);
    setEntryClientName(entry.clientName || '');
    setEntrySource(entry.source || '');
    setEntryNote(entry.note || '');
    setEntryBillImage(entry.billImage || '');
    setEntryError(null);
    setConfirmDeleteId(null);
    setIsEntryModalOpen(true);
  };

  const handleEntryTypeSwitch = (nextType: AccountingType) => {
    setEntryType(nextType);
    if (nextType === 'income') {
      if (entryGroup !== 'revenue' && entryGroup !== 'capital_in' && entryGroup !== 'asset') {
        setEntryGroup('revenue');
        if (entryCategory === '本金提款' || entryCategory === '老板提款') {
          setEntryCategory('');
        }
      }
    } else {
      if (entryGroup !== 'expense' && entryGroup !== 'capital_out' && entryGroup !== 'asset') {
        setEntryGroup('expense');
        if (entryCategory === '本金投入') {
          setEntryCategory('');
        }
      }
    }
  };

  const handleGroupChange = (nextGroup: AccountingGroup) => {
    setEntryGroup(nextGroup);
    if (nextGroup === 'capital_in') {
      setEntryCategory('本金投入');
    } else if (nextGroup === 'capital_out') {
      setEntryCategory('本金提款');
    } else if (
      entryCategory === '本金投入' ||
      entryCategory === '本金提款' ||
      entryCategory === '老板提款'
    ) {
      setEntryCategory('');
    }
  };

  const isLockedCapitalGroup = entryGroup === 'capital_in' || entryGroup === 'capital_out';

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
    const effectiveCat =
      entryGroup === 'capital_in'
        ? '本金投入'
        : entryGroup === 'capital_out'
        ? '本金提款'
        : entryCategory.trim();

    if (!effectiveCat) {
      setEntryError('请填写分类标记');
      return;
    }

    const num = Number(entryAmount);
    if (!Number.isFinite(num) || num <= 0) {
      setEntryError('请填写有效金额');
      return;
    }

    const now = Date.now();
    const targetDate = entryDate || todayStr;
    const receiptNo =
      entryType === 'income'
        ? editingEntry?.receiptNumber || generateReceiptNo(targetDate, entries)
        : editingEntry?.receiptNumber;

    const isOperatingRevenue = entryType === 'income' && entryGroup === 'revenue';
    const effectiveSource: CustomerSource | undefined = isOperatingRevenue
      ? entrySource || undefined
      : editingEntry?.source;

    const saved: AccountingEntry = {
      id: editingEntry ? editingEntry.id : crypto.randomUUID(),
      type: entryType,
      amount: Math.round(num * 100) / 100,
      category: effectiveCat,
      accountingGroup: entryGroup,
      date: targetDate,
      paymentMethod: entryPayment,
      receiptNumber: receiptNo,
      clientId: editingEntry?.clientId,
      clientName:
        entryType === 'expense' || isOperatingRevenue
          ? entryClientName.trim() || undefined
          : editingEntry?.clientName,
      clientPhone: editingEntry?.clientPhone,
      source: effectiveSource,
      campaignId: editingEntry?.campaignId,
      campaignName: editingEntry?.campaignName,
      serviceItem: editingEntry?.serviceItem,
      goodsCost: editingEntry?.goodsCost,
      note: entryNote.trim() || undefined,
      billImage: entryType === 'expense' && entryBillImage ? entryBillImage : undefined,
      createdAt: editingEntry ? editingEntry.createdAt : now,
      updatedAt: now,
    };

    onSaveEntry(saved);
    setIsEntryModalOpen(false);
    if (openReceiptAfter && saved.type === 'income') {
      setReceiptEntry(saved);
      setA4ModalMode('receipt');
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
    setA4ModalMode('receipt');
  };

  const handleExportCsv = () => {
    const rows = [
      ['日期', '收据号', '类型', '会计科目', '分类', '来源', '金额', '方式', '客户', '备注'],
      ...filteredEntries.map(e => [
        e.date,
        e.receiptNumber || '',
        e.type === 'income' ? '进账' : '出账',
        getGroupLabelZh(resolveAccountingGroup(e)),
        e.category,
        e.type === 'income' && resolveAccountingGroup(e) === 'revenue'
          ? getCustomerSourceLabel(e.source, 'zh', false)
          : '',
        roundMoney(e.amount).toFixed(2),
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

  return (
    <div className="max-w-[760px] mx-auto flex flex-col gap-3.5 pb-16">
      {/* HEADER */}
      <header
        className="sticky top-0 z-40 -mx-4 sm:-mx-8 px-4 sm:px-8 app-safe-header pb-2.5 bg-zinc-950/90 backdrop-blur-md border-b border-zinc-800/80 flex items-center justify-between"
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

      {/* TOP SUMMARY: 1 ROW 2 COLUMNS (本月业绩 / 今月盈利) */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-3 sm:p-4 flex flex-col gap-1 min-w-0">
          <span className="text-xs font-semibold text-zinc-400 whitespace-nowrap">
            {lang === 'zh' ? '本月业绩' : 'Month Revenue'}
          </span>
          <span className="text-[clamp(0.9rem,4.1vw,1.35rem)] sm:text-2xl leading-tight font-black tracking-tight text-emerald-400 tabular-nums whitespace-nowrap">
            {formatMoney(currentMonthRevenue)}
          </span>
        </div>

        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-3 sm:p-4 flex flex-col gap-1 min-w-0">
          <span className="text-xs font-semibold text-zinc-400 whitespace-nowrap">
            {lang === 'zh' ? '今月盈利' : 'Month Profit'}
          </span>
          <span
            className={`text-[clamp(0.9rem,4.1vw,1.35rem)] sm:text-2xl leading-tight font-black tracking-tight tabular-nums whitespace-nowrap ${
              currentMonthNetProfit >= 0 ? 'text-gold' : 'text-rose-400'
            }`}
          >
            {formatMoney(currentMonthNetProfit)}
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

      {/* FINANCIAL STATEMENTS SECTION: PNL & BS */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => {
            setReceiptEntry(null);
            setA4ModalMode('pnl');
          }}
          className="py-3 px-4 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-emerald-500/40 text-zinc-100 text-sm font-black flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer active:scale-[0.98] transition-all"
        >
          <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>PNL</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setReceiptEntry(null);
            setA4ModalMode('bs');
          }}
          className="py-3 px-4 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-indigo-400/40 text-zinc-100 text-sm font-black flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer active:scale-[0.98] transition-all"
        >
          <Scale className="w-4 h-4 text-indigo-400 shrink-0" />
          <span>BS</span>
        </button>
      </div>

      {/* MONTH PICKER + MONTHLY TOTALS */}
      <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl px-2.5 py-3 sm:p-3 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedDateFilter('');
              setSelectedMonth(m => shiftMonth(m, -1));
            }}
            className="w-8 h-8 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-sm font-bold text-white whitespace-nowrap">
            {formatMonthLabel(selectedMonth)}
          </span>
          <button
            type="button"
            onClick={() => {
              setSelectedDateFilter('');
              setSelectedMonth(m => shiftMonth(m, 1));
            }}
            className="w-8 h-8 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1 sm:gap-2 text-center pt-2 border-t border-zinc-800/80">
          <div className="flex flex-col min-w-0">
            <span className="text-[11px] text-zinc-400 whitespace-nowrap">进账</span>
            <span className="text-[clamp(10.5px,3vw,14px)] leading-tight font-bold tracking-tight text-emerald-400 tabular-nums whitespace-nowrap">
              {formatMoney(monthSummary.income)}
            </span>
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-[11px] text-zinc-400 whitespace-nowrap">出账</span>
            <span className="text-[clamp(10.5px,3vw,14px)] leading-tight font-bold tracking-tight text-rose-400 tabular-nums whitespace-nowrap">
              {formatMoney(monthSummary.expense)}
            </span>
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-[11px] text-zinc-400 whitespace-nowrap">净额</span>
            <span
              className={`text-[clamp(10.5px,3vw,14px)] leading-tight font-bold tracking-tight tabular-nums whitespace-nowrap ${
                monthSummary.net >= 0 ? 'text-gold' : 'text-rose-400'
              }`}
            >
              {formatMoney(monthSummary.net)}
            </span>
          </div>
        </div>

        {/* 银行 & 现金 资金结余（截至该月末，与上方样式保持一致无额外边框） */}
        <div className="grid grid-cols-2 gap-2 text-center pt-2 border-t border-zinc-800/80">
          <div className="flex flex-col items-center gap-0.5 min-w-0">
            <span className="text-[11px] text-zinc-400 whitespace-nowrap">银行</span>
            <span
              className={`text-[clamp(10.5px,3vw,14px)] leading-tight font-bold tracking-tight tabular-nums whitespace-nowrap ${
                monthSummary.bank >= 0 ? 'text-sky-400' : 'text-rose-400'
              }`}
            >
              {formatMoney(monthSummary.bank)}
            </span>
            <button
              type="button"
              onClick={() => setStatementAccount('bank')}
              className="mt-1 px-3 py-0.5 rounded-md bg-zinc-700/45 hover:bg-zinc-600/55 active:scale-[0.98] text-[10px] font-bold text-zinc-300 hover:text-white whitespace-nowrap cursor-pointer transition-all"
            >
              查看流水
            </button>
          </div>
          <div className="flex flex-col items-center gap-0.5 min-w-0">
            <span className="text-[11px] text-zinc-400 whitespace-nowrap">现金</span>
            <span
              className={`text-[clamp(10.5px,3vw,14px)] leading-tight font-bold tracking-tight tabular-nums whitespace-nowrap ${
                monthSummary.cash >= 0 ? 'text-sky-400' : 'text-rose-400'
              }`}
            >
              {formatMoney(monthSummary.cash)}
            </span>
            <button
              type="button"
              onClick={() => setStatementAccount('cash')}
              className="mt-1 px-3 py-0.5 rounded-md bg-zinc-700/45 hover:bg-zinc-600/55 active:scale-[0.98] text-[10px] font-bold text-zinc-300 hover:text-white whitespace-nowrap cursor-pointer transition-all"
            >
              查看流水
            </button>
          </div>
        </div>
      </div>

      {/* FILTER + SEARCH */}
      <div className="flex flex-col gap-2">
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
              className="w-full pl-8 pr-9 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-gold/50"
            />
            <div
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
              title="按日期筛选"
              onClick={() => {
                const input = dateFilterInputRef.current;
                if (!input) return;
                if (typeof (input as any).showPicker === 'function') {
                  try {
                    (input as any).showPicker();
                  } catch {
                    input.focus();
                  }
                } else {
                  input.focus();
                }
              }}
            >
              <Calendar
                className={`w-4 h-4 pointer-events-none ${
                  selectedDateFilter ? 'text-gold' : 'text-zinc-400'
                }`}
              />
              <input
                ref={dateFilterInputRef}
                type="date"
                value={selectedDateFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedDateFilter(val);
                  if (val && val.length >= 7) {
                    setSelectedMonth(val.slice(0, 7));
                  }
                }}
                aria-label="选择日期筛选"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer [color-scheme:dark]"
              />
            </div>
          </div>
        </div>

        {selectedDateFilter && (
          <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-gold/10 border border-gold/30 text-xs">
            <span className="text-gold font-bold flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span>已选日期：{formatDateDMY(selectedDateFilter)}</span>
            </span>
            <button
              type="button"
              onClick={() => setSelectedDateFilter('')}
              className="text-zinc-300 hover:text-white flex items-center gap-0.5 font-bold cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              <span>清除</span>
            </button>
          </div>
        )}
      </div>

      {/* LEDGER LIST (SPACIOUS 2-ROW LAYOUT SO TEXT NEVER SQUISHES) */}
      {filteredEntries.length === 0 ? (
        <div className="bg-zinc-900/40 border border-zinc-800/80 rounded-2xl py-10 text-center text-xs text-zinc-500">
          {selectedDateFilter ? `${formatDateDMY(selectedDateFilter)} 暂无记录` : '本月暂无记录'}
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {filteredEntries.map(entry => {
            const payLabel = PAYMENT_LABEL_MAP[entry.paymentMethod] || '现金';
            const grp = resolveAccountingGroup(entry);
            const isConfirmingDel = confirmDeleteId === entry.id;
            return (
              <div
                key={entry.id}
                className="bg-zinc-900/75 border border-zinc-800 rounded-2xl px-3.5 sm:px-4 py-3.5 flex flex-col gap-2.5"
              >
                {/* Row 1: Badge + Category + Client | Amount */}
                <div className="flex items-center justify-between gap-2 sm:gap-3">
                  <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
                    <span
                      className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black shrink-0 ${
                        entry.type === 'income'
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/35'
                          : 'bg-rose-500/15 text-rose-400 border border-rose-500/35'
                      }`}
                    >
                      {entry.type === 'income' ? '进' : '出'}
                    </span>

                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                      <span className="text-sm sm:text-base font-bold text-white whitespace-nowrap truncate">
                        {entry.category}
                      </span>
                      {(grp === 'capital_in' || grp === 'capital_out' || grp === 'asset') && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border shrink-0 whitespace-nowrap ${
                            grp === 'asset'
                              ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                              : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          }`}
                        >
                          {grp === 'asset' ? '资产' : '权益'}
                        </span>
                      )}
                      {entry.clientName && (
                        <span className="text-xs sm:text-sm text-zinc-300 truncate min-w-0">
                          {entry.clientName}
                        </span>
                      )}
                    </div>
                  </div>

                  <span
                    className={`text-sm sm:text-base font-black tracking-tight tabular-nums whitespace-nowrap shrink-0 ${
                      entry.type === 'income' ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {entry.type === 'income' ? '+' : '-'}{formatMoney(Math.abs(entry.amount))}
                  </span>
                </div>

                {/* Row 2: Date, Payment, Source chip (revenue only), Note | Action Buttons */}
                <div className="pt-2.5 border-t border-zinc-800/70 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-zinc-400 min-w-0 flex-1">
                    <span className="font-mono text-zinc-400 whitespace-nowrap shrink-0">
                      {formatDateDMY(entry.date)}
                    </span>
                    <span className="text-zinc-600 shrink-0">·</span>
                    <span className="whitespace-nowrap shrink-0">{payLabel}</span>
                    {entry.type === 'income' && grp === 'revenue' && (
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border shrink-0 whitespace-nowrap ${
                          entry.source === 'fb_ads'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                            : entry.source
                            ? 'bg-zinc-800 text-zinc-300 border-zinc-700'
                            : 'bg-zinc-900 text-zinc-500 border-zinc-800'
                        }`}
                      >
                        {getCustomerSourceLabel(entry.source, lang, true)}
                      </span>
                    )}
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

      {/* MODAL 1: ADD / EDIT ENTRY */}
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
              {/* Type Toggle with + / - icons */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleEntryTypeSwitch('income')}
                  className={`w-full h-11 px-3 rounded-xl text-sm font-black border flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    entryType === 'income'
                      ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Plus className="w-4 h-4 stroke-[2.75] shrink-0" />
                  <span>进账</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleEntryTypeSwitch('expense')}
                  className={`w-full h-11 px-3 rounded-xl text-sm font-black border flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    entryType === 'expense'
                      ? 'bg-rose-500/20 border-rose-500/60 text-rose-300'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Minus className="w-4 h-4 stroke-[2.75] shrink-0" />
                  <span>出账</span>
                </button>
              </div>

              {/* 1. 客户名字 & 日期 (仅营业收入或出账显示客户名字，保持紧凑一屏看完) */}
              {entryType === 'expense' || entryGroup === 'revenue' ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="flex flex-col gap-1 min-w-0">
                    <label className="text-[11px] font-bold text-zinc-400">
                      {entryType === 'income' ? '客户名字' : '客户 / 商家'}
                    </label>
                    <input
                      type="text"
                      value={entryClientName}
                      onChange={(e) => setEntryClientName(e.target.value)}
                      placeholder={entryType === 'income' ? '客户名字' : '客户 / 商家'}
                      className="w-full min-w-0 h-11 px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-gold box-border"
                    />
                  </div>

                  <div className="flex flex-col gap-1 min-w-0">
                    <label className="text-[11px] font-bold text-zinc-400">日期</label>
                    <input
                      type="date"
                      value={entryDate}
                      onChange={(e) => setEntryDate(e.target.value)}
                      className="w-full min-w-0 h-11 px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm font-mono text-white focus:outline-none focus:border-gold box-border appearance-none"
                    />
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-1 min-w-0">
                  <label className="text-[11px] font-bold text-zinc-400">日期</label>
                  <input
                    type="date"
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="w-full min-w-0 h-11 px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm font-mono text-white focus:outline-none focus:border-gold box-border appearance-none"
                  />
                </div>
              )}

              {/* 2. 分类标记 (等宽左右两栏，与上下完全对齐) */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold text-zinc-400">分类标记</label>
                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    value={entryGroup}
                    onChange={(e) => handleGroupChange(e.target.value as AccountingGroup)}
                    className="w-full min-w-0 h-11 px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm font-bold text-zinc-100 focus:outline-none focus:border-gold cursor-pointer box-border"
                  >
                    {(entryType === 'income' ? INCOME_GROUP_OPTIONS : EXPENSE_GROUP_OPTIONS).map(
                      (opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      )
                    )}
                  </select>

                  <div className="relative min-w-0">
                    <input
                      type="text"
                      value={
                        entryGroup === 'capital_in'
                          ? '本金投入'
                          : entryGroup === 'capital_out'
                          ? '本金提款'
                          : entryCategory
                      }
                      onChange={(e) => {
                        if (!isLockedCapitalGroup) {
                          setEntryCategory(e.target.value);
                        }
                      }}
                      readOnly={isLockedCapitalGroup}
                      disabled={isLockedCapitalGroup}
                      placeholder={
                        entryGroup === 'asset'
                          ? entryType === 'income'
                            ? '资产出售 / 设备'
                            : '电脑 / 家具设备'
                          : entryType === 'income'
                          ? '如：法事 / 排盘'
                          : '如：香火 / 租金'
                      }
                      className={`w-full min-w-0 h-11 px-3 rounded-xl text-sm border focus:outline-none box-border ${
                        isLockedCapitalGroup
                          ? 'bg-zinc-900/50 border-zinc-800/70 text-zinc-400 pr-8 cursor-not-allowed'
                          : 'bg-zinc-900 border-zinc-800 text-white placeholder:text-zinc-500 focus:border-gold'
                      }`}
                    />
                    {isLockedCapitalGroup && (
                      <Lock className="w-3.5 h-3.5 text-zinc-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    )}
                  </div>
                </div>
              </div>

              {/* 3. 付款方式 (+ 仅营业收入时并排显示广告来源，不增加弹窗高度) */}
              {entryType === 'income' && entryGroup === 'revenue' ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="flex flex-col gap-1 min-w-0">
                    <label className="text-[11px] font-bold text-zinc-400">付款方式</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {PAYMENT_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setEntryPayment(opt.value)}
                          className={`w-full h-11 px-1.5 rounded-xl text-xs font-bold border flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                            entryPayment === opt.value
                              ? 'bg-gold/20 border-gold/60 text-gold'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {renderPaymentIcon(opt.icon)}
                          <span>{opt.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1 min-w-0">
                    <label className="text-[11px] font-bold text-zinc-400">
                      {lang === 'zh' ? '广告来源' : 'Source'}
                    </label>
                    <select
                      value={entrySource}
                      onChange={(e) => setEntrySource(e.target.value as CustomerSource | '')}
                      className="w-full min-w-0 h-11 px-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm font-bold text-zinc-100 focus:outline-none focus:border-gold cursor-pointer box-border"
                    >
                      <option value="">{lang === 'zh' ? '未分类' : 'Unclassified'}</option>
                      {CUSTOMER_SOURCE_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>
                          {lang === 'zh' ? opt.zh : opt.en}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold text-zinc-400">付款方式</label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {PAYMENT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setEntryPayment(opt.value)}
                        className={`w-full h-11 px-3 rounded-xl text-sm font-bold border flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                          entryPayment === opt.value
                            ? 'bg-gold/20 border-gold/60 text-gold'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {renderPaymentIcon(opt.icon)}
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 4. 备注 & 金额 (同一排，等宽等高) */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex flex-col gap-1 min-w-0">
                  <label className="text-[11px] font-bold text-zinc-400">备注</label>
                  <input
                    type="text"
                    value={entryNote}
                    onChange={(e) => setEntryNote(e.target.value)}
                    placeholder="项目或备注..."
                    className="w-full min-w-0 h-11 px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-gold box-border"
                  />
                </div>

                <div className="flex flex-col gap-1 min-w-0">
                  <label className="text-[11px] font-bold text-zinc-400">金额 (RM)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={entryAmount}
                    onChange={(e) => setEntryAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full min-w-0 h-11 px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm font-mono font-bold text-white placeholder:text-zinc-500 focus:outline-none focus:border-gold box-border"
                  />
                </div>
              </div>

              {/* Expense Bill Photo Upload (出账账单) */}
              {entryType === 'expense' && (
                <div className="flex flex-col gap-1">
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
                    <label className="w-full h-11 px-3 rounded-xl border border-dashed border-zinc-700 hover:border-gold/50 bg-zinc-900/60 flex items-center justify-center gap-2 text-sm font-bold text-zinc-300 cursor-pointer transition-colors box-border">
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
                  {billPreviewEntry.category} · {formatMoney(billPreviewEntry.amount)}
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

      {/* MODAL 3: BANK / CASH MONTHLY STATEMENT (FULL SCREEN) */}
      {accountStatement && (
        <div className="fixed inset-0 z-[115] bg-zinc-950 flex flex-col">
          {/* Header */}
          <div className="px-4 app-safe-header pb-3 border-b border-zinc-800 bg-zinc-900/90 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              {accountStatement.account === 'bank' ? (
                <Landmark className="w-4 h-4 text-sky-400 shrink-0" />
              ) : (
                <Banknote className="w-4 h-4 text-sky-400 shrink-0" />
              )}
              <div className="flex flex-col min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-white leading-tight whitespace-nowrap">
                  {accountStatement.account === 'bank' ? '银行流水' : '现金流水'}
                </h2>
                <span className="text-[11px] text-zinc-400 leading-tight whitespace-nowrap">
                  {formatMonthLabel(selectedMonth)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center bg-zinc-950 border border-zinc-800 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setStatementAccount('bank')}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    accountStatement.account === 'bank'
                      ? 'bg-sky-500/20 text-sky-400'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  银行
                </button>
                <button
                  type="button"
                  onClick={() => setStatementAccount('cash')}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    accountStatement.account === 'cash'
                      ? 'bg-sky-500/20 text-sky-400'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  现金
                </button>
              </div>

              <button
                type="button"
                onClick={() => setStatementAccount(null)}
                className="w-8 h-8 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Transaction List */}
          <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/70">
            {accountStatement.rows.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-500">
                本月暂无{accountStatement.account === 'bank' ? '银行' : '现金'}流水
              </div>
            ) : (
              accountStatement.rows.map(row => {
                const { entry, group, inAmount, outAmount, balanceAfter } = row;
                const isInflow = inAmount > 0;
                const meta = [entry.clientName, entry.note].filter(Boolean).join(' · ');
                return (
                  <div
                    key={entry.id}
                    className={`px-4 py-3 border-l-[3px] flex items-center justify-between gap-3 ${
                      isInflow
                        ? 'border-l-emerald-500 bg-emerald-500/[0.04]'
                        : 'border-l-rose-500 bg-rose-500/[0.04]'
                    }`}
                  >
                    {/* Left: Category + Tag + Client/Note + Date */}
                    <div className="flex flex-col gap-1 min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-bold text-white whitespace-nowrap truncate">
                          {entry.category}
                        </span>
                        {(group === 'capital_in' || group === 'capital_out' || group === 'asset') && (
                          <span
                            className={`text-[9px] font-bold px-1 py-0.5 rounded border shrink-0 whitespace-nowrap ${
                              group === 'asset'
                                ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            }`}
                          >
                            {group === 'asset' ? '资产' : '权益'}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 min-w-0">
                        <span className="font-mono text-zinc-400 whitespace-nowrap shrink-0">
                          {formatDateDMY(entry.date)}
                        </span>
                        {meta && (
                          <>
                            <span className="text-zinc-600 shrink-0">·</span>
                            <span className="truncate min-w-0">{meta}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Right: Inflow/Outflow Amount + Running Balance */}
                    <div className="flex flex-col items-end gap-0.5 shrink-0 text-right tabular-nums">
                      <span
                        className={`text-sm sm:text-base font-black tracking-tight whitespace-nowrap ${
                          isInflow ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {isInflow ? `+${formatMoney(inAmount)}` : `-${formatMoney(outAmount)}`}
                      </span>
                      <span className="text-[11px] whitespace-nowrap">
                        <span className="text-zinc-500 mr-1">余额</span>
                        <span
                          className={`font-bold tracking-tight ${
                            balanceAfter >= 0 ? 'text-sky-400' : 'text-rose-400'
                          }`}
                        >
                          {formatMoney(balanceAfter)}
                        </span>
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer: Closing Balance */}
          <div
            className="px-4 py-3 border-t border-zinc-800 bg-zinc-900/90 flex items-center justify-between gap-2 text-xs shrink-0"
            style={{ paddingBottom: 'max(0.75rem, calc(env(safe-area-inset-bottom, 0px) + 0.5rem))' }}
          >
            <span className="font-bold text-zinc-300 whitespace-nowrap">
              期末结余（共 {accountStatement.rows.length} 笔）
            </span>
            <span
              className={`text-sm sm:text-base font-black tabular-nums whitespace-nowrap ${
                accountStatement.closingBalance >= 0 ? 'text-sky-400' : 'text-rose-400'
              }`}
            >
              {formatMoney(accountStatement.closingBalance)}
            </span>
          </div>
        </div>
      )}

      {/* MODAL 4: A4 RECEIPT / PNL / BALANCE SHEET PREVIEW & EXPORT */}
      {a4ModalMode && (a4ModalMode !== 'receipt' || receiptEntry) && (
        <AccountingA4Modal
          mode={a4ModalMode}
          entries={entries}
          receiptEntry={receiptEntry}
          selectedMonth={selectedMonth}
          todayStr={todayStr}
          profileName={profileName}
          companyInfo={companyInfo}
          reportLogo={reportLogo}
          onClose={() => {
            setA4ModalMode(null);
            setReceiptEntry(null);
          }}
          onNavigateToSettings={onNavigateToSettings}
        />
      )}
    </div>
  );
}
