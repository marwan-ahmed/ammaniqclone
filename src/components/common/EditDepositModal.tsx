'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { X, Edit3, AlertTriangle, Key, Eye, EyeOff, Loader2, CheckCircle2, ArrowLeft, ShieldCheck } from 'lucide-react';
import { LedgerTransaction } from '@/types/finance';
import { formatNumber, toEnglishDigits } from '@/utils/formatters';
import { evaluateDepositAdjustment } from '@/utils/depositAdjustment';

export interface EditDepositTarget {
  transaction: LedgerTransaction;
  walletName: string;
  currentBalanceIQD: number;
  currentTotalCapitalIQD: number;
  voucherLabel?: string;
}

export interface EditDepositModalProps {
  isOpen: boolean;
  onClose: () => void;
  target: EditDepositTarget | null;
  onSubmitEdit: (data: {
    transactionId: string;
    newAmountIQD: number;
    passcode: string;
  }) => Promise<{ success: boolean; message: string }>;
}

export const EditDepositModal: React.FC<EditDepositModalProps> = ({
  isOpen,
  onClose,
  target,
  onSubmitEdit,
}) => {
  if (!isOpen || !target) return null;
  return (
    <EditDepositModalContent
      key={`${target.transaction.id}-${target.transaction.amountIQD}`}
      target={target}
      onClose={onClose}
      onSubmitEdit={onSubmitEdit}
    />
  );
};

interface EditDepositModalContentProps {
  target: EditDepositTarget;
  onClose: () => void;
  onSubmitEdit: EditDepositModalProps['onSubmitEdit'];
}

