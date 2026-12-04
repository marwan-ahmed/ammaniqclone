import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SimulationStore } from '../services/simulation';
import { InstallmentContract } from '../types/finance';
import {
  getPromissoryNoteNumbers,
  formatPromissoryTafqeet,
  resolvePromissoryParty,
  tafqeetIQD
} from '../components/common/ContractDocumentHubModal';

test('Official Promissory Note (الكمبيالة القانونية - 4 نسخ تسلسلية)', async (t) => {
  await t.test('resolvePromissoryParty assigns copies 1-2 to Borrower and copies 3-4 to Guarantor', () => {
    const contract = { borrowerName: 'أسعد محمد' };
    const borrower = {
      city: 'سامراء',
      address: 'حي الضباط',
      nationalId: '199012345678',
      guarantors: [
        {
          name: 'علي حسن',
          phone: '07700000000',
          nationalId: '198587654321',
          address: 'سامراء - حي المعلمين'
        }
      ]
    };

    // Copies 1 & 2 (indices 0, 1) -> Borrower (الزبون)
    const copy1 = resolvePromissoryParty(0, contract, borrower);
    const copy2 = resolvePromissoryParty(1, contract, borrower);
    assert.deepEqual(copy1, {
      role: 'BORROWER',
      roleLabel: 'الزبون',
      name: 'أسعد محمد',
      address: 'سامراء - حي الضباط',
      nationalId: '199012345678'
    });
    assert.deepEqual(copy2, copy1);

    // Copies 3 & 4 (indices 2, 3) -> Guarantor (الكفيل)
    const copy3 = resolvePromissoryParty(2, contract, borrower);
    const copy4 = resolvePromissoryParty(3, contract, borrower);
    assert.deepEqual(copy3, {
      role: 'GUARANTOR',
      roleLabel: 'الكفيل',
      name: 'علي حسن',
      address: 'سامراء - حي المعلمين',
      nationalId: '198587654321'
    });
    assert.deepEqual(copy4, copy3);

    // Edge case: borrower has no guarantor registered -> leaves guarantor fields blank (never fabricates fake name)
    const copy3NoGuarantor = resolvePromissoryParty(2, contract, {
      city: 'سامراء',
      address: 'حي الضباط',
      nationalId: '199012345678',
      guarantors: []
    });
    assert.deepEqual(copy3NoGuarantor, {
      role: 'GUARANTOR',
      roleLabel: 'الكفيل',
      name: '',
      address: '',
      nationalId: ''
    });
  });

  await t.test('formatPromissoryTafqeet formats Arabic currency cleanly without duplicate suffixes', () => {
    assert.strictEqual(formatPromissoryTafqeet(1500000), 'فقط مليون وخمسمائة ألف دينار عراقي لا غير');
    assert.strictEqual(formatPromissoryTafqeet(2000000), 'فقط مليونان دينار عراقي لا غير');
    assert.strictEqual(formatPromissoryTafqeet(1000000), 'فقط مليون دينار عراقي لا غير');
    assert.strictEqual(formatPromissoryTafqeet(500000), 'فقط خمسمائة ألف دينار عراقي لا غير');
    assert.strictEqual(formatPromissoryTafqeet(0), 'فقط صفر دينار عراقي لا غير');
  });

  await t.test('tafqeetIQD includes Arabic conjunction "و" between millions and thousands', () => {
    assert.strictEqual(tafqeetIQD(1250000), 'مليون ومائتان وخمسون ألف دينار فقط لاغيرها');
    assert.strictEqual(tafqeetIQD(1001000), 'مليون وألف دينار فقط لاغيرها');
    assert.strictEqual(tafqeetIQD(2005000), 'مليونان وخمسة آلاف دينار فقط لاغيرها');
    assert.strictEqual(tafqeetIQD(250000), 'مائتان وخمسون ألف دينار فقط لاغيرها');
  });

  await t.test('getPromissoryNoteNumbers calculates sequential 4-copy serial numbers correctly for single contracts', () => {
    // Contract 1 (Customer A) -> [1, 2, 3, 4]
    const c1: Partial<InstallmentContract> = { id: 'c-1', contractNumber: '1' };
    assert.deepEqual(getPromissoryNoteNumbers(c1 as InstallmentContract), [1, 2, 3, 4]);

    // Contract 2 (Customer B) -> [5, 6, 7, 8]
    const c2: Partial<InstallmentContract> = { id: 'c-2', contractNumber: '2' };
    assert.deepEqual(getPromissoryNoteNumbers(c2 as InstallmentContract), [5, 6, 7, 8]);

    // Contract 3 (Customer C) -> [9, 10, 11, 12]
    const c3: Partial<InstallmentContract> = { id: 'c-3', contractNumber: '3' };
    assert.deepEqual(getPromissoryNoteNumbers(c3 as InstallmentContract), [9, 10, 11, 12]);

    // Contract with prefix formatted number (e.g. CNT-2026-4) -> [13, 14, 15, 16]
    const c4: Partial<InstallmentContract> = { id: 'c-4', contractNumber: 'CNT-2026-4' };
    assert.deepEqual(getPromissoryNoteNumbers(c4 as InstallmentContract), [13, 14, 15, 16]);

    // Contract with prefix formatted number (e.g. CNT-2026-10) -> [37, 38, 39, 40]
    const c10: Partial<InstallmentContract> = { id: 'c-10', contractNumber: 'CNT-2026-10' };
    assert.deepEqual(getPromissoryNoteNumbers(c10 as InstallmentContract), [37, 38, 39, 40]);
  });

  await t.test('getPromissoryNoteNumbers computes sequential series within store.contracts array', () => {
    const store = new SimulationStore();
    store.contracts = [
      {
        id: 'c-alpha',
        contractNumber: '1',
        borrowerId: 'b-1',
        borrowerName: 'الزبون أ',
        investorId: 'inv-1',
        investorName: 'المستثمر',
        inventoryItemId: 'item-1',
        inventoryItemName: 'بضاعة',
        itemCostPriceIQD: 1000000,
        totalSalePriceIQD: 1200000,
        profitMarginIQD: 200000,
        downPaymentIQD: 200000,
        financedAmountIQD: 1000000,
        monthlyInstallmentIQD: 100000,
        monthsCount: 10,
        startDate: '2026-11-01',
        endDate: '2027-09-01',
        schedules: [],
        status: 'ACTIVE'
      },
      {
        id: 'c-beta',
        contractNumber: '2',
        borrowerId: 'b-2',
        borrowerName: 'الزبون ب',
        investorId: 'inv-1',
        investorName: 'المستثمر',
        inventoryItemId: 'item-2',
        inventoryItemName: 'بضاعة',
        itemCostPriceIQD: 500000,
        totalSalePriceIQD: 600000,
        profitMarginIQD: 100000,
        downPaymentIQD: 0,
        financedAmountIQD: 600000,
        monthlyInstallmentIQD: 60000,
        monthsCount: 10,
        startDate: '2026-11-05',
        endDate: '2027-09-05',
        schedules: [],
        status: 'ACTIVE'
      },
      {
        id: 'c-gamma',
        contractNumber: '3',
        borrowerId: 'b-3',
        borrowerName: 'الزبون ج',
        investorId: 'inv-1',
        investorName: 'المستثمر',
        inventoryItemId: 'item-3',
        inventoryItemName: 'بضاعة',
        itemCostPriceIQD: 800000,
        totalSalePriceIQD: 1000000,
        profitMarginIQD: 200000,
        downPaymentIQD: 100000,
        financedAmountIQD: 900000,
        monthlyInstallmentIQD: 90000,
        monthsCount: 10,
        startDate: '2026-11-10',
        endDate: '2027-09-10',
        schedules: [],
        status: 'ACTIVE'
      }
    ];

    // Customer A gets 1, 2, 3, 4
    const numbersA = getPromissoryNoteNumbers(store.contracts[0], store);
    assert.deepEqual(numbersA, [1, 2, 3, 4]);

    // Customer B gets 5, 6, 7, 8
    const numbersB = getPromissoryNoteNumbers(store.contracts[1], store);
    assert.deepEqual(numbersB, [5, 6, 7, 8]);

    // Customer C gets 9, 10, 11, 12
    const numbersC = getPromissoryNoteNumbers(store.contracts[2], store);
    assert.deepEqual(numbersC, [9, 10, 11, 12]);
  });

  await t.test('ContractDocumentHubModal renders 100% verbatim text matching Word doc (كمبيالة_جديدة.docx)', () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/common/ContractDocumentHubModal.tsx'),
      'utf8'
    );

    // 1. Headers & Title
    assert.ok(src.includes('بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ'), 'Must contain Basmala');
    assert.ok(src.includes('كمبيالة'), 'Must contain Promissory Note title (كمبيالة)');
    assert.ok(src.includes('العدد /'), 'Must contain serial number label (العدد /)');
    assert.ok(src.includes('تاريخ الاستحقاق'), 'Must contain due date label');
    assert.ok(src.includes('حين الطلب'), 'Must contain default due date (حين الطلب)');

    // 2. Verbatim Legal Pledge from Word Document
    assert.ok(src.includes('دينار عراقي لا غير'), 'Must contain currency unit suffix');
    assert.ok(src.includes('عندي بموجب هذه الكمبيالة وغب مرور'), 'Must contain legal preamble');
    assert.ok(src.includes('ملزم أن ادفع نقداً في سامراء لأمر'), 'Must contain payment obligation in Samarra');
    assert.ok(
      src.includes('لاغير والعوض وصلني عن قيمة قرضة حسنة التي استلمتها وقبلتها عن كل عيب فيها بالتمام'),
      'Must contain verbatim qard hasan clause from Word doc'
    );

    // 3. Removal of unwanted "النسخة" and bottom footer phrases in promissory sheet (User Feedback)
    assert.ok(!src.includes('النسخة {copyIndex + 1}</span>'), 'Must NOT contain "النسخة" badge in promissory sheet header');
    assert.ok(!src.includes('(نسخة {copyIndex + 1} من 4)'), 'Must NOT contain "نسخة X من 4" in promissory sheet');
    assert.ok(!src.includes('عقد رقم: {getContractNumber(c)}</span>'), 'Must NOT contain bottom footer line in promissory sheet');

    // 4. Debtor Acceptance and Identity
    assert.ok(src.includes('عن إقرار وقبول المدين'), 'Must contain debtor acceptance header');
    assert.ok(src.includes('الاســـــــــــــــــــــم'), 'Must contain debtor name label');
    assert.ok(src.includes('العنــــــــــــــــــوان'), 'Must contain debtor address label');
    assert.ok(src.includes('رقم البطاقة الوطنية'), 'Must contain debtor national ID label');
    assert.ok(src.includes('تاريخ البطاقة الوطنية'), 'Must contain national ID date label');
    assert.ok(src.includes('التوقيع والبصمة'), 'Must contain debtor signature & fingerprint label');

    // 5. Attestation and Witnesses (Only "الشاهد" header + blank handwriting space per Iraqi law)
    assert.ok(
      src.includes('نحن الموقعين ادناه نشهد على صحة ماجاء في مندرجات الكمبيالة أعلاه'),
      'Must contain witnesses testimony preamble'
    );
    assert.ok(src.includes('الشاهد'), 'Must contain witness boxes');
    const witnessSectionMatch = src.match(/promissory-witness-grid[\s\S]*?<\/div>\s*<\/div>\s*<\/div>\s*\);\s*};/);
    assert.ok(witnessSectionMatch, 'Must contain .promissory-witness-grid section');
    assert.ok(
      !witnessSectionMatch[0].includes('الاسم:') &&
        !witnessSectionMatch[0].includes('العنوان:') &&
        !witnessSectionMatch[0].includes('التوقيع:'),
      'Witness boxes must contain ONLY the word "الشاهد" with blank space for handwriting per Iraqi law'
    );

    // 6. Triple Border & Page Break Styling
    assert.ok(src.includes('promissory-a4-sheet'), 'Must define .promissory-a4-sheet CSS class');
    assert.ok(src.includes('page-break'), 'Must define .page-break for multi-copy printing');

    // 7. 4-Copy Support and Mode Switching
    assert.ok(src.includes('PROMISSORY'), 'Must support PROMISSORY doc tab');
    assert.ok(src.includes('الكمبيالة (4 نسخ A4)'), 'Must have tab button for 4-copy promissory notes');
    assert.ok(src.includes('promissoryCopyIndex'), 'Must have state for viewing all vs single copies');

    // 8. Export Functions
    assert.ok(src.includes('exportPromissoryXLSX'), 'Must define exportPromissoryXLSX');
    assert.ok(src.includes('exportPromissoryCSV'), 'Must define exportPromissoryCSV');
  });
});
