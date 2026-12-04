'use client';

import React, { useState } from 'react';
import { Search, Users, X } from 'lucide-react';
import { Investor } from '@/types/finance';
import { formatNumber } from '@/utils/formatters';

interface InvestorSelectorBarProps {
  capitalInvestors: Investor[];
  selectedInvestorId: string;
  isInvestorHidden: (investorId: string) => boolean;
  onSelectInvestor: (investorId: string) => void;
}

export const InvestorSelectorBar: React.FC<InvestorSelectorBarProps> = ({
  capitalInvestors,
  selectedInvestorId,
  isInvestorHidden,
  onSelectInvestor,
}) => {
  const [investorSearch, setInvestorSearch] = useState('');

  const visibleInvestors = investorSearch.trim()
    ? capitalInvestors.filter((inv) => inv.name.toLowerCase().includes(investorSearch.trim().toLowerCase()))
    : capitalInvestors;

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5 space-y-2.5 shadow-lg">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
          <Users className="w-4 h-4 text-emerald-400" />
          <span>اختر المستثمر لاستعراض محفظته ({capitalInvestors.length})</span>
        </div>
        {capitalInvestors.length > 4 && (
          <div className="relative w-full sm:w-64">
            <input
              type="text"
              value={investorSearch}
              onChange={(e) => setInvestorSearch(e.target.value)}
              placeholder="بحث سريع باسم المستثمر..."
              className="w-full px-3 py-1.5 pr-8 pl-7 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-emerald-400"
            />
            <Search className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            {investorSearch && (
              <button
                type="button"
                onClick={() => setInvestorSearch('')}
                className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {visibleInvestors.map((inv) => {
          const isSelected = inv.id === selectedInvestorId;
          const invHidden = isInvestorHidden(inv.id);
          return (
            <button
              key={inv.id}
              type="button"
              onClick={() => onSelectInvestor(inv.id)}
              className={`shrink-0 px-3.5 py-2.5 rounded-xl border text-right transition-all cursor-pointer flex items-center gap-3 ${
                isSelected
                  ? 'bg-emerald-500/15 border-emerald-400 shadow-md shadow-emerald-500/10'
                  : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 hover:bg-slate-800/60'
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className={`font-bold text-xs ${isSelected ? 'text-white' : 'text-slate-200'}`}>
                    {invHidden ? '••••••••' : inv.name}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 font-bold text-[10px]">
                    %{inv.contract.investorSharePercent}
                  </span>
                </div>
                <div className="text-[10.5px] text-slate-400 mt-0.5 flex items-center gap-2 font-mono">
                  <span>رأس المال: {invHidden ? '••••' : formatNumber(inv.totalCapitalDeposited)}</span>
                  <span className="text-slate-600">|</span>
                  <span className="text-emerald-400">سيولة: {invHidden ? '••••' : formatNumber(inv.availableLiquidity)}</span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface InvestorReferralBannerProps {
  selectedInvestor: Investor;
  allInvestors: Investor[];
}

export const InvestorReferralBanner: React.FC<InvestorReferralBannerProps> = ({
  selectedInvestor,
  allInvestors,
}) => {
  const referredInvestors = allInvestors.filter(
    (inv) => inv.contract.referrerId === selectedInvestor.id || inv.referredById === selectedInvestor.id
  );
  const totalRefCommissions = selectedInvestor.totalReferralCommissionsEarned || 0;
  const isReferrer = referredInvestors.length > 0;
  const wasReferred = Boolean(selectedInvestor.contract.referrerId || selectedInvestor.referredById);
  const referrer = wasReferred
    ? allInvestors.find((i) => i.id === (selectedInvestor.contract.referrerId || selectedInvestor.referredById))
    : null;

  if (!isReferrer && !wasReferred && !selectedInvestor.isReferralPartner) return null;

  return (
    <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950/30 border border-indigo-500/30 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <h4 className="font-bold text-white text-xs sm:text-sm">نظام الإحالة واستقطاب رؤوس الأموال</h4>
            <p className="text-[11px] text-slate-400">
              {selectedInvestor.isReferralPartner
                ? 'شريك إحالة معتمد'
                : isReferrer
                ? `مُحيل معتمد استقطب (${referredInvestors.length}) مستثمرين`
                : `مستقطَب بواسطة: ${referrer?.name || selectedInvestor.contract.referrerName || selectedInvestor.referredByName || 'شريك إحالة'}`}
            </p>
          </div>
        </div>
        <div className="text-left sm:text-right">
          <span className="text-[10px] text-slate-400 block">عمولات الإحالة المستحصلة:</span>
          <strong className="text-emerald-400 font-mono text-sm">{formatNumber(totalRefCommissions)} د.ع</strong>
        </div>
      </div>

      {isReferrer && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {referredInvestors.map((refInv) => (
            <div key={refInv.id} className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-xs flex items-center justify-between">
              <span className="font-bold text-white">{refInv.name}</span>
              <span className="px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400 font-bold text-[10px] font-mono">
                %{refInv.contract.referrerSharePercent || refInv.referralSharePercent || 0}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
