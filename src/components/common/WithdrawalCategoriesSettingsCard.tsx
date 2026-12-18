'use client';

import React, { useMemo, useState } from 'react';
import { authFetch } from '@/lib/authFetch';
import {
  ListChecks,
  Plus,
  Trash2,
  RotateCcw,
  Check,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  X,
} from 'lucide-react';
import {
  WithdrawalAccountingType,
  WithdrawalCategoryOption,
  MAX_WITHDRAWAL_CATEGORIES,
  MAX_WITHDRAWAL_CATEGORY_LABEL_LENGTH,
  WITHDRAWAL_ACCOUNTING_TYPE_META,
  cloneDefaultWithdrawalCategories,
  normalizeWithdrawalCategories,
} from '@/utils/withdrawalCategories';

interface WithdrawalCategoriesSettingsCardProps {
  categories?: WithdrawalCategoryOption[];
  canManageSettings: boolean;
  onSaveCategories?: (
    categories: WithdrawalCategoryOption[]
  ) => Promise<{ success: boolean; message: string }>;
}

const ACCOUNTING_TYPE_OPTIONS: { value: WithdrawalAccountingType; label: string }[] = [
  { value: 'PROFIT_WITHDRAWAL', label: 'أثر: سحب أرباح (يُخصم من الأرباح والسيولة)' },
  { value: 'CAPITAL_WITHDRAWAL', label: 'أثر: سحب رأس مال (يُخصم من رأس المال والسيولة)' },
  { value: 'GENERAL_WITHDRAWAL', label: 'أثر: سحب سيولة عام (يُخصم من السيولة فقط)' },
];

interface EditorProps {
  initialCategories: WithdrawalCategoryOption[];
  canManageSettings: boolean;
  onSaveCategories?: (
    categories: WithdrawalCategoryOption[]
  ) => Promise<{ success: boolean; message: string }>;
}

