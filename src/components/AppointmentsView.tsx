import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Calendar as CalendarIcon,
  Clock,
  Phone,
  Plus,
  Search,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Trash2,
  CheckCircle2,
  Clock4,
  Menu,
  Sparkles,
  FileText,
  X,
  CalendarDays,
  Check,
} from 'lucide-react';
import type { AppointmentItem, AppointmentStatus, SavedClient, AppLanguage, CaseItem } from '../types';
import { buildWhatsAppUrl } from '../utils/phoneUtils';
import LanguageToggle from './LanguageToggle';

interface AppointmentsViewProps {
  appointments: AppointmentItem[];
  savedClients: SavedClient[];
  onSaveAppointment: (appointment: AppointmentItem) => void;
  onDeleteAppointment: (id: string) => void;
  onOpenMenu: () => void;
  onInspectClientBazi?: (client: SavedClient) => void;
  lang?: AppLanguage;
  onToggleLang?: (lang: AppLanguage) => void;
  cases?: CaseItem[];
  onSaveCase?: (caseItem: CaseItem) => void;
  onNavigateToCases?: () => void;
}

function getTodayString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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

function getWeekdayLabel(dateStr: string, currentLang: AppLanguage = 'zh'): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return '';
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!y || !m || !d) return '';
  const dateObj = new Date(y, m - 1, d);
  if (isNaN(dateObj.getTime())) return '';
  const zhDays = ['日', '一', '二', '三', '四', '五', '六'];
  const enDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return currentLang === 'zh' ? `周${zhDays[dateObj.getDay()]}` : enDays[dateObj.getDay()];
}

