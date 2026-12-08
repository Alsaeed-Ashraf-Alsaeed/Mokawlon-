// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/amount_box_text.dart';
import '../../../data/form_number_text.dart' show FormNumberReading, NumberBoxKind, NumberTextProblem, numberBoxSentence, readFormNumber;
import '../../../data/listings/market_ranges.dart' show kMarketPriceRangeSentence;
import '../../../data/posted_since.dart';
import '../../../data/properties/board_filters.dart';
import '../../../data/properties/board_ranges.dart';
import '../../../data/properties/property_schema.dart';
import '../../../data/properties/type_filters.dart';
import '../../../styles/app_theme.dart';
import '../filters_count_badge.dart';
import '../marketplace/form_number_formatter.dart' show FormNumberFormatter;
import '../number_box_fit.dart';
import '../place_picker.dart';
import '../quotes/riyal_amount_box.dart' show RiyalAmountFormatter;

/// The drawer's area block in the ONE type's own words («مساحة الأرض», «مساحة الشقة»), or null when the type is asked
/// no area ([boardTypeHasArea]: a bed, a parking bay, an advertising board), and the block is hidden. A group, every
/// type, and a «مطلوب» ad (whose area is what the seeker needs) read «المساحة». The drawer's words, so they live here.
String? boardAreaLabel(String typeFilter, PropertyOfferGroup group) {
  if (!boardTypeHasArea(typeFilter)) return null;
  final AreaQuestion? area = kPropertyTypes[typeFilter]?.area;
  return area == null || group == PropertyOfferGroup.wanted ? 'المساحة' : area.label;
}

/// Opens the board's one drawer of filters and orders (owner, 17 Nov 2026): «الفلترة» — the offer,
/// the place, the type, the area, the rooms, the time — then «الترتيب» — by time, by price, and the price from–to — and
/// «المزيد من الفلاتر» for the bathrooms and the floors.
///
/// The area and the rooms are in the open section, after the type and its own filters (owner, 27 Nov 2026, «add them»:
/// they were built, but shut behind «المزيد من الفلاتر», and read as missing).
///
/// Once ONE type is picked, its own questions follow the type as «مواصفات {النوع}», and the area, rooms, bathrooms
/// and floors are the type's (owner, 19 Nov 2026: «the filters should show the filters that are linked to that type
/// only»): a bed space shows no area and no rooms, and is not offered under للبيع at all ([typeFiltersFor]).
///
/// Everything in it is a draft: nothing reaches the board until «عرض النتائج», which pops the
/// whole set at once (one read, not one per tap). Closing it any other way pops null and changes
/// nothing. The number of filters held is in the header, apart from that button ([FiltersCountBadge]): inside it
/// the number read as a count of results (owner, 27 Nov 2026, item 52).
Future<BoardFilters?> showBoardFiltersSheet(BuildContext context, {required BoardFilters initial}) {
  return showModalBottomSheet<BoardFilters>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: AppTheme.surface,
    shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22.r))),
    builder: (BuildContext _) => BoardFiltersSheet(initial: initial),
  );
}

class BoardFiltersSheet extends StatefulWidget {
  const BoardFiltersSheet({super.key, required this.initial});

  final BoardFilters initial;

  @override
  State<BoardFiltersSheet> createState() => _BoardFiltersSheetState();
}

class _BoardFiltersSheetState extends State<BoardFiltersSheet> {
  /// The offer, place, type, time and order. The ranges live in the fields and chips below and
  /// join it only in [_result].
  late BoardFilters _draft = widget.initial;

  late final TextEditingController _priceMin = _field(widget.initial.ranges.priceMin);
  late final TextEditingController _priceMax = _field(widget.initial.ranges.priceMax);
  late final TextEditingController _areaMin = _field(widget.initial.ranges.areaMin, grouped: false);
  late final TextEditingController _areaMax = _field(widget.initial.ranges.areaMax, grouped: false);
  late int? _rooms = widget.initial.ranges.rooms;
  late int? _baths = widget.initial.ranges.baths;

  /// «المزيد من الفلاتر» (the bathrooms and the floors) opens by itself when something in it is applied: a closed
  /// section must never hide a filter that is narrowing the board. The area and the rooms are not in it any more.
  late bool _moreOpen = widget.initial.hasBaths || widget.initial.specs.values.containsKey('floors');

  /// A box opened on what is applied. A price box is written grouped («1,250,000», what its formatter writes as a price is typed); an AREA box is
  /// written in plain digits, because it groups nothing as it is typed and a «1,20» left by a digit deleted from «1,200» would be a held text, not a number.
  TextEditingController _field(int? value, {bool grouped = true}) {
    final TextEditingController c = TextEditingController(text: value == null ? '' : (grouped ? groupDigits(value) : '$value'));
    c.addListener(_onTyped);
    return c;
  }

