'use client';

import React from 'react';
import { formatIQD } from '@/utils/formatters';
import { DailyCollectionRow, DailyCollectionSummary } from '@/utils/dailyCollections';

interface DailyCollectionsTableProps {
  rows: DailyCollectionRow[];
  summary: DailyCollectionSummary;
  targetDateKey: string;
}

export const DailyCollectionsTable: React.FC<DailyCollectionsTableProps> = ({
  rows,
  summary,
  targetDateKey,
}) => {
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-800">
      <table className="w-full text-right text-xs">
        <thead className="bg-slate-950 text-slate-400 text-[11px] font-bold border-b border-slate-800">
          <tr>
            <th className="py-3.5 px-3 text-center w-12">ت</th>
            <th className="py-3.5 px-4">اسم الزبون</th>
            <th className="py-3.5 px-4 text-center">المبلغ</th>
            <th className="py-3.5 px-4">المستثمر</th>
            <th className="py-3.5 px-4 text-center">الشركة</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/70 bg-slate-900/40">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={5} className="py-12 text-center text-slate-500 text-xs">
                لا توجد تحصيلات أقساط مسجّلة خلال يوم {targetDateKey} (00:00 – 23:59)
              </td>
            </tr>
          ) : (
            rows.map((row, idx) => (
              <tr key={row.id} className="hover:bg-slate-800/40 transition-colors">
                <td className="py-3.5 px-3 text-center font-mono font-bold text-slate-500">
                  {idx + 1}
                </td>
                <td className="py-3.5 px-4">
                  <p className="font-bold text-white text-sm">{row.borrowerName}</p>
                  <span className="text-[10.5px] text-slate-400 font-mono">
                    وصل #{row.referenceNo}
                    {row.timeLabel ? ` • ${row.timeLabel}` : ''}
                  </span>
                </td>
                <td className="py-3.5 px-4 text-center font-mono font-black text-amber-300 text-sm whitespace-nowrap">
                  {formatIQD(row.amountIQD)}{' '}
                  <span className="text-[10px] font-normal text-amber-400/80">د.ع</span>
                </td>
                <td className="py-3.5 px-4">
                  <p className="font-bold text-slate-200">{row.investorName}</p>
                  {row.isCompanyFunded ? (
                    <span className="text-[10px] text-slate-500">تمويل مباشر من الشركة</span>
                  ) : (
                    <div className="space-y-0.5 mt-0.5">
                      <span className="font-mono font-bold text-emerald-400 text-xs block">
                        {formatIQD(row.investorShareIQD)} د.ع
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono block">
                        أصل: {formatIQD(row.investorPrincipalIQD)} + ربح: {formatIQD(row.investorProfitIQD)}
                      </span>
                    </div>
                  )}
                </td>
                <td className="py-3.5 px-4 text-center whitespace-nowrap">
                  <span className="font-mono font-bold text-teal-300 text-sm block">
                    {formatIQD(row.companyShareIQD)}{' '}
                    <span className="text-[10px] font-normal text-teal-400/80">د.ع</span>
                  </span>
                  {row.referrerProfitIQD > 0 && (
                    <span className="text-[10px] text-slate-400 font-mono block mt-0.5">
                      صافي: {formatIQD(row.companyNetProfitIQD)} | محيل: {formatIQD(row.referrerProfitIQD)}
                    </span>
                  )}
                </td>
              </tr>
            ))
          )}
        </tbody>
        {rows.length > 0 && (
          <tfoot className="bg-slate-950/90 border-t-2 border-slate-700 font-bold">
            <tr>
              <td colSpan={2} className="py-3.5 px-4 text-white text-xs">
                الإجمالي ({summary.count} عملية تحصيل)
              </td>
              <td className="py-3.5 px-4 text-center font-mono font-black text-amber-300 text-sm whitespace-nowrap">
                {formatIQD(summary.totalAmountIQD)} د.ع
              </td>
              <td className="py-3.5 px-4 font-mono font-black text-emerald-400 text-sm whitespace-nowrap">
                <div>{formatIQD(summary.totalInvestorShareIQD)} د.ع</div>
                <div className="text-[10px] text-slate-400 font-normal">
                  أصل: {formatIQD(summary.totalInvestorPrincipalIQD)} + ربح: {formatIQD(summary.totalInvestorProfitIQD)}
                </div>
              </td>
              <td className="py-3.5 px-4 text-center font-mono font-black text-teal-300 text-sm whitespace-nowrap">
                {formatIQD(summary.totalCompanyShareIQD)} د.ع
              </td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
};
