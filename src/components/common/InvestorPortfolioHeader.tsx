'use client';

import React from 'react';
import {
  ArrowDownLeft,
  Boxes,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Trash2,
  TrendingUp,
  Wallet as WalletIcon,
} from 'lucide-react';
import { Investor, Wallet } from '@/types/finance';
import { PrivacyMaskedAmount } from '@/components/common/PrivacyMaskedAmount';
import { InvestorReferralBanner, InvestorSelectorBar } from '@/components/common/InvestorSelectorBar';
import { formatNumber } from '@/utils/formatters';
import { PortfolioSubTab } from '@/utils/investorPortfolioDetails';

interface InvestorPortfolioHeaderProps {
  capitalInvestors: Investor[];
  allInvestors: Investor[];
  selectedInvestor: Investor;
  investorWallet?: Wallet;
  isInvestorHidden: (investorId: string) => boolean;
  onSelectInvestor: (investorId: string) => void;
  onTogglePrivacy: (investorId: string, e: React.MouseEvent) => void;
  hasPermission: (permission: string) => boolean;
  onEditInvestor: (investor: Investor) => void;
  onDeleteInvestor: (investor: Investor) => void;
  onOpenStatement: () => void;
  onOpenWithdraw: () => void;
  totalWithdrawnAmount: number;
  withdrawalsCount: number;
  totalInventoryValuation: number;
  inventoryItemsCount: number;
  inStockItemsCount: number;
  investorRemainingIQD: number;
  investorPrincipalIQD: number;
  investorProfitIQD: number;
  contractsCount: number;
  totalNetPortfolioValuation: number;
  activeSubTab: PortfolioSubTab;
  onSelectSubTab: (tab: PortfolioSubTab) => void;
}

