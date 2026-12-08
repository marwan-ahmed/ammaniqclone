'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpDown,
  Boxes,
  Calendar,
  Download,
  FileText,
  Printer,
  Search,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  Borrower,
  InstallmentContract,
  InventoryItem,
  Investor,
  LedgerTransaction,
} from '@/types/finance';
import { CompanyFundPaginationBar } from '@/components/common/CompanyFundPaginationBar';
import {
  InvestorPortfolioContractsGrid,
  InvestorPortfolioInventoryGrid,
  InvestorPortfolioWithdrawalsList,
} from '@/components/common/InvestorPortfolioContractsGrid';
import { InvestorPortfolioProfitsLedger } from '@/components/common/InvestorPortfolioProfitsLedger';
import { getContractNumber } from '@/components/common/ContractDocumentHubModal';
import { paginateList } from '@/utils/companyFundLedger';
import { formatNumber } from '@/utils/formatters';
import { CompanyReportProfile, resolveCompanyReportProfile } from '@/utils/printReportHeader';
import { computeInvestorProfitsBreakdown } from '@/utils/investorProfits';
import {
  buildInvestorProfitLedgerRows,
  filterAndSortInvestorProfitLedger,
  ProfitLedgerCategory,
  ProfitLedgerSortBy,
  summarizeInvestorProfitLedgerCounts,
} from '@/utils/investorProfitsLedger';
import {
  buildInvestorProfitsLedgerExcelHtml,
  buildInvestorProfitsLedgerPrintHtml,
} from '@/utils/investorProfitsLedgerExport';
import {
  enrichInvestorContracts,
  filterEnrichedInvestorContracts,
  filterInvestorInventoryItems,
  filterInvestorWithdrawals,
  PortfolioContractStatusFilter,
  PortfolioInventoryFilter,
  PortfolioSubTab,
  summarizeInvestorContractCounts,
  summarizeInvestorInventoryCounts,
} from '@/utils/investorPortfolioDetails';

interface InvestorPortfolioTabsProps {
  activeSubTab: PortfolioSubTab;
  onSelectSubTab: (tab: PortfolioSubTab) => void;
  contracts: InstallmentContract[];
  inventoryItems: InventoryItem[];
  withdrawals: LedgerTransaction[];
  totalWithdrawnAmount: number;
  onOpenStatementModal: () => void;
  onOpenWithdrawalReceipt: (tx: LedgerTransaction) => void;
  selectedInvestor?: Investor;
  investorWalletId?: string;
  allTransactions?: LedgerTransaction[];
  borrowers?: Borrower[];
  companyProfile?: CompanyReportProfile;
}

