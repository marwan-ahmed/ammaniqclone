'use client';

import React, { useState, useMemo } from 'react';
import {
  Landmark,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowUpDown,
  Download,
  Printer,
  Search,
  TrendingUp,
  TrendingDown,
  CheckCircle2,
  Receipt,
  FileText,
  Boxes,
  X
} from 'lucide-react';
import { SimulationStore } from '@/services/simulation';
import { CompanyWithdrawalModal } from '@/components/common/CompanyWithdrawalModal';
import { formatTime, formatNumber } from '@/utils/formatters';
import { CompanyWithdrawalReceiptModal, CompanyWithdrawalReceiptData } from '@/components/common/CompanyWithdrawalReceiptModal';
import { DepositReceiptModal, DepositReceiptData } from '@/components/common/DepositReceiptModal';
import { EditDepositModal, EditDepositTarget } from '@/components/common/EditDepositModal';
import { getNextDepositReceiptNumber, getDepositReceiptNumber } from '@/utils/receiptNumbering';
import { DocumentDateField } from '@/components/common/DocumentDateField';
import { PrivacyMaskedAmount } from '@/components/common/PrivacyMaskedAmount';
import { usePrivacy } from '@/context/PrivacyContext';
import { PrivacyToggleButton } from '@/components/common/PrivacyToggleButton';
import { PrivacyMaskedText } from '@/components/common/PrivacyMaskedText';
import { usePermissions } from '@/context/PermissionContext';
import { summarizeContractsRemainingDebts } from '@/utils/walletRemainingDebts';
import {
  buildCompanyLedgerRows,
  buildCompanyRemainingDebtRows,
  CompanyFundDateFilter,
  CompanyFundSection,
  CompanyFundSortMode,
  CompanyFundTxFilter,
  filterAndSortCompanyLedgerRows,
  paginateList
} from '@/utils/companyFundLedger';
import {
  buildCompanyLedgerExcelHtml,
  buildCompanyLedgerPrintBodyHtml,
  buildCompanyRemainingDebtsExcelHtml,
  buildCompanyRemainingDebtsPrintBodyHtml
} from '@/utils/companyFundExport';
import { CompanyFundPaginationBar } from '@/components/common/CompanyFundPaginationBar';
import { CompanyRemainingDebtsTable } from '@/components/common/CompanyRemainingDebtsTable';
import {
  DEFAULT_COMPANY_REPORT_PROFILE,
  openPrintReportWindow
} from '@/utils/printReportHeader';

interface CompanyFundViewProps {
  store: SimulationStore;
  hasPermission?: (permission: string) => boolean;
  onWithdrawCompany?: (data: {
    amountIQD: number;
    recipientName: string;
    type: 'PROFIT_WITHDRAWAL' | 'CAPITAL_WITHDRAWAL' | 'GENERAL_WITHDRAWAL';
    categoryLabel?: string;
    notes?: string;
    receiptNo?: string;
    date?: string;
  }) => Promise<{ success: boolean; message: string }>;
  onDepositCapital?: (data: {
    walletId: string;
    amountIQD: number;
    notes?: string;
    date?: string;
  }) => Promise<{ success: boolean; message: string; receipt?: DepositReceiptData }>;
  onUpdateDeposit?: (data: {
    transactionId: string;
    newAmountIQD: number;
    passcode: string;
  }) => Promise<{ success: boolean; message: string }>;
  setActiveTab?: (tab: any) => void;
}

