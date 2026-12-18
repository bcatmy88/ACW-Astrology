import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  X,
  Download,
  FileText,
  Loader2,
  Receipt,
  TrendingUp,
  Scale,
  CheckCircle2,
} from 'lucide-react';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import type {
  AccountingEntry,
  AccountingGroup,
  AccountingPaymentMethod,
  CompanyInfo,
} from '../types';

export type A4ReportMode = 'receipt' | 'pnl' | 'bs';

interface AccountingA4ModalProps {
  mode: A4ReportMode;
  entries: AccountingEntry[];
  receiptEntry?: AccountingEntry | null;
  selectedMonth: string; // YYYY-MM
  todayStr: string; // YYYY-MM-DD
  profileName?: string;
  companyInfo?: CompanyInfo;
  reportLogo?: string;
  onClose: () => void;
  onNavigateToSettings?: () => void;
}

const A4_WIDTH = 794;
const A4_HEIGHT = 1123;

const PAYMENT_LABEL_MAP: Record<AccountingPaymentMethod, { zh: string; en: string }> = {
  cash: { zh: '现金', en: 'Cash' },
  bank: { zh: '银行转账', en: 'Bank Transfer' },
  ewallet: { zh: '电子钱包', en: 'E-Wallet' },
  card: { zh: '刷卡', en: 'Card' },
};

