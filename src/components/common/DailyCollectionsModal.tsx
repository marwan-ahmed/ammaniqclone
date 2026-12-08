'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Building2,
  Calendar,
  CalendarCheck,
  Coins,
  Download,
  Filter,
  Printer,
  RotateCcw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { SimulationStore } from '@/services/simulation';
import { formatIQD } from '@/utils/formatters';
import { resolveCompanyReportProfile } from '@/utils/printReportHeader';
import {
  buildDailyCollectionRows,
  DailyCollectionSortBy,
  filterAndSortDailyCollections,
  getIraqDateKey,
  summarizeDailyCollections,
} from '@/utils/dailyCollections';
import {
  buildDailyCollectionsExcelHtml,
  buildDailyCollectionsPrintHtml,
} from '@/utils/dailyCollectionsExport';
import { DailyCollectionsTable } from '@/components/common/DailyCollectionsTable';

interface DailyCollectionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  store: SimulationStore;
  todayDateKey: string;
}

export const DailyCollectionsModal: React.FC<DailyCollectionsModalProps> = ({
  isOpen,
  onClose,
  store,
  todayDateKey,
}) => {
  if (!isOpen) return null;
  return (
    <DailyCollectionsModalContent
      key={todayDateKey}
      onClose={onClose}
      store={store}
      todayDateKey={todayDateKey}
    />
  );
};

