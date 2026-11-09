// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A project's trades follow its type (full walk, 9 Nov, HIGH): the request form seeded the trades
// only while the list was empty, so the walk's steel hangar, filed after a maintenance job in the
// same form, went out to «صيانة و تشغيل، سباك، كهربائي، فني تكييف، كشف تسربات المياه». Each type's
// trades are written out here from the catalogue as the walk saw them, never read from it.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/data/projects/trades_follow_type.dart';

const List<String> _maintenance = <String>['صيانة و تشغيل', 'سباك', 'كهربائي', 'فني تكييف', 'كشف تسربات المياه'];
const List<String> _steel = <String>['هناجر و مستودعات', 'مظلات و سواتر', 'ساندوتش بانل', 'حدادة'];

ProjectTypeSpec _t(String key) => kProjectTypes[key]!;

void main() {
  test('the catalogue still files these types under the trades written here', () {
    expect(_t('maintenance').trades, _maintenance);
    expect(_t('steelStructure').trades, _steel);
    expect(_t('bathroom').trades, <String>['سباك', 'مبلط', 'عزل مائي و حراري']);
  });

  test('THE WALK\'S CASE: maintenance, then steel in the same form — the steel trades, none of maintenance\'s', () {
    final List<String> first = tradesOnTypeChange(current: <String>[], from: null, to: _t('maintenance'), max: 5);
    expect(first, _maintenance);
    expect(tradesOnTypeChange(current: first, from: _t('maintenance'), to: _t('steelStructure'), max: 5), _steel);
  });

  test('a trade added by hand stays across a type change, first; one the old type seeded goes', () {
    final List<String> current = <String>['صيانة و تشغيل', 'سباك', 'دهان'];
    expect(tradesOnTypeChange(current: current, from: _t('maintenance'), to: _t('steelStructure'), max: 5),
        <String>['دهان', 'هناجر و مستودعات', 'مظلات و سواتر', 'ساندوتش بانل', 'حدادة']);
  });

  test('the cut at five takes suggestions, never the customer\'s own trades', () {
    final List<String> mine = <String>['دهان', 'مبلط'];
    expect(tradesOnTypeChange(current: mine, from: _t('moving'), to: _t('maintenance'), max: 5),
        <String>['دهان', 'مبلط', 'صيانة و تشغيل', 'سباك', 'كهربائي']);
  });

  test('a trade both types file under is kept once', () {
    expect(tradesOnTypeChange(current: _maintenance, from: _t('maintenance'), to: _t('bathroom'), max: 5),
        <String>['سباك', 'مبلط', 'عزل مائي و حراري']);
  });

  test('the first pick keeps what the form opened with (an invitation\'s trade) and adds the type\'s', () {
    expect(tradesOnTypeChange(current: <String>['حدادة'], from: null, to: _t('maintenance'), max: 5),
        <String>['حدادة', 'صيانة و تشغيل', 'سباك', 'كهربائي', 'فني تكييف']);
  });

  test('the same type picked again changes nothing; the customer\'s edits stand', () {
    final List<String> edited = <String>['سباك', 'دهان'];
    expect(tradesOnTypeChange(current: edited, from: _t('maintenance'), to: _t('maintenance'), max: 5), edited);
    expect(tradesOnTypeChange(current: <String>[], from: _t('maintenance'), to: _t('maintenance'), max: 5),
        _maintenance, reason: 'an empty list publishes to nobody: seeded again');
  });

  test('A RESTORED DRAFT whose trades are not one of its type\'s is the old form\'s leftover: the type\'s trades', () {
    expect(tradesFromDraft(saved: _maintenance, type: _t('steelStructure'), max: 5), _steel);
    expect(tradesFromDraft(saved: <String>[], type: _t('steelStructure'), max: 5), _steel);
  });

  test('a restored draft with any of its type\'s trades comes back as saved, hand-added ones too', () {
    final List<String> saved = <String>['حدادة', 'دهان'];
    expect(tradesFromDraft(saved: saved, type: _t('steelStructure'), max: 5), saved);
    expect(tradesFromDraft(saved: saved, type: null, max: 5), saved, reason: 'no type yet: nothing to check against');
  });
}
