'use client';

import React from 'react';
import { Users } from 'lucide-react';
import { CompanyRemainingDebtRow, CompanyRemainingDebtsResult } from '@/utils/companyRemainingDebts';
import { PrivacyMaskedAmount } from '@/components/common/PrivacyMaskedAmount';
import { PrivacyMaskedText } from '@/components/common/PrivacyMaskedText';
import { formatNumber } from '@/utils/formatters';

interface CompanyRemainingDebtsTableProps {
  rows: CompanyRemainingDebtRow[];
  totals: CompanyRemainingDebtsResult['totals'];
  startIndex: number;
  isPrivacyActive: boolean;
}

export const CompanyRemainingDebtsTable: React.FC<CompanyRemainingDebtsTableProps> = ({
  rows,
  totals,
  startIndex,
  isPrivacyActive,
}) => {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-right text-xs">
        <thead>
          <tr className="bg-slate-950/80 text-slate-400 border-b border-slate-800 font-bold">
            <th className="p-3.5 text-center w-12">ت</th>
            <th className="p-3.5">اسم الزبون</th>
            <th className="p-3.5">المستثمر المموّل</th>
            <th className="p-3.5 text-center whitespace-nowrap">المبلغ الكلي</th>
            <th className="p-3.5 text-center whitespace-nowrap">المسدد</th>
            <th className="p-3.5 text-center whitespace-nowrap">المتبقي الكلي</th>
            <th className="p-3.5 text-center text-indigo-300 whitespace-nowrap">المتبقي للشركة</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/60 font-medium">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={7} className="p-12 text-center text-slate-500">
                <Users className="w-10 h-10 mx-auto text-slate-600 mb-2 opacity-50" />
                <p className="text-sm font-semibold">لا توجد ذمم متبقية للشركة مطابقة لنتائج البحث</p>
              </td>
            </tr>
          ) : (
            rows.map((row, idx) => (
              <tr key={row.borrowerId || `${row.borrowerName}-${idx}`} className="hover:bg-slate-800/40 transition-colors">
                <td className="p-3.5 text-center font-mono font-bold text-slate-500">{startIndex + idx + 1}</td>
                <td className="p-3.5">
                  <PrivacyMaskedText
                    id={`comp-debt-borrower-${row.borrowerId}`}
                    text={row.borrowerName}
                    as="span"
                    className="font-bold text-white text-sm block"
                  />
                  <div className="flex items-center gap-2 text-[10.5px] text-slate-400 mt-0.5 flex-wrap">
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">
                      {row.contractsCount} {row.contractsCount > 1 ? 'عقود' : 'عقد'}
                    </span>
                    {row.itemsSummary && <span className="truncate max-w-xs">{row.itemsSummary}</span>}
                  </div>
                </td>
                <td className="p-3.5 text-slate-300 font-semibold whitespace-nowrap">
                  <PrivacyMaskedText
                    id={`comp-debt-inv-${row.borrowerId}`}
                    text={row.investorNames}
                    as="span"
                    className="text-slate-300"
                  />
                </td>
                <td className="p-3.5 text-center whitespace-nowrap">
                  <PrivacyMaskedAmount
                    id={`comp-debt-total-${row.borrowerId}`}
                    value={row.totalAmountIQD}
                    label={`إجمالي عقد: ${row.borrowerName}`}
                    size="sm"
                    hideIcon
                  />
                </td>
                <td className="p-3.5 text-center text-sky-400 whitespace-nowrap">
                  <PrivacyMaskedAmount
                    id={`comp-debt-paid-${row.borrowerId}`}
                    value={row.paidAmountIQD}
                    label={`المسدد: ${row.borrowerName}`}
                    size="sm"
                    hideIcon
                  />
                </td>
                <td className="p-3.5 text-center text-amber-400 whitespace-nowrap">
                  <PrivacyMaskedAmount
                    id={`comp-debt-rem-${row.borrowerId}`}
                    value={row.remainingAmountIQD}
                    label={`المتبقي: ${row.borrowerName}`}
                    size="sm"
                    hideIcon
                  />
                </td>
                <td className="p-3.5 text-center whitespace-nowrap">
                  <div className="inline-flex flex-col items-center">
                    <span className="px-2.5 py-1 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-indigo-300 font-black">
                      <PrivacyMaskedAmount
                        id={`comp-debt-share-${row.borrowerId}`}
                        value={row.companyRemainingShareIQD}
                        label={`حصة الشركة: ${row.borrowerName}`}
                        size="sm"
                        hideIcon
                      />
                    </span>
                    {!isPrivacyActive && row.referrerProfitIQD > 0 && (
                      <span className="text-[10px] text-slate-400 mt-1">
                        صافي: {formatNumber(row.companyNetProfitIQD)} | محيل: {formatNumber(row.referrerProfitIQD)}
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
        {totals.borrowersCount > 0 && (
          <tfoot className="bg-slate-950 border-t-2 border-slate-700/80 font-bold">
            <tr>
              <td colSpan={3} className="p-3.5 text-white text-xs">
                الإجمالي الكلي ({totals.borrowersCount} زبون • {totals.contractsCount} عقد)
              </td>
              <td className="p-3.5 text-center text-slate-200 whitespace-nowrap">
                <PrivacyMaskedAmount id="comp-debt-foot-total" value={totals.totalAmountIQD} size="sm" hideIcon />
              </td>
              <td className="p-3.5 text-center text-sky-400 whitespace-nowrap">
                <PrivacyMaskedAmount id="comp-debt-foot-paid" value={totals.paidAmountIQD} size="sm" hideIcon />
              </td>
              <td className="p-3.5 text-center text-amber-400 whitespace-nowrap">
                <PrivacyMaskedAmount id="comp-debt-foot-rem" value={totals.remainingAmountIQD} size="sm" hideIcon />
              </td>
              <td className="p-3.5 text-center text-indigo-300 font-black whitespace-nowrap">
                <PrivacyMaskedAmount id="comp-debt-foot-share" value={totals.companyRemainingShareIQD} size="sm" hideIcon />
              </td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
};
