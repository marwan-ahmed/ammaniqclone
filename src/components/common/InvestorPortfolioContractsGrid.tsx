'use client';

import React from 'react';
import { Printer } from 'lucide-react';
import { InventoryItem, LedgerTransaction } from '@/types/finance';
import { PrivacyMaskedAmount } from '@/components/common/PrivacyMaskedAmount';
import { PrivacyMaskedText } from '@/components/common/PrivacyMaskedText';
import { getContractNumber } from '@/components/common/ContractDocumentHubModal';
import { EnrichedInvestorContract, isInventoryItemInStock } from '@/utils/investorPortfolioDetails';
import { formatNumber } from '@/utils/formatters';

interface InvestorPortfolioContractsGridProps {
  entries: EnrichedInvestorContract[];
}

export const InvestorPortfolioContractsGrid: React.FC<InvestorPortfolioContractsGridProps> = ({
  entries,
}) => {
  if (entries.length === 0) {
    return (
      <div className="p-10 rounded-2xl bg-slate-950/40 border border-slate-800 text-center text-slate-400 text-xs">
        لا توجد عقود تقسيط مطابقة للفلاتر الحالية
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
      {entries.map((entry) => {
        const { contract: c } = entry;
        const statusBadge =
          entry.computedStatus === 'COMPLETED'
            ? { label: 'مسدّد بالكامل', cls: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30' }
            : entry.computedStatus === 'OVERDUE'
            ? { label: `متأخر (${entry.overdueInstallmentsCount})`, cls: 'bg-rose-500/15 text-rose-300 border border-rose-500/30' }
            : { label: 'عقد نشط', cls: 'bg-blue-500/15 text-blue-300 border border-blue-500/30' };

        return (
          <div
            key={c.id}
            className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 hover:border-slate-700 transition-colors space-y-3 text-xs"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-800/70 pb-2.5">
              <div className="min-w-0">
                <div className="font-bold text-white text-sm flex items-center gap-1.5 flex-wrap">
                  <span className="text-teal-400 font-mono">#{getContractNumber(c)}</span>
                  <span>—</span>
                  <PrivacyMaskedText id={`inv-det-loan-name-${c.id}`} text={c.borrowerName} as="span" className="text-white" />
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5 truncate">{c.inventoryItemName || 'مادة ممولة'}</p>
              </div>
              <span className={`px-2.5 py-0.5 rounded-full font-bold text-[10.5px] shrink-0 ${statusBadge.cls}`}>
                {statusBadge.label}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="bg-slate-900 p-2 rounded-xl border border-slate-800">
                <span className="text-slate-400 block text-[10px] mb-0.5">مبلغ التقسيط</span>
                <PrivacyMaskedAmount id={`inv-det-loan-price-${c.id}`} value={c.totalSalePriceIQD} label={`سعر البيع: ${c.borrowerName}`} size="sm" hideIcon />
              </div>
              <div className="bg-slate-900 p-2 rounded-xl border border-slate-800">
                <span className="text-slate-400 block text-[10px] mb-0.5">المسدد</span>
                <span className="text-sky-400 font-bold">
                  <PrivacyMaskedAmount id={`inv-det-loan-paid-${c.id}`} value={entry.paidAmountIQD} label={`المسدد: ${c.borrowerName}`} size="sm" hideIcon />
                </span>
              </div>
              <div className="bg-slate-900 p-2 rounded-xl border border-slate-800">
                <span className="text-slate-400 block text-[10px] mb-0.5">المتبقي الكلي</span>
                <span className="text-amber-400 font-bold">
                  <PrivacyMaskedAmount id={`inv-det-loan-rem-${c.id}`} value={entry.remainingTotalIQD} label={`المتبقي: ${c.borrowerName}`} size="sm" hideIcon />
                </span>
              </div>
              <div className="bg-teal-950/25 p-2 rounded-xl border border-teal-500/25">
                <span className="text-teal-300 block text-[10px] mb-0.5">متبقي للمستثمر</span>
                <span className="text-teal-300 font-bold">
                  <PrivacyMaskedAmount id={`inv-det-loan-invrem-${c.id}`} value={entry.investorRemainingIQD} label={`متبقي للمستثمر: ${c.borrowerName}`} size="sm" hideIcon />
                </span>
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[10.5px] text-slate-400">
                <span>
                  الأقساط المسددة: <strong className="text-white font-mono">{entry.paidInstallmentsCount}/{entry.totalInstallmentsCount}</strong> • القسط الشهري:{' '}
                  <strong className="text-slate-200 font-mono">{formatNumber(c.monthlyInstallmentIQD)} د.ع</strong>
                </span>
                <span className="font-mono font-bold text-emerald-400">{entry.progressPercent}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    entry.computedStatus === 'COMPLETED' ? 'bg-emerald-400' : entry.computedStatus === 'OVERDUE' ? 'bg-rose-400' : 'bg-teal-400'
                  }`}
                  style={{ width: `${entry.progressPercent}%` }}
                />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const InvestorPortfolioInventoryGrid: React.FC<{ items: InventoryItem[] }> = ({ items }) => {
  if (items.length === 0) {
    return (
      <div className="p-10 rounded-2xl bg-slate-950/40 border border-slate-800 text-center text-slate-400 text-xs">
        لا توجد مواد مطابقة للفلاتر الحالية
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {items.map((item) => {
        const inStock = isInventoryItemInStock(item);
        return (
          <div key={item.id} className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-3 text-xs">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-bold text-white text-sm truncate">{item.name}</p>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    inStock
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {inStock ? `متوفر (${item.quantity})` : 'مموّل بالكامل'}
                </span>
              </div>
              <p className="text-slate-400 text-[11px] truncate">
                رمز المادة: <span className="font-mono text-amber-300">{item.sku}</span> • التصنيف: {item.category}
              </p>
            </div>
            <div className="text-left shrink-0">
              <PrivacyMaskedAmount id={`inv-det-item-cost-${item.id}`} value={item.totalCostIQD} label={`تكلفة المادة: ${item.name}`} size="sm" />
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const InvestorPortfolioWithdrawalsList: React.FC<{
  withdrawals: LedgerTransaction[];
  onOpenReceipt: (tx: LedgerTransaction) => void;
}> = ({ withdrawals, onOpenReceipt }) => {
  if (withdrawals.length === 0) {
    return (
      <div className="p-10 rounded-2xl bg-slate-950/40 border border-slate-800 text-center text-slate-400 text-xs">
        لا توجد أي حركات سحب نقدية مسجلة لهذه المحفظة حتى الآن (0 د.ع)
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {withdrawals.map((tx) => (
        <div key={tx.id} className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-amber-400 font-bold bg-amber-500/10 px-2 py-0.5 rounded-lg border border-amber-500/20">
                {tx.referenceNo || 'سند صرف'}
              </span>
              <span className="text-slate-400 text-[11px] font-mono">{tx.date}</span>
              <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 text-[10px]">
                {tx.description?.includes('أرباح') ? 'سحب أرباح' : tx.description?.includes('رأس') ? 'سحب رأس مال' : 'سحب نقدي'}
              </span>
            </div>
            <p className="text-slate-300 text-[11px]">{tx.description}</p>
          </div>
          <div className="flex items-center gap-3 self-end sm:self-center shrink-0">
            <span className="font-mono font-bold text-amber-400 text-sm">
              -{formatNumber(tx.amountIQD)} د.ع
            </span>
            <button
              type="button"
              onClick={() => onOpenReceipt(tx)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-amber-400 border border-slate-800 hover:border-amber-500/30 transition-all flex items-center gap-1.5 text-[11px] font-bold cursor-pointer"
              title="عرض وطباعة سند الصرف A5"
            >
              <Printer className="w-3.5 h-3.5 text-amber-400" />
              <span>طباعة السند</span>
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};