export function roundMoney(n: number): number {
  const rounded = Math.round((n + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function resolveAccountingGroup(entry: AccountingEntry): AccountingGroup {
  const cat = (entry.category || '').trim();
  if (entry.type === 'income') {
    if (
      entry.accountingGroup === 'revenue' ||
      entry.accountingGroup === 'capital_in' ||
      entry.accountingGroup === 'asset'
    ) {
      return entry.accountingGroup;
    }
    if (cat === '本金投入' || cat === '本金入款' || cat === '老板注资' || cat === '本金') {
      return 'capital_in';
    }
    if (cat === '资产' || cat === '资产出售' || cat === '固定资产') {
      return 'asset';
    }
    return 'revenue';
  }
  if (
    entry.accountingGroup === 'expense' ||
    entry.accountingGroup === 'capital_out' ||
    entry.accountingGroup === 'asset'
  ) {
    return entry.accountingGroup;
  }
  if (cat === '本金提款' || cat === '老板提款' || cat === '提款') {
    return 'capital_out';
  }
  if (cat === '资产' || cat === '固定资产') {
    return 'asset';
  }
  return 'expense';
}

export function getGroupLabelZh(group: AccountingGroup): string {
  switch (group) {
    case 'revenue':
      return '营业收入';
    case 'capital_in':
      return '本金投入';
    case 'capital_out':
      return '本金提款';
    case 'expense':
      return '营业开销';
    case 'asset':
      return '资产项目';
  }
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

function formatMonthLabel(monthStr: string): string {
  const parts = monthStr.split('-');
  if (parts.length !== 2) return monthStr;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return monthStr;
  return `${year} 年 ${month} 月`;
}

export function getMonthEndDate(monthStr: string): string {
  const [y, m] = monthStr.split('-').map(Number);
  if (!y || !m) return monthStr;
  const lastDay = new Date(y, m, 0).getDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

function formatAccountingRM(n: number): string {
  const safe = roundMoney(n);
  const absVal = Math.abs(safe).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return safe < 0 ? `(RM ${absVal})` : `RM ${absVal}`;
}

function formatPct(value: number, total: number): string {
  if (!total || total <= 0) return '—';
  return `${((value / total) * 100).toFixed(1)}%`;
}

export default function AccountingA4Modal({
  mode,
  entries,
  receiptEntry,
  selectedMonth,
  todayStr,
  profileName = 'Archan Wang',
  companyInfo,
  reportLogo = '',
  onClose,
  onNavigateToSettings,
}: AccountingA4ModalProps) {
  const [pnlPeriod, setPnlPeriod] = useState<'month' | 'year' | 'all'>('month');
  const [bsCutoff, setBsCutoff] = useState<'monthEnd' | 'today'>('today');
  const [isExporting, setIsExporting] = useState(false);

  const previewViewportRef = useRef<HTMLDivElement | null>(null);
  const exportSheetRef = useRef<HTMLDivElement | null>(null);
  const [previewScale, setPreviewScale] = useState<number>(0.45);
  const [sheetPixelHeight, setSheetPixelHeight] = useState<number>(A4_HEIGHT);

  const selectedYear = selectedMonth.slice(0, 4);
  const displayCompanyName = companyInfo?.name?.trim() || profileName || 'Archan Wang';
  const hasCompanyDetails = Boolean(
    companyInfo?.name?.trim() || companyInfo?.ssm?.trim() || companyInfo?.address?.trim()
  );

  // Measure preview viewport width so the 794px A4 sheet scales proportionally cleanly
  useEffect(() => {
    const updateScale = () => {
      if (!previewViewportRef.current) return;
      const availableW = previewViewportRef.current.clientWidth - 24;
      if (availableW > 100) {
        setPreviewScale(Math.min(0.92, availableW / A4_WIDTH));
      }
      if (exportSheetRef.current) {
        setSheetPixelHeight(Math.max(A4_HEIGHT, exportSheetRef.current.scrollHeight));
      }
    };
    updateScale();
    const ro = new ResizeObserver(updateScale);
    if (previewViewportRef.current) ro.observe(previewViewportRef.current);
    if (exportSheetRef.current) ro.observe(exportSheetRef.current);
    return () => ro.disconnect();
  }, [mode, pnlPeriod, bsCutoff, entries, receiptEntry]);

  // --- PNL COMPUTATION ---
  const pnlData = useMemo(() => {
    const filtered = entries.filter((e) => {
      if (pnlPeriod === 'month') return e.date.startsWith(selectedMonth);
      if (pnlPeriod === 'year') return e.date.startsWith(selectedYear);
      return true;
    });

    const revMap = new Map<string, { amount: number; count: number }>();
    const expMap = new Map<string, { amount: number; count: number }>();
    let totalRevenue = 0;
    let totalExpense = 0;
    let capitalIn = 0;
    let capitalOut = 0;
    let assetOutflow = 0;
    let assetInflow = 0;

    for (const e of filtered) {
      const amt = Number.isFinite(Number(e.amount)) ? Number(e.amount) : 0;
      const grp = resolveAccountingGroup(e);
      const label = (e.category || '').trim() || '未分类';
      if (grp === 'revenue') {
        totalRevenue += amt;
        const prev = revMap.get(label) || { amount: 0, count: 0 };
        revMap.set(label, { amount: prev.amount + amt, count: prev.count + 1 });
      } else if (grp === 'expense') {
        totalExpense += amt;
        const prev = expMap.get(label) || { amount: 0, count: 0 };
        expMap.set(label, { amount: prev.amount + amt, count: prev.count + 1 });
      } else if (grp === 'capital_in') {
        capitalIn += amt;
      } else if (grp === 'capital_out') {
        capitalOut += amt;
      } else if (grp === 'asset') {
        if (e.type === 'expense') assetOutflow += amt;
        else assetInflow += amt;
      }
    }

    const revenueRows = Array.from(revMap.entries())
      .map(([name, val]) => ({ name, amount: roundMoney(val.amount), count: val.count }))
      .sort((a, b) => b.amount - a.amount);

    const expenseRows = Array.from(expMap.entries())
      .map(([name, val]) => ({ name, amount: roundMoney(val.amount), count: val.count }))
      .sort((a, b) => b.amount - a.amount);

    totalRevenue = roundMoney(totalRevenue);
    totalExpense = roundMoney(totalExpense);
    capitalIn = roundMoney(capitalIn);
    capitalOut = roundMoney(capitalOut);
    assetOutflow = roundMoney(assetOutflow);
    assetInflow = roundMoney(assetInflow);
    const netProfit = roundMoney(totalRevenue - totalExpense);
    const periodTitle =
      pnlPeriod === 'month'
        ? `${formatMonthLabel(selectedMonth)} (Monthly)`
        : pnlPeriod === 'year'
        ? `${selectedYear} 年度 (FY ${selectedYear})`
        : '全部累计期间 (All-Time Cumulative)';

    return {
      revenueRows,
      expenseRows,
      totalRevenue,
      totalExpense,
      netProfit,
      capitalIn,
      capitalOut,
      assetOutflow,
      assetInflow,
      periodTitle,
      entryCount: filtered.length,
    };
  }, [entries, pnlPeriod, selectedMonth, selectedYear]);

  // --- BALANCE SHEET COMPUTATION (STRICTLY BALANCED A = L + E) ---
  const bsData = useMemo(() => {
    const cutoffDate = bsCutoff === 'monthEnd' ? getMonthEndDate(selectedMonth) : todayStr;
    const eligible = entries.filter((e) => e.date <= cutoffDate);

    const cashByMethod: Record<AccountingPaymentMethod, number> = {
      cash: 0,
      bank: 0,
      ewallet: 0,
      card: 0,
    };
    const assetCategoryMap = new Map<string, number>();

    let totalRevenue = 0;
    let totalExpense = 0;
    let capitalIn = 0;
    let capitalOut = 0;

    for (const e of eligible) {
      const amt = Number.isFinite(Number(e.amount)) ? Number(e.amount) : 0;
      const grp = resolveAccountingGroup(e);
      const method: AccountingPaymentMethod =
        e.paymentMethod === 'bank' ||
        e.paymentMethod === 'ewallet' ||
        e.paymentMethod === 'card'
          ? e.paymentMethod
          : 'cash';
      if (e.type === 'income') {
        cashByMethod[method] += amt;
      } else {
        cashByMethod[method] -= amt;
      }

      if (grp === 'revenue') {
        totalRevenue += amt;
      } else if (grp === 'expense') {
        totalExpense += amt;
      } else if (grp === 'capital_in') {
        capitalIn += amt;
      } else if (grp === 'capital_out') {
        capitalOut += amt;
      } else if (grp === 'asset') {
        const cat = (e.category || '').trim() || '固定与办公资产';
        const delta = e.type === 'expense' ? amt : -amt;
        assetCategoryMap.set(cat, (assetCategoryMap.get(cat) || 0) + delta);
      }
    }

    cashByMethod.cash = roundMoney(cashByMethod.cash);
    cashByMethod.bank = roundMoney(cashByMethod.bank);
    cashByMethod.ewallet = roundMoney(cashByMethod.ewallet);
    cashByMethod.card = roundMoney(cashByMethod.card);

    const totalCash = roundMoney(
      cashByMethod.cash + cashByMethod.bank + cashByMethod.ewallet + cashByMethod.card
    );

    const allAssetValues = Array.from(assetCategoryMap.entries()).map(([name, rawVal]) => ({
      name,
      netValue: roundMoney(rawVal),
    }));

    const fixedAssetRows = allAssetValues
      .filter((r) => Math.abs(r.netValue) > 0.001)
      .sort((a, b) => b.netValue - a.netValue);

    const totalFixedAssets = roundMoney(
      allAssetValues.reduce((acc, r) => acc + r.netValue, 0)
    );
    const totalAssets = roundMoney(totalCash + totalFixedAssets);

    const totalLiabilities = 0;
    totalRevenue = roundMoney(totalRevenue);
    totalExpense = roundMoney(totalExpense);
    capitalIn = roundMoney(capitalIn);
    capitalOut = roundMoney(capitalOut);
    const retainedEarnings = roundMoney(totalRevenue - totalExpense);
    const totalEquity = roundMoney(capitalIn - capitalOut + retainedEarnings);
    const totalLiabilitiesAndEquity = roundMoney(totalLiabilities + totalEquity);
    const balanceDiff = roundMoney(totalAssets - totalLiabilitiesAndEquity);

    return {
      cutoffDate,
      cashByMethod,
      totalCash,
      fixedAssetRows,
      totalFixedAssets,
      totalAssets,
      totalLiabilities,
      capitalIn,
      capitalOut,
      retainedEarnings,
      totalEquity,
      totalLiabilitiesAndEquity,
      balanceDiff,
      txCount: eligible.length,
    };
  }, [entries, bsCutoff, selectedMonth, todayStr]);

  const exportFileBase = useMemo(() => {
    if (mode === 'receipt' && receiptEntry) {
      return receiptEntry.receiptNumber || `Receipt_${receiptEntry.date}`;
    }
    if (mode === 'pnl') {
      const suffix = pnlPeriod === 'month' ? selectedMonth : pnlPeriod === 'year' ? selectedYear : 'ALL';
      return `PNL_Profit_And_Loss_${suffix}`;
    }
    return `BS_Balance_Sheet_${bsData.cutoffDate}`;
  }, [mode, receiptEntry, pnlPeriod, selectedMonth, selectedYear, bsData.cutoffDate]);

  const handleExport = async (format: 'png' | 'pdf') => {
    if (!exportSheetRef.current) return;
    setIsExporting(true);
    try {
      const targetEl = exportSheetRef.current;
      const fullHeight = Math.max(A4_HEIGHT, targetEl.scrollHeight);
      const canvas = await html2canvas(targetEl, {
        scale: 2,
        width: A4_WIDTH,
        height: fullHeight,
        windowWidth: A4_WIDTH,
        windowHeight: fullHeight,
        backgroundColor: '#ffffff',
        useCORS: true,
      });

      if (format === 'png') {
        const url = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = url;
        link.download = `${exportFileBase}_A4.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } else {
        const pdf = new jsPDF({
          orientation: 'portrait',
          unit: 'mm',
          format: 'a4',
        });
        const pageW = pdf.internal.pageSize.getWidth(); // 210mm
        const pageH = pdf.internal.pageSize.getHeight(); // 297mm

        // Exact 1:1 A4 page slicing when content height matches 1 A4 page or spans multiple A4 pages
        const pageCanvasH = Math.round((canvas.width * pageH) / pageW);
        let offsetY = 0;
        let pageIndex = 0;

        while (offsetY < canvas.height - 4) {
          const sliceH = Math.min(pageCanvasH, canvas.height - offsetY);
          const pageCanvas = document.createElement('canvas');
          pageCanvas.width = canvas.width;
          pageCanvas.height = pageCanvasH;
          const ctx = pageCanvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
            ctx.drawImage(
              canvas,
              0,
              offsetY,
              canvas.width,
              sliceH,
              0,
              0,
              canvas.width,
              sliceH
            );
            const pageData = pageCanvas.toDataURL('image/jpeg', 0.96);
            if (pageIndex > 0) pdf.addPage('a4', 'portrait');
            pdf.addImage(pageData, 'JPEG', 0, 0, pageW, pageH);
          }
          offsetY += pageCanvasH;
          pageIndex += 1;
        }

        pdf.save(`${exportFileBase}_A4.pdf`);
      }
    } catch (err) {
      console.error('A4 Export failed:', err);
    } finally {
      setIsExporting(false);
    }
  };

  const renderCompanyLetterhead = (
    accentBarClass: string,
    badgeText: string,
    badgeClass: string,
    zhTitle: string,
    metaLines: Array<{ label: string; value: string }>
  ) => (
    <>
      <div className={`h-3 w-full ${accentBarClass}`} />
      <div className="px-12 pt-10 pb-6 border-b-2 border-slate-200 flex items-start justify-between gap-8">
        <div className="flex items-start gap-4 max-w-[430px]">
          {reportLogo && (
            <img
              src={reportLogo}
              alt="Company Logo"
              className="w-16 h-16 object-contain rounded-lg border border-slate-200 p-1.5 bg-white shrink-0"
            />
          )}
          <div className="flex flex-col gap-1">
            <div className="text-[22px] font-black tracking-tight text-slate-900 leading-tight">
              {displayCompanyName}
            </div>
            {companyInfo?.ssm?.trim() && (
              <div className="text-xs font-mono font-semibold text-slate-600">
                SSM Reg. No: {companyInfo.ssm.trim()}
              </div>
            )}
            {companyInfo?.address?.trim() && (
              <div className="text-xs text-slate-600 whitespace-pre-line leading-relaxed">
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

        <div className="text-right flex flex-col items-end gap-1 shrink-0">
          <span className={`text-[11px] font-black tracking-[0.18em] uppercase px-3 py-1 rounded border ${badgeClass}`}>
            {badgeText}
          </span>
          <div className="text-xl font-black text-slate-900 tracking-wide mt-1">
            {zhTitle}
          </div>
          <div className="flex flex-col items-end gap-0.5 mt-1">
            {metaLines.map((m) => (
              <div key={m.label} className="text-xs text-slate-600">
                <span className="text-slate-400 mr-1.5">{m.label}:</span>
                <span className="font-mono font-bold text-slate-800">{m.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );

  const renderA4DocumentContent = () => {
    // 1. RECEIPT A4 SHEET
    if (mode === 'receipt' && receiptEntry) {
      const paymentInfo = PAYMENT_LABEL_MAP[receiptEntry.paymentMethod] || PAYMENT_LABEL_MAP.cash;
      const grp = resolveAccountingGroup(receiptEntry);
      return (
        <div
          className="bg-white text-slate-900 flex flex-col justify-between box-border"
          style={{ width: `${A4_WIDTH}px`, minHeight: `${A4_HEIGHT}px` }}
        >
          <div>
            {renderCompanyLetterhead(
              'bg-gradient-to-r from-amber-700 via-amber-500 to-yellow-500',
              'OFFICIAL RECEIPT',
              'text-amber-800 bg-amber-50 border-amber-200',
              '正式收据',
              [
                {
                  label: 'Receipt No',
                  value: receiptEntry.receiptNumber || `REC-${receiptEntry.date.replace(/-/g, '')}`,
                },
                { label: 'Date 开单日期', value: formatDateDMY(receiptEntry.date) },
              ]
            )}

            <div className="px-12 py-8 flex flex-col gap-7">
              {/* Client & Payment Metadata */}
              <div className="grid grid-cols-2 gap-6 bg-slate-50 border border-slate-200 rounded-xl p-6">
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Received From / 付款客户
                  </span>
                  <span className="text-lg font-black text-slate-900">
                    {receiptEntry.clientName || '尊贵客户 · Valued Customer'}
                  </span>
                  {receiptEntry.clientPhone && (
                    <span className="text-xs font-mono text-slate-600">
                      Tel: {receiptEntry.clientPhone}
                    </span>
                  )}
                </div>

                <div className="flex flex-col items-end text-right gap-1.5">
                  <div className="text-xs text-slate-600">
                    <span className="text-slate-400 mr-2">付款方式 Method:</span>
                    <span className="font-bold text-slate-900">
                      {paymentInfo.zh} ({paymentInfo.en})
                    </span>
                  </div>
                  <div className="text-xs text-slate-600">
                    <span className="text-slate-400 mr-2">账目归类 Account:</span>
                    <span className="font-semibold text-slate-800">{getGroupLabelZh(grp)}</span>
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-xs mt-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>PAID · 已收款</span>
                  </div>
                </div>
              </div>

              {/* Main Itemized Table */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-slate-900 text-white text-xs">
                      <th className="py-3.5 px-4 text-left font-bold w-14">No.</th>
                      <th className="py-3.5 px-4 text-left font-bold">项目分类与说明 / Description</th>
                      <th className="py-3.5 px-4 text-left font-bold w-32">账目分类 / Group</th>
                      <th className="py-3.5 px-4 text-right font-bold w-40">金额 / Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-t border-slate-200">
                      <td className="py-6 px-4 font-mono text-slate-500 align-top">01</td>
                      <td className="py-6 px-4 align-top">
                        <div className="font-bold text-slate-900 text-base">
                          {receiptEntry.category}
                        </div>
                        {receiptEntry.note && (
                          <div className="text-xs text-slate-600 mt-2 leading-relaxed whitespace-pre-line">
                            {receiptEntry.note}
                          </div>
                        )}
                      </td>
                      <td className="py-6 px-4 text-xs text-slate-600 align-top">
                        {getGroupLabelZh(grp)}
                      </td>
                      <td className="py-6 px-4 text-right font-mono font-bold text-slate-900 text-base align-top whitespace-nowrap">
                        {formatAccountingRM(receiptEntry.amount)}
                      </td>
                    </tr>
                    {/* Clean A4 Receipt Spacer Lines */}
                    <tr className="border-t border-slate-100">
                      <td colSpan={4} className="py-12 px-4 text-center text-[11px] text-slate-300 tracking-widest">
                        — END OF ITEMS / 以上为本次收款明细 —
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Total Summary Box */}
              <div className="flex items-end justify-between gap-8 pt-2">
                <div className="text-xs text-slate-500 leading-relaxed max-w-sm">
                  <div className="font-bold text-slate-700 mb-1">Notes / 备注说明</div>
                  感谢您的信任与支持。若有任何疑问，请联系本公司财务核对收据编号。
                  <br />
                  Thank you for your patronage. Please quote the receipt number for any enquiries.
                </div>

                <div className="bg-amber-50/80 border-2 border-amber-300 rounded-xl px-7 py-5 min-w-[260px] flex flex-col gap-1.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                    Total Paid · 实收总额
                  </span>
                  <span className="text-3xl font-black font-mono text-slate-950 whitespace-nowrap">
                    {formatAccountingRM(receiptEntry.amount)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom A4 Footer with Signatures */}
          <div className="px-12 pb-12 pt-8 mt-auto">
            <div className="grid grid-cols-2 gap-16 pb-8">
              <div className="border-t border-slate-300 pt-2 text-xs text-slate-500">
                Received By / 经手人签章
              </div>
              <div className="border-t border-slate-300 pt-2 text-xs text-slate-500 text-right">
                Authorized Chop & Signature / 公司印鉴
              </div>
            </div>
            <div className="border-t border-slate-200 pt-4 flex items-end justify-between text-[11px] text-slate-400">
              <div>
                此收据由电脑系统生成，经核对无误即具效力 · Computer-generated official receipt (A4).
              </div>
              <div className="font-semibold text-slate-600">{displayCompanyName}</div>
            </div>
          </div>
        </div>
      );
    }

    // 2. PROFIT AND LOSS (PNL) A4 SHEET
    if (mode === 'pnl') {
      return (
        <div
          className="bg-white text-slate-900 flex flex-col justify-between box-border"
          style={{ width: `${A4_WIDTH}px`, minHeight: `${A4_HEIGHT}px` }}
        >
          <div>
            {renderCompanyLetterhead(
              'bg-gradient-to-r from-emerald-800 via-emerald-600 to-teal-500',
              'STATEMENT OF PROFIT OR LOSS',
              'text-emerald-800 bg-emerald-50 border-emerald-200',
              '损益表 (PNL)',
              [
                { label: 'Period 会计期间', value: pnlData.periodTitle },
                { label: 'Currency 币别', value: 'MYR (RM)' },
                { label: 'Generated 生成日期', value: formatDateDMY(todayStr) },
              ]
            )}

            <div className="px-12 py-7 flex flex-col gap-6">
              {/* Executive KPI Strip */}
              <div className="grid grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[11px] font-bold text-slate-500">Total Revenue / 营业收入</span>
                  <span className="text-base font-black font-mono text-emerald-700">
                    {formatAccountingRM(pnlData.totalRevenue)}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[11px] font-bold text-slate-500">Total Expenses / 营业开销</span>
                  <span className="text-base font-black font-mono text-rose-700">
                    {formatAccountingRM(pnlData.totalExpense)}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[11px] font-bold text-slate-500">Net Profit / 净利润</span>
                  <span
                    className={`text-base font-black font-mono ${
                      pnlData.netProfit >= 0 ? 'text-slate-900' : 'text-rose-700'
                    }`}
                  >
                    {formatAccountingRM(pnlData.netProfit)}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5 text-right">
                  <span className="text-[11px] font-bold text-slate-500">Net Margin / 净利率</span>
                  <span className="text-base font-black font-mono text-slate-900">
                    {pnlData.totalRevenue > 0
                      ? `${((pnlData.netProfit / pnlData.totalRevenue) * 100).toFixed(1)}%`
                      : '—'}
                  </span>
                </div>
              </div>

              {/* Section 1: Revenue */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between border-b-2 border-slate-800 pb-1.5">
                  <span className="text-xs font-black tracking-wider uppercase text-slate-900">
                    1. Revenue / 营业收入
                  </span>
                  <span className="text-xs font-mono text-slate-500">MYR (RM)</span>
                </div>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 text-left font-bold">Account / 收入项目</th>
                      <th className="py-2 text-right font-bold w-20">笔数</th>
                      <th className="py-2 text-right font-bold w-24">占比</th>
                      <th className="py-2 text-right font-bold w-40">Amount (RM)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pnlData.revenueRows.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-4 text-center text-slate-400 italic">
                          本期暂无营业收入记录 · No operating revenue recorded
                        </td>
                      </tr>
                    ) : (
                      pnlData.revenueRows.map((row) => (
                        <tr key={row.name} className="border-b border-slate-100">
                          <td className="py-2.5 text-slate-800 font-medium">{row.name}</td>
                          <td className="py-2.5 text-right font-mono text-slate-500">{row.count}</td>
                          <td className="py-2.5 text-right font-mono text-slate-500">
                            {formatPct(row.amount, pnlData.totalRevenue)}
                          </td>
                          <td className="py-2.5 text-right font-mono font-semibold text-slate-900">
                            {formatAccountingRM(row.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                    <tr className="border-t-2 border-slate-300 bg-emerald-50/50 font-black">
                      <td colSpan={3} className="py-3 px-2 text-slate-900">
                        Total Revenue / 营业总收入
                      </td>
                      <td className="py-3 px-2 text-right font-mono text-emerald-800 text-sm">
                        {formatAccountingRM(pnlData.totalRevenue)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Section 2: Operating Expenses */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between border-b-2 border-slate-800 pb-1.5">
                  <span className="text-xs font-black tracking-wider uppercase text-slate-900">
                    2. Less: Operating Expenses / 减：营业开销与费用
                  </span>
                  <span className="text-xs font-mono text-slate-500">MYR (RM)</span>
                </div>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 text-left font-bold">Expense Category / 开销项目</th>
                      <th className="py-2 text-right font-bold w-20">笔数</th>
                      <th className="py-2 text-right font-bold w-24">占营收比</th>
                      <th className="py-2 text-right font-bold w-40">Amount (RM)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pnlData.expenseRows.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-4 text-center text-slate-400 italic">
                          本期暂无营业开销记录 · No operating expenses recorded
                        </td>
                      </tr>
                    ) : (
                      pnlData.expenseRows.map((row) => (
                        <tr key={row.name} className="border-b border-slate-100">
                          <td className="py-2.5 text-slate-800 font-medium">{row.name}</td>
                          <td className="py-2.5 text-right font-mono text-slate-500">{row.count}</td>
                          <td className="py-2.5 text-right font-mono text-slate-500">
                            {formatPct(row.amount, pnlData.totalRevenue)}
                          </td>
                          <td className="py-2.5 text-right font-mono font-semibold text-slate-900">
                            {formatAccountingRM(row.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                    <tr className="border-t-2 border-slate-300 bg-rose-50/50 font-black">
                      <td colSpan={3} className="py-3 px-2 text-slate-900">
                        Total Operating Expenses / 营业总开销
                      </td>
                      <td className="py-3 px-2 text-right font-mono text-rose-800 text-sm">
                        {pnlData.totalExpense > 0
                          ? `(${formatAccountingRM(pnlData.totalExpense)})`
                          : formatAccountingRM(0)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Section 3: Net Profit Double-Underlined Bottom Line */}
              <div className="border-y-2 border-slate-900 bg-slate-50 px-4 py-4 flex items-center justify-between">
                <div>
                  <div className="text-sm font-black text-slate-900">
                    NET PROFIT / (LOSS) FOR THE PERIOD · 本期净利润 / (亏损)
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Operating Revenue minus Operating Expenses (Cash-Basis Ledger · 现金收付制损益)
                  </div>
                </div>
                <div
                  className={`text-2xl font-black font-mono border-b-4 border-double border-slate-900 pb-0.5 ${
                    pnlData.netProfit >= 0 ? 'text-emerald-800' : 'text-rose-700'
                  }`}
                >
                  {formatAccountingRM(pnlData.netProfit)}
                </div>
              </div>

              {/* Capital & Asset Reconciliation Note for Accountant */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-[11px] text-slate-600 flex flex-col gap-1.5">
                <div className="font-bold text-slate-800">
                  Accounting Reconciliation Notes / 会计调节说明 (Non-PNL Capital & Asset Items)
                </div>
                <div className="grid grid-cols-3 gap-3 pt-1 font-mono">
                  <div>
                    本金投入 Capital In: <span className="font-bold text-slate-900">{formatAccountingRM(pnlData.capitalIn)}</span>
                  </div>
                  <div>
                    本金提款 Drawings: <span className="font-bold text-slate-900">{formatAccountingRM(pnlData.capitalOut)}</span>
                  </div>
                  <div>
                    资产净购置 Asset Net: <span className="font-bold text-slate-900">{formatAccountingRM(pnlData.assetOutflow - pnlData.assetInflow)}</span>
                  </div>
                </div>
                <div className="text-slate-500">
                  注：以上「本金投入」「本金提款」及「资产」属于资产负债表 (Balance Sheet) 权益及资产科目，依会计准则不计入损益表 (PNL)。
                </div>
              </div>
            </div>
          </div>

          {/* A4 Footer */}
          <div className="px-12 pb-10 pt-6 mt-auto">
            <div className="grid grid-cols-2 gap-16 pb-6">
              <div className="border-t border-slate-300 pt-2 text-xs text-slate-500">
                Prepared By / 财务制表
              </div>
              <div className="border-t border-slate-300 pt-2 text-xs text-slate-500 text-right">
                Reviewed & Approved By / 审核批准
              </div>
            </div>
            <div className="border-t border-slate-200 pt-3 flex items-center justify-between text-[10px] text-slate-400">
              <span>Statement of Profit or Loss · A4 Standard Format · {pnlData.entryCount} transactions analyzed</span>
              <span className="font-semibold text-slate-600">{displayCompanyName}</span>
            </div>
          </div>
        </div>
      );
    }

    // 3. BALANCE SHEET (BS) A4 SHEET
    return (
      <div
        className="bg-white text-slate-900 flex flex-col justify-between box-border"
        style={{ width: `${A4_WIDTH}px`, minHeight: `${A4_HEIGHT}px` }}
      >
        <div>
          {renderCompanyLetterhead(
            'bg-gradient-to-r from-indigo-900 via-slate-800 to-indigo-700',
            'STATEMENT OF FINANCIAL POSITION',
            'text-indigo-800 bg-indigo-50 border-indigo-200',
            '资产负债表 (BS)',
            [
              { label: 'As At 截至日期', value: formatDateDMY(bsData.cutoffDate) },
              { label: 'Currency 币别', value: 'MYR (RM)' },
              { label: 'Status 平衡校验', value: bsData.balanceDiff === 0 ? 'BALANCED · 平衡' : 'CHECK' },
            ]
          )}

          <div className="px-12 py-7 flex flex-col gap-6">
            {/* ASSETS SECTION */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between border-b-2 border-slate-900 pb-1.5">
                <span className="text-xs font-black tracking-wider uppercase text-slate-900">
                  A. ASSETS / 资产
                </span>
                <span className="text-xs font-mono text-slate-500">MYR (RM)</span>
              </div>

              <table className="w-full text-xs border-collapse">
                <tbody>
                  {/* Current Assets */}
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <td colSpan={2} className="py-2 px-2 font-bold text-slate-800">
                      1. Current Assets — Cash & Bank Equivalents / 流动资产（现金及银行结余）
                    </td>
                  </tr>
                  <tr className="border-b border-slate-100">
                    <td className="py-2 pl-6 pr-2 text-slate-700">Cash on Hand / 库存现金</td>
                    <td className="py-2 px-2 text-right font-mono font-semibold text-slate-900 w-44">
                      {formatAccountingRM(bsData.cashByMethod.cash)}
                    </td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <td className="py-2 pl-6 pr-2 text-slate-700">Bank Accounts / 银行转账账户</td>
                    <td className="py-2 px-2 text-right font-mono font-semibold text-slate-900">
                      {formatAccountingRM(bsData.cashByMethod.bank)}
                    </td>
                  </tr>
                  {Math.abs(bsData.cashByMethod.ewallet) > 0.001 && (
                    <tr className="border-b border-slate-100">
                      <td className="py-2 pl-6 pr-2 text-slate-700">E-Wallet Balance / 电子钱包余额</td>
                      <td className="py-2 px-2 text-right font-mono font-semibold text-slate-900">
                        {formatAccountingRM(bsData.cashByMethod.ewallet)}
                      </td>
                    </tr>
                  )}
                  {Math.abs(bsData.cashByMethod.card) > 0.001 && (
                    <tr className="border-b border-slate-200">
                      <td className="py-2 pl-6 pr-2 text-slate-700">Card Terminal Settlement / 刷卡商户款项</td>
                      <td className="py-2 px-2 text-right font-mono font-semibold text-slate-900">
                        {formatAccountingRM(bsData.cashByMethod.card)}
                      </td>
                    </tr>
                  )}
                  <tr className="border-b border-slate-300 bg-slate-50/70 font-bold">
                    <td className="py-2.5 px-2 text-slate-800">Total Current Assets / 流动资产小计</td>
                    <td className="py-2.5 px-2 text-right font-mono text-slate-900">
                      {formatAccountingRM(bsData.totalCash)}
                    </td>
                  </tr>

                  {/* Non-Current Assets */}
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <td colSpan={2} className="py-2 px-2 font-bold text-slate-800 pt-3">
                      2. Non-Current & Fixed Assets / 非流动与固定资产
                    </td>
                  </tr>
                  {bsData.fixedAssetRows.length === 0 ? (
                    <tr className="border-b border-slate-200">
                      <td className="py-2.5 pl-6 pr-2 text-slate-400 italic">
                        Fixed & Other Assets / 固定资产与设备（暂无）
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-500">RM 0.00</td>
                    </tr>
                  ) : (
                    bsData.fixedAssetRows.map((row) => (
                      <tr key={row.name} className="border-b border-slate-100">
                        <td className="py-2 pl-6 pr-2 text-slate-700">{row.name}</td>
                        <td className="py-2 px-2 text-right font-mono font-semibold text-slate-900">
                          {formatAccountingRM(row.netValue)}
                        </td>
                      </tr>
                    ))
                  )}
                  <tr className="border-b border-slate-300 bg-slate-50/70 font-bold">
                    <td className="py-2.5 px-2 text-slate-800">Total Non-Current Assets / 非流动资产小计</td>
                    <td className="py-2.5 px-2 text-right font-mono text-slate-900">
                      {formatAccountingRM(bsData.totalFixedAssets)}
                    </td>
                  </tr>

                  {/* TOTAL ASSETS */}
                  <tr className="border-t-2 border-b-2 border-slate-900 bg-indigo-50/60 font-black">
                    <td className="py-3 px-2 text-sm text-slate-950">
                      TOTAL ASSETS / 资产总计
                    </td>
                    <td className="py-3 px-2 text-right font-mono text-base text-indigo-900">
                      <span className="border-b-4 border-double border-indigo-900 pb-0.5">
                        {formatAccountingRM(bsData.totalAssets)}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* LIABILITIES & EQUITY SECTION */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between border-b-2 border-slate-900 pb-1.5">
                <span className="text-xs font-black tracking-wider uppercase text-slate-900">
                  B. LIABILITIES & OWNER&apos;S EQUITY / 负债及所有者权益
                </span>
                <span className="text-xs font-mono text-slate-500">MYR (RM)</span>
              </div>

              <table className="w-full text-xs border-collapse">
                <tbody>
                  {/* Liabilities */}
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <td colSpan={2} className="py-2 px-2 font-bold text-slate-800">
                      1. Liabilities / 负债
                    </td>
                  </tr>
                  <tr className="border-b border-slate-100">
                    <td className="py-2 pl-6 pr-2 text-slate-700">Current Liabilities / 流动负债（应付账款）</td>
                    <td className="py-2 px-2 text-right font-mono text-slate-700 w-44">RM 0.00</td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <td className="py-2 pl-6 pr-2 text-slate-700">Non-Current Liabilities / 非流动负债（长期借款）</td>
                    <td className="py-2 px-2 text-right font-mono text-slate-700">RM 0.00</td>
                  </tr>
                  <tr className="border-b border-slate-300 bg-slate-50/70 font-bold">
                    <td className="py-2.5 px-2 text-slate-800">Total Liabilities / 负债合计</td>
                    <td className="py-2.5 px-2 text-right font-mono text-slate-900">RM 0.00</td>
                  </tr>

                  {/* Owner's Equity */}
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <td colSpan={2} className="py-2 px-2 font-bold text-slate-800 pt-3">
                      2. Owner&apos;s Equity / 所有者权益
                    </td>
                  </tr>
                  <tr className="border-b border-slate-100">
                    <td className="py-2 pl-6 pr-2 text-slate-700">Owner&apos;s Capital Contribution / 本金投入（实收资本）</td>
                    <td className="py-2 px-2 text-right font-mono font-semibold text-emerald-700">
                      {formatAccountingRM(bsData.capitalIn)}
                    </td>
                  </tr>
                  <tr className="border-b border-slate-100">
                    <td className="py-2 pl-6 pr-2 text-slate-700">Less: Owner&apos;s Drawings / 减：本金提款（老板提款）</td>
                    <td className="py-2 px-2 text-right font-mono font-semibold text-rose-700">
                      {formatAccountingRM(-bsData.capitalOut)}
                    </td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <td className="py-2 pl-6 pr-2 text-slate-700">Retained Earnings / 未分配利润（累计净损益）</td>
                    <td className="py-2 px-2 text-right font-mono font-semibold text-slate-900">
                      {formatAccountingRM(bsData.retainedEarnings)}
                    </td>
                  </tr>
                  <tr className="border-b border-slate-300 bg-slate-50/70 font-bold">
                    <td className="py-2.5 px-2 text-slate-800">Total Owner&apos;s Equity / 所有者权益合计</td>
                    <td className="py-2.5 px-2 text-right font-mono text-slate-900">
                      {formatAccountingRM(bsData.totalEquity)}
                    </td>
                  </tr>

                  {/* TOTAL LIABILITIES & EQUITY */}
                  <tr className="border-t-2 border-b-2 border-slate-900 bg-indigo-50/60 font-black">
                    <td className="py-3 px-2 text-sm text-slate-950">
                      TOTAL LIABILITIES &amp; EQUITY / 负债与权益总计
                    </td>
                    <td className="py-3 px-2 text-right font-mono text-base text-indigo-900">
                      <span className="border-b-4 border-double border-indigo-900 pb-0.5">
                        {formatAccountingRM(bsData.totalLiabilitiesAndEquity)}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Balance Equation Verification Box */}
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-4 py-3 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 font-bold text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>会计恒等式校验：Assets = Liabilities + Owner&apos;s Equity（资产 = 负债 + 所有者权益）</span>
              </div>
              <span className="font-mono font-black text-emerald-800">
                差额: {formatAccountingRM(bsData.balanceDiff)}
              </span>
            </div>
          </div>
        </div>

        {/* A4 Footer */}
        <div className="px-12 pb-10 pt-6 mt-auto">
          <div className="grid grid-cols-2 gap-16 pb-6">
            <div className="border-t border-slate-300 pt-2 text-xs text-slate-500">
              Prepared By / 财务制表
            </div>
            <div className="border-t border-slate-300 pt-2 text-xs text-slate-500 text-right">
              Director / Owner Approval / 东主核签
            </div>
          </div>
          <div className="border-t border-slate-200 pt-3 flex items-center justify-between text-[10px] text-slate-400">
            <span>Statement of Financial Position · A4 Standard Format · {bsData.txCount} cumulative entries</span>
            <span className="font-semibold text-slate-600">{displayCompanyName}</span>
          </div>
        </div>
      </div>
    );
  };

  const modalMeta =
    mode === 'receipt'
      ? { icon: <Receipt className="w-4 h-4 text-gold shrink-0" />, title: receiptEntry?.receiptNumber || 'A4 正式收据' }
      : mode === 'pnl'
      ? { icon: <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />, title: 'A4 损益表 · Profit & Loss (PNL)' }
      : { icon: <Scale className="w-4 h-4 text-indigo-400 shrink-0" />, title: 'A4 资产负债表 · Balance Sheet (BS)' };

  return (
    <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[120] flex items-center justify-center p-2 sm:p-4">
      <div className="bg-zinc-950 border border-zinc-800 w-full max-w-4xl rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[94vh]">
        {/* Top Modal Action Bar */}
        <div className="px-4 py-3 border-b border-zinc-800 bg-zinc-900/85 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {modalMeta.icon}
            <span className="text-xs sm:text-sm font-bold text-white whitespace-nowrap truncate">
              {modalMeta.title}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleExport('png')}
              className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5 text-gold" />}
              <span>存图 A4</span>
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleExport('pdf')}
              className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-zinc-950 text-xs font-black flex items-center gap-1 whitespace-nowrap cursor-pointer shadow-md disabled:opacity-50"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>PDF (A4)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl bg-zinc-800 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Period / Cutoff Switcher for PNL and BS */}
        {mode === 'pnl' && (
          <div className="px-4 py-2 bg-zinc-900/50 border-b border-zinc-800/80 flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] font-semibold text-zinc-400">报表期间：</span>
            <div className="flex items-center gap-1 bg-zinc-950 border border-zinc-800 p-1 rounded-xl">
              {(
                [
                  ['month', formatMonthLabel(selectedMonth)],
                  ['year', `${selectedYear} 年度`],
                  ['all', '全部累计'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setPnlPeriod(val)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    pnlPeriod === val
                      ? 'bg-emerald-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {mode === 'bs' && (
          <div className="px-4 py-2 bg-zinc-900/50 border-b border-zinc-800/80 flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] font-semibold text-zinc-400">截至日期：</span>
            <div className="flex items-center gap-1 bg-zinc-950 border border-zinc-800 p-1 rounded-xl">
              {(
                [
                  ['today', `截至今日 (${formatDateDMY(todayStr)})`],
                  ['monthEnd', `截至 ${formatMonthLabel(selectedMonth)} 月底`],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setBsCutoff(val)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    bsCutoff === val
                      ? 'bg-indigo-400 text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {!hasCompanyDetails && onNavigateToSettings && (
          <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 flex items-center justify-between gap-2 text-xs">
            <span className="text-amber-300">尚未填写公司名 / SSM / 地址，文件抬头将使用个人名称</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigateToSettings();
              }}
              className="text-gold font-bold underline whitespace-nowrap cursor-pointer"
            >
              去设置
            </button>
          </div>
        )}

        {/* Responsive Scaled A4 Preview Viewport */}
        <div
          ref={previewViewportRef}
          className="p-3 sm:p-5 overflow-y-auto bg-zinc-900 flex justify-center"
        >
          <div
            style={{
              width: `${A4_WIDTH * previewScale}px`,
              height: `${sheetPixelHeight * previewScale}px`,
            }}
            className="relative shrink-0 shadow-2xl rounded-sm overflow-hidden border border-zinc-700/60"
          >
            <div
              style={{
                width: `${A4_WIDTH}px`,
                transform: `scale(${previewScale})`,
                transformOrigin: 'top left',
              }}
            >
              {renderA4DocumentContent()}
            </div>
          </div>
        </div>
      </div>

      {/* Off-screen unscaled 1:1 794x1123 A4 export sheet for pristine PNG & PDF generation */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-12000px',
          top: 0,
          width: `${A4_WIDTH}px`,
          pointerEvents: 'none',
          zIndex: -1,
        }}
      >
        <div ref={exportSheetRef}>{renderA4DocumentContent()}</div>
      </div>
    </div>
  );
}
