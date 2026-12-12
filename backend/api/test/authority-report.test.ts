// منصة مقاولون — legal issue 8: the report REGA asked for (src/authority-report.ts), with no database: opening the ID
// number, every reason it cannot be opened, the account's state, the caps' «more» lines, and the command's own exits.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The record is written here the way authority_lookup() (migration 0560) answers it; api/test/authority-report.db.test.ts
// feeds the real one through.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { authorityReport } from '../src/authority-report.ts';
import { sealSecret } from '../src/totp.ts';

const KEY = Buffer.alloc(32, 4);
const ID = '01890a5d-ac96-774b-bcce-b30209a00560';
// No Saudi ID or iqama starts with 0: nobody's.
const NATIONAL = '0000000560';
// Written out, not taken from nafath-routes.ts: a changed AAD fails here instead of moving with the code.
const sealed = (key = KEY, account = ID) => sealSecret(key, `nafath:${account}`, NATIONAL).toString('base64');

function record(account: Record<string, unknown> = {}, top: Record<string, unknown> = {}) {
  return {
    authority: 'rega', reference: 'REGA-2027-0153', handled_by: 'المالك', looked_up_by: 'ad_licence', looked_up: '7400560001',
    looked_at: '2026-12-08T14:00:00+00:00', accounts_more: false,
    accounts: [{
      id: ID, name: 'معلن', phone: '+966552185903', previous_phone: null, joined_at: '2026-11-01T09:30:00+00:00',
      deleted_at: null, suspended_at: null, suspended_until: null,
      nafath: { full_name_ar: 'الاسم من النفاذ', provider: 'nafath', asserted_at: '2026-11-02T10:00:00+00:00', national_id_sealed: sealed() },
      fal: { number: null, verified_at: null, expires_on: null, lapsed_at: null },
      properties: [{
        id: '01890a5d-ac96-774b-bcce-b30209a00561', slug: 'apartment-sale-1', title: 'شقة للبيع في الحي', description: 'وصف',
        property_type: 'apartment', property_type_label: 'شقة', offer_type: 'sale', offer_type_label: 'بيع', price_unit_label: 'ريال',
        city: 'الرياض', district: 'النرجس', price: 450000, area: 120, ad_license_number: '7400560001', ad_license_expiry: '2027-03-08',
        fal_license_number: null, advertiser_role: 'owner', contact_phone: null, status: 'approved', is_active: true,
        posted_at: '2026-11-03T12:00:00+00:00', expires_at: '2027-01-02T12:00:00+00:00', deleted_at: null,
      }],
      properties_more: false,
      rega_checks: [{ id: 'x', kind: 'ad', number: '7400560001', property_type: 'apartment', outcome: 'valid', expires_on: '2027-03-08', checked_at: '2026-11-03T11:00:00+00:00' }],
      rega_checks_more: false,
      ...account,
    }],
    ...top,
  };
}

