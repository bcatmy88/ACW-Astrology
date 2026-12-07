import React, { useState, useMemo } from 'react';
import { 
  Plus, 
  Search, 
  Menu, 
  User, 
  FileText, 
  Trash2, 
  ChevronRight, 
  ExternalLink, 
  Layers, 
  Sparkles,
  Repeat
} from 'lucide-react';
import type { SavedClient, CaseItem, CaseStatus, CaseRepeat, AppLanguage, AppointmentItem } from '../types';
import LanguageToggle from './LanguageToggle';

interface PendingCasesViewProps {
  cases: CaseItem[];
  savedClients: SavedClient[];
  onSaveCase: (caseItem: CaseItem) => void;
  onDeleteCase: (caseId: string) => void;
  onOpenMenu: () => void;
  onInspectClientBazi?: (client: SavedClient) => void;
  lang?: AppLanguage;
  onToggleLang?: (lang: AppLanguage) => void;
  appointments?: AppointmentItem[];
  onSaveAppointment?: (appointment: AppointmentItem) => void;
  onNavigateToAppointments?: (date?: string) => void;
}

const STATUS_CONFIG: Record<CaseStatus, { 
  labelZh: string;
  labelEn: string;
  badgeColor: string; 
  bgColor: string; 
  borderColor: string;
  dotColor: string;
}> = {
  Reviewing: {
    labelZh: '审核中',
    labelEn: 'Reviewing',
    badgeColor: 'text-amber-400 bg-amber-500/10 border-amber-500/30',
    bgColor: 'hover:border-amber-500/40',
    borderColor: 'border-amber-500/30',
    dotColor: 'bg-amber-400'
  },
  Executing: {
    labelZh: '进行中',
    labelEn: 'Executing',
    badgeColor: 'text-sky-400 bg-sky-500/10 border-sky-500/30',
    bgColor: 'hover:border-sky-500/40',
    borderColor: 'border-sky-500/30',
    dotColor: 'bg-sky-400'
  },
  Settled: {
    labelZh: '已完成',
    labelEn: 'Completed',
    badgeColor: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30',
    bgColor: 'hover:border-emerald-500/40',
    borderColor: 'border-emerald-500/30',
    dotColor: 'bg-emerald-400'
  },
  Canceled: {
    labelZh: '已取消',
    labelEn: 'Canceled',
    badgeColor: 'text-zinc-400 bg-zinc-800 border-zinc-700',
    bgColor: 'hover:border-zinc-700',
    borderColor: 'border-zinc-800',
    dotColor: 'bg-zinc-500'
  }
};

