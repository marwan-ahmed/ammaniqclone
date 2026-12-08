'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  Wallet,
  Building2,
  Calendar,
  Filter,
  Printer,
  X,
  ArrowDownLeft,
  ArrowUpRight,
  TrendingUp,
  Boxes,
  Receipt,
  Search,
  CheckCircle2,
  Clock,
  ShieldCheck,
  FileText,
  RotateCcw,
  ListFilter,
  Table as TableIcon,
  Users,
  Coins,
  Download,
  Share2,
  Award,
  ChevronRight,
  ChevronLeft,
  ChevronsRight,
  ChevronsLeft,
  ArrowUpDown,
  Edit3
} from 'lucide-react';
import { Wallet as WalletType, Investor, LedgerTransaction, InstallmentContract } from '@/types/finance';
import { DepositReceiptModal, DepositReceiptData } from '@/components/common/DepositReceiptModal';
import { EditDepositModal, EditDepositTarget } from '@/components/common/EditDepositModal';
import { usePermissions } from '@/context/PermissionContext';
import {
  CompanyReportProfile,
  DEFAULT_COMPANY_REPORT_PROFILE,
  escapeReportHtml,
  generateReportKpisHtml,
  generateReportPrintFooterHtml,
  generateReportPrintHeaderHtml,
  generateReportPrintStyles,
  resolveCompanyReportProfile
} from '@/utils/printReportHeader';
import { aggregateInvestorPortfolioCustomers } from '@/utils/investorPortfolioCustomers';
import {
  aggregateInvestorRemainingDebts,
  RemainingDebtPerspective
} from '@/utils/investorRemainingDebts';
import {
  buildRemainingDebtsExcelParts,
  buildRemainingDebtsPrintTableHtml,
  buildRemainingDebtsReportKpis
} from '@/utils/investorRemainingDebtsPrint';
import {
  DetailedLedgerShareViewMode,
  filterTransactionsByShareViewMode,
  getTransactionPrimaryAmountForMode,
  resolveTransactionShareSplit,
  summarizeDetailedLedgerPeriod
} from '@/utils/investorDetailedLedgerSplit';
import {
  buildDetailedLedgerExcelParts,
  buildDetailedLedgerPrintTableHtml,
  buildDetailedLedgerReportKpis,
  getDetailedLedgerTitleForMode
} from '@/utils/investorDetailedLedgerPrint';
import { RemainingDebtsTable } from '@/components/common/RemainingDebtsTable';
import { formatDepositReceiptNo, getDepositReceiptNumber, resolveTransactionVoucherNo } from '@/utils/receiptNumbering';

export const formatIQD = (amount: number | string): string => {
  if (amount === undefined || amount === null || amount === '') return '0';
  const num = typeof amount === 'string' ? parseFloat(amount.replace(/[^\d.-]/g, '')) : amount;
  if (isNaN(num)) return '0';
  const parts = Math.round(num).toString().split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return parts.join('.');
};

interface InvestorStatementModalProps {
  isOpen: boolean;
  onClose: () => void;
  wallet?: WalletType | null;
  investor?: Investor | null;
  allTransactions: LedgerTransaction[];
  investorsList?: Investor[];
  walletsList?: WalletType[];
  contracts?: InstallmentContract[];
  companyProfile?: CompanyReportProfile;
  onUpdateDeposit?: (data: {
    transactionId: string;
    newAmountIQD: number;
    passcode: string;
  }) => Promise<{ success: boolean; message: string }>;
  store?: any;
}

type StatementViewMode = 'GENERAL_WITHDRAWALS' | 'DETAILED_LEDGER' | 'REFERRAL_COMMISSIONS' | 'PORTFOLIO_CUSTOMERS';
type TxFilterType =
  | 'ALL'
  | 'DEPOSIT'
  | 'WITHDRAWAL'
  | 'PURCHASE_INVENTORY'
  | 'ISSUE_INSTALLMENT'
  | 'PAYMENT_RECEIVED'
  | 'REFERRAL_COMMISSION'
  | 'REMAINING_DEBT_INVESTOR'
  | 'REMAINING_DEBT_COMPANY'
  | 'EXPENSE';
export type DetailedLedgerSortMode = 'CHRONO_ASC' | 'CHRONO_DESC' | 'AMOUNT_DESC' | 'AMOUNT_ASC' | 'ALPHA_ASC' | 'ALPHA_DESC';