export const CompanyFundView: React.FC<CompanyFundViewProps> = ({
  store,
  hasPermission: propHasPermission,
  onWithdrawCompany,
  onDepositCapital,
  onUpdateDeposit,
  setActiveTab
}) => {
  const { hasPermission: contextHasPermission } = usePermissions();
  const hasPermission = propHasPermission || contextHasPermission;
  const [activeSection, setActiveSection] = useState<CompanyFundSection>('LEDGER');
  const [searchQuery, setSearchQuery] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<CompanyFundTxFilter>('ALL');
  const [dateFilter, setDateFilter] = useState<CompanyFundDateFilter>('ALL');
  const [sortMode, setSortMode] = useState<CompanyFundSortMode>('NEWEST');
  const [pageSize, setPageSize] = useState<number>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const { isPrivacyActive } = usePrivacy();

  // Withdrawal Modal State
  const [isWithdrawModalOpen, setIsWithdrawModalOpen] = useState(false);

  // Voucher / Receipt Modals State
  const [selectedWithdrawReceipt, setSelectedWithdrawReceipt] = useState<CompanyWithdrawalReceiptData | null>(null);
  const [isWithdrawReceiptModalOpen, setIsWithdrawReceiptModalOpen] = useState(false);

  const [selectedDepositReceipt, setSelectedDepositReceipt] = useState<DepositReceiptData | null>(null);
  const [isDepositReceiptModalOpen, setIsDepositReceiptModalOpen] = useState(false);
  const [editingDepositTarget, setEditingDepositTarget] = useState<EditDepositTarget | null>(null);

  // Deposit Capital Modal State
  const [isDepositModalOpen, setIsDepositModalOpen] = useState(false);
  const [depositAmount, setDepositAmount] = useState<number>(5000000);
  const [depositNotes, setDepositNotes] = useState<string>('');
  const [depositDate, setDepositDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [isSubmittingDeposit, setIsSubmittingDeposit] = useState(false);

  // Notification Toast
  const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showNotification = (message: string, type: 'success' | 'error' = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 4000);
  };

  const companyWallet = store.companyWallet;
  const profile = store.companyProfile || DEFAULT_COMPANY_REPORT_PROFILE;
  const companyRemainingDebts = useMemo(
    () =>
      summarizeContractsRemainingDebts(store.contracts, {
        companyWalletId: companyWallet.id,
        knownInvestorIds: store.investors.map((i) => i.id)
      }),
    [store.contracts, companyWallet.id, store.investors]
  );

  // Filter Company Fund Transactions
  const companyTransactions = useMemo(() => {
    return (store.transactions || []).filter((tx) => {
      // Must touch company wallet directly or represent company profit/fund
      const isFromCompany = tx.fromWalletId === companyWallet.id;
      const isToCompany = tx.toWalletId === companyWallet.id;
      const isCompanyFundProfit = (tx.companyProfitShareIQD || 0) > 0;
      const isDirectRevenue = tx.type === 'REVENUE' && isToCompany;

      return isFromCompany || isToCompany || isCompanyFundProfit || isDirectRevenue;
    });
  }, [store.transactions, companyWallet.id]);

  // Aggregate Metrics for Company Fund
  const metrics = useMemo(() => {
    let totalDeposited = 0;
    let totalWithdrawn = 0;
    let totalDirectRevenues = 0;
    let totalInstallmentProfits = 0;
    let totalExpensesPaid = 0;
    let totalPurchasesFinanced = 0;

    for (const tx of companyTransactions) {
      if (tx.type === 'DEPOSIT' && tx.toWalletId === companyWallet.id) {
        totalDeposited += tx.amountIQD;
      } else if (tx.type === 'WITHDRAWAL' && tx.fromWalletId === companyWallet.id) {
        totalWithdrawn += tx.amountIQD;
      } else if (tx.type === 'REVENUE' && tx.toWalletId === companyWallet.id) {
        totalDirectRevenues += tx.amountIQD;
      } else if (tx.type === 'PAYMENT_RECEIVED') {
        if (tx.toWalletId === companyWallet.id && !tx.investorProfitShareIQD) {
          // 100% company-owned contract payment
          totalInstallmentProfits += (tx.companyProfitShareIQD || 0);
        } else {
          totalInstallmentProfits += (tx.companyProfitShareIQD || 0);
        }
      } else if (tx.type === 'EXPENSE' && tx.fromWalletId === companyWallet.id) {
        totalExpensesPaid += tx.amountIQD;
      } else if (tx.type === 'PURCHASE_INVENTORY' && tx.fromWalletId === companyWallet.id) {
        totalPurchasesFinanced += tx.amountIQD;
      }
    }

    const netProfits = totalInstallmentProfits + totalDirectRevenues;

    return {
      currentBalance: companyWallet.balance,
      totalDeposited,
      totalWithdrawn,
      totalDirectRevenues,
      totalInstallmentProfits,
      netProfits,
      totalExpensesPaid,
      totalPurchasesFinanced
    };
  }, [companyTransactions, companyWallet.balance, companyWallet.id]);

  // Chronological Ledger with Running Balance (sorted by date + numeric voucher number)
  const chronologicalLedgerRows = useMemo(
    () => buildCompanyLedgerRows(companyTransactions, companyWallet.id),
    [companyTransactions, companyWallet.id]
  );

  const txTypeCounts = useMemo(() => {
    const counts = {
      ALL: chronologicalLedgerRows.length,
      PAYMENT_RECEIVED: 0,
      DEPOSIT: 0,
      WITHDRAWAL: 0,
      REVENUE: 0,
      EXPENSE: 0,
      PURCHASE_INVENTORY: 0,
    };
    for (const { tx } of chronologicalLedgerRows) {
      if (tx.type === 'PAYMENT_RECEIVED') counts.PAYMENT_RECEIVED++;
      else if (tx.type === 'DEPOSIT') counts.DEPOSIT++;
      else if (tx.type === 'WITHDRAWAL') counts.WITHDRAWAL++;
      else if (tx.type === 'REVENUE') counts.REVENUE++;
      else if (tx.type === 'EXPENSE') counts.EXPENSE++;
      else if (tx.type === 'PURCHASE_INVENTORY') counts.PURCHASE_INVENTORY++;
    }
    return counts;
  }, [chronologicalLedgerRows]);

  // Filtered & Sorted Ledger Rows
  const filteredLedgerRows = useMemo(
    () =>
      filterAndSortCompanyLedgerRows(chronologicalLedgerRows, {
        txTypeFilter,
        dateFilter,
        searchQuery,
        sortMode,
      }),
    [chronologicalLedgerRows, txTypeFilter, dateFilter, searchQuery, sortMode]
  );

  // Company Remaining Debts (Customer-by-Customer)
  const companyRemainingDebtsTable = useMemo(
    () =>
      buildCompanyRemainingDebtRows(store.contracts, {
        companyWalletId: companyWallet.id,
        knownInvestorIds: store.investors.map((i) => i.id),
        searchQuery,
        sortMode,
      }),
    [store.contracts, companyWallet.id, store.investors, searchQuery, sortMode]
  );

  const paginatedLedger = useMemo(
    () => paginateList(filteredLedgerRows, currentPage, pageSize),
    [filteredLedgerRows, currentPage, pageSize]
  );

  const paginatedDebts = useMemo(
    () => paginateList(companyRemainingDebtsTable.rows, currentPage, pageSize),
    [companyRemainingDebtsTable.rows, currentPage, pageSize]
  );

  // Handle Cash Withdrawal Submission
  const handleWithdrawalSubmit = async (data: {
    amountIQD: number;
    recipientName: string;
    type: 'PROFIT_WITHDRAWAL' | 'CAPITAL_WITHDRAWAL' | 'GENERAL_WITHDRAWAL';
    categoryLabel?: string;
    notes?: string;
    receiptNo?: string;
    date?: string;
  }) => {
    try {
      let result;
      if (onWithdrawCompany) {
        result = await onWithdrawCompany(data);
      } else {
        result = store.withdrawCompanyFunds(data);
      }

      if (result && result.success) {
        setIsWithdrawModalOpen(false);
        showNotification(result.message || 'تم صرف السند النقدي بنجاح', 'success');

        // Open Voucher Receipt Modal
        const prevBal = companyWallet.balance + data.amountIQD;
        const newBal = companyWallet.balance;
        setSelectedWithdrawReceipt({
          referenceNo: data.receiptNo || `WTH-COMP-${Date.now().toString().slice(-4)}`,
          date: data.date || new Date().toISOString().split('T')[0],
          time: formatTime(new Date(), { hour: '2-digit', minute: '2-digit' }),
          amountIQD: data.amountIQD,
          recipientName: data.recipientName,
          type: data.type,
          customTypeLabel: data.categoryLabel,
          previousBalance: prevBal,
          newBalance: newBal,
          notes: data.notes,
          recordedBy: profile.managerName || 'مدير النظام'
        });
        setIsWithdrawReceiptModalOpen(true);
        return { success: true };
      } else {
        return { success: false, message: result?.message || 'تعذر إتمام عملية السحب' };
      }
    } catch (err: any) {
      return { success: false, message: err.message || 'حدث خطأ أثناء الاتصال' };
    }
  };

  // Handle Deposit Capital Submission
  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingDeposit || depositAmount <= 0) return;

    setIsSubmittingDeposit(true);
    try {
      let result;
      if (onDepositCapital) {
        result = await onDepositCapital({
          walletId: companyWallet.id,
          amountIQD: Number(depositAmount),
          notes: depositNotes,
          date: depositDate
        });
      } else {
        result = store.depositCapital({
          walletId: companyWallet.id,
          amountIQD: Number(depositAmount),
          notes: depositNotes,
          date: depositDate
        });
      }

      if (result && result.success) {
        setIsDepositModalOpen(false);
        showNotification(result.message || 'تم إيداع رأس المال بنجاح', 'success');

        const prevBal = companyWallet.balance - depositAmount;
        setSelectedDepositReceipt({
          referenceNo: (result as any)?.receipt?.referenceNo || (result as any)?.transaction?.referenceNo || getNextDepositReceiptNumber(store.transactions, store.numberingResetEpoch),
          date: (result as any)?.transaction?.date || depositDate || new Date().toISOString().split('T')[0],
          walletId: companyWallet.id,
          walletName: companyWallet.ownerName,
          ownerType: 'COMPANY',
          depositorName: `إدارة ${profile.companyName} (تغذية الخزينة المركزية)`,
          amountIQD: depositAmount,
          previousBalance: prevBal,
          newBalance: companyWallet.balance,
          notes: depositNotes
        });
        setIsDepositReceiptModalOpen(true);
        setDepositNotes('');
        setDepositDate(new Date().toISOString().split('T')[0]);
      } else {
        showNotification(result?.message || 'تعذر إتمام الإيداع', 'error');
      }
    } finally {
      setIsSubmittingDeposit(false);
    }
  };

  // View Row Receipt Voucher
  const handleViewReceipt = (row: typeof filteredLedgerRows[0]) => {
    const tx = row.tx;
    if (tx.type === 'WITHDRAWAL') {
      const recipient = tx.toWalletName?.replace('المستلم نقداً: ', '') || 'إدارة الشركة نقداً';
      setSelectedWithdrawReceipt({
        referenceNo: tx.referenceNo,
        date: tx.date,
        amountIQD: tx.amountIQD,
        recipientName: recipient,
        type: tx.description?.includes('أرباح') ? 'PROFIT_WITHDRAWAL' : tx.description?.includes('رأس') ? 'CAPITAL_WITHDRAWAL' : 'GENERAL_WITHDRAWAL',
        previousBalance: row.runningBalanceAfter + tx.amountIQD,
        newBalance: row.runningBalanceAfter,
        notes: tx.description,
        recordedBy: profile.managerName || 'مدير النظام'
      });
      setIsWithdrawReceiptModalOpen(true);
    } else if (tx.type === 'DEPOSIT') {
      setSelectedDepositReceipt({
        referenceNo: getDepositReceiptNumber(tx, store.transactions, store.numberingResetEpoch),
        date: tx.date,
        walletId: companyWallet.id,
        walletName: companyWallet.ownerName,
        ownerType: 'COMPANY',
        depositorName: tx.fromWalletName || 'إيداع وتغذية الخزينة',
        amountIQD: tx.amountIQD,
        previousBalance: Math.max(0, row.runningBalanceAfter - tx.amountIQD),
        newBalance: row.runningBalanceAfter,
        notes: tx.description
      });
      setIsDepositReceiptModalOpen(true);
    }
  };

  const handlePrintCompanyFund = () => {
    const isDebts = activeSection === 'REMAINING_DEBTS';
    const bodyHtml = isDebts
      ? buildCompanyRemainingDebtsPrintBodyHtml(companyRemainingDebtsTable, profile, companyWallet.ownerName)
      : buildCompanyLedgerPrintBodyHtml(
          filteredLedgerRows,
          {
            currentBalance: metrics.currentBalance,
            totalDeposited: metrics.totalDeposited,
            totalWithdrawn: metrics.totalWithdrawn,
            netProfits: metrics.netProfits,
            companyRemainingDebts: companyRemainingDebts.companyRemainingIQD,
          },
          profile,
          companyWallet.ownerName
        );

    openPrintReportWindow({
      windowTitle: isDebts
        ? `الذمم المتبقية للشركة - ${profile.companyName}`
        : `كشف حساب الخزينة - ${profile.companyName}`,
      bodyHtml,
      orientation: 'landscape',
    });
  };

  const handleExportExcel = () => {
    const isDebts = activeSection === 'REMAINING_DEBTS';
    const excelHtml = isDebts
      ? buildCompanyRemainingDebtsExcelHtml(companyRemainingDebtsTable, profile)
      : buildCompanyLedgerExcelHtml(filteredLedgerRows, profile);
    const blob = new Blob([excelHtml], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().split('T')[0];
    link.setAttribute('href', url);
    link.setAttribute(
      'download',
      isDebts ? `ذمم_الشركة_المتبقية_${dateStamp}.xls` : `كشف_خزينة_الشركة_${dateStamp}.xls`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const selectLedgerFilter = (filter: CompanyFundTxFilter) => {
    setActiveSection('LEDGER');
    setTxTypeFilter(filter);
    setCurrentPage(1);
  };

  const selectRemainingDebtsSection = () => {
    setActiveSection('REMAINING_DEBTS');
    setCurrentPage(1);
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setCurrentPage(1);
  };

  const handleDateFilterChange = (value: CompanyFundDateFilter) => {
    setDateFilter(value);
    setCurrentPage(1);
  };

  const handleSortModeChange = (value: CompanyFundSortMode) => {
    setSortMode(value);
    setCurrentPage(1);
  };

  const handlePageSizeChange = (size: number) => {
    setPageSize(size);
    setCurrentPage(1);
  };

  return (
    <div className="space-y-7 animate-in fade-in duration-300">
      {/* Toast Notification */}
      {notification && (
        <div
          className={`fixed bottom-6 left-6 z-50 px-5 py-3 rounded-2xl shadow-2xl border text-xs font-bold flex items-center gap-2.5 animate-in slide-in-from-bottom duration-200 ${
            notification.type === 'success'
              ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-950/90 border-rose-500/40 text-rose-300'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notification.message}</span>
        </div>
      )}

      {/* Top Banner / Hero Title */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-emerald-950 via-slate-900 to-slate-950 p-5 sm:p-6 border border-emerald-500/30 shadow-2xl">
        <div className="absolute top-0 left-0 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl -translate-x-1/2 -translate-y-1/2 pointer-events-none" />
        <div className="relative z-10 flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold">
              <Landmark className="w-3.5 h-3.5" />
              <span>الخزينة المركزية والمحفظة السيادية</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              صندوق نظام أمان الرئيسي
            </h1>
            <p className="text-xs text-slate-300 max-w-2xl font-medium">
              إدارة السيولة النقدية، السحب والإيداع المباشر، ومتابعة عوائد الشركة والذمم المتبقية في السوق.
            </p>
          </div>

          {/* Balanced Single-Flow Action Toolbar */}
          <div className="flex items-center gap-2 flex-wrap">
            <PrivacyToggleButton variant="compact" />
            {hasPermission('COMPANY_FUND_WITHDRAW') && (
              <button
                onClick={() => setIsWithdrawModalOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-lg shadow-amber-500/20 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>سحب نقدي</span>
              </button>
            )}

            {hasPermission('COMPANY_FUND_WITHDRAW') && (
              <button
                onClick={() => setIsDepositModalOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-lg shadow-emerald-500/20 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>تغذية وإيداع</span>
              </button>
            )}

            {setActiveTab && hasPermission('REVENUES_MANAGE') && (
              <button
                onClick={() => setActiveTab('revenues')}
                className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center gap-1.5 border border-slate-700 transition-all cursor-pointer whitespace-nowrap"
              >
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                <span>إيراد إداري</span>
              </button>
            )}

            <button
              onClick={handleExportExcel}
              className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center gap-1.5 border border-slate-700 transition-all cursor-pointer whitespace-nowrap"
              title="تصدير الجدول الحالي إلى ملف Excel"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>تصدير Excel</span>
            </button>

            <button
              onClick={handlePrintCompanyFund}
              className="px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/20 transition-all cursor-pointer whitespace-nowrap"
              title="طباعة التقرير الحالي (A4 أفقية)"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة A4</span>
            </button>
          </div>
        </div>
      </div>

      {/* 5 Interactive Hero KPI Cards (click any card to filter/switch ledger view) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        {/* Card 1: Available Liquidity */}
        <div
          className={`relative isolate flex flex-col gap-2 text-right p-5 rounded-3xl bg-gradient-to-br from-emerald-950/60 via-slate-900 to-slate-900 shadow-xl transition-all hover:-translate-y-0.5 cursor-pointer ${
            activeSection === 'LEDGER' && txTypeFilter === 'ALL'
              ? 'border-2 border-emerald-400 ring-2 ring-emerald-500/20'
              : 'border border-emerald-500/30 hover:border-emerald-400/70'
          }`}
        >
          <button
            type="button"
            onClick={() => selectLedgerFilter('ALL')}
            aria-label="عرض كافة حركات السيولة النقدية الحالية"
            aria-pressed={activeSection === 'LEDGER' && txTypeFilter === 'ALL'}
            className="absolute inset-0 rounded-3xl cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          />
          <div className="relative flex items-center justify-between pointer-events-none">
            <span className="text-xs font-bold text-emerald-400">السيولة النقدية الحالية</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div className="relative z-10 text-xl sm:text-2xl font-black text-white font-mono tracking-tight pointer-events-none">
            <PrivacyMaskedAmount id="comp-fund-current-balance" value={metrics.currentBalance} label="السيولة النقدية الحالية بالخزينة" size="md" />
          </div>
          <div className="relative flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-800/60 pointer-events-none">
            <span>كافة الحركات ({txTypeCounts.ALL})</span>
            <span className="text-emerald-400 font-bold">100% سيولة</span>
          </div>
        </div>

        {/* Card 2: Total Withdrawn */}
        <div
          className={`relative isolate flex flex-col gap-2 text-right p-5 rounded-3xl bg-slate-900 shadow-xl transition-all hover:-translate-y-0.5 cursor-pointer ${
            activeSection === 'LEDGER' && txTypeFilter === 'WITHDRAWAL'
              ? 'border-2 border-amber-400 ring-2 ring-amber-500/20'
              : 'border border-amber-500/30 hover:border-amber-400/70'
          }`}
        >
          <button
            type="button"
            onClick={() => selectLedgerFilter('WITHDRAWAL')}
            aria-label="تصفية سندات المسحوبات النقدية"
            aria-pressed={activeSection === 'LEDGER' && txTypeFilter === 'WITHDRAWAL'}
            className="absolute inset-0 rounded-3xl cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          />
          <div className="relative flex items-center justify-between pointer-events-none">
            <span className="text-xs font-bold text-amber-400">إجمالي المسحوبات النقدية</span>
            <div className="w-8 h-8 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <ArrowDownLeft className="w-4 h-4" />
            </div>
          </div>
          <div className="relative z-10 text-xl sm:text-2xl font-black text-amber-300 font-mono tracking-tight pointer-events-none">
            <PrivacyMaskedAmount id="comp-fund-total-withdrawn" value={metrics.totalWithdrawn} label="إجمالي المسحوبات النقدية" size="md" />
          </div>
          <div className="relative flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-800/60 pointer-events-none">
            <span>سحوبات ({txTypeCounts.WITHDRAWAL})</span>
            <span className="text-amber-400 font-bold">تصفية السندات ←</span>
          </div>
        </div>

        {/* Card 3: Total Capital Deposited */}
        <div
          className={`relative isolate flex flex-col gap-2 text-right p-5 rounded-3xl bg-slate-900 shadow-xl transition-all hover:-translate-y-0.5 cursor-pointer ${
            activeSection === 'LEDGER' && txTypeFilter === 'DEPOSIT'
              ? 'border-2 border-blue-400 ring-2 ring-blue-500/20'
              : 'border border-slate-800 hover:border-blue-500/50'
          }`}
        >
          <button
            type="button"
            onClick={() => selectLedgerFilter('DEPOSIT')}
            aria-label="استعراض سندات التغذية والإيداعات"
            aria-pressed={activeSection === 'LEDGER' && txTypeFilter === 'DEPOSIT'}
            className="absolute inset-0 rounded-3xl cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          />
          <div className="relative flex items-center justify-between pointer-events-none">
            <span className="text-xs font-bold text-blue-400">إجمالي التغذية والإيداعات</span>
            <div className="w-8 h-8 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
              <ArrowUpRight className="w-4 h-4" />
            </div>
          </div>
          <div className="relative z-10 text-xl sm:text-2xl font-black text-white font-mono tracking-tight pointer-events-none">
            <PrivacyMaskedAmount id="comp-fund-total-deposited" value={metrics.totalDeposited} label="إجمالي التغذية والإيداعات" size="md" />
          </div>
          <div className="relative flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-800/60 pointer-events-none">
            <span>إيداعات ({txTypeCounts.DEPOSIT})</span>
            <span className="text-blue-400 font-bold">استعراض ←</span>
          </div>
        </div>

        {/* Card 4: Net Profits Collected */}
        <div
          className={`relative isolate flex flex-col gap-2 text-right p-5 rounded-3xl bg-slate-900 shadow-xl transition-all hover:-translate-y-0.5 cursor-pointer ${
            activeSection === 'LEDGER' && (txTypeFilter === 'PROFIT_AND_REVENUE' || txTypeFilter === 'PAYMENT_RECEIVED')
              ? 'border-2 border-purple-400 ring-2 ring-purple-500/20'
              : 'border border-slate-800 hover:border-purple-500/50'
          }`}
        >
          <button
            type="button"
            onClick={() => selectLedgerFilter('PROFIT_AND_REVENUE')}
            aria-label="تصفية سندات أرباح وعمولات الشركة"
            aria-pressed={activeSection === 'LEDGER' && (txTypeFilter === 'PROFIT_AND_REVENUE' || txTypeFilter === 'PAYMENT_RECEIVED')}
            className="absolute inset-0 rounded-3xl cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
          />
          <div className="relative flex items-center justify-between pointer-events-none">
            <span className="text-xs font-bold text-purple-400">صافي أرباح وعمولات الشركة</span>
            <div className="w-8 h-8 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="relative z-10 text-xl sm:text-2xl font-black text-emerald-400 font-mono tracking-tight pointer-events-none">
            <PrivacyMaskedAmount id="comp-fund-net-profits" value={metrics.netProfits} label="صافي أرباح وعمولات الشركة" size="md" />
          </div>
          <div className="relative flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-800/60 pointer-events-none">
            <span>أقساط ({txTypeCounts.PAYMENT_RECEIVED}) + إيراد ({txTypeCounts.REVENUE})</span>
            <span className="text-purple-400 font-bold">تصفية ←</span>
          </div>
        </div>

        {/* Card 5: Company Remaining Receivables in Market */}
        <div
          className={`relative isolate flex flex-col gap-2 text-right p-5 rounded-3xl bg-slate-900 shadow-xl transition-all hover:-translate-y-0.5 cursor-pointer ${
            activeSection === 'REMAINING_DEBTS'
              ? 'border-2 border-indigo-400 ring-2 ring-indigo-500/25 bg-indigo-950/20'
              : 'border border-indigo-500/30 hover:border-indigo-400/70'
          }`}
        >
          <button
            type="button"
            onClick={selectRemainingDebtsSection}
            aria-label="عرض جدول ذمم قيد السداد للشركة"
            aria-pressed={activeSection === 'REMAINING_DEBTS'}
            className="absolute inset-0 rounded-3xl cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          />
          <div className="relative flex items-center justify-between pointer-events-none">
            <span className="text-xs font-bold text-indigo-400">ذمم قيد السداد للشركة</span>
            <div className="w-8 h-8 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
              <FileText className="w-4 h-4" />
            </div>
          </div>
          <div className="relative z-10 text-xl sm:text-2xl font-black text-indigo-300 font-mono tracking-tight pointer-events-none">
            <PrivacyMaskedAmount id="comp-fund-remaining-debts" value={companyRemainingDebts.companyRemainingIQD} label="ذمم قيد السداد للشركة" size="md" />
          </div>
          <div className="relative flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-800/60 pointer-events-none">
            <span>{companyRemainingDebtsTable.totals.borrowersCount} زبون مدين</span>
            <span className="text-indigo-300 font-bold">عرض الجدول ←</span>
          </div>
        </div>
      </div>

      {/* Comprehensive Interactive Ledger & Remaining Debts Section */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl shadow-xl overflow-hidden">
        {/* Interactive Toolbar */}
        <div className="p-4 sm:p-5 border-b border-slate-800 space-y-3">
          {/* Row 1: Quick Section & Type Filter Pills */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 max-w-full">
              <button
                type="button"
                onClick={() => selectLedgerFilter('ALL')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  activeSection === 'LEDGER' && txTypeFilter === 'ALL'
                    ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                جميع الحركات ({txTypeCounts.ALL})
              </button>
              <button
                type="button"
                onClick={() => selectLedgerFilter('PAYMENT_RECEIVED')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  activeSection === 'LEDGER' && txTypeFilter === 'PAYMENT_RECEIVED'
                    ? 'bg-blue-500 text-white shadow-md shadow-blue-500/20'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                أرباح أقساط ({txTypeCounts.PAYMENT_RECEIVED})
              </button>
              <button
                type="button"
                onClick={() => selectLedgerFilter('DEPOSIT')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  activeSection === 'LEDGER' && txTypeFilter === 'DEPOSIT'
                    ? 'bg-emerald-600 text-white shadow-md'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                إيداعات ({txTypeCounts.DEPOSIT})
              </button>
              <button
                type="button"
                onClick={() => selectLedgerFilter('WITHDRAWAL')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  activeSection === 'LEDGER' && txTypeFilter === 'WITHDRAWAL'
                    ? 'bg-amber-500 text-slate-950 shadow-md'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                مسحوبات ({txTypeCounts.WITHDRAWAL})
              </button>
              <button
                type="button"
                onClick={() => selectLedgerFilter('REVENUE')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  activeSection === 'LEDGER' && txTypeFilter === 'REVENUE'
                    ? 'bg-cyan-500 text-slate-950 shadow-md'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                إيرادات ({txTypeCounts.REVENUE})
              </button>
              <button
                type="button"
                onClick={() => selectLedgerFilter('EXPENSE')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  activeSection === 'LEDGER' && txTypeFilter === 'EXPENSE'
                    ? 'bg-rose-500 text-white shadow-md'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                مصاريف ({txTypeCounts.EXPENSE})
              </button>
              <button
                type="button"
                onClick={selectRemainingDebtsSection}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  activeSection === 'REMAINING_DEBTS'
                    ? 'bg-indigo-500 text-white shadow-md shadow-indigo-500/25'
                    : 'bg-indigo-950/30 text-indigo-300 hover:bg-indigo-950/60 border border-indigo-500/30'
                }`}
              >
                ذمم الشركة المتبقية ({companyRemainingDebtsTable.totals.borrowersCount})
              </button>
            </div>
          </div>

          {/* Row 2: Search + Date Pills + Sort Dropdown */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5 pt-2 border-t border-slate-800/70">
            {/* Search */}
            <div className="relative flex-1 max-w-md">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder={
                  activeSection === 'REMAINING_DEBTS'
                    ? 'بحث باسم الزبون، المستثمر، المادة، أو رقم العقد...'
                    : 'بحث برقم السند، اسم الزبون، المستثمر، أو البيان...'
                }
                className="w-full px-3.5 py-2 pr-9 pl-8 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-emerald-400 transition-all"
              />
              <Search className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => handleSearchChange('')}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap justify-end">
              {/* Quick Date Pills (Ledger only) */}
              {activeSection === 'LEDGER' && (
                <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-xl p-1 text-[11px]">
                  {(
                    [
                      ['ALL', 'الكل'],
                      ['TODAY', 'اليوم'],
                      ['WEEK', '7 أيام'],
                      ['MONTH', '30 يوماً'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleDateFilterChange(key)}
                      className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap ${
                        dateFilter === key
                          ? 'bg-slate-800 text-emerald-400'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {/* Sort Mode */}
              <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs">
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  value={sortMode}
                  onChange={(e) => handleSortModeChange(e.target.value as CompanyFundSortMode)}
                  className="bg-transparent text-white font-bold outline-none cursor-pointer text-xs"
                >
                  <option value="NEWEST" className="bg-slate-900 text-white">
                    {activeSection === 'REMAINING_DEBTS' ? 'الأعلى ذمة للشركة' : 'الأحدث أولاً'}
                  </option>
                  <option value="OLDEST" className="bg-slate-900 text-white">
                    {activeSection === 'REMAINING_DEBTS' ? 'أبجدياً (أ ← ي)' : 'الأقدم أولاً'}
                  </option>
                  <option value="AMOUNT_DESC" className="bg-slate-900 text-white">
                    الأكبر مبلغاً
                  </option>
                  <option value="AMOUNT_ASC" className="bg-slate-900 text-white">
                    الأصغر مبلغاً
                  </option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Section Content: Remaining Debts Table OR Paginated Ledger Table */}
        {activeSection === 'REMAINING_DEBTS' ? (
          <>
            <CompanyRemainingDebtsTable
              rows={paginatedDebts.items}
              totals={companyRemainingDebtsTable.totals}
              startIndex={paginatedDebts.startIndex}
              isPrivacyActive={isPrivacyActive}
            />
            <CompanyFundPaginationBar
              currentPage={paginatedDebts.currentPage}
              totalPages={paginatedDebts.totalPages}
              pageSize={paginatedDebts.pageSize}
              totalItems={paginatedDebts.totalItems}
              startIndex={paginatedDebts.startIndex}
              endIndex={paginatedDebts.endIndex}
              itemLabel="زبون"
              onPageChange={setCurrentPage}
              onPageSizeChange={handlePageSizeChange}
            />
          </>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="bg-slate-950/80 text-slate-400 border-b border-slate-800 font-bold">
                    <th className="p-3.5 whitespace-nowrap">رقم السند والتاريخ</th>
                    <th className="p-3.5 whitespace-nowrap">نوع المعاملة</th>
                    <th className="p-3.5">البيان والتفاصيل</th>
                    <th className="p-3.5 text-emerald-400 whitespace-nowrap">وارد / تغذية (د.ع)</th>
                    <th className="p-3.5 text-amber-400 whitespace-nowrap">صادر / صرف (د.ع)</th>
                    <th className="p-3.5 text-white whitespace-nowrap">الرصيد اللحظي</th>
                    <th className="p-3.5 text-center whitespace-nowrap">السند الرسمي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-medium">
                  {paginatedLedger.items.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-12 text-center text-slate-500">
                        <Receipt className="w-10 h-10 mx-auto text-slate-600 mb-2 opacity-50" />
                        <p className="text-sm font-semibold">لا توجد حركات أو قيود محاسبية مطابقة للبحث</p>
                      </td>
                    </tr>
                  ) : (
                    paginatedLedger.items.map((row) => {
                      const tx = row.tx;
                      const isWithdrawal = tx.type === 'WITHDRAWAL';
                      const isDeposit = tx.type === 'DEPOSIT';
                      const isRevenue = tx.type === 'REVENUE';
                      const isPayment = tx.type === 'PAYMENT_RECEIVED';
                      const isExpense = tx.type === 'EXPENSE';
                      const isPurchase = tx.type === 'PURCHASE_INVENTORY';

                      return (
                        <tr key={tx.id} className="hover:bg-slate-800/40 transition-colors">
                          {/* Ref & Date */}
                          <td className="p-3.5 whitespace-nowrap">
                            <span className="font-mono font-bold text-white block">
                              #{(tx.referenceNo || '—').replace(/-NEON-/gi, '-')}
                            </span>
                            <span className="text-[11px] text-slate-500 font-mono">{tx.date}</span>
                          </td>

                          {/* Type Badge */}
                          <td className="p-3.5 whitespace-nowrap">
                            {isWithdrawal && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400 text-[11px] font-bold">
                                <ArrowDownLeft className="w-3 h-3" />
                                <span>سحب نقدي</span>
                              </span>
                            )}
                            {isDeposit && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] font-bold">
                                <ArrowUpRight className="w-3 h-3" />
                                <span>إيداع وتغذية</span>
                              </span>
                            )}
                            {isRevenue && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 text-[11px] font-bold">
                                <TrendingUp className="w-3 h-3" />
                                <span>إيراد مباشر</span>
                              </span>
                            )}
                            {isPayment && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-500/10 border border-blue-500/30 text-blue-400 text-[11px] font-bold">
                                <Receipt className="w-3 h-3" />
                                <span>ربح قسط تقسيط</span>
                              </span>
                            )}
                            {isExpense && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-[11px] font-bold">
                                <TrendingDown className="w-3 h-3" />
                                <span>مصروف تشغيلي</span>
                              </span>
                            )}
                            {isPurchase && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-500/10 border border-purple-500/30 text-purple-400 text-[11px] font-bold">
                                <Boxes className="w-3 h-3" />
                                <span>شراء بضاعة للمخزن</span>
                              </span>
                            )}
                          </td>

                          {/* Description & Party */}
                          <td className="p-3.5 max-w-xs sm:max-w-md">
                            <PrivacyMaskedText
                              id={`comp-desc-${tx.id}`}
                              text={(tx.description || '')
                                .replace(/\s*في\s*Neon\s*DB/gi, '')
                                .replace(/Neon\s*DB/gi, 'النظام')}
                              as="span"
                              className="text-slate-200 block text-xs font-semibold leading-snug"
                            />
                            <div className="flex items-center gap-2 text-[10.5px] text-slate-400 mt-0.5 flex-wrap">
                              {tx.borrowerName && (
                                <span>
                                  الزبون: <strong className="text-slate-300">{tx.borrowerName}</strong>
                                </span>
                              )}
                              {tx.investorName && (
                                <span>
                                  • المستثمر: <strong className="text-slate-300">{tx.investorName}</strong>
                                </span>
                              )}
                              {!tx.investorName && tx.toWalletName && (
                                <PrivacyMaskedText
                                  id={`comp-towallet-${tx.id}`}
                                  text={`إلى: ${tx.toWalletName}`}
                                  as="span"
                                  className="text-[10.5px] text-slate-500 truncate"
                                />
                              )}
                            </div>
                          </td>

                          {/* Inflow (Credit) — size="sm" stacks USD cleanly below IQD */}
                          <td className="p-3.5 font-mono font-bold text-emerald-400 whitespace-nowrap">
                            {row.isIncoming ? (
                              <PrivacyMaskedAmount
                                id={`comp-fund-credit-${tx.id}`}
                                value={row.effectiveAmount}
                                label={`وارد: ${tx.description}`}
                                size="sm"
                              />
                            ) : (
                              '—'
                            )}
                          </td>

                          {/* Outflow (Debit) */}
                          <td className="p-3.5 font-mono font-bold text-amber-400 whitespace-nowrap">
                            {!row.isIncoming ? (
                              <PrivacyMaskedAmount
                                id={`comp-fund-debit-${tx.id}`}
                                value={row.effectiveAmount}
                                label={`صادر: ${tx.description}`}
                                size="sm"
                              />
                            ) : (
                              '—'
                            )}
                          </td>

                          {/* Running Balance */}
                          <td className="p-3.5 font-mono font-black text-slate-200 whitespace-nowrap">
                            <PrivacyMaskedAmount
                              id={`comp-fund-bal-${tx.id}`}
                              value={row.runningBalanceAfter}
                              label={`الرصيد اللحظي: ${tx.referenceNo || tx.id}`}
                              size="sm"
                            />
                          </td>

                          {/* Actions */}
                          <td className="p-3.5 text-center whitespace-nowrap">
                            <div className="inline-flex items-center justify-center gap-1.5 flex-wrap">
                              {(isWithdrawal || isDeposit) && (hasPermission('COMPANY_FUND_WITHDRAW') || hasPermission('COMPANY_FUND_MANAGE') || hasPermission('REPORTS_EXPORT')) ? (
                                <button
                                  onClick={() => handleViewReceipt(row)}
                                  className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-all text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                  title="معاينة وطباعة السند الرسمي"
                                >
                                  <Printer className="w-3.5 h-3.5 text-amber-400" />
                                  <span>سند</span>
                                </button>
                              ) : null}
                              {isDeposit && onUpdateDeposit && (hasPermission('COMPANY_FUND_MANAGE') || hasPermission('FUNDS_MANAGE')) ? (
                                <button
                                  onClick={() =>
                                    setEditingDepositTarget({
                                      transaction: tx,
                                      walletName: companyWallet.ownerName,
                                      currentBalanceIQD: companyWallet.balance,
                                      currentTotalCapitalIQD: metrics.totalDeposited,
                                      voucherLabel: `سند إيداع #${getDepositReceiptNumber(tx, store.transactions, store.numberingResetEpoch)}`,
                                    })
                                  }
                                  className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 transition-all text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                  title="تعديل مبلغ هذا الإيداع"
                                >
                                  <span>تعديل</span>
                                </button>
                              ) : null}
                              {!((isWithdrawal || isDeposit) && (hasPermission('COMPANY_FUND_WITHDRAW') || hasPermission('COMPANY_FUND_MANAGE') || hasPermission('REPORTS_EXPORT'))) &&
                                !(isDeposit && onUpdateDeposit && (hasPermission('COMPANY_FUND_MANAGE') || hasPermission('FUNDS_MANAGE'))) && (
                                  <span className="text-slate-600 text-xs">—</span>
                                )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <CompanyFundPaginationBar
              currentPage={paginatedLedger.currentPage}
              totalPages={paginatedLedger.totalPages}
              pageSize={paginatedLedger.pageSize}
              totalItems={paginatedLedger.totalItems}
              startIndex={paginatedLedger.startIndex}
              endIndex={paginatedLedger.endIndex}
              itemLabel="قيد"
              onPageChange={setCurrentPage}
              onPageSizeChange={handlePageSizeChange}
            />
          </>
        )}
      </div>

      {/* Cash Withdrawal Modal */}
      <CompanyWithdrawalModal
        isOpen={isWithdrawModalOpen}
        onClose={() => setIsWithdrawModalOpen(false)}
        companyBalance={companyWallet.balance}
        withdrawalCategories={store.withdrawalCategories}
        onSubmitWithdrawal={handleWithdrawalSubmit}
      />

      {/* Official Withdrawal Voucher Receipt Modal */}
      <CompanyWithdrawalReceiptModal
        isOpen={isWithdrawReceiptModalOpen}
        onClose={() => setIsWithdrawReceiptModalOpen(false)}
        receipt={selectedWithdrawReceipt}
        companyProfile={profile}
        store={store}
      />

      {/* Official Deposit Receipt Modal */}
      <DepositReceiptModal
        isOpen={isDepositReceiptModalOpen}
        onClose={() => setIsDepositReceiptModalOpen(false)}
        receipt={selectedDepositReceipt}
        companyProfile={profile}
        store={store}
      />

      {/* Edit Deposit Amount Modal */}
      <EditDepositModal
        isOpen={!!editingDepositTarget}
        onClose={() => setEditingDepositTarget(null)}
        target={editingDepositTarget}
        onSubmitEdit={async (payload) => {
          if (!onUpdateDeposit) return { success: false, message: 'ميزة تعديل الإيداع غير متاحة' };
          const res = await onUpdateDeposit(payload);
          if (res.success) {
            showNotification(res.message, 'success');
          }
          return res;
        }}
      />

      {/* Deposit Capital Modal */}
      {isDepositModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-slate-900 border border-emerald-500/30 rounded-3xl p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <ArrowUpRight className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-white">تغذية وإيداع رأس مال بالخزينة</h3>
              </div>
              <button
                onClick={() => setIsDepositModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleDepositSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-300">مبلغ الإيداع (دينار عراقي) *</label>
                  {depositAmount > 0 && (
                    <span className="text-[11px] font-bold text-emerald-400 font-mono">
                      {formatNumber(depositAmount)} د.ع
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={depositAmount || ''}
                  onChange={(e) => setDepositAmount(Number(e.target.value))}
                  className="w-full px-4 py-2.5 rounded-2xl bg-slate-950 border border-slate-800 text-white font-mono text-base font-bold focus:outline-none focus:border-emerald-400"
                  required
                />
              </div>

              {/* Document Date */}
              <DocumentDateField
                value={depositDate}
                onChange={setDepositDate}
                label="تاريخ سند الإيداع"
                helpText="تاريخ تحرير السند وتوريد المبلغ للخزينة (افتراضياً اليوم، أو اختر تاريخاً سابقاً)"
              />

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300">البيان والملاحظات</label>
                <input
                  type="text"
                  value={depositNotes}
                  onChange={(e) => setDepositNotes(e.target.value)}
                  placeholder="مثال: تغذية رأس مال إضافي لصندوق الشركة..."
                  className="w-full px-4 py-2.5 rounded-2xl bg-slate-950 border border-slate-800 text-white text-xs focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsDepositModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingDeposit || depositAmount <= 0}
                  className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black shadow-lg shadow-emerald-500/20 disabled:opacity-50"
                >
                  {isSubmittingDeposit ? 'جاري الإيداع...' : 'تأكيد الإيداع'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
