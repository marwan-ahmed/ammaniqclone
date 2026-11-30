'use client';

import React, { useState } from 'react';
import {
  ArrowUpDown,
  Download,
  FileSpreadsheet,
  Printer,
  RotateCcw,
  SlidersHorizontal
} from 'lucide-react';
import {
  BorrowerComplianceFilter,
  BorrowerFilterOptions,
  BorrowerGuarantorFilter,
  BorrowerSortOption,
  FilteredBorrowersSummary
} from '@/utils/borrowersDirectory';
import {
  GuarantorSortOption,
  GuarantorStatusFilter,
  ScheduleSortOption
} from '@/utils/guarantorsDirectory';
import { BorrowersFilterPanel } from '@/components/common/BorrowersFilterPanel';

interface BorrowersControlsBarProps {
  activeTab: 'cards' | 'table' | 'guarantors' | 'schedules';
  filterOptions: BorrowerFilterOptions;
  complianceFilter: BorrowerComplianceFilter;
  onComplianceFilterChange: (v: BorrowerComplianceFilter) => void;
  guarantorFilter: BorrowerGuarantorFilter;
  onGuarantorFilterChange: (v: BorrowerGuarantorFilter) => void;
  cityFilter: string;
  onCityFilterChange: (v: string) => void;
  introducerFilter: string;
  onIntroducerFilterChange: (v: string) => void;
  investorFilter: string;
  onInvestorFilterChange: (v: string) => void;
  borrowerSort: BorrowerSortOption;
  onBorrowerSortChange: (v: BorrowerSortOption) => void;
  guarantorDepartmentFilter: string;
  onGuarantorDepartmentFilterChange: (v: string) => void;
  guarantorStatusFilter: GuarantorStatusFilter;
  onGuarantorStatusFilterChange: (v: GuarantorStatusFilter) => void;
  guarantorSort: GuarantorSortOption;
  onGuarantorSortChange: (v: GuarantorSortOption) => void;
  scheduleSort: ScheduleSortOption;
  onScheduleSortChange: (v: ScheduleSortOption) => void;
  activeFilterCount: number;
  hasAnyFilterOrSearch: boolean;
  onResetFilters: () => void;
  filteredSummary: FilteredBorrowersSummary;
  guarantorsSummary: { count: number; totalDebtIQD: number };
  schedulesSummary: { count: number; totalAmountIQD: number };
  isPrivacyMasked: boolean;
  canPrint: boolean;
  canExport: boolean;
  onPrintCurrentTab: () => void;
  onExportExcelCurrentTab: () => void;
  onExportCsvCurrentTab: () => void;
}