export const InvestorStatementModal: React.FC<InvestorStatementModalProps> = ({
  isOpen,
  onClose,
  wallet,
  investor,
  allTransactions,
  investorsList = [],
  walletsList = [],
  contracts = [],
  companyProfile,
  onUpdateDeposit,
  store
}) => {
  const { hasPermission } = usePermissions();
  const canEditDeposit =
    Boolean(onUpdateDeposit) &&
    (hasPermission('INVESTORS_MANAGE') ||
      hasPermission('FUNDS_MANAGE') ||
      hasPermission('COMPANY_FUND_MANAGE'));
  const profile: CompanyReportProfile = useMemo(() => {
    if (!isOpen) return DEFAULT_COMPANY_REPORT_PROFILE;
    return resolveCompanyReportProfile(companyProfile, store?.companyProfile);
  }, [companyProfile, store?.companyProfile, isOpen]);

  // Current date helpers for defaults
  const todayStr = useMemo(() => {
    const d = new Date();
    return d.toISOString().split('T')[0];
  }, []);

  // Multi-Investor Selection State
  const [selectedInvestorId, setSelectedInvestorId] = useState<string>(
    investor?.id || (wallet && investorsList.length === 0 ? (wallet.ownerId || wallet.id) : 'ALL')
  );

  useEffect(() => {
    if (investor?.id) {
      setSelectedInvestorId(investor.id);
    } else if (wallet && investorsList.length === 0) {
      setSelectedInvestorId(wallet.ownerId || wallet.id);
    } else {
      setSelectedInvestorId('ALL');
    }
  }, [investor, wallet, investorsList.length]);

  // Statement Mode: Default to General Withdrawals statement with (الرصيد السابق - المسحوب - المتبقي)
  const [statementViewMode, setStatementViewMode] = useState<StatementViewMode>('GENERAL_WITHDRAWALS');

  // Date Range States
  const [startDate, setStartDate] = useState<string>('2026-01-01');
  const [endDate, setEndDate] = useState<string>(todayStr);
  const [txTypeFilter, setTxTypeFilter] = useState<TxFilterType>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [customerSortBy, setCustomerSortBy] = useState<'name' | 'amount'>('amount');
  const [customerSortDir, setCustomerSortDir] = useState<'asc' | 'desc'>('desc');

  // Detailed Ledger Pagination & Sorting
  const [detailedLedgerSortMode, setDetailedLedgerSortMode] = useState<DetailedLedgerSortMode>('CHRONO_ASC');
  const [detailedShareViewMode, setDetailedShareViewMode] = useState<DetailedLedgerShareViewMode>('BOTH_SEPARATED');
  const [pageSize, setPageSize] = useState<number>(50);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Reset page to 1 whenever filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [txTypeFilter, searchQuery, startDate, endDate, selectedInvestorId, detailedLedgerSortMode, detailedShareViewMode, pageSize]);

  // Deposit Receipt Modal State for Re-printing from Statement
  const [viewingDepositReceipt, setViewingDepositReceipt] = useState<DepositReceiptData | null>(null);
  const [editingDepositTarget, setEditingDepositTarget] = useState<EditDepositTarget | null>(null);
  const [editNotice, setEditNotice] = useState<string | null>(null);

  const handleOpenEditDeposit = (tx: LedgerTransaction) => {
    const targetWallet =
      walletsList.find((w) => w.id === tx.toWalletId) ||
      (effectiveWallet?.id === tx.toWalletId ? effectiveWallet : null) ||
      (store?.companyWallet?.id === tx.toWalletId ? store.companyWallet : null);
    const inv =
      investorsList.find((i) => i.id === tx.investorId || i.walletId === tx.toWalletId) ||
      (effectiveInvestor && (effectiveInvestor.id === tx.investorId || effectiveInvestor.walletId === tx.toWalletId)
        ? effectiveInvestor
        : null);

    const currentBalanceIQD = targetWallet
      ? Number(targetWallet.balance) || 0
      : inv
      ? Number(inv.availableLiquidity) || 0
      : 0;
    const currentTotalCapitalIQD =
      targetWallet && targetWallet.totalCapitalDeposited !== undefined
        ? Number(targetWallet.totalCapitalDeposited) || 0
        : inv
        ? Number(inv.totalCapitalDeposited) || 0
        : allTransactions
            .filter((t) => t.type === 'DEPOSIT' && t.toWalletId === tx.toWalletId)
            .reduce((sum, t) => sum + (Number(t.amountIQD) || 0), 0);

    setEditingDepositTarget({
      transaction: tx,
      walletName: targetWallet?.ownerName || tx.toWalletName || inv?.name || ownerName,
      currentBalanceIQD,
      currentTotalCapitalIQD,
      voucherLabel: resolveTransactionVoucherNo(tx, allTransactions, store?.numberingResetEpoch),
    });
  };

  const handleOpenDepositReceipt = (tx: LedgerTransaction) => {
    const targetWallet = walletsList.find((w) => w.id === tx.toWalletId) || effectiveWallet;
    const inv = investorsList.find((i) => i.id === tx.investorId || i.walletId === tx.toWalletId) || effectiveInvestor;

    const receiptNo = getDepositReceiptNumber(tx, allTransactions, store?.numberingResetEpoch);

    const receiptData: DepositReceiptData = {
      referenceNo: receiptNo,
      date: tx.date,
      time: '12:00:00 م',
      walletId: tx.toWalletId,
      walletName: tx.toWalletName || targetWallet?.ownerName || ownerName,
      ownerType: targetWallet?.ownerType || 'INVESTOR',
      investorName: inv?.name || tx.investorName || ownerName,
      depositorName: inv?.name || tx.investorName || (targetWallet?.ownerType === 'INVESTOR' ? targetWallet?.ownerName : `إدارة ${profile.companyName} (تغذية رأس المال)`),
      amountIQD: tx.amountIQD,
      notes: tx.description,
      paymentMethod: 'نقداً',
      recordedBy: 'قسم الحسابات والمالية'
    };
    setViewingDepositReceipt(receiptData);
  };

  // Resolved Current Target (Single vs All)
  const isAllInvestors = selectedInvestorId === 'ALL';
  const effectiveInvestor = useMemo(() => {
    if (isAllInvestors) return null;
    return investorsList.find((i) => i.id === selectedInvestorId) || investor || null;
  }, [isAllInvestors, selectedInvestorId, investorsList, investor]);

  const effectiveWallet = useMemo(() => {
    if (isAllInvestors) return null;
    if (effectiveInvestor) {
      return (
        walletsList.find((w) => w.id === effectiveInvestor.walletId || w.ownerId === effectiveInvestor.id) ||
        wallet ||
        null
      );
    }
    return wallet || null;
  }, [isAllInvestors, effectiveInvestor, walletsList, wallet]);

  const ownerName = isAllInvestors ? 'كافة المستثمرين (كشف مجمع)' : effectiveInvestor?.name || effectiveWallet?.ownerName || 'المستثمر';
  const ownerPhone = effectiveInvestor?.phone || '—';
  const ownerAddress = effectiveInvestor?.address || 'سامراء';

  // Resolve contracts list (prop -> store -> localStorage cache) so both financing ledger & portfolio customers work everywhere
  const effectiveContracts: InstallmentContract[] = useMemo(() => {
    if (contracts && contracts.length > 0) return contracts;
    if (store?.contracts && Array.isArray(store.contracts)) return store.contracts;
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem('aman_finance_live_cache');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed.contracts)) return parsed.contracts;
        }
      } catch {}
    }
    return [];
  }, [contracts, store?.contracts]);

  // 1. Filter all raw transactions for effective target
  const rawTargetTransactions = useMemo(() => {
    let baseTxs: LedgerTransaction[] = [];

    if (isAllInvestors) {
      // All transactions related to investors
      baseTxs = allTransactions.filter((tx) => {
        return (
          !!tx.investorId ||
          tx.type === 'PROFIT_DISTRIBUTION' ||
          tx.type === 'PURCHASE_INVENTORY' ||
          tx.type === 'ISSUE_INSTALLMENT' ||
          tx.type === 'INVESTOR_WITHDRAWAL' ||
          tx.type === 'DEPOSIT' ||
          tx.type === 'PAYMENT_RECEIVED' ||
          tx.type === 'REFERRAL_COMMISSION'
        );
      });
    } else if (effectiveWallet || effectiveInvestor) {
      baseTxs = allTransactions.filter((tx) => {
        const matchWallet =
          (effectiveWallet && (tx.fromWalletId === effectiveWallet.id || tx.toWalletId === effectiveWallet.id)) ||
          (effectiveWallet?.ownerType === 'INVESTOR' && tx.investorId === effectiveWallet.ownerId);
        const matchInvestor = effectiveInvestor ? tx.investorId === effectiveInvestor.id : false;
        return matchWallet || matchInvestor;
      });
    }

    // Include customer financing contracts for this investor if not already registered as a financing transaction
    const relevantContracts = effectiveContracts.filter((c) => {
      if (isAllInvestors) return true;
      return (
        c.investorId === effectiveInvestor?.id ||
        (effectiveWallet && (c.investorId === effectiveWallet.id || c.investorId === effectiveWallet.ownerId))
      );
    });

    const syntheticContractTxs: LedgerTransaction[] = [];
    for (const c of relevantContracts) {
      const alreadyExists = baseTxs.some(
        (t) =>
          t.id === `tx-contract-${c.id}` ||
          (t.type === 'ISSUE_INSTALLMENT' && !t.id.startsWith('tx-dp-') && t.referenceNo === c.contractNumber)
      );
      if (!alreadyExists) {
        syntheticContractTxs.push({
          id: `tx-contract-${c.id}`,
          referenceNo: String(c.contractNumber || c.invoiceNumber || '1'),
          date: c.startDate || (c.createdAt ? c.createdAt.split('T')[0] : '2026-01-01'),
          type: 'ISSUE_INSTALLMENT',
          investorId: c.investorId,
          investorName: c.investorName,
          borrowerId: c.borrowerId,
          borrowerName: c.borrowerName,
          fromWalletId: c.investorId || 'wallet-investor',
          fromWalletName: `صندوق المستثمر ${c.investorName || ''}`,
          toWalletId: 'wallet-borrower',
          toWalletName: `الزبون: ${c.borrowerName || ''}`,
          amountIQD: c.totalSalePriceIQD || c.financedAmountIQD,
          description: `تمويل عقد تقسيط رقم #${c.contractNumber || ''} للزبون "${c.borrowerName || ''}" - مادة "${c.inventoryItemName || 'بضاعة'}" (عدد ${c.quantity || 1})`
        });
      }
    }

    return [...baseTxs, ...syntheticContractTxs];
  }, [isAllInvestors, allTransactions, effectiveContracts, effectiveWallet, effectiveInvestor]);

  // 2. Compute General Withdrawals / Outflows Statement with (الرصيد السابق - المبلغ المسحوب - الرصيد المتبقي)
  const generalWithdrawalRows = useMemo(() => {
    const rows: {
      id: string;
      investorId: string;
      investorName: string;
      previousBalance: number;
      withdrawnAmount: number;
      remainingBalance: number;
      date: string;
      description: string;
      notes: string;
      type: string;
      referenceNo: string;
      isPurchase: boolean;
      isProfitDist: boolean;
    }[] = [];

    const targetInvestors = isAllInvestors
      ? investorsList.length > 0
        ? investorsList
        : effectiveInvestor
        ? [effectiveInvestor]
        : []
      : effectiveInvestor
      ? [effectiveInvestor]
      : [];

    if (targetInvestors.length === 0 && effectiveWallet) {
      // Fallback single wallet
      const sortedChronological = [...rawTargetTransactions].sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
      );
      let runningBalance = 0;
      for (const tx of sortedChronological) {
        if (tx.type === 'ISSUE_INSTALLMENT') continue;
        const isIncoming =
          tx.toWalletId === effectiveWallet.id &&
          (tx.type === 'DEPOSIT' || tx.type === 'PAYMENT_RECEIVED' || tx.type === 'REVENUE');
        const isWithdrawal =
          tx.type === 'PURCHASE_INVENTORY' ||
          tx.type === 'PROFIT_DISTRIBUTION' ||
          tx.type === 'INVESTOR_WITHDRAWAL' ||
          tx.type === 'WITHDRAWAL' ||
          (tx.type === 'EXPENSE' && tx.fromWalletId === effectiveWallet.id) ||
          tx.description?.includes('سحب') ||
          (tx.fromWalletId === effectiveWallet.id && tx.toWalletId !== effectiveWallet.id);

        if (isIncoming) {
          runningBalance += tx.amountIQD;
        } else if (isWithdrawal) {
          const prevBal = runningBalance;
          const amount = tx.amountIQD;
          const remBal = Math.max(0, prevBal - amount);
          runningBalance = remBal;

          const isPurchase = tx.type === 'PURCHASE_INVENTORY';
          const isProfitDist = tx.type === 'PROFIT_DISTRIBUTION' || tx.description?.includes('أرباح');
          const cleanRef = resolveTransactionVoucherNo(tx, allTransactions, store?.numberingResetEpoch);

          rows.push({
            id: tx.id,
            investorId: effectiveWallet.ownerId || '',
            investorName: ownerName,
            previousBalance: prevBal,
            withdrawnAmount: amount,
            remainingBalance: remBal,
            date: tx.date,
            description: tx.description || (isPurchase ? 'شراء مواد وبضائع بالمخزن' : 'سحب نقدي من الصندوق'),
            notes: `سند: ${cleanRef}`,
            type: tx.type,
            referenceNo: cleanRef,
            isPurchase,
            isProfitDist
          });
        }
      }
    } else {
      // Calculate per investor accurately
      targetInvestors.forEach((inv) => {
        const invWallet = walletsList.find((w) => w.id === inv.walletId || w.ownerId === inv.id) || effectiveWallet;
        if (!invWallet) return;

        const investorTxs = allTransactions
          .filter(
            (tx) =>
              tx.fromWalletId === invWallet.id ||
              tx.toWalletId === invWallet.id ||
              tx.investorId === inv.id
          )
          .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

        let runningBalance = 0;
        for (const tx of investorTxs) {
          if (tx.type === 'ISSUE_INSTALLMENT') continue;
          const isIncoming =
            tx.toWalletId === invWallet.id &&
            (tx.type === 'DEPOSIT' || tx.type === 'PAYMENT_RECEIVED' || tx.type === 'REVENUE');
          const isWithdrawal =
            tx.type === 'PURCHASE_INVENTORY' ||
            tx.type === 'PROFIT_DISTRIBUTION' ||
            tx.type === 'INVESTOR_WITHDRAWAL' ||
            tx.type === 'WITHDRAWAL' ||
            (tx.type === 'EXPENSE' && tx.fromWalletId === invWallet.id) ||
            tx.description?.includes('سحب') ||
            (tx.fromWalletId === invWallet.id && tx.toWalletId !== invWallet.id);

          if (isIncoming) {
            runningBalance += tx.amountIQD;
          } else if (isWithdrawal) {
            const prevBal = runningBalance;
            const amount = tx.amountIQD;
            const remBal = Math.max(0, prevBal - amount);
            runningBalance = remBal;

            const isPurchase = tx.type === 'PURCHASE_INVENTORY';
            const isProfitDist = tx.type === 'PROFIT_DISTRIBUTION' || tx.description?.includes('أرباح');
            const cleanRef = resolveTransactionVoucherNo(tx, allTransactions, store?.numberingResetEpoch);

            rows.push({
              id: tx.id,
              investorId: inv.id,
              investorName: inv.name,
              previousBalance: prevBal,
              withdrawnAmount: amount,
              remainingBalance: remBal,
              date: tx.date,
              description: tx.description || (isPurchase ? 'شراء مواد وبضائع بالمخزن' : 'سحب نقدي من الصندوق'),
              notes: `سند: ${cleanRef}`,
              type: tx.type,
              referenceNo: cleanRef,
              isPurchase,
              isProfitDist
            });
          }
        }
      });
    }

    // Filter by date range and search query
    return rows
      .filter((row) => {
        if (startDate && row.date < startDate) return false;
        if (endDate && row.date > endDate) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const match =
            row.investorName.toLowerCase().includes(q) ||
            row.description.toLowerCase().includes(q) ||
            row.notes.toLowerCase().includes(q) ||
            row.referenceNo.toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const timeA = new Date(a.date).getTime();
        const timeB = new Date(b.date).getTime();
        return sortOrder === 'desc' ? timeB - timeA : timeA - timeB;
      });
  }, [
    isAllInvestors,
    investorsList,
    effectiveInvestor,
    effectiveWallet,
    walletsList,
    allTransactions,
    rawTargetTransactions,
    ownerName,
    startDate,
    endDate,
    searchQuery,
    sortOrder
  ]);

  const totalGeneralWithdrawnInView = useMemo(() => {
    return generalWithdrawalRows.reduce((sum, r) => sum + r.withdrawnAmount, 0);
  }, [generalWithdrawalRows]);

  // 3. Filter & Sort for Detailed Ledger
  const filteredTransactions = useMemo(() => {
    if (txTypeFilter === 'REMAINING_DEBT_INVESTOR' || txTypeFilter === 'REMAINING_DEBT_COMPANY') {
      return [];
    }

    const filtered = rawTargetTransactions.filter((tx) => {
      // Date range filtering
      if (startDate && tx.date < startDate) return false;
      if (endDate && tx.date > endDate) return false;

      // Transaction type filtering
      if (txTypeFilter !== 'ALL') {
        if (txTypeFilter === 'WITHDRAWAL') {
          const isWithdrawal =
            tx.type === 'PROFIT_DISTRIBUTION' ||
            tx.type === 'INVESTOR_WITHDRAWAL' ||
            tx.type === 'WITHDRAWAL' ||
            tx.type === 'EXPENSE' ||
            tx.description?.includes('سحب');
          if (!isWithdrawal) return false;
        } else if (txTypeFilter === 'DEPOSIT') {
          if (tx.type !== 'DEPOSIT') return false;
        } else if (txTypeFilter === 'PURCHASE_INVENTORY') {
          if (tx.type !== 'PURCHASE_INVENTORY') return false;
        } else if (txTypeFilter === 'ISSUE_INSTALLMENT') {
          if (tx.type !== 'ISSUE_INSTALLMENT') return false;
        } else if (txTypeFilter === 'PAYMENT_RECEIVED') {
          if (tx.type !== 'PAYMENT_RECEIVED') return false;
        } else if (txTypeFilter === 'REFERRAL_COMMISSION') {
          if (tx.type !== 'REFERRAL_COMMISSION' && !tx.description?.includes('عمولة إحالة')) return false;
        } else if (txTypeFilter === 'EXPENSE') {
          if (tx.type !== 'EXPENSE') return false;
        } else if (tx.type !== txTypeFilter) {
          return false;
        }
      }

      // Search text filtering
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const vNo = resolveTransactionVoucherNo(tx, allTransactions, store?.numberingResetEpoch);
        const match =
          vNo.toLowerCase().includes(q) ||
          tx.referenceNo?.toLowerCase().includes(q) ||
          tx.description?.toLowerCase().includes(q) ||
          tx.borrowerName?.toLowerCase().includes(q);
        if (!match) return false;
      }

      return true;
    });

    // Helper: lifecycle order weight for events on the same day:
    // Deposit (1) -> Purchase Inventory (2) -> Customer Financing (3) -> Payment/Installment (4) -> Withdrawal (5) -> Referral (6) -> Other (7)
    const getLifecycleWeight = (type: string, desc: string) => {
      if (type === 'DEPOSIT') return 1;
      if (type === 'PURCHASE_INVENTORY') return 2;
      if (type === 'ISSUE_INSTALLMENT' || desc?.includes('تمويل')) return 3;
      if (type === 'PAYMENT_RECEIVED') return 4;
      if (type === 'PROFIT_DISTRIBUTION' || type === 'INVESTOR_WITHDRAWAL' || type === 'WITHDRAWAL' || desc?.includes('سحب')) return 5;
      if (type === 'REFERRAL_COMMISSION') return 6;
      return 7;
    };

    const getNumericVoucher = (tx: LedgerTransaction): number => {
      const n = parseInt(resolveTransactionVoucherNo(tx, allTransactions, store?.numberingResetEpoch), 10);
      return isNaN(n) ? 0 : n;
    };

    const viewFiltered = filterTransactionsByShareViewMode(
      filtered,
      effectiveContracts,
      detailedShareViewMode
    );

    return viewFiltered.sort((a, b) => {
      if (detailedLedgerSortMode === 'CHRONO_ASC') {
        // Natural registration lifecycle sequence (Deposit -> Purchase -> Financing -> Repayment...)
        const dateA = a.date || '';
        const dateB = b.date || '';
        if (dateA !== dateB) return dateA.localeCompare(dateB);

        const weightA = getLifecycleWeight(a.type, a.description);
        const weightB = getLifecycleWeight(b.type, b.description);
        if (weightA !== weightB) return weightA - weightB;

        if (a.type === 'DEPOSIT' && b.type === 'DEPOSIT') {
          const aFounding = a.description?.includes('تأسيسي') ? 0 : 1;
          const bFounding = b.description?.includes('تأسيسي') ? 0 : 1;
          if (aFounding !== bFounding) return aFounding - bFounding;
        }

        const vDiff = getNumericVoucher(a) - getNumericVoucher(b);
        if (vDiff !== 0) return vDiff;

        return (a.id || '').localeCompare(b.id || '');
      }

      if (detailedLedgerSortMode === 'CHRONO_DESC') {
        const dateA = a.date || '';
        const dateB = b.date || '';
        if (dateA !== dateB) return dateB.localeCompare(dateA);

        const weightA = getLifecycleWeight(a.type, a.description);
        const weightB = getLifecycleWeight(b.type, b.description);
        if (weightA !== weightB) return weightB - weightA;

        if (a.type === 'DEPOSIT' && b.type === 'DEPOSIT') {
          const aFounding = a.description?.includes('تأسيسي') ? 0 : 1;
          const bFounding = b.description?.includes('تأسيسي') ? 0 : 1;
          if (aFounding !== bFounding) return bFounding - aFounding;
        }

        const vDiff = getNumericVoucher(b) - getNumericVoucher(a);
        if (vDiff !== 0) return vDiff;

        return (b.id || '').localeCompare(a.id || '');
      }

      if (detailedLedgerSortMode === 'AMOUNT_DESC') {
        const diff =
          getTransactionPrimaryAmountForMode(b, effectiveContracts, detailedShareViewMode) -
          getTransactionPrimaryAmountForMode(a, effectiveContracts, detailedShareViewMode);
        if (diff !== 0) return diff;
        return (b.date || '').localeCompare(a.date || '');
      }

      if (detailedLedgerSortMode === 'AMOUNT_ASC') {
        const diff =
          getTransactionPrimaryAmountForMode(a, effectiveContracts, detailedShareViewMode) -
          getTransactionPrimaryAmountForMode(b, effectiveContracts, detailedShareViewMode);
        if (diff !== 0) return diff;
        return (a.date || '').localeCompare(b.date || '');
      }

      if (detailedLedgerSortMode === 'ALPHA_ASC') {
        return (a.description || '').localeCompare(b.description || '', 'ar');
      }

      if (detailedLedgerSortMode === 'ALPHA_DESC') {
        return (b.description || '').localeCompare(a.description || '', 'ar');
      }

      return 0;
    });
  }, [rawTargetTransactions, effectiveContracts, allTransactions, store?.numberingResetEpoch, startDate, endDate, txTypeFilter, searchQuery, detailedLedgerSortMode, detailedShareViewMode]);

  // Total count of all transactions in current date/search/share-mode scope (for "جميع الحركات (N)" badge)
  const allDetailedTransactionsCount = useMemo(() => {
    const base = rawTargetTransactions.filter((tx) => {
      if (startDate && tx.date < startDate) return false;
      if (endDate && tx.date > endDate) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const vNo = resolveTransactionVoucherNo(tx, allTransactions, store?.numberingResetEpoch);
        const match =
          vNo.toLowerCase().includes(q) ||
          tx.referenceNo?.toLowerCase().includes(q) ||
          tx.description?.toLowerCase().includes(q) ||
          tx.borrowerName?.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
    return filterTransactionsByShareViewMode(base, effectiveContracts, detailedShareViewMode).length;
  }, [rawTargetTransactions, effectiveContracts, allTransactions, store?.numberingResetEpoch, startDate, endDate, searchQuery, detailedShareViewMode]);

  // Pagination Slice
  const totalPages = Math.max(1, Math.ceil(filteredTransactions.length / pageSize));
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;
  const paginatedTransactions = useMemo(() => {
    return filteredTransactions.slice(startIndex, endIndex);
  }, [filteredTransactions, startIndex, endIndex]);

  // 4. Range-specific Financial Summaries (strictly separating Investor vs. Company shares)
  const periodSummary = useMemo(() => {
    return summarizeDetailedLedgerPeriod(rawTargetTransactions, effectiveContracts, startDate, endDate);
  }, [rawTargetTransactions, effectiveContracts, startDate, endDate]);

  const {
    periodDeposits,
    periodInvestorProfits,
    netInvestorPeriodFlow: netPeriodFlow
  } = periodSummary;

  const referralCommissionRows = useMemo(() => {
    return rawTargetTransactions
      .filter((tx) => {
        const isOutflow =
          tx.type === 'PROFIT_DISTRIBUTION' ||
          tx.type === 'INVESTOR_WITHDRAWAL' ||
          tx.type === 'WITHDRAWAL' ||
          tx.type === 'EXPENSE';
        const isReferral =
          tx.type === 'REFERRAL_COMMISSION' || (!isOutflow && tx.description?.includes('عمولة إحالة'));
        if (!isReferral) return false;
        if (startDate && tx.date < startDate) return false;
        if (endDate && tx.date > endDate) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const match =
            tx.referenceNo?.toLowerCase().includes(q) ||
            tx.description?.toLowerCase().includes(q) ||
            (tx.investorName && tx.investorName.toLowerCase().includes(q)) ||
            (tx.borrowerName && tx.borrowerName.toLowerCase().includes(q)) ||
            tx.toWalletName?.toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const timeA = new Date(a.date).getTime();
        const timeB = new Date(b.date).getTime();
        return sortOrder === 'desc' ? timeB - timeA : timeA - timeB;
      });
  }, [rawTargetTransactions, startDate, endDate, searchQuery, sortOrder]);

  const totalReferralCommissionsInView = useMemo(() => {
    return referralCommissionRows.reduce((sum, tx) => sum + tx.amountIQD, 0);
  }, [referralCommissionRows]);

  const referredInvestorsList = useMemo(() => {
    if (isAllInvestors) {
      return investorsList.filter((inv) => !!inv.contract?.referrerId);
    }
    if (!effectiveInvestor) return [];
    return investorsList.filter((inv) => inv.contract?.referrerId === effectiveInvestor.id);
  }, [isAllInvestors, investorsList, effectiveInvestor]);

  // 5. Customers who purchased from this investor's portfolio
  const portfolioCustomers = useMemo(() => {
    return aggregateInvestorPortfolioCustomers(effectiveContracts, selectedInvestorId, {
      startDate,
      endDate,
      searchQuery,
      sortBy: customerSortBy,
      sortDir: customerSortDir
    });
  }, [effectiveContracts, selectedInvestorId, startDate, endDate, searchQuery, customerSortBy, customerSortDir]);

  const totalPortfolioCustomersAmount = useMemo(() => {
    return portfolioCustomers.reduce((sum, c) => sum + c.totalAmount, 0);
  }, [portfolioCustomers]);

  // 6. Remaining open customer debts (investor share vs company share)
  const isRemainingDebtFilter =
    statementViewMode === 'DETAILED_LEDGER' &&
    (txTypeFilter === 'REMAINING_DEBT_INVESTOR' || txTypeFilter === 'REMAINING_DEBT_COMPANY');
  const remainingDebtPerspective: RemainingDebtPerspective =
    txTypeFilter === 'REMAINING_DEBT_COMPANY' ? 'COMPANY' : 'INVESTOR';

  const investorRemainingDebts = useMemo(() => {
    return aggregateInvestorRemainingDebts(effectiveContracts, selectedInvestorId, {
      perspective: 'INVESTOR',
      searchQuery,
      sortMode: detailedLedgerSortMode
    });
  }, [effectiveContracts, selectedInvestorId, searchQuery, detailedLedgerSortMode]);

  const companyRemainingDebts = useMemo(() => {
    return aggregateInvestorRemainingDebts(effectiveContracts, selectedInvestorId, {
      perspective: 'COMPANY',
      searchQuery,
      sortMode: detailedLedgerSortMode
    });
  }, [effectiveContracts, selectedInvestorId, searchQuery, detailedLedgerSortMode]);

  const activeRemainingDebts =
    remainingDebtPerspective === 'COMPANY' ? companyRemainingDebts : investorRemainingDebts;

  // Quick Preset Handlers
  const handleSetPreset = (preset: 'ALL' | 'THIS_MONTH' | 'LAST_3_MONTHS' | 'H1_2026' | 'THIS_YEAR') => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');

    if (preset === 'ALL') {
      setStartDate('');
      setEndDate('');
    } else if (preset === 'THIS_MONTH') {
      setStartDate(`${y}-${m}-01`);
      setEndDate(todayStr);
    } else if (preset === 'LAST_3_MONTHS') {
      const d3 = new Date();
      d3.setMonth(d3.getMonth() - 3);
      const m3 = String(d3.getMonth() + 1).padStart(2, '0');
      setStartDate(`${d3.getFullYear()}-${m3}-01`);
      setEndDate(todayStr);
    } else if (preset === 'H1_2026') {
      setStartDate('2026-01-01');
      setEndDate('2026-06-30');
    } else if (preset === 'THIS_YEAR') {
      setStartDate(`${y}-01-01`);
      setEndDate(`${y}-12-31`);
    }
  };

  // Export to formatted Excel spreadsheet file
  const handleExportExcel = () => {
    const isGeneralMode = statementViewMode === 'GENERAL_WITHDRAWALS';
    const isReferralMode = statementViewMode === 'REFERRAL_COMMISSIONS';
    const isCustomersMode = statementViewMode === 'PORTFOLIO_CUSTOMERS';
    const isRemainingDebtMode =
      !isGeneralMode && !isReferralMode && !isCustomersMode && isRemainingDebtFilter;

    const title = isGeneralMode
      ? 'كشف حركات ومسحوبات المستثمر'
      : isReferralMode
      ? 'كشف أرباح وعمولات الإحالة'
      : isCustomersMode
      ? 'كشف زبائن ومبيعات محفظة المستثمر'
      : isRemainingDebtMode
      ? remainingDebtPerspective === 'INVESTOR'
        ? 'كشف الديون المتبقية للمستثمر لدى الزبائن'
        : 'كشف الديون المتبقية للشركة لدى الزبائن'
      : getDetailedLedgerTitleForMode(detailedShareViewMode);

    let tableHeadersHtml = '';
    let tableRowsHtml = '';

    if (isGeneralMode) {
      tableHeadersHtml = `
        <tr>
          <th>ت</th>
          <th>اسم المستثمر</th>
          <th>الرصيد السابق</th>
          <th>المبلغ المسحوب</th>
          <th>الرصيد المتبقي</th>
          <th>التاريخ</th>
          <th>البيان</th>
          <th>الملاحظات</th>
        </tr>
      `;
      tableRowsHtml = generalWithdrawalRows.map((r, i) => `
        <tr>
          <td>${i + 1}</td>
          <td>${r.investorName}</td>
          <td class="number">${formatIQD(r.previousBalance)} د.ع</td>
          <td class="number" style="color: #dc2626;">-${formatIQD(r.withdrawnAmount)} د.ع</td>
          <td class="number" style="color: #059669;">${formatIQD(r.remainingBalance)} د.ع</td>
          <td>${r.date}</td>
          <td>${r.description}</td>
          <td>${r.notes}</td>
        </tr>
      `).join('');
    } else if (isReferralMode) {
      tableHeadersHtml = `
        <tr>
          <th>ت</th>
          <th>التاريخ</th>
          <th>رقم السند</th>
          <th>المستثمر المحال</th>
          <th>الزبون / العقد</th>
          <th>البيان المحاسبي</th>
          <th>المحفظة المستلمة</th>
          <th>عمولة الإحالة المكتسبة (د.ع)</th>
        </tr>
      `;
      tableRowsHtml = referralCommissionRows.map((tx, i) => `
        <tr>
          <td>${i + 1}</td>
          <td>${tx.date}</td>
          <td>${resolveTransactionVoucherNo(tx, allTransactions, store?.numberingResetEpoch)}</td>
          <td>${tx.investorName || 'مستثمر محال'}</td>
          <td>${tx.borrowerName || 'عقد تقسيط'}</td>
          <td>${tx.description}</td>
          <td>${tx.toWalletName || ownerName}</td>
          <td class="number" style="color: #7c3aed;">+${formatIQD(tx.amountIQD)} د.ع</td>
        </tr>
      `).join('');
    } else if (isCustomersMode) {
      tableHeadersHtml = `
        <tr>
          <th style="width: 45px; text-align: center;">ت</th>
          <th>اسم الزبون</th>
          <th style="text-align: left;">المبلغ (د.ع)</th>
          <th style="text-align: center;">عدد العقود</th>
          <th>المواد المشتراة</th>
        </tr>
      `;
      tableRowsHtml = portfolioCustomers.map((c, i) => `
        <tr>
          <td style="text-align: center;">${i + 1}</td>
          <td>${c.borrowerName}</td>
          <td class="number" style="color: #059669;">${formatIQD(c.totalAmount)} د.ع</td>
          <td style="text-align: center;">${c.contractsCount}</td>
          <td>${c.itemsSummary || '—'}</td>
        </tr>
      `).join('') + `
        <tr style="background-color: #f1f5f9; font-weight: bold;">
          <td colspan="2" style="text-align: right;">الإجمالي الكلي لمبيعات محفظة المستثمر (${portfolioCustomers.length} زبون)</td>
          <td class="number" style="color: #059669;">${formatIQD(totalPortfolioCustomersAmount)} د.ع</td>
          <td colspan="2"></td>
        </tr>
      `;
    } else if (isRemainingDebtMode) {
      const excelParts = buildRemainingDebtsExcelParts(activeRemainingDebts, remainingDebtPerspective);
      tableHeadersHtml = excelParts.headersHtml;
      tableRowsHtml = excelParts.rowsHtml;
    } else {
      const excelParts = buildDetailedLedgerExcelParts(filteredTransactions, {
        allTransactions,
        contracts: effectiveContracts,
        effectiveWallet,
        numberingResetEpoch: store?.numberingResetEpoch,
        shareViewMode: detailedShareViewMode
      });
      tableHeadersHtml = excelParts.headersHtml;
      tableRowsHtml = excelParts.rowsHtml;
    }

    const excelContent = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta http-equiv="content-type" content="text/plain; charset=UTF-8"/>
        <style>
          body { font-family: 'Segoe UI', Tahoma, sans-serif; direction: rtl; }
          table { border-collapse: collapse; width: 100%; margin-bottom: 20px; }
          th { background-color: #0f172a; color: #ffffff; border: 1px solid #334155; padding: 10px; font-weight: bold; }
          td { border: 1px solid #cbd5e1; padding: 8px; text-align: right; }
          tr:nth-child(even) { background-color: #f8fafc; }
          .header-box { background-color: #1e293b; color: #ffffff; padding: 15px; text-align: center; border-radius: 8px; margin-bottom: 15px; }
          .number { font-weight: bold; direction: ltr; text-align: left; }
        </style>
      </head>
      <body>
        <div class="header-box">
          <h2>${escapeReportHtml(profile.companyName)}${profile.companyAddress ? ` - ${escapeReportHtml(profile.companyAddress)}` : ''}</h2>
          ${
            profile.companyActivity || profile.companyPhone
              ? `<p style="margin: 4px 0;">${[
                  profile.companyActivity ? escapeReportHtml(profile.companyActivity) : '',
                  profile.companyPhone ? `هاتف الإدارة: ${escapeReportHtml(profile.companyPhone)}` : '',
                ]
                  .filter(Boolean)
                  .join(' | ')}</p>`
              : ''
          }
          <h3>${escapeReportHtml(title)} - ${escapeReportHtml(ownerName)}</h3>
          <p>${
            isRemainingDebtMode
              ? 'نطاق التقرير: كافة العقود القائمة (الأرصدة المتبقية الحالية)'
              : `الفترة: ${escapeReportHtml(startDate || 'البداية')} إلى ${escapeReportHtml(endDate || 'اليوم')}`
          }</p>
        </div>

        <table>
          <thead>
            ${tableHeadersHtml}
          </thead>
          <tbody>
            ${tableRowsHtml}
          </tbody>
        </table>
      </body>
      </html>
    `;

    const blob = new Blob([excelContent], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    const downloadFileName = isCustomersMode
      ? `زبائن_محفظة_${ownerName}_${new Date().toISOString().split('T')[0]}.xls`
      : isGeneralMode
      ? `كشف_مسحوبات_${ownerName}_${new Date().toISOString().split('T')[0]}.xls`
      : isReferralMode
      ? `كشف_عمولات_إحالة_${ownerName}_${new Date().toISOString().split('T')[0]}.xls`
      : isRemainingDebtMode
      ? `${remainingDebtPerspective === 'INVESTOR' ? 'الديون_المتبقية_للمستثمر' : 'الديون_المتبقية_للشركة'}_${ownerName}_${new Date().toISOString().split('T')[0]}.xls`
      : `كشف_حساب_${ownerName}_${new Date().toISOString().split('T')[0]}.xls`;
    link.setAttribute('download', downloadFileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Ultra-Reliable Isolated Iframe Print Method
  const handlePrint = () => {
    const existingIframe = document.getElementById('print-statement-isolated-iframe');
    if (existingIframe) {
      existingIframe.remove();
    }

    const iframe = document.createElement('iframe');
    iframe.id = 'print-statement-isolated-iframe';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0px';
    iframe.style.height = '0px';
    iframe.style.border = 'none';
    iframe.style.zIndex = '-9999';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      window.print();
      return;
    }

    const now = new Date();
    const currentDateFormatted = `${now.toLocaleDateString('en-GB')} • ${now.toLocaleTimeString('ar-IQ-u-nu-latn', {
      hour: '2-digit',
      minute: '2-digit'
    })}`;

    const isGeneralMode = statementViewMode === 'GENERAL_WITHDRAWALS';
    const isReferralMode = statementViewMode === 'REFERRAL_COMMISSIONS';
    const isCustomersMode = statementViewMode === 'PORTFOLIO_CUSTOMERS';
    const isRemainingDebtMode =
      !isGeneralMode && !isReferralMode && !isCustomersMode && isRemainingDebtFilter;

    const reportTitle = isGeneralMode
      ? 'كشف الحركات العامة والمسحوبات'
      : isReferralMode
      ? 'كشف أرباح وعمولات الإحالة'
      : isCustomersMode
      ? 'كشف زبائن المحفظة والمبيعات'
      : isRemainingDebtMode
      ? remainingDebtPerspective === 'INVESTOR'
        ? 'كشف الديون المتبقية للمستثمر لدى الزبائن'
        : 'كشف الديون المتبقية للشركة لدى الزبائن'
      : getDetailedLedgerTitleForMode(detailedShareViewMode);

    const reportMetaCount = isGeneralMode
      ? { label: 'عدد الحركات', value: String(generalWithdrawalRows.length) }
      : isReferralMode
      ? { label: 'عدد العمولات', value: String(referralCommissionRows.length) }
      : isCustomersMode
      ? { label: 'عدد الزبائن', value: String(portfolioCustomers.length) }
      : isRemainingDebtMode
      ? { label: 'عدد الزبائن', value: String(activeRemainingDebts.totals.borrowersCount) }
      : { label: 'عدد القيود', value: String(filteredTransactions.length) };

    const totalPortfolioContractsCount = portfolioCustomers.reduce((sum, c) => sum + c.contractsCount, 0);

    const kpisHtml = isGeneralMode
      ? generateReportKpisHtml([
          { title: 'عدد حركات السحب', value: String(generalWithdrawalRows.length), color: 'blue' },
          { title: 'إجمالي المبالغ المسحوبة', value: `${formatIQD(totalGeneralWithdrawnInView)} د.ع`, color: 'amber' },
          { title: 'إجمالي الإيداعات بالفترة', value: `${formatIQD(periodDeposits)} د.ع`, color: 'emerald' },
          { title: 'صافي تدفق الفترة', value: `${formatIQD(netPeriodFlow)} د.ع`, color: 'purple' }
        ])
      : isReferralMode
      ? generateReportKpisHtml([
          { title: 'عدد قيود العمولة', value: String(referralCommissionRows.length), color: 'blue' },
          { title: 'أرباح المحفظة المباشرة', value: `${formatIQD(periodInvestorProfits)} د.ع`, color: 'slate' },
          { title: 'عمولات الإحالة المكتسبة', value: `${formatIQD(totalReferralCommissionsInView)} د.ع`, color: 'purple' },
          { title: 'إجمالي العائد الموحد', value: `${formatIQD(periodInvestorProfits + totalReferralCommissionsInView)} د.ع`, color: 'emerald' }
        ])
      : isCustomersMode
      ? generateReportKpisHtml([
          { title: 'إجمالي عدد الزبائن', value: `${portfolioCustomers.length} زبون`, color: 'blue' },
          { title: 'إجمالي عدد العقود', value: `${totalPortfolioContractsCount} عقد`, color: 'slate' },
          { title: 'إجمالي مبيعات المحفظة', value: `${formatIQD(totalPortfolioCustomersAmount)} د.ع`, color: 'emerald' },
          {
            title: 'متوسط الشراء لكل زبون',
            value: `${formatIQD(portfolioCustomers.length > 0 ? Math.round(totalPortfolioCustomersAmount / portfolioCustomers.length) : 0)} د.ع`,
            color: 'purple'
          }
        ])
      : isRemainingDebtMode
      ? generateReportKpisHtml(buildRemainingDebtsReportKpis(activeRemainingDebts, remainingDebtPerspective))
      : generateReportKpisHtml(
          buildDetailedLedgerReportKpis(periodSummary, filteredTransactions.length, detailedShareViewMode)
        );

    const tableContentHtml = isGeneralMode
      ? `
        <table class="ledger-table">
          <thead>
            <tr>
              <th class="text-center" style="width: 34px;">ت</th>
              <th>اسم المستثمر</th>
              <th class="text-center">الرصيد السابق</th>
              <th class="text-center">المبلغ المسحوب</th>
              <th class="text-center">الرصيد المتبقي</th>
              <th class="text-center">التاريخ</th>
              <th>البيان</th>
              <th class="text-center">الملاحظات</th>
            </tr>
          </thead>
          <tbody>
            ${
              generalWithdrawalRows.length > 0
                ? generalWithdrawalRows
                    .map(
                      (r, idx) => `
                <tr>
                  <td class="text-center nowrap" style="color: #64748b; font-weight: bold;">${idx + 1}</td>
                  <td class="nowrap" style="font-weight: bold; color: #0f172a;">${escapeReportHtml(r.investorName)}</td>
                  <td class="amount-cell" style="color: #475569;">${formatIQD(r.previousBalance)} د.ع</td>
                  <td class="amount-cell" style="color: #dc2626;">-${formatIQD(r.withdrawnAmount)} د.ع</td>
                  <td class="amount-cell" style="color: #059669;">${formatIQD(r.remainingBalance)} د.ع</td>
                  <td class="mono-cell">${escapeReportHtml(r.date)}</td>
                  <td style="color: #334155; line-height: 1.45;">${escapeReportHtml(r.description)}</td>
                  <td class="text-center nowrap" style="color: #64748b; font-size: 8.5pt;">${escapeReportHtml(r.notes)}</td>
                </tr>
              `
                    )
                    .join('')
                : `<tr><td colspan="8" style="text-align: center; padding: 20px; color: #64748b;">لا توجد حركات مسحوبات أو خصومات مسجلة خلال الفترة المحددة</td></tr>`
            }
          </tbody>
        </table>
      `
      : isReferralMode
      ? `
        <table class="ledger-table">
          <thead>
            <tr>
              <th class="text-center" style="width: 34px;">ت</th>
              <th class="text-center">التاريخ</th>
              <th class="text-center">رقم السند</th>
              <th>المستثمر المحال</th>
              <th>الزبون / العقد</th>
              <th>البيان المحاسبي</th>
              <th class="text-center">عمولة الإحالة (د.ع)</th>
            </tr>
          </thead>
          <tbody>
            ${
              referralCommissionRows.length > 0
                ? referralCommissionRows
                    .map(
                      (tx, idx) => `
                <tr>
                  <td class="text-center nowrap" style="color: #64748b; font-weight: bold;">${idx + 1}</td>
                  <td class="mono-cell">${escapeReportHtml(tx.date)}</td>
                  <td class="mono-cell" style="font-weight: bold; color: #0f172a;">${escapeReportHtml(resolveTransactionVoucherNo(tx, allTransactions, store?.numberingResetEpoch))}</td>
                  <td class="nowrap" style="font-weight: bold; color: #7c3aed;">${escapeReportHtml(tx.investorName || 'مستثمر محال')}</td>
                  <td class="nowrap" style="color: #334155;">${escapeReportHtml(tx.borrowerName || 'عقد تقسيط')}</td>
                  <td style="color: #475569; line-height: 1.45;">${escapeReportHtml(tx.description)}</td>
                  <td class="amount-cell" style="color: #7c3aed;">+${formatIQD(tx.amountIQD)} د.ع</td>
                </tr>
              `
                    )
                    .join('')
                : `<tr><td colspan="7" style="text-align: center; padding: 20px; color: #64748b;">لا توجد أي عمولات إحالة مسجلة خلال الفترة الزمنية المحددة</td></tr>`
            }
          </tbody>
        </table>
      `
      : isCustomersMode
      ? `
        <table class="ledger-table">
          <thead>
            <tr>
              <th class="text-center" style="width: 36px;">ت</th>
              <th>اسم الزبون</th>
              <th>المواد الممولة</th>
              <th class="text-center">عدد العقود</th>
              <th class="text-center">إجمالي المبلغ (د.ع)</th>
            </tr>
          </thead>
          <tbody>
            ${
              portfolioCustomers.length > 0
                ? portfolioCustomers
                    .map(
                      (c, idx) => `
                <tr>
                  <td class="text-center nowrap" style="color: #64748b; font-weight: bold;">${idx + 1}</td>
                  <td class="nowrap" style="font-weight: bold; color: #0f172a;">${escapeReportHtml(c.borrowerName)}</td>
                  <td style="color: #334155; line-height: 1.45;">${escapeReportHtml(c.itemsSummary || '—')}</td>
                  <td class="text-center nowrap" style="font-weight: bold; color: #475569;">${c.contractsCount} عقد</td>
                  <td class="amount-cell" style="color: #059669;">${formatIQD(c.totalAmount)} د.ع</td>
                </tr>
              `
                    )
                    .join('')
                : `<tr><td colspan="5" style="text-align: center; padding: 25px; color: #64748b;">لا يوجد زبائن مسجلين قاموا بالشراء من محفظة هذا المستثمر خلال الفترة المحددة</td></tr>`
            }
          </tbody>
          <tfoot>
            <tr style="background-color: #f1f5f9; font-weight: bold; border-top: 2px solid #94a3b8;">
              <td colspan="3" style="padding: 9px 10px; text-align: right; color: #0f172a;">
                الإجمالي الكلي لمبيعات محفظة المستثمر (${portfolioCustomers.length} زبون)
              </td>
              <td class="text-center nowrap" style="padding: 9px 10px; color: #0f172a;">
                ${totalPortfolioContractsCount} عقد
              </td>
              <td class="amount-cell" style="padding: 9px 10px; font-size: 10.5pt; color: #059669;">
                ${formatIQD(totalPortfolioCustomersAmount)} د.ع
              </td>
            </tr>
          </tfoot>
        </table>
      `
      : isRemainingDebtMode
      ? buildRemainingDebtsPrintTableHtml(activeRemainingDebts, remainingDebtPerspective)
      : buildDetailedLedgerPrintTableHtml(filteredTransactions, {
          allTransactions,
          contracts: effectiveContracts,
          effectiveWallet,
          numberingResetEpoch: store?.numberingResetEpoch,
          shareViewMode: detailedShareViewMode
        });

    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="utf-8">
        <title>${escapeReportHtml(reportTitle)} - ${escapeReportHtml(ownerName)}</title>
        <style>
          ${generateReportPrintStyles({ orientation: 'landscape' })}
          .sheet-container {
            width: 100%;
          }
          table.ledger-table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 8px;
            font-size: 9pt;
          }
          table.ledger-table thead {
            display: table-header-group;
          }
          table.ledger-table tr {
            page-break-inside: avoid;
            break-inside: avoid;
          }
          table.ledger-table th {
            background-color: #1e293b;
            color: #ffffff;
            font-size: 9pt;
            font-weight: 700;
            padding: 7px 6px;
            text-align: right;
            border: 1px solid #1e293b;
            white-space: nowrap;
          }
          table.ledger-table td {
            padding: 6px 6px;
            border: 1px solid #e2e8f0;
            vertical-align: middle;
          }
          table.ledger-table tbody tr:nth-child(even) {
            background-color: #f8fafc;
          }
          .amount-cell {
            font-family: 'Courier New', Courier, monospace;
            font-weight: 700;
            text-align: center;
            direction: ltr;
            white-space: nowrap;
          }
          .debt-amount-cell {
            font-family: 'Courier New', Courier, monospace;
            font-weight: 700;
            text-align: center;
            direction: rtl;
            white-space: nowrap;
          }
          .mono-cell {
            font-family: 'Courier New', Courier, monospace;
            text-align: center;
            direction: ltr;
            white-space: nowrap;
          }
          .grand-total-box {
            margin-top: 12px;
            padding: 9px 14px;
            border-radius: 6px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 10pt;
            font-weight: 800;
            page-break-inside: avoid;
          }
          .report-footer {
            justify-content: space-around;
            margin-top: ${isRemainingDebtMode ? '14px' : '26px'};
            padding-top: ${isRemainingDebtMode ? '10px' : '14px'};
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .sig-box {
            width: 220px;
            font-weight: 700;
            color: #0f172a;
          }
          .sig-line {
            margin-top: ${isRemainingDebtMode ? '28px' : '42px'};
            border-bottom: 1px dotted #64748b;
          }
          ${
            isRemainingDebtMode
              ? `
          .report-header {
            padding-bottom: 8px;
            margin-bottom: 10px;
          }
          .kpi-grid {
            margin-bottom: 10px;
            gap: 8px;
          }
          .kpi-card {
            padding: 7px 8px;
          }
          table.remaining-debts-table {
            margin-top: 4px;
            margin-bottom: 8px;
            font-size: 8.6pt;
          }
          table.remaining-debts-table th {
            padding: 5.5px 6px;
            font-size: 8.6pt;
          }
          table.remaining-debts-table td {
            padding: 4.5px 6px;
            line-height: 1.3;
          }
          `
              : ''
          }
        </style>
      </head>
      <body>
        <div class="sheet-container">
          ${generateReportPrintHeaderHtml({
            title: reportTitle,
            subtitle: isRemainingDebtMode
              ? `المستثمر: ${ownerName} • كافة العقود القائمة (الأرصدة المتبقية الحالية)`
              : `المستثمر: ${ownerName} • الفترة: من ${startDate || 'البداية'} إلى ${endDate || 'اليوم'}`,
            profile,
            metaItems: [
              { label: 'تاريخ الطباعة', value: currentDateFormatted },
              reportMetaCount
            ]
          })}

          ${kpisHtml}

          ${
            isReferralMode && referredInvestorsList.length > 0
              ? `
            <div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 10px; margin-bottom: 10px; font-size: 8.5pt; color: #475569;">
              <strong>المستثمرون المحالون في الشبكة: </strong>
              ${referredInvestorsList.map((r) => `${escapeReportHtml(r.name)} (${r.contract?.referrerSharePercent || 0}% عمولة)`).join(' • ')}
            </div>
          `
              : ''
          }

          <!-- Rendered Table (General Withdrawals, Referral Commissions, Portfolio Customers, or Detailed Ledger) -->
          ${tableContentHtml}

          <!-- Grand Total Box -->
          ${
            isGeneralMode
              ? `
            <div class="grand-total-box" style="background-color: #f8fafc; border: 1px solid #cbd5e1;">
              <span>إجمالي المبالغ المسحوبة:</span>
              <span class="amount-cell" style="font-size: 11.5pt; color: #b91c1c;">
                -${formatIQD(totalGeneralWithdrawnInView)} د.ع
              </span>
            </div>
          `
              : isReferralMode
              ? `
            <div class="grand-total-box" style="background-color: #f5f3ff; border: 1px solid #ddd6fe;">
              <span style="color: #6d28d9;">إجمالي عمولات الإحالة المستلمة:</span>
              <span class="amount-cell" style="font-size: 11.5pt; color: #7c3aed;">
                +${formatIQD(totalReferralCommissionsInView)} د.ع
              </span>
            </div>
          `
              : ''
          }

          ${generateReportPrintFooterHtml({
            profile,
            signatures: [
              'توقيع المحاسب المالي',
              'الادارة : احمد اياد ابراهيم'
            ]
          })}
        </div>
      </body>
      </html>
    `);
    doc.close();

    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    }, 400);
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-3 md:p-5 animate-in fade-in duration-200"
    >
      <div
        className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-[97vw] 2xl:max-w-[1750px] max-h-[94vh] flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3 sm:px-5 sm:py-3.5 bg-slate-950 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center font-bold shrink-0 ${
                isAllInvestors
                  ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                  : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
              }`}
            >
              {isAllInvestors ? <Users className="w-6 h-6" /> : <Wallet className="w-6 h-6" />}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-white text-lg tracking-tight">
                  كشف حساب: <span className="text-emerald-400">{ownerName}</span>
                </h3>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  {statementViewMode === 'GENERAL_WITHDRAWALS'
                    ? 'كشف الحركات والمسحوبات العامة'
                    : statementViewMode === 'REFERRAL_COMMISSIONS'
                    ? 'كشف أرباح وعمولات الإحالة'
                    : statementViewMode === 'PORTFOLIO_CUSTOMERS'
                    ? 'زبائن المحفظة والمبيعات'
                    : 'كشف تفصيلي أصولي'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                <span>
                  السيولة المتاحة:{' '}
                  <strong className="text-emerald-400 font-mono">
                    {formatIQD(isAllInvestors ? walletsList.reduce((s, w) => s + w.balance, 0) : effectiveWallet?.balance || 0)} د.ع
                  </strong>
                </span>
                <span>•</span>
                <span>
                  رأس المال الكلي:{' '}
                  <strong className="text-amber-400 font-mono">
                    {formatIQD(isAllInvestors ? investorsList.reduce((s, i) => s + i.totalCapitalDeposited, 0) : effectiveInvestor?.totalCapitalDeposited || 0)} د.ع
                  </strong>
                </span>
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            {/* Investor Selector in Header */}
            {investorsList.length > 0 && (
              <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs">
                <Users className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={selectedInvestorId}
                  onChange={(e) => setSelectedInvestorId(e.target.value)}
                  className="bg-transparent text-white font-bold outline-none cursor-pointer text-xs"
                >
                  <option value="ALL">جميع المستثمرين ({investorsList.length})</option>
                  {investorsList.map((inv) => (
                    <option key={inv.id} value={inv.id} className="bg-slate-900 text-white">
                      {inv.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              onClick={handleExportExcel}
              className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center gap-2 border border-slate-700 transition-all active:scale-95"
              title="تصدير كشف الحساب إلى ملف Excel"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>تصدير Excel</span>
            </button>

            <button
              onClick={handlePrint}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-emerald-600/20 transition-all active:scale-95"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة الكشف</span>
            </button>

            <button
              onClick={onClose}
              className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Statement Mode Switcher Tabs */}
        <div className="shrink-0 px-4 py-2 bg-slate-950 flex items-center gap-2 border-b border-slate-800/80 overflow-x-auto">
          <button
            onClick={() => setStatementViewMode('GENERAL_WITHDRAWALS')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
              statementViewMode === 'GENERAL_WITHDRAWALS'
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
            }`}
          >
            <TableIcon className="w-4 h-4" />
            <span>كشف الحركات العامة والمسحوبات (الرصيد السابق - المسحوب - المتبقي)</span>
          </button>

          <button
            onClick={() => setStatementViewMode('REFERRAL_COMMISSIONS')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
              statementViewMode === 'REFERRAL_COMMISSIONS'
                ? 'bg-purple-600 text-white shadow-md shadow-purple-600/20'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
            }`}
          >
            <Coins className="w-4 h-4 text-purple-400" />
            <span>أرباح وعمولات الإحالة ({referralCommissionRows.length})</span>
          </button>

          <button
            onClick={() => setStatementViewMode('DETAILED_LEDGER')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
              statementViewMode === 'DETAILED_LEDGER'
                ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
            }`}
          >
            <ListFilter className="w-4 h-4" />
            <span>الكشف المالي التفصيلي (كافة القيود)</span>
          </button>

          <button
            onClick={() => setStatementViewMode('PORTFOLIO_CUSTOMERS')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
              statementViewMode === 'PORTFOLIO_CUSTOMERS'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
            }`}
          >
            <Users className="w-4 h-4 text-blue-400" />
            <span>زبائن المحفظة والمبيعات ({portfolioCustomers.length})</span>
          </button>
        </div>

        {/* Date Range Selector & Period Controls */}
        <div className="shrink-0 px-4 py-2.5 bg-slate-950/80 border-b border-slate-800 space-y-2">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-300 font-bold">
              <Calendar className="w-4 h-4 text-emerald-400" />
              <span>تحديد الفترة الزمنية للكشف:</span>
            </div>

            {/* Quick Presets */}
            <div className="flex items-center gap-1.5 overflow-x-auto text-[11px] pb-1 md:pb-0">
              <button
                onClick={() => handleSetPreset('ALL')}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors whitespace-nowrap"
              >
                كامل الفترة (الكل)
              </button>
              <button
                onClick={() => handleSetPreset('THIS_MONTH')}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors whitespace-nowrap"
              >
                الشهر الحالي
              </button>
              <button
                onClick={() => handleSetPreset('LAST_3_MONTHS')}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors whitespace-nowrap"
              >
                آخر 3 أشهر
              </button>
              <button
                onClick={() => handleSetPreset('H1_2026')}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors whitespace-nowrap"
              >
                النصف الأول 2026
              </button>
              <button
                onClick={() => handleSetPreset('THIS_YEAR')}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors whitespace-nowrap"
              >
                السنة الحالية (2026)
              </button>
            </div>
          </div>

          {/* Date Pickers & Search Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 text-xs">
            <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2">
              <span className="text-slate-400 shrink-0 font-medium">من تاريخ:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-transparent text-white w-full outline-none text-xs font-mono"
              />
            </div>

            <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2">
              <span className="text-slate-400 shrink-0 font-medium">إلى تاريخ:</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="bg-transparent text-white w-full outline-none text-xs font-mono"
              />
            </div>

            <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 sm:col-span-2">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                placeholder={
                  statementViewMode === 'PORTFOLIO_CUSTOMERS' || isRemainingDebtFilter
                    ? 'بحث باسم الزبون، المادة، أو رقم العقد...'
                    : 'بحث باسم المستثمر، رقم السند، أو البيان...'
                }
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-transparent text-white placeholder-slate-500 w-full outline-none text-xs"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="text-slate-400 hover:text-white text-xs"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Period Summary Stats Cards (Portfolio Customers mode only) */}
        {statementViewMode === 'PORTFOLIO_CUSTOMERS' && (
          <div className="shrink-0 px-4 py-3 bg-slate-950/40 border-b border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800/80 flex items-center justify-between">
              <div>
                <span className="text-slate-400 text-[10px] block font-semibold">إجمالي عدد الزبائن بالمحفظة:</span>
                <span className="text-base font-black text-white font-mono">{portfolioCustomers.length} زبون</span>
              </div>
              <Users className="w-5 h-5 text-blue-400" />
            </div>

            <div className="p-3 rounded-2xl bg-blue-950/20 border border-blue-500/30 flex items-center justify-between">
              <div>
                <span className="text-blue-300 text-[10px] block font-semibold">إجمالي مبيعات المحفظة:</span>
                <span className="text-base font-black text-blue-400 font-mono">{formatIQD(totalPortfolioCustomersAmount)} د.ع</span>
              </div>
              <TrendingUp className="w-5 h-5 text-blue-400" />
            </div>

            <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800/80 flex items-center justify-between">
              <div>
                <span className="text-slate-400 text-[10px] block font-semibold">متوسط قيمة الشراء للزبون:</span>
                <span className="text-base font-black text-emerald-400 font-mono">
                  {formatIQD(portfolioCustomers.length > 0 ? Math.round(totalPortfolioCustomersAmount / portfolioCustomers.length) : 0)} د.ع
                </span>
              </div>
              <Boxes className="w-5 h-5 text-emerald-400" />
            </div>
          </div>
        )}

        {/* Filter Tx Types in Detailed Mode */}
        {statementViewMode === 'DETAILED_LEDGER' && (
          <div className="shrink-0 px-4 py-2.5 bg-slate-900 border-b border-slate-800/80 flex flex-col gap-2 text-xs">
            {/* Row 1: Filter Buttons */}
            <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 max-w-full">
              <span className="text-slate-400 font-semibold shrink-0 ml-1 whitespace-nowrap">تصفية القيود:</span>
              <button
                onClick={() => setTxTypeFilter('ALL')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap ${
                  txTypeFilter === 'ALL'
                    ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                    : 'bg-slate-950 text-slate-400 hover:text-slate-200'
                }`}
              >
                جميع الحركات ({allDetailedTransactionsCount})
              </button>
              <button
                onClick={() => setTxTypeFilter('DEPOSIT')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap ${
                  txTypeFilter === 'DEPOSIT'
                    ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                    : 'bg-slate-950 text-slate-400 hover:text-slate-200'
                }`}
              >
                إيداعات رأس المال
              </button>
              <button
                onClick={() => setTxTypeFilter('WITHDRAWAL')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap ${
                  txTypeFilter === 'WITHDRAWAL'
                    ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                    : 'bg-slate-950 text-slate-400 hover:text-slate-200'
                }`}
              >
                مسحوبات وأرباح
              </button>
              <button
                onClick={() => setTxTypeFilter('PURCHASE_INVENTORY')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap ${
                  txTypeFilter === 'PURCHASE_INVENTORY'
                    ? 'bg-slate-700 text-white shadow-md'
                    : 'bg-slate-950 text-slate-400 hover:text-slate-200'
                }`}
              >
                شراء مواد
              </button>
              <button
                onClick={() => setTxTypeFilter('ISSUE_INSTALLMENT')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap ${
                  txTypeFilter === 'ISSUE_INSTALLMENT'
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                    : 'bg-slate-950 text-slate-400 hover:text-slate-200'
                }`}
              >
                تمويل زبائن وعقود
              </button>
              <button
                onClick={() => setTxTypeFilter('PAYMENT_RECEIVED')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap ${
                  txTypeFilter === 'PAYMENT_RECEIVED'
                    ? 'bg-purple-500 text-white shadow-md shadow-purple-500/20'
                    : 'bg-slate-950 text-slate-400 hover:text-slate-200'
                }`}
              >
                تحصيل أقساط
              </button>
              <button
                onClick={() => setTxTypeFilter('REFERRAL_COMMISSION')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap ${
                  txTypeFilter === 'REFERRAL_COMMISSION'
                    ? 'bg-purple-600 text-white shadow-md shadow-purple-600/20'
                    : 'bg-slate-950 text-slate-400 hover:text-slate-200'
                }`}
              >
                عمولات الإحالة
              </button>
              <button
                onClick={() => setTxTypeFilter('REMAINING_DEBT_INVESTOR')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap ${
                  txTypeFilter === 'REMAINING_DEBT_INVESTOR'
                    ? 'bg-teal-500 text-slate-950 shadow-md shadow-teal-500/20'
                    : 'bg-slate-950 text-teal-400/90 hover:text-teal-300 border border-teal-500/25'
                }`}
              >
                الديون المتبقية له
              </button>
              <button
                onClick={() => setTxTypeFilter('REMAINING_DEBT_COMPANY')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap ${
                  txTypeFilter === 'REMAINING_DEBT_COMPANY'
                    ? 'bg-indigo-500 text-white shadow-md shadow-indigo-500/20'
                    : 'bg-slate-950 text-indigo-400/90 hover:text-indigo-300 border border-indigo-500/25'
                }`}
              >
                الديون المتبقية للشركة
              </button>
            </div>

            {/* Row 2: Share View Mode (Right) + Sorting & Page Size (Left) */}
            <div className="flex items-center justify-between gap-2.5 flex-wrap pt-1 border-t border-slate-800/60">
              {/* 3-Mode Share Perspective Switcher (for the 7 transaction filter tabs only) */}
              {!isRemainingDebtFilter ? (
                <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-xl p-1 text-[11px] whitespace-nowrap">
                  <span className="text-slate-400 font-semibold px-1.5 whitespace-nowrap">عرض الحصص:</span>
                  <button
                    onClick={() => setDetailedShareViewMode('BOTH_SEPARATED')}
                    className={`px-2.5 py-1 rounded-lg font-bold transition-all whitespace-nowrap ${
                      detailedShareViewMode === 'BOTH_SEPARATED'
                        ? 'bg-emerald-500 text-slate-950 shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    الكل منفصل
                  </button>
                  <button
                    onClick={() => setDetailedShareViewMode('INVESTOR_ONLY')}
                    className={`px-2.5 py-1 rounded-lg font-bold transition-all whitespace-nowrap ${
                      detailedShareViewMode === 'INVESTOR_ONLY'
                        ? 'bg-teal-500 text-slate-950 shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    حصة المستثمر فقط
                  </button>
                  <button
                    onClick={() => setDetailedShareViewMode('COMPANY_ONLY')}
                    className={`px-2.5 py-1 rounded-lg font-bold transition-all whitespace-nowrap ${
                      detailedShareViewMode === 'COMPANY_ONLY'
                        ? 'bg-indigo-500 text-white shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    حصة الشركة فقط
                  </button>
                </div>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2.5 flex-wrap">
              {/* Sorting Dropdown */}
              <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 whitespace-nowrap">
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="text-slate-400 font-semibold whitespace-nowrap">الترتيب:</span>
                <select
                  value={detailedLedgerSortMode}
                  onChange={(e) => setDetailedLedgerSortMode(e.target.value as DetailedLedgerSortMode)}
                  className="bg-transparent text-white font-bold outline-none cursor-pointer text-xs"
                >
                  <option value="CHRONO_ASC" className="bg-slate-900 text-white">
                    تتابع التسجيل الطبيعي (إيداع ← شراء ← تمويل ← سداد)
                  </option>
                  <option value="CHRONO_DESC" className="bg-slate-900 text-white">
                    من الأحدث للأقدم (تاريخ تنازلي)
                  </option>
                  <option value="AMOUNT_DESC" className="bg-slate-900 text-white">
                    من الأكبر للأصغر (حسب المبلغ)
                  </option>
                  <option value="AMOUNT_ASC" className="bg-slate-900 text-white">
                    من الأصغر للأكبر (حسب المبلغ)
                  </option>
                  <option value="ALPHA_ASC" className="bg-slate-900 text-white">
                    من أ إلى ي (أبجدياً)
                  </option>
                  <option value="ALPHA_DESC" className="bg-slate-900 text-white">
                    من ي إلى أ (أبجدياً)
                  </option>
                </select>
              </div>

              {/* Page Size Selector */}
              <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-xl p-1 text-[11px] whitespace-nowrap">
                <span className="text-slate-400 font-semibold px-1.5 whitespace-nowrap">عرض:</span>
                {[50, 100, 200].map((size) => (
                  <button
                    key={size}
                    onClick={() => setPageSize(size)}
                    className={`px-2 py-0.5 rounded-lg font-bold transition-all whitespace-nowrap ${
                      pageSize === size
                        ? 'bg-emerald-500 text-slate-950 shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {size}
                  </button>
                ))}
              </div>
              </div>
            </div>
          </div>
        )}

        {/* Content Body */}
        <div id="printable-investor-statement" className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-2.5">
          {/* VIEW MODE 1: General Withdrawals Statement */}
          {statementViewMode === 'GENERAL_WITHDRAWALS' ? (
            <div>
              {generalWithdrawalRows.length === 0 ? (
                <div className="text-center py-16 text-slate-500 space-y-3">
                  <Receipt className="w-12 h-12 mx-auto text-slate-600 stroke-[1.5]" />
                  <p className="text-xs">لا توجد حركات مسحوبات أو خصومات مسجلة خلال الفترة المحددة</p>
                  <button
                    onClick={() => handleSetPreset('ALL')}
                    className="px-3.5 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold hover:bg-slate-700 transition-colors inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>إلغاء قيود الفترة وعرض كافة الحركات</span>
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-slate-950 text-slate-400 text-[11px] font-semibold border-b border-slate-800">
                      <tr>
                        <th className="py-3 px-3.5">ت</th>
                        <th className="py-3 px-3.5">اسم المستثمر</th>
                        <th className="py-3 px-3.5 text-center">الرصيد السابق</th>
                        <th className="py-3 px-3.5 text-center">المبلغ المسحوب</th>
                        <th className="py-3 px-3.5 text-center">الرصيد المتبقي</th>
                        <th className="py-3 px-3.5 text-center">التاريخ</th>
                        <th className="py-3 px-3.5">البيان</th>
                        <th className="py-3 px-3.5">الملاحظات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {generalWithdrawalRows.map((row, idx) => (
                        <tr key={row.id} className="hover:bg-slate-950/60 transition-colors">
                          <td className="py-3.5 px-3.5 font-bold text-slate-500">{idx + 1}</td>
                          <td className="py-3.5 px-3.5">
                            <span className="font-bold text-white">{row.investorName}</span>
                          </td>
                          <td className="py-3.5 px-3.5 text-center">
                            <span className="font-mono text-slate-300 font-bold">{formatIQD(row.previousBalance)} د.ع</span>
                          </td>
                          <td className="py-3.5 px-3.5 text-center">
                            <span className="font-mono text-amber-400 font-black bg-amber-500/10 px-2.5 py-1 rounded-lg border border-amber-500/20 inline-block">
                              -{formatIQD(row.withdrawnAmount)} د.ع
                            </span>
                          </td>
                          <td className="py-3.5 px-3.5 text-center">
                            <span className="font-mono text-emerald-400 font-bold">{formatIQD(row.remainingBalance)} د.ع</span>
                          </td>
                          <td className="py-3.5 px-3.5 text-center font-mono text-slate-400">
                            {row.date}
                          </td>
                          <td className="py-3.5 px-3.5">
                            <div className="space-y-0.5">
                              <span className="text-slate-200 font-medium block">{row.description}</span>
                              <span className="text-[10px] text-slate-500">
                                {row.isPurchase ? 'شراء بضاعة للمخزن' : row.isProfitDist ? 'سحب أرباح مستثمر' : 'سحب نقدي'}
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-3.5 text-slate-400 text-[11px]">
                            {row.notes}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : statementViewMode === 'REFERRAL_COMMISSIONS' ? (
            /* VIEW MODE 3: Referral Commissions Statement */
            <div className="space-y-4">
              {/* Executive Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between text-slate-400 text-xs">
                    <span>أرباح المحفظة المباشرة</span>
                    <TrendingUp className="w-4 h-4 text-emerald-400" />
                  </div>
                  <p className="text-lg font-black text-emerald-400 font-mono">
                    {formatIQD(periodInvestorProfits)} <span className="text-xs text-slate-400 font-normal">د.ع</span>
                  </p>
                  <p className="text-[10.5px] text-slate-400">
                    حصة الأرباح من عقود رأس المال المودع
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-purple-950/20 border border-purple-500/30 space-y-1">
                  <div className="flex items-center justify-between text-purple-300 text-xs font-semibold">
                    <span>عمولات الإحالة المكتسبة</span>
                    <Coins className="w-4 h-4 text-purple-400" />
                  </div>
                  <p className="text-lg font-black text-purple-400 font-mono">
                    +{formatIQD(totalReferralCommissionsInView)} <span className="text-xs text-purple-300 font-normal">د.ع</span>
                  </p>
                  <p className="text-[10.5px] text-purple-300/80">
                    مستقطعة من حصة أرباح الشركة
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-gradient-to-br from-purple-950/40 via-slate-900 to-emerald-950/40 border border-purple-500/40 space-y-1">
                  <div className="flex items-center justify-between text-xs text-slate-300 font-bold">
                    <span>إجمالي العائد المالي الموحد</span>
                    <Award className="w-4 h-4 text-amber-400" />
                  </div>
                  <p className="text-xl font-black text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-emerald-400 font-mono">
                    {formatIQD(periodInvestorProfits + totalReferralCommissionsInView)} <span className="text-xs text-slate-400 font-normal">د.ع</span>
                  </p>
                  <p className="text-[10.5px] text-emerald-400 font-semibold">
                    صافي الأرباح المباشرة + عمولات الإحالة
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between text-slate-400 text-xs">
                    <span>شبكة المستثمرين المحالين</span>
                    <Share2 className="w-4 h-4 text-blue-400" />
                  </div>
                  <p className="text-lg font-black text-blue-400 font-mono">
                    {referredInvestorsList.length} <span className="text-xs text-slate-400 font-normal">مستثمر</span>
                  </p>
                  <p className="text-[10.5px] text-slate-400">
                    استقطبوا رؤوس أموال ضمن الشركة
                  </p>
                </div>
              </div>

              {/* Referred Investors Network Pill Box */}
              {referredInvestorsList.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
                    <Users className="w-4 h-4 text-purple-400" />
                    <span>المستثمرون التابعون لشبكة الإحالة:</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {referredInvestorsList.map((refInv) => (
                      <div
                        key={refInv.id}
                        className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-xs"
                      >
                        <span className="font-bold text-white">{refInv.name}</span>
                        <span className="text-purple-300 font-mono font-bold bg-purple-500/20 px-1.5 py-0.5 rounded text-[10px]">
                          عمولة: {refInv.contract?.referrerSharePercent || 0}%
                        </span>
                        <span className="text-slate-400 font-mono text-[10.5px]">
                          ({formatIQD(refInv.totalCapitalDeposited)} د.ع رأس مال)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Table of Referral Commission Transactions */}
              {referralCommissionRows.length === 0 ? (
                <div className="text-center py-16 text-slate-500 space-y-3 bg-slate-950/40 rounded-2xl border border-slate-800">
                  <Coins className="w-12 h-12 mx-auto text-purple-500/40 stroke-[1.5]" />
                  <p className="text-xs">لا توجد عمولات إحالة مسجلة أو مدفوعة خلال الفترة الزمنية المحددة</p>
                  <p className="text-[11px] text-slate-500">
                    يتم صرف وإيداع عمولة الإحالة آلياً في محفظة المحيل مع كل قسط يتم تحصيله من عقود المستثمر المحال
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-slate-950 text-slate-400 text-[11px] font-semibold border-b border-slate-800">
                      <tr>
                        <th className="py-3 px-3.5 text-center w-10">ت</th>
                        <th className="py-3 px-3.5 text-center">التاريخ</th>
                        <th className="py-3 px-3.5 text-center">رقم السند</th>
                        <th className="py-3 px-3.5">المستثمر المحال</th>
                        <th className="py-3 px-3.5">الزبون / العقد</th>
                        <th className="py-3 px-3.5">البيان المحاسبي</th>
                        <th className="py-3 px-3.5 text-center">المحفظة المستلمة</th>
                        <th className="py-3 px-3.5 text-center">عمولة الإحالة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {referralCommissionRows.map((tx, idx) => (
                        <tr key={tx.id} className="hover:bg-slate-900/50 transition-colors">
                          <td className="py-3 px-3.5 text-center font-bold text-slate-500">{idx + 1}</td>
                          <td className="py-3 px-3.5 text-center font-mono text-slate-400">{tx.date}</td>
                          <td className="py-3 px-3.5 text-center font-mono font-bold text-amber-300 whitespace-nowrap">
                            {resolveTransactionVoucherNo(tx, allTransactions, store?.numberingResetEpoch)}
                          </td>
                          <td className="py-3 px-3.5">
                            <span className="font-bold text-purple-400">{tx.investorName || 'مستثمر محال'}</span>
                          </td>
                          <td className="py-3 px-3.5 text-slate-300">
                            {tx.borrowerName || 'عقد تقسيط'}
                          </td>
                          <td className="py-3 px-3.5 text-slate-200">
                            {tx.description}
                          </td>
                          <td className="py-3 px-3.5 text-center text-slate-400 text-[11px]">
                            {tx.toWalletName}
                          </td>
                          <td className="py-3 px-3.5 text-center">
                            <span className="font-mono text-purple-400 font-bold bg-purple-500/10 px-2.5 py-1 rounded-lg border border-purple-500/20 inline-block">
                              +{formatIQD(tx.amountIQD)} د.ع
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : statementViewMode === 'PORTFOLIO_CUSTOMERS' ? (
            /* VIEW MODE 4: Portfolio Customers Statement (زبائن المحفظة والمبيعات) */
            <div className="space-y-3">
              {/* Table Controls / Sorting Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/70 p-3 rounded-2xl border border-slate-800/80">
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-400 font-medium">الفرز والترتيب:</span>
                  <button
                    onClick={() => {
                      if (customerSortBy === 'amount') {
                        setCustomerSortDir(customerSortDir === 'desc' ? 'asc' : 'desc');
                      } else {
                        setCustomerSortBy('amount');
                        setCustomerSortDir('desc');
                      }
                    }}
                    className={`px-3 py-1.5 rounded-xl font-bold transition-all flex items-center gap-1.5 ${
                      customerSortBy === 'amount'
                        ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                        : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    <span>المبلغ</span>
                    {customerSortBy === 'amount' && (
                      <span className="text-[11px]">{customerSortDir === 'desc' ? '↓ (الأعلى)' : '↑ (الأقل)'}</span>
                    )}
                  </button>

                  <button
                    onClick={() => {
                      if (customerSortBy === 'name') {
                        setCustomerSortDir(customerSortDir === 'asc' ? 'desc' : 'asc');
                      } else {
                        setCustomerSortBy('name');
                        setCustomerSortDir('asc');
                      }
                    }}
                    className={`px-3 py-1.5 rounded-xl font-bold transition-all flex items-center gap-1.5 ${
                      customerSortBy === 'name'
                        ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                        : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    <span>اسم الزبون</span>
                    {customerSortBy === 'name' && (
                      <span className="text-[11px]">{customerSortDir === 'asc' ? 'أ ← ي' : 'ي ← أ'}</span>
                    )}
                  </button>
                </div>

                <div className="text-xs text-slate-400">
                  إجمالي عدد الزبائن بالجدول: <strong className="text-white font-mono">{portfolioCustomers.length}</strong>
                </div>
              </div>

              {portfolioCustomers.length === 0 ? (
                <div className="text-center py-16 text-slate-500 space-y-3">
                  <Users className="w-12 h-12 mx-auto text-slate-600 stroke-[1.5]" />
                  <p className="text-xs">لا يوجد زبائن مسجلين قاموا بالشراء من محفظة هذا المستثمر خلال الفترة المحددة</p>
                  <button
                    onClick={() => handleSetPreset('ALL')}
                    className="px-3.5 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold hover:bg-slate-700 transition-colors inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>عرض كافة الفترات</span>
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-slate-800/80">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-slate-950 text-slate-400 text-[11px] font-semibold border-b border-slate-800">
                      <tr>
                        <th className="py-3 px-3.5 w-14 text-center">ت</th>
                        <th
                          onClick={() => {
                            if (customerSortBy === 'name') {
                              setCustomerSortDir(customerSortDir === 'asc' ? 'desc' : 'asc');
                            } else {
                              setCustomerSortBy('name');
                              setCustomerSortDir('asc');
                            }
                          }}
                          className="py-3 px-4 cursor-pointer hover:text-white transition-colors select-none"
                        >
                          <div className="flex items-center gap-1.5">
                            <span>اسم الزبون</span>
                            <span className="text-blue-400 text-xs">
                              {customerSortBy === 'name' ? (customerSortDir === 'asc' ? '↑' : '↓') : '↕'}
                            </span>
                          </div>
                        </th>
                        <th
                          onClick={() => {
                            if (customerSortBy === 'amount') {
                              setCustomerSortDir(customerSortDir === 'desc' ? 'asc' : 'desc');
                            } else {
                              setCustomerSortBy('amount');
                              setCustomerSortDir('desc');
                            }
                          }}
                          className="py-3 px-4 text-left cursor-pointer hover:text-white transition-colors select-none"
                        >
                          <div className="flex items-center justify-end gap-1.5">
                            <span>المبلغ</span>
                            <span className="text-blue-400 text-xs">
                              {customerSortBy === 'amount' ? (customerSortDir === 'desc' ? '↓' : '↑') : '↕'}
                            </span>
                          </div>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 bg-slate-900/40">
                      {portfolioCustomers.map((cust, idx) => (
                        <tr key={cust.borrowerId || `${cust.borrowerName}-${idx}`} className="hover:bg-slate-800/40 transition-colors">
                          <td className="py-3.5 px-3.5 text-center font-bold text-slate-500">{idx + 1}</td>
                          <td className="py-3.5 px-4">
                            <div className="space-y-0.5">
                              <span className="font-bold text-white text-sm block">{cust.borrowerName}</span>
                              <div className="flex items-center gap-2 text-[10.5px] text-slate-400 flex-wrap">
                                <span className="bg-slate-800 text-slate-300 px-2 py-0.5 rounded text-[10px]">
                                  {cust.contractsCount} {cust.contractsCount > 1 ? 'عقود تقسيط' : 'عقد تقسيط'}
                                </span>
                                {cust.itemsSummary && (
                                  <span className="text-slate-400">
                                    المواد: {cust.itemsSummary}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-left">
                            <div className="flex flex-col items-end">
                              <span className="font-mono text-emerald-400 font-black text-sm tracking-tight">
                                {formatIQD(cust.totalAmount)} د.ع
                              </span>
                              <span className="text-[10px] text-slate-500">إجمالي المشتريات بالتقسيط</span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-950 font-bold border-t border-slate-800">
                      <tr>
                        <td colSpan={2} className="py-3.5 px-4 text-white text-xs">
                          الإجمالي الكلي لمبيعات محفظة المستثمر ({portfolioCustomers.length} زبون)
                        </td>
                        <td className="py-3.5 px-4 text-left font-mono text-emerald-400 font-black text-sm">
                          {formatIQD(totalPortfolioCustomersAmount)} د.ع
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          ) : isRemainingDebtFilter ? (
            <RemainingDebtsTable
              result={activeRemainingDebts}
              perspective={remainingDebtPerspective}
              formatIQD={formatIQD}
            />
          ) : (
            <div>
              {filteredTransactions.length === 0 ? (
                <div className="text-center py-16 text-slate-500 space-y-3">
                  <Receipt className="w-12 h-12 mx-auto text-slate-600 stroke-[1.5]" />
                  <p className="text-xs">لا توجد حركات مالية مسجلة خلال الفترة المحددة</p>
                  <button
                    onClick={() => handleSetPreset('ALL')}
                    className="px-3.5 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold hover:bg-slate-700 transition-colors inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>إلغاء قيود الفترة وعرض كافة الحركات</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {paginatedTransactions.map((tx) => {
                    const isIncoming =
                      (effectiveWallet && tx.toWalletId === effectiveWallet.id) ||
                      tx.type === 'DEPOSIT' ||
                      tx.type === 'PAYMENT_RECEIVED' ||
                      tx.type === 'REFERRAL_COMMISSION';
                    const isWithdrawal =
                      tx.type === 'PROFIT_DISTRIBUTION' ||
                      tx.type === 'INVESTOR_WITHDRAWAL' ||
                      tx.type === 'WITHDRAWAL' ||
                      (effectiveWallet && tx.type === 'EXPENSE' && tx.fromWalletId === effectiveWallet.id) ||
                      tx.description?.includes('سحب');
                    const isFinancing = tx.type === 'ISSUE_INSTALLMENT' || tx.description?.includes('تمويل');
                    const shareSplit = resolveTransactionShareSplit(tx, effectiveContracts);
                    const showInvestorAmount = detailedShareViewMode !== 'COMPANY_ONLY';
                    const showCompanyAmount =
                      detailedShareViewMode !== 'INVESTOR_ONLY' && shareSplit.companyAmountIQD > 0;

                    return (
                      <div
                        key={tx.id}
                        className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800/80 hover:border-slate-700 transition-all flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-xs"
                      >
                        {/* Left Info */}
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                              isIncoming
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : isWithdrawal
                                ? 'bg-amber-500/20 text-amber-400'
                                : isFinancing
                                ? 'bg-blue-500/20 text-blue-400'
                                : 'bg-rose-500/20 text-rose-400'
                            }`}
                          >
                            {isIncoming ? (
                              <ArrowDownLeft className="w-4 h-4" />
                            ) : isWithdrawal ? (
                              <ArrowUpRight className="w-4 h-4 text-amber-400" />
                            ) : isFinancing ? (
                              <Boxes className="w-4 h-4 text-blue-400" />
                            ) : (
                              <ArrowUpRight className="w-4 h-4" />
                            )}
                          </div>

                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-bold text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20 whitespace-nowrap">
                                {resolveTransactionVoucherNo(tx, allTransactions, store?.numberingResetEpoch)}
                              </span>
                              <span className="text-[10px] text-slate-400 font-mono whitespace-nowrap">• {tx.date}</span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                                  tx.type === 'DEPOSIT'
                                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                    : tx.type === 'PURCHASE_INVENTORY'
                                    ? 'bg-slate-800 text-slate-300'
                                    : tx.type === 'ISSUE_INSTALLMENT'
                                    ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
                                    : tx.type === 'PAYMENT_RECEIVED'
                                    ? 'bg-purple-500/10 text-purple-400 border border-purple-500/20'
                                    : tx.type === 'REFERRAL_COMMISSION'
                                    ? 'bg-purple-600/20 text-purple-300 border border-purple-500/30'
                                    : isWithdrawal
                                    ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                                    : 'bg-blue-500/10 text-blue-400'
                                }`}
                              >
                                {tx.type === 'DEPOSIT'
                                  ? 'إيداع رأس مال'
                                  : tx.type === 'PURCHASE_INVENTORY'
                                  ? 'شراء مواد بالمخزن'
                                  : tx.type === 'ISSUE_INSTALLMENT'
                                  ? 'تمويل زبون (عقد تقسيط)'
                                  : tx.type === 'PAYMENT_RECEIVED'
                                  ? 'سداد قسط واستلام أرباح'
                                  : tx.type === 'REFERRAL_COMMISSION'
                                  ? 'عمولة إحالة واستقطاب'
                                  : isWithdrawal
                                  ? 'سحب أرباح / نقدي'
                                  : tx.type}
                              </span>
                            </div>

                            <p className="text-slate-200 font-medium text-xs sm:text-sm leading-snug break-words">{tx.description}</p>

                            {/* Faint reference total for customer receipt / sale matching */}
                            {shareSplit.hasSplit && shareSplit.referenceLabel && (
                              <div className="text-[10.5px] text-slate-400/90 pt-0.5 flex items-center gap-2 flex-wrap">
                                <span>
                                  {shareSplit.referenceLabel}:{' '}
                                  <strong className="font-mono text-slate-300">{formatIQD(shareSplit.grossAmountIQD)} د.ع</strong>
                                </span>
                                {showInvestorAmount && (
                                  <>
                                    <span className="text-slate-600">•</span>
                                    <span className="text-teal-300/90">
                                      أصل: <strong className="font-mono">{formatIQD(shareSplit.investorPrincipalIQD)}</strong> + ربح مستثمر:{' '}
                                      <strong className="font-mono">{formatIQD(shareSplit.investorProfitIQD)}</strong>
                                    </span>
                                  </>
                                )}
                                {showCompanyAmount && shareSplit.referrerProfitIQD > 0 && (
                                  <>
                                    <span className="text-slate-600">•</span>
                                    <span className="text-purple-300/90">
                                      صافي شركة: <strong className="font-mono">{formatIQD(shareSplit.companyNetProfitIQD)}</strong> | محيل:{' '}
                                      <strong className="font-mono">{formatIQD(shareSplit.referrerProfitIQD)}</strong>
                                    </span>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Right Amount — strictly separated Investor vs Company shares */}
                        <div className="text-left shrink-0 self-end md:self-center flex flex-col items-end gap-1.5 whitespace-nowrap">
                          {shareSplit.hasSplit ? (
                            <div className="flex items-stretch gap-2 flex-wrap justify-end">
                              {showInvestorAmount && (
                                <div className="min-w-[155px] px-3 py-1.5 rounded-xl bg-teal-950/35 border border-teal-500/30 text-left">
                                  <span className="text-[9.5px] text-teal-300/90 font-semibold block">حصة المستثمر</span>
                                  <p className={`text-sm sm:text-base font-black font-mono tracking-tight whitespace-nowrap ${isFinancing ? 'text-sky-400' : 'text-emerald-400'}`}>
                                    {isFinancing ? '' : '+'}{formatIQD(shareSplit.investorAmountIQD)} د.ع
                                  </p>
                                </div>
                              )}
                              {showCompanyAmount && (
                                <div className="min-w-[135px] px-3 py-1.5 rounded-xl bg-indigo-950/40 border border-indigo-500/30 text-left">
                                  <span className="text-[9.5px] text-indigo-300/90 font-semibold block">حصة الشركة</span>
                                  <p className="text-sm sm:text-base font-black font-mono tracking-tight text-indigo-300 whitespace-nowrap">
                                    {isFinancing ? '' : '+'}{formatIQD(shareSplit.companyAmountIQD)} د.ع
                                  </p>
                                </div>
                              )}
                            </div>
                          ) : (
                            <>
                              <p
                                className={`text-base sm:text-lg font-black font-mono tracking-tight whitespace-nowrap ${
                                  isIncoming
                                    ? 'text-emerald-400'
                                    : isWithdrawal
                                    ? 'text-amber-400'
                                    : isFinancing
                                    ? 'text-blue-400'
                                    : 'text-rose-400'
                                }`}
                              >
                                {isIncoming ? '+' : '-'}{formatIQD(shareSplit.investorAmountIQD)} د.ع
                              </p>
                              <span className="text-[10px] text-slate-500 block whitespace-nowrap">حصة المستثمر • IQD</span>
                            </>
                          )}

                          {tx.type === 'DEPOSIT' && (
                            <div className="mt-2 flex items-center gap-1.5 flex-wrap justify-end">
                              <button
                                onClick={() => handleOpenDepositReceipt(tx)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 text-[10.5px] font-bold border border-emerald-500/30 flex items-center gap-1 transition-all whitespace-nowrap"
                                title="معاينة وطباعة وصل وسند القبض المالي"
                              >
                                <Printer className="w-3 h-3" />
                                <span>طباعة وصل القبض</span>
                              </button>
                              {canEditDeposit && (
                                <button
                                  onClick={() => handleOpenEditDeposit(tx)}
                                  className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-[10.5px] font-bold border border-amber-500/30 flex items-center gap-1 transition-all whitespace-nowrap"
                                  title="تعديل مبلغ هذا الإيداع"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>تعديل المبلغ</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* Pagination Controls */}
                  {filteredTransactions.length > 0 && (
                    <div className="mt-4 p-3 rounded-2xl bg-slate-950/80 border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                      <div className="text-slate-400 font-medium whitespace-nowrap">
                        عرض القيود من <strong className="text-white font-mono">{startIndex + 1}</strong> إلى{' '}
                        <strong className="text-white font-mono">{Math.min(endIndex, filteredTransactions.length)}</strong> من إجمالي{' '}
                        <strong className="text-emerald-400 font-mono">{filteredTransactions.length}</strong> قيد
                      </div>

                      <div className="flex items-center gap-1.5 select-none whitespace-nowrap">
                        <button
                          onClick={() => setCurrentPage(1)}
                          disabled={currentPage === 1}
                          className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                          title="الصفحة الأولى"
                        >
                          <ChevronsRight className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                          disabled={currentPage === 1}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 transition-all whitespace-nowrap"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                          <span>السابقة</span>
                        </button>

                        <div className="px-3 py-1.5 rounded-lg bg-slate-900/60 border border-slate-800 text-slate-300 font-bold whitespace-nowrap">
                          صفحة <span className="text-emerald-400 font-mono">{currentPage}</span> من{' '}
                          <span className="text-white font-mono">{totalPages}</span>
                        </div>

                        <button
                          onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                          disabled={currentPage === totalPages}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 transition-all whitespace-nowrap"
                        >
                          <span>التالية</span>
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setCurrentPage(totalPages)}
                          disabled={currentPage === totalPages}
                          className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                          title="الصفحة الأخيرة"
                        >
                          <ChevronsLeft className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="shrink-0 px-4 py-3 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400 flex-wrap gap-2">
          <span>
            {isRemainingDebtFilter ? 'إجمالي عدد الزبائن المدينين:' : 'إجمالي عدد القيود:'}{' '}
            <strong className="text-white font-mono">
              {statementViewMode === 'GENERAL_WITHDRAWALS'
                ? generalWithdrawalRows.length
                : statementViewMode === 'REFERRAL_COMMISSIONS'
                ? referralCommissionRows.length
                : statementViewMode === 'PORTFOLIO_CUSTOMERS'
                ? portfolioCustomers.length
                : isRemainingDebtFilter
                ? activeRemainingDebts.totals.borrowersCount
                : filteredTransactions.length}
            </strong>
            {statementViewMode === 'DETAILED_LEDGER' && !isRemainingDebtFilter && totalPages > 1 && (
              <span className="mr-2 text-slate-400 whitespace-nowrap">
                (صفحة <strong className="text-emerald-400 font-mono">{currentPage}</strong> من <strong className="text-white font-mono">{totalPages}</strong>)
              </span>
            )}
            {isRemainingDebtFilter && (
              <span className="mr-3 whitespace-nowrap">
                | {remainingDebtPerspective === 'INVESTOR' ? 'إجمالي المتبقي للمستثمر:' : 'إجمالي المتبقي للشركة:'}{' '}
                <strong className={`font-mono ${remainingDebtPerspective === 'INVESTOR' ? 'text-teal-400' : 'text-indigo-400'}`}>
                  {formatIQD(
                    remainingDebtPerspective === 'INVESTOR'
                      ? activeRemainingDebts.totals.investorRemainingShareIQD
                      : activeRemainingDebts.totals.companyRemainingShareIQD
                  )} د.ع
                </strong>
              </span>
            )}
            {statementViewMode === 'GENERAL_WITHDRAWALS' && (
              <span className="mr-3 whitespace-nowrap">| إجمالي المسحوبات بالجدول: <strong className="text-amber-400 font-mono">{formatIQD(totalGeneralWithdrawnInView)} د.ع</strong></span>
            )}
            {statementViewMode === 'REFERRAL_COMMISSIONS' && (
              <span className="mr-3 whitespace-nowrap">| إجمالي العمولات المستلمة: <strong className="text-purple-400 font-mono">+{formatIQD(totalReferralCommissionsInView)} د.ع</strong></span>
            )}
            {statementViewMode === 'PORTFOLIO_CUSTOMERS' && (
              <span className="mr-3 whitespace-nowrap">| إجمالي المبيعات بالجدول: <strong className="text-blue-400 font-mono">{formatIQD(totalPortfolioCustomersAmount)} د.ع</strong></span>
            )}
          </span>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold transition-colors whitespace-nowrap"
          >
            إغلاق الكشف
          </button>
        </div>
      </div>

      {/* Re-Print Deposit Receipt Modal */}
      <DepositReceiptModal
        isOpen={!!viewingDepositReceipt}
        onClose={() => setViewingDepositReceipt(null)}
        receipt={viewingDepositReceipt}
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
            setEditNotice(res.message);
            setTimeout(() => setEditNotice(null), 5000);
          }
          return res;
        }}
      />

      {editNotice && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[100] px-5 py-3 rounded-2xl bg-emerald-950/95 border border-emerald-500/40 text-emerald-300 text-xs font-bold shadow-2xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{editNotice}</span>
        </div>
      )}
    </div>
  );
};
