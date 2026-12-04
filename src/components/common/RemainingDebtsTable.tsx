'use client';

import React from 'react';
import { Users, Building2, Wallet } from 'lucide-react';
import {
  InvestorRemainingDebtsResult,
  RemainingDebtPerspective,
} from '@/utils/investorRemainingDebts';

interface RemainingDebtsTableProps {
  result: InvestorRemainingDebtsResult;
  perspective: RemainingDebtPerspective;
  formatIQD: (amount: number | string) => string;
}

export const RemainingDebtsTable: React.FC<RemainingDebtsTableProps> = ({
  result,
  perspective,
  formatIQD,
}) => {
  const isInvestor = perspective === 'INVESTOR';
  const totalShare = isInvestor
    ? result.totals.investorRemainingShareIQD
    : result.totals.companyRemainingShareIQD;

  return (
    <div className="space-y-3">
      {/* Compact Header Summary Strip */}
      <div
        className={`p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
          isInvestor
            ? 'bg-teal-950/25 border-teal-500/30'
            : 'bg-indigo-950/25 border-indigo-500/30'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              isInvestor
                ? 'bg-teal-500/15 text-teal-400 border border-teal-500/30'
                : 'bg-indigo-500/15 text-indigo-400 border border-indigo-500/30'
            }`}
          >
            {isInvestor ? <Wallet className="w-4 h-4" /> : <Building2 className="w-4 h-4" />}
          </div>
          <div>
            <p className="font-bold text-white text-xs sm:text-sm">
              {isInvestor
                ? 'الديون المتبقية للمستثمر في ذمة الزبائن (كافة العقود القائمة)'
                : 'الديون المتبقية للشركة في ذمة الزبائن ضمن هذه المحفظة (كافة العقود القائمة)'}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {isInvestor
                ? `عدد الزبائن: ${result.totals.borrowersCount} • أصل رأس المال المتبقي: ${formatIQD(result.totals.remainingPrincipalIQD)} د.ع • ربح المستثمر المتبقي: ${formatIQD(result.totals.remainingInvestorProfitIQD)} د.ع`
                : `عدد الزبائن: ${result.totals.borrowersCount} • صافي حصة الشركة المتبقية: ${formatIQD(result.totals.companyNetProfitShareIQD)} د.ع${
                    result.totals.referrerProfitShareIQD > 0
                      ? ` • عمولات إحالة مؤجلة: ${formatIQD(result.totals.referrerProfitShareIQD)} د.ع`
                      : ''
                  }`}
            </p>
          </div>
        </div>

        <div className="text-left">
          <span className="text-[10px] text-slate-400 block">
            {isInvestor ? 'إجمالي المتبقي للمستثمر' : 'إجمالي المتبقي للشركة'}
          </span>
          <span
            className={`text-base sm:text-lg font-black font-mono ${
              isInvestor ? 'text-teal-400' : 'text-indigo-400'
            }`}
          >
            {formatIQD(totalShare)} د.ع
          </span>
        </div>
      </div>

      {result.rows.length === 0 ? (
        <div className="text-center py-16 text-slate-500 space-y-3 bg-slate-950/40 rounded-2xl border border-slate-800">
          <Users className="w-12 h-12 mx-auto text-slate-600 stroke-[1.5]" />
          <p className="text-xs">
            {isInvestor
              ? 'لا توجد ديون متبقية للمستثمر في ذمة الزبائن حالياً'
              : 'لا توجد ديون متبقية للشركة في ذمة الزبائن ضمن هذه المحفظة حالياً'}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-800/80">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-950 text-slate-400 text-[11px] font-semibold border-b border-slate-800">
              <tr>
                <th className="py-3 px-3 w-12 text-center">ت</th>
                <th className="py-3 px-3.5">اسم الزبون</th>
                <th className="py-3 px-3.5 text-center whitespace-nowrap">المبلغ الكلي</th>
                <th className="py-3 px-3.5 text-center whitespace-nowrap">المبلغ المسدد</th>
                <th className="py-3 px-3.5 text-center whitespace-nowrap">المبلغ المتبقي</th>
                <th className="py-3 px-3.5 text-center whitespace-nowrap">
                  {isInvestor ? 'المتبقي للمستثمر' : 'المتبقي للشركة'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 bg-slate-900/40">
              {result.rows.map((row, idx) => {
                const shareValue = isInvestor
                  ? row.investorRemainingShareIQD
                  : row.companyRemainingShareIQD;
                return (
                  <tr
                    key={row.borrowerId || `${row.borrowerName}-${idx}`}
                    className="hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-3 text-center font-bold text-slate-500">{idx + 1}</td>
                    <td className="py-3.5 px-3.5">
                      <div className="space-y-0.5">
                        <span className="font-bold text-white text-sm block">{row.borrowerName}</span>
                        <div className="flex items-center gap-2 text-[10.5px] text-slate-400 flex-wrap">
                          <span className="bg-slate-800 text-slate-300 px-2 py-0.5 rounded text-[10px]">
                            {row.contractsCount} {row.contractsCount > 1 ? 'عقود' : 'عقد'}
                          </span>
                          {row.itemsSummary && (
                            <span className="text-slate-400">{row.itemsSummary}</span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-3.5 text-center font-mono font-bold text-slate-200 whitespace-nowrap">
                      {formatIQD(row.totalAmountIQD)} د.ع
                    </td>
                    <td className="py-3.5 px-3.5 text-center font-mono font-bold text-sky-400 whitespace-nowrap">
                      {formatIQD(row.paidAmountIQD)} د.ع
                    </td>
                    <td className="py-3.5 px-3.5 text-center font-mono font-bold text-amber-400 whitespace-nowrap">
                      {formatIQD(row.remainingAmountIQD)} د.ع
                    </td>
                    <td className="py-3.5 px-3.5 text-center whitespace-nowrap">
                      <div className="inline-flex flex-col items-center">
                        <span
                          className={`font-mono font-black text-sm px-2.5 py-1 rounded-lg border ${
                            isInvestor
                              ? 'text-teal-300 bg-teal-500/10 border-teal-500/25'
                              : 'text-indigo-300 bg-indigo-500/10 border-indigo-500/25'
                          }`}
                        >
                          {formatIQD(shareValue)} د.ع
                        </span>
                        {isInvestor ? (
                          <span className="text-[10px] text-slate-400 mt-1">
                            أصل: {formatIQD(row.remainingPrincipalIQD)} + ربح: {formatIQD(row.remainingInvestorProfitIQD)}
                          </span>
                        ) : row.referrerProfitShareIQD > 0 ? (
                          <span className="text-[10px] text-slate-400 mt-1">
                            صافي: {formatIQD(row.companyNetProfitShareIQD)} | محيل: {formatIQD(row.referrerProfitShareIQD)}
                          </span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-slate-950 font-bold border-t-2 border-slate-700/80">
              <tr>
                <td colSpan={2} className="py-3.5 px-3.5 text-white text-xs">
                  الإجمالي الكلي ({result.totals.borrowersCount} زبون • {result.totals.contractsCount} عقد)
                </td>
                <td className="py-3.5 px-3.5 text-center font-mono text-slate-200 whitespace-nowrap">
                  {formatIQD(result.totals.totalAmountIQD)} د.ع
                </td>
                <td className="py-3.5 px-3.5 text-center font-mono text-sky-400 whitespace-nowrap">
                  {formatIQD(result.totals.paidAmountIQD)} د.ع
                </td>
                <td className="py-3.5 px-3.5 text-center font-mono text-amber-400 whitespace-nowrap">
                  {formatIQD(result.totals.remainingAmountIQD)} د.ع
                </td>
                <td
                  className={`py-3.5 px-3.5 text-center font-mono font-black text-sm whitespace-nowrap ${
                    isInvestor ? 'text-teal-400' : 'text-indigo-400'
                  }`}
                >
                  {formatIQD(totalShare)} د.ع
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
};
