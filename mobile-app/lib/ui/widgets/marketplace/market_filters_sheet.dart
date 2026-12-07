// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/amount_box_text.dart';
import '../../../data/form_number_text.dart' show NumberBoxKind;
import '../../../data/listings/market_filters.dart';
import '../../../data/listings/market_ranges.dart';
import '../../../data/marketplace/listing_schema.dart';
import '../../../data/marketplace/listing_words.dart' show kListingPeriods, listingPeriodWords, listingUnitPill;
import '../../../data/models/listing_model.dart';
import '../../../data/posted_since.dart';
import '../../../data/properties/board_filters.dart' show asciiDigits, groupDigits;
import '../../../data/properties/board_ranges.dart' show boardWholeNumber;
import '../../../styles/app_theme.dart';
import '../filters_count_badge.dart';
import '../number_box_fit.dart';
import '../place_picker.dart';
import '../properties/board_filters_sheet.dart' show GroupedDigitsFormatter;
import '../quotes/riyal_amount_box.dart' show RiyalAmountFormatter;

/// Opens the goods board's one drawer of filters and orders (owner, 17 Nov 2026: «do the same for
/// the goods», as the property board's): «الفلترة» — the offer, the place, the category, the
/// condition, the time — then «الترتيب» — by time, by price, and the price from–to — and «المزيد من
/// الفلاتر» for the quantity, the brand and delivery.
///
/// Each tab draws its own (goods B9, [MarketFilters.fitted]): «للإيجار» «مدة الإيجار», only the types that are hired, no quantity floor,
/// and the price order and range only once a period is chosen; «للبيع» «وحدة البيع» once one type is chosen; «مطلوب» «الكمية المطلوبة
/// على الأقل» and no delivery. Switching tab drops what the new one does not have, in the boxes too.
///
/// Everything in it is a draft: nothing reaches the board until «عرض النتائج», which pops the whole
/// set at once (one read, not one per tap). Closing it any other way pops null and changes nothing.
Future<MarketFilters?> showMarketFiltersSheet(BuildContext context, {required MarketFilters initial}) {
  return showModalBottomSheet<MarketFilters>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: AppTheme.surface,
    shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22.r))),
    builder: (BuildContext _) => MarketFiltersSheet(initial: initial),
  );
}

class MarketFiltersSheet extends StatefulWidget {
  const MarketFiltersSheet({super.key, required this.initial});

  final MarketFilters initial;

  @override
  State<MarketFiltersSheet> createState() => _MarketFiltersSheetState();
}

class _MarketFiltersSheetState extends State<MarketFiltersSheet> {
  /// The offer, place, category, condition, time and order. The «المزيد» set lives in the fields
  /// below and joins it only in [_result].
  late MarketFilters _draft = widget.initial;

  /// The family open in «الصنف». Navigation only — a family filters nothing (its types outnumber
  /// the ten H1 takes at once) — so it is the sheet's, never the filter's, and starts on the family
  /// of what is applied.
  late ListingFamily? _family = marketCategoryFamily(widget.initial.category);

  late final TextEditingController _priceMin = _numberController(widget.initial.ranges.priceMin);
  late final TextEditingController _priceMax = _numberController(widget.initial.ranges.priceMax);
  late final TextEditingController _qty = _numberController(widget.initial.ranges.qtyMin);
  late final TextEditingController _brand = TextEditingController(text: widget.initial.ranges.brand)
    ..addListener(_onTyped);
  late bool _deliveryOnly = widget.initial.ranges.deliveryOnly;

  /// «المزيد من الفلاتر» opens by itself when something in it is applied: a closed section must
  /// never hide a filter that is narrowing the board.
  late bool _moreOpen = widget.initial.hasQty || widget.initial.hasBrand || widget.initial.hasDelivery;

  TextEditingController _numberController(int? value) {
    final TextEditingController c = TextEditingController(text: value == null ? '' : groupDigits(value));
    c.addListener(_onTyped);
    return c;
  }