const WithdrawalCategoriesEditor: React.FC<EditorProps> = ({
  initialCategories,
  canManageSettings,
  onSaveCategories,
}) => {
  const [draft, setDraft] = useState<WithdrawalCategoryOption[]>(() =>
    initialCategories.map((item) => ({ ...item }))
  );
  const [newLabel, setNewLabel] = useState('');
  const [newAccountingType, setNewAccountingType] =
    useState<WithdrawalAccountingType>('GENERAL_WITHDRAWAL');
  const [isSaving, setIsSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const handleLabelChange = (id: string, value: string) => {
    setDraft((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, label: value.slice(0, MAX_WITHDRAWAL_CATEGORY_LABEL_LENGTH) }
          : item
      )
    );
  };

  const handleAccountingTypeChange = (id: string, accountingType: WithdrawalAccountingType) => {
    setDraft((prev) =>
      prev.map((item) => (item.id === id ? { ...item, accountingType } : item))
    );
  };

  const handleRemoveItem = (id: string) => {
    if (draft.length <= 1) return;
    setDraft((prev) => prev.filter((item) => item.id !== id));
  };

  const handleAddItem = () => {
    const trimmed = newLabel.trim().slice(0, MAX_WITHDRAWAL_CATEGORY_LABEL_LENGTH);
    if (!trimmed) {
      setStatusMsg({ type: 'error', text: 'يرجى كتابة اسم البند قبل الإضافة' });
      return;
    }
    if (draft.length >= MAX_WITHDRAWAL_CATEGORIES) {
      setStatusMsg({
        type: 'error',
        text: `الحد الأقصى لبنود السحب هو ${MAX_WITHDRAWAL_CATEGORIES} بنداً`,
      });
      return;
    }
    const newItem: WithdrawalCategoryOption = {
      id: `custom-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      label: trimmed,
      accountingType: newAccountingType,
    };
    setDraft((prev) => [...prev, newItem]);
    setNewLabel('');
    setStatusMsg(null);
  };

  const handleResetDefaults = () => {
    setDraft(cloneDefaultWithdrawalCategories());
    setStatusMsg({
      type: 'success',
      text: 'تمت استعادة البنود الافتراضية في النموذج — اضغط «حفظ بنود السحب» لتطبيقها',
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSettings || isSaving) return;

    const nonEmpty = draft
      .map((item) => ({
        ...item,
        label: item.label.trim().slice(0, MAX_WITHDRAWAL_CATEGORY_LABEL_LENGTH),
      }))
      .filter((item) => item.label.length > 0);

    if (nonEmpty.length === 0) {
      setStatusMsg({ type: 'error', text: 'يجب وجود بند سحب واحد غير فارغ على الأقل' });
      return;
    }

    const sanitized = normalizeWithdrawalCategories(nonEmpty);
    setIsSaving(true);
    setStatusMsg(null);

    try {
      let result: { success: boolean; message: string };
      if (onSaveCategories) {
        result = await onSaveCategories(sanitized);
      } else {
        const res = await authFetch('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ withdrawalCategories: sanitized }),
        });
        const json = await res.json();
        result = {
          success: Boolean(json.success),
          message:
            json.message ||
            json.error ||
            (json.success ? 'تم حفظ بنود السحب بنجاح' : 'تعذر حفظ بنود السحب'),
        };
      }

      if (result.success) {
        setDraft(sanitized);
        setStatusMsg({ type: 'success', text: result.message });
      } else {
        setStatusMsg({ type: 'error', text: result.message || 'تعذر حفظ بنود السحب' });
      }
    } catch {
      setStatusMsg({ type: 'error', text: 'حدث خطأ أثناء الاتصال لحفظ بنود السحب' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="bg-slate-900 rounded-3xl p-6 border border-slate-800 space-y-5 shadow-xl lg:col-span-2">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
            <ListChecks className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-white text-base">
              تخصيص بنود السحب النقدي (نوع السحب / بند القيد)
            </h2>
            <p className="text-[11px] text-slate-400">
              أضف أو عدّل مسمّيات بنود السحب بما يناسب طبيعة عمل الإدارة مع تحديد الأثر المحاسبي لكل بند
            </p>
          </div>
        </div>
        <span className="self-start sm:self-auto px-3 py-1 rounded-full bg-amber-500/10 text-amber-300 text-xs font-bold border border-amber-500/20">
          {draft.length} / {MAX_WITHDRAWAL_CATEGORIES} بند
        </span>
      </div>

      {statusMsg && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between animate-in fade-in duration-200 ${
            statusMsg.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusMsg.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{statusMsg.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="text-slate-400 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        {/* Existing Categories List */}
        <div className="space-y-2.5">
          {draft.map((item, idx) => {
            const meta = WITHDRAWAL_ACCOUNTING_TYPE_META[item.accountingType];
            return (
              <div
                key={item.id}
                className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center p-3 rounded-2xl bg-slate-950 border border-slate-800/90"
              >
                <div className="md:col-span-6 flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 text-[11px] font-mono font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <input
                    type="text"
                    value={item.label}
                    disabled={!canManageSettings}
                    maxLength={MAX_WITHDRAWAL_CATEGORY_LABEL_LENGTH}
                    onChange={(e) => handleLabelChange(item.id, e.target.value)}
                    placeholder="اكتب مسمّى بند السحب..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs font-semibold placeholder:text-slate-600 focus:outline-none focus:border-amber-500 disabled:opacity-60"
                  />
                </div>

                <div className="md:col-span-5 flex items-center gap-2">
                  <select
                    value={item.accountingType}
                    disabled={!canManageSettings}
                    onChange={(e) =>
                      handleAccountingTypeChange(
                        item.id,
                        e.target.value as WithdrawalAccountingType
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-200 text-xs focus:outline-none focus:border-amber-500 disabled:opacity-60"
                    title={meta.description}
                  >
                    {ACCOUNTING_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-1 flex justify-end">
                  <button
                    type="button"
                    disabled={!canManageSettings || draft.length <= 1}
                    onClick={() => handleRemoveItem(item.id)}
                    title={draft.length <= 1 ? 'يجب بقاء بند واحد على الأقل' : 'حذف هذا البند'}
                    className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Add New Category Bar */}
        {canManageSettings && (
          <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-dashed border-amber-500/30 space-y-2">
            <span className="text-[11px] font-bold text-amber-300 block">
              إضافة بند سحب جديد (بصياغة حرة):
            </span>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
              <div className="md:col-span-6">
                <input
                  type="text"
                  value={newLabel}
                  maxLength={MAX_WITHDRAWAL_CATEGORY_LABEL_LENGTH}
                  onChange={(e) => setNewLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddItem();
                    }
                  }}
                  placeholder="مثال: سلفة شهرية للمستثمر، تسوية حساب، صرف طارئ..."
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs placeholder:text-slate-600 focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="md:col-span-4">
                <select
                  value={newAccountingType}
                  onChange={(e) =>
                    setNewAccountingType(e.target.value as WithdrawalAccountingType)
                  }
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-200 text-xs focus:outline-none focus:border-amber-500"
                >
                  {ACCOUNTING_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <button
                  type="button"
                  onClick={handleAddItem}
                  disabled={!newLabel.trim() || draft.length >= MAX_WITHDRAWAL_CATEGORIES}
                  className="w-full py-2.5 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة بند</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
          {canManageSettings ? (
            <>
              <button
                type="button"
                onClick={handleResetDefaults}
                disabled={isSaving}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>إعادة للافتراضي</span>
              </button>

              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition-all shadow-lg shadow-amber-500/20 active:scale-95 disabled:opacity-50 flex items-center gap-2 cursor-pointer"
              >
                {isSaving ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>جاري حفظ بنود السحب...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>حفظ بنود السحب وتطبيقها</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <span className="text-xs text-slate-500">
              يتطلب تعديل بنود السحب النقدي صلاحية إدارة الإعدادات
            </span>
          )}
        </div>
      </form>
    </div>
  );
};

export const WithdrawalCategoriesSettingsCard: React.FC<
  WithdrawalCategoriesSettingsCardProps
> = ({ categories, canManageSettings, onSaveCategories }) => {
  const normalized = useMemo(() => normalizeWithdrawalCategories(categories), [categories]);
  const syncKey = useMemo(
    () => normalized.map((c) => `${c.id}:${c.label}:${c.accountingType}`).join('|'),
    [normalized]
  );

  return (
    <WithdrawalCategoriesEditor
      key={syncKey}
      initialCategories={normalized}
      canManageSettings={canManageSettings}
      onSaveCategories={onSaveCategories}
    />
  );
};