const EditDepositModalContent: React.FC<EditDepositModalContentProps> = ({
  target,
  onClose,
  onSubmitEdit,
}) => {
  const [newAmountIQD, setNewAmountIQD] = useState<number>(
    () => Math.round(Number(target.transaction.amountIQD) || 0)
  );
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSubmitting, onClose]);

  const preview = useMemo(
    () =>
      evaluateDepositAdjustment({
        oldAmountIQD: Number(target.transaction.amountIQD) || 0,
        newAmountIQD,
        currentBalanceIQD: target.currentBalanceIQD,
        currentTotalCapitalIQD: target.currentTotalCapitalIQD,
      }),
    [target, newAmountIQD]
  );

  const oldAmount = Number(target.transaction.amountIQD) || 0;
  const isUnchanged = Math.abs(newAmountIQD - oldAmount) < 0.005;
  const hasNegativeBlock = newAmountIQD > 0 && !isUnchanged && !preview.valid;

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digitsOnly = toEnglishDigits(e.target.value).replace(/[^\d]/g, '');
    const parsed = digitsOnly ? parseInt(digitsOnly, 10) : 0;
    setNewAmountIQD(parsed);
    if (errorMessage) setErrorMessage(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMessage(null);
    if (!preview.valid) {
      setErrorMessage(preview.error || 'قيمة الإيداع الجديدة غير صالحة');
      return;
    }
    const cleanPass = passcode.trim();
    if (!cleanPass) {
      setErrorMessage('يرجى إدخال رمز الأمان المعتمد لإتمام التعديل');
      return;
    }
    setIsSubmitting(true);
    try {
      const result = await onSubmitEdit({ transactionId: target.transaction.id, newAmountIQD, passcode: cleanPass });
      if (result.success) {
        setPasscode('');
        onClose();
      } else {
        setErrorMessage(result.message || 'تعذر تعديل مبلغ الإيداع');
      }
    } catch {
      setErrorMessage('حدث خطأ غير متوقع أثناء حفظ التعديل');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4 overflow-y-auto"
      onClick={() => !isSubmitting && onClose()}
    >
      <div
        className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 my-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 border-b border-slate-800 bg-slate-950/60 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
              <Edit3 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-white text-base">تعديل مبلغ قيد الإيداع</h3>
              <p className="text-[11px] text-slate-400">
                {target.walletName} • {target.voucherLabel || target.transaction.referenceNo} • {target.transaction.date}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {/* Current Deposit Summary */}
          <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between text-slate-400">
              <span>المبلغ المسجل حالياً:</span>
              <span className="font-mono font-bold text-white text-sm">
                {formatNumber(oldAmount)} د.ع
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate" title={target.transaction.description}>
              البيان: {target.transaction.description}
            </p>
          </div>

          {/* New Amount Input */}
          <div className="space-y-1.5">
            <label className="text-slate-300 font-semibold block">
              المبلغ الصحيح الجديد (بالدينار العراقي IQD) *
            </label>
            <input
              type="text"
              inputMode="numeric"
              required
              value={newAmountIQD > 0 ? formatNumber(newAmountIQD) : ''}
              onChange={handleAmountChange}
              placeholder="مثال: 10,000,000"
              className="w-full p-3.5 rounded-xl bg-slate-950 border border-amber-500/40 text-amber-300 font-mono font-black text-lg tracking-wide focus:outline-none focus:border-amber-400"
            />
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>الحد الأدنى المسموح دون رصيد سالب:</span>
              <span className="font-mono text-slate-300">
                {formatNumber(preview.minimumAllowedAmountIQD)} د.ع
              </span>
            </div>
          </div>

          {/* Live Impact Preview Box */}
          <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-2.5">
            <div className="flex items-center gap-1.5 text-slate-300 font-bold pb-1.5 border-b border-slate-800/80">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>معاينة الأثر المالي قبل الحفظ</span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-400">الفرق المحاسبي:</span>
              <span className={`font-mono font-black text-sm ${preview.deltaIQD > 0 ? 'text-emerald-400' : preview.deltaIQD < 0 ? 'text-amber-400' : 'text-slate-500'}`}>
                {preview.deltaIQD > 0 ? '+' : ''}{formatNumber(preview.deltaIQD)} د.ع
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-400">السيولة المتاحة بالصندوق:</span>
              <span className="font-mono font-bold flex items-center gap-1.5">
                <span className="text-slate-400">{formatNumber(target.currentBalanceIQD)}</span>
                <ArrowLeft className="w-3 h-3 text-slate-500" />
                <span className={preview.nextBalanceIQD < 0 ? 'text-rose-400 font-black' : 'text-emerald-400 font-black'}>
                  {formatNumber(preview.nextBalanceIQD)} د.ع
                </span>
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-400">إجمالي رأس المال المودع:</span>
              <span className="font-mono font-bold flex items-center gap-1.5">
                <span className="text-slate-400">{formatNumber(target.currentTotalCapitalIQD)}</span>
                <ArrowLeft className="w-3 h-3 text-slate-500" />
                <span className={preview.nextTotalCapitalIQD < 0 ? 'text-rose-400 font-black' : 'text-blue-400 font-black'}>
                  {formatNumber(preview.nextTotalCapitalIQD)} د.ع
                </span>
              </span>
            </div>

            {hasNegativeBlock && preview.error && (
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 flex items-start gap-2 text-[11px] leading-relaxed">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{preview.error}</span>
              </div>
            )}
          </div>

          {/* Security Passcode */}
          <div className="space-y-1.5">
            <label className="text-slate-300 font-semibold flex items-center gap-1.5">
              <Key className="w-3.5 h-3.5 text-amber-400" />
              <span>رمز الأمان (مطلوب لتأكيد التعديل المالي) *</span>
            </label>
            <div className="relative">
              <input
                type={showPasscode ? 'text' : 'password'}
                required
                value={passcode}
                onChange={(e) => {
                  setPasscode(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="أدخل رمز الإدارة المعتمد..."
                className="w-full p-3 pl-10 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={() => setShowPasscode((s) => !s)}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 flex items-start gap-2 text-[11px]">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-800">
            <button type="button" disabled={isSubmitting} onClick={onClose} className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-300 font-bold transition-colors">
              إلغاء
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !preview.valid || !passcode.trim()}
              className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-600 text-slate-950 font-black transition-all shadow-lg shadow-amber-500/20 flex items-center gap-2"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>{isSubmitting ? 'جاري حفظ التعديل...' : 'تأكيد تعديل المبلغ'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