  void _onTyped() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    for (final TextEditingController c in <TextEditingController>[_priceMin, _priceMax, _qty, _brand]) {
      c.removeListener(_onTyped);
      c.dispose();
    }
    super.dispose();
  }

  /// The QUANTITY box's reading (its own: whole numbers, the digits of any script): a mark in it is still dropped («1,5» is 15), a known gap that is
  /// not this batch's.
  static int? _number(TextEditingController c, int max) => boardWholeNumber(asciiDigits(c.text), max);

  /// What a PRICE box holds, read the way every box of riyals is (K1, `readAmountBox`): a text it cannot read is kept as typed and named, never
  /// turned into another number («4,5» was 45, «10.5» was 105, «10.000» was 10,000, and a 12th digit applied a tenth).
  AmountBoxReading _priceReading(TextEditingController c) => readAmountBox(c.text, NumberBoxKind.whole, max: MarketRanges.maxPrice);

  /// The price the board is asked for: the reader's own number, and only where the box is READABLE (the reader also gives 10 for «10.000», and sending
  /// it is the ÷1000). Zero is readable and means no filter, as it always did.
  static int? _priceOf(AmountBoxReading r) => r.state == AmountBoxState.readable && r.value! > 0 ? r.value!.toInt() : null;

  /// The boxes as typed, and the period and the unit as chosen (they are chips, held in the draft itself so that fitting it reads them).
  MarketRanges get _typedRanges => MarketRanges(
        priceMin: _priceOf(_priceReading(_priceMin)),
        priceMax: _priceOf(_priceReading(_priceMax)),
        qtyMin: _number(_qty, MarketRanges.maxQty),
        brand: MarketRanges.typedBrand(_brand.text),
        deliveryOnly: _deliveryOnly,
        period: _draft.ranges.period,
        unit: _draft.ranges.unit,
      );

  /// A new draft (already fitted by [MarketFilters.copyWith]), and the boxes emptied of what its tab no longer has: a box the tab does not
  /// draw must hold nothing, or it would come back filled on the next tab, and a held price box would refuse «عرض النتائج» unseen.
  void _setDraft(MarketFilters next) {
    _draft = next;
    if (!next.offersQty && _qty.text.isNotEmpty) _qty.clear();
    if (!next.offersDelivery) _deliveryOnly = false;
    if (!next.offersPrice) {
      if (_priceMin.text.isNotEmpty) _priceMin.clear();
      if (_priceMax.text.isNotEmpty) _priceMax.clear();
    }
    final ListingFamily? family = _family;
    if (family != null && !_familyOffered(family)) _family = null;
    setState(() {});
  }

  bool _familyOffered(ListingFamily f) =>
      groupsInFamily(f).any((ListingGroup g) => marketCategoryOffered(g.name, _draft.offerGroup));

  MarketFilters get _result => _draft.copyWith(ranges: _typedRanges);

  /// Plain words, no quotation marks: guillemets around «من» and «إلى» in a right-to-left line are
  /// mirrored and read back to front. Only two READABLE boxes can disagree: a held box says its own line ([_priceLine]) and never feeds this one.
  String? get _priceError {
    final int? min = _priceOf(_priceReading(_priceMin));
    final int? max = _priceOf(_priceReading(_priceMax));
    return min != null && max != null && min > max ? 'الحد الأدنى للسعر أكبر من الحد الأعلى' : null;
  }

  /// A price box that holds a text the sheet cannot apply as the number written: the board would be filtered by less than the person typed, or by
  /// another number, with nothing said.
  bool get _priceHeld =>
      amountBoxHoldsProblem(_priceReading(_priceMin).state) || amountBoxHoldsProblem(_priceReading(_priceMax).state);

  bool get _valid => _priceError == null && !_priceHeld;

  /// The line under the row for a HELD price box, labelled with the box's own name so two held boxes are two lines that say which is which: K1's
  /// sentence, and for a number past the board's ceiling the range with THIS board's own (`kMarketPriceRangeSentence`; K1's names 100,000,000, false here).
  /// Null where the box is blank or readable. Zero is valid (it is no filter), so the range starts at 0.
  String? _priceLine(String label, AmountBoxReading r) {
    final String? sentence = r.state == AmountBoxState.overRange ? kMarketPriceRangeSentence : amountBoxSentence(r.state, zeroValid: true);
    return sentence == null ? null : '$label: $sentence';
  }

  void _clearAll() {
    setState(() {
      _draft = _draft.cleared();
      _family = null;
      for (final TextEditingController c in <TextEditingController>[_priceMin, _priceMax, _qty, _brand]) {
        c.clear();
      }
      _deliveryOnly = false;
    });
  }

  Future<void> _pickPlace() async {
    final PlaceSelection? picked = await showPlacePicker(
      context,
      selected: PlaceSelection(city: _draft.city, district: _draft.district),
      includeAll: true,
    );
    if (picked == null || !mounted) return;
    final String city = picked.city == 'الكل' ? '' : picked.city.trim();
    setState(() => _draft = _draft.copyWith(city: city, district: city.isEmpty ? '' : picked.district.trim()));
  }

  // ------------------------------------------------------------------ build

  @override
  Widget build(BuildContext context) {
    final MarketFilters result = _result;
    // A held text is something to clear too (its box is not an applied filter, so the read ranges alone leave «مسح الكل» dead).
    final bool canClear = result != result.cleared() || _priceMin.text.isNotEmpty || _priceMax.text.isNotEmpty;
    return FractionallySizedBox(
      heightFactor: .92,
      child: Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        child: Column(
          children: <Widget>[
            _header(canClear, result.activeCount),
            Divider(height: 1, color: AppTheme.divider),
            Expanded(
              child: ListView(
                key: const ValueKey<String>('marketFiltersBody'),
                padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 24.h),
                children: <Widget>[
                  _sectionTitle('الفلترة', Icons.filter_alt_outlined),
                  _block('نوع العرض', Icons.sell_outlined, _offerChoice()),
                  if (_draft.offersPeriod) _block('مدة الإيجار', Icons.date_range_rounded, _periodChoice()),
                  _block('الموقع', Icons.place_outlined, _placeField()),
                  _block('الصنف', Icons.category_outlined, _categoryChoice()),
                  if (_draft.unitChoices.isNotEmpty) _block('وحدة البيع', Icons.straighten_rounded, _unitChoice()),
                  _block('الحالة', Icons.verified_outlined, _conditionChoice()),
                  _block('تاريخ النشر', Icons.schedule_rounded, _sinceChoice()),
                  SizedBox(height: 6.h),
                  _sectionTitle('الترتيب', Icons.swap_vert_rounded),
                  _block(
                    'حسب الوقت',
                    Icons.access_time_rounded,
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        _sortOption(ListingSort.newest),
                        SizedBox(height: 8.h),
                        _sortOption(ListingSort.oldest),
                      ],
                    ),
                  ),
                  _block(
                    'حسب السعر',
                    Icons.payments_outlined,
                    // A hire's prices compare only within one period: without one there is no order and no range to offer.
                    !_draft.offersPrice ? _priceNeedsPeriod() : Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        _sortOption(ListingSort.cheapest),
                        SizedBox(height: 8.h),
                        _sortOption(ListingSort.dearest),
                        if (_draft.sort == ListingSort.cheapest || _draft.sort == ListingSort.dearest) ...<Widget>[
                          SizedBox(height: 6.h),
                          Text(
                            'العروض التي بلا سعر تظهر في آخر القائمة',
                            style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
                          ),
                        ],
                        SizedBox(height: 14.h),
                        _label('نطاق السعر'),
                        SizedBox(height: 6.h),
                        _priceSpan(),
                      ],
                    ),
                  ),
                  _moreSection(),
                ],
              ),
            ),
            _footer(result),
          ],
        ),
      ),
    );
  }

  Widget _header(bool canClear, int count) {
    return Padding(
      padding: EdgeInsets.fromLTRB(4.w, 6.h, 4.w, 2.h),
      child: Column(
        children: <Widget>[
          Container(
            width: 38.w,
            height: 4.h,
            decoration: BoxDecoration(color: AppTheme.border, borderRadius: BorderRadius.circular(99)),
          ),
          SizedBox(height: 4.h),
          Row(
            children: <Widget>[
              IconButton(
                tooltip: 'إغلاق',
                icon: Icon(Icons.close_rounded, size: 22.r, color: AppTheme.textSecondary),
                onPressed: () => Navigator.of(context).pop(),
              ),
              Expanded(
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: <Widget>[
                    Flexible(
                      child: Text(
                        'الفلاتر والترتيب',
                        textAlign: TextAlign.center,
                        style: TextStyle(fontSize: 15.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
                      ),
                    ),
                    // The filters held, apart from «عرض النتائج»: inside the button the number read as a count of results
                    // (owner, 27 Nov 2026, item 52, «a»).
                    if (count > 0) ...<Widget>[
                      SizedBox(width: 6.w),
                      FiltersCountBadge(key: const ValueKey<String>('marketFiltersHeaderCount'), count: count),
                    ],
                  ],
                ),
              ),
              TextButton(
                key: const ValueKey<String>('marketFiltersClear'),
                onPressed: canClear ? _clearAll : null,
                child: Text(
                  'مسح الكل',
                  style: TextStyle(
                    fontSize: 12.5.r,
                    fontWeight: FontWeight.bold,
                    color: canClear ? AppTheme.accent : AppTheme.textFaint,
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _footer(MarketFilters result) {
    return Container(
      width: double.infinity,
      decoration: BoxDecoration(
        color: AppTheme.surface,
        border: Border(top: BorderSide(color: AppTheme.divider)),
      ),
      padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 10.h + MediaQuery.paddingOf(context).bottom),
      child: SizedBox(
        width: double.infinity,
        height: 48.h,
        child: ElevatedButton(
          key: const ValueKey<String>('marketFiltersApply'),
          // Read at the press, not from the last build: a field typed into and the button tapped in the same frame
          // would otherwise apply the draft as it stood before the typing. `_valid` is asked again here for the same reason: it
          // decided only whether the button was DRAWN ready, and a key that makes a box held (or the pair backwards) can land
          // after that frame, so `_result` would drop the held box and apply the rest, silently.
          onPressed: _valid
              ? () {
                  if (_valid) Navigator.of(context).pop(_result);
                }
              : null,
          style: ElevatedButton.styleFrom(
            backgroundColor: AppTheme.accent,
            foregroundColor: Colors.white,
            disabledBackgroundColor: AppTheme.border,
            elevation: 0,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14.r)),
          ),
          child: Text('عرض النتائج', style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold)),
        ),
      ),
    );
  }

  // --------------------------------------------------------------- sections

  Widget _sectionTitle(String text, IconData icon) {
    return Padding(
      padding: EdgeInsets.only(bottom: 10.h),
      child: Row(
        children: <Widget>[
          Icon(icon, size: 18.r, color: AppTheme.accent),
          SizedBox(width: 6.w),
          Text(text, style: TextStyle(fontSize: 14.5.r, fontWeight: FontWeight.bold, color: AppTheme.accent)),
          SizedBox(width: 10.w),
          Expanded(child: Divider(height: 1, color: AppTheme.divider)),
        ],
      ),
    );
  }

  Widget _block(String title, IconData icon, Widget child) {
    return Padding(
      padding: EdgeInsets.only(bottom: 16.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(icon, size: 16.r, color: AppTheme.textSecondary),
              SizedBox(width: 6.w),
              Text(title, style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
            ],
          ),
          SizedBox(height: 8.h),
          child,
        ],
      ),
    );
  }

  Widget _label(String text) =>
      Text(text, style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w600, color: AppTheme.textSecondary));

  /// A choice pill: tinted and outlined when chosen.
  Widget _pill(String label, bool selected, VoidCallback onTap, {Key? key}) {
    return Semantics(
      key: key,
      selected: selected,
      button: true,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(999),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 140),
          padding: EdgeInsets.symmetric(horizontal: 13.w, vertical: 8.h),
          decoration: BoxDecoration(
            color: selected ? AppTheme.tint : AppTheme.card,
            borderRadius: BorderRadius.circular(999),
            border: Border.all(color: selected ? AppTheme.accent : AppTheme.border, width: selected ? 1.4 : 1),
          ),
          child: Text(
            label,
            textAlign: TextAlign.center,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 12.r,
              fontWeight: selected ? FontWeight.bold : FontWeight.normal,
              color: selected ? AppTheme.accent : AppTheme.textSecondary,
            ),
          ),
        ),
      ),
    );
  }

  Widget _wrap(List<Widget> children) => Wrap(spacing: 8.w, runSpacing: 8.h, children: children);

  /// A tinted panel under a choice, holding the next rung of it.
  Widget _subPanel(String title, List<Widget> children) {
    return Container(
      margin: EdgeInsets.only(top: 10.h),
      padding: EdgeInsets.all(10.r),
      decoration: BoxDecoration(
        color: AppTheme.tint.withValues(alpha: .28),
        borderRadius: BorderRadius.circular(14.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          _label(title),
          SizedBox(height: 8.h),
          ...children,
        ],
      ),
    );
  }

  // 1. the offer: the board's primary tab, so always exactly one.
  Widget _offerChoice() {
    return Row(
      children: <Widget>[
        for (final ListingOfferGroup group in ListingOfferGroup.values) ...<Widget>[
          if (group != ListingOfferGroup.values.first) SizedBox(width: 6.w),
          Expanded(
            child: _pill(
              group.label,
              _draft.offerGroup == group,
              () => _setDraft(_draft.copyWith(offerGroup: group)),
              key: ValueKey<String>('offer-${group.name}'),
            ),
          ),
        ],
      ],
    );
  }

  // 1b. «مدة الإيجار», the rent tab's: the six periods in the form's words («باليوم»), and «الكل».
  Widget _periodChoice() {
    final ListingPriceUnit? period = _draft.ranges.period;
    return _wrap(<Widget>[
      _pill('الكل', period == null, () => _setDraft(_draft.withPeriod(null)), key: const ValueKey<String>('period-any')),
      for (final ListingPriceUnit p in kListingPeriods)
        _pill(listingPeriodWords(p)!.chip, period == p, () => _setDraft(_draft.withPeriod(p)), key: ValueKey<String>('period-${p.name}')),
    ]);
  }

  /// What «حسب السعر» says on the rent tab before a period is chosen, in place of the price orders and the range.
  Widget _priceNeedsPeriod() => Text(
        'اختر مدة الإيجار لترتيب الأسعار',
        key: const ValueKey<String>('market-price-needs-period'),
        style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary),
      );

  // 3b. «وحدة البيع», the sale tab's once one type is chosen: its units, as they stand beside a number («طن»), and «الكل».
  Widget _unitChoice() {
    final String unit = _draft.ranges.unit;
    return _wrap(<Widget>[
      _pill('الكل', unit.isEmpty, () => _setDraft(_draft.withUnit('')), key: const ValueKey<String>('unit-any')),
      for (final String u in _draft.unitChoices)
        _pill(listingUnitPill(u), unit == u, () => _setDraft(_draft.withUnit(u)), key: ValueKey<String>('unit-$u')),
    ]);
  }

  // 2. the place: المنطقة ← المدينة ← الحي, through the app's one place picker.
  Widget _placeField() {
    final bool set = _draft.hasPlace;
    return InkWell(
      key: const ValueKey<String>('marketFiltersPlace'),
      onTap: _pickPlace,
      borderRadius: BorderRadius.circular(14.r),
      child: Container(
        padding: EdgeInsetsDirectional.fromSTEB(12.w, 4.h, 4.w, 4.h),
        constraints: BoxConstraints(minHeight: 46.h),
        decoration: BoxDecoration(
          color: set ? AppTheme.tint.withValues(alpha: .5) : AppTheme.card,
          borderRadius: BorderRadius.circular(14.r),
          border: Border.all(color: set ? AppTheme.accent : AppTheme.border),
        ),
        child: Row(
          children: <Widget>[
            Icon(Icons.location_on_outlined, size: 18.r, color: AppTheme.accent),
            SizedBox(width: 8.w),
            Expanded(
              child: Text(
                _draft.placeLabel,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 13.r,
                  fontWeight: set ? FontWeight.bold : FontWeight.normal,
                  color: set ? AppTheme.textPrimary : AppTheme.textSecondary,
                ),
              ),
            ),
            if (set)
              IconButton(
                tooltip: 'كل المناطق',
                visualDensity: VisualDensity.compact,
                icon: Icon(Icons.close_rounded, size: 18.r, color: AppTheme.textSecondary),
                onPressed: () => setState(() => _draft = _draft.copyWith(city: '', district: '')),
              )
            else
              Padding(
                padding: EdgeInsets.all(8.r),
                child: Icon(Icons.arrow_drop_down_rounded, size: 22.r, color: AppTheme.textFaint),
              ),
          ],
        ),
      ),
    );
  }

  // 3. the category: the family (navigation), then its groups, then — inside the group chosen —
  // its types. A hundred and forty-odd types in one flat wrap is not a picker anybody reads.
  Widget _categoryChoice() {
    final ListingGroup? group = marketCategoryGroup(_draft.category);
    final ListingFamily? family = _family;
    final ListingOfferGroup tab = _draft.offerGroup;
    void choose(String filter) => _setDraft(_draft.copyWith(category: filter));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        _wrap(<Widget>[
          _pill('الكل', family == null, () {
            _family = null;
            _setDraft(_draft.copyWith(category: ''));
          }, key: const ValueKey<String>('family-all')),
          // The rent tab draws only what is hired: a family, a group or a type with nothing for rent is not offered there.
          for (final ListingFamily f in ListingFamily.values)
            if (_familyOffered(f))
              _pill(f.label, family == f, () {
                if (family == f) return;
                _family = f;
                // A group of another family is not a narrowing of this one.
                _setDraft(_draft.copyWith(category: ''));
              }, key: ValueKey<String>('family-${f.name}')),
        ]),
        if (family != null)
          _subPanel('فئات ${family.label}', <Widget>[
            if (group == null) ...<Widget>[
              Text(
                'اختر فئة لتضييق النتائج',
                key: const ValueKey<String>('family-hint'),
                style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
              ),
              SizedBox(height: 8.h),
            ],
            _wrap(<Widget>[
              for (final ListingGroup g in groupsInFamily(family))
                if (marketCategoryOffered(g.name, tab))
                  _pill(g.label, group == g, () => choose(g.name), key: ValueKey<String>('group-${g.name}')),
            ]),
          ]),
        if (group != null && family == group.family)
          _subPanel('أنواع ${group.label}', <Widget>[
            _wrap(<Widget>[
              _pill('الكل', _draft.category == group.name, () => choose(group.name),
                  key: const ValueKey<String>('type-group-all')),
              for (final ListingTypeSpec type in typesInGroup(group))
                if (marketCategoryOffered(type.key, tab))
                  _pill(type.label, _draft.category == type.key, () => choose(type.key),
                      key: ValueKey<String>('type-${type.key}')),
            ]),
          ]),
      ],
    );
  }

  // 4. the condition: what a buyer asks first. «لم تُذكر» is not offered: nobody shops for it.
  Widget _conditionChoice() {
    return _wrap(<Widget>[
      _pill('الكل', _draft.condition == null, () => setState(() => _draft = _draft.copyWith(clearCondition: true)),
          key: const ValueKey<String>('condition-any')),
      for (final ListingCondition c in ListingCondition.values)
        if (c != ListingCondition.unstated)
          _pill(c.label, _draft.condition == c, () => setState(() => _draft = _draft.copyWith(condition: c)),
              key: ValueKey<String>('condition-${c.name}')),
    ]);
  }

  // 5. the time: posted within.
  Widget _sinceChoice() {
    return _wrap(<Widget>[
      for (final PostedSince option in kPostedSinceOptions)
        _pill(option.label, _draft.since == option, () => setState(() => _draft = _draft.copyWith(since: option)),
            key: ValueKey<String>('since-${option.days}')),
    ]);
  }

  static const Map<ListingSort, String> _sortTitle = <ListingSort, String>{
    ListingSort.newest: 'الأحدث أولًا',
    ListingSort.oldest: 'الأقدم أولًا',
    ListingSort.cheapest: 'من الأقل سعرًا إلى الأعلى',
    ListingSort.dearest: 'من الأعلى سعرًا إلى الأقل',
  };

  static const Map<ListingSort, IconData> _sortIcon = <ListingSort, IconData>{
    ListingSort.newest: Icons.update_rounded,
    ListingSort.oldest: Icons.history_rounded,
    ListingSort.cheapest: Icons.trending_up_rounded,
    ListingSort.dearest: Icons.trending_down_rounded,
  };

  /// One order, as a row with a radio mark: exactly one is always chosen.
  Widget _sortOption(ListingSort sort) {
    final bool selected = _draft.sort == sort;
    return Semantics(
      key: ValueKey<String>('sort-${sort.name}'),
      selected: selected,
      button: true,
      child: InkWell(
        onTap: () => setState(() => _draft = _draft.copyWith(sort: sort)),
        borderRadius: BorderRadius.circular(14.r),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 140),
          padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 11.h),
          decoration: BoxDecoration(
            color: selected ? AppTheme.tint.withValues(alpha: .5) : AppTheme.card,
            borderRadius: BorderRadius.circular(14.r),
            border: Border.all(color: selected ? AppTheme.accent : AppTheme.border, width: selected ? 1.4 : 1),
          ),
          child: Row(
            children: <Widget>[
              Icon(_sortIcon[sort], size: 18.r, color: selected ? AppTheme.accent : AppTheme.textFaint),
              SizedBox(width: 10.w),
              Expanded(
                child: Text(
                  _sortTitle[sort]!,
                  style: TextStyle(
                    fontSize: 13.r,
                    fontWeight: selected ? FontWeight.bold : FontWeight.normal,
                    color: selected ? AppTheme.textPrimary : AppTheme.textSecondary,
                  ),
                ),
              ),
              Icon(
                selected ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded,
                size: 20.r,
                color: selected ? AppTheme.accent : AppTheme.textFaint,
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// «من» and «إلى», and under them what is wrong with them: one red line for each price box that holds a text the sheet cannot apply (labelled
  /// «أقل سعر: » or «أعلى سعر: », min first, each at its own key), or the one line when «من» is the larger. The two cannot show together: «من above إلى»
  /// is said only of two readable boxes.
  Widget _priceSpan() {
    final String? error = _priceError;
    final AmountBoxReading min = _priceReading(_priceMin), max = _priceReading(_priceMax);
    final String? minLine = _priceLine('أقل سعر', min), maxLine = _priceLine('أعلى سعر', max);
    final TextStyle lineStyle = TextStyle(fontSize: 11.5.r, color: Colors.red.shade700);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Row(
          children: <Widget>[
            Expanded(
              child: _priceField(_priceMin, 'من', const ValueKey<String>('price-min'), invalid: error != null || minLine != null),
            ),
            SizedBox(width: 10.w),
            Expanded(
              child: _priceField(_priceMax, 'إلى', const ValueKey<String>('price-max'), invalid: error != null || maxLine != null),
            ),
          ],
        ),
        if (error != null) ...<Widget>[
          SizedBox(height: 6.h),
          Text(error, style: lineStyle),
        ],
        if (minLine != null) ...<Widget>[
          SizedBox(height: 6.h),
          Text(minLine, key: const ValueKey<String>('market-price-sentence-min'), style: lineStyle),
        ],
        if (maxLine != null) ...<Widget>[
          SizedBox(height: 6.h),
          Text(maxLine, key: const ValueKey<String>('market-price-sentence-max'), style: lineStyle),
        ],
      ],
    );
  }

  OutlineInputBorder _border(bool invalid) => OutlineInputBorder(
        borderRadius: BorderRadius.circular(12.r),
        borderSide: BorderSide(color: invalid ? Colors.red.shade400 : AppTheme.border),
      );

  /// The look of the sheet's number boxes: a hint, the unit after the number, and a red border while [invalid].
  InputDecoration _boxDecoration(String hint, String unit, bool invalid) {
    final OutlineInputBorder border = _border(invalid);
    return InputDecoration(
      isDense: true,
      hintText: hint,
      hintTextDirection: TextDirection.rtl,
      suffixText: unit.isEmpty ? null : unit,
      suffixStyle: _unitStyle(),
      contentPadding: EdgeInsets.symmetric(horizontal: _boxPadding(), vertical: 11.h),
      border: border,
      enabledBorder: border,
      focusedBorder: border.copyWith(
        borderSide: BorderSide(color: invalid ? Colors.red.shade400 : AppTheme.accent, width: 1.4),
      ),
    );
  }

  /// The style of a box's unit («ريال») and the box's padding at each side: the decoration draws them, and the price box counts them out of its room.
  TextStyle _unitStyle() => TextStyle(fontSize: 11.r, color: AppTheme.textFaint);
  double _boxPadding() => 10.w;

  /// A box of whole riyals (K1, offrw MONEY): never refuses a key and has no length limit, groups a text it can read cleanly as it is typed
  /// («4500» is «4,500»), and KEEPS a text it cannot read as typed so [_priceLine] can name it. The digits of every script and «٫» are folded to 0-9 and
  /// «.» one for one. The quantity box is not one: it keeps [_numberField].
  ///
  /// Its digits are sized so that the ceiling, «100,000,000,000», is drawn whole at the phone's large text (goods E13): at text ×1.3 it was cut by 4-6 px,
  /// and at ×1.5, typed and left, it drew «0,000,000,000».
  Widget _priceField(TextEditingController controller, String hint, Key key, {required bool invalid}) {
    return NumberBoxFit(
      wholeText: widestLegalNumberText(places: 0, max: MarketRanges.maxPrice),
      base: 13.r,
      // The text's room, as the decorator leaves it: the padding and gap on each side, the unit «ريال» (laid out even while it is hidden), and the cursor.
      reserved: (BuildContext context) =>
          2 * (_boxPadding() + numberBoxInputGap(context)) +
          numberBoxTextWidth(context, 'ريال', DefaultTextStyle.of(context).style.merge(_unitStyle())) +
          kNumberBoxCaret,
      builder: (BuildContext context, double fontSize) => TextField(
        key: key,
        controller: controller,
        keyboardType: TextInputType.number,
        textInputAction: TextInputAction.done,
        textDirection: TextDirection.ltr,
        textAlign: TextAlign.left,
        inputFormatters: const <TextInputFormatter>[RiyalAmountFormatter()],
        style: TextStyle(fontSize: fontSize),
        decoration: _boxDecoration(hint, 'ريال', invalid),
      ),
    );
  }

  Widget _numberField(
    TextEditingController controller,
    String hint,
    String unit,
    int maxDigits,
    bool invalid,
    Key key,
  ) {
    return TextField(
      key: key,
      controller: controller,
      keyboardType: TextInputType.number,
      textInputAction: TextInputAction.done,
      textDirection: TextDirection.ltr,
      textAlign: TextAlign.left,
      inputFormatters: <TextInputFormatter>[GroupedDigitsFormatter(maxDigits)],
      style: TextStyle(fontSize: 13.r),
      decoration: _boxDecoration(hint, unit, invalid),
    );
  }

  // «المزيد من الفلاتر»: the quantity, the brand and delivery.
  Widget _moreSection() {
    final int applied = <bool>[
      _number(_qty, MarketRanges.maxQty) != null,
      MarketRanges.typedBrand(_brand.text).isNotEmpty,
      _deliveryOnly,
    ].where((bool on) => on).length;
    final OutlineInputBorder border = _border(false);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        InkWell(
          key: const ValueKey<String>('marketFiltersMore'),
          onTap: () => setState(() => _moreOpen = !_moreOpen),
          borderRadius: BorderRadius.circular(12.r),
          child: Padding(
            padding: EdgeInsets.symmetric(vertical: 10.h),
            child: Row(
              children: <Widget>[
                Icon(Icons.tune_rounded, size: 18.r, color: AppTheme.accent),
                SizedBox(width: 6.w),
                Text(
                  'المزيد من الفلاتر',
                  style: TextStyle(fontSize: 14.5.r, fontWeight: FontWeight.bold, color: AppTheme.accent),
                ),
                if (applied > 0) ...<Widget>[
                  SizedBox(width: 6.w),
                  _badge(applied),
                ],
                const Spacer(),
                AnimatedRotation(
                  turns: _moreOpen ? .5 : 0,
                  duration: const Duration(milliseconds: 160),
                  child: Icon(Icons.keyboard_arrow_down_rounded, size: 22.r, color: AppTheme.textSecondary),
                ),
              ],
            ),
          ),
        ),
        if (_moreOpen) ...<Widget>[
          SizedBox(height: 6.h),
          // A hire has no quantity; a wish's is what it asks for.
          if (_draft.offersQty)
            _block(
              _draft.offerGroup == ListingOfferGroup.wanted ? 'الكمية المطلوبة على الأقل' : 'الكمية المتوفرة على الأقل',
              Icons.inventory_2_outlined,
              _numberField(_qty, 'مثال: 50', '', 8, false, const ValueKey<String>('qty-min')),
            ),
          _block(
            'الماركة',
            Icons.local_offer_outlined,
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                TextField(
                  key: const ValueKey<String>('brand-field'),
                  controller: _brand,
                  textInputAction: TextInputAction.done,
                  maxLength: MarketRanges.maxBrand,
                  style: TextStyle(fontSize: 13.r),
                  decoration: InputDecoration(
                    isDense: true,
                    counterText: '',
                    hintText: 'مثال: كاتربيلر',
                    contentPadding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 11.h),
                    border: border,
                    enabledBorder: border,
                    focusedBorder: border.copyWith(borderSide: BorderSide(color: AppTheme.accent, width: 1.4)),
                    suffixIcon: _brand.text.isEmpty
                        ? null
                        : IconButton(
                            tooltip: 'مسح الماركة',
                            icon: Icon(Icons.close_rounded, size: 18.r),
                            onPressed: _brand.clear,
                          ),
                  ),
                ),
                SizedBox(height: 5.h),
                Text(
                  // No guillemets: around a word in a right-to-left line they are mirrored and read back to front.
                  'يكفي أول حروف الاسم، مثلًا: كاتر',
                  style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
                ),
              ],
            ),
          ),
          // A wish delivers nothing.
          if (_draft.offersDelivery)
            Semantics(
              key: const ValueKey<String>('delivery-switch'),
              toggled: _deliveryOnly,
              child: SwitchListTile(
                contentPadding: EdgeInsets.zero,
                value: _deliveryOnly,
                activeThumbColor: AppTheme.accent,
                secondary: Icon(Icons.local_shipping_outlined, size: 18.r, color: AppTheme.textSecondary),
                title: Text(
                  'التوصيل متوفر فقط',
                  style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
                ),
                onChanged: (bool v) => setState(() => _deliveryOnly = v),
              ),
            ),
        ],
      ],
    );
  }

  Widget _badge(int n) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 1.h),
      decoration: BoxDecoration(color: AppTheme.accent, borderRadius: BorderRadius.circular(999)),
      child: Text('$n', style: TextStyle(fontSize: 10.r, fontWeight: FontWeight.bold, color: Colors.white)),
    );
  }
}
