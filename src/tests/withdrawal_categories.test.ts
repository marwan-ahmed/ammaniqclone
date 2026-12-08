import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_WITHDRAWAL_CATEGORIES,
  MAX_WITHDRAWAL_CATEGORIES,
  MAX_WITHDRAWAL_CATEGORY_LABEL_LENGTH,
  buildWithdrawalLedgerDescription,
  normalizeWithdrawalCategories,
  resolveWithdrawalCategories,
} from '../utils/withdrawalCategories';
import { isInvestorCapitalWithdrawalTx } from '../utils/investorCapital';
import { SimulationStore } from '../services/simulation';

test('normalizeWithdrawalCategories falls back to defaults on empty or malformed inputs', () => {
  for (const bad of [null, undefined, '', '   ', '{not-json', [], [{ id: '1', label: '   ', accountingType: 'PROFIT_WITHDRAWAL' }]]) {
    const res = normalizeWithdrawalCategories(bad);
    assert.equal(res.length, DEFAULT_WITHDRAWAL_CATEGORIES.length);
    assert.equal(res[0].label, DEFAULT_WITHDRAWAL_CATEGORIES[0].label);
  }
});

test('normalizeWithdrawalCategories sanitizes labels, validates accountingType, deduplicates IDs, and caps count', () => {
  const longLabel = 'ب'.repeat(MAX_WITHDRAWAL_CATEGORY_LABEL_LENGTH + 40);
  const raw = [
    { id: 'dup', label: `  ${longLabel}  `, accountingType: 'PROFIT_WITHDRAWAL' },
    { id: 'dup', label: 'تسوية حساب', accountingType: 'INVALID_TYPE' },
    { id: 'bad@id#1', label: '   ', accountingType: 'CAPITAL_WITHDRAWAL' },
    { id: 'cap_1', label: 'استرداد دفعة', accountingType: 'CAPITAL_WITHDRAWAL' },
  ];

  const normalized = normalizeWithdrawalCategories(JSON.stringify(raw));
  assert.equal(normalized.length, 3);
  assert.equal(normalized[0].label.length, MAX_WITHDRAWAL_CATEGORY_LABEL_LENGTH);
  assert.equal(normalized[0].accountingType, 'PROFIT_WITHDRAWAL');
  assert.equal(normalized[1].accountingType, 'GENERAL_WITHDRAWAL');
  assert.notEqual(normalized[0].id, normalized[1].id);
  assert.equal(normalized[2].id, 'cap_1');
  assert.equal(normalized[2].accountingType, 'CAPITAL_WITHDRAWAL');

  const overflow = Array.from({ length: MAX_WITHDRAWAL_CATEGORIES + 10 }, (_, idx) => ({
    id: `cat-${idx}`,
    label: `بند رقم ${idx + 1}`,
    accountingType: 'GENERAL_WITHDRAWAL',
  }));
  assert.equal(normalizeWithdrawalCategories(overflow).length, MAX_WITHDRAWAL_CATEGORIES);
});

test('resolveWithdrawalCategories prefers prop over store over defaults', () => {
  const fromProp = [{ id: 'p1', label: 'بند مخصص 1', accountingType: 'GENERAL_WITHDRAWAL' as const }];
  const fromStore = [{ id: 's1', label: 'بند مخزن 1', accountingType: 'PROFIT_WITHDRAWAL' as const }];

  assert.equal(resolveWithdrawalCategories(fromProp, fromStore)[0].label, 'بند مخصص 1');
  assert.equal(resolveWithdrawalCategories(undefined, fromStore)[0].label, 'بند مخزن 1');
  assert.equal(resolveWithdrawalCategories(undefined, undefined)[0].id, DEFAULT_WITHDRAWAL_CATEGORIES[0].id);
});