  void _onTyped() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    for (final TextEditingController c in <TextEditingController>[_priceMin, _priceMax, _areaMin, _areaMax]) {
      c.removeListener(_onTyped);
      c.dispose();
    }
    super.dispose();
  }

  /// What a PRICE box holds, read the way every box of riyals is read (K1, `readAmountBox`, as the goods drawer's price boxes do): a text it cannot read is kept
  /// as typed and named, never turned into another number («4,5» was 45, «10.5» was 105, «10.000» was 10,000, and a 12th digit applied a tenth).
  /// The ceiling is the board's own ([BoardRanges.maxPrice]).
  AmountBoxReading _priceReading(TextEditingController c) => readAmountBox(c.text, NumberBoxKind.whole, max: BoardRanges.maxPrice);

  /// The price the board is asked for: the reader's own number, and only where the box is READABLE (the reader also gives 10 for «10.000», and sending it is
  /// the ÷1000). Zero is readable and means no filter, as it always did ([boardWholeNumber] still drops a stored or URL value that is 0 or past the bound).
  static int? _priceOf(AmountBoxReading r) => r.state == AmountBoxState.readable && r.value! > 0 ? r.value!.toInt() : null;

  /// What an AREA box holds: not riyals, so no unit word is read and no grouping is written, but a whole number all the same, read by the shared reader
  /// (`readFormNumber(text, NumberBoxKind.whole)`). [problem] is what the reader names («4,5» a mark, «1.2.3» a second point, «10.5» and «10.000» a fraction);
  /// a lone point has no reading at all and is named as a point. [value] is the number only where there is no problem.
  ({int? value, NumberTextProblem? problem, bool over}) _areaReading(TextEditingController c) {
    final FormNumberReading r = readFormNumber(c.text, NumberBoxKind.whole);
    if (r.problem != null) return (value: null, problem: r.problem, over: false);
    final num? n = r.value;
    if (n == null || !n.isFinite) return (value: null, problem: c.text.trim().isEmpty ? null : NumberTextProblem.point, over: false);
    if (n > BoardRanges.maxArea) return (value: null, problem: null, over: true);
    return (value: n.toInt(), problem: null, over: false);
  }

  bool _areaBoxHeld(TextEditingController c) {
    final ({int? value, NumberTextProblem? problem, bool over}) r = _areaReading(c);
    return r.problem != null || r.over;
  }

  /// The area the board is asked for: the reader's number through [boardWholeNumber] (a zero is no filter; a number past [BoardRanges.maxArea] is dropped
  /// there, and its box is HELD with [kBoardAreaRangeSentence] under it, so «عرض النتائج» never applies it).
  int? _areaOf(TextEditingController c) {
    final int? n = _areaReading(c).value;
    return n == null ? null : boardWholeNumber('$n', BoardRanges.maxArea);
  }

  /// The steps of «عدد الغرف» and «دورات المياه» under the type and the tab picked; none = the chips are not shown
  /// ([boardCountSteps]).
  List<int> get _roomSteps => boardCountSteps(_draft.typeFilter, _draft.offerGroup, 'rooms');
  List<int> get _bathSteps => boardCountSteps(_draft.typeFilter, _draft.offerGroup, 'baths');

  /// The area block's title in the type's words, or null when the type is asked no area ([boardAreaLabel]).
  String? get _areaLabel => boardAreaLabel(_draft.typeFilter, _draft.offerGroup);

  /// The picked type's filter that a count chip row reads ([TypeFilter.countParam] `rooms`, `baths` or `floors`), for
  /// its own words and steps; null for a group, every type, or a type whose list has no such count.
  TypeFilter? _countFilter(String param) {
    for (final TypeFilter f in typeFiltersFor(_draft.typeFilter, _draft.offerGroup)) {
      if (f.countParam == param) return f;
    }
    return null;
  }

  /// What the fields and chips hold. An area, rooms or bathrooms under a type that has none would match nothing:
  /// [_result]'s copyWith drops them ([boardRangesFor]), the one rule the cubit's tab tap runs too.
  BoardRanges get _typedRanges => BoardRanges(
        priceMin: _priceOf(_priceReading(_priceMin)),
        priceMax: _priceOf(_priceReading(_priceMax)),
        areaMin: _areaOf(_areaMin),
        areaMax: _areaOf(_areaMax),
        rooms: _rooms,
        baths: _baths,
      );

  BoardFilters get _result => _draft.copyWith(ranges: _typedRanges);

  /// Plain words, no quotation marks: guillemets around «من» and «إلى» in a right-to-left line
  /// are mirrored and read back to front.
  /// Only two READABLE boxes can disagree: a held box says its own line ([_priceLine], [_areaLine]) and never feeds this one.
  static String? _spanError(int? min, int? max, String what) =>
      min != null && max != null && min > max ? 'الحد الأدنى $what أكبر من الحد الأعلى' : null;

  String? get _priceError => _spanError(_priceOf(_priceReading(_priceMin)), _priceOf(_priceReading(_priceMax)), 'للسعر');
  /// Only while the area is shown: an error in a hidden block would hold «عرض النتائج» shut with nothing to fix.
  String? get _areaError => _areaLabel == null ? null : _spanError(_areaOf(_areaMin), _areaOf(_areaMax), 'للمساحة');

  /// A price box that holds a text the sheet cannot apply as the number written: the board would be filtered by less than the person typed, or by another
  /// number, with nothing said.
  bool get _priceHeld => amountBoxHoldsProblem(_priceReading(_priceMin).state) || amountBoxHoldsProblem(_priceReading(_priceMax).state);

  /// The same of the area boxes, and only while the area is shown (a held text in a block that is not there holds nothing shut).
  bool get _areaHeld => _areaLabel != null && (_areaBoxHeld(_areaMin) || _areaBoxHeld(_areaMax));

  bool get _valid => _priceError == null && _areaError == null && !_priceHeld && !_areaHeld;

  /// The line under the price row for a HELD price box, labelled with the box's own name so two held boxes are two lines that say which is which: K1's
  /// sentence, and for a number past the board's ceiling the range with the board's own (`kMarketPriceRangeSentence`, goods': the property board's ceiling is
  /// the same 100,000,000,000; K1's own names 100,000,000, false here). Null where the box is blank or readable. Zero is valid (it is no filter).
  String? _priceLine(String label, AmountBoxReading r) {
    final String? sentence = r.state == AmountBoxState.overRange ? kMarketPriceRangeSentence : amountBoxSentence(r.state, zeroValid: true);
    return sentence == null ? null : '$label: $sentence';
  }

  /// The line under the area row for a HELD area box, in the same shape, labelled «أقل مساحة: » or «أعلى مساحة: »: a fraction in the forms' own words
  /// («{label}: أدخل رقمًا صحيحًا بلا كسور»), a mark or a second point in the shared reader's ([numberBoxSentence]), a number past [BoardRanges.maxArea] with
  /// [kBoardAreaRangeSentence]. Null where the box is blank or readable.
  String? _areaLine(String label, TextEditingController c) {
    final ({int? value, NumberTextProblem? problem, bool over}) r = _areaReading(c);
    if (r.over) return '$label: $kBoardAreaRangeSentence';
    final NumberTextProblem? problem = r.problem;
    if (problem == null) return null;
    return problem == NumberTextProblem.fraction ? '$label: أدخل رقمًا صحيحًا بلا كسور' : numberBoxSentence(problem, NumberBoxKind.whole, label: label);
  }

  void _clearAll() {
    setState(() {
      _draft = _draft.cleared();
      for (final TextEditingController c in <TextEditingController>[_priceMin, _priceMax, _areaMin, _areaMax]) {
        c.clear();
      }
      _rooms = null;
      _baths = null;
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
    final BoardFilters result = _result;
    // A held text is something to clear too (its box is not an applied filter, so the read ranges alone leave «مسح الكل» dead); an area text only while the
    // area is shown.
    final bool canClear = result != result.cleared() ||
        _priceMin.text.isNotEmpty ||
        _priceMax.text.isNotEmpty ||
        (_areaLabel != null && (_areaMin.text.isNotEmpty || _areaMax.text.isNotEmpty));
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
                key: const ValueKey<String>('boardFiltersBody'),
                padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 24.h),
                children: <Widget>[
                  _sectionTitle('الفلترة', Icons.filter_alt_outlined),
                  _block('نوع العرض', Icons.sell_outlined, _offerChoice()),
                  _block('الموقع', Icons.place_outlined, _placeField()),
                  _block('نوع العقار', Icons.category_outlined, _typeChoice()),
                  _typeSpecsBlock(),
                  _areaBlock(),
                  _roomsBlock(),
                  _block('تاريخ النشر', Icons.schedule_rounded, _sinceChoice()),
                  SizedBox(height: 6.h),
                  _sectionTitle('الترتيب', Icons.swap_vert_rounded),
                  _block(
                    'حسب الوقت',
                    Icons.access_time_rounded,
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        _sortOption(PropertySort.newest),
                        SizedBox(height: 8.h),
                        _sortOption(PropertySort.oldest),
                      ],
                    ),
                  ),
                  _block(
                    'حسب السعر',
                    Icons.payments_outlined,
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        _sortOption(PropertySort.priceAsc),
                        SizedBox(height: 8.h),
                        _sortOption(PropertySort.priceDesc),
                        if (_draft.sort == PropertySort.priceAsc || _draft.sort == PropertySort.priceDesc) ...<Widget>[
                          SizedBox(height: 6.h),
                          Text(
                            'الإعلانات التي بلا سعر تظهر في آخر القائمة',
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
            _footer(),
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
                    if (count > 0) ...<Widget>[
                      SizedBox(width: 6.w),
                      FiltersCountBadge(key: const ValueKey<String>('boardFiltersCount'), count: count),
                    ],
                  ],
                ),
              ),
              TextButton(
                key: const ValueKey<String>('boardFiltersClear'),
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

  Widget _footer() {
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
          key: const ValueKey<String>('boardFiltersApply'),
          // Read at the press, not from the last build: a field typed into and the button tapped in the same frame would otherwise apply the draft as it stood
          // before the typing. `_valid` is asked again here for the same reason: it decided only whether the button was DRAWN ready, and a key that makes a box
          // held (or the pair backwards) can land after that frame, so `_result` would drop the held box and apply the rest, silently.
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
  Widget _pill(String label, bool selected, VoidCallback onTap, {Key? key, TextDirection? direction}) {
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
            textDirection: direction,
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

  // 1. the offer: the board's primary tab, so always exactly one.
  Widget _offerChoice() {
    return Row(
      children: <Widget>[
        for (final PropertyOfferGroup group in PropertyOfferGroup.values) ...<Widget>[
          if (group != PropertyOfferGroup.values.first) SizedBox(width: 6.w),
          Expanded(
            child: _pill(
              group.label,
              _draft.offerGroup == group,
              () => setState(() => _draft = _draft.copyWith(offerGroup: group)),
              key: ValueKey<String>('offer-${group.name}'),
            ),
          ),
        ],
      ],
    );
  }

  // 2. the place: المنطقة ← المدينة ← الحي, through the app's one place picker.
  Widget _placeField() {
    final bool set = _draft.hasPlace;
    return InkWell(
      key: const ValueKey<String>('boardFiltersPlace'),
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

  // 3. the type: a group, then — inside the group chosen — one of its types. Only what the tab can hold: a bed space
  //    is never for sale, an off-plan project never for rent, and a group with no type under the tab is not shown.
  Widget _typeChoice() {
    final PropertyGroup? group = boardTypeGroup(_draft.typeFilter);
    final PropertyOfferGroup offer = _draft.offerGroup;
    void choose(String filter) => setState(() => _draft = _draft.copyWith(typeFilter: filter));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        _wrap(<Widget>[
          _pill('الكل', group == null, () => choose(''), key: const ValueKey<String>('type-all')),
          for (final PropertyGroup g in PropertyGroup.values)
            if (typeFilterOfferedUnder(g.name, offer))
              _pill(g.label, group == g, () => choose(g.name), key: ValueKey<String>('type-${g.name}')),
        ]),
        if (group != null) ...<Widget>[
          SizedBox(height: 10.h),
          Container(
            padding: EdgeInsets.all(10.r),
            decoration: BoxDecoration(
              color: AppTheme.tint.withValues(alpha: .28),
              borderRadius: BorderRadius.circular(14.r),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                _label('أنواع ${group.label}'),
                SizedBox(height: 8.h),
                _wrap(<Widget>[
                  _pill('الكل', _draft.typeFilter == group.name, () => choose(group.name),
                      key: const ValueKey<String>('type-group-all')),
                  for (final PropertyTypeSpec type in typesInGroup(group))
                    if (typeFilterOfferedUnder(type.key, offer))
                      _pill(type.label, _draft.typeFilter == type.key, () => choose(type.key),
                          key: ValueKey<String>('type-${type.key}')),
                ]),
              ],
            ),
          ),
        ],
      ],
    );
  }

  // 4. the time: posted within.
  Widget _sinceChoice() {
    return _wrap(<Widget>[
      for (final PostedSince option in kPostedSinceOptions)
        _pill(option.label, _draft.since == option, () => setState(() => _draft = _draft.copyWith(since: option)),
            key: ValueKey<String>('since-${option.days}')),
    ]);
  }

  static const Map<PropertySort, String> _sortTitle = <PropertySort, String>{
    PropertySort.newest: 'الأحدث أولًا',
    PropertySort.oldest: 'الأقدم أولًا',
    PropertySort.priceAsc: 'من الأقل سعرًا إلى الأعلى',
    PropertySort.priceDesc: 'من الأعلى سعرًا إلى الأقل',
  };

  static const Map<PropertySort, IconData> _sortIcon = <PropertySort, IconData>{
    PropertySort.newest: Icons.update_rounded,
    PropertySort.oldest: Icons.history_rounded,
    PropertySort.priceAsc: Icons.trending_up_rounded,
    PropertySort.priceDesc: Icons.trending_down_rounded,
  };

  /// One order, as a row with a radio mark: exactly one is always chosen.
  Widget _sortOption(PropertySort sort) {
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

  /// «من» and «إلى», and under them what is wrong with them: one red line for each box that holds a text the sheet cannot apply (labelled by the box,
  /// min first, each at its own key `board-{id}-sentence-min` / `-max`), or the one line when «من» is the larger. The two cannot show together: «من above إلى»
  /// is said only of two readable boxes.
  Widget _span({
    required Widget minBox,
    required Widget maxBox,
    required String id,
    required String? error,
    required String? minLine,
    required String? maxLine,
  }) {
    final TextStyle lineStyle = TextStyle(fontSize: 11.5.r, color: Colors.red.shade700);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Row(
          children: <Widget>[
            Expanded(child: minBox),
            SizedBox(width: 10.w),
            Expanded(child: maxBox),
          ],
        ),
        if (error != null) ...<Widget>[
          SizedBox(height: 6.h),
          Text(error, style: lineStyle),
        ],
        if (minLine != null) ...<Widget>[
          SizedBox(height: 6.h),
          Text(minLine, key: ValueKey<String>('board-$id-sentence-min'), style: lineStyle),
        ],
        if (maxLine != null) ...<Widget>[
          SizedBox(height: 6.h),
          Text(maxLine, key: ValueKey<String>('board-$id-sentence-max'), style: lineStyle),
        ],
      ],
    );
  }

  /// The price pair: both boxes read by [_priceReading], a held one red with its own line ([_priceLine]).
  Widget _priceSpan() {
    final String? minLine = _priceLine('أقل سعر', _priceReading(_priceMin)), maxLine = _priceLine('أعلى سعر', _priceReading(_priceMax));
    final bool backwards = _priceError != null;
    return _span(
      minBox: _priceField(_priceMin, 'من', const ValueKey<String>('price-min'), invalid: backwards || minLine != null),
      maxBox: _priceField(_priceMax, 'إلى', const ValueKey<String>('price-max'), invalid: backwards || maxLine != null),
      id: 'price',
      error: _priceError,
      minLine: minLine,
      maxLine: maxLine,
    );
  }

  /// The area pair: both boxes read by [_areaReading], a held one red with its own line ([_areaLine]).
  Widget _areaSpan() {
    final String? minLine = _areaLine('أقل مساحة', _areaMin), maxLine = _areaLine('أعلى مساحة', _areaMax);
    final bool backwards = _areaError != null;
    return _span(
      minBox: _areaField(_areaMin, 'من', const ValueKey<String>('area-min'), invalid: backwards || minLine != null),
      maxBox: _areaField(_areaMax, 'إلى', const ValueKey<String>('area-max'), invalid: backwards || maxLine != null),
      id: 'area',
      error: _areaError,
      minLine: minLine,
      maxLine: maxLine,
    );
  }

  /// The look of the sheet's number boxes: a hint, the unit after the number, and a red border while [invalid].
  InputDecoration _boxDecoration(String hint, String unit, bool invalid) {
    final OutlineInputBorder border = OutlineInputBorder(
      borderRadius: BorderRadius.circular(12.r),
      borderSide: BorderSide(color: invalid ? Colors.red.shade400 : AppTheme.border),
    );
    return InputDecoration(
      isDense: true,
      hintText: hint,
      hintTextDirection: TextDirection.rtl,
      suffixText: unit,
      suffixStyle: _unitStyle(),
      contentPadding: EdgeInsets.symmetric(horizontal: _boxPadding(), vertical: 11.h),
      border: border,
      enabledBorder: border,
      focusedBorder: border.copyWith(
        borderSide: BorderSide(color: invalid ? Colors.red.shade400 : AppTheme.accent, width: 1.4),
      ),
    );
  }

  /// The style of a box's unit («ريال», «م²») and the box's padding at each side: the decoration draws them, and a number box counts them out of its room.
  TextStyle _unitStyle() => TextStyle(fontSize: 11.r, color: AppTheme.textFaint);
  double _boxPadding() => 10.w;

  /// A number box of the sheet whose digits are sized so that [wholeText] is drawn whole at the phone's large text (pathwalk BOARD-NUM-FIT, goods E13's
  /// [NumberBoxFit], as the goods drawer's price boxes): the design size 13.r wherever it fits, so every phone at text ×1.0 draws what it always drew, and
  /// never below the size ×1.0 draws. The text's room, as the decorator leaves it: the padding and gap on each side, the [unit] (laid out even while it is
  /// hidden), and the cursor.
  Widget _fitBox({required String wholeText, required String unit, required Widget Function(double fontSize) field}) {
    return NumberBoxFit(
      wholeText: wholeText,
      base: 13.r,
      reserved: (BuildContext context) =>
          2 * (_boxPadding() + numberBoxInputGap(context)) +
          numberBoxTextWidth(context, unit, DefaultTextStyle.of(context).style.merge(_unitStyle())) +
          kNumberBoxCaret,
      builder: (BuildContext context, double fontSize) => field(fontSize),
    );
  }

  /// A box of whole riyals (K1, as the goods drawer's price boxes): never refuses a key and has no length limit, groups a text it can read cleanly as it is
  /// typed («4500» is «4,500»), and KEEPS a text it cannot read as typed so [_priceLine] can name it. The digits of every script and «٫» are folded to 0-9
  /// and «.» one for one.
  ///
  /// Its digits are sized so that the board's ceiling, «100,000,000,000», is drawn whole ([_fitBox]): it was cut from text ×1.3 on both phones (goods
  /// E13's probes). K1 writes every text it can read with «,», so the ceiling grouped by «,» is the widest legal text.
  Widget _priceField(TextEditingController controller, String hint, Key key, {required bool invalid}) {
    return _fitBox(
      wholeText: widestLegalNumberText(places: 0, max: BoardRanges.maxPrice),
      unit: 'ريال',
      field: (double fontSize) => TextField(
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

  /// The marks the shared reader (`readFormNumber`) takes as a clean grouping of a whole number, as a keyboard or a copied number writes them: the comma,
  /// the Arabic thousands mark, the Arabic comma, a space, a no-break space and a narrow no-break space (every whitespace is one kind of mark there).
  static const List<String> _areaGroupMarks = <String>[',', '\u066C', '\u060C', ' ', '\u00A0', '\u202F'];

  /// The widest text an area box may legally hold: the ceiling, [BoardRanges.maxArea], grouped by whichever of [_areaGroupMarks] draws widest here. The
  /// box writes no grouping of its own, so it keeps the mark the person typed, and the reader takes any one of them: in the repo's face «10٬000٬000» is
  /// 12% wider than «10,000,000». Nothing is measured where the box cannot shrink (text ×1.0 and below), as [numberBoxFontSize] measures nothing there.
  /// Left out on purpose, though the reader takes them: leading zeros and padding spaces, which no keyboard writes for a number.
  String _areaWholeText(BuildContext context) {
    final String ceiling = widestLegalNumberText(places: 0, max: BoardRanges.maxArea);
    if (numberBoxFloor(context, 13.r) >= 13.r) return ceiling;
    final TextStyle style = numberBoxInputStyle(context, 13.r);
    String widest = ceiling;
    double most = numberBoxTextWidth(context, ceiling, style);
    for (final String mark in _areaGroupMarks) {
      final String text = ceiling.replaceAll(',', mark);
      final double width = numberBoxTextWidth(context, text, style);
      if (width > most) {
        most = width;
        widest = text;
      }
    }
    return widest;
  }

  /// A box of whole square metres, the way the forms' number boxes read a whole number (`FormNumberFormatter` with `keepsMarks`, `readFormNumber`): the digits
  /// of every script and «٫» are read, a text it cannot read (a mark, a second point, a fraction) is KEPT as typed so [_areaLine] can name it, and a text
  /// with no reading at all (a letter) is refused whole, as every form's number box does. It writes no grouping.
  ///
  /// Its digits are sized so that the board's ceiling, «10,000,000», is drawn whole under whichever grouping mark it is typed with ([_fitBox],
  /// [_areaWholeText]): it was cut at text ×2.0 on both phones (goods E13's probes).
  Widget _areaField(TextEditingController controller, String hint, Key key, {required bool invalid}) {
    return _fitBox(
      wholeText: _areaWholeText(context),
      unit: 'م²',
      field: (double fontSize) => TextField(
        key: key,
        controller: controller,
        keyboardType: TextInputType.number,
        textInputAction: TextInputAction.done,
        textDirection: TextDirection.ltr,
        textAlign: TextAlign.left,
        inputFormatters: <TextInputFormatter>[FormNumberFormatter(places: 3, maxLength: 12, keepsMarks: true)],
        style: TextStyle(fontSize: fontSize),
        decoration: _boxDecoration(hint, 'م²', invalid),
      ),
    );
  }

  /// «المساحة» in the type's own words, from–to; nothing when the type is asked no area ([boardAreaLabel]).
  Widget _areaBlock() {
    final String? areaLabel = _areaLabel;
    if (areaLabel == null) return const SizedBox.shrink();
    return _block(areaLabel, Icons.square_foot_rounded, _areaSpan());
  }

  /// «عدد الغرف» in the type's own words and steps; nothing when no type here is asked a room count ([boardCountSteps]).
  Widget _roomsBlock() {
    final List<int> steps = _roomSteps;
    if (steps.isEmpty) return const SizedBox.shrink();
    return _block(
      boardCountLabel(_draft.typeFilter, _draft.offerGroup, 'rooms'),
      Icons.bed_outlined,
      _countWithHint(
        _countChoice(_rooms, (int? v) => _rooms = v, 'rooms', steps),
        'boardRoomsHint',
        'عند اختيار عدد الغرف لا تظهر العقارات التي ليس لها غرف، كالأراضي والمحلات.',
      ),
    );
  }

  /// A count's chips with, under «الكل» or a group only, the line that says what choosing a count leaves out: the server
  /// drops every advert that has none of it (land, shops), which the chips alone do not say. One type is asked its own
  /// count, so nothing is left out silently and there is no line.
  Widget _countWithHint(Widget chips, String hintKey, String hint) {
    if (kPropertyTypes.containsKey(_draft.typeFilter)) return chips;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        chips,
        SizedBox(height: 6.h),
        Text(hint, key: ValueKey<String>(hintKey), style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint)),
      ],
    );
  }

  // «المزيد من الفلاتر»: the bathrooms and the floors, where the type has them, each in the type's own words and steps
  // once one type is picked. Nothing to hold (a group of land, of leisure): no row at all.
  Widget _moreSection() {
    final List<int> bathSteps = _bathSteps;
    final TypeFilter? floors = _countFilter('floors');
    if (bathSteps.isEmpty && floors == null) return const SizedBox.shrink();
    final int applied = <bool>[
      bathSteps.isNotEmpty && _baths != null,
      floors != null && _draft.specs.values.containsKey('floors'),
    ].where((bool on) => on).length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        InkWell(
          key: const ValueKey<String>('boardFiltersMore'),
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
          if (bathSteps.isNotEmpty)
            _block(
              boardCountLabel(_draft.typeFilter, _draft.offerGroup, 'baths'),
              Icons.bathtub_outlined,
              _countWithHint(
                _countChoice(_baths, (int? v) => _baths = v, 'baths', bathSteps),
                'boardBathsHint',
                'عند اختيار عدد دورات المياه لا تظهر العقارات التي ليس لها دورات مياه.',
              ),
            ),
          if (floors != null)
            _block(floors.field.label, Icons.layers_outlined, _countChoice(
              _draft.specs.numberOf('floors'),
              (int? v) => _draft = _draft.copyWith(
                  specs: _draft.specs.withValue('floors', v == null ? null : <String, int>{'min': v})),
              'floors',
              floors.spec.steps,
            )),
        ],
      ],
    );
  }

  /// «الكل», then the steps — 1+ … 5+ unless the type counts otherwise: «at least», as G1 reads `rooms`, `baths` and
  /// `floors`.
  Widget _countChoice(int? value, void Function(int?) set, String id, List<int> steps) {
    return _wrap(<Widget>[
      _pill('الكل', value == null, () => setState(() => set(null)), key: ValueKey<String>('$id-any')),
      for (final int n in steps)
        _pill('$n+', value == n, () => setState(() => set(n)),
            key: ValueKey<String>('$id-$n'), direction: TextDirection.ltr),
      // A count the steps do not hold, applied before: shown, so it can be seen and changed.
      if (value != null && !steps.contains(value))
        _pill('$value+', true, () => setState(() => set(null)),
            key: ValueKey<String>('$id-$value'), direction: TextDirection.ltr),
    ]);
  }

  // 3b. «مواصفات {النوع}»: the ONE type's own questions as filters, under the type picked (owner, 19 Nov 2026: «the
  //     filters should show the filters that are linked to that type only»). The yes/no questions are one row of
  //     toggles, a choice offers its options (any of those picked matches), a number its steps; the counts follow it
  //     (the rooms in the open section, the bathrooms and floors under «المزيد من الفلاتر»). Only what the type is
  //     asked under the tab ([typeFiltersFor]).
  Widget _typeSpecsBlock() {
    final PropertyTypeSpec? type = kPropertyTypes[_draft.typeFilter];
    if (type == null) return const SizedBox.shrink();
    final List<TypeFilter> filters = <TypeFilter>[
      for (final TypeFilter f in typeFiltersFor(_draft.typeFilter, _draft.offerGroup))
        if (f.countParam == null) f,
    ];
    if (filters.isEmpty) return const SizedBox.shrink();
    final List<TypeFilter> yesNo = <TypeFilter>[
      for (final TypeFilter f in filters)
        if (f.mode == TypeFilterMode.has) f,
    ];
    final List<Widget> groups = <Widget>[
      if (yesNo.isNotEmpty) _specGroup('المزايا', _wrap(<Widget>[for (final TypeFilter f in yesNo) _yesPill(f)])),
      for (final TypeFilter f in filters)
        if (f.mode != TypeFilterMode.has) _specGroup(_specTitle(f), _specChoice(f)),
    ];
    return KeyedSubtree(
      key: const ValueKey<String>('boardTypeSpecs'),
      child: _block(
        'مواصفات ${type.label}',
        Icons.checklist_rounded,
        Container(
          padding: EdgeInsets.all(10.r),
          decoration: BoxDecoration(
            color: AppTheme.tint.withValues(alpha: .28),
            borderRadius: BorderRadius.circular(14.r),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              for (int i = 0; i < groups.length; i++) ...<Widget>[
                if (i > 0) SizedBox(height: 12.h),
                groups[i],
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _specGroup(String title, Widget child) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[_label(title), SizedBox(height: 6.h), child],
    );
  }

  /// The question's words, and its unit where it has one: «عرض الشارع (م)».
  static String _specTitle(TypeFilter f) => f.field.unit == null ? f.field.label : '${f.field.label} (${f.field.unit})';

  void _setSpec(String key, Object? value) =>
      setState(() => _draft = _draft.copyWith(specs: _draft.specs.withValue(key, value)));

  /// A yes/no question: on = only the adverts that answered yes.
  Widget _yesPill(TypeFilter f) {
    final bool on = _draft.specs.values[f.key] == true;
    return _pill(f.field.label, on, () => _setSpec(f.key, on ? null : true), key: ValueKey<String>('spec-${f.key}'));
  }

  Widget _specChoice(TypeFilter f) {
    switch (f.mode) {
      case TypeFilterMode.has:
        return _yesPill(f);
      case TypeFilterMode.anyOf:
        // Any of the options picked; none picked = every answer. Kept in the question's own order.
        final List<String> chosen = _draft.specs.optionsOf(f.key);
        return _wrap(<Widget>[
          for (final String o in f.options)
            _pill(o, chosen.contains(o), () {
              final Set<String> next = chosen.toSet();
              if (!next.remove(o)) next.add(o);
              _setSpec(f.key, <String>[for (final String x in f.options) if (next.contains(x)) x]);
            }, key: ValueKey<String>('spec-${f.key}-$o')),
        ]);
      case TypeFilterMode.atLeast:
      case TypeFilterMode.atMost:
        final bool least = f.mode == TypeFilterMode.atLeast;
        final int? value = _draft.specs.numberOf(f.key);
        String label(int n) => least ? '$n+' : (f.key == 'floorNumber' && n == 0 ? 'الأرضي' : 'حتى $n');
        void choose(int? n) => _setSpec(f.key, n == null ? null : <String, int>{least ? 'min' : 'max': n});
        final TextDirection? direction = least ? TextDirection.ltr : null;
        return _wrap(<Widget>[
          _pill('الكل', value == null, () => choose(null), key: ValueKey<String>('spec-${f.key}-any')),
          for (final int n in f.spec.steps)
            _pill(label(n), value == n, () => choose(n), key: ValueKey<String>('spec-${f.key}-$n'), direction: direction),
          // A number the steps do not hold, applied before: shown, so it can be seen and changed.
          if (value != null && !f.spec.steps.contains(value))
            _pill(label(value), true, () => choose(null),
                key: ValueKey<String>('spec-${f.key}-$value'), direction: direction),
        ]);
    }
  }

  Widget _badge(int n) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 1.h),
      decoration: BoxDecoration(color: AppTheme.accent, borderRadius: BorderRadius.circular(999)),
      child: Text('$n', style: TextStyle(fontSize: 10.r, fontWeight: FontWeight.bold, color: Colors.white)),
    );
  }
}

