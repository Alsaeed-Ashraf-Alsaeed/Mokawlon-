// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/listings/market_filters.dart';
import '../../../data/listings/market_ranges.dart';
import '../../../data/marketplace/listing_schema.dart';
import '../../../data/models/listing_model.dart';
import '../../../data/posted_since.dart';
import '../../../data/properties/board_filters.dart' show asciiDigits, groupDigits;
import '../../../data/properties/board_ranges.dart' show boardWholeNumber;
import '../../../styles/app_theme.dart';
import '../place_picker.dart';
import '../properties/board_filters_sheet.dart' show GroupedDigitsFormatter;

/// Opens the goods board's one drawer of filters and orders (owner, 17 Nov 2026: «do the same for
/// the goods», as the property board's): «الفلترة» — the offer, the place, the category, the
/// condition, the time — then «الترتيب» — by time, by price, and the price from–to — and «المزيد من
/// الفلاتر» for the quantity, the brand and delivery.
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

  static int? _number(TextEditingController c, int max) => boardWholeNumber(asciiDigits(c.text), max);

  MarketRanges get _typedRanges => MarketRanges(
        priceMin: _number(_priceMin, MarketRanges.maxPrice),
        priceMax: _number(_priceMax, MarketRanges.maxPrice),
        qtyMin: _number(_qty, MarketRanges.maxQty),
        brand: MarketRanges.typedBrand(_brand.text),
        deliveryOnly: _deliveryOnly,
      );

  MarketFilters get _result => _draft.copyWith(ranges: _typedRanges);

  /// Plain words, no quotation marks: guillemets around «من» and «إلى» in a right-to-left line are
  /// mirrored and read back to front.
  String? get _priceError {
    final int? min = _number(_priceMin, MarketRanges.maxPrice);
    final int? max = _number(_priceMax, MarketRanges.maxPrice);
    return min != null && max != null && min > max ? 'الحد الأدنى للسعر أكبر من الحد الأعلى' : null;
  }

  bool get _valid => _priceError == null;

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
    final bool canClear = result != result.cleared();
    return FractionallySizedBox(
      heightFactor: .92,
      child: Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        child: Column(
          children: <Widget>[
            _header(canClear),
            Divider(height: 1, color: AppTheme.divider),
            Expanded(
              child: ListView(
                key: const ValueKey<String>('marketFiltersBody'),
                padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 24.h),
                children: <Widget>[
                  _sectionTitle('الفلترة', Icons.filter_alt_outlined),
                  _block('نوع العرض', Icons.sell_outlined, _offerChoice()),
                  _block('الموقع', Icons.place_outlined, _placeField()),
                  _block('الصنف', Icons.category_outlined, _categoryChoice()),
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
                    Column(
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

  Widget _header(bool canClear) {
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
                child: Text(
                  'الفلاتر والترتيب',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 15.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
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
    final int count = result.activeCount;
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
          // would otherwise apply the draft as it stood before the typing.
          onPressed: _valid ? () => Navigator.of(context).pop(_result) : null,
          style: ElevatedButton.styleFrom(
            backgroundColor: AppTheme.accent,
            foregroundColor: Colors.white,
            disabledBackgroundColor: AppTheme.border,
            elevation: 0,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14.r)),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Text('عرض النتائج', style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold)),
              if (count > 0) ...<Widget>[
                SizedBox(width: 8.w),
                Container(
                  key: const ValueKey<String>('marketFiltersApplyCount'),
                  padding: EdgeInsets.symmetric(horizontal: 7.w, vertical: 1.h),
                  decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(999)),
                  child: Text(
                    '$count',
                    style: TextStyle(
                      fontSize: 11.r,
                      fontWeight: FontWeight.bold,
                      color: _valid ? AppTheme.accent : AppTheme.textFaint,
                    ),
                  ),
                ),
              ],
            ],
          ),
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
    void choose(String filter) => setState(() => _draft = _draft.copyWith(category: filter));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        _wrap(<Widget>[
          _pill('الكل', family == null, () {
            setState(() {
              _family = null;
              _draft = _draft.copyWith(category: '');
            });
          }, key: const ValueKey<String>('family-all')),
          for (final ListingFamily f in ListingFamily.values)
            _pill(f.label, family == f, () {
              if (family == f) return;
              setState(() {
                _family = f;
                // A group of another family is not a narrowing of this one.
                _draft = _draft.copyWith(category: '');
              });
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
                _pill(g.label, group == g, () => choose(g.name), key: ValueKey<String>('group-${g.name}')),
            ]),
          ]),
        if (group != null && family == group.family)
          _subPanel('أنواع ${group.label}', <Widget>[
            _wrap(<Widget>[
              _pill('الكل', _draft.category == group.name, () => choose(group.name),
                  key: const ValueKey<String>('type-group-all')),
              for (final ListingTypeSpec type in typesInGroup(group))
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

  /// «من» and «إلى», the error under them when «من» is the larger.
  Widget _priceSpan() {
    final String? error = _priceError;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Row(
          children: <Widget>[
            Expanded(child: _numberField(_priceMin, 'من', 'ريال', 11, error != null, const ValueKey<String>('price-min'))),
            SizedBox(width: 10.w),
            Expanded(child: _numberField(_priceMax, 'إلى', 'ريال', 11, error != null, const ValueKey<String>('price-max'))),
          ],
        ),
        if (error != null) ...<Widget>[
          SizedBox(height: 6.h),
          Text(error, style: TextStyle(fontSize: 11.5.r, color: Colors.red.shade700)),
        ],
      ],
    );
  }

  OutlineInputBorder _border(bool invalid) => OutlineInputBorder(
        borderRadius: BorderRadius.circular(12.r),
        borderSide: BorderSide(color: invalid ? Colors.red.shade400 : AppTheme.border),
      );

  Widget _numberField(
    TextEditingController controller,
    String hint,
    String unit,
    int maxDigits,
    bool invalid,
    Key key,
  ) {
    final OutlineInputBorder border = _border(invalid);
    return TextField(
      key: key,
      controller: controller,
      keyboardType: TextInputType.number,
      textInputAction: TextInputAction.done,
      textDirection: TextDirection.ltr,
      textAlign: TextAlign.left,
      inputFormatters: <TextInputFormatter>[GroupedDigitsFormatter(maxDigits)],
      style: TextStyle(fontSize: 13.r),
      decoration: InputDecoration(
        isDense: true,
        hintText: hint,
        hintTextDirection: TextDirection.rtl,
        suffixText: unit.isEmpty ? null : unit,
        suffixStyle: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
        contentPadding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 11.h),
        border: border,
        enabledBorder: border,
        focusedBorder: border.copyWith(
          borderSide: BorderSide(color: invalid ? Colors.red.shade400 : AppTheme.accent, width: 1.4),
        ),
      ),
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
          _block(
            'الكمية المتوفرة على الأقل',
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
