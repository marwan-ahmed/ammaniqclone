'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  Boxes,
  FileText,
  Printer,
  Search,
  X,
} from 'lucide-react';
import { InstallmentContract, InventoryItem, LedgerTransaction } from '@/types/finance';
import { CompanyFundPaginationBar } from '@/components/common/CompanyFundPaginationBar';
import {
  InvestorPortfolioContractsGrid,
  InvestorPortfolioInventoryGrid,
  InvestorPortfolioWithdrawalsList,
} from '@/components/common/InvestorPortfolioContractsGrid';
import { getContractNumber } from '@/components/common/ContractDocumentHubModal';
import { paginateList } from '@/utils/companyFundLedger';
import { formatNumber } from '@/utils/formatters';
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
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [contractFilter, setContractFilter] = useState<PortfolioContractStatusFilter>('ALL');
  const [inventoryFilter, setInventoryFilter] = useState<PortfolioInventoryFilter>('ALL');
  const [pageSize, setPageSize] = useState<number>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const enrichedContracts = useMemo(() => enrichInvestorContracts(contracts), [contracts]);
  const contractCounts = useMemo(() => summarizeInvestorContractCounts(enrichedContracts), [enrichedContracts]);
  const inventoryCounts = useMemo(() => summarizeInvestorInventoryCounts(inventoryItems), [inventoryItems]);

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

  const pagedContracts = useMemo(() => paginateList(filteredContracts, currentPage, pageSize), [filteredContracts, currentPage, pageSize]);
  const pagedInventory = useMemo(() => paginateList(filteredInventory, currentPage, pageSize), [filteredInventory, currentPage, pageSize]);
  const pagedWithdrawals = useMemo(() => paginateList(filteredWithdrawals, currentPage, pageSize), [filteredWithdrawals, currentPage, pageSize]);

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
      </div>

      {/* Unified Pagination Bar */}
      {(() => {
        const activePaged =
          activeSubTab === 'CONTRACTS'
            ? pagedContracts
            : activeSubTab === 'INVENTORY'
            ? pagedInventory
            : pagedWithdrawals;
        const itemLabel =
          activeSubTab === 'CONTRACTS' ? 'عقد' : activeSubTab === 'INVENTORY' ? 'مادة' : 'سند سحب';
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