describe('the report', () => {
  test('the ID number opened with this server\'s key, and the rest in Arabic, Riyadh\'s clock', () => {
    const out = authorityReport(record(), KEY);
    for (const line of [
      'مرجع الطلب: REGA-2027-0153', 'أعدّه: المالك', 'البحث بـ: رقم ترخيص إعلان: 7400560001', 'وقت البحث: 2026-12-08 17:00 (بتوقيت الرياض)',
      'عدد الحسابات: 1', `رقم الهوية الوطنية / الإقامة: ${NATIONAL}`, 'الاسم كما أعاده النفاذ الوطني: الاسم من النفاذ',
      'رقم الجوال: +966552185903', 'حالة الحساب: نشط', 'رخصة فال: لا توجد', `معرّف الحساب لدينا: ${ID}`,
      '  1. شقة للبيع في الحي', 'النوع: شقة، العرض: بيع، المدينة: الرياض، الحي: النرجس', 'السعر: 450000 ريال، المساحة: 120 م²',
      'رقم ترخيص الإعلان: 7400560001 (ينتهي 2027-03-08)', 'صفة المعلن: مالك', 'المراجعة: مقبول، ظاهر، نُشر: 2026-11-03 15:00',
      '  - 2026-11-03 14:00: ترخيص إعلان 7400560001: صالح (ينتهي 2027-03-08)',
    ]) assert.ok(out.includes(line), `missing: ${line}\n${out}`);
  });

  test('never a wrong number: another key, another account\'s seal, no key, no seal kept, no Nafath', () => {
    const cases: [Record<string, unknown>, Buffer | null, string][] = [
      [{}, Buffer.alloc(32, 5), 'تعذّر فتحه بهذا المفتاح'],
      [{ nafath: { full_name_ar: 'س', national_id_sealed: sealed(KEY, '01890a5d-ac96-774b-bcce-b30209a00999') } }, KEY, 'تعذّر فتحه بهذا المفتاح'],
      [{ nafath: { full_name_ar: 'س', national_id_sealed: Buffer.from('not a seal').toString('base64') } }, KEY, 'تعذّر فتحه بهذا المفتاح'],
      [{}, null, 'تعذّر فتحه: مفتاح الخادم (NID_ENC_KEY) غير مضبوط'],
      [{ nafath: { full_name_ar: 'س', national_id_sealed: null } }, KEY, 'غير محفوظ لدينا (محفوظ كبصمة للتحقق فقط)'],
      [{ nafath: null }, KEY, 'لم يوثّق هويته عبر النفاذ الوطني'],
    ];
    for (const [account, key, said] of cases) {
      const out = authorityReport(record(account), key);
      assert.ok(out.includes(`رقم الهوية الوطنية / الإقامة: ${said}`), `${JSON.stringify(account).slice(0, 80)}\n${out}`);
      assert.ok(!out.includes(NATIONAL), 'the number is never printed unopened or guessed');
    }
  });

  test('the account\'s state: deleted, suspended (with and without an end), its FAL and its earlier number', () => {
    assert.ok(authorityReport(record({ deleted_at: '2026-12-01T21:00:00+00:00' }), KEY).includes('حالة الحساب: محذوف منذ 2026-12-02 00:00'));
    assert.ok(authorityReport(record({ suspended_at: '2026-12-01T09:00:00+00:00', suspended_until: '2026-12-04T09:00:00+00:00' }), KEY)
      .includes('حالة الحساب: موقوف منذ 2026-12-01 12:00 حتى 2026-12-04 12:00'));
    assert.ok(authorityReport(record({ suspended_at: '2026-12-01T09:00:00+00:00' }), KEY).includes('حالة الحساب: موقوف منذ 2026-12-01 12:00\n'));
    assert.ok(authorityReport(record({ fal: { number: '8400560001', verified_at: '2026-11-05T09:00:00+00:00', expires_on: '2027-11-05', lapsed_at: null } }), KEY)
      .includes('رخصة فال: 8400560001، تحققنا منها في 2026-11-05 12:00، تنتهي 2027-11-05'));
    assert.ok(authorityReport(record({ previous_phone: '+966552185906' }), KEY).includes('رقم الجوال السابق: +966552185906'));
  });

  test('0578: every number the account left is listed, newest first, each with when; none is said', () => {
    const r = authorityReport(record({ earlier_phones: [
      { phone: '+966552185906', until: '2026-12-10T09:00:00+00:00' },
      { phone: '+966552185905', until: '2026-12-01T09:00:00+00:00' }] }), KEY);
    assert.ok(r.includes('أرقام الجوال السابقة كلها: +966552185906 (حتى 2026-12-10 12:00)، +966552185905 (حتى 2026-12-01 12:00)\n'), r);
    assert.ok(authorityReport(record({ earlier_phones: [] }), KEY).includes('أرقام الجوال السابقة كلها: لا توجد\n'));
    assert.ok(authorityReport(record(), KEY).includes('أرقام الجوال السابقة كلها: لا توجد\n'));
  });

  test('a cap is never read as «that was all»; nobody found is said', () => {
    const more = authorityReport(record({ properties_more: true, rega_checks_more: true }, { accounts_more: true }), KEY);
    assert.ok(more.includes('عدد الحسابات: 1، وهناك أكثر: هذه أحدث 20'));
    assert.ok(more.includes('الإعلانات العقارية (1، وهناك أكثر: هذه أحدث 200):'));
    assert.ok(more.includes('التحقق من التراخيص لدى الهيئة (1، وهناك أكثر: هذه أحدث 200):'));
    const none = authorityReport({ ...record(), accounts: [] }, KEY);
    assert.ok(none.includes('عدد الحسابات: 0') && none.includes('لم نجد أي حساب بهذا البحث.'));
    assert.ok(!authorityReport(record(), KEY).includes('وهناك أكثر'), 'CONTROL: under every cap');
  });
});

describe('the command', () => {
  const run = (stdin: string, env: Record<string, string>) => spawnSync(process.execPath,
    [fileURLToPath(new URL('../src/authority-report.ts', import.meta.url))],
    { input: stdin, encoding: 'utf8', env: { PATH: process.env.PATH, ...env } });

  test('reads the record on stdin and opens the ID with NID_ENC_KEY', () => {
    const r = run(JSON.stringify(record()), { NID_ENC_KEY: KEY.toString('base64') });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.includes(`رقم الهوية الوطنية / الإقامة: ${NATIONAL}`));
  });

  test('no key: the report still printed, every ID «could not be opened», exit 1', () => {
    const r = run(JSON.stringify(record()), {});
    assert.equal(r.status, 1);
    assert.ok(r.stdout.includes('مرجع الطلب: REGA-2027-0153') && !r.stdout.includes(NATIONAL));
    assert.match(r.stderr, /NID_ENC_KEY/);
  });

  test('nothing, or not the lookup\'s answer, on stdin: exit 2 and nothing printed', () => {
    for (const stdin of ['', 'ERROR:  a lookup is by phone', '{"accounts": "x"}', 'null']) {
      const r = run(stdin, { NID_ENC_KEY: KEY.toString('base64') });
      assert.equal(r.status, 2, JSON.stringify(stdin));
      assert.equal(r.stdout, '');
    }
  });
});
