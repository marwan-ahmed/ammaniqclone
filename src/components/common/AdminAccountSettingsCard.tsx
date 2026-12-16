'use client';

import React, { useState } from 'react';
import {
  UserCog, ShieldCheck, Mail, Phone, Lock, Key,
  Eye, EyeOff, Check, AlertCircle, CheckCircle2, Clock, User,
} from 'lucide-react';
import { Employee } from '@/types/finance';
import {
  AdminAccountUpdatePayload, MIN_ADMIN_PASSWORD_LENGTH, validateAdminAccountUpdateInput,
} from '@/utils/adminAccount';

export interface AdminAccountUpdateResponse {
  success: boolean;
  message: string;
  emailVerificationPending?: boolean;
  pendingAdminEmail?: string | null;
}

interface AdminAccountSettingsCardProps {
  currentEmployee?: Employee;
  pendingAdminEmail?: string | null;
  onUpdateAdminAccount?: (payload: AdminAccountUpdatePayload) => Promise<AdminAccountUpdateResponse>;
}

const PasswordField: React.FC<{
  value: string; onChange: (val: string) => void; placeholder: string;
  visible: boolean; onToggle: () => void; toggleLabel: string;
  required?: boolean; autoComplete?: string; className: string;
}> = ({ value, onChange, placeholder, visible, onToggle, toggleLabel, required, autoComplete, className }) => (
  <div className="relative">
    <input type={visible ? 'text' : 'password'} required={required} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={className} />
    <button type="button" onClick={onToggle} aria-label={toggleLabel} className="absolute left-2.5 top-2.5 text-slate-400 hover:text-white cursor-pointer">
      {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
    </button>
  </div>
);

export const AdminAccountSettingsCard: React.FC<AdminAccountSettingsCardProps> = ({
  currentEmployee,
  pendingAdminEmail,
  onUpdateAdminAccount,
}) => {
  const isSuperAdmin = currentEmployee?.role === 'مدير النظام';

  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [phoneDraft, setPhoneDraft] = useState<string | null>(null);
  const [emailDraft, setEmailDraft] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [adminPasscodeInput, setAdminPasscodeInput] = useState('');

  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showPasscode, setShowPasscode] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'info' | 'error'; text: string } | null>(null);

  const name = nameDraft ?? (currentEmployee?.name || '');
  const phone = phoneDraft ?? (currentEmployee?.phone || '');
  const newEmail = emailDraft ?? (currentEmployee?.email || '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!isSuperAdmin || !onUpdateAdminAccount) {
      setFeedback({ type: 'error', text: 'تعديل حساب مدير النظام محصور بصاحب صلاحية "مدير النظام" فقط.' });
      return;
    }

    const cleanCurrentEmail = (currentEmployee?.email || '').trim().toLowerCase();
    const cleanInputEmail = newEmail.trim().toLowerCase();
    const isEmailChanging = Boolean(cleanInputEmail && cleanInputEmail !== cleanCurrentEmail);

    const validation = validateAdminAccountUpdateInput({
      name,
      phone,
      newEmail: isEmailChanging ? cleanInputEmail : undefined,
      newPassword: newPassword || undefined,
      confirmNewPassword: confirmNewPassword || undefined,
      currentPassword,
      adminPasscode: adminPasscodeInput,
    });

    if (!validation.valid || !validation.normalized) {
      setFeedback({ type: 'error', text: validation.error || 'يرجى مراجعة المدخلات.' });
      return;
    }

    setIsSaving(true);
    try {
      const res = await onUpdateAdminAccount({
        name: validation.normalized.name,
        phone: validation.normalized.phone,
        newEmail: validation.normalized.newEmail,
        newPassword: validation.normalized.newPassword,
        confirmNewPassword: confirmNewPassword || undefined,
        currentPassword: validation.normalized.currentPassword,
        adminPasscode: validation.normalized.adminPasscode,
      });

      if (res.success) {
        setFeedback({ type: res.emailVerificationPending ? 'info' : 'success', text: res.message });
        setNameDraft(null);
        setPhoneDraft(null);
        setEmailDraft(null);
        setCurrentPassword('');
        setAdminPasscodeInput('');
        setNewPassword('');
        setConfirmNewPassword('');
      } else {
        setFeedback({ type: 'error', text: res.message || 'تعذر تحديث حساب المدير.' });
      }
    } catch (err: unknown) {
      const errText = err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء التحديث.';
      setFeedback({ type: 'error', text: errText });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="bg-slate-900 rounded-3xl p-6 border border-indigo-500/25 space-y-4 shadow-xl relative overflow-hidden lg:col-span-2">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 flex items-center justify-center shrink-0">
            <UserCog className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-bold text-white text-sm">إدارة وتغيير حساب مدير النظام (Admin Account)</h2>
            <p className="text-[11px] text-slate-400">
              تعديل بيانات المدير، بريد تسجيل الدخول، وكلمة المرور مع مزامنة Firebase وقاعدة بيانات Neon
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-indigo-500/10 text-indigo-300 text-[11px] font-bold border border-indigo-500/25 flex items-center gap-1 self-start sm:self-auto">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>تحقق مزدوج إلزامي</span>
        </span>
      </div>

      {!isSuperAdmin ? (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>تعديل حساب مدير النظام وبيانات الدخول متاح فقط عند تسجيل الدخول بحساب &quot;مدير النظام&quot;.</span>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4 text-xs" autoComplete="off">
          {pendingAdminEmail && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 flex items-start gap-2.5 leading-relaxed">
              <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">طلب تغيير البريد الإلكتروني قيد التأكيد:</p>
                <p className="text-[11px] text-amber-200/90 mt-0.5">
                  تم إرسال رابط تأكيد إلى <strong className="font-mono" dir="ltr">{pendingAdminEmail}</strong>. بعد فتح الرابط وتأكيده ثم تسجيل الدخول بالبريد الجديد، ستتم مزامنة البريد تلقائياً في النظام.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="space-y-1">
              <label className="text-slate-300 font-semibold flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-indigo-400" />
                <span>اسم مدير النظام</span>
              </label>
              <input type="text" required maxLength={120} value={name} onChange={(e) => setNameDraft(e.target.value)} placeholder="الاسم الكامل للمدير" className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-indigo-500" />
            </div>

            <div className="space-y-1">
              <label className="text-slate-300 font-semibold flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-indigo-400" />
                <span>رقم الهاتف</span>
              </label>
              <input type="text" dir="ltr" maxLength={50} value={phone} onChange={(e) => setPhoneDraft(e.target.value)} placeholder="07705554433" className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-right focus:outline-none focus:border-indigo-500" />
            </div>

            <div className="space-y-1">
              <label className="text-slate-300 font-semibold flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-indigo-400" />
                <span>البريد الإلكتروني للدخول</span>
              </label>
              <input type="email" dir="ltr" maxLength={254} value={newEmail} onChange={(e) => setEmailDraft(e.target.value)} placeholder="admin@example.com" className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-right focus:outline-none focus:border-indigo-500" />
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800/90 space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-1">
              <span className="font-bold text-slate-200 flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-emerald-400" />
                <span>تغيير كلمة مرور تسجيل الدخول (اختياري)</span>
              </span>
              <span className="text-[10.5px] text-slate-400">
                اترك الحقلين فارغين للإبقاء على كلمة المرور الحالية (الحد الأدنى {MIN_ADMIN_PASSWORD_LENGTH} خانات)
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <PasswordField
                value={newPassword}
                onChange={setNewPassword}
                placeholder="كلمة المرور الجديدة للدخول"
                visible={showNewPassword}
                onToggle={() => setShowNewPassword((v) => !v)}
                toggleLabel={showNewPassword ? 'إخفاء كلمة المرور الجديدة' : 'إظهار كلمة المرور الجديدة'}
                autoComplete="new-password"
                className="w-full p-2.5 pl-9 rounded-xl bg-slate-900 border border-slate-800 text-white focus:outline-none focus:border-emerald-500"
              />
              <input
                type={showNewPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="تأكيد كلمة المرور الجديدة"
                className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-rose-950/15 border border-rose-500/25 space-y-2.5">
            <div className="flex items-center gap-1.5 text-rose-300 font-bold">
              <Lock className="w-3.5 h-3.5 text-rose-400" />
              <span>التحقق الأمني الإلزامي قبل الحفظ</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] text-slate-300 block">كلمة مرور الدخول الحالية (Firebase) *</label>
                <PasswordField
                  value={currentPassword}
                  onChange={setCurrentPassword}
                  placeholder="أدخل كلمة مرور الدخول الحالية"
                  visible={showCurrentPassword}
                  onToggle={() => setShowCurrentPassword((v) => !v)}
                  toggleLabel={showCurrentPassword ? 'إخفاء كلمة المرور الحالية' : 'إظهار كلمة المرور الحالية'}
                  required
                  autoComplete="current-password"
                  className="w-full p-2.5 pl-9 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-slate-300 block">رمز الحماية الإداري (Admin Passcode) *</label>
                <PasswordField
                  value={adminPasscodeInput}
                  onChange={setAdminPasscodeInput}
                  placeholder="أدخل رمز الحماية الإداري المعتمد"
                  visible={showPasscode}
                  onToggle={() => setShowPasscode((v) => !v)}
                  toggleLabel={showPasscode ? 'إخفاء رمز الحماية' : 'إظهار رمز الحماية'}
                  required
                  className="w-full p-2.5 pl-9 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>
          </div>

          {feedback && (
            <div
              className={`p-3 rounded-xl border flex items-start gap-2 leading-relaxed ${
                feedback.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : feedback.type === 'info'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              {feedback.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> : <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-1">
            <p className="text-[10.5px] text-slate-400">
              * عند تغيير البريد الإلكتروني قد يرسل Firebase رابط تأكيد إلى البريد الجديد لحماية الحساب.
            </p>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
            >
              <Check className="w-4 h-4" />
              <span>{isSaving ? 'جارٍ التحقق والتحديث...' : 'حفظ وتحديث حساب المدير'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
