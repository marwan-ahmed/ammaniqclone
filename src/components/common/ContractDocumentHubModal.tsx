'use client';

import React, { useState, useEffect } from 'react';
import {
  FileText,
  Printer,
  FileSpreadsheet,
  Download,
  X,
  CheckCircle2,
  Calendar,
  DollarSign,
  ShieldCheck,
  Building2,
  User,
  Table as TableIcon,
  Award,
  Layers,
  ChevronLeft,
  Check,
  Receipt,
  Eye,
  Sparkles
} from 'lucide-react';
import { SimulationStore } from '@/services/simulation';
import { resolveCompanyReportProfile } from '@/utils/printReportHeader';
import { Borrower, InstallmentContract, InstallmentScheduleItem } from '@/types/finance';
import { formatNumber, formatDate } from '@/utils/formatters';

// Helper Tafqeet Function (Arabic Numbers-to-Words for IQD)
export function tafqeetIQD(n: number): string {
  if (n === 0) return 'صفر فقط لاغيرها';

  const ones = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
  const tens = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
  const hundreds = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];

  let words = '';

  if (n >= 1000000) {
    const millions = Math.floor(n / 1000000);
    n %= 1000000;
    if (millions === 1) words += 'مليون ';
    else if (millions === 2) words += 'مليونان ';
    else words += tafqeetIQD(millions).replace('دينار فقط لاغيرها', '') + 'مليون ';
  }

  if (n >= 1000) {
    const thousands = Math.floor(n / 1000);
    n %= 1000;
    if (words.length > 0) words += 'و';
    if (thousands === 1) words += 'ألف ';
    else if (thousands === 2) words += 'ألفان ';
    else if (thousands >= 3 && thousands <= 10) words += ones[thousands] + ' آلاف ';
    else words += convertHundreds(thousands) + ' ألف ';
  }

  if (n > 0) {
    if (words.length > 0) words += 'و';
    words += convertHundreds(n);
  }

  return words.trim() + ' دينار فقط لاغيرها';

  function convertHundreds(num: number): string {
    let str = '';
    const h = Math.floor(num / 100);
    const remainder = num % 100;
    if (h > 0) {
      str += hundreds[h] + ' ';
    }
    if (remainder > 0) {
      if (h > 0) str += 'و';
      if (remainder < 20) {
        str += ones[remainder];
      } else {
        const t = Math.floor(remainder / 10);
        const o = remainder % 10;
        if (o > 0) {
          str += ones[o] + ' و' + tens[t];
        } else {
          str += tens[t];
        }
      }
    }
    return str.trim();
  }
}

// Helper to extract or generate clean Arabic integer contract number (pure digits, sequential, no CNT- or prefixes)
export function getContractNumber(c: InstallmentContract | { contractNumber?: string | number }): string {
  if (!c) return '1';
  const raw = c.contractNumber !== undefined && c.contractNumber !== null ? String(c.contractNumber).trim() : '';
  if (!raw) return '1';

  // If already a pure integer (e.g. "1", "2", "3", "123")
  if (/^\d+$/.test(raw)) {
    return raw;
  }

  // Extract trailing numeric sequence from contractNumber (e.g. CNT-2026-6832 -> 6832, CNT-2026-151 -> 151, CNT-2026-1 -> 1)
  const parts = raw.split('-');
  const lastPart = parts[parts.length - 1];
  if (lastPart && /^\d+$/.test(lastPart)) {
    return lastPart;
  }

  const digits = raw.replace(/\D/g, '');
  return digits || '1';
}

// Helper to extract or generate clean Arabic integer invoice number (pure digits, no SP or symbols)
export function getInvoiceNumber(c: InstallmentContract): string {
  if (c.invoiceNumber !== undefined && c.invoiceNumber !== null && String(c.invoiceNumber).trim()) {
    const cleaned = String(c.invoiceNumber).replace(/\D/g, '');
    if (cleaned) return cleaned;
  }
  return getContractNumber(c);
}

export interface InvoiceTableItem {
  index: number;
  itemName: string;
  quantity: number;
  unit: string;
  unitPriceIQD: number;
  totalPriceIQD: number;
}

// Helper to calculate exact installment sales invoice row items (Total = Quantity × Unit Price)
export function getInvoiceTableItem(c: InstallmentContract): InvoiceTableItem {
  const quantity = c.quantity && c.quantity > 0 ? c.quantity : 1;
  const unitPriceIQD = Math.round(c.totalSalePriceIQD / quantity);
  const totalPriceIQD = quantity * unitPriceIQD;
  const rawName = c.inventoryItemName || 'عامة';
  const itemName = rawName.startsWith('بضاعة') ? rawName : `بضاعة ${rawName}`;

  return {
    index: 1,
    itemName,
    quantity,
    unit: 'قطعة',
    unitPriceIQD,
    totalPriceIQD
  };
}

// Helper to extract or generate clean Arabic integer receipt number (pure digits, no SP or symbols, sequential starting from 1)
export function getReceiptNumber(
  sch: InstallmentScheduleItem,
  c?: InstallmentContract,
  store?: SimulationStore
): string {
  // 1. If explicitly stored on the schedule as a number or numeric string
  if (sch.receiptNumber !== undefined && sch.receiptNumber !== null && String(sch.receiptNumber).trim()) {
    const cleaned = String(sch.receiptNumber).replace(/\D/g, '');
    if (cleaned) return cleaned;
  }

  // 2. If store is provided, compute sequential index among all paid schedules in current cycle
  if (store) {
    const epochTime = store.numberingResetEpoch && !isNaN(Date.parse(store.numberingResetEpoch))
      ? new Date(store.numberingResetEpoch).getTime()
      : 0;
    const allPaid: { id: string; paidDate?: string; contractId: string; installmentNumber: number }[] = [];
    if (Array.isArray(store.contracts)) {
      for (const contract of store.contracts) {
        if (Array.isArray(contract.schedules)) {
          for (const s of contract.schedules) {
            if (s.status === 'PAID') {
              const pTime = s.paidDate && !isNaN(Date.parse(s.paidDate)) ? new Date(s.paidDate).getTime() : 0;
              if (pTime >= epochTime) {
                allPaid.push({
                  id: s.id,
                  paidDate: s.paidDate,
                  contractId: s.contractId,
                  installmentNumber: s.installmentNumber
                });
              }
            }
          }
        }
      }
    }
    if (Array.isArray(store.directDebts)) {
      for (const debt of store.directDebts) {
        if (Array.isArray(debt.schedules)) {
          for (const s of debt.schedules) {
            if (s.status === 'PAID') {
              const pTime = s.paidDate && !isNaN(Date.parse(s.paidDate)) ? new Date(s.paidDate).getTime() : 0;
              if (pTime >= epochTime) {
                allPaid.push({
                  id: s.id,
                  paidDate: s.paidDate,
                  contractId: s.contractId,
                  installmentNumber: s.installmentNumber
                });
              }
            }
          }
        }
      }
    }

    allPaid.sort((a, b) => {
      const dateA = a.paidDate || '';
      const dateB = b.paidDate || '';
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      if (a.contractId !== b.contractId) return a.contractId.localeCompare(b.contractId);
      return a.installmentNumber - b.installmentNumber;
    });

    const idx = allPaid.findIndex((item) => item.id === sch.id);
    if (idx !== -1) {
      return String(1 + idx);
    }
  }

  // 3. Fallback using contract's paid schedules index (1-based)
  if (c && Array.isArray(c.schedules)) {
    const paidIdx = c.schedules
      .filter((s) => s.status === 'PAID')
      .findIndex((s) => s.id === sch.id);
    if (paidIdx !== -1) {
      return String(1 + paidIdx);
    }
  }

  // 4. Extract digits from schedule ID (e.g. sch-1107 -> 1107)
  const digits = sch.id.replace(/\D/g, '');
  if (digits && digits.length >= 1) {
    return digits.slice(-4);
  }

  return '1';
}

// Helper to calculate the 4 sequential promissory note numbers for a contract (e.g. Contract 1 -> [1, 2, 3, 4], Contract 2 -> [5, 6, 7, 8])
export function getPromissoryNoteNumbers(
  c: InstallmentContract,
  store?: SimulationStore
): [number, number, number, number] {
  if (store && Array.isArray(store.contracts) && store.contracts.length > 0) {
    const sorted = [...store.contracts].sort((a, b) => {
      const numA = parseInt(getContractNumber(a), 10) || 0;
      const numB = parseInt(getContractNumber(b), 10) || 0;
      if (numA !== numB) return numA - numB;
      const dateA = a.startDate || a.createdAt || '';
      const dateB = b.startDate || b.createdAt || '';
      return dateA.localeCompare(dateB);
    });

    const index = sorted.findIndex((item) => item.id === c.id);
    if (index !== -1) {
      const start = index * 4 + 1;
      return [start, start + 1, start + 2, start + 3];
    }
  }

  const cNum = parseInt(getContractNumber(c), 10);
  const safeNum = !isNaN(cNum) && cNum > 0 ? cNum : 1;
  const start = (safeNum - 1) * 4 + 1;
  return [start, start + 1, start + 2, start + 3];
}

// Helper Tafqeet function specifically for the official Promissory Note (فقط [المبلغ بالكلمات] دينار عراقي لا غير)
export function formatPromissoryTafqeet(amount: number): string {
  const num = Math.round(Number(amount) || 0);
  if (num === 0) return 'فقط صفر دينار عراقي لا غير';

  const base = tafqeetIQD(num);
  let wordsOnly = base
    .replace(/دينار فقط لاغيرها/g, '')
    .replace(/فقط لاغيرها/g, '')
    .replace(/دينار عراقي لا غير/g, '')
    .replace(/دينار عراقي لاغير/g, '')
    .replace(/دينار عراقي/g, '')
    .replace(/دينار/g, '')
    .replace(/فقط/g, '')
    .replace(/ألفاً/g, 'ألف')
    .trim();

  // Ensure standard Arabic conjunction 'و' between millions and subsequent denominations
  wordsOnly = wordsOnly.replace(/(مليون|مليونان|ملايين)\s+([^و\s])/g, '$1 و$2');

  return `فقط ${wordsOnly} دينار عراقي لا غير`;
}