test('buildWithdrawalLedgerDescription keeps custom label and capital accounting marker', () => {
  const customCapital = buildWithdrawalLedgerDescription({
    type: 'CAPITAL_WITHDRAWAL',
    categoryLabel: 'استرداد دفعة طارئة',
    notes: 'بموافقة المدير',
    defaultBody: 'سحب رأس مال',
  });
  assert.ok(customCapital.includes('استرداد دفعة طارئة'));
  assert.ok(customCapital.includes('(سحب رأس مال)'));
  assert.ok(customCapital.includes('بموافقة المدير'));
  assert.equal(
    isInvestorCapitalWithdrawalTx(
      {
        type: 'EXPENSE',
        investorId: 'inv-1',
        fromWalletId: 'w-1',
        amountIQD: 500000,
        description: customCapital,
      },
      'inv-1',
      'w-1'
    ),
    true
  );

  // Should not duplicate marker when label already mentions رأس المال
  const alreadyMarked = buildWithdrawalLedgerDescription({
    type: 'CAPITAL_WITHDRAWAL',
    categoryLabel: 'سحب جزئي من رأس المال المودع',
    defaultBody: 'تفاصيل',
  });
  assert.equal(alreadyMarked.includes('(سحب رأس مال)'), false);

  // Profit withdrawal keeps clean custom label without capital marker
  const profitDesc = buildWithdrawalLedgerDescription({
    type: 'PROFIT_WITHDRAWAL',
    categoryLabel: 'صرف أرباح ربع سنوية',
    notes: 'الربع الرابع',
    defaultBody: 'سحب أرباح',
  });
  assert.equal(profitDesc, 'صرف أرباح ربع سنوية — الربع الرابع');
});

test('SimulationStore persists custom categories and applies accounting rules on custom withdrawal', () => {
  const store = new SimulationStore();
  const custom = [
    { id: 'c1', label: 'سلفة أرباح شهرية', accountingType: 'PROFIT_WITHDRAWAL' as const },
    { id: 'c2', label: 'تخفيض مساهمة', accountingType: 'CAPITAL_WITHDRAWAL' as const },
  ];
  store.setWithdrawalCategories(custom);
  assert.equal(store.withdrawalCategories.length, 2);
  assert.equal(store.withdrawalCategories[0].label, 'سلفة أرباح شهرية');

  const added = store.addInvestor({
    name: 'مستثمر اختباري',
    phone: '07701234567',
    address: 'سامراء',
    capitalAmount: 5000000,
    investorSharePercent: 50,
    companySharePercent: 50,
  });
  added.investor.totalProfitsEarned = 1000000;

  const profitRes = store.withdrawInvestorFunds({
    investorId: added.investor.id,
    amountIQD: 250000,
    type: 'PROFIT_WITHDRAWAL',
    categoryLabel: 'سلفة أرباح شهرية',
  });
  assert.equal(profitRes.success, true);
  assert.equal(added.investor.totalProfitsEarned, 750000);
  assert.ok(profitRes.transaction?.description?.includes('سلفة أرباح شهرية'));

  const capitalRes = store.withdrawInvestorFunds({
    investorId: added.investor.id,
    amountIQD: 1000000,
    type: 'CAPITAL_WITHDRAWAL',
    categoryLabel: 'تخفيض مساهمة',
  });
  assert.equal(capitalRes.success, true);
  assert.equal(added.investor.totalCapitalDeposited, 4000000);
  assert.ok(capitalRes.transaction?.description?.includes('تخفيض مساهمة'));
  assert.equal(
    isInvestorCapitalWithdrawalTx(
      {
        type: capitalRes.transaction!.type,
        investorId: added.investor.id,
        fromWalletId: added.wallet.id,
        amountIQD: 1000000,
        description: capitalRes.transaction!.description,
      },
      added.investor.id,
      added.wallet.id
    ),
    true
  );
});

test('UI & API wiring and XSS escaping for custom withdrawal category labels', () => {
  const root = process.cwd();
  const settingsView = fs.readFileSync(path.join(root, 'src/components/views/SettingsView.tsx'), 'utf8');
  const investorsView = fs.readFileSync(path.join(root, 'src/components/views/InvestorsView.tsx'), 'utf8');
  const companyModal = fs.readFileSync(path.join(root, 'src/components/common/CompanyWithdrawalModal.tsx'), 'utf8');
  const investorReceipt = fs.readFileSync(path.join(root, 'src/components/common/InvestorWithdrawalReceiptModal.tsx'), 'utf8');
  const settingsApi = fs.readFileSync(path.join(root, 'src/app/api/settings/route.ts'), 'utf8');

  assert.ok(settingsView.includes('WithdrawalCategoriesSettingsCard'));
  assert.ok(investorsView.includes('resolveWithdrawalCategories'));
  assert.ok(companyModal.includes('resolveWithdrawalCategories'));
  assert.ok(investorReceipt.includes('escapeReportHtml(typeLabel)'));
  assert.ok(settingsApi.includes('WITHDRAWAL_CATEGORIES_SETTING_KEY'));
});