export default function PendingCasesView({
  cases,
  savedClients,
  onSaveCase,
  onDeleteCase,
  onOpenMenu,
  onInspectClientBazi,
  lang = 'zh',
  onToggleLang,
  appointments = [],
  onSaveAppointment,
  onNavigateToAppointments
}: PendingCasesViewProps) {
  const [activeStatusFilter, setActiveStatusFilter] = useState<'ALL' | CaseStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  
  // Editor modal state
  const [selectedCase, setSelectedCase] = useState<CaseItem | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  
  // Form fields for create/edit
  const [formClientId, setFormClientId] = useState<string>('');
  const [formTitle, setFormTitle] = useState<string>('');
  const [formDescription, setFormDescription] = useState<string>('');
  const [formStatus, setFormStatus] = useState<CaseStatus>('Reviewing');
  const [formRepeat, setFormRepeat] = useState<CaseRepeat>('none');
  const [formDueDate, setFormDueDate] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  
  // Client selection picker in modal
  const [isChoosingClient, setIsChoosingClient] = useState(false);
  const [clientSearchQuery, setClientSearchQuery] = useState('');

  // Map clients for quick lookup
  const clientMap = useMemo(() => {
    const map = new Map<string, SavedClient>();
    savedClients.forEach(c => map.set(c.id, c));
    return map;
  }, [savedClients]);

  // Filtered cases list
  const filteredCases = useMemo(() => {
    return cases.filter(item => {
      if (activeStatusFilter !== 'ALL' && item.status !== activeStatusFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const client = clientMap.get(item.clientId);
        const matchTitle = item.title.toLowerCase().includes(query);
        const matchDesc = item.description.toLowerCase().includes(query);
        const matchClient = client?.name.toLowerCase().includes(query) || client?.phone.includes(query);
        return matchTitle || matchDesc || matchClient;
      }
      return true;
    }).sort((a, b) => b.updatedAt - a.updatedAt);
  }, [cases, activeStatusFilter, searchQuery, clientMap]);

  // Counts by status
  const counts = useMemo(() => {
    return {
      all: cases.length,
      reviewing: cases.filter(c => c.status === 'Reviewing').length,
      executing: cases.filter(c => c.status === 'Executing').length,
      settled: cases.filter(c => c.status === 'Settled').length,
      canceled: cases.filter(c => c.status === 'Canceled').length,
    };
  }, [cases]);

  // Open editor for new case
  const handleOpenNewCase = () => {
    const defaultClient = savedClients[0]?.id || '';
    const d = new Date();
    const todayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    setFormClientId(defaultClient);
    setFormTitle('');
    setFormDescription('');
    setFormStatus('Reviewing');
    setFormRepeat('none');
    setFormDueDate(todayStr);
    setFormError(null);
    setConfirmDeleteId(null);
    setSelectedCase(null);
    setIsEditing(true);
    setIsChoosingClient(false);
  };

  // Open editor for existing case
  const handleOpenCase = (item: CaseItem) => {
    const d = new Date();
    const todayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    setSelectedCase(item);
    setFormClientId(item.clientId);
    setFormTitle(item.title);
    setFormDescription(item.description);
    setFormStatus(item.status);
    setFormRepeat(item.repeat || 'none');
    setFormDueDate(item.dueDate || todayStr);
    setFormError(null);
    setConfirmDeleteId(null);
    setIsEditing(true);
    setIsChoosingClient(false);
  };

  // Submit case form
  const handleSave = () => {
    if (!formClientId) {
      setFormError(lang === 'zh' ? '请先选客户' : 'Please select client');
      return;
    }
    const client = clientMap.get(formClientId);
    const resolvedTitle = formTitle.trim() || `${client?.name || '客户'} 案`;

    const now = Date.now();
    const caseToSave: CaseItem = {
      id: selectedCase ? selectedCase.id : crypto.randomUUID(),
      title: resolvedTitle,
      clientId: formClientId,
      description: formDescription,
      status: formStatus,
      repeat: formRepeat,
      dueDate: formRepeat !== 'none' ? formDueDate : (selectedCase?.dueDate || undefined),
      createdAt: selectedCase ? selectedCase.createdAt : now,
      updatedAt: now
    };

    onSaveCase(caseToSave);
    setIsEditing(false);
    setSelectedCase(null);
  };

  // Delete case confirmation
  const handleDelete = (id: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    onDeleteCase(id);
    setConfirmDeleteId(null);
    setIsEditing(false);
    setSelectedCase(null);
  };

  // Filtered clients for the picker
  const filteredPickerClients = useMemo(() => {
    if (!clientSearchQuery.trim()) return savedClients;
    const q = clientSearchQuery.toLowerCase();
    return savedClients.filter(c => c.name.toLowerCase().includes(q) || c.phone.includes(q));
  }, [savedClients, clientSearchQuery]);

  const selectedClient = clientMap.get(formClientId);

  return (
    <div className="max-w-[760px] md:max-w-[1440px] w-full mx-auto flex flex-col gap-4 pb-12">
      {/* HEADER */}
      <header 
        className="sticky top-0 lg:static z-40 -mx-4 sm:-mx-8 lg:mx-0 px-4 sm:px-8 lg:px-0 app-safe-header pb-2.5 bg-zinc-950/90 lg:bg-transparent backdrop-blur-md lg:backdrop-blur-none border-b border-zinc-800/80 flex items-center justify-between"
      >
        <div className="flex items-center gap-2.5">
          <button 
            onClick={onOpenMenu}
            className="lg:hidden p-1.5 hover:bg-zinc-800 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2">
            <h1 className="text-sm sm:text-base lg:text-xl font-bold text-white tracking-wide">
              {lang === 'zh' ? '个案' : 'Cases'}
            </h1>
            <span className="text-[10px] md:text-xs text-gold font-bold px-1.5 md:px-2 py-0.5 rounded bg-gold/10 border border-gold/30">
              {cases.length}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onToggleLang && (
            <div className="lg:hidden">
              <LanguageToggle lang={lang} onToggle={onToggleLang} />
            </div>
          )}
          <button 
            onClick={handleOpenNewCase}
            className="flex items-center gap-1.5 px-2.5 py-1.5 md:px-4 md:py-2 bg-gold hover:bg-yellow-400 text-zinc-950 font-bold rounded-lg md:rounded-xl text-xs md:text-sm transition-all active:scale-95 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 md:w-4 md:h-4" />
            <span>{lang === 'zh' ? '新个案' : 'New'}</span>
          </button>
        </div>
      </header>

      {/* TOP STATUS SUMMARY: 2 COLUMNS ON MOBILE/TABLET, 4 ON DESKTOP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 md:gap-3">
        {(
          [
            { status: 'Reviewing' as CaseStatus, count: counts.reviewing, numColor: 'text-amber-400' },
            { status: 'Executing' as CaseStatus, count: counts.executing, numColor: 'text-sky-400' },
            { status: 'Settled' as CaseStatus, count: counts.settled, numColor: 'text-emerald-400' },
            { status: 'Canceled' as CaseStatus, count: counts.canceled, numColor: 'text-zinc-300' },
          ]
        ).map(({ status, count, numColor }) => {
          const cfg = STATUS_CONFIG[status];
          const isSelected = activeStatusFilter === status;
          return (
            <button
              key={status}
              type="button"
              onClick={() => setActiveStatusFilter(prev => (prev === status ? 'ALL' : status))}
              className={`text-left bg-zinc-900/80 border rounded-2xl p-3.5 sm:p-4 md:p-5 flex flex-col gap-1 transition-all cursor-pointer active:scale-[0.98] ${
                isSelected ? `${cfg.borderColor} ring-1 ring-gold/40 bg-zinc-900` : 'border-zinc-800 hover:border-zinc-700'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full shrink-0 ${cfg.dotColor}`} />
                <span className="text-xs md:text-sm font-semibold text-zinc-400 whitespace-nowrap">
                  {lang === 'zh' ? cfg.labelZh : cfg.labelEn}
                </span>
              </div>
              <span className={`text-lg sm:text-2xl font-black tabular-nums whitespace-nowrap ${numColor}`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* FILTER TABS & SEARCH (Horizontal CRM toolbar on md+) */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 md:gap-3">
        {/* Status Pills */}
        <div className="flex items-center gap-1.5 md:gap-2 overflow-x-auto text-xs no-scrollbar scrollbar-none [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden py-0.5">
          <button
            onClick={() => setActiveStatusFilter('ALL')}
            className={`px-2.5 py-1 md:px-3.5 md:py-2 rounded-lg md:rounded-xl text-xs md:text-sm font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 border shrink-0 cursor-pointer ${
              activeStatusFilter === 'ALL'
                ? 'bg-zinc-100 text-zinc-950 border-white shadow-sm'
                : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
            }`}
          >
            <span>{lang === 'zh' ? '全部' : 'All'}</span>
            <span className="text-[10px] md:text-xs opacity-70 px-1 rounded bg-black/10">{counts.all}</span>
          </button>

          {(['Reviewing', 'Executing', 'Settled', 'Canceled'] as CaseStatus[]).map((status) => {
            const cfg = STATUS_CONFIG[status];
            const isActive = activeStatusFilter === status;
            const count = status === 'Reviewing' ? counts.reviewing :
                          status === 'Executing' ? counts.executing :
                          status === 'Settled' ? counts.settled : counts.canceled;
            return (
              <button
                key={status}
                onClick={() => setActiveStatusFilter(status)}
                className={`px-2.5 py-1 md:px-3.5 md:py-2 rounded-lg md:rounded-xl text-xs md:text-sm font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 border shrink-0 cursor-pointer ${
                  isActive
                    ? `${cfg.badgeColor} shadow-sm`
                    : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${cfg.dotColor}`} />
                <span>{lang === 'zh' ? cfg.labelZh : cfg.labelEn}</span>
                <span className="text-[10px] md:text-xs opacity-70 px-1 rounded bg-black/10">{count}</span>
              </button>
            );
          })}
        </div>

        {/* Search input */}
        <div className="relative md:w-72 lg:w-80 shrink-0">
          <Search className="w-3.5 h-3.5 md:w-4 md:h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={lang === 'zh' ? '搜个案' : 'Search cases...'}
            className="w-full pl-8 md:pl-9 pr-3 py-2 md:py-2.5 bg-zinc-900 border border-zinc-800 rounded-lg md:rounded-xl text-xs md:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-gold/40"
          />
        </div>
      </div>

      {/* CASES LIST */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 md:gap-3.5 content-start min-h-[300px]">
        {filteredCases.length === 0 ? (
          <div className="lg:col-span-2 bg-zinc-900/30 border border-zinc-800/60 rounded-xl p-8 md:p-12 text-center flex flex-col items-center justify-center gap-2">
            <Layers className="w-6 h-6 md:w-8 md:h-8 text-zinc-600" />
            <p className="text-xs md:text-sm text-zinc-500">{lang === 'zh' ? '暂无个案' : 'No records'}</p>
            {cases.length === 0 && (
              <button
                onClick={handleOpenNewCase}
                className="mt-1 px-3 py-1 md:px-4 md:py-2 bg-gold/10 hover:bg-gold text-gold hover:text-zinc-950 font-bold rounded-lg md:rounded-xl text-xs md:text-sm transition-all border border-gold/30 cursor-pointer"
              >
                {lang === 'zh' ? '新个案' : 'New Case'}
              </button>
            )}
          </div>
        ) : (
          filteredCases.map(item => {
            const client = clientMap.get(item.clientId);
            const cfg = STATUS_CONFIG[item.status];

            return (
              <div
                key={item.id}
                onClick={() => handleOpenCase(item)}
                className={`group bg-zinc-900/70 hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 p-3 sm:p-3.5 md:p-4 rounded-xl md:rounded-2xl flex items-center justify-between gap-3 cursor-pointer transition-all duration-150 active:scale-[0.99] shadow-sm hover:shadow-md ${cfg.bgColor}`}
              >
                {/* Left: Client Avatar + Name & Category */}
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 md:w-10 md:h-10 rounded-full bg-zinc-950 border border-gold/30 flex items-center justify-center text-gold font-bold text-xs md:text-sm shrink-0 shadow-inner group-hover:border-gold/60 transition-colors">
                    {client?.name ? client.name[0] : <User className="w-4 h-4" />}
                  </div>

                  <div className="flex flex-col min-w-0 gap-1">
                    {/* 1. 个案的人名字 */}
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm md:text-base font-bold text-white group-hover:text-gold transition-colors truncate">
                        {client?.name || (lang === 'zh' ? '未知客户' : 'Client')}
                      </span>
                      {client?.gender && (
                        <span className="text-[10px] md:text-xs text-zinc-400 font-medium px-1.5 rounded bg-zinc-800/80 border border-zinc-700/50">
                          {client.gender === 'male' ? (lang === 'zh' ? '乾造' : 'M') : (lang === 'zh' ? '坤造' : 'F')}
                        </span>
                      )}
                    </div>

                    {/* 2. 个案种类与重复标签 */}
                    <div className="flex items-center gap-1.5 text-xs min-w-0">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gold/10 border border-gold/25 text-gold text-[11px] md:text-xs font-semibold whitespace-nowrap shrink-0">
                        <Sparkles className="w-2.5 h-2.5 md:w-3 md:h-3 shrink-0" />
                        <span className="truncate max-w-[130px] sm:max-w-[200px]">
                          {item.title || (lang === 'zh' ? '常规个案' : 'General')}
                        </span>
                      </span>

                      {item.repeat && item.repeat !== 'none' && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-sky-500/10 border border-sky-500/30 text-sky-300 text-[10px] md:text-xs font-bold whitespace-nowrap shrink-0">
                          <Repeat className="w-2.5 h-2.5 shrink-0" />
                          <span>
                            {item.repeat === 'daily'
                              ? (lang === 'zh' ? '每日' : 'Daily')
                              : item.repeat === 'monthly'
                                ? (lang === 'zh' ? '每月' : 'Monthly')
                                : (lang === 'zh' ? '每年' : 'Yearly')}
                          </span>
                        </span>
                      )}

                      {item.dueDate && item.repeat && item.repeat !== 'none' && (
                        <span className="text-[10px] md:text-xs font-mono text-zinc-400 whitespace-nowrap shrink-0">
                          {item.dueDate.slice(5)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right: 3. 目前状态 + Chevron */}
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`px-2.5 py-1 md:px-3 md:py-1.5 rounded-full text-[11px] md:text-xs font-semibold border flex items-center gap-1.5 whitespace-nowrap shadow-sm ${cfg.badgeColor}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${cfg.dotColor}`} />
                    <span>{lang === 'zh' ? cfg.labelZh : cfg.labelEn}</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-zinc-300 group-hover:translate-x-0.5 transition-all" />
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* CASE DETAIL & EDIT MODAL (POPUP) */}
      {isEditing && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[100] flex items-center justify-center p-3 overflow-y-auto">
          <div className="bg-zinc-950 border border-zinc-800 w-full max-w-md rounded-2xl overflow-hidden shadow-2xl flex flex-col my-auto max-h-[88vh]">
            {/* Modal Header */}
            <div className="p-3.5 border-b border-zinc-800 bg-zinc-900/60 flex items-center justify-between">
              <h2 className="text-xs sm:text-sm font-bold text-white">
                {selectedCase ? '改个案' : '新个案'}
              </h2>
              <button
                onClick={() => {
                  setIsEditing(false);
                  setSelectedCase(null);
                  setIsChoosingClient(false);
                }}
                className="w-6 h-6 rounded-full bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center text-zinc-400 hover:text-white text-xs"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-3.5 overflow-y-auto flex flex-col gap-3">
              
              {/* 1. CLIENT CARD */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-gold flex items-center gap-1">
                    <User className="w-3 h-3" />
                    关联人
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsChoosingClient(!isChoosingClient)}
                    className="text-[10px] font-bold text-gold hover:underline"
                  >
                    {isChoosingClient ? '收起' : '选客户'}
                  </button>
                </div>

                {/* Display Current Selected Client */}
                {selectedClient ? (
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-zinc-950 border border-gold/40 flex items-center justify-center text-gold font-bold text-xs shrink-0">
                        {selectedClient.name[0]}
                      </div>
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white truncate">{selectedClient.name}</span>
                          <span className="text-[10px] text-zinc-400">
                            ({selectedClient.gender === 'male' ? '乾' : '坤'})
                          </span>
                        </div>
                        <span className="text-[10px] text-zinc-500 truncate">
                          {selectedClient.birthDate} • {selectedClient.phone || '无电话'}
                        </span>
                      </div>
                    </div>

                    {onInspectClientBazi && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditing(false);
                          onInspectClientBazi(selectedClient);
                        }}
                        className="px-2 py-1 bg-zinc-800 hover:bg-gold hover:text-zinc-950 text-zinc-300 font-semibold text-[10px] rounded transition-all flex items-center gap-1 shrink-0 border border-zinc-700"
                      >
                        <span>看八字</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="bg-zinc-900/50 border border-dashed border-zinc-800 p-2.5 rounded-xl text-center text-zinc-500 text-[10px]">
                    未选人
                  </div>
                )}

                {/* Client Picker Dropdown */}
                {isChoosingClient && (
                  <div className="bg-zinc-900 border border-zinc-700/80 rounded-xl p-2 flex flex-col gap-1.5 shadow-xl max-h-48 overflow-hidden">
                    <div className="relative">
                      <Search className="w-3 h-3 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={clientSearchQuery}
                        onChange={(e) => setClientSearchQuery(e.target.value)}
                        placeholder="搜客户"
                        className="w-full pl-7 pr-2 py-1 bg-zinc-950 border border-zinc-800 rounded text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-gold/50"
                      />
                    </div>

                    <div className="overflow-y-auto max-h-36 flex flex-col gap-1 pr-0.5">
                      {filteredPickerClients.length === 0 ? (
                        <div className="text-center py-4 text-[10px] text-zinc-500">
                          无档案
                        </div>
                      ) : (
                        filteredPickerClients.map(c => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setFormClientId(c.id);
                              setIsChoosingClient(false);
                            }}
                            className={`p-1.5 rounded-lg flex items-center justify-between text-left transition-all text-xs ${
                              formClientId === c.id 
                                ? 'bg-gold/20 border border-gold/40 text-gold' 
                                : 'hover:bg-zinc-800 text-zinc-300'
                            }`}
                          >
                            <span className="font-semibold">{c.name}</span>
                            <span className="text-[10px] text-zinc-500">{c.phone || c.birthDate}</span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* 2. CASE CATEGORY / TITLE */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-zinc-300">
                    {lang === 'zh' ? '种类' : 'Category'}
                  </label>
                  <span className="text-[10px] text-zinc-500">
                    {lang === 'zh' ? '点选或自填' : 'Preset or custom'}
                  </span>
                </div>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder={lang === 'zh' ? '例如：补财库、祈福法事、事业转运...' : 'e.g. Ritual, Fortune, Harmony...'}
                  className="w-full px-2.5 py-1.5 bg-zinc-900 border border-zinc-800 rounded-lg text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-gold/50"
                />
                <div className="flex items-center gap-1 flex-wrap pt-0.5">
                  {(lang === 'zh' 
                    ? ['补财库', '祈福法事', '事业转运', '斩烂桃花', '姻缘和合', '化太岁', '健康祛疾', '风水指点', '综合排盘'] 
                    : ['Wealth Ritual', 'Blessing', 'Career Boost', 'Romance Harmony', 'Protection', 'Health', 'Feng Shui', 'Consultation']
                  ).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setFormTitle(preset)}
                      className={`text-[10px] px-2 py-0.5 rounded border transition-all ${
                        formTitle === preset
                          ? 'bg-gold/20 text-gold border-gold/50 font-bold'
                          : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white hover:border-zinc-700'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. CASE STATUS SELECTOR */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold text-zinc-300">
                  状态
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['Reviewing', 'Executing', 'Settled', 'Canceled'] as CaseStatus[]).map((status) => {
                    const isSelected = formStatus === status;
                    const cfg = STATUS_CONFIG[status];

                    return (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setFormStatus(status)}
                        className={`py-1.5 px-1 rounded-lg font-semibold text-[11px] flex items-center justify-center gap-1 border transition-all ${
                          isSelected
                            ? `${cfg.badgeColor} ring-1 ring-gold/40`
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${cfg.dotColor}`} />
                        <span>{lang === 'zh' ? cfg.labelZh : cfg.labelEn}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4. REPEAT CYCLE */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold text-zinc-300 flex items-center gap-1">
                  <Repeat className="w-3 h-3 text-sky-400" />
                  <span>{lang === 'zh' ? '重复' : 'Repeat'}</span>
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      ['none', lang === 'zh' ? '不重复' : 'None'],
                      ['daily', lang === 'zh' ? '每日' : 'Daily'],
                      ['monthly', lang === 'zh' ? '每月' : 'Monthly'],
                      ['yearly', lang === 'zh' ? '每年' : 'Yearly'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setFormRepeat(val)}
                      className={`py-1.5 px-1 rounded-lg font-semibold text-[11px] whitespace-nowrap border transition-all cursor-pointer ${
                        formRepeat === val
                          ? 'bg-sky-500/20 border-sky-500/60 text-sky-300 font-bold'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {formRepeat !== 'none' && (
                  <div className="flex items-center justify-between gap-2 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 mt-0.5">
                    <span className="text-[11px] font-semibold text-zinc-400 whitespace-nowrap">
                      {lang === 'zh' ? '日期' : 'Date'}
                    </span>
                    <input
                      type="date"
                      value={formDueDate}
                      onChange={e => setFormDueDate(e.target.value)}
                      className="bg-zinc-950 border border-zinc-800 rounded px-2 py-0.5 text-xs text-white font-mono focus:outline-none focus:border-gold/50"
                    />
                  </div>
                )}
              </div>

              {/* 5. CASE DESCRIPTION */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold text-zinc-300 flex items-center gap-1">
                  <FileText className="w-3 h-3" />
                  {lang === 'zh' ? '详情' : 'Description'}
                </label>
                <textarea
                  rows={3}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="写详情"
                  className="w-full p-2.5 bg-zinc-900 border border-zinc-800 rounded-lg text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-gold/50 leading-relaxed resize-none"
                />
              </div>

              {formError && (
                <div className="text-xs font-bold text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
                  {formError}
                </div>
              )}

            </div>

            {/* Modal Footer */}
            <div className="p-3 border-t border-zinc-800 bg-zinc-900/60 flex items-center justify-between gap-2">
              {selectedCase ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleDelete(selectedCase.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                      confirmDeleteId === selectedCase.id
                        ? 'bg-rose-600 text-white'
                        : 'text-rose-400 hover:text-rose-300 hover:bg-rose-500/10'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{confirmDeleteId === selectedCase.id ? '点确认' : '删除'}</span>
                  </button>
                  {confirmDeleteId === selectedCase.id && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2 py-1.5 rounded-lg bg-zinc-800 text-zinc-300 text-xs cursor-pointer whitespace-nowrap"
                    >
                      取消
                    </button>
                  )}
                </div>
              ) : <div />}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setSelectedCase(null);
                  }}
                  className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-semibold rounded-lg text-xs transition-colors whitespace-nowrap cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  className="px-4 py-1.5 bg-gold hover:bg-yellow-400 text-zinc-950 font-bold rounded-lg text-xs transition-all shadow-sm active:scale-95 whitespace-nowrap cursor-pointer"
                >
                  保存
                </button>
              </div>
            </div>

          </div>
        </div>
      )}
    </div>
  );
}