export interface PromissoryParty {
  role: 'BORROWER' | 'GUARANTOR';
  roleLabel: 'الزبون' | 'الكفيل';
  name: string;
  address: string;
  nationalId: string;
}

// Copies 1 & 2 (indices 0, 1): Between Customer (الزبون) and Aman Office
// Copies 3 & 4 (indices 2, 3): Between Guarantor (الكفيل) and Aman Office
export function resolvePromissoryParty(
  copyIndex: number,
  c: Pick<InstallmentContract, 'borrowerName'>,
  borrower?: Pick<Borrower, 'city' | 'address' | 'nationalId' | 'guarantors'>
): PromissoryParty {
  if (copyIndex >= 2) {
    const guarantor = borrower?.guarantors?.[0];
    return {
      role: 'GUARANTOR',
      roleLabel: 'الكفيل',
      name: (guarantor?.name || '').trim(),
      address: (guarantor?.address || '').trim(),
      nationalId: (guarantor?.nationalId || '').trim()
    };
  }

  const city = (borrower?.city || 'سامراء').trim();
  const rawAddr = (borrower?.address || '').replace(/\s*-\s*$/, '').trim();
  const address = !rawAddr ? city : rawAddr.startsWith(city) ? rawAddr : `${city} - ${rawAddr}`;

  return {
    role: 'BORROWER',
    roleLabel: 'الزبون',
    name: (c.borrowerName || '').trim(),
    address,
    nationalId: (borrower?.nationalId || '').trim()
  };
}

interface ContractDocumentHubModalProps {
  contract: InstallmentContract;
  store: SimulationStore;
  onClose: () => void;
  onPaySchedule?: (contractId: string, scheduleId: string) => void;
  initialTab?: 'INVOICE' | 'CONTRACT' | 'SCHEDULE' | 'PROMISSORY';
}

