'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  Trash2,
  X,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Lock,
  Eye,
  EyeOff,
  Coins,
  FileText,
  Boxes,
  Loader2
} from 'lucide-react';
import { Investor, InvestorLiabilitiesAudit, Wallet, InstallmentContract, InventoryItem } from '@/types/finance';
import type { SimulationStore } from '@/services/simulation';
import { authFetch } from '@/lib/authFetch';

export const formatIQD = (amount: number | string): string => {
  if (amount === undefined || amount === null || amount === '') return '0';
  const num = typeof amount === 'string' ? parseFloat(amount.replace(/[^\d.-]/g, '')) : amount;
  if (isNaN(num)) return '0';
  const parts = Math.round(num).toString().split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return parts.join('.');
};

interface DeleteInvestorModalProps {
  isOpen: boolean;
  onClose: () => void;
  investor: Investor | null;
  store: SimulationStore | null;
  onDeleteInvestor?: (investorId: string, passcode: string) => Promise<{ success: boolean; message: string }>;
  onDeleted?: (investor: Investor) => void;
}

export const DeleteInvestorModal: React.FC<DeleteInvestorModalProps> = ({
  isOpen,
  onClose,
  investor,
  store,
  onDeleteInvestor,
  onDeleted
}) => {
  const [passcode, setPasscode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Handle ESC key to close modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, isSubmitting]);

  // Compute live liabilities audit
  const audit: InvestorLiabilitiesAudit = useMemo(() => {
    if (!investor) {
      return {
        canDelete: false,
        reasons: ['لم يتم تحديد المستثمر'],
        activeContractsCount: 0,
        completedContractsCount: 0,
        totalContractsCount: 0,
        remainingContractsDebtIQD: 0,
        activeDirectDebtsCount: 0,
        completedDirectDebtsCount: 0,
        relatedTransactionsCount: 0,
        walletBalanceIQD: 0,
        inventoryItemsCount: 0,
        totalInventoryUnits: 0,
        referredInvestorsCount: 0
      };
    }

    // Prefer store method if available
    if (store && typeof store.checkInvestorLiabilities === 'function') {
      return store.checkInvestorLiabilities(investor.id);
    }

    // Direct computation fallback
    const contracts: InstallmentContract[] = Array.isArray(store?.contracts) ? store.contracts : [];
    const wallets: Wallet[] = Array.isArray(store?.wallets) ? store.wallets : [];
    const inventory: InventoryItem[] = Array.isArray(store?.inventory) ? store.inventory : [];
    const investorsList: Investor[] = Array.isArray(store?.investors) ? store.investors : [];

    const invContracts = contracts.filter((c) => c.investorId === investor.id);
    const activeContracts = invContracts.filter((c) => {
      const hasSchedules = Array.isArray(c.schedules) && c.schedules.length > 0;
      if (hasSchedules) return c.schedules.some((s) => s.status !== 'PAID');
      return c.status !== 'COMPLETED';
    });
    const completedContractsCount = invContracts.length - activeContracts.length;

    const remainingContractsDebtIQD = activeContracts.reduce((sum, c) => {
      const unpaid = Array.isArray(c.schedules)
        ? c.schedules.filter((s) => s.status !== 'PAID').reduce((sSum, s) => sSum + (s.amountIQD || 0), 0)
        : (c.financedAmountIQD || 0);
      return sum + unpaid;
    }, 0);

    const invDirectDebts = Array.isArray(store?.directDebts)
      ? store.directDebts.filter((d) => d.investorId === investor.id)
      : [];
    const activeDirectDebts = invDirectDebts.filter((d) => {
      const hasSchedules = Array.isArray(d.schedules) && d.schedules.length > 0;
      if (hasSchedules) return d.schedules.some((s) => s.status !== 'PAID');
      return d.status !== 'COMPLETED';
    });
    const completedDirectDebtsCount = invDirectDebts.length - activeDirectDebts.length;

    const invWallets = wallets.filter((wallet) => wallet.id === investor.walletId || wallet.ownerId === investor.id);
    const invWalletIds = new Set(invWallets.map((w) => w.id));
    const walletBalanceIQD = invWallets.reduce((sum, w) => sum + Number(w.balance || 0), 0);

    const invItems = inventory.filter((item) => item.investorId === investor.id && (item.quantity || 0) > 0);
    const totalInventoryUnits = invItems.reduce((sum, item) => sum + (item.quantity || 0), 0);

    const referred = investorsList.filter((other) => other.contract?.referrerId === investor.id);

    const relatedTransactionsCount = Array.isArray(store?.transactions)
      ? store.transactions.filter(
          (tx) =>
            tx.investorId === investor.id ||
            invWalletIds.has(tx.fromWalletId) ||
            invWalletIds.has(tx.toWalletId)
        ).length
      : 0;

    const reasons: string[] = [];
    if (activeContracts.length > 0 || remainingContractsDebtIQD > 0) {
      reasons.push(
        `يوجد ${activeContracts.length} عقود تقسيط نشطة جارية بذمة المستثمر بإجمالي متبقي غير مسدد قدره (${formatIQD(remainingContractsDebtIQD)} د.ع)`
      );
    }

    if (activeDirectDebts.length > 0) {
      reasons.push(
        `يوجد (${activeDirectDebts.length}) ديون مباشرة جارية ونشطة في دفتر الديون باسم المستثمر`
      );
    }

    if (walletBalanceIQD > 0) {
      reasons.push(
        `توجد سيولة نقدية متبقية بالصندوق قدرها (${formatIQD(walletBalanceIQD)} د.ع) يجب سحبها وتصفية الصندوق أولاً`
      );
    } else if (walletBalanceIQD < 0) {
      reasons.push(
        `محفظة المستثمر مكشوفة/مدينة للشركة بمبلغ (${formatIQD(Math.abs(walletBalanceIQD))} د.ع) يجب تسويته أولاً`
      );
    }

    if (totalInventoryUnits > 0) {
      reasons.push(
        `توجد بضائع مسجلة باسم المستثمر بالمخزن بعدد (${totalInventoryUnits} قطعة) لم تُبع بعد`
      );
    }

    if (referred.length > 0) {
      reasons.push(
        `المستثمر مسجل كجهة إحالة لـ (${referred.length}) مستثمرين نشطين بالشبكة`
      );
    }

    return {
      canDelete: reasons.length === 0,
      reasons,
      activeContractsCount: activeContracts.length,
      completedContractsCount,
      totalContractsCount: invContracts.length,
      remainingContractsDebtIQD,
      activeDirectDebtsCount: activeDirectDebts.length,
      completedDirectDebtsCount,
      relatedTransactionsCount,
      walletBalanceIQD,
      inventoryItemsCount: invItems.length,
      totalInventoryUnits,
      referredInvestorsCount: referred.length
    };
  }, [investor, store]);

  if (!isOpen || !investor) return null;

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (!audit.canDelete) {
      setErrorMessage('لا يمكن حذف المستثمر لوجود التزامات وذمم مالية قائمة.');
      return;
    }

    const trimmedPasscode = passcode.trim();
    if (!trimmedPasscode) {
      setErrorMessage('يرجى إدخال كلمة مرور الحذف للمتابعة.');
      return;
    }

    setIsSubmitting(true);

    try {
      if (onDeleteInvestor) {
        const result = await onDeleteInvestor(investor.id, trimmedPasscode);
        if (!result.success) {
          setErrorMessage(result.message || 'تعذر حذف المستثمر');
          setIsSubmitting(false);
          return;
        }
      } else {
        // Fallback when rendered standalone without page-level handler
        const res = await authFetch('/api/investors', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            investorId: investor.id,
            passcode: trimmedPasscode,
            deletedBy: 'مدير النظام'
          })
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) {
          setErrorMessage(json.error || json.message || 'تعذر حذف المستثمر في قاعدة البيانات');
          setIsSubmitting(false);
          return;
        }
        if (store && typeof store.deleteInvestor === 'function') {
          store.deleteInvestor(investor.id, trimmedPasscode, 'مدير النظام');
        }
      }

      if (onDeleted) {
        onDeleted(investor);
      }
      setPasscode('');
      setErrorMessage('');
      setIsSubmitting(false);
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء معالجة الحذف';
      setErrorMessage(msg);
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200"
      dir="rtl"
    >
      <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center font-bold shrink-0 ${
                audit.canDelete
                  ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                  : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
              }`}
            >
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-white text-base tracking-tight flex items-center gap-2">
                <span>تدقيق ذمة المستثمر قبل الحذف</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                المستثمر: <strong className="text-white">{investor.name}</strong> ({investor.phone})
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            disabled={isSubmitting}
            className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs">
          {/* Status Banner */}
          {audit.canDelete ? (
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5 text-right">
              <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>تم التحقق: براءة ذمة تامة 100%</span>
              </div>
              <p className="text-slate-300 text-xs leading-relaxed">
                المستثمر ليس بذمته أي عقود تقسيط نشطة، ورصيد المحفظة مصفّر بالكامل، ولا توجد بضائع مسجلة باسمه بالمخزن. الحساب مؤهل للحذف والأرشفة بأمان.
              </p>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 space-y-2 text-right">
              <div className="flex items-center gap-2 text-rose-400 font-bold text-sm">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <span>لا يمكن الحذف: توجد ذمم والتزامات مالية قائمة</span>
              </div>
              <p className="text-slate-300 text-xs leading-relaxed">
                للحفاظ على توازن الصناديق وحقوق المستثمر، يمنع النظام حذف أي حساب استثماري حتى تتم تصفية كافة الالتزامات المالية المرتبطة به المبينة أدناه.
              </p>
            </div>
          )}

          {/* Audit Breakdown Checklist Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {/* 1. Contracts */}
            <div
              className={`p-3 rounded-2xl border ${
                audit.activeContractsCount === 0
                  ? 'bg-slate-950/70 border-slate-800'
                  : 'bg-rose-950/20 border-rose-500/30'
              } space-y-1`}
            >
              <div className="flex items-center justify-between text-slate-400">
                <span className="font-semibold text-[11px]">عقود التقسيط</span>
                <FileText className={`w-3.5 h-3.5 ${audit.activeContractsCount === 0 ? 'text-emerald-400' : 'text-rose-400'}`} />
              </div>
              <p className={`font-mono text-base font-black ${audit.activeContractsCount === 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {audit.activeContractsCount} <span className="text-[10px] font-normal text-slate-400">نشط</span>
              </p>
              <p className="text-[10px] text-slate-500">
                {audit.activeContractsCount === 0
                  ? audit.completedContractsCount > 0
                    ? `لا عقود جارية (${audit.completedContractsCount} مكتمل سيُحذف تلقائياً)`
                    : 'لا توجد عقود جارية'
                  : `متبقي: ${formatIQD(audit.remainingContractsDebtIQD)} د.ع`}
              </p>
            </div>

            {/* 2. Wallet Balance */}
            <div
              className={`p-3 rounded-2xl border ${
                audit.walletBalanceIQD === 0
                  ? 'bg-slate-950/70 border-slate-800'
                  : 'bg-rose-950/20 border-rose-500/30'
              } space-y-1`}
            >
              <div className="flex items-center justify-between text-slate-400">
                <span className="font-semibold text-[11px]">رصيد الصندوق</span>
                <Coins className={`w-3.5 h-3.5 ${audit.walletBalanceIQD === 0 ? 'text-emerald-400' : 'text-rose-400'}`} />
              </div>
              <p className={`font-mono text-base font-black ${audit.walletBalanceIQD === 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {formatIQD(audit.walletBalanceIQD)} <span className="text-[10px] font-normal text-slate-400">د.ع</span>
              </p>
              <p className="text-[10px] text-slate-500">
                {audit.walletBalanceIQD === 0 ? 'الرصيد مصفّر بالكامل' : 'توجد سيولة بالصندوق'}
              </p>
            </div>

            {/* 3. Inventory Stock */}
            <div
              className={`p-3 rounded-2xl border ${
                audit.totalInventoryUnits === 0
                  ? 'bg-slate-950/70 border-slate-800'
                  : 'bg-rose-950/20 border-rose-500/30'
              } space-y-1`}
            >
              <div className="flex items-center justify-between text-slate-400">
                <span className="font-semibold text-[11px]">بضائع المخزن</span>
                <Boxes className={`w-3.5 h-3.5 ${audit.totalInventoryUnits === 0 ? 'text-emerald-400' : 'text-rose-400'}`} />
              </div>
              <p className={`font-mono text-base font-black ${audit.totalInventoryUnits === 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {audit.totalInventoryUnits} <span className="text-[10px] font-normal text-slate-400">قطعة</span>
              </p>
              <p className="text-[10px] text-slate-500">
                {audit.totalInventoryUnits === 0 ? 'لا توجد مواد مسجلة' : 'بضائع بالمخزن باسمه'}
              </p>
            </div>
          </div>

          {/* Auto-Cleanup Summary when Eligible and Completed Records Exist */}
          {audit.canDelete &&
            (audit.completedContractsCount > 0 ||
              audit.completedDirectDebtsCount > 0 ||
              audit.relatedTransactionsCount > 0) && (
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-1.5 text-right">
                <span className="font-bold text-amber-300 flex items-center gap-1.5 text-xs">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>تصفية تلقائية مرافقة لحذف المستثمر:</span>
                </span>
                <p className="text-slate-300 text-[11.5px] leading-relaxed">
                  عند التأكيد، سيقوم النظام تلقائياً بحذف السجلات المكتملة المرتبطة بهذا المستثمر ونقل نسخة كاملة منها إلى سلة المهملات:
                  {audit.completedContractsCount > 0 && ` (${audit.completedContractsCount}) عقد تقسيط مكتمل`}
                  {audit.completedDirectDebtsCount > 0 && ` • (${audit.completedDirectDebtsCount}) دين مباشر مكتمل`}
                  {audit.relatedTransactionsCount > 0 && ` • (${audit.relatedTransactionsCount}) حركة مالية بالسجل`}
                  .
                </p>
              </div>
            )}

          {/* Detailed Reasons / Actionable Steps if Blocked */}
          {!audit.canDelete && (
            <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
              <span className="font-bold text-amber-400 flex items-center gap-1.5 text-xs">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>الذمم والالتزامات الواجب تصفيتها أولاً:</span>
              </span>
              <ul className="list-disc list-inside space-y-1 text-slate-300 text-[11.5px] leading-relaxed pr-1">
                {audit.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
              <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-400">
                💡 <strong>إرشاد:</strong> لتصفية السيولة النقدية، استخدم زر <strong>«سحب نقدي»</strong> لسحب الرصيد المتبقي بالكامل وتصفيره قبل الحذف.
              </div>
            </div>
          )}

          {/* Passcode Input Section (Always shown so user knows security gate) */}
          <form id="delete-investor-form" onSubmit={handleDelete} className="space-y-3 pt-2">
            <div className="space-y-1.5">
              <label className="text-slate-300 font-bold block text-xs">
                كلمة مرور الحذف (رمز أمان النظام):
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-slate-500">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  disabled={!audit.canDelete || isSubmitting}
                  placeholder={audit.canDelete ? 'أدخل رمز الأمان المعتمد (الافتراضي 2026)...' : 'محظور لوجود التزامات مالية'}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  className={`w-full bg-slate-950 border rounded-xl py-2.5 pr-10 pl-10 text-white placeholder-slate-600 outline-none text-xs font-mono transition-all ${
                    !audit.canDelete
                      ? 'border-slate-800 opacity-50 cursor-not-allowed'
                      : 'border-slate-700 focus:border-rose-500 focus:ring-1 focus:ring-rose-500'
                  }`}
                />
                <button
                  type="button"
                  disabled={!audit.canDelete || isSubmitting}
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 hover:text-white transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {errorMessage && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}
          </form>
        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between gap-3 text-xs">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold transition-colors disabled:opacity-50"
          >
            إلغاء التراجع
          </button>

          <button
            type="submit"
            form="delete-investor-form"
            disabled={!audit.canDelete || !passcode.trim() || isSubmitting}
            className={`px-5 py-2.5 rounded-xl font-bold transition-all flex items-center gap-2 ${
              !audit.canDelete || !passcode.trim() || isSubmitting
                ? 'bg-slate-800 text-slate-500 border border-slate-800 cursor-not-allowed opacity-60'
                : 'bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-600/25 active:scale-95'
            }`}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جارٍ التحقق والحذف...</span>
              </>
            ) : (
              <>
                <Trash2 className="w-4 h-4" />
                <span>تأكيد حذف المستثمر ونقله للمهملات</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
