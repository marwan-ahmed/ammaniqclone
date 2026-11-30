'use client';

import React, { useState } from 'react';
import { Check, Copy, MessageCircle } from 'lucide-react';
import { buildWhatsAppUrl } from '@/utils/borrowersDirectory';

interface QuickContactButtonsProps {
  phone: string;
  recipientName?: string;
  isPrivacyMasked?: boolean;
  onCopied?: (msg: string) => void;
}

export const QuickContactButtons: React.FC<QuickContactButtonsProps> = ({
  phone,
  recipientName,
  isPrivacyMasked = false,
  onCopied
}) => {
  const [copied, setCopied] = useState(false);

  if (isPrivacyMasked || !phone?.trim()) return null;

  const waUrl = buildWhatsAppUrl(phone);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(phone.trim());
      setCopied(true);
      onCopied?.(`تم نسخ رقم الهاتف${recipientName ? ` (${recipientName})` : ''}`);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onCopied?.('تعذر نسخ رقم الهاتف');
    }
  };

  return (
    <span className="inline-flex items-center gap-1 align-middle">
      <button
        type="button"
        onClick={handleCopy}
        className="p-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700/80 transition-colors cursor-pointer"
        title="نسخ رقم الهاتف"
      >
        {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
      </button>
      {waUrl && (
        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="p-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 transition-colors"
          title="فتح محادثة واتساب"
        >
          <MessageCircle className="w-3 h-3" />
        </a>
      )}
    </span>
  );
};