export const ContractDocumentHubModal: React.FC<ContractDocumentHubModalProps> = ({
  contract: c,
  store,
  onClose,
  onPaySchedule,
  initialTab = 'INVOICE'
}) => {
  const profile = resolveCompanyReportProfile(store.companyProfile);
  const [activeDocTab, setActiveDocTab] = useState<'INVOICE' | 'CONTRACT' | 'SCHEDULE' | 'PROMISSORY'>(initialTab);
  const [invoiceScreenMode, setInvoiceScreenMode] = useState<'DUAL_A5' | 'SINGLE_A5'>('DUAL_A5');
  const [promissoryCopyIndex, setPromissoryCopyIndex] = useState<'ALL' | 1 | 2 | 3 | 4>('ALL');
  const [notification, setNotification] = useState<string | null>(null);

  const showNotification = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3500);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const item = store.inventory.find((i) => i.id === c.inventoryItemId);
  const borrower = store.borrowers.find((b) => b.id === c.borrowerId);
  const guarantor = borrower?.guarantors?.[0];
  const guarantorName = guarantor?.name || 'عبد الله عباس شاكر';
  const invoiceNo = getInvoiceNumber(c);
  const itemSku = item?.sku || 'SKU-8821';
  const invoiceItem = getInvoiceTableItem(c);

  const totalPaid = c.schedules.filter((s) => s.status === 'PAID').reduce((sum, s) => sum + s.amountIQD, 0) + c.downPaymentIQD;
  const totalRemaining = c.totalSalePriceIQD - totalPaid;
  const debtAmount = c.financedAmountIQD > 0 ? c.financedAmountIQD : c.totalSalePriceIQD;
  const promissoryNumbers = getPromissoryNoteNumbers(c, store);

  // Ultra-Reliable Isolated Iframe Print Method (100% White, Zero Dark Bleed, Populated Content)
  const handlePrint = () => {
    const printableElement = document.getElementById('printable-hub-document');
    if (!printableElement) {
      window.print();
      return;
    }

    // Clean up any existing iframe
    const existingIframe = document.getElementById('print-hub-isolated-iframe');
    if (existingIframe) {
      existingIframe.remove();
    }

    const iframe = document.createElement('iframe');
    iframe.id = 'print-hub-isolated-iframe';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document || iframe.contentDocument;
    if (!doc) {
      window.print();
      return;
    }

    const orientation = activeDocTab === 'SCHEDULE' ? 'landscape' : 'portrait';

    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="utf-8" />
        <title>${activeDocTab === 'INVOICE' ? 'فاتورة بيع رسمية' : activeDocTab === 'CONTRACT' ? 'عقد بيع - امان للتجارة والبيع بالتقسيط' : activeDocTab === 'PROMISSORY' ? `كمبيالة رسمية - ${c.borrowerName}` : 'جدول الأقساط'}</title>
        <style>
          @page {
            size: A4 ${orientation};
            margin: 5mm 7mm;
          }
          *, *::before, *::after {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
            font-family: 'Segoe UI', Tahoma, 'Tajawal', Arial, sans-serif;
          }
          body {
            background-color: #ffffff !important;
            color: #000000 !important;
            direction: rtl;
            margin: 0;
            padding: 0;
            width: 100%;
            height: auto;
            font-size: 10px;
            line-height: 1.35;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          h1, h2, h3, h4, p {
            margin: 0;
          }
          table {
            border-collapse: collapse;
            width: 100%;
          }
          th, td {
            border: 1px solid #000;
          }
          .print-a4-dual-a5-sheet {
            width: 100%;
            max-width: 196mm;
            margin: 0 auto;
          }
          .contract-a4-sheet {
            width: 100%;
            max-width: 195mm;
            min-height: 270mm;
            margin: 0 auto;
            border: 2px solid #000;
            border-radius: 8px;
            padding: 20px 24px;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            box-sizing: border-box;
            background: #ffffff;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .promissory-a4-sheet {
            width: 100%;
            max-width: 195mm;
            margin: 0 auto;
            border: 4px double #000;
            outline: 1.5px solid #000;
            outline-offset: 3px;
            border-radius: 4px;
            padding: 24px 28px;
            display: flex;
            flex-direction: column;
            justify-content: flex-start;
            box-sizing: border-box;
            background: #ffffff;
            page-break-inside: avoid;
            break-inside: avoid;
            page-break-after: always;
            break-after: page;
          }
          .promissory-a4-sheet:last-child {
            page-break-after: auto;
            break-after: auto;
          }
          .promissory-witness-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            border: 1px solid #000;
            border-radius: 4px;
            background: #ffffff;
          }
          .promissory-witness-box {
            min-height: 155px;
            padding: 12px 14px;
            display: flex;
            flex-direction: column;
          }
          .promissory-witness-box:first-child {
            border-left: 1px solid #000;
          }
          .promissory-witness-title {
            font-weight: 900;
            font-size: 12px;
            text-align: center;
            color: #000000;
            padding-bottom: 6px;
            border-bottom: 1px solid #000;
          }
          .divide-y > * + * { border-top: 1px solid #000; }
          .flex-1 { flex: 1 1 0%; }
          .min-w-0 { min-width: 0; }
          .shrink-0 { flex-shrink: 0; }
          .overflow-hidden { overflow: hidden; }
          .mr-1\\.5 { margin-right: 6px; }
          .mt-6 { margin-top: 22px; }
          .py-3 { padding-top: 10px; padding-bottom: 10px; }
          .py-4 { padding-top: 14px; padding-bottom: 14px; }
          .border-l { border-left: 1px solid #000; }
          .no-print {
            display: none !important;
          }
          .page-break {
            page-break-after: always;
            break-after: page;
          }
          .contract-clauses {
            font-size: 11.5px;
            line-height: 1.65;
            text-align: justify;
          }
          .contract-clauses p {
            margin-bottom: 7px;
          }
          .a5-voucher-box {
            border: 1.5px solid #000;
            border-radius: 7px;
            padding: 9px 11px;
            background: #ffffff;
            font-size: 10px;
            line-height: 1.35;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .invoice-header {
            display: grid;
            grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr) minmax(0, 0.85fr);
            align-items: center;
            gap: 10px;
            border-bottom: 1.5px solid #000;
            padding-bottom: 6px;
          }
          .invoice-header-right {
            text-align: right;
          }
          .invoice-company-name {
            font-size: 12.5px;
            font-weight: 900;
            color: #000;
            line-height: 1.25;
          }
          .invoice-company-meta {
            font-size: 8.5px;
            color: #374151;
            font-weight: 600;
            margin-top: 2px;
            line-height: 1.3;
          }
          .invoice-header-center {
            text-align: center;
          }
          .invoice-badge-box {
            display: inline-block;
            border: 1px solid #000;
            border-radius: 5px;
            padding: 3px 10px;
            background: #ffffff;
          }
          .invoice-badge-title {
            display: block;
            font-size: 10px;
            font-weight: 900;
            color: #000;
          }
          .invoice-badge-sub {
            display: block;
            font-size: 8.5px;
            font-weight: 700;
            color: #374151;
            margin-top: 1px;
          }
          .invoice-header-left {
            text-align: left;
            display: flex;
            flex-direction: column;
            align-items: flex-end;
            gap: 2px;
          }
          .invoice-number-line {
            font-size: 11px;
            font-weight: 900;
            color: #000;
            white-space: nowrap;
          }
          .invoice-date-line {
            font-size: 9px;
            font-weight: 700;
            color: #374151;
            white-space: nowrap;
          }
          .invoice-signatures {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 24px;
            padding-top: 8px;
            border-top: 1px solid #000;
            text-align: center;
            font-size: 9.5px;
            font-weight: 800;
          }
          .invoice-sig-col {
            display: flex;
            flex-direction: column;
            align-items: center;
          }
          .invoice-sig-line {
            width: 68%;
            height: 22px;
            border-bottom: 1px dashed #4b5563;
            margin-top: 4px;
          }
          .invoice-cut-divider {
            border-top: 1px dashed #9ca3af;
            margin: 10px 0;
            height: 0;
          }
          .flex { display: flex; }
          .flex-col { flex-direction: column; }
          .items-start { align-items: flex-start; }
          .items-center { align-items: center; }
          .items-end { align-items: flex-end; }
          .justify-between { justify-content: space-between; }
          .justify-center { justify-content: center; }
          .justify-end { justify-content: flex-end; }
          .grid { display: grid; }
          .grid-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .grid-cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
          .grid-cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
          .gap-1 { gap: 4px; }
          .gap-1\\.5 { gap: 6px; }
          .gap-2 { gap: 8px; }
          .gap-3 { gap: 12px; }
          .gap-4 { gap: 16px; }
          .gap-6 { gap: 24px; }
          .space-y-0\\.5 > * + * { margin-top: 2px; }
          .space-y-1 > * + * { margin-top: 4px; }
          .space-y-1\\.5 > * + * { margin-top: 6px; }
          .space-y-2 > * + * { margin-top: 7px; }
          .space-y-3 > * + * { margin-top: 10px; }
          .space-y-4 > * + * { margin-top: 14px; }
          .space-y-8 > * + * { margin-top: 28px; }
          .p-1 { padding: 4px; }
          .p-1\\.5 { padding: 6px; }
          .p-2 { padding: 8px; }
          .p-2\\.5 { padding: 10px; }
          .p-3 { padding: 10px; }
          .p-6 { padding: 20px; }
          .px-1 { padding-left: 4px; padding-right: 4px; }
          .px-1\\.5 { padding-left: 6px; padding-right: 6px; }
          .px-2 { padding-left: 8px; padding-right: 8px; }
          .px-3 { padding-left: 12px; padding-right: 12px; }
          .px-5 { padding-left: 20px; padding-right: 20px; }
          .px-6 { padding-left: 24px; padding-right: 24px; }
          .py-0\\.5 { padding-top: 2px; padding-bottom: 2px; }
          .py-1 { padding-top: 4px; padding-bottom: 4px; }
          .py-1\\.5 { padding-top: 6px; padding-bottom: 6px; }
          .pt-0\\.5 { padding-top: 2px; }
          .pt-1\\.5 { padding-top: 6px; }
          .pt-2 { padding-top: 8px; }
          .pt-4 { padding-top: 16px; }
          .pb-0\\.5 { padding-bottom: 2px; }
          .pb-1\\.5 { padding-bottom: 6px; }
          .pb-2 { padding-bottom: 8px; }
          .pb-3 { padding-bottom: 12px; }
          .pr-2 { padding-right: 8px; }
          .mt-0\\.5 { margin-top: 2px; }
          .mb-1 { margin-bottom: 4px; }
          .mx-auto { margin-left: auto; margin-right: auto; }
          .border { border: 1px solid #000; }
          .border-2 { border: 2px solid #000; }
          .border-b { border-bottom: 1px solid #000; }
          .border-b-2 { border-bottom: 2px solid #000; }
          .border-t { border-top: 1px solid #000; }
          .border-t-2 { border-top: 2px solid #000; }
          .border-r { border-right: 1px solid #d1d5db; }
          .border-gray-200 { border-color: #e5e7eb; }
          .border-gray-300 { border-color: #d1d5db; }
          .border-gray-400 { border-color: #9ca3af; }
          .border-gray-500 { border-color: #6b7280; }
          .border-dashed { border-style: dashed; }
          .border-black { border-color: #000; }
          .rounded { border-radius: 4px; }
          .rounded-lg { border-radius: 8px; }
          .rounded-xl { border-radius: 12px; }
          .text-right { text-align: right; }
          .text-left { text-align: left; }
          .text-center { text-align: center; }
          .text-justify { text-align: justify; }
          .text-\\[8px\\] { font-size: 8px; }
          .text-\\[8\\.5px\\] { font-size: 8.5px; }
          .text-\\[9px\\] { font-size: 9px; }
          .text-\\[9\\.5px\\] { font-size: 9.5px; }
          .text-\\[10px\\] { font-size: 10px; }
          .text-\\[10\\.5px\\] { font-size: 10.5px; }
          .text-\\[11px\\] { font-size: 11px; }
          .text-\\[11\\.5px\\] { font-size: 11.5px; }
          .text-xs { font-size: 11px; }
          .text-sm { font-size: 12.5px; }
          .text-lg { font-size: 15px; }
          .text-xl { font-size: 17px; }
          .leading-none { line-height: 1.1; }
          .leading-tight { line-height: 1.3; }
          .leading-relaxed { line-height: 1.5; }
          .whitespace-nowrap { white-space: nowrap; }
          .block { display: block; }
          .font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
          .font-medium { font-weight: 500; }
          .font-semibold { font-weight: 600; }
          .font-bold { font-weight: 700; }
          .font-extrabold { font-weight: 800; }
          .font-black { font-weight: 900; }
          .text-black { color: #000000; }
          .text-gray-600 { color: #4b5563; }
          .text-gray-700 { color: #374151; }
          .text-gray-800 { color: #1f2937; }
          .bg-black { background-color: #000000 !important; color: #ffffff !important; }
          .text-white { color: #ffffff !important; }
          .bg-white { background-color: #ffffff !important; }
          .bg-gray-100 { background-color: #f3f4f6 !important; }
          .bg-gray-200 { background-color: #e5e7eb !important; }
          .w-full { width: 100%; }
          .w-6 { width: 24px; }
          .w-7 { width: 28px; }
          .h-7 { height: 28px; }
          .w-10 { width: 40px; }
          .w-12 { width: 48px; }
          .w-16 { width: 64px; }
          .w-20 { width: 80px; }
          .w-24 { width: 96px; }
          .w-28 { width: 112px; }
        </style>
      </head>
      <body>
        ${printableElement.innerHTML}
      </body>
      </html>
    `);
    doc.close();

    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    }, 250);
  };

  // Export Invoice to XLSX
  const exportInvoiceXLSX = () => {
    const htmlTable = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta http-equiv="content-type" content="text/plain; charset=UTF-8"/>
        <style>
          body { font-family: Tahoma, Arial, sans-serif; direction: rtl; }
          table { border-collapse: collapse; width: 100%; text-align: right; }
          th, td { border: 1px solid #000; padding: 8px; font-size: 12px; }
          th { background-color: #333; color: #fff; font-weight: bold; text-align: center; }
        </style>
      </head>
      <body>
        <h2>${profile.companyName}</h2>
        <h3>فاتورة بيع رقم: ${invoiceNo}</h3>
        <table>
          <tr><th>اسم العميل</th><td>${c.borrowerName}</td><th>نوع الفاتورة</th><td>اقساط</td></tr>
          <tr><th>العنوان</th><td>${borrower?.city || 'سامراء'}</td><th>التاريخ</th><td>${c.startDate}</td></tr>
        </table>
        <br/>
        <table>
          <thead>
            <tr>
              <th>ت</th><th>اسم المادة</th><th>العدد</th><th>الوحدة</th><th>سعر الوحدة</th><th>الاجمالي</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>${invoiceItem.index}</td><td>${invoiceItem.itemName}</td><td>${invoiceItem.quantity}</td><td>${invoiceItem.unit}</td><td>${formatNumber(invoiceItem.unitPriceIQD)}</td><td>${formatNumber(invoiceItem.totalPriceIQD)}</td>
            </tr>
          </tbody>
        </table>
        <br/>
        <table>
          <tr><th>المبلغ الإجمالي</th><td>${formatNumber(c.totalSalePriceIQD)} د.ع</td></tr>
          <tr><th>الدفعة المقدمة</th><td>${formatNumber(c.downPaymentIQD)} د.ع</td></tr>
          <tr><th>المبلغ الصافي المؤجل</th><td>${formatNumber(c.financedAmountIQD)} د.ع</td></tr>
          <tr><th>التفقيط</th><td>${tafqeetIQD(c.totalSalePriceIQD)}</td></tr>
        </table>
      </body>
      </html>
    `;
    downloadFile(htmlTable, `فاتورة_بيع_${invoiceNo}_${c.borrowerName}.xlsx`, 'application/vnd.ms-excel;charset=utf-8');
    showNotification('تم تصدير فاتورة البيع بصيغة Excel بنجاح');
  };

  // Export Invoice to CSV
  const exportInvoiceCSV = () => {
    let csvContent = '\uFEFF';
    csvContent += `${profile.companyName} - فاتورة بيع رسمية\n`;
    csvContent += `رقم الفاتورة,${invoiceNo}\n`;
    csvContent += `رقم العقد,${getContractNumber(c)}\n`;
    csvContent += `اسم العميل,${c.borrowerName}\n`;
    csvContent += `العنوان,${borrower?.city || 'سامراء'}\n`;
    csvContent += `التاريخ,${c.startDate}\n\n`;
    csvContent += `ت,اسم المادة,العدد,الوحدة,سعر الوحدة,الاجمالي\n`;
    csvContent += `${invoiceItem.index},${invoiceItem.itemName},${invoiceItem.quantity},${invoiceItem.unit},${invoiceItem.unitPriceIQD},${invoiceItem.totalPriceIQD}\n\n`;
    csvContent += `المبلغ الإجمالي,${c.totalSalePriceIQD}\n`;
    csvContent += `الدفعة المقدمة,${c.downPaymentIQD}\n`;
    csvContent += `المبلغ الصافي المؤجل,${c.financedAmountIQD}\n`;
    csvContent += `التفقيط,${tafqeetIQD(c.totalSalePriceIQD)}\n`;
    downloadFile(csvContent, `فاتورة_بيع_${invoiceNo}_${c.borrowerName}.csv`, 'text/csv;charset=utf-8;');
    showNotification('تم تصدير فاتورة البيع بصيغة CSV بنجاح');
  };

  // Export Contract to XLSX
  const exportContractXLSX = () => {
    const htmlTable = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta http-equiv="content-type" content="text/plain; charset=UTF-8"/>
        <style>
          body { font-family: Tahoma, Arial, sans-serif; direction: rtl; text-align: right; }
          table { border-collapse: collapse; width: 100%; text-align: right; }
          th, td { border: 1px solid #000; padding: 6px 10px; font-size: 11px; }
          th { background-color: #f3f4f6; color: #000; font-weight: bold; width: 25%; }
        </style>
      </head>
      <body>
        <div style="text-align: center; margin-bottom: 12px;">
          <p style="font-size: 12px; margin: 0;">بسم الله الرحمن الرحيم</p>
          <h2 style="margin: 4px 0;">((امان للتجارة والبيع بالتقسيط))</h2>
          <h3 style="margin: 4px 0;">عقد بيع</h3>
          <p style="margin: 2px 0; font-weight: bold;">رقم العقد: ${getContractNumber(c)} - تاريخ العقد: ${c.startDate}</p>
        </div>
        <table>
          <tr><th>الطرف الأول</th><td>مكتب امان للتجارة والبيع بالتقسيط - رقم الاجازة (          )</td></tr>
          <tr><th>الطرف الثاني (المشتري)</th><td>${c.borrowerName} - المعرف بالهوية: ${borrower?.nationalId || 'مرفقة'}</td></tr>
          <tr><th>الكفيل الضامن</th><td>${guarantorName} - المعرف بالهوية: ${guarantor?.nationalId || 'مرفقة'}</td></tr>
          <tr><th>المبلغ الإجمالي</th><td>${formatNumber(c.totalSalePriceIQD)} دينار عراقي</td></tr>
          <tr><th>مدة السداد</th><td>${c.monthsCount} شهراً</td></tr>
        </table>
        <br/>
        <h4>بنود العقد:</h4>
        <ol style="line-height: 1.6; font-size: 11px;">
          <li>باع الطرف الأول للطرف الثاني السلعة التي تم الاتفاق عليها والمبينة في القائمة المرفقة طيا بثمن اجمالي قدره (${formatNumber(c.totalSalePriceIQD)}) دينار عراقي.</li>
          <li>تم اعتبار المبلغ الاجمالي في البند (1) دين على الطرف الثاني يلتزم بتسديده خلال مدة (${c.monthsCount}) شهرا على ان تسدد اقساطها في الموعد المحدد كل شهر دون تأخير وفقا لتاريخ هذا العقد.</li>
          <li>اقر الطرف الثاني أنه قد عاين البضاعة المبينة في القائمة المذكورة أعلاه معاينة تامة مانعة للجهالة الفاحشة واستلمها ورضي بها دون أدنى مسؤولية على الطرف الاول.</li>
          <li>يعتبر الكفيل (الكفيل الضامن) ضامنا للطرف الثاني ومتضامنا معه في الالتزام بالعقد وتسديد كامل مبلغ الدين وفقا لشروط واحكام هذا العقد.</li>
          <li>يقدم الطرف الثاني ضمانات مالية أو أوراق اعتماد أو أوراق ملكية أراضي أو منشآت أو عقارات او كمبيالة او بطاقة وظيفية او بطاقة دفع الكتروني حيث ما يثبت أنه يستطيع سداد قيمة البضاعة التي اشتراها حيث تعتبر ضمان حتى تسديد اخر قسط من المبلغ الكلي المطلوب.</li>
          <li>يحق للطرف الاول اللجوء إلى الكفيل وحسب الضمانات المقدمة منه لاقتضاء قيمة البضاعة في حال تعسر الطرف الثاني عن السداد وبعكسه يحق له اللجوء للقضاء لاقتضاء قيمتها.</li>
          <li>الطرف الأول غير مسؤول عن أي ضرر يصيب البضاعة بعد تسليمها للطرف الثاني مادام أنه قد سلمها له حسب المتفق عليه وحسب ما أرادها الطرف الثاني.</li>
          <li>يتنازل الطرف الاول عن أي ضمانات مالية أو أوراق اعتماد أو أوراق ملكية أراضي أو منشآت أو عقارات او كمبيالة او بطاقة وظيفية او بطاقة دفع الكتروني للطرف الثاني، فور استكمال تسديد المبلغ الكلي.</li>
          <li>أي مصروفات ورسوم وأتعاب المحامي في حال اقام الطرف الاول دعوة قضائية على الطرف الثاني عند النكول في هذا العقد او عدم سداد الاقساط المترتبة على هذا العقد يكون الطرف الثاني ملزم بدفعها عند اثبات احقية الطرف الاول امام المحكمة.</li>
          <li>يحرر عقد البيع هذا من ثلاث نسخ بيد كل طرف نسخة للعمل بها وقت اللزوم.</li>
        </ol>
        <p style="text-align: center; font-size: 10px; margin-top: 16px;">صلاح الدين - سامراء – الضباط / موبايل (07707955669) - (07802424099)</p>
      </body>
      </html>
    `;
    downloadFile(htmlTable, `عقد_بيع_${getContractNumber(c)}_${c.borrowerName}.xlsx`, 'application/vnd.ms-excel;charset=utf-8');
    showNotification('تم تصدير عقد البيع بصيغة Excel بنجاح');
  };

  // Export Promissory Notes to XLSX
  const exportPromissoryXLSX = () => {
    const htmlTable = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta http-equiv="content-type" content="text/plain; charset=UTF-8"/>
        <style>
          body { font-family: Tahoma, Arial, sans-serif; direction: rtl; text-align: right; }
          table { border-collapse: collapse; width: 100%; text-align: right; }
          th, td { border: 1px solid #000; padding: 6px 10px; font-size: 11px; }
          th { background-color: #f3f4f6; color: #000; font-weight: bold; width: 20%; }
        </style>
      </head>
      <body>
        <div style="text-align: center; margin-bottom: 12px;">
          <p style="font-size: 12px; margin: 0;">بسم الله الرحمن الرحيم</p>
          <h2 style="margin: 4px 0;">${profile.companyName || 'مكتب أمان للتقسيط'}</h2>
          <h3 style="margin: 4px 0;">سجل الكمبيالات الرسمية (4 نسخ)</h3>
          <p style="margin: 2px 0; font-weight: bold;">رقم العقد: ${getContractNumber(c)} - اسم المدين: ${c.borrowerName}</p>
        </div>
        <table>
          <thead>
            <tr>
              <th>ت</th>
              <th>الكمبيالة</th>
              <th>الطرف (الصفة)</th>
              <th>العدد</th>
              <th>اسم المدين</th>
              <th>المبلغ (د.ع)</th>
              <th>التفقيط</th>
              <th>تاريخ التحرير</th>
              <th>تاريخ الاستحقاق</th>
              <th>المستفيد</th>
            </tr>
          </thead>
          <tbody>
            ${promissoryNumbers.map((num, idx) => {
              const party = resolvePromissoryParty(idx, c, borrower);
              return `
              <tr>
                <td>${idx + 1}</td>
                <td>الكمبيالة ${idx + 1}</td>
                <td>${party.roleLabel}</td>
                <td>${num}</td>
                <td>${party.name || 'غير مسجل'}</td>
                <td>${formatNumber(debtAmount)}</td>
                <td>${formatPromissoryTafqeet(debtAmount)}</td>
                <td>${c.startDate || ''}</td>
                <td>حين الطلب</td>
                <td>${profile.companyName || 'مكتب أمان للتقسيط'}</td>
              </tr>
            `;
            }).join('')}
          </tbody>
        </table>
      </body>
      </html>
    `;
    downloadFile(htmlTable, `كمبيالات_${getContractNumber(c)}_${c.borrowerName}.xlsx`, 'application/vnd.ms-excel;charset=utf-8');
    showNotification('تم تصدير سجل الكمبيالات بصيغة Excel بنجاح');
  };

  // Export Promissory Notes to CSV
  const exportPromissoryCSV = () => {
    let csvContent = '\uFEFF';
    csvContent += `${profile.companyName || 'مكتب أمان للتقسيط'} - سجل الكمبيالات الرسمية (4 كمبيالات: 2 للزبون + 2 للكفيل)\n`;
    csvContent += `رقم العقد,${getContractNumber(c)}\n`;
    csvContent += `اسم الزبون,${c.borrowerName}\n`;
    csvContent += `اسم الكفيل,${guarantor?.name || 'غير مسجل'}\n`;
    csvContent += `العنوان,${formattedBorrowerAddress}\n`;
    csvContent += `المبلغ بالدينار,${debtAmount}\n`;
    csvContent += `المبلغ كتابة,${formatPromissoryTafqeet(debtAmount)}\n\n`;
    csvContent += `ت,الكمبيالة,الصفة,العدد,اسم المدين,المبلغ,تاريخ التحرير,تاريخ الاستحقاق,المستفيد\n`;
    promissoryNumbers.forEach((num, idx) => {
      const party = resolvePromissoryParty(idx, c, borrower);
      csvContent += `${idx + 1},الكمبيالة ${idx + 1},${party.roleLabel},${num},${party.name || 'غير مسجل'},${debtAmount},${c.startDate || ''},حين الطلب,${profile.companyName || 'مكتب أمان للتقسيط'}\n`;
    });
    downloadFile(csvContent, `كمبيالات_${getContractNumber(c)}_${c.borrowerName}.csv`, 'text/csv;charset=utf-8;');
    showNotification('تم تصدير سجل الكمبيالات بصيغة CSV بنجاح');
  };

  // Export Schedule to XLSX
  const exportScheduleXLSX = () => {
    const htmlTable = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta http-equiv="content-type" content="text/plain; charset=UTF-8"/>
        <style>
          body { font-family: Tahoma, Arial, sans-serif; direction: rtl; }
          table { border-collapse: collapse; width: 100%; text-align: center; }
          th, td { border: 1px solid #000; padding: 6px; font-size: 11px; }
          th { background-color: #f2f2f2; font-weight: bold; }
        </style>
      </head>
      <body>
        <h2>${profile.companyName} - جدول الأقساط</h2>
        <table>
          <tr><th>اسم العميل</th><td>${c.borrowerName}</td><th>العنوان</th><td>${borrower?.city || 'سامراء'}</td><th>الهاتف</th><td>${borrower?.phone || ''}</td></tr>
          <tr><th>رقم العقد</th><td>${getContractNumber(c)}</td><th>اسم الكفيل</th><td>${guarantorName}</td><th>المادة المبيعة</th><td>${c.inventoryItemName}</td></tr>
          <tr><th>إجمالي المبلغ</th><td>${formatNumber(c.totalSalePriceIQD)} د.ع</td><th>الدفعة المقدمة</th><td>${formatNumber(c.downPaymentIQD)} د.ع</td><th>إجمالي المتبقي</th><td>${formatNumber(totalRemaining)} د.ع</td></tr>
        </table>
        <br/>
        <table>
          <thead>
            <tr>
              <th>ت</th><th>العملة</th><th>تاريخ الاستحقاق</th><th>مبلغ القسط</th><th>المسدد</th><th>المتبقي</th><th>تاريخ التسديد</th><th>الحالة</th>
            </tr>
          </thead>
          <tbody>
            ${c.schedules.map((sch) => `
              <tr>
                <td>${sch.installmentNumber}</td>
                <td>دينار</td>
                <td>${sch.dueDate}</td>
                <td>${formatNumber(sch.amountIQD)}</td>
                <td>${sch.status === 'PAID' ? formatNumber(sch.amountIQD) : '0'}</td>
                <td>${sch.status === 'PAID' ? '0' : formatNumber(sch.amountIQD)}</td>
                <td>${sch.paidDate || ''}</td>
                <td>${sch.status === 'PAID' ? 'مسدد' : 'قيد السداد'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </body>
      </html>
    `;
    downloadFile(htmlTable, `جدول_أقساط_${getContractNumber(c)}_${c.borrowerName}.xlsx`, 'application/vnd.ms-excel;charset=utf-8');
    showNotification('تم تصدير جدول الأقساط بصيغة Excel بنجاح');
  };

  // Export Schedule to CSV
  const exportScheduleCSV = () => {
    let csvContent = '\uFEFF';
    csvContent += `${profile.companyName} - جدول الأقساط الرسمية\n`;
    csvContent += `رقم العقد,${getContractNumber(c)}\n`;
    csvContent += `اسم العميل,${c.borrowerName}\n`;
    csvContent += `العنوان,${borrower?.city || 'سامراء'}\n`;
    csvContent += `اسم الكفيل,${guarantorName}\n`;
    csvContent += `إجمالي المبلغ,${c.totalSalePriceIQD}\n`;
    csvContent += `الدفعة المقدمة,${c.downPaymentIQD}\n`;
    csvContent += `إجمالي المتبقي,${totalRemaining}\n\n`;
    csvContent += `ت,العملة,تاريخ الاستحقاق,مبلغ القسط,المسدد,المتبقي,تاريخ التسديد,الحالة\n`;
    c.schedules.forEach((sch) => {
      const isPaid = sch.status === 'PAID';
      csvContent += `${sch.installmentNumber},دينار,${sch.dueDate},${sch.amountIQD},${isPaid ? sch.amountIQD : 0},${isPaid ? 0 : sch.amountIQD},${sch.paidDate || ''},${isPaid ? 'مسدد' : 'قيد السداد'}\n`;
    });
    downloadFile(csvContent, `جدول_أقساط_${getContractNumber(c)}_${c.borrowerName}.csv`, 'text/csv;charset=utf-8;');
    showNotification('تم تصدير جدول الأقساط بصيغة CSV بنجاح');
  };

  // Helper file downloader
  const downloadFile = (content: string, filename: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Format customer address cleanly without duplicating city or leaving a dangling dash
  const formattedBorrowerAddress = (() => {
    const city = (borrower?.city || 'سامراء').trim();
    const rawAddr = (borrower?.address || '').replace(/\s*-\s*$/, '').trim();
    if (!rawAddr) return city;
    if (rawAddr.startsWith(city)) return rawAddr;
    return `${city} - ${rawAddr}`;
  })();

  // Render a Single A5 Sales Invoice Voucher (Unified Screen Preview & Print PDF)
  const renderA5InvoiceVoucher = () => {
    const companyMetaParts = [
      profile.companyAddress,
      profile.companyPhone ? `هاتف: ${profile.companyPhone}` : ''
    ].filter(Boolean);

    return (
      <div className="a5-voucher-box border border-black rounded-lg p-3 space-y-2 text-[10px] leading-tight text-black bg-white shadow-none">
        {/* Unified 3-Column Header (Right: Company | Center: Invoice Type | Left: Number & Date) */}
        <div className="invoice-header grid grid-cols-3 items-center gap-2 border-b border-black pb-1.5">
          <div className="invoice-header-right text-right space-y-0.5">
            <h2 className="invoice-company-name text-[12.5px] font-black text-black leading-tight">{profile.companyName}</h2>
            {profile.companyActivity && (
              <p className="invoice-company-meta text-[8.5px] text-gray-800 font-semibold">{profile.companyActivity}</p>
            )}
            {companyMetaParts.length > 0 && (
              <p className="invoice-company-meta text-[8.5px] text-gray-700 font-semibold">{companyMetaParts.join(' | ')}</p>
            )}
          </div>

          <div className="invoice-header-center text-center">
            <div className="invoice-badge-box inline-block border border-black px-3 py-1.5 rounded bg-white">
              <span className="invoice-badge-title text-[11px] font-black text-black block">فاتورة بيع بالتقسيط</span>
            </div>
          </div>

          <div className="invoice-header-left text-left flex flex-col items-end space-y-0.5">
            <div className="invoice-number-line text-[11px] font-black text-black whitespace-nowrap">
              فاتورة رقم: <span className="font-mono font-black">{invoiceNo}</span>
            </div>
            <div className="invoice-date-line text-[9px] font-bold text-gray-700 whitespace-nowrap">
              التاريخ: <span className="font-mono">{c.startDate}</span>
            </div>
          </div>
        </div>

        {/* Customer & Guarantor Info Bar */}
        <div className="border border-black rounded p-1.5 grid grid-cols-2 gap-2 text-[9px] bg-white">
          <div className="space-y-0.5 text-right">
            <p><span className="font-bold text-gray-700">اسم العميل :</span> <strong className="font-black text-black text-[10px]">{c.borrowerName}</strong></p>
            <p><span className="font-bold text-gray-700">العنوان :</span> <span className="font-semibold text-black">{formattedBorrowerAddress}</span></p>
            <p><span className="font-bold text-gray-700">الهاتف :</span> <span className="font-mono font-bold text-black">{borrower?.phone || ''}</span></p>
          </div>
          <div className="space-y-0.5 text-right border-r border-gray-300 pr-2">
            <p><span className="font-bold text-gray-700">الكفيل الضامن :</span> <strong className="font-bold text-black">{guarantorName}</strong></p>
            <p><span className="font-bold text-gray-700">نوع الفاتورة :</span> <span className="font-bold text-black">أقساط شهرية ({c.monthsCount} شهر)</span></p>
          </div>
        </div>

        {/* Products Table */}
        <table className="w-full text-center border-collapse border border-black text-[9px]">
          <thead>
            <tr className="bg-gray-100 border-b border-black font-black text-black">
              <th className="border border-black py-1 px-1 w-6 whitespace-nowrap">ت</th>
              <th className="border border-black py-1 px-2 text-right">اسم المادة</th>
              <th className="border border-black py-1 px-1 w-10 whitespace-nowrap">العدد</th>
              <th className="border border-black py-1 px-1.5 w-12 whitespace-nowrap">الوحدة</th>
              <th className="border border-black py-1 px-2 w-24 whitespace-nowrap">سعر الوحدة</th>
              <th className="border border-black py-1 px-2 w-24 whitespace-nowrap">الاجمالي</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-black font-bold">
              <td className="border border-black py-1 px-1 font-mono">{invoiceItem.index}</td>
              <td className="border border-black py-1 px-2 text-right font-extrabold pr-2">{invoiceItem.itemName}</td>
              <td className="border border-black py-1 px-1 font-mono">{invoiceItem.quantity}</td>
              <td className="border border-black py-1 px-1.5">{invoiceItem.unit}</td>
              <td className="border border-black py-1 px-2 font-mono font-black whitespace-nowrap">{formatNumber(invoiceItem.unitPriceIQD)}</td>
              <td className="border border-black py-1 px-2 font-mono font-black whitespace-nowrap">{formatNumber(invoiceItem.totalPriceIQD)}</td>
            </tr>
          </tbody>
        </table>

        {/* Financial Breakdown Grid */}
        <div className="grid grid-cols-2 gap-2 text-[9px] font-bold">
          <div className="border border-black rounded p-1.5 space-y-1 bg-white text-right">
            <div className="flex items-center justify-between border-b border-gray-200 pb-0.5">
              <span className="text-gray-700">الدفعة النقدية المقدمة:</span>
              <span className="font-mono font-black text-black whitespace-nowrap">{formatNumber(c.downPaymentIQD)} د.ع</span>
            </div>
            <div className="flex items-center justify-between border-b border-gray-200 pb-0.5">
              <span className="text-gray-700">عدد الأقساط الشهرية:</span>
              <span className="font-mono font-black text-black whitespace-nowrap">{c.monthsCount} شهر</span>
            </div>
            <div className="flex items-center justify-between pt-0.5">
              <span className="text-black font-extrabold">المبلغ المتبقي بالتقسيط:</span>
              <span className="font-mono text-[10px] font-black text-black whitespace-nowrap">{formatNumber(c.financedAmountIQD)} د.ع</span>
            </div>
          </div>

          <div className="border border-black rounded p-1.5 space-y-1 bg-white text-left">
            <div className="flex items-center justify-between border-b border-gray-200 pb-0.5">
              <span className="text-gray-700 font-bold">المبلغ الإجمالي:</span>
              <span className="font-mono font-black text-black whitespace-nowrap">{formatNumber(c.totalSalePriceIQD)} د.ع</span>
            </div>
            <div className="flex items-center justify-between border-b border-gray-200 pb-0.5">
              <span className="text-gray-700 font-bold">القسط الشهري:</span>
              <span className="font-mono font-black text-black whitespace-nowrap">{formatNumber(c.monthlyInstallmentIQD)} د.ع</span>
            </div>
            <div className="flex items-center justify-between pt-0.5 font-black text-[10px]">
              <span>المبلغ الصافي:</span>
              <span className="font-mono text-[10px] whitespace-nowrap">{formatNumber(c.totalSalePriceIQD)} د.ع</span>
            </div>
          </div>
        </div>

        {/* Tafqeet Bar */}
        <div className="border border-black rounded px-2 py-1 text-[8.5px] font-bold text-center bg-white">
          فقط: <span className="font-black text-black">{tafqeetIQD(c.totalSalePriceIQD)}</span>
        </div>

        {/* Clean Signatures Footer */}
        <div className="invoice-signatures pt-2 border-t border-black grid grid-cols-2 gap-6 text-center text-[9.5px] font-extrabold">
          <div className="invoice-sig-col flex flex-col items-center">
            <span className="text-black">توقيع المشتري</span>
            <div className="invoice-sig-line w-40 border-b border-dashed border-gray-500 mt-5" />
          </div>
          <div className="invoice-sig-col flex flex-col items-center">
            <span className="text-black">الادارة</span>
            <div className="invoice-sig-line w-40 border-b border-dashed border-gray-500 mt-5" />
          </div>
        </div>
      </div>
    );
  };

  // Render a Single Official Promissory Note (A4 Portrait - Iraqi Legal Standard matching Word Doc)
  // Copies 1 & 2 (copyIndex 0, 1): Between Customer (الزبون) and Aman Office
  // Copies 3 & 4 (copyIndex 2, 3): Between Guarantor (الكفيل) and Aman Office
  const renderPromissoryNote = (copyNum: number, copyIndex: number) => {
    const officeName = profile.companyName || 'مكتب أمان للتقسيط';
    const party = resolvePromissoryParty(copyIndex, c, borrower);

    return (
      <div
        key={`promissory-sheet-${copyNum}`}
        dir="rtl"
        className="promissory-a4-sheet w-full max-w-[195mm] mx-auto border-[4px] border-double border-black rounded p-7 sm:p-8 flex flex-col justify-start text-black bg-white shadow-none text-right font-sans my-4 print:my-0 print:border-black"
        style={{
          outline: '1.5px solid #000',
          outlineOffset: '3px'
        }}
      >
        {/* Top Header */}
        <div className="text-center space-y-1.5 pb-2">
          <p className="text-[13px] font-bold text-gray-900 font-serif">بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ</p>
          <div className="inline-block">
            <h1 className="text-2xl font-black tracking-widest text-black px-8 py-0.5 border-b-2 border-black inline-block">
              كمبيالة
            </h1>
          </div>
        </div>

        {/* Main Boxed Content (Verbatim docx tbl2) */}
        <div className="border border-black rounded text-[12px] leading-relaxed divide-y divide-black mt-2">
          {/* Row 0: Serial Number & Date */}
          <div className="flex items-center justify-between px-5 py-3 bg-gray-50/50 print:bg-transparent">
            <div className="font-extrabold text-[13px]">
              العدد / <span className="font-mono text-base font-black px-2">{copyNum}</span>
            </div>
            <div className="font-bold text-[12px]">
              التاريخ: &nbsp;&nbsp;<span className="font-mono">{c.startDate || '       /       /  202'}</span>
            </div>
          </div>

          {/* Row 1: Issue Date & Due Date */}
          <div className="flex items-center justify-between px-5 py-3 font-bold text-[12px]">
            <div>
              في &nbsp;&nbsp;<span className="font-mono">{c.startDate || '       /          /  202'}</span>
            </div>
            <div className="flex items-center gap-2">
              <span>تاريخ الاستحقاق /</span>
              <span className="font-black text-[12.5px]">حين الطلب</span>
            </div>
          </div>

          {/* Row 2: Debt Body & Verbatim Legal Pledge */}
          <div className="px-6 py-4 space-y-3 text-justify text-[12px] leading-loose">
            <div className="font-extrabold text-[12.5px] border-b border-dashed border-gray-400 pb-2">
              <span className="underline underline-offset-4 decoration-1">{formatPromissoryTafqeet(debtAmount)}</span>
            </div>

            <p className="leading-loose">
              أني{' '}
              {party.name ? (
                <strong className="font-black text-black px-1">{party.name}</strong>
              ) : (
                <span className="text-gray-400 px-1">........................................</span>
              )}{' '}
              عندي بموجب هذه الكمبيالة وغب مرور <strong className="font-bold">حين الطلب</strong> من تاريخه أعلاه
              ملزم أن ادفع نقداً في سامراء لأمر <strong className="font-black text-black px-1 underline underline-offset-4">{officeName}</strong> المبلغ المرقم اعلاه فقط.
              &nbsp;<strong className="font-mono font-black text-black px-1">({formatNumber(debtAmount)})</strong> دينار عراقي
              لاغير والعوض وصلني عن قيمة قرضة حسنة التي استلمتها وقبلتها عن كل عيب فيها بالتمام
            </p>
          </div>

          {/* Row 3: Debtor Acceptance and Identity */}
          <div className="px-6 py-4 space-y-3 text-[12px]">
            <p className="font-black text-[12.5px] underline underline-offset-4 mb-1">عن إقرار وقبول المدين</p>

            <div className="grid grid-cols-1 gap-2.5">
              <div className="flex items-center min-w-0">
                <span className="font-bold min-w-[140px] shrink-0">الاســـــــــــــــــــــم :</span>
                {party.name ? (
                  <span className="font-extrabold text-black">{party.name}</span>
                ) : (
                  <span className="flex-1 overflow-hidden whitespace-nowrap text-gray-400 select-none tracking-wider">
                    ........................................................................................................................
                  </span>
                )}
              </div>
              <div className="flex items-center min-w-0">
                <span className="font-bold min-w-[140px] shrink-0">العنــــــــــــــــــوان :</span>
                {party.address ? (
                  <span>{party.address}</span>
                ) : (
                  <span className="flex-1 overflow-hidden whitespace-nowrap text-gray-400 select-none tracking-wider">
                    ........................................................................................................................
                  </span>
                )}
              </div>
              <div className="flex items-center min-w-0">
                <span className="font-bold min-w-[140px] shrink-0">رقم البطاقة الوطنية :</span>
                {party.nationalId ? (
                  <span className="font-mono font-bold text-black">{party.nationalId}</span>
                ) : (
                  <span className="flex-1 overflow-hidden whitespace-nowrap text-gray-400 select-none tracking-wider">
                    ........................................................................................................................
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-4 pt-1">
                <div className="flex items-center min-w-0">
                  <span className="font-bold shrink-0">تاريخ البطاقة الوطنية :</span>
                  <span className="flex-1 overflow-hidden whitespace-nowrap text-gray-400 mr-1.5 select-none tracking-wider">
                    ................................................................................
                  </span>
                </div>
                <div className="flex items-center min-w-0 pr-2">
                  <span className="font-bold shrink-0">التوقيع والبصمة:</span>
                  <span className="flex-1 overflow-hidden whitespace-nowrap text-gray-400 mr-1.5 select-none tracking-wider">
                    ................................................................................
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Row 4: Witness Attestation Preamble */}
          <div className="px-5 py-3 text-[11.5px] font-bold text-gray-800 bg-gray-50/50 print:bg-transparent text-center">
            نحن الموقعين ادناه نشهد على صحة ماجاء في مندرجات الكمبيالة أعلاه ............
          </div>
        </div>

        {/* Lower Witnesses Section (Verbatim docx tbl5 - Only "الشاهد", blank for handwriting per Iraqi law) */}
        <div className="mt-6 space-y-2.5">
          <h3 className="text-center font-black text-sm text-black underline underline-offset-4">
            كمبيالة
          </h3>

          <div className="promissory-witness-grid grid grid-cols-2 border border-black rounded bg-white">
            {/* Witness 1 */}
            <div className="promissory-witness-box min-h-[155px] p-3 border-l border-black flex flex-col">
              <p className="promissory-witness-title font-black text-xs text-center text-black border-b border-black pb-1.5">
                الشاهد
              </p>
            </div>

            {/* Witness 2 */}
            <div className="promissory-witness-box min-h-[155px] p-3 flex flex-col">
              <p className="promissory-witness-title font-black text-xs text-center text-black border-b border-black pb-1.5">
                الشاهد
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-200 hub-modal-overlay"
    >
      {/* Strict Print CSS for Direct Browser Print as Fallback */}
      <style jsx global>{`
        @media print {
          @page {
            size: ${activeDocTab === 'SCHEDULE' ? 'A4 landscape' : 'A4 portrait'};
            margin: 4mm 6mm !important;
          }

          html, body {
            background: #ffffff !important;
            background-color: #ffffff !important;
            color: #000000 !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
            height: auto !important;
            overflow: visible !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          .no-print,
          .hub-no-print,
          nav,
          header,
          button {
            display: none !important;
          }

          .hub-modal-overlay {
            position: static !important;
            display: block !important;
            background: #ffffff !important;
            background-color: #ffffff !important;
            padding: 0 !important;
            margin: 0 !important;
            width: 100% !important;
            height: auto !important;
            overflow: visible !important;
            backdrop-filter: none !important;
          }

          .hub-main-window {
            position: static !important;
            display: block !important;
            background: #ffffff !important;
            background-color: #ffffff !important;
            border: none !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            width: 100% !important;
            max-width: 100% !important;
            height: auto !important;
            max-height: none !important;
            overflow: visible !important;
            margin: 0 !important;
            padding: 0 !important;
          }

          #printable-hub-document {
            display: block !important;
            background: #ffffff !important;
            background-color: #ffffff !important;
            color: #000000 !important;
            width: 100% !important;
            height: auto !important;
            overflow: visible !important;
            padding: 0 !important;
            margin: 0 !important;
          }

          .print-a4-dual-a5-sheet {
            display: block !important;
            width: 100% !important;
            max-width: 195mm !important;
            margin: 0 auto !important;
            background: #ffffff !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }

          .a5-voucher-box {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            background: #ffffff !important;
            background-color: #ffffff !important;
          }
        }
      `}</style>

      {/* Main Screen Container */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-6xl max-h-[96vh] flex flex-col overflow-hidden shadow-2xl relative hub-main-window cursor-default"
      >
        {/* Floating Notification */}
        {notification && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-[90] bg-emerald-600 text-white px-5 py-2 rounded-xl text-xs font-bold shadow-xl border border-emerald-400/30 flex items-center gap-2 animate-bounce no-print">
            <CheckCircle2 className="w-4 h-4" />
            <span>{notification}</span>
          </div>
        )}

        {/* Top Control & Document Switcher Header */}
        <div className="p-4 bg-slate-950 border-b border-slate-800 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 no-print">
          {/* Left / Info & Title */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-purple-500/20 to-blue-500/20 text-purple-400 flex items-center justify-center border border-purple-500/30 shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-white text-base">مركز مستندات التقسيط الموحد</h3>
                <span className="px-2.5 py-0.5 rounded-full bg-blue-500/10 text-blue-400 text-[11px] font-mono font-bold border border-blue-500/20">
                  عقد: #{getContractNumber(c)}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                الزبون: <strong className="text-slate-200">{c.borrowerName}</strong> | المادة: {c.inventoryItemName}
              </p>
            </div>
          </div>

          {/* Center / 3-in-1 Tabs Switcher */}
          <div className="flex items-center justify-center bg-slate-900 p-1 rounded-2xl border border-slate-800 self-center">
            <button
              onClick={() => setActiveDocTab('INVOICE')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeDocTab === 'INVOICE'
                  ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/15'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>فاتورة بيع (نسختين A5 في A4)</span>
            </button>

            <button
              onClick={() => setActiveDocTab('CONTRACT')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeDocTab === 'CONTRACT'
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-600/15'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              <span>عقد بيع بالتقسيط (A4)</span>
            </button>

            <button
              onClick={() => setActiveDocTab('PROMISSORY')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeDocTab === 'PROMISSORY'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/15 font-black'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>الكمبيالة (4 نسخ A4)</span>
            </button>

            <button
              onClick={() => setActiveDocTab('SCHEDULE')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeDocTab === 'SCHEDULE'
                  ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/15'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
              <span>جدول دفعات (A4 عرضي)</span>
            </button>
          </div>

          {/* Right / Print & Export Actions */}
          <div className="flex items-center gap-2 justify-end">
            <button
              onClick={handlePrint}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1.5 transition-all shadow-lg shadow-emerald-500/20 active:scale-95 cursor-pointer"
              title="طباعة نقية للورقة (بدون أي خلفيات أو حبر مهدور)"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة / PDF</span>
            </button>

            {/* Export XLSX based on current tab */}
            <button
              onClick={() => {
                if (activeDocTab === 'INVOICE') exportInvoiceXLSX();
                else if (activeDocTab === 'CONTRACT') exportContractXLSX();
                else if (activeDocTab === 'PROMISSORY') exportPromissoryXLSX();
                else exportScheduleXLSX();
              }}
              className="px-3 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition-all shadow-md active:scale-95 cursor-pointer"
              title="تصدير بصيغة Excel"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Excel</span>
            </button>

            {/* Export CSV based on current tab */}
            <button
              onClick={() => {
                if (activeDocTab === 'INVOICE') exportInvoiceCSV();
                else if (activeDocTab === 'CONTRACT') exportContractXLSX();
                else if (activeDocTab === 'PROMISSORY') exportPromissoryCSV();
                else exportScheduleCSV();
              }}
              className="px-3 py-2 rounded-xl bg-purple-500 hover:bg-purple-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition-all shadow-md active:scale-95 cursor-pointer"
              title="تصدير بصيغة CSV"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">CSV</span>
            </button>

            <button
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors mr-1 cursor-pointer"
              title="إغلاق النافذة"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* View Mode Bar for Invoice on Screen (Single vs Dual A5) */}
        {activeDocTab === 'INVOICE' && (
          <div className="bg-slate-950/60 px-6 py-2 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400 no-print">
            <div className="flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              <span>تخطيط الطباعة الرسمي: <strong className="text-slate-200">نسختين A5 في ورقة A4 واحدة</strong></span>
            </div>
            <div className="flex items-center gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800">
              <button
                onClick={() => setInvoiceScreenMode('DUAL_A5')}
                className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all cursor-pointer ${
                  invoiceScreenMode === 'DUAL_A5'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                ورقة A4 كاملة (2x A5)
              </button>
              <button
                onClick={() => setInvoiceScreenMode('SINGLE_A5')}
                className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all cursor-pointer ${
                  invoiceScreenMode === 'SINGLE_A5'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                معاينة مكبرة (A5 Zoom)
              </button>
            </div>
          </div>
        )}

        {/* View Mode Bar for Promissory Notes (All 4 Copies vs Individual Copy 1, 2, 3, 4) */}
        {activeDocTab === 'PROMISSORY' && (
          <div className="bg-slate-950/60 px-6 py-2 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 no-print">
            <div className="flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span>
                الكمبيالات القانونية:{' '}
                <strong className="text-slate-200">
                  2 للزبون ({c.borrowerName}) + 2 للكفيل ({guarantor?.name || 'غير مسجل'}) — الأعداد [{promissoryNumbers.join('، ')}]
                </strong>
              </span>
            </div>
            <div className="flex items-center gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800">
              <button
                onClick={() => setPromissoryCopyIndex('ALL')}
                className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all cursor-pointer ${
                  promissoryCopyIndex === 'ALL'
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                عرض كافة الأعداد (4 صفحات A4)
              </button>
              {promissoryNumbers.map((num, idx) => (
                <button
                  key={`btn-copy-${idx}`}
                  onClick={() => setPromissoryCopyIndex((idx + 1) as 1 | 2 | 3 | 4)}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all cursor-pointer ${
                    promissoryCopyIndex === idx + 1
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  العدد: {num} ({idx < 2 ? 'الزبون' : 'الكفيل'})
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* PRINTABLE DOCUMENT CORE */}
        {/* ========================================================================= */}
        <div id="printable-hub-document" className="flex-1 overflow-y-auto p-4 sm:p-6 bg-white text-black font-sans">
          {/* TAB 1: OFFICIAL SALES INVOICE (2x A5 in 1x A4 Page) */}
          {activeDocTab === 'INVOICE' && (
            <div className="w-full max-w-[196mm] mx-auto bg-white text-black print-a4-dual-a5-sheet">
              {/* TOP VOUCHER */}
              {renderA5InvoiceVoucher()}

              {/* Clean Subtle Dashed Cut Divider (No extra text) */}
              {(invoiceScreenMode === 'DUAL_A5' || typeof window !== 'undefined') && (
                <div className="invoice-cut-divider border-t border-dashed border-gray-400 my-3" />
              )}

              {/* BOTTOM VOUCHER */}
              {(invoiceScreenMode === 'DUAL_A5' || typeof window !== 'undefined') && (
                renderA5InvoiceVoucher()
              )}
            </div>
          )}

          {/* TAB 2: OFFICIAL LEGAL INSTALLMENT CONTRACT (A4 Portrait - 100% Arabic & RTL) */}
          {activeDocTab === 'CONTRACT' && (
            <div
              dir="rtl"
              className="contract-a4-sheet w-full max-w-[195mm] min-h-[270mm] mx-auto border-2 border-black rounded-xl p-6 sm:p-7 flex flex-col justify-between text-[11.5px] leading-relaxed text-black bg-white shadow-none text-right font-sans"
            >
              {/* Header */}
              <div className="text-center space-y-1.5 border-b-2 border-black pb-3">
                <p className="text-[13px] font-bold text-gray-800">بسم الله الرحمن الرحيم</p>
                <h1 className="text-2xl font-black tracking-wide text-black">((امان للتجارة والبيع بالتقسيط))</h1>
                <div className="flex items-center justify-between pt-1 text-[11.5px]">
                  <span className="font-mono font-bold">رقم العقد: {getContractNumber(c)}</span>
                  <h2 className="text-base font-extrabold text-black underline underline-offset-4">عقد بيع</h2>
                  <span className="font-mono font-bold">التاريخ: {c.startDate}</span>
                </div>
              </div>

              {/* Legal Opening */}
              <div className="font-bold text-[12px] text-justify pt-1 pb-0.5">
                في يوم <span className="font-mono">{c.startDate}</span> تم الاتفاق بين الطرف الأول والطرف الثاني على ما يلي: -
              </div>

              {/* 10 Clauses List (Strictly verbatim matching Word Document) */}
              <div className="contract-clauses space-y-2.5 text-[11.5px] leading-relaxed text-justify flex-1 flex flex-col justify-between py-1.5">
                <p>
                  <strong>1. </strong>
                  باع الطرف الأول للطرف الثاني السلعة التي تم الاتفاق عليها والمبينة في القائمة المرفقة طيا بثمن اجمالي قدره ({formatNumber(c.totalSalePriceIQD)}) دينار عراقي.
                </p>
                <p>
                  <strong>2. </strong>
                  تم اعتبار المبلغ الاجمالي في البند (1) دين على الطرف الثاني يلتزم بتسديده خلال مدة ({c.monthsCount}) شهرا على ان تسدد اقساطها في الموعد المحدد كل شهر دون تأخير وفقا لتاريخ هذا العقد.
                </p>
                <p>
                  <strong>3. </strong>
                  اقر الطرف الثاني أنه قد عاين البضاعة المبينة في القائمة المذكورة أعلاه معاينة تامة مانعة للجهالة الفاحشة واستلمها ورضي بها دون أدنى مسؤولية على الطرف الاول.
                </p>
                <p>
                  <strong>4. </strong>
                  يعتبر الكفيل (الكفيل الضامن) ضامنا للطرف الثاني ومتضامنا معه في الالتزام بالعقد وتسديد كامل مبلغ الدين وفقا لشروط واحكام هذا العقد.
                </p>
                <p>
                  <strong>5. </strong>
                  يقدم الطرف الثاني ضمانات مالية أو أوراق اعتماد أو أوراق ملكية أراضي أو منشآت أو عقارات او كمبيالة او بطاقة وظيفية او بطاقة دفع الكتروني حيث ما يثبت أنه يستطيع سداد قيمة البضاعة التي اشتراها حيث تعتبر ضمان حتى تسديد اخر قسط من المبلغ الكلي المطلوب.
                </p>
                <p>
                  <strong>6. </strong>
                  يحق للطرف الاول اللجوء إلى الكفيل وحسب الضمانات المقدمة منه لاقتضاء قيمة البضاعة في حال تعسر الطرف الثاني عن السداد وبعكسه يحق له اللجوء للقضاء لاقتضاء قيمتها.
                </p>
                <p>
                  <strong>7. </strong>
                  الطرف الأول غير مسؤول عن أي ضرر يصيب البضاعة بعد تسليمها للطرف الثاني مادام أنه قد سلمها له حسب المتفق عليه وحسب ما أرادها الطرف الثاني.
                </p>
                <p>
                  <strong>8. </strong>
                  يتنازل الطرف الاول عن أي ضمانات مالية أو أوراق اعتماد أو أوراق ملكية أراضي أو منشآت أو عقارات او كمبيالة او بطاقة وظيفية او بطاقة دفع الكتروني للطرف الثاني، فور استكمال تسديد المبلغ الكلي.
                </p>
                <p>
                  <strong>9. </strong>
                  أي مصروفات ورسوم وأتعاب المحامي في حال اقام الطرف الاول دعوة قضائية على الطرف الثاني عند النكول في هذا العقد او عدم سداد الاقساط المترتبة على هذا العقد يكون الطرف الثاني ملزم بدفعها عند اثبات احقية الطرف الاول امام المحكمة.
                </p>
                <p>
                  <strong>10. </strong>
                  يحرر عقد البيع هذا من ثلاث نسخ بيد كل طرف نسخة للعمل بها وقت اللزوم.
                </p>
              </div>

              {/* Signatures & Legal Endorsement Section */}
              <div className="pt-4 border-t-2 border-black space-y-5">
                {/* Row 1: First Party & Second Party */}
                <div className="grid grid-cols-2 gap-8 text-right text-[11.5px]">
                  {/* First Party */}
                  <div className="space-y-1">
                    <p className="font-black text-black">الطرف الأول</p>
                    <p className="font-bold">مكتب امان للتجارة والبيع بالتقسيط</p>
                    <p className="font-mono text-gray-700">رقم الاجازة ( &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; )</p>
                    <div className="pt-6 text-[10.5px] text-gray-600">
                      <span>التوقيع والختم: ............................................</span>
                    </div>
                  </div>

                  {/* Second Party */}
                  <div className="space-y-1">
                    <p className="font-black text-black">الطرف الثاني</p>
                    <p className="font-bold">{c.borrowerName}</p>
                    <p className="text-gray-700">
                      المعرف بالهوية المرفقة {borrower?.nationalId ? `(${borrower.nationalId})` : '( .............................. )'}
                    </p>
                    <div className="pt-6 text-[10.5px] text-gray-600">
                      <span>التوقيع والبصمة الإبهامية: ............................................</span>
                    </div>
                  </div>
                </div>

                {/* Row 2: Date & Guarantor */}
                <div className="grid grid-cols-2 gap-8 text-right text-[11.5px] pt-1">
                  <div className="flex items-end font-mono text-gray-800 text-[11.5px]">
                    <span>في &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/ 202</span>
                  </div>

                  {/* Guarantor */}
                  <div className="space-y-1">
                    <p className="font-black text-black">الكفيل الضامن</p>
                    <p className="font-bold">{guarantorName}</p>
                    <p className="text-gray-700">
                      المعرف بالهوية المرفقة {guarantor?.nationalId ? `(${guarantor.nationalId})` : '( .............................. )'}
                    </p>
                    <div className="pt-6 text-[10.5px] text-gray-600">
                      <span>التوقيع والبصمة الإبهامية: ............................................</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Official Office Footer (Word Document Footer) */}
              <div className="border-t border-black pt-2.5 text-center text-[11px] font-bold text-gray-800">
                صلاح الدين - سامراء – الضباط / موبايل{' '}
                <span dir="ltr" className="font-mono font-extrabold text-black inline-block">(07707955669)</span>
                {' - '}
                <span dir="ltr" className="font-mono font-extrabold text-black inline-block">(07802424099)</span>
              </div>
            </div>
          )}

          {/* TAB 3: OFFICIAL PROMISSORY NOTE (4 COPIES A4 PORTRAIT) */}
          {activeDocTab === 'PROMISSORY' && (
            <div className="w-full max-w-[196mm] mx-auto bg-white text-black">
              {promissoryCopyIndex === 'ALL' ? (
                promissoryNumbers.map((num, idx) => (
                  <React.Fragment key={`promissory-wrapper-${num}`}>
                    {renderPromissoryNote(num, idx)}
                    {idx < promissoryNumbers.length - 1 && (
                      <div className="no-print my-6 border-t border-dashed border-slate-300 text-center text-[11px] text-slate-400 py-2">
                        --- نهاية صفحة الكمبيالة (العدد: {num} - {idx < 2 ? 'الزبون' : 'الكفيل'}) وبداية الكمبيالة التالية ---
                      </div>
                    )}
                  </React.Fragment>
                ))
              ) : (
                renderPromissoryNote(
                  promissoryNumbers[promissoryCopyIndex - 1],
                  promissoryCopyIndex - 1
                )
              )}
            </div>
          )}

          {/* TAB 4: OFFICIAL INSTALLMENT SCHEDULE (A4 Landscape) */}
          {activeDocTab === 'SCHEDULE' && (
            <div className="w-full max-w-[285mm] mx-auto space-y-3 text-[11px] leading-tight text-black bg-white">
              {/* Header Row */}
              <div className="flex items-start justify-between border-b-2 border-black pb-2">
                <div className="text-right space-y-0.5">
                  <h2 className="text-lg font-extrabold text-black">{profile.companyName}</h2>
                  <p className="text-[10.5px] text-black font-semibold">{profile.companyAddress}</p>
                  {profile.companyPhone && (
                    <p className="text-[10px] text-black font-mono font-bold">{profile.companyPhone}</p>
                  )}
                </div>

                <div className="border-2 border-black px-6 py-1 text-center rounded bg-white">
                  <h1 className="text-xl font-black tracking-wide text-black">جدول الأقساط الرسمية</h1>
                </div>

                <div className="text-left font-mono text-[10.5px]">
                  <p className="font-bold">رقم العقد: {getContractNumber(c)}</p>
                  <p className="text-[10px] text-gray-700 mt-0.5">تاريخ الإصدار: {c.startDate}</p>
                </div>
              </div>

              {/* Metadata Rows */}
              <div className="border border-black p-2.5 rounded space-y-1.5 bg-white">
                <div className="grid grid-cols-3 gap-3">
                  <div><strong className="font-bold">اسم العميل:</strong> {c.borrowerName}</div>
                  <div><strong className="font-bold">العنوان:</strong> {borrower?.city || 'سامراء'} - {borrower?.address || ''}</div>
                  <div><strong className="font-bold">الهاتف:</strong> {borrower?.phone || '07701234567'}</div>
                </div>
                <div className="grid grid-cols-3 gap-3 border-t border-gray-300 pt-1.5">
                  <div><strong className="font-bold">اسم الكفيل:</strong> {guarantorName}</div>
                  <div><strong className="font-bold">هاتف الكفيل:</strong> {guarantor?.phone || 'غير مسجل'}</div>
                  <div><strong className="font-bold">المادة المبيعة:</strong> {c.inventoryItemName}</div>
                </div>
              </div>

              {/* Totals Summary Bar */}
              <div className="grid grid-cols-4 gap-2 text-center font-bold text-[10.5px]">
                <div className="border border-black p-1.5 bg-white">
                  <span className="block text-[9.5px] text-gray-700">إجمالي قيمة البيع</span>
                  <span className="text-sm font-mono font-black">{formatNumber(c.totalSalePriceIQD)} د.ع</span>
                </div>
                <div className="border border-black p-1.5 bg-white">
                  <span className="block text-[9.5px] text-gray-700">الدفعة المقدمة</span>
                  <span className="text-sm font-mono font-black text-black">{formatNumber(c.downPaymentIQD)} د.ع</span>
                </div>
                <div className="border border-black p-1.5 bg-white">
                  <span className="block text-[9.5px] text-gray-700">إجمالي المسدد فعلياً</span>
                  <span className="text-sm font-mono font-black text-black">{formatNumber(totalPaid)} د.ع</span>
                </div>
                <div className="border border-black p-1.5 bg-white">
                  <span className="block text-[9.5px] text-gray-700">إجمالي المتبقي بالذمة</span>
                  <span className="text-sm font-mono font-black text-black">{formatNumber(totalRemaining)} د.ع</span>
                </div>
              </div>

              {/* Main Installment Table */}
              <div>
                <table className="w-full text-center border-collapse border-2 border-black text-[10.5px]">
                  <thead>
                    <tr className="bg-gray-100 border-b-2 border-black font-extrabold">
                      <th className="border border-black p-1.5 w-10">ت</th>
                      <th className="border border-black p-1.5 w-16">العملة</th>
                      <th className="border border-black p-1.5 w-28">تاريخ الاستحقاق</th>
                      <th className="border border-black p-1.5 w-28">مبلغ القسط</th>
                      <th className="border border-black p-1.5 w-24">المسدد</th>
                      <th className="border border-black p-1.5 w-28">المتبقي</th>
                      <th className="border border-black p-1.5 w-28">تاريخ التسديد</th>
                      <th className="border border-black p-1.5 w-24">الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.schedules.map((sch) => {
                      const isPaid = sch.status === 'PAID';
                      const paidAmt = isPaid ? formatNumber(sch.amountIQD) : '0';
                      const remAmt = isPaid ? '0' : formatNumber(sch.amountIQD);

                      return (
                        <tr key={sch.id} className="border-b border-black hover:bg-gray-50">
                          <td className="border border-black p-1 font-mono font-bold">{sch.installmentNumber}</td>
                          <td className="border border-black p-1">دينار</td>
                          <td className="border border-black p-1 font-mono">{sch.dueDate}</td>
                          <td className="border border-black p-1 font-mono font-bold">{formatNumber(sch.amountIQD)}</td>
                          <td className="border border-black p-1 font-mono font-bold">{paidAmt}</td>
                          <td className="border border-black p-1 font-mono font-bold">{remAmt}</td>
                          <td className="border border-black p-1 font-mono text-xs">{sch.paidDate || '---'}</td>
                          <td className="border border-black p-1 font-bold">
                            <span className={`px-2 py-0.5 rounded text-[10px] ${isPaid ? 'bg-gray-200 text-black' : 'bg-white text-black border border-black'}`}>
                              {isPaid ? 'مسدد' : 'قيد السداد'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Document Footer */}
              <div className="flex items-center justify-between text-[9.5px] text-gray-700 pt-2 border-t border-black font-mono">
                <span>صفحة 1 من 1</span>
                <span>تم التوليد والتوثيق بواسطة {profile.companyName} - {formatDate(new Date())}</span>
              </div>
            </div>
          )}
        </div>

        {/* Modal Bottom Status Bar */}
        <div className="p-3 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400 no-print">
          <div className="flex items-center gap-4">
            <span>مدة العقد: <strong className="text-white">{c.monthsCount} أشهر</strong></span>
            <span>•</span>
            <span>القسط الشهري: <strong className="text-emerald-400">{formatNumber(c.monthlyInstallmentIQD)} د.ع</strong></span>
          </div>

          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold transition-colors cursor-pointer"
          >
            إغلاق مركز المستندات
          </button>
        </div>
      </div>
    </div>
  );
};