export const BorrowersControlsBar: React.FC<BorrowersControlsBarProps> = (props) => {
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const { activeTab, activeFilterCount, hasAnyFilterOrSearch, canPrint, canExport } = props;
  const isBorrowerTab = activeTab === 'cards' || activeTab === 'table';

  const tabPrintLabel =
    activeTab === 'guarantors'
      ? 'طباعة سجل الكفلاء'
      : activeTab === 'schedules'
      ? 'طباعة جدول الأقساط'
      : 'طباعة قائمة الزبائن';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/90 px-4 py-3 rounded-2xl border border-slate-800 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 bg-slate-950 px-2.5 py-1.5 rounded-xl border border-slate-800">
            <ArrowUpDown className="w-3.5 h-3.5 text-purple-400 shrink-0" />
            <span className="text-slate-400 hidden sm:inline">ترتيب:</span>
            {isBorrowerTab && (
              <select
                value={props.borrowerSort}
                onChange={(e) => props.onBorrowerSortChange(e.target.value as BorrowerSortOption)}
                className="bg-slate-950 text-white font-semibold focus:outline-none cursor-pointer"
              >
                <option value="DEFAULT">الترتيب الافتراضي</option>
                <option value="NAME_ASC">الاسم: أ ← ي</option>
                <option value="NAME_DESC">الاسم: ي ← أ</option>
                <option value="DEBT_DESC">الذمة المتبقية: الأعلى أولاً</option>
                <option value="DEBT_ASC">الذمة المتبقية: الأقل أولاً</option>
                <option value="FINANCED_DESC">إجمالي التمويل: الأعلى أولاً</option>
                <option value="OVERDUE_FIRST">الأكثر تأخراً (أولوية التحصيل)</option>
                <option value="DATE_DESC">الأحدث تسجيلاً</option>
                <option value="DATE_ASC">الأقدم تسجيلاً</option>
              </select>
            )}
            {activeTab === 'guarantors' && (
              <select
                value={props.guarantorSort}
                onChange={(e) => props.onGuarantorSortChange(e.target.value as GuarantorSortOption)}
                className="bg-slate-950 text-white font-semibold focus:outline-none cursor-pointer"
              >
                <option value="NAME_ASC">اسم الكفيل: أ ← ي</option>
                <option value="NAME_DESC">اسم الكفيل: ي ← أ</option>
                <option value="DEBT_DESC">الذمة المكفولة: الأعلى أولاً</option>
                <option value="DEBT_ASC">الذمة المكفولة: الأقل أولاً</option>
                <option value="DEPARTMENT_ASC">حسب الدائرة الحكومية</option>
              </select>
            )}
            {activeTab === 'schedules' && (
              <select
                value={props.scheduleSort}
                onChange={(e) => props.onScheduleSortChange(e.target.value as ScheduleSortOption)}
                className="bg-slate-950 text-white font-semibold focus:outline-none cursor-pointer"
              >
                <option value="DUE_ASC">الاستحقاق: الأقرب / الأقدم أولاً</option>
                <option value="DUE_DESC">الاستحقاق: الأحدث أولاً</option>
                <option value="AMOUNT_DESC">مبلغ القسط: الأعلى أولاً</option>
                <option value="AMOUNT_ASC">مبلغ القسط: الأقل أولاً</option>
                <option value="BORROWER_ASC">اسم الزبون: أ ← ي</option>
              </select>
            )}
          </div>

          {activeTab !== 'schedules' && (
            <button
              type="button"
              onClick={() => setShowAdvancedFilters((prev) => !prev)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-bold transition-all cursor-pointer ${
                showAdvancedFilters || activeFilterCount > 0
                  ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                  : 'bg-slate-950 text-slate-300 border-slate-800 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>فلاتر متقدمة</span>
              {activeFilterCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-purple-600 text-white text-[10px] font-mono">
                  {activeFilterCount}
                </span>
              )}
            </button>
          )}

          {hasAnyFilterOrSearch && (
            <button
              type="button"
              onClick={props.onResetFilters}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 font-semibold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>إعادة تعيين</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canPrint && (
            <button
              type="button"
              onClick={props.onPrintCurrentTab}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 font-bold transition-all cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{tabPrintLabel} (A4)</span>
            </button>
          )}
          {canExport && (
            <>
              <button
                type="button"
                onClick={props.onExportExcelCurrentTab}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 font-bold transition-all cursor-pointer"
                title="تصدير الجدول الحالي بصيغة Excel"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel</span>
              </button>
              <button
                type="button"
                onClick={props.onExportCsvCurrentTab}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold transition-all cursor-pointer"
                title="تصدير الجدول الحالي بصيغة CSV"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
            </>
          )}
        </div>
      </div>

      <BorrowersFilterPanel
        activeTab={activeTab}
        showAdvancedFilters={showAdvancedFilters}
        filterOptions={props.filterOptions}
        complianceFilter={props.complianceFilter}
        onComplianceFilterChange={props.onComplianceFilterChange}
        guarantorFilter={props.guarantorFilter}
        onGuarantorFilterChange={props.onGuarantorFilterChange}
        cityFilter={props.cityFilter}
        onCityFilterChange={props.onCityFilterChange}
        introducerFilter={props.introducerFilter}
        onIntroducerFilterChange={props.onIntroducerFilterChange}
        investorFilter={props.investorFilter}
        onInvestorFilterChange={props.onInvestorFilterChange}
        guarantorDepartmentFilter={props.guarantorDepartmentFilter}
        onGuarantorDepartmentFilterChange={props.onGuarantorDepartmentFilterChange}
        guarantorStatusFilter={props.guarantorStatusFilter}
        onGuarantorStatusFilterChange={props.onGuarantorStatusFilterChange}
        hasAnyFilterOrSearch={hasAnyFilterOrSearch}
        filteredSummary={props.filteredSummary}
        guarantorsSummary={props.guarantorsSummary}
        schedulesSummary={props.schedulesSummary}
        isPrivacyMasked={props.isPrivacyMasked}
      />
    </div>
  );
};
