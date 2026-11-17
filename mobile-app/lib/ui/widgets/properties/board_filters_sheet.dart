// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/posted_since.dart';
import '../../../data/properties/board_filters.dart';
import '../../../data/properties/board_ranges.dart';
import '../../../data/properties/property_schema.dart';
import '../../../styles/app_theme.dart';
import '../place_picker.dart';

/// Opens the board's one drawer of filters and orders (owner, 17 Nov 2026): «الفلترة» — the offer,
/// the place, the type, the time — then «الترتيب» — by time, by price, and the price from–to — and
/// «المزيد من الفلاتر» for the area, rooms and bathrooms.
///
/// Everything in it is a draft: nothing reaches the board until «عرض النتائج», which pops the
/// whole set at once (one read, not one per tap). Closing it any other way pops null and changes
/// nothing.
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
  late final TextEditingController _areaMin = _field(widget.initial.ranges.areaMin);
  late final TextEditingController _areaMax = _field(widget.initial.ranges.areaMax);
  late int? _rooms = widget.initial.ranges.rooms;
  late int? _baths = widget.initial.ranges.baths;

  /// «المزيد من الفلاتر» opens by itself when something in it is applied: a closed section must
  /// never hide a filter that is narrowing the board.
  late bool _moreOpen = widget.initial.hasArea || widget.initial.hasRooms || widget.initial.hasBaths;

  TextEditingController _field(int? value) {
    final TextEditingController c = TextEditingController(text: value == null ? '' : groupDigits(value));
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

  static int? _number(TextEditingController c, int max) => boardWholeNumber(asciiDigits(c.text), max);

  bool get _hasRooms => boardTypeHasRooms(_draft.typeFilter);

  BoardRanges get _typedRanges => BoardRanges(
        priceMin: _number(_priceMin, BoardRanges.maxPrice),
        priceMax: _number(_priceMax, BoardRanges.maxPrice),
        areaMin: _number(_areaMin, BoardRanges.maxArea),
        areaMax: _number(_areaMax, BoardRanges.maxArea),
        // Rooms under a land filter would match nothing: a type that has none drops them.
        rooms: _hasRooms ? _rooms : null,
        baths: _hasRooms ? _baths : null,
      );

  BoardFilters get _result => _draft.copyWith(ranges: _typedRanges);

  /// Plain words, no quotation marks: guillemets around «من» and «إلى» in a right-to-left line
  /// are mirrored and read back to front.
  static String? _spanError(int? min, int? max, String what) =>
      min != null && max != null && min > max ? 'الحد الأدنى $what أكبر من الحد الأعلى' : null;

  String? get _priceError =>
      _spanError(_number(_priceMin, BoardRanges.maxPrice), _number(_priceMax, BoardRanges.maxPrice), 'للسعر');
  String? get _areaError =>
      _spanError(_number(_areaMin, BoardRanges.maxArea), _number(_areaMax, BoardRanges.maxArea), 'للمساحة');

  bool get _valid => _priceError == null && _areaError == null;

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
                key: const ValueKey<String>('boardFiltersBody'),
                padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 24.h),
                children: <Widget>[
                  _sectionTitle('الفلترة', Icons.filter_alt_outlined),
                  _block('نوع العرض', Icons.sell_outlined, _offerChoice()),
                  _block('الموقع', Icons.place_outlined, _placeField()),
                  _block('نوع العقار', Icons.category_outlined, _typeChoice()),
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
                        _span(_priceMin, _priceMax, 'ريال', 11, _priceError, 'price'),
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

  Widget _footer(BoardFilters result) {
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
          key: const ValueKey<String>('boardFiltersApply'),
          onPressed: _valid ? () => Navigator.of(context).pop(result) : null,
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
                  key: const ValueKey<String>('boardFiltersApplyCount'),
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

  // 3. the type: a group, then — inside the group chosen — one of its types.
  Widget _typeChoice() {
    final PropertyGroup? group = boardTypeGroup(_draft.typeFilter);
    void choose(String filter) => setState(() => _draft = _draft.copyWith(typeFilter: filter));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        _wrap(<Widget>[
          _pill('الكل', group == null, () => choose(''), key: const ValueKey<String>('type-all')),
          for (final PropertyGroup g in PropertyGroup.values)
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

  /// «من» and «إلى», the error under them when «من» is the larger.
  Widget _span(
    TextEditingController min,
    TextEditingController max,
    String unit,
    int maxDigits,
    String? error,
    String id,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Row(
          children: <Widget>[
            Expanded(child: _numberField(min, 'من', unit, maxDigits, error != null, ValueKey<String>('$id-min'))),
            SizedBox(width: 10.w),
            Expanded(child: _numberField(max, 'إلى', unit, maxDigits, error != null, ValueKey<String>('$id-max'))),
          ],
        ),
        if (error != null) ...<Widget>[
          SizedBox(height: 6.h),
          Text(error, style: TextStyle(fontSize: 11.5.r, color: Colors.red.shade700)),
        ],
      ],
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
    final OutlineInputBorder border = OutlineInputBorder(
      borderRadius: BorderRadius.circular(12.r),
      borderSide: BorderSide(color: invalid ? Colors.red.shade400 : AppTheme.border),
    );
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
        suffixText: unit,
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

  // «المزيد من الفلاتر»: the area, and — where the type has them — rooms and bathrooms.
  Widget _moreSection() {
    final int applied = <bool>[
      _number(_areaMin, BoardRanges.maxArea) != null || _number(_areaMax, BoardRanges.maxArea) != null,
      _hasRooms && _rooms != null,
      _hasRooms && _baths != null,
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
          _block('المساحة', Icons.square_foot_rounded,
              _span(_areaMin, _areaMax, 'م²', 7, _areaError, 'area')),
          if (_hasRooms) ...<Widget>[
            _block('عدد الغرف', Icons.bed_outlined, _countChoice(_rooms, (int? v) => _rooms = v, 'rooms')),
            _block('دورات المياه', Icons.bathtub_outlined, _countChoice(_baths, (int? v) => _baths = v, 'baths')),
          ],
        ],
      ],
    );
  }

  /// «الكل», then 1+ … 5+: «at least», as G1 reads `rooms` and `baths`.
  Widget _countChoice(int? value, void Function(int?) set, String id) {
    const List<int> steps = <int>[1, 2, 3, 4, 5];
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