/// A whole number as typed, shown grouped — «1,250,000» — whatever digits the keyboard sends
/// ([asciiDigits]), and refused past [maxDigits] rather than clamped. The caret stays after the
/// digit it followed.
class GroupedDigitsFormatter extends TextInputFormatter {
  GroupedDigitsFormatter(this.maxDigits);

  final int maxDigits;

  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    String digits = asciiDigits(newValue.text);
    final int end = newValue.selection.end;
    int before = asciiDigits(newValue.text.substring(0, end < 0 || end > newValue.text.length ? newValue.text.length : end)).length;
    final String stripped = digits.replaceFirst(RegExp(r'^0+(?=\d)'), '');
    before -= digits.length - stripped.length;
    digits = stripped;
    if (digits.length > maxDigits) return oldValue;
    if (digits.isEmpty) return const TextEditingValue();
    final String text = groupDigits(int.parse(digits));
    int caret = 0;
    if (before > 0) {
      int seen = 0;
      for (int i = 0; i < text.length; i++) {
        if (text[i] != ',') seen++;
        if (seen >= before) {
          caret = i + 1;
          break;
        }
      }
      if (seen < before) caret = text.length;
    }
    return TextEditingValue(text: text, selection: TextSelection.collapsed(offset: caret));
  }
}