export const InvestorPortfolioHeader: React.FC<InvestorPortfolioHeaderProps> = ({
  capitalInvestors,
  allInvestors,
  selectedInvestor,
  investorWallet,
  isInvestorHidden,
  onSelectInvestor,
  onTogglePrivacy,
  hasPermission,
  onEditInvestor,
  onDeleteInvestor,
  onOpenStatement,
  onOpenWithdraw,
  totalWithdrawnAmount,
  withdrawalsCount,
  totalInventoryValuation,
  inventoryItemsCount,
  inStockItemsCount,
  investorRemainingIQD,
  investorPrincipalIQD,
  investorProfitIQD,
  contractsCount,
  totalNetPortfolioValuation,
  activeSubTab,
  onSelectSubTab,
}) => {
  const hidden = isInvestorHidden(selectedInvestor.id);

  const handleCardKeyDown = (tab: PortfolioSubTab) => (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelectSubTab(tab);
    }
  };

  return (
    <div className="space-y-5">
      {/* Compact Full-Width Investor Selector Bar */}
      <InvestorSelectorBar
        capitalInvestors={capitalInvestors}
        selectedInvestorId={selectedInvestor.id}
        isInvestorHidden={isInvestorHidden}
        onSelectInvestor={onSelectInvestor}
      />

      {/* Main Portfolio Hero Card */}
      <div className="bg-slate-900 p-5 sm:p-6 rounded-3xl border border-slate-800 space-y-5 shadow-xl">
        {/* Clean 2-Column Responsive Profile Header (No Cramped Wrapping) */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-2xl font-black text-white tracking-tight">
                {hidden ? '•••••••• (بيانات مشفّرة)' : selectedInvestor.name}
              </h2>
              <button
                type="button"
                onClick={(e) => onTogglePrivacy(selectedInvestor.id, e)}
                title={hidden ? 'إظهار بيانات هذا المستثمر' : 'إخفاء بيانات هذا المستثمر'}
                className="p-1.5 rounded-xl bg-slate-800 text-slate-400 hover:text-amber-400 transition-colors cursor-pointer"
              >
                {hidden ? <EyeOff className="w-4 h-4 text-amber-400" /> : <Eye className="w-4 h-4" />}
              </button>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] font-bold">
                حصة المستثمر %{selectedInvestor.contract.investorSharePercent}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-400 text-[11px] font-bold">
                عمولة الشركة %{selectedInvestor.contract.companySharePercent}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-300 text-[11px] font-bold">
                {selectedInvestor.contract.lossSharingPolicy === 'SHARED' ? 'خسارة مشتركة حسب النسبة' : 'مضمون من الشركة'}
              </span>
            </div>

            <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>الهاتف: <strong className="text-slate-200 font-mono">{hidden ? '••••••••' : selectedInvestor.phone || '—'}</strong></span>
              <span className="text-slate-700">•</span>
              <span>العنوان: <strong className="text-slate-200">{hidden ? '••••••••' : selectedInvestor.address || 'سامراء'}</strong></span>
              <span className="text-slate-700">•</span>
              <span>الهوية: <strong className="text-slate-200 font-mono">{hidden ? '••••••••' : selectedInvestor.nationalId || '—'}</strong></span>
            </div>
          </div>

          {/* Balanced Action Buttons */}
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {hasPermission('INVESTORS_WITHDRAW') && (
              <button
                type="button"
                onClick={onOpenWithdraw}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-lg shadow-amber-500/20 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>سحب نقدي للمستثمر</span>
              </button>
            )}

            {hasPermission('INVESTORS_STATEMENT_PRINT') && (
              <button
                type="button"
                onClick={onOpenStatement}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center gap-1.5 border border-slate-700 transition-all cursor-pointer whitespace-nowrap"
              >
                <FileText className="w-4 h-4 text-emerald-400" />
                <span>كشف حساب مخصص</span>
              </button>
            )}

            {hasPermission('INVESTORS_MANAGE') && (
              <button
                type="button"
                onClick={() => onEditInvestor(selectedInvestor)}
                className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 font-bold text-xs flex items-center gap-1.5 border border-amber-500/30 transition-all cursor-pointer whitespace-nowrap"
                title="تعديل بيانات المستثمر أو الوسيط ونسبة العمولة"
              >
                <Edit3 className="w-4 h-4" />
                <span>تعديل البيانات / العمولة</span>
              </button>
            )}

            {hasPermission('INVESTORS_MANAGE') && (
              <button
                type="button"
                onClick={() => onDeleteInvestor(selectedInvestor)}
                className="px-3.5 py-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 font-bold text-xs flex items-center gap-1.5 border border-rose-500/30 transition-all cursor-pointer whitespace-nowrap"
                title="حذف المستثمر والتحقق من الذمة"
              >
                <Trash2 className="w-4 h-4" />
                <span>حذف المستثمر</span>
              </button>
            )}
          </div>
        </div>

        {/* 6 Spacious Interactive KPI Cards (3x2 Grid, size="sm" avoids IQD/USD crowding) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
          <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-xs font-bold">رأس المال المودع</span>
              <WalletIcon className="w-4 h-4 text-blue-400 shrink-0" />
            </div>
            <div className="text-lg font-black text-white font-mono">
              <PrivacyMaskedAmount id={`inv-det-cap-${selectedInvestor.id}`} value={selectedInvestor.totalCapitalDeposited} label={`رأس مال: ${selectedInvestor.name}`} size="sm" />
            </div>
            <span className="text-[11px] text-slate-500 block">إجمالي الإيداعات التأسيسية</span>
          </div>

          <div className="p-4 rounded-2xl bg-emerald-950/25 border border-emerald-500/30 space-y-1.5">
            <div className="flex items-center justify-between text-emerald-400">
              <span className="text-xs font-bold">السيولة المتاحة بالصندوق</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            </div>
            <div className="text-lg font-black text-emerald-400 font-mono">
              <PrivacyMaskedAmount id={`inv-det-liq-${selectedInvestor.id}`} value={investorWallet?.balance || 0} label={`سيولة: ${selectedInvestor.name}`} size="sm" />
            </div>
            <span className="text-[11px] text-emerald-500/80 block">جاهز للاستثمار أو السحب الفوري</span>
          </div>

          <div
            role="button"
            tabIndex={0}
            onClick={() => onSelectSubTab('WITHDRAWALS')}
            onKeyDown={handleCardKeyDown('WITHDRAWALS')}
            className={`text-right p-4 rounded-2xl bg-amber-950/20 space-y-1.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
              activeSubTab === 'WITHDRAWALS' ? 'border-2 border-amber-400 ring-2 ring-amber-500/20' : 'border border-amber-500/30 hover:border-amber-400/70'
            }`}
          >
            <div className="flex items-center justify-between text-amber-400">
              <span className="text-xs font-bold">المبالغ المسحوبة</span>
              <ArrowDownLeft className="w-4 h-4 text-amber-400 shrink-0" />
            </div>
            <div className="text-lg font-black text-amber-300 font-mono">
              <PrivacyMaskedAmount id={`inv-det-withdrawn-${selectedInvestor.id}`} value={totalWithdrawnAmount} label={`المسحوبات: ${selectedInvestor.name}`} size="sm" />
            </div>
            <div className="flex items-center justify-between text-[11px] text-amber-500/80">
              <span>{withdrawalsCount} حركات سحب نقدية</span>
              <span className="font-bold">عرض السجل ←</span>
            </div>
          </div>

          <div
            role="button"
            tabIndex={0}
            onClick={() => onSelectSubTab('PROFITS')}
            onKeyDown={handleCardKeyDown('PROFITS')}
            className={`text-right p-4 rounded-2xl bg-emerald-950/20 space-y-1.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
              activeSubTab === 'PROFITS'
                ? 'border-2 border-emerald-400 ring-2 ring-emerald-500/20'
                : 'border border-emerald-500/30 hover:border-emerald-400/70'
            }`}
          >
            <div className="flex items-center justify-between text-emerald-300">
              <span className="text-xs font-bold">الأرباح المستحصلة</span>
              <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
            </div>
            <div className="text-lg font-black text-emerald-300 font-mono">
              <PrivacyMaskedAmount id={`inv-det-profits-${selectedInvestor.id}`} value={selectedInvestor.totalProfitsEarned} label={`الأرباح: ${selectedInvestor.name}`} size="sm" />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 gap-2">
              <span className="truncate">
                {(selectedInvestor.totalProfitsWithdrawn || 0) > 0
                  ? `المتبقي بعد سحب ${formatNumber(selectedInvestor.totalProfitsWithdrawn || 0)} د.ع`
                  : 'صافي الأرباح المتبقية'}
              </span>
              <span className="text-emerald-400 font-bold shrink-0">عرض الكشف ←</span>
            </div>
            {(selectedInvestor.totalProfitsWithdrawn || 0) > (selectedInvestor.grossProfitsEarned || 0) && (
              <span className="text-[10.5px] text-rose-400 font-bold block">
                تجاوز سحب مسبق: -{formatNumber((selectedInvestor.totalProfitsWithdrawn || 0) - (selectedInvestor.grossProfitsEarned || 0))} د.ع
              </span>
            )}
            {(selectedInvestor.totalReferralCommissionsEarned || 0) > 0 && (
              <span className="text-[10.5px] text-amber-400/90 block">
                تشمل {formatNumber(selectedInvestor.totalReferralCommissionsEarned || 0)} د.ع عمولات إحالة
              </span>
            )}
          </div>

          <div
            role="button"
            tabIndex={0}
            onClick={() => onSelectSubTab('INVENTORY')}
            onKeyDown={handleCardKeyDown('INVENTORY')}
            className={`text-right p-4 rounded-2xl bg-slate-950/80 space-y-1.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
              activeSubTab === 'INVENTORY' ? 'border-2 border-amber-400 ring-2 ring-amber-500/20' : 'border border-slate-800 hover:border-amber-500/50'
            }`}
          >
            <div className="flex items-center justify-between text-slate-300">
              <span className="text-xs font-bold">بضاعة المخزن</span>
              <Boxes className="w-4 h-4 text-amber-400 shrink-0" />
            </div>
            <div className="text-lg font-black text-white font-mono">
              <PrivacyMaskedAmount id={`inv-det-invval-${selectedInvestor.id}`} value={totalInventoryValuation} label={`قيمة المخزون: ${selectedInvestor.name}`} size="sm" />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>{inStockItemsCount} متوفر من {inventoryItemsCount} مادة</span>
              <span className="text-amber-400 font-bold">عرض المخزن ←</span>
            </div>
          </div>

          <div
            role="button"
            tabIndex={0}
            onClick={() => onSelectSubTab('CONTRACTS')}
            onKeyDown={handleCardKeyDown('CONTRACTS')}
            className={`text-right p-4 rounded-2xl bg-teal-950/20 space-y-1.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
              activeSubTab === 'CONTRACTS' ? 'border-2 border-teal-400 ring-2 ring-teal-500/20' : 'border border-teal-500/30 hover:border-teal-400/70'
            }`}
          >
            <div className="flex items-center justify-between text-teal-300">
              <span className="text-xs font-bold">ذمم قيد السداد (له)</span>
              <FileText className="w-4 h-4 text-teal-400 shrink-0" />
            </div>
            <div className="text-lg font-black text-teal-300 font-mono">
              <PrivacyMaskedAmount id={`inv-det-activeinv-${selectedInvestor.id}`} value={investorRemainingIQD} label={`ذمم قيد السداد: ${selectedInvestor.name}`} size="sm" />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 gap-2">
              <span className="truncate">
                أصل: {formatNumber(investorPrincipalIQD)} + ربح: {formatNumber(investorProfitIQD)}
              </span>
              <span className="text-teal-300 font-bold shrink-0">{contractsCount} عقد ←</span>
            </div>
          </div>
        </div>

        {/* Compact Net Portfolio Valuation Bar */}
        <div className="p-4 rounded-2xl bg-slate-950/90 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-slate-300">صافي القيمة الدفترية الكلية للمحفظة</p>
            <p className="text-[11px] text-slate-500">السيولة المتاحة + قيمة البضاعة بالمخزن + أصل الديون القائمة</p>
          </div>
          <div className="text-lg font-black text-white font-mono">
            <PrivacyMaskedAmount id={`inv-det-totalnet-${selectedInvestor.id}`} value={totalNetPortfolioValuation} label={`صافي القيمة الكلية: ${selectedInvestor.name}`} size="sm" />
          </div>
        </div>

        {/* Referral Network Banner (Only when applicable) */}
        <InvestorReferralBanner selectedInvestor={selectedInvestor} allInvestors={allInvestors} />
      </div>
    </div>
  );
};