export default function AppointmentsView({
  appointments,
  savedClients,
  onSaveAppointment,
  onDeleteAppointment,
  onOpenMenu,
  onInspectClientBazi,
  lang = 'zh',
  onToggleLang,
}: AppointmentsViewProps) {
  const todayStr = useMemo(() => getTodayString(), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [activeTab, setActiveTab] = useState<'selected' | 'pending' | 'all' | 'completed'>('selected');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [completedVisibleCount, setCompletedVisibleCount] = useState<number>(20);

  // Calendar year and month navigation
  const [currentCalYear, setCurrentCalYear] = useState<number>(() => new Date().getFullYear());
  const [currentCalMonth, setCurrentCalMonth] = useState<number>(() => new Date().getMonth()); // 0-11
  const dayStripRef = useRef<HTMLDivElement | null>(null);
  const dayBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Simplified form fields
  const [formClientName, setFormClientName] = useState('');
  const [formClientPhone, setFormClientPhone] = useState('');
  const [formClientId, setFormClientId] = useState<string>('');
  const [formDate, setFormDate] = useState(todayStr);
  const [formTime, setFormTime] = useState('14:00');
  const [formServiceText, setFormServiceText] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formStatus, setFormStatus] = useState<AppointmentStatus>('Pending');
  const [formError, setFormError] = useState<string | null>(null);

  // Days in currently viewed month (for horizontal scrollable strip)
  const monthDays = useMemo(() => {
    const daysInMonth = new Date(currentCalYear, currentCalMonth + 1, 0).getDate();
    const zhWeek = ['日', '一', '二', '三', '四', '五', '六'];
    const enWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const list: { dateStr: string; dayNum: number; weekday: string; isWeekend: boolean }[] = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(currentCalYear, currentCalMonth, d);
      const dow = dt.getDay();
      const dateStr = `${currentCalYear}-${String(currentCalMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      list.push({
        dateStr,
        dayNum: d,
        weekday: lang === 'zh' ? zhWeek[dow] : enWeek[dow],
        isWeekend: dow === 0 || dow === 6,
      });
    }
    return list;
  }, [currentCalYear, currentCalMonth, lang]);

  // Smoothly keep active date centered in the horizontal scroll strip
  useEffect(() => {
    const btn = dayBtnRefs.current[selectedDate];
    if (btn) {
      btn.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    } else if (dayStripRef.current) {
      dayStripRef.current.scrollTo({ left: 0, behavior: 'smooth' });
    }
  }, [selectedDate, currentCalYear, currentCalMonth]);

  // Month navigation handlers
  const handlePrevMonth = () => {
    if (currentCalMonth === 0) {
      setCurrentCalYear(y => y - 1);
      setCurrentCalMonth(11);
    } else {
      setCurrentCalMonth(m => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentCalMonth === 11) {
      setCurrentCalYear(y => y + 1);
      setCurrentCalMonth(0);
    } else {
      setCurrentCalMonth(m => m + 1);
    }
  };

  const handleJumpToToday = () => {
    const now = new Date();
    setCurrentCalYear(now.getFullYear());
    setCurrentCalMonth(now.getMonth());
    setSelectedDate(todayStr);
    setActiveTab('selected');
  };

  // Appointment counts grouped by date
  const appointmentsByDate = useMemo(() => {
    const map = new Map<string, AppointmentItem[]>();
    appointments.forEach(apt => {
      const existing = map.get(apt.date) || [];
      existing.push(apt);
      map.set(apt.date, existing);
    });
    return map;
  }, [appointments]);

  // Filtered appointments to display
  const displayedAppointments = useMemo(() => {
    let list = [...appointments];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(apt =>
        apt.clientName.toLowerCase().includes(q) ||
        (apt.clientPhone && apt.clientPhone.includes(q)) ||
        (apt.services && apt.services.some(s => s.toLowerCase().includes(q))) ||
        (apt.notes && apt.notes.toLowerCase().includes(q))
      );
    } else {
      if (activeTab === 'selected') {
        list = list.filter(apt => apt.date === selectedDate);
      } else if (activeTab === 'pending') {
        list = list.filter(apt => apt.status === 'Pending');
      } else if (activeTab === 'completed') {
        list = list.filter(apt => apt.status === 'Completed');
      }
    }

    const isCompletedHistoryMode = activeTab === 'completed' && !searchQuery.trim();

    list.sort((a, b) => {
      if (isCompletedHistoryMode) {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return (b.time || '').localeCompare(a.time || '');
      }
      if (a.date !== b.date) {
        return a.date.localeCompare(b.date);
      }
      return (a.time || '').localeCompare(b.time || '');
    });

    return list;
  }, [appointments, selectedDate, activeTab, searchQuery]);

  // Form open handlers
  const handleOpenCreateModal = (targetDate?: string) => {
    setEditingId(null);
    setFormClientName('');
    setFormClientPhone('');
    setFormClientId('');
    setFormDate(targetDate || selectedDate || todayStr);
    setFormTime('14:00');
    setFormServiceText('');
    setFormNotes('');
    setFormStatus('Pending');
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (apt: AppointmentItem) => {
    setEditingId(apt.id);
    setFormClientName(apt.clientName);
    setFormClientPhone(apt.clientPhone || '');
    setFormClientId(apt.clientId || '');
    setFormDate(apt.date);
    setFormTime(apt.time || '14:00');
    setFormServiceText((apt.services || []).map(s => s.replace(/^其他:\s*/, '')).join('、'));
    setFormNotes(apt.notes || '');
    setFormStatus(apt.status);
    setFormError(null);
    setIsModalOpen(true);
  };

  const handlePickExistingClient = (clientId: string) => {
    setFormClientId(clientId);
    if (!clientId) return;
    const client = savedClients.find(c => c.id === clientId);
    if (client) {
      setFormClientName(client.name);
      setFormClientPhone(client.phone || '');
    }
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formClientName.trim()) {
      setFormError(lang === 'zh' ? '请填姓名' : 'Enter name');
      return;
    }
    if (!formDate) {
      setFormError(lang === 'zh' ? '请选日期' : 'Select date');
      return;
    }

    const now = Date.now();
    const rawSvc = formServiceText.trim();
    const services = rawSvc
      ? rawSvc.split(/[、,，/]+/).map(s => s.trim()).filter(Boolean)
      : [lang === 'zh' ? '问事咨询' : 'Consultation'];

    const itemToSave: AppointmentItem = {
      id: editingId || `apt_${now}_${Math.random().toString(36).substring(2, 6)}`,
      clientName: formClientName.trim(),
      clientPhone: formClientPhone.trim() || undefined,
      clientId: formClientId || undefined,
      date: formDate,
      time: formTime.trim() || undefined,
      services,
      notes: formNotes.trim(),
      status: formStatus,
      createdAt: editingId ? (appointments.find(a => a.id === editingId)?.createdAt || now) : now,
      updatedAt: now,
    };

    onSaveAppointment(itemToSave);
    setIsModalOpen(false);
    setSelectedDate(formDate);
    const [fy, fm] = formDate.split('-').map(Number);
    if (fy && fm) {
      setCurrentCalYear(fy);
      setCurrentCalMonth(fm - 1);
    }
  };

  const handleQuickStatusChange = (apt: AppointmentItem, newStatus: AppointmentStatus) => {
    onSaveAppointment({
      ...apt,
      status: newStatus,
      updatedAt: Date.now()
    });
  };

  const selectedDateAppointmentsCount = (appointmentsByDate.get(selectedDate) || []).length;
  const pendingAppointmentsCount = appointments.filter(a => a.status === 'Pending').length;

  return (
    <div className="max-w-[760px] md:max-w-[1440px] w-full mx-auto flex flex-col gap-3.5 md:gap-4 relative pb-16">
      {/* HEADER BAR */}
      <header
        className="sticky top-0 lg:static z-50 -mx-4 sm:-mx-8 lg:mx-0 px-4 sm:px-8 lg:px-0 app-safe-header pb-2.5 bg-zinc-950/90 lg:bg-transparent backdrop-blur-md lg:backdrop-blur-none border-b border-zinc-800/80 flex items-center justify-between gap-2 shadow-lg lg:shadow-none"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMenu}
            className="lg:hidden w-10 h-10 rounded-xl flex items-center justify-center bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 transition-colors text-zinc-300 hover:text-white cursor-pointer active:scale-95 shrink-0"
            title="Menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-base sm:text-lg lg:text-xl font-bold text-white tracking-wide whitespace-nowrap">
              {lang === 'zh' ? '预约' : 'Bookings'}
            </h1>
            <span className="text-xs bg-gold/20 text-gold border border-gold/40 px-2 py-0.5 rounded-full font-bold shrink-0">
              {appointments.length}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onToggleLang && (
            <div className="lg:hidden">
              <LanguageToggle lang={lang} onToggle={onToggleLang} className="shrink-0" />
            </div>
          )}
          <button
            type="button"
            onClick={() => handleOpenCreateModal()}
            className="min-h-[38px] md:min-h-[42px] flex items-center gap-1.5 bg-gradient-to-r from-yellow-600 to-gold text-zinc-950 hover:brightness-110 px-3 py-1.5 md:px-4 md:py-2 rounded-xl font-black text-xs sm:text-sm transition-all shadow-md active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="whitespace-nowrap">{lang === 'zh' ? '新预约' : 'New'}</span>
          </button>
        </div>
      </header>

      {/* MODERN CRM 2-COLUMN WORKSPACE (Mobile: identical vertical stack; Desktop: 4-col sticky date rail + 8-col agenda) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 lg:gap-5 items-start">
        {/* 1. LEFT RAIL: COMPACT SCROLLABLE DATE BAR + MONTH LEFT/RIGHT CONTROLS */}
        <section className="lg:col-span-4 lg:sticky lg:top-20 bg-zinc-900/90 border border-zinc-800/90 rounded-2xl p-3 sm:p-3.5 shadow-xl flex flex-col gap-2">
          {/* Month Switcher (< 2026 年 12 月 >) + Today */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="w-9 h-9 md:w-10 md:h-10 flex items-center justify-center bg-zinc-950 border border-zinc-800 hover:bg-zinc-800 text-zinc-300 hover:text-white rounded-xl transition-colors cursor-pointer shrink-0"
              title="上个月"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm sm:text-base font-bold text-white whitespace-nowrap">
                {currentCalYear} {lang === 'zh' ? '年' : '/'} {currentCalMonth + 1} {lang === 'zh' ? '月' : ''}
              </span>
              <button
                type="button"
                onClick={handleJumpToToday}
                className="px-2.5 py-1 md:px-3 md:py-1.5 text-[11px] md:text-xs font-bold text-gold bg-gold/10 border border-gold/30 hover:bg-gold hover:text-zinc-950 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {lang === 'zh' ? '今天' : 'Today'}
              </button>
            </div>

            <button
              type="button"
              onClick={handleNextMonth}
              className="w-9 h-9 md:w-10 md:h-10 flex items-center justify-center bg-zinc-950 border border-zinc-800 hover:bg-zinc-800 text-zinc-300 hover:text-white rounded-xl transition-colors cursor-pointer shrink-0"
              title="下个月"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Horizontal Scrollable Day Strip */}
          <div
            ref={dayStripRef}
            className="flex items-stretch gap-1.5 overflow-x-auto pb-1 no-scrollbar scrollbar-none [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden snap-x"
          >
            {monthDays.map(cell => {
              const isSelected = cell.dateStr === selectedDate;
              const isToday = cell.dateStr === todayStr;
              const dayAppointments = appointmentsByDate.get(cell.dateStr) || [];
              const aptCount = dayAppointments.length;
              const hasPending = dayAppointments.some(a => a.status === 'Pending');

              return (
                <button
                  key={cell.dateStr}
                  ref={el => {
                    dayBtnRefs.current[cell.dateStr] = el;
                  }}
                  type="button"
                  onClick={() => {
                    setSelectedDate(cell.dateStr);
                    setActiveTab('selected');
                  }}
                  className={`shrink-0 w-[50px] sm:w-[54px] py-2 px-1 rounded-xl flex flex-col items-center justify-between gap-1 border transition-all snap-center cursor-pointer ${
                    isSelected
                      ? 'bg-gold/20 border-gold shadow-[0_0_12px_rgba(212,175,55,0.28)]'
                      : isToday
                      ? 'bg-zinc-800 border-zinc-600 hover:border-gold/50'
                      : 'bg-zinc-950/75 border-zinc-800/90 hover:bg-zinc-800/60 hover:border-zinc-700'
                  }`}
                >
                  <span
                    className={`text-[10px] font-bold leading-none ${
                      isSelected
                        ? 'text-gold'
                        : cell.isWeekend
                        ? 'text-amber-500/80'
                        : 'text-zinc-500'
                    }`}
                  >
                    {cell.weekday}
                  </span>

                  <span
                    className={`text-sm sm:text-base font-black leading-none tabular-nums ${
                      isSelected
                        ? 'text-gold'
                        : isToday
                        ? 'text-yellow-400'
                        : 'text-zinc-100'
                    }`}
                  >
                    {cell.dayNum}
                  </span>

                  {aptCount > 0 ? (
                    <span
                      className={`text-[10px] font-black px-1.5 py-0.2 rounded-full leading-tight tabular-nums ${
                        hasPending ? 'bg-gold text-zinc-950' : 'bg-emerald-500 text-zinc-950'
                      }`}
                    >
                      {aptCount}
                    </span>
                  ) : (
                    <span className="h-3.5" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Selected Date Summary + Quick Book */}
          <div className="pt-2 border-t border-zinc-800/70 flex items-center justify-between gap-2 text-xs md:text-sm">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-mono font-bold text-white whitespace-nowrap">
                {formatDateDMY(selectedDate)}
              </span>
              <span className="text-zinc-400 whitespace-nowrap">
                {getWeekdayLabel(selectedDate, lang)}
              </span>
              <span className="text-zinc-500 whitespace-nowrap">
                · {selectedDateAppointmentsCount} {lang === 'zh' ? '个' : ''}
              </span>
            </div>

            <button
              type="button"
              onClick={() => handleOpenCreateModal(selectedDate)}
              className="flex items-center gap-1 text-gold hover:text-yellow-300 font-bold text-xs md:text-sm md:px-3 md:py-1.5 md:rounded-xl md:bg-gold/10 md:border md:border-gold/30 md:hover:bg-gold md:hover:text-zinc-950 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0" />
              <span>{lang === 'zh' ? '加预约' : 'Book'}</span>
            </button>
          </div>

          {/* Desktop CRM Quick Summary */}
          <div className="hidden lg:grid grid-cols-2 gap-2.5 pt-2.5 border-t border-zinc-800/70">
            <div className="bg-zinc-950/70 border border-zinc-800/80 rounded-xl p-3 flex flex-col gap-0.5">
              <span className="text-xs text-zinc-400">{lang === 'zh' ? '待赴约' : 'Pending'}</span>
              <span className="text-xl font-black text-amber-400 tabular-nums">{pendingAppointmentsCount}</span>
            </div>
            <div className="bg-zinc-950/70 border border-zinc-800/80 rounded-xl p-3 flex flex-col gap-0.5">
              <span className="text-xs text-zinc-400">{lang === 'zh' ? '今日预约' : 'Today'}</span>
              <span className="text-xl font-black text-gold tabular-nums">{(appointmentsByDate.get(todayStr) || []).length}</span>
            </div>
          </div>
        </section>

        {/* 2. RIGHT WORKSPACE: TABS + SEARCH + APPOINTMENTS FEED */}
        <div className="lg:col-span-8 flex flex-col gap-3.5 min-w-0">
          {/* SEARCH & TABS ROW */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 md:gap-3">
            <div className="flex items-center gap-1 bg-zinc-900/90 border border-zinc-800 p-1 rounded-xl overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setActiveTab('selected')}
                className={`min-h-[36px] md:min-h-[40px] px-3 py-1.5 md:px-4 md:py-2 rounded-lg text-xs md:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${
                  activeTab === 'selected'
                    ? 'bg-gold text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {lang === 'zh' ? '当日' : 'Day'} ({selectedDateAppointmentsCount})
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('pending')}
                className={`min-h-[36px] md:min-h-[40px] px-3 py-1.5 md:px-4 md:py-2 rounded-lg text-xs md:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${
                  activeTab === 'pending'
                    ? 'bg-gold text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {lang === 'zh' ? '待赴约' : 'Pending'} ({pendingAppointmentsCount})
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className={`min-h-[36px] md:min-h-[40px] px-3 py-1.5 md:px-4 md:py-2 rounded-lg text-xs md:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${
                  activeTab === 'all'
                    ? 'bg-gold text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {lang === 'zh' ? '全部' : 'All'} ({appointments.length})
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('completed');
                  setCompletedVisibleCount(20);
                }}
                className={`min-h-[36px] md:min-h-[40px] px-3 py-1.5 md:px-4 md:py-2 rounded-lg text-xs md:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${
                  activeTab === 'completed'
                    ? 'bg-gold text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {lang === 'zh' ? '已完成' : 'Done'}
              </button>
            </div>

            <div className="relative flex-1 max-w-full sm:max-w-[240px] md:max-w-xs">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder={lang === 'zh' ? '搜姓名 / 电话 / 项目' : 'Search...'}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl pl-9 pr-8 py-2 md:py-2.5 text-xs md:text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-gold/60"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200 cursor-pointer p-1"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* APPOINTMENTS LIST */}
          <div className="flex flex-col gap-2">
            {displayedAppointments.length === 0 ? (
              <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-8 md:p-12 text-center flex flex-col items-center justify-center gap-3">
                <CalendarIcon className="w-9 h-9 text-zinc-600" />
                <div className="flex flex-col gap-1">
                  <h3 className="text-sm md:text-base font-bold text-zinc-300">
                    {searchQuery
                      ? (lang === 'zh' ? '无匹配预约' : 'No matches')
                      : activeTab === 'selected'
                      ? (lang === 'zh' ? `${formatDateDMY(selectedDate)} 暂无预约` : `No bookings on ${formatDateDMY(selectedDate)}`)
                      : (lang === 'zh' ? '暂无预约' : 'No bookings')}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => handleOpenCreateModal(selectedDate)}
                  className="mt-1 flex items-center gap-1.5 bg-zinc-800 hover:bg-zinc-700 text-gold border border-gold/30 px-3.5 py-1.5 md:px-5 md:py-2.5 rounded-xl text-xs md:text-sm font-bold transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 md:w-4 md:h-4" />
                  <span>{lang === 'zh' ? '新建预约' : 'New Booking'}</span>
                </button>
              </div>
            ) : activeTab === 'completed' && !searchQuery.trim() ? (
              /* COMPACT COMPLETED HISTORY LIST (20 PER PAGE + 查看更多) */
              <div className="flex flex-col gap-2.5">
                <div className="bg-zinc-900/75 border border-zinc-800 rounded-2xl divide-y divide-zinc-800/80 overflow-hidden">
                  {displayedAppointments.slice(0, completedVisibleCount).map(item => {
                    const isConfirmingDel = confirmDeleteId === item.id;
                    const serviceSummary = (item.services || []).join('、') || (lang === 'zh' ? '问事咨询' : 'Consultation');

                    return (
                      <div
                        key={item.id}
                        className="px-3.5 py-2.5 md:px-4 md:py-3 flex items-center justify-between gap-2.5 hover:bg-zinc-900 transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="text-xs sm:text-sm font-bold text-zinc-100 whitespace-nowrap shrink-0">
                            {item.clientName}
                          </span>
                          <span className="text-zinc-600 shrink-0">·</span>
                          <span className="text-xs sm:text-sm text-gold/90 truncate min-w-0">
                            {serviceSummary}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] sm:text-xs font-mono text-zinc-400 whitespace-nowrap">
                            {formatDateDMY(item.date)}{item.time ? ` ${item.time}` : ''}
                          </span>

                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleQuickStatusChange(item, 'Pending')}
                              className="p-1.5 text-zinc-500 hover:text-amber-400 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                              title={lang === 'zh' ? '恢复待赴约' : 'Mark Pending'}
                            >
                              <Clock4 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(item)}
                              className="p-1.5 text-zinc-500 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                              title="修改"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {isConfirmingDel ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteAppointment(item.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 py-0.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
                              >
                                删
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(item.id)}
                                className="p-1.5 text-zinc-500 hover:text-rose-400 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                                title="删除"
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

                {displayedAppointments.length > completedVisibleCount && (
                  <button
                    type="button"
                    onClick={() => setCompletedVisibleCount(c => c + 20)}
                    className="w-full py-2.5 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-gold/40 text-xs sm:text-sm font-bold text-gold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {lang === 'zh'
                      ? `查看更多 (${displayedAppointments.length - completedVisibleCount})`
                      : `View More (${displayedAppointments.length - completedVisibleCount})`}
                  </button>
                )}
              </div>
            ) : (
              /* COMPACT ACTIVE APPOINTMENT CARDS: 2+ VISIBLE AT A GLANCE */
              displayedAppointments.map(item => {
                const linkedClient = item.clientId ? savedClients.find(c => c.id === item.clientId) : undefined;
                const isToday = item.date === todayStr;
                const isConfirmingDel = confirmDeleteId === item.id;
                const serviceTitle = (item.services || []).join('、') || (lang === 'zh' ? '问事咨询' : 'Consultation');

                return (
                  <div
                    key={item.id}
                    className="bg-zinc-900/85 hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 rounded-2xl px-3.5 py-3 sm:px-4 sm:py-3.5 flex flex-col gap-2 transition-all shadow-sm"
                  >
                    {/* Row 1: Prominent 咨询项目 · 客户名字 | Status + Edit/Delete */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap min-w-0 flex-1">
                        <span className="text-base sm:text-lg font-black text-amber-300 tracking-wide leading-snug">
                          {serviceTitle}
                        </span>
                        <span className="text-amber-300/60 text-sm font-bold">·</span>
                        <span className="text-base sm:text-lg font-black text-amber-300 tracking-wide leading-snug truncate">
                          {item.clientName}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {item.status === 'Pending' ? (
                          <span className="text-[10px] bg-amber-500/15 text-amber-400 border border-amber-500/35 px-1.5 py-0.5 rounded-md font-bold whitespace-nowrap">
                            {lang === 'zh' ? '待赴约' : 'Pending'}
                          </span>
                        ) : item.status === 'Completed' ? (
                          <span className="text-[10px] bg-emerald-500/15 text-emerald-400 border border-emerald-500/35 px-1.5 py-0.5 rounded-md font-bold whitespace-nowrap">
                            {lang === 'zh' ? '已完成' : 'Done'}
                          </span>
                        ) : (
                          <span className="text-[10px] bg-zinc-800 text-zinc-400 border border-zinc-700 px-1.5 py-0.5 rounded-md font-bold whitespace-nowrap">
                            {lang === 'zh' ? '已取消' : 'Canceled'}
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(item)}
                          className="w-7 h-7 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                          title="修改"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>

                        {isConfirmingDel ? (
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteAppointment(item.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-0.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
                          >
                            删
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            className="w-7 h-7 flex items-center justify-center text-zinc-400 hover:text-rose-400 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                            title="删除"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Row 2: Prominent Date & Time + Smaller Phone + Optional Chart Button */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center flex-wrap gap-x-3 gap-y-1 min-w-0">
                        <span
                          className={`inline-flex items-center gap-1 text-xs sm:text-sm font-mono font-bold tabular-nums ${
                            isToday ? 'text-yellow-300' : 'text-zinc-100'
                          }`}
                        >
                          <CalendarDays className="w-3.5 h-3.5 text-gold shrink-0" />
                          <span>{formatDateDMY(item.date)}</span>
                          {isToday && (
                            <span className="text-[10px] font-black text-yellow-400">
                              ({lang === 'zh' ? '今天' : 'Today'})
                            </span>
                          )}
                        </span>

                        {item.time && (
                          <span className="inline-flex items-center gap-1 text-xs sm:text-sm font-mono font-bold text-zinc-100 tabular-nums">
                            <Clock className="w-3.5 h-3.5 text-gold shrink-0" />
                            <span>{item.time}</span>
                          </span>
                        )}

                        {item.clientPhone && (
                          <a
                            href={buildWhatsAppUrl(item.clientPhone, `您好 ${item.clientName}，关于您的预约安排：`)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-emerald-400 transition-colors underline-offset-2 hover:underline font-mono"
                            title="WhatsApp 联系客户"
                          >
                            <Phone className="w-3 h-3 text-emerald-400/80 shrink-0" />
                            <span>{item.clientPhone}</span>
                          </a>
                        )}
                      </div>

                      {linkedClient && onInspectClientBazi && (
                        <button
                          type="button"
                          onClick={() => onInspectClientBazi(linkedClient)}
                          className="flex items-center gap-1 text-[11px] sm:text-xs text-gold hover:text-zinc-950 bg-gold/10 hover:bg-gold border border-gold/30 px-2 py-0.5 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>{lang === 'zh' ? '看盘' : 'Chart'}</span>
                        </button>
                      )}
                    </div>

                    {/* Optional Compact Notes */}
                    {item.notes && (
                      <div className="bg-zinc-950/60 border border-zinc-800/70 rounded-lg px-2.5 py-1 text-[11px] sm:text-xs text-zinc-300 leading-snug line-clamp-2 break-words">
                        <span className="text-zinc-500 font-semibold mr-1">{lang === 'zh' ? '要求:' : 'Note:'}</span>
                        {item.notes}
                      </div>
                    )}

                    {/* Row 3: Slim Action Footer */}
                    <div className="pt-1.5 border-t border-zinc-800/60 flex items-center justify-between gap-2 text-xs">
                      <span className="text-[11px] text-zinc-500 font-medium whitespace-nowrap">
                        {lang === 'zh' ? '操作' : 'Action'}
                      </span>

                      <div className="flex items-center gap-1.5">
                        {item.status !== 'Completed' ? (
                          <button
                            type="button"
                            onClick={() => handleQuickStatusChange(item, 'Completed')}
                            className="flex items-center gap-1 text-xs font-bold bg-emerald-950/60 hover:bg-emerald-900/80 text-emerald-400 border border-emerald-700/50 px-2.5 py-1 rounded-lg transition-all cursor-pointer whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{lang === 'zh' ? '已完成' : 'Done'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleQuickStatusChange(item, 'Pending')}
                            className="flex items-center gap-1 text-xs font-semibold text-zinc-300 hover:text-white bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1 rounded-lg transition-all cursor-pointer whitespace-nowrap"
                          >
                            <Clock4 className="w-3.5 h-3.5" />
                            <span>{lang === 'zh' ? '待赴约' : 'Pending'}</span>
                          </button>
                        )}

                        {item.status !== 'Canceled' && (
                          <button
                            type="button"
                            onClick={() => handleQuickStatusChange(item, 'Canceled')}
                            className="text-xs text-zinc-400 hover:text-rose-400 hover:bg-zinc-800 px-2 py-1 rounded-lg transition-all cursor-pointer whitespace-nowrap"
                          >
                            {lang === 'zh' ? '取消' : 'Cancel'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* 4. COMPACT ONE-GLANCE APPOINTMENT MODAL (CREATE / EDIT) */}
      {isModalOpen && (
        <div
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[110] flex items-center justify-center p-3"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="bg-zinc-950 border border-zinc-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl flex flex-col"
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-zinc-800 bg-zinc-900/70 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-gold shrink-0" />
                <h2 className="text-sm font-bold text-white whitespace-nowrap">
                  {editingId
                    ? (lang === 'zh' ? '改预约' : 'Edit')
                    : (lang === 'zh' ? '新预约' : 'New Booking')}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-7 h-7 flex items-center justify-center bg-zinc-800 hover:bg-zinc-700 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Single-screen compact form */}
            <form onSubmit={handleSaveForm} className="flex flex-col">
              <div className="p-4 flex flex-col gap-3">
                {/* Optional quick client archive picker */}
                {savedClients.length > 0 && (
                  <div className="flex items-center gap-2">
                    <label className="text-[11px] font-bold text-zinc-400 whitespace-nowrap shrink-0">
                      {lang === 'zh' ? '选档案' : 'Client'}
                    </label>
                    <select
                      value={formClientId}
                      onChange={e => handlePickExistingClient(e.target.value)}
                      className="flex-1 min-w-0 bg-zinc-900 border border-zinc-800 rounded-xl px-2.5 py-2 text-xs text-zinc-200 focus:outline-none focus:border-gold cursor-pointer"
                    >
                      <option value="">{lang === 'zh' ? '手动填 / 选档案' : 'Manual / Select'}</option>
                      {savedClients.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name} {c.phone ? `(${c.phone})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Row 1: 姓名 & 电话/WhatsApp */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-bold text-zinc-400 whitespace-nowrap">
                      {lang === 'zh' ? '姓名 *' : 'Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={formClientName}
                      onChange={e => setFormClientName(e.target.value)}
                      placeholder={lang === 'zh' ? '客户姓名' : 'Name'}
                      className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-gold"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-bold text-zinc-400 whitespace-nowrap">
                      {lang === 'zh' ? '电话 / WhatsApp' : 'Phone / WA'}
                    </label>
                    <input
                      type="tel"
                      value={formClientPhone}
                      onChange={e => setFormClientPhone(e.target.value)}
                      placeholder="012-345 6789"
                      className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-gold"
                    />
                  </div>
                </div>

                {/* Row 2: 日期 & 时间 (no quick-time pills) */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-bold text-zinc-400 whitespace-nowrap">
                      {lang === 'zh' ? '日期 *' : 'Date *'}
                    </label>
                    <input
                      type="date"
                      required
                      value={formDate}
                      onChange={e => setFormDate(e.target.value)}
                      className="w-full px-2.5 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs font-mono text-white focus:outline-none focus:border-gold [color-scheme:dark]"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-bold text-zinc-400 whitespace-nowrap">
                      {lang === 'zh' ? '时间' : 'Time'}
                    </label>
                    <input
                      type="time"
                      value={formTime}
                      onChange={e => setFormTime(e.target.value)}
                      className="w-full px-2.5 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs font-mono text-white focus:outline-none focus:border-gold [color-scheme:dark]"
                    />
                  </div>
                </div>

                {/* Row 3: 咨询项目 (free text) */}
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold text-zinc-400 whitespace-nowrap">
                    {lang === 'zh' ? '咨询项目' : 'Service'}
                  </label>
                  <input
                    type="text"
                    value={formServiceText}
                    onChange={e => setFormServiceText(e.target.value)}
                    placeholder={lang === 'zh' ? '自填，如：问事 / 冲花凉 / 法事' : 'e.g. Consultation / Ritual'}
                    className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-gold"
                  />
                </div>

                {/* Row 4: 具体要求 */}
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold text-zinc-400 whitespace-nowrap">
                    {lang === 'zh' ? '具体要求' : 'Details'}
                  </label>
                  <textarea
                    rows={2}
                    value={formNotes}
                    onChange={e => setFormNotes(e.target.value)}
                    placeholder={lang === 'zh' ? '写具体要求与交代...' : 'Write requirements...'}
                    className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-gold resize-none leading-relaxed"
                  />
                </div>

                {/* Row 5: 状态 (only when editing) */}
                {editingId && (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[11px] font-bold text-zinc-400 whitespace-nowrap">
                      {lang === 'zh' ? '状态' : 'Status'}
                    </span>
                    <div className="grid grid-cols-3 gap-1.5 flex-1 max-w-[240px]">
                      {(['Pending', 'Completed', 'Canceled'] as const).map(st => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setFormStatus(st)}
                          className={`py-1.5 rounded-lg text-[11px] font-bold border whitespace-nowrap cursor-pointer ${
                            formStatus === st
                              ? st === 'Completed'
                                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50'
                                : st === 'Canceled'
                                ? 'bg-rose-500/20 text-rose-400 border-rose-500/50'
                                : 'bg-amber-500/20 text-amber-400 border-amber-500/50'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                          }`}
                        >
                          {st === 'Pending'
                            ? (lang === 'zh' ? '待赴约' : 'Pending')
                            : st === 'Completed'
                            ? (lang === 'zh' ? '已完成' : 'Done')
                            : (lang === 'zh' ? '已取消' : 'Cancel')}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {formError && (
                  <div className="text-xs font-bold text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
                    {formError}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="px-4 py-3 bg-zinc-900/70 border-t border-zinc-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  {lang === 'zh' ? '取消' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-gold text-zinc-950 hover:brightness-110 rounded-xl text-xs font-black flex items-center gap-1 whitespace-nowrap cursor-pointer shadow-md"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{lang === 'zh' ? '保存' : 'Save'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
