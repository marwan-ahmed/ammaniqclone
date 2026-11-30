'use client';

import React from 'react';
import {
  BorrowerComplianceFilter,
  BorrowerFilterOptions,
  BorrowerGuarantorFilter,
  FilteredBorrowersSummary
} from '@/utils/borrowersDirectory';
import { GuarantorStatusFilter } from '@/utils/guarantorsDirectory';
import { formatNumber } from '@/utils/formatters';

interface BorrowersFilterPanelProps {
  activeTab: 'cards' | 'table' | 'guarantors' | 'schedules';
  showAdvancedFilters: boolean;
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
  guarantorDepartmentFilter: string;
  onGuarantorDepartmentFilterChange: (v: string) => void;
  guarantorStatusFilter: GuarantorStatusFilter;
  onGuarantorStatusFilterChange: (v: GuarantorStatusFilter) => void;
  hasAnyFilterOrSearch: boolean;
  filteredSummary: FilteredBorrowersSummary;
  guarantorsSummary: { count: number; totalDebtIQD: number };
  schedulesSummary: { count: number; totalAmountIQD: number };
  isPrivacyMasked: boolean;
}

const FilterSelect: React.FC<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}> = ({ label, value, onChange, options }) => (
  <label className="space-y-1 block">
    <span className="text-[11px] text-slate-400 font-semibold block">{label}</span>
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-purple-500 cursor-pointer"
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  </label>
);

export const BorrowersFilterPanel: React.FC<BorrowersFilterPanelProps> = ({
  activeTab,
  showAdvancedFilters,
  filterOptions,
  complianceFilter,
  onComplianceFilterChange,
  guarantorFilter,
  onGuarantorFilterChange,
  cityFilter,
  onCityFilterChange,
  introducerFilter,
  onIntroducerFilterChange,
  investorFilter,
  onInvestorFilterChange,
  guarantorDepartmentFilter,
  onGuarantorDepartmentFilterChange,
  guarantorStatusFilter,
  onGuarantorStatusFilterChange,
  hasAnyFilterOrSearch,
  filteredSummary,
  guarantorsSummary,
  schedulesSummary,
  isPrivacyMasked
}) => {
  const isBorrowerTab = activeTab === 'cards' || activeTab === 'table';
  const formatMoney = (v: number) => (isPrivacyMasked ? '•••••••• د.ع' : `${formatNumber(v)} د.ع`);

  return (
    <>
      {showAdvancedFilters && isBorrowerTab && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-slate-900/70 p-4 rounded-2xl border border-purple-500/20 text-xs">
          <FilterSelect
            label="حالة الالتزام بالسداد"
            value={complianceFilter}
            onChange={(v) => onComplianceFilterChange(v as BorrowerComplianceFilter)}
            options={[
              { value: 'ALL', label: 'الكل' },
              { value: 'OVERDUE', label: 'متأخر عن السداد' },
              { value: 'DUE_TODAY', label: 'يستحق اليوم' },
              { value: 'UPCOMING', label: 'قريباً (خلال 7 أيام)' },
              { value: 'ON_TRACK', label: 'ملتزم / مسدد' }
            ]}
          />
          <FilterSelect
            label="حالة الكفالة"
            value={guarantorFilter}
            onChange={(v) => onGuarantorFilterChange(v as BorrowerGuarantorFilter)}
            options={[
              { value: 'ALL', label: 'الكل' },
              { value: 'WITH_GUARANTOR', label: 'لديه كفيل' },
              { value: 'WITHOUT_GUARANTOR', label: 'بدون كفيل (تنبيه)' }
            ]}
          />
          <FilterSelect
            label="المدينة / المنطقة"
            value={cityFilter}
            onChange={onCityFilterChange}
            options={[{ value: 'ALL', label: 'كافة المدن' }, ...filterOptions.cities.map((c) => ({ value: c, label: c }))]}
          />
          <FilterSelect
            label="المُعرِّف (من أحضر الزبون)"
            value={introducerFilter}
            onChange={onIntroducerFilterChange}
            options={[{ value: 'ALL', label: 'كافة المعرّفين' }, ...filterOptions.introducers.map((i) => ({ value: i, label: i }))]}
          />
          <FilterSelect
            label="المستثمر / الجهة المموّلة"
            value={investorFilter}
            onChange={onInvestorFilterChange}
            options={[{ value: 'ALL', label: 'الكل' }, ...filterOptions.investors.map((inv) => ({ value: inv.id, label: inv.name }))]}
          />
        </div>
      )}

      {showAdvancedFilters && activeTab === 'guarantors' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-900/70 p-4 rounded-2xl border border-purple-500/20 text-xs">
          <FilterSelect
            label="الدائرة الحكومية للكفيل"
            value={guarantorDepartmentFilter}
            onChange={onGuarantorDepartmentFilterChange}
            options={[{ value: 'ALL', label: 'كافة الدوائر' }, ...filterOptions.departments.map((d) => ({ value: d, label: d }))]}
          />
          <FilterSelect
            label="حالة المكفول"
            value={guarantorStatusFilter}
            onChange={(v) => onGuarantorStatusFilterChange(v as GuarantorStatusFilter)}
            options={[
              { value: 'ALL', label: 'الكل' },
              { value: 'ACTIVE', label: 'ذمة قائمة (نشط)' },
              { value: 'SETTLED', label: 'مسدد بالكامل' }
            ]}
          />
        </div>
      )}

      {hasAnyFilterOrSearch && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-purple-950/30 px-4 py-2.5 rounded-2xl border border-purple-500/30 text-xs">
          {isBorrowerTab && (
            <>
              <span className="font-bold text-purple-200">
                ملخص النتائج المفلترة: <strong className="font-mono text-white">{filteredSummary.count}</strong> زبون
              </span>
              <div className="flex flex-wrap items-center gap-4 text-[11px]">
                <span className="text-slate-300">التمويل: <strong className="text-white font-mono">{formatMoney(filteredSummary.totalFinancedIQD)}</strong></span>
                <span className="text-slate-300">المسدد: <strong className="text-emerald-400 font-mono">{formatMoney(filteredSummary.totalRepaidIQD)}</strong></span>
                <span className="text-slate-300">المتبقي: <strong className="text-purple-300 font-mono">{formatMoney(filteredSummary.totalRemainingIQD)}</strong></span>
                {filteredSummary.overdueCount > 0 && (
                  <span className="text-rose-300 font-bold">متأخرون: {filteredSummary.overdueCount}</span>
                )}
              </div>
            </>
          )}
          {activeTab === 'guarantors' && (
            <>
              <span className="font-bold text-purple-200">
                ملخص سجل الكفلاء المفلتر: <strong className="font-mono text-white">{guarantorsSummary.count}</strong> كفيل
              </span>
              <span className="text-[11px] text-slate-300">
                إجمالي الذمم المكفولة: <strong className="text-purple-300 font-mono">{formatMoney(guarantorsSummary.totalDebtIQD)}</strong>
              </span>
            </>
          )}
          {activeTab === 'schedules' && (
            <>
              <span className="font-bold text-purple-200">
                ملخص الأقساط المفلترة: <strong className="font-mono text-white">{schedulesSummary.count}</strong> قسط
              </span>
              <span className="text-[11px] text-slate-300">
                مجموع مبالغ الأقساط: <strong className="text-emerald-400 font-mono">{formatMoney(schedulesSummary.totalAmountIQD)}</strong>
              </span>
            </>
          )}
        </div>
      )}
    </>
  );
};