export const InvestorPortfolioTabs: React.FC<InvestorPortfolioTabsProps> = ({
  activeSubTab,
  onSelectSubTab,
  contracts,
  inventoryItems,
  withdrawals,
  totalWithdrawnAmount,
  onOpenStatementModal,
  onOpenWithdrawalReceipt,
  selectedInvestor,
  investorWalletId,
  allTransactions = [],
  borrowers = [],
  companyProfile,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [contractFilter, setContractFilter] = useState<PortfolioContractStatusFilter>('ALL');
  const [inventoryFilter, setInventoryFilter] = useState<PortfolioInventoryFilter>('ALL');
  const [profitCategory, setProfitCategory] = useState<ProfitLedgerCategory>('ALL');
  const [profitStartDate, setProfitStartDate] = useState('');
  const [profitEndDate, setProfitEndDate] = useState('');
  const [profitSortBy, setProfitSortBy] = useState<ProfitLedgerSortBy>('DATE_DESC');
  const [pageSize, setPageSize] = useState<number>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const enrichedContracts = useMemo(() => enrichInvestorContracts(contracts), [contracts]);
  const contractCounts = useMemo(() => summarizeInvestorContractCounts(enrichedContracts), [enrichedContracts]);
  const inventoryCounts = useMemo(() => summarizeInvestorInventoryCounts(inventoryItems), [inventoryItems]);

  const profitLedgerRows = useMemo(() => {
    if (!selectedInvestor) return [];
    return buildInvestorProfitLedgerRows({
      investorId: selectedInvestor.id,
      walletId: investorWalletId || selectedInvestor.walletId,
      contracts,
      transactions: allTransactions,
      borrowers,
    });
  }, [selectedInvestor, investorWalletId, contracts, allTransactions, borrowers]);

  const profitCounts = useMemo(
    () => summarizeInvestorProfitLedgerCounts(profitLedgerRows),
    [profitLedgerRows]
  );

  const profitBreakdown = useMemo(() => {
    if (!selectedInvestor) {
      return {
        grossDirectProfitsIQD: 0,
        grossReferralCommissionsIQD: 0,
        grossProfitsEarnedIQD: 0,
        withdrawnProfitsIQD: 0,
        remainingProfitsIQD: 0,
        netProfitsBalanceIQD: 0,
        overdrawnProfitsIQD: 0,
      };
    }
    return computeInvestorProfitsBreakdown({
      investorId: selectedInvestor.id,
      walletId: investorWalletId || selectedInvestor.walletId,
      contracts,
      transactions: allTransactions,
    });
  }, [selectedInvestor, investorWalletId, contracts, allTransactions]);

  const filteredContracts = useMemo(
    () =>
      filterEnrichedInvestorContracts(enrichedContracts, {
        statusFilter: contractFilter,
        searchQuery,
        getContractNo: getContractNumber,
      }),
    [enrichedContracts, contractFilter, searchQuery]
  );

  const filteredInventory = useMemo(
    () => filterInvestorInventoryItems(inventoryItems, { stockFilter: inventoryFilter, searchQuery }),
    [inventoryItems, inventoryFilter, searchQuery]
  );

  const filteredWithdrawals = useMemo(
    () => filterInvestorWithdrawals(withdrawals, searchQuery),
    [withdrawals, searchQuery]
  );

  const filteredProfits = useMemo(
    () =>
      filterAndSortInvestorProfitLedger(profitLedgerRows, {
        category: profitCategory,
        startDate: profitStartDate,
        endDate: profitEndDate,
        searchQuery,
        sortBy: profitSortBy,
      }),
    [profitLedgerRows, profitCategory, profitStartDate, profitEndDate, searchQuery, profitSortBy]
  );

  const pagedContracts = useMemo(() => paginateList(filteredContracts, currentPage, pageSize), [filteredContracts, currentPage, pageSize]);
  const pagedInventory = useMemo(() => paginateList(filteredInventory, currentPage, pageSize), [filteredInventory, currentPage, pageSize]);
  const pagedWithdrawals = useMemo(() => paginateList(filteredWithdrawals, currentPage, pageSize), [filteredWithdrawals, currentPage, pageSize]);
  const pagedProfits = useMemo(() => paginateList(filteredProfits, currentPage, pageSize), [filteredProfits, currentPage, pageSize]);

  const handlePrintProfitsLedger = () => {
    if (!selectedInvestor) return;
    const profile = resolveCompanyReportProfile(companyProfile);
    const filterParts: string[] = [];
    if (profitCategory === 'INSTALLMENT_PROFIT') filterParts.push('أرباح الأقساط فقط');
    else if (profitCategory === 'REFERRAL_COMMISSION') filterParts.push('عمولات الإحالة فقط');
    else if (profitCategory === 'PROFIT_WITHDRAWAL') filterParts.push('سحوبات الأرباح فقط');
    if (profitStartDate || profitEndDate) {
      filterParts.push(`الفترة: ${profitStartDate || 'البداية'} إلى ${profitEndDate || 'اليوم'}`);
    }
    const html = buildInvestorProfitsLedgerPrintHtml({
      investorName: selectedInvestor.name,
      investorSharePercent: selectedInvestor.contract?.investorSharePercent,
      rows: filteredProfits,
      breakdown: profitBreakdown,
      profile,
      filterLabel: filterParts.length > 0 ? filterParts.join(' • ') : undefined,
    });
    const win = window.open('', '_blank', 'width=1040,height=780');
    if (!win) return;
    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  const handleExportProfitsExcel = () => {
    if (!selectedInvestor) return;
    const profile = resolveCompanyReportProfile(companyProfile);
    const html = buildInvestorProfitsLedgerExcelHtml({
      investorName: selectedInvestor.name,
      rows: filteredProfits,
      breakdown: profitBreakdown,
      profile,
    });
    const blob = new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `investor-profits-${selectedInvestor.name}-${new Date().toISOString().split('T')[0]}.xls`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const switchTab = (tab: PortfolioSubTab) => {
    onSelectSubTab(tab);
    setSearchQuery('');
    setCurrentPage(1);
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setCurrentPage(1);
  };

  const handlePageSizeChange = (size: number) => {
    setPageSize(size);
    setCurrentPage(1);
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-3xl shadow-xl overflow-hidden">
      {/* Sub-Tabs & Controls Toolbar */}
      <div className="p-4 sm:p-5 border-b border-slate-800 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => switchTab('CONTRACTS')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                activeSubTab === 'CONTRACTS'
                  ? 'bg-teal-500 text-slate-950 shadow-md shadow-teal-500/20'
                  : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>عقود التقسيط والزبائن ({contractCounts.ALL})</span>
            </button>

            <button
              type="button"
              onClick={() => switchTab('INVENTORY')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                activeSubTab === 'INVENTORY'
                  ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                  : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              <Boxes className="w-4 h-4" />
              <span>المواد والأصول بالمخزن ({inventoryCounts.ALL})</span>
            </button>

            <button
              type="button"
              onClick={() => switchTab('WITHDRAWALS')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                activeSubTab === 'WITHDRAWALS'
                  ? 'bg-orange-500 text-slate-950 shadow-md shadow-orange-500/20'
                  : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              <ArrowDownLeft className="w-4 h-4" />
              <span>سجل السحوبات وسندات الصرف ({withdrawals.length})</span>
            </button>

            <button
              type="button"
              onClick={() => switchTab('PROFITS')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                activeSubTab === 'PROFITS'
                  ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                  : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              <TrendingUp className="w-4 h-4" />
              <span>كشف الأرباح المستحصلة ({profitCounts.ALL})</span>
            </button>
          </div>

          <div className="relative w-full lg:w-72">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder={
                activeSubTab === 'CONTRACTS'
                  ? 'بحث باسم الزبون، المادة، أو رقم العقد...'
                  : activeSubTab === 'INVENTORY'
                  ? 'بحث باسم المادة، الرمز SKU، أو التصنيف...'
                  : activeSubTab === 'PROFITS'
                  ? 'بحث باسم الزبون، رقم الوصل، أو البيان...'
                  : 'بحث برقم السند، التاريخ، أو البيان...'
              }
              className="w-full px-3.5 py-2 pr-9 pl-8 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-emerald-400"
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
        </div>

        {/* Context Filter Row */}
        {activeSubTab === 'CONTRACTS' && (
          <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-slate-800/70">
            {(
              [
                ['ALL', `الكل (${contractCounts.ALL})`],
                ['ACTIVE', `نشط (${contractCounts.ACTIVE})`],
                ['OVERDUE', `متأخر (${contractCounts.OVERDUE})`],
                ['COMPLETED', `مكتمل (${contractCounts.COMPLETED})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setContractFilter(key);
                  setCurrentPage(1);
                }}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                  contractFilter === key
                    ? 'bg-slate-800 text-teal-300 border border-teal-500/40'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {activeSubTab === 'INVENTORY' && (
          <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-slate-800/70">
            {(
              [
                ['ALL', `الكل (${inventoryCounts.ALL})`],
                ['IN_STOCK', `متوفر بالمخزن (${inventoryCounts.IN_STOCK})`],
                ['FINANCED', `مموّل بالكامل (${inventoryCounts.FINANCED})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setInventoryFilter(key);
                  setCurrentPage(1);
                }}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                  inventoryFilter === key
                    ? 'bg-slate-800 text-amber-300 border border-amber-500/40'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {activeSubTab === 'WITHDRAWALS' && (
          <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-slate-800/70 text-xs">
            <span className="text-amber-400 font-bold">
              {withdrawals.length} حركات سحب • الإجمالي {formatNumber(totalWithdrawnAmount)} د.ع
            </span>
            <button
              type="button"
              onClick={onOpenStatementModal}
              className="text-xs text-emerald-400 hover:text-emerald-300 font-bold flex items-center gap-1.5 bg-emerald-500/10 px-3 py-1.5 rounded-lg border border-emerald-500/20 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>كشف حساب تفصيلي</span>
            </button>
          </div>
        )}

        {activeSubTab === 'PROFITS' && (
          <div className="space-y-2.5 pt-2 border-t border-slate-800/70">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    ['ALL', `الكل (${profitCounts.ALL})`],
                    ['INSTALLMENT_PROFIT', `أرباح الأقساط (${profitCounts.INSTALLMENT_PROFIT})`],
                    ['REFERRAL_COMMISSION', `عمولات الإحالة (${profitCounts.REFERRAL_COMMISSION})`],
                    ['PROFIT_WITHDRAWAL', `سحوبات الأرباح (${profitCounts.PROFIT_WITHDRAWAL})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setProfitCategory(key);
                      setCurrentPage(1);
                    }}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      profitCategory === key
                        ? 'bg-slate-800 text-emerald-300 border border-emerald-500/40'
                        : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handlePrintProfitsLedger}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>طباعة كشف الأرباح (A4)</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportProfitsExcel}
                  className="px-3 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-amber-300 border border-slate-700 font-bold text-[11px] flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>تصدير Excel</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5">
                <Calendar className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="text-slate-400 text-[11px] shrink-0">من:</span>
                <input
                  type="date"
                  value={profitStartDate}
                  onChange={(e) => {
                    setProfitStartDate(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="bg-transparent text-white font-mono text-xs w-full outline-none"
                />
              </div>
              <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5">
                <Calendar className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="text-slate-400 text-[11px] shrink-0">إلى:</span>
                <input
                  type="date"
                  value={profitEndDate}
                  onChange={(e) => {
                    setProfitEndDate(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="bg-transparent text-white font-mono text-xs w-full outline-none"
                />
              </div>
              <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5">
                <ArrowUpDown className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <select
                  value={profitSortBy}
                  onChange={(e) => {
                    setProfitSortBy(e.target.value as ProfitLedgerSortBy);
                    setCurrentPage(1);
                  }}
                  className="bg-transparent text-white text-xs w-full outline-none cursor-pointer"
                >
                  <option value="DATE_DESC" className="bg-slate-900">الأحدث تاريخاً</option>
                  <option value="DATE_ASC" className="bg-slate-900">الأقدم تاريخاً</option>
                  <option value="AMOUNT_DESC" className="bg-slate-900">الأعلى مبلغاً</option>
                  <option value="AMOUNT_ASC" className="bg-slate-900">الأقل مبلغاً</option>
                </select>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Active Tab Content */}
      <div className="p-4 sm:p-5">
        {activeSubTab === 'CONTRACTS' && <InvestorPortfolioContractsGrid entries={pagedContracts.items} />}
        {activeSubTab === 'INVENTORY' && <InvestorPortfolioInventoryGrid items={pagedInventory.items} />}
        {activeSubTab === 'WITHDRAWALS' && (
          <InvestorPortfolioWithdrawalsList
            withdrawals={pagedWithdrawals.items}
            onOpenReceipt={onOpenWithdrawalReceipt}
          />
        )}
        {activeSubTab === 'PROFITS' && (
          <InvestorPortfolioProfitsLedger
            rows={pagedProfits.items}
            totalRowsInFilter={filteredProfits.length}
            breakdown={profitBreakdown}
            onOpenWithdrawalReceipt={onOpenWithdrawalReceipt}
          />
        )}
      </div>

      {/* Unified Pagination Bar */}
      {(() => {
        const activePaged =
          activeSubTab === 'CONTRACTS'
            ? pagedContracts
            : activeSubTab === 'INVENTORY'
            ? pagedInventory
            : activeSubTab === 'PROFITS'
            ? pagedProfits
            : pagedWithdrawals;
        const itemLabel =
          activeSubTab === 'CONTRACTS'
            ? 'عقد'
            : activeSubTab === 'INVENTORY'
            ? 'مادة'
            : activeSubTab === 'PROFITS'
            ? 'حركة ربح'
            : 'سند سحب';
        return (
          <CompanyFundPaginationBar
            currentPage={activePaged.currentPage}
            totalPages={activePaged.totalPages}
            pageSize={activePaged.pageSize}
            totalItems={activePaged.totalItems}
            startIndex={activePaged.startIndex}
            endIndex={activePaged.endIndex}
            itemLabel={itemLabel}
            onPageChange={setCurrentPage}
            onPageSizeChange={handlePageSizeChange}
          />
        );
      })()}
    </div>
  );
};
