import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { test, describe } from 'node:test';
import { SimulationStore } from '../services/simulation';
import {
  DEFAULT_COMPANY_REPORT_PROFILE,
  COMPANY_PROFILE_MAX_LENGTH,
  CompanyReportProfile,
  escapeReportHtml,
  getCompanyInitial,
  normalizeCompanyReportProfile,
  resolveCompanyReportProfile,
  generateReportPrintStyles,
  generateReportPrintHeaderHtml,
  generateReportKpisHtml,
  generateReportPrintFooterHtml
} from '../utils/printReportHeader';

describe('Corporate Profile & Unified Report Header Engine', () => {
  test('DEFAULT_COMPANY_REPORT_PROFILE contains expected defaults', () => {
    assert.strictEqual(DEFAULT_COMPANY_REPORT_PROFILE.companyName, 'شركة أمان للتقسيط والاستثمار المالي');
    assert.strictEqual(DEFAULT_COMPANY_REPORT_PROFILE.companyAddress, 'سامراء - حي الجامعة');
    assert.strictEqual(DEFAULT_COMPANY_REPORT_PROFILE.managerName, 'أحمد إياد');
    assert.ok(DEFAULT_COMPANY_REPORT_PROFILE.companyPhone.length > 0);
    assert.ok(DEFAULT_COMPANY_REPORT_PROFILE.companyActivity!.length > 0);
  });

  test('SimulationStore initializes with DEFAULT_COMPANY_REPORT_PROFILE', () => {
    const store = new SimulationStore();
    assert.ok(store.companyProfile);
    assert.strictEqual(store.companyProfile.companyName, 'شركة أمان للتقسيط والاستثمار المالي');
    assert.strictEqual(store.companyProfile.managerName, 'أحمد إياد');
  });

  test('SimulationStore.setCompanyProfile updates and trims fields', () => {
    const store = new SimulationStore();

    store.setCompanyProfile({
      companyName: '  شركة النور للتمويل والتقسيط  ',
      companyAddress: '  بغداد - الكرادة  ',
      companyPhone: '  07701112233  ',
      managerName: '  علي حسن  '
    });

    assert.strictEqual(store.companyProfile.companyName, 'شركة النور للتمويل والتقسيط');
    assert.strictEqual(store.companyProfile.companyAddress, 'بغداد - الكرادة');
    assert.strictEqual(store.companyProfile.companyPhone, '07701112233');
    assert.strictEqual(store.companyProfile.managerName, 'علي حسن');
    // Unchanged field remains intact
    assert.strictEqual(store.companyProfile.companyActivity, DEFAULT_COMPANY_REPORT_PROFILE.companyActivity);
  });

  test('generateReportPrintStyles produces valid CSS with print media queries', () => {
    const css = generateReportPrintStyles();
    assert.ok(css.includes('@page'));
    assert.ok(css.includes('size: A4;'));
    assert.ok(css.includes('print-color-adjust: exact'));
    assert.ok(css.includes('display: grid;'));
    assert.ok(css.includes('font-size: 11.5pt;'));

    const landscapeCss = generateReportPrintStyles({ orientation: 'landscape' });
    assert.ok(landscapeCss.includes('size: A4 landscape;'));
    assert.ok(landscapeCss.includes('white-space: nowrap;'));
    assert.ok(landscapeCss.includes('font-size: 13pt;'));
  });

  test('generateReportPrintHeaderHtml renders dynamic company profile fields', () => {
    const customProfile: CompanyReportProfile = {
      companyName: 'شركة الرافدين للتقسيط المحدودة',
      companyAddress: 'صلاح الدين - تكريت',
      companyPhone: '07800000000',
      companyActivity: 'استثمارات وتجارة بالتقسيط الميسر',
      managerName: 'محمد أحمد'
    };

    const html = generateReportPrintHeaderHtml({
      title: 'كشف التدفقات النقدية السنوي',
      subtitle: 'تقرير شامل لكافة الحسابات',
      profile: customProfile,
      metaItems: [
        { label: 'السنة المالية', value: '2026' },
        { label: 'القسم', value: 'المحاسبة العامة' }
      ]
    });

    assert.ok(html.includes('شركة الرافدين للتقسيط المحدودة'));
    assert.ok(html.includes('صلاح الدين - تكريت'));
    assert.ok(html.includes('07800000000'));
    assert.ok(html.includes('كشف التدفقات النقدية السنوي'));
    assert.ok(html.includes('تقرير شامل لكافة الحسابات'));
    assert.ok(html.includes('السنة المالية'));
    assert.ok(html.includes('2026'));

    const idxRight = html.indexOf('class="header-right"');
    const idxCenter = html.indexOf('class="header-center"');
    const idxMeta = html.indexOf('class="meta-box"');
    assert.ok(
      idxRight !== -1 && idxCenter !== -1 && idxMeta !== -1 &&
        idxRight < idxCenter && idxCenter < idxMeta,
      'Unified header must follow 3-column layout: right (company) -> center (title) -> left (meta)'
    );
  });

  test('generateReportKpisHtml renders KPI metric cards', () => {
    const html = generateReportKpisHtml([
      { title: 'إجمالي المحفظة', value: '50.000.000 د.ع', color: 'emerald' },
      { title: 'نسبة التحصيل', value: '98.5%' }
    ]);

    assert.ok(html.includes('إجمالي المحفظة'));
    assert.ok(html.includes('50.000.000 د.ع'));
    assert.ok(html.includes('نسبة التحصيل'));
    assert.ok(html.includes('98.5%'));
  });

  test('generateReportPrintFooterHtml renders manager and auditor signatures', () => {
    const profile: CompanyReportProfile = {
      companyName: 'نظام أمان',
      companyAddress: 'سامراء',
      companyPhone: '07700000000',
      companyActivity: 'تجارة',
      managerName: 'زيد طارق'
    };

    const footerHtml = generateReportPrintFooterHtml({
      profile,
      signatures: [
        'إعداد وتدقيق الحسابات (أحمد محمود)',
        'مدير العمليات',
        `مصادقة المدير التنفيذي (${profile.managerName})`
      ]
    });

    assert.ok(footerHtml.includes('زيد طارق'));
    assert.ok(footerHtml.includes('مصادقة المدير التنفيذي'));
    assert.ok(footerHtml.includes('إعداد وتدقيق الحسابات'));
    assert.ok(footerHtml.includes('أحمد محمود'));
    assert.ok(footerHtml.includes('مدير العمليات'));
  });

  test('normalizeCompanyReportProfile preserves explicitly cleared optional fields and enforces max length', () => {
    const normalized = normalizeCompanyReportProfile({
      companyName: '  شركة الفرات للتقسيط  ',
      companyAddress: '',
      companyPhone: '',
      companyActivity: '',
      managerName: ''
    });

    assert.strictEqual(normalized.companyName, 'شركة الفرات للتقسيط');
    assert.strictEqual(normalized.companyAddress, '');
    assert.strictEqual(normalized.companyPhone, '');
    assert.strictEqual(normalized.companyActivity, '');
    assert.strictEqual(normalized.managerName, '');

    // Empty companyName falls back safely to default / fallback
    const emptyName = normalizeCompanyReportProfile({ companyName: '   ' });
    assert.strictEqual(emptyName.companyName, DEFAULT_COMPANY_REPORT_PROFILE.companyName);

    // Oversized strings are clamped to COMPANY_PROFILE_MAX_LENGTH
    const oversized = normalizeCompanyReportProfile({ companyName: 'أ'.repeat(500) });
    assert.strictEqual(oversized.companyName.length, COMPANY_PROFILE_MAX_LENGTH);
  });

  test('SimulationStore.setCompanyProfile allows clearing optional fields without reverting to defaults', () => {
    const store = new SimulationStore();
    store.setCompanyProfile({
      companyName: 'شركة دجلة للتقسيط',
      companyAddress: 'سامراء - الحي العسكري',
      companyPhone: '07712345678',
      companyActivity: '',
      managerName: ''
    });

    assert.strictEqual(store.companyProfile.companyName, 'شركة دجلة للتقسيط');
    assert.strictEqual(store.companyProfile.companyActivity, '');
    assert.strictEqual(store.companyProfile.managerName, '');
  });

  test('generateReportPrintHeaderHtml and footer escape HTML safely and avoid dangling separators', () => {
    const unsafeProfile: CompanyReportProfile = {
      companyName: 'شركة <script>alert(1)</script> & الشركاء',
      companyAddress: '',
      companyPhone: '07709998888',
      companyActivity: '',
      managerName: ''
    };

    const headerHtml = generateReportPrintHeaderHtml({
      title: 'تقرير <img src=x>',
      profile: unsafeProfile
    });
    assert.ok(!headerHtml.includes('<script>'));
    assert.ok(headerHtml.includes('&lt;script&gt;'));
    assert.ok(headerHtml.includes('&amp; الشركاء'));
    assert.ok(!headerHtml.includes('| |'));

    const footerHtml = generateReportPrintFooterHtml({ profile: unsafeProfile });
    assert.ok(footerHtml.includes('مصادقة المدير التنفيذي'));
    assert.ok(!footerHtml.includes('()'));
  });

  test('getCompanyInitial picks the brand letter after generic Arabic prefixes', () => {
    assert.strictEqual(getCompanyInitial('شركة أمان للتجارة العامة'), 'أ');
    assert.strictEqual(getCompanyInitial('شركة بابل للتقسيط'), 'ب');
    assert.strictEqual(getCompanyInitial('مكتب النخيل'), 'ا');
    assert.strictEqual(getCompanyInitial('دجلة للتمويل'), 'د');
    assert.strictEqual(getCompanyInitial(''), 'أ');
  });

  test('resolveCompanyReportProfile prioritizes explicit prop, then store profile, then default', () => {
    const fromProp = resolveCompanyReportProfile(
      { companyName: 'من الخاصية', companyAddress: 'بغداد', companyPhone: '0771' },
      { companyName: 'من المخزن', companyAddress: 'سامراء', companyPhone: '0772' }
    );
    assert.strictEqual(fromProp.companyName, 'من الخاصية');

    const fromStore = resolveCompanyReportProfile(undefined, {
      companyName: 'من المخزن',
      companyAddress: 'سامراء',
      companyPhone: '0772',
      companyActivity: ''
    });
    assert.strictEqual(fromStore.companyName, 'من المخزن');
    assert.strictEqual(fromStore.companyActivity, '');

    const fromDefault = resolveCompanyReportProfile(undefined, undefined);
    assert.strictEqual(fromDefault.companyName, DEFAULT_COMPANY_REPORT_PROFILE.companyName);
  });

  test('escapeReportHtml encodes all HTML special characters', () => {
    assert.strictEqual(
      escapeReportHtml(`<div class="x">'a' & "b"</div>`),
      '&lt;div class=&quot;x&quot;&gt;&#39;a&#39; &amp; &quot;b&quot;&lt;/div&gt;'
    );
  });

  test('Regression: saveStoreCache persists companyProfile and all 7 receipt modal call sites pass profile/store', () => {
    const readSrc = (relPath: string) =>
      fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');

    const pageSrc = readSrc('src/app/page.tsx');
    const saveCacheMatch = pageSrc.match(/const saveStoreCache[\s\S]*?catch \(e\)/);
    assert.ok(saveCacheMatch, 'saveStoreCache block should exist in page.tsx');
    assert.ok(
      saveCacheMatch[0].includes('companyProfile: currentStore.companyProfile'),
      'saveStoreCache must persist companyProfile in localStorage'
    );

    const modalCallChecks: Array<{ file: string; component: string }> = [
      { file: 'src/components/common/InvestorStatementModal.tsx', component: '<DepositReceiptModal' },
      { file: 'src/components/views/CompanyFundView.tsx', component: '<CompanyWithdrawalReceiptModal' },
      { file: 'src/components/views/CompanyFundView.tsx', component: '<DepositReceiptModal' },
      { file: 'src/components/views/FundsView.tsx', component: '<DepositReceiptModal' },
      { file: 'src/components/views/FundsView.tsx', component: '<CompanyWithdrawalReceiptModal' },
      { file: 'src/components/views/InvestorsView.tsx', component: '<InvestorWithdrawalReceiptModal' },
      { file: 'src/components/views/ReferralsView.tsx', component: '<InvestorWithdrawalReceiptModal' },
    ];

    for (const check of modalCallChecks) {
      const src = readSrc(check.file);
      const idx = src.indexOf(check.component);
      assert.ok(idx !== -1, `${check.component} should exist in ${check.file}`);
      const snippet = src.slice(idx, idx + 450);
      assert.ok(
        snippet.includes('companyProfile=') && snippet.includes('store={store}'),
        `${check.component} in ${check.file} must pass both companyProfile and store`
      );
    }

    // Verify fixed Excel/CSV headers no longer hardcode old brand name
    assert.ok(!readSrc('src/components/common/InvestorStatementModal.tsx').includes('<h2>نظام أمان للتقسيط والاستثمار المالي - سامراء</h2>'));
    assert.ok(!readSrc('src/components/views/ReportsView.tsx').includes('<h2>نظام أمان للتقسيط - سامراء</h2>'));
    assert.ok(!readSrc('src/components/views/ReferralsView.tsx').includes('<div class="title">شركة أمان للتقسيط - سامراء</div>'));
    assert.ok(!readSrc('src/components/views/InvoicesView.tsx').includes('<div className="header-box">نظام أمان للتقسيط - جدول الأقساط</div>'));
  });
});
