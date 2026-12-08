'use client';

import React from 'react';
import { ArrowDownLeft, Coins, Printer, Share2, TrendingUp } from 'lucide-react';
import { LedgerTransaction } from '@/types/finance';
import { formatIQD } from '@/utils/formatters';
import { InvestorProfitsBreakdown } from '@/utils/investorProfits';
import { InvestorProfitLedgerRow } from '@/utils/investorProfitsLedger';

interface InvestorPortfolioProfitsLedgerProps {
  rows: InvestorProfitLedgerRow[];
  totalRowsInFilter: number;
  breakdown: InvestorProfitsBreakdown;
  onOpenWithdrawalReceipt?: (tx: LedgerTransaction) => void;
}

export const InvestorPortfolioProfitsLedger: React.FC<InvestorPortfolioProfitsLedgerProps> = ({
  rows,
  totalRowsInFilter,
  breakdown,
  onOpenWithdrawalReceipt,
}) => {
  const totalInDisplayed = rows.reduce((s, r) => s + (r.direction === 'IN' ? r.amountIQD : 0), 0);
  const totalOutDisplayed = rows.reduce((s, r) => s + (r.direction === 'OUT' ? r.amountIQD : 0), 0);

  return (
    <div className="space-y-4">
      {/* 4 Breakdown KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
        <div className="p-3.5 rounded-2xl bg-emerald-950/25 border border-emerald-500/30 space-y-1">
          <div className="flex items-center justify-between text-emerald-300 font-bold">
            <span>إجمالي أرباح الأقساط</span>
            <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
          </div>
          <p className="text-base font-black text-emerald-400 font-mono">
            +{formatIQD(breakdown.grossDirectProfitsIQD)} <span className="text-[10px] font-normal">د.ع</span>
          </p>
          <span className="text-[10.5px] text-slate-400 block">من الأقساط المسددة فعلياً</span>
        </div>

        <div className="p-3.5 rounded-2xl bg-purple-950/20 border border-purple-500/30 space-y-1">
          <div className="flex items-center justify-between text-purple-300 font-bold">
            <span>عمولات الإحالة المكتسبة</span>
            <Share2 className="w-4 h-4 text-purple-400 shrink-0" />
          </div>
          <p className="text-base font-black text-purple-300 font-mono">
            +{formatIQD(breakdown.grossReferralCommissionsIQD)} <span className="text-[10px] font-normal">د.ع</span>
          </p>
          <span className="text-[10.5px] text-slate-400 block">من المستثمرين المُحالين</span>
        </div>

        <div className="p-3.5 rounded-2xl bg-amber-950/20 border border-amber-500/30 space-y-1">
          <div className="flex items-center justify-between text-amber-300 font-bold">
            <span>إجمالي الأرباح المسحوبة</span>
            <ArrowDownLeft className="w-4 h-4 text-amber-400 shrink-0" />
          </div>
          <p className="text-base font-black text-amber-300 font-mono">
            -{formatIQD(breakdown.withdrawnProfitsIQD)} <span className="text-[10px] font-normal">د.ع</span>
          </p>
          <span className="text-[10.5px] text-slate-400 block">مخصومة من الأرباح المستحصلة</span>
        </div>

        <div
          className={`p-3.5 rounded-2xl space-y-1 ${
            breakdown.overdrawnProfitsIQD > 0
              ? 'bg-rose-950/30 border border-rose-500/40'
              : 'bg-teal-950/30 border border-teal-400/40'
          }`}
        >
          <div
            className={`flex items-center justify-between font-bold ${
              breakdown.overdrawnProfitsIQD > 0 ? 'text-rose-200' : 'text-teal-200'
            }`}
          >
            <span>{breakdown.overdrawnProfitsIQD > 0 ? 'صافي رصيد الأرباح (سحب مسبق)' : 'صافي الأرباح المتبقية'}</span>
            <Coins className={`w-4 h-4 shrink-0 ${breakdown.overdrawnProfitsIQD > 0 ? 'text-rose-400' : 'text-teal-400'}`} />
          </div>
          <p
            className={`text-base font-black font-mono ${
              breakdown.overdrawnProfitsIQD > 0 ? 'text-rose-400' : 'text-teal-300'
            }`}
          >
            {breakdown.netProfitsBalanceIQD < 0 ? '-' : ''}
            {formatIQD(Math.abs(breakdown.netProfitsBalanceIQD))} <span className="text-[10px] font-normal">د.ع</span>
          </p>
          <span
            className={`text-[10.5px] block ${
              breakdown.overdrawnProfitsIQD > 0 ? 'text-rose-300/90' : 'text-teal-400/80'
            }`}
          >
            {breakdown.overdrawnProfitsIQD > 0
              ? `تجاوز سحب مسبق بقيمة ${formatIQD(breakdown.overdrawnProfitsIQD)} د.ع • المتاح للسحب: 0 د.ع`
              : `إجمالي المحقق (${formatIQD(breakdown.grossProfitsEarnedIQD)}) − المسحوب`}
          </span>
        </div>
      </div>

      {/* Detailed Collected Profits Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-800">
        <table className="w-full text-right text-xs">
          <thead className="bg-slate-950 text-slate-400 text-[11px] font-bold border-b border-slate-800">
            <tr>
              <th className="py-3.5 px-3 text-center w-11">ت</th>
              <th className="py-3.5 px-3 text-center whitespace-nowrap">التاريخ</th>
              <th className="py-3.5 px-3 text-center whitespace-nowrap">الوصل / السند</th>
              <th className="py-3.5 px-3 whitespace-nowrap">نوع الحركة</th>
              <th className="py-3.5 px-4">المصدر والزبون والتفاصيل</th>
              <th className="py-3.5 px-4 text-center whitespace-nowrap">المبلغ (+ / −)</th>
              <th className="py-3.5 px-4 text-center whitespace-nowrap">رصيد الأرباح التراكمي</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 bg-slate-900/40">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-slate-500 text-xs">
                  لا توجد حركات أرباح أو سحوبات أرباح مطابقة للفلاتر الحالية
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => {
                const badgeCls =
                  row.category === 'INSTALLMENT_PROFIT'
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : row.category === 'REFERRAL_COMMISSION'
                    ? 'bg-purple-500/15 text-purple-300 border border-purple-500/30'
                    : 'bg-amber-500/15 text-amber-300 border border-amber-500/30';

                return (
                  <tr key={row.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-3 text-center font-mono font-bold text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="py-3.5 px-3 text-center font-mono text-slate-300 whitespace-nowrap">
                      <div>{row.date || '—'}</div>
                      {row.timeLabel && (
                        <span className="text-[10px] text-slate-500 block">{row.timeLabel}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-center font-mono whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 font-bold">
                        #{row.referenceNo}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <span className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold inline-block ${badgeCls}`}>
                        {row.categoryLabel}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      {row.borrowerName && (
                        <p className="font-bold text-white text-xs mb-0.5">
                          الزبون: {row.borrowerName}
                        </p>
                      )}
                      <p className="text-slate-300 text-[11px] leading-relaxed">{row.description}</p>
                      {row.category === 'INSTALLMENT_PROFIT' && row.grossInstallmentAmountIQD ? (
                        <div className="flex items-center gap-2 flex-wrap mt-1 text-[10px] font-mono text-slate-400">
                          <span>إجمالي القسط: {formatIQD(row.grossInstallmentAmountIQD)} د.ع</span>
                          <span className="text-slate-600">•</span>
                          <span>الأصل الراجع: {formatIQD(row.principalReturnedIQD || 0)} د.ع</span>
                          <span className="text-slate-600">•</span>
                          <span>حصة الشركة: {formatIQD(row.companyShareIQD || 0)} د.ع</span>
                        </div>
                      ) : null}
                      {row.category === 'PROFIT_WITHDRAWAL' && row.sourceTx && onOpenWithdrawalReceipt && (
                        <button
                          type="button"
                          onClick={() => onOpenWithdrawalReceipt(row.sourceTx!)}
                          className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-amber-400 border border-amber-500/30 text-[10px] font-bold cursor-pointer"
                        >
                          <Printer className="w-3 h-3" />
                          <span>طباعة سند الصرف</span>
                        </button>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center font-mono font-black text-sm whitespace-nowrap">
                      <span className={row.direction === 'IN' ? 'text-emerald-400' : 'text-amber-400'}>
                        {row.direction === 'IN' ? '+' : '-'}
                        {formatIQD(row.amountIQD)} <span className="text-[10px] font-normal">د.ع</span>
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center font-mono font-bold text-sm whitespace-nowrap">
                      <span className={row.runningBalanceAfterIQD < 0 ? 'text-rose-400' : 'text-white'}>
                        {row.runningBalanceAfterIQD < 0 ? '-' : ''}
                        {formatIQD(Math.abs(row.runningBalanceAfterIQD))}{' '}
                        <span className="text-[10px] font-normal text-slate-400">د.ع</span>
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="bg-slate-950/90 border-t-2 border-slate-700 font-bold">
              <tr>
                <td colSpan={5} className="py-3.5 px-4 text-slate-200 text-xs">
                  ملخص المعروض ({rows.length} من {totalRowsInFilter} حركة) • وارد أرباح:{' '}
                  <span className="text-emerald-400 font-mono">+{formatIQD(totalInDisplayed)} د.ع</span>
                  {' • '}مسحوب:{' '}
                  <span className="text-amber-400 font-mono">-{formatIQD(totalOutDisplayed)} د.ع</span>
                </td>
                <td className="py-3.5 px-4 text-center font-mono font-black text-sm whitespace-nowrap">
                  <span className={totalInDisplayed - totalOutDisplayed >= 0 ? 'text-emerald-400' : 'text-amber-400'}>
                    {totalInDisplayed - totalOutDisplayed >= 0 ? '+' : '-'}
                    {formatIQD(Math.abs(totalInDisplayed - totalOutDisplayed))} د.ع
                  </span>
                </td>
                <td
                  className={`py-3.5 px-4 text-center font-mono font-black text-sm whitespace-nowrap ${
                    breakdown.netProfitsBalanceIQD < 0 ? 'text-rose-400' : 'text-teal-300'
                  }`}
                >
                  {breakdown.netProfitsBalanceIQD < 0 ? '-' : ''}
                  {formatIQD(Math.abs(breakdown.netProfitsBalanceIQD))} د.ع
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
};