const DailyCollectionsModalContent: React.FC<Omit<DailyCollectionsModalProps, 'isOpen'>> = ({
  onClose,
  store,
  todayDateKey,
}) => {
  const [selectedDate, setSelectedDate] = useState<string>(todayDateKey);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [investorFilter, setInvestorFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<DailyCollectionSortBy>('TIME_DESC');

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const effectiveDateKey = selectedDate || todayDateKey || getIraqDateKey();
  const isToday = effectiveDateKey === todayDateKey;

  const dayRows = useMemo(
    () =>
      buildDailyCollectionRows(store.transactions, {
        targetDateKey: effectiveDateKey,
        investors: store.investors,
        borrowers: store.borrowers,
        companyWalletId: store.companyWallet?.id,
      }),
    [store.transactions, store.investors, store.borrowers, store.companyWallet?.id, effectiveDateKey]
  );

  const investorOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of dayRows) {
      if (!r.isCompanyFunded && !map.has(r.investorId)) {
        map.set(r.investorId, r.investorName);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], 'ar'));
  }, [dayRows]);

  const hasCompanyRows = useMemo(() => dayRows.some((r) => r.isCompanyFunded), [dayRows]);

  const filteredRows = useMemo(
    () => filterAndSortDailyCollections(dayRows, { searchQuery, investorFilter, sortBy }),
    [dayRows, searchQuery, investorFilter, sortBy]
  );

  const summary = useMemo(() => summarizeDailyCollections(filteredRows), [filteredRows]);

  const activeFilterLabel =
    investorFilter === 'COMPANY'
      ? 'عقود صندوق الشركة فقط'
      : investorFilter !== 'ALL'
      ? `المستثمر: ${investorOptions.find(([id]) => id === investorFilter)?.[1] || ''}`
      : undefined;

  const handlePrint = () => {
    const profile = resolveCompanyReportProfile(store.companyProfile);
    const html = buildDailyCollectionsPrintHtml({
      rows: filteredRows,
      summary,
      targetDateKey: effectiveDateKey,
      profile,
      filterLabel: activeFilterLabel,
    });
    const printWin = window.open('', '_blank', 'width=1020,height=760');
    if (!printWin) return;
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
  };

  const handleExportExcel = () => {
    const profile = resolveCompanyReportProfile(store.companyProfile);
    const html = buildDailyCollectionsExcelHtml({
      rows: filteredRows,
      summary,
      targetDateKey: effectiveDateKey,
      profile,
    });
    const blob = new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `daily-collections-${effectiveDateKey}.xls`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl animate-in fade-in zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="p-5 bg-gradient-to-l from-amber-950/40 via-slate-950 to-slate-950 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center shrink-0">
              <CalendarCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-black text-white">
                  كشف الواردات والتحصيلات اليومية
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono">
                  {effectiveDateKey} • 00:00 – 23:59
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                تحصيلات أقساط الزبائن فقط • تقسيم فوري بين حصة المستثمرين وحصة الشركة
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-md transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة (A4)</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>تصدير Excel</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1 min-h-0">
          {/* 3 Executive Totals Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="p-4 rounded-2xl bg-amber-950/20 border border-amber-500/30 space-y-1">
              <div className="flex items-center justify-between text-amber-300 text-xs font-bold">
                <span>المبلغ الكلي المستلم {isToday ? 'اليوم' : ''}</span>
                <Coins className="w-4 h-4 text-amber-400" />
              </div>
              <p className="text-xl font-black text-amber-300 font-mono">
                {formatIQD(summary.totalAmountIQD)} <span className="text-xs font-normal text-amber-400/80">د.ع</span>
              </p>
              <span className="text-[11px] text-slate-400 block">
                إجمالي {summary.count} عملية تحصيل قسط
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-emerald-950/25 border border-emerald-500/30 space-y-1">
              <div className="flex items-center justify-between text-emerald-300 text-xs font-bold">
                <span>حصة المستثمرين</span>
                <Users className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-xl font-black text-emerald-400 font-mono">
                {formatIQD(summary.totalInvestorShareIQD)} <span className="text-xs font-normal text-emerald-500/80">د.ع</span>
              </p>
              <span className="text-[11px] text-slate-400 block font-mono">
                أصل: {formatIQD(summary.totalInvestorPrincipalIQD)} + ربح: {formatIQD(summary.totalInvestorProfitIQD)}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-teal-950/25 border border-teal-500/30 space-y-1">
              <div className="flex items-center justify-between text-teal-300 text-xs font-bold">
                <span>حصة الشركة</span>
                <Building2 className="w-4 h-4 text-teal-400" />
              </div>
              <p className="text-xl font-black text-teal-300 font-mono">
                {formatIQD(summary.totalCompanyShareIQD)} <span className="text-xs font-normal text-teal-400/80">د.ع</span>
              </p>
              <span className="text-[11px] text-slate-400 block">
                {summary.totalReferrerProfitIQD > 0
                  ? `صافي: ${formatIQD(summary.totalCompanyNetProfitIQD)} • محيل: ${formatIQD(summary.totalReferrerProfitIQD)}`
                  : 'إجمالي أرباح وعوائد الشركة المستلمة'}
              </span>
            </div>
          </div>

          {/* Filters & Sort Bar */}
          <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            {/* Date Picker */}
            <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2">
              <Calendar className="w-4 h-4 text-amber-400 shrink-0" />
              <input
                type="date"
                value={effectiveDateKey}
                onChange={(e) => setSelectedDate(e.target.value || todayDateKey)}
                className="bg-transparent text-white font-mono text-xs w-full outline-none"
              />
              {!isToday && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayDateKey)}
                  title="العودة لليوم الحالي"
                  className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 font-bold text-[10px] hover:bg-amber-500/30 shrink-0 cursor-pointer flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>اليوم</span>
                </button>
              )}
            </div>

            {/* Search */}
            <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                placeholder="بحث باسم الزبون، المستثمر، الوصل..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-transparent text-white placeholder-slate-500 text-xs w-full outline-none"
              />
              {searchQuery && (
                <button type="button" onClick={() => setSearchQuery('')} className="text-slate-400 hover:text-white cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Investor Filter */}
            <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2">
              <Filter className="w-4 h-4 text-emerald-400 shrink-0" />
              <select
                value={investorFilter}
                onChange={(e) => setInvestorFilter(e.target.value)}
                className="bg-transparent text-white text-xs w-full outline-none cursor-pointer"
              >
                <option value="ALL" className="bg-slate-900">جميع المستثمرين ({dayRows.length})</option>
                {hasCompanyRows && (
                  <option value="COMPANY" className="bg-slate-900">صندوق الشركة الرئيسي فقط</option>
                )}
                {investorOptions.map(([id, name]) => (
                  <option key={id} value={id} className="bg-slate-900">
                    {name}
                  </option>
                ))}
              </select>
            </div>

            {/* Sort */}
            <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2">
              <ArrowUpDown className="w-4 h-4 text-blue-400 shrink-0" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as DailyCollectionSortBy)}
                className="bg-transparent text-white text-xs w-full outline-none cursor-pointer"
              >
                <option value="TIME_DESC" className="bg-slate-900">الأحدث وقتاً</option>
                <option value="TIME_ASC" className="bg-slate-900">الأقدم وقتاً</option>
                <option value="AMOUNT_DESC" className="bg-slate-900">الأعلى مبلغاً</option>
                <option value="AMOUNT_ASC" className="bg-slate-900">الأقل مبلغاً</option>
                <option value="BORROWER_ASC" className="bg-slate-900">اسم الزبون (أ - ي)</option>
                <option value="BORROWER_DESC" className="bg-slate-900">اسم الزبون (ي - أ)</option>
              </select>
            </div>
          </div>

          {/* Detailed Table: ت - اسم الزبون - المبلغ - المستثمر - الشركة */}
          <DailyCollectionsTable
            rows={filteredRows}
            summary={summary}
            targetDateKey={effectiveDateKey}
          />
        </div>
      </div>
    </div>
  );
};
