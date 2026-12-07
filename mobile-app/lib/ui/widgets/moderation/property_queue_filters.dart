// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «مراجعة العقارات»'s filters, search and sort (owner, 10 Nov 2026: "in the admin app when they
// approve proprties add. a lot of filters ... like the newest the oldest and with letters and so on
// like sorting too"), on «قيد المراجعة» only. Every sentence below is one named const, the site's to
// copy word for word (PropertyQueueApi.tsx, main2's lane).
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/places_api.dart';
import '../../../data/api/property_queue_filter.dart';
import '../../../data/arabic_text.dart';
import '../../../data/models/property_model.dart';
import '../../../data/properties/property_schema.dart';
import '../../../styles/app_theme.dart';
import '../latin_digits_formatter.dart';
import '../place_picker.dart';
import '../reviews/review_words_limit.dart' show CodePointLimit;

// ------------------------------------------------------------------------------------- the bar
const String kPropertyQueueSearchHint = 'ابحث بالعنوان أو اسم المعلن أو رقم الترخيص';
const String kPropertyQueueSearchClear = 'مسح البحث';
const String kPropertyQueueFilters = 'تصفية';
const String kPropertyQueueSort = 'ترتيب';
const String kPropertyQueueClear = 'مسح التصفية';

// ------------------------------------------------------------------------ the list's answers
const String kPropertyQueueNoMatch = 'لا توجد إعلانات تطابق التصفية';
const String kPropertyQueueFilterRefused = 'تعذر تطبيق التصفية، راجع القيم وحاول مرة أخرى';

/// G13 counted more than it shows.
String propertyQueueShowing(int shown, int total) => 'يظهر $shown من $total، ضيّق البحث';

/// G13 counted past its cap (`totalCapped`).
String propertyQueueShowingCapped(int shown) => 'يظهر $shown من أكثر من 1000، ضيّق البحث';

/// A narrowed queue that shows all it matched.
String propertyQueueMatches(int total) => 'عدد النتائج: $total';

// -------------------------------------------------------------------------------- the sorts
const String kPropertyQueueSortOldest = 'الأقدم أولًا';
const String kPropertyQueueSortNewest = 'الأحدث أولًا';
const String kPropertyQueueSortTitleAsc = 'العنوان (أ - ي)';
const String kPropertyQueueSortTitleDesc = 'العنوان (ي - أ)';
const String kPropertyQueueSortPriceAsc = 'السعر: الأقل أولًا';
const String kPropertyQueueSortPriceDesc = 'السعر: الأعلى أولًا';
const String kPropertyQueueSortAreaAsc = 'المساحة: الأصغر أولًا';
const String kPropertyQueueSortAreaDesc = 'المساحة: الأكبر أولًا';
const String kPropertyQueueSortOwnerAsc = 'اسم المعلن (أ - ي)';

const Map<PropertyQueueSort, String> kPropertyQueueSortLabels = <PropertyQueueSort, String>{
  PropertyQueueSort.oldest: kPropertyQueueSortOldest,
  PropertyQueueSort.newest: kPropertyQueueSortNewest,
  PropertyQueueSort.titleAsc: kPropertyQueueSortTitleAsc,
  PropertyQueueSort.titleDesc: kPropertyQueueSortTitleDesc,
  PropertyQueueSort.priceAsc: kPropertyQueueSortPriceAsc,
  PropertyQueueSort.priceDesc: kPropertyQueueSortPriceDesc,
  PropertyQueueSort.areaAsc: kPropertyQueueSortAreaAsc,
  PropertyQueueSort.areaDesc: kPropertyQueueSortAreaDesc,
  PropertyQueueSort.ownerAsc: kPropertyQueueSortOwnerAsc,
};

// -------------------------------------------------------------------------------- the sheet
const String kPropertyQueueSheetTitle = 'تصفية الإعلانات';
const String kPropertyQueueAll = 'الكل';
const String kPropertyQueueType = 'نوع العقار';
const String kPropertyQueueOffer = 'نوع العرض';
const String kPropertyQueueRole = 'صفة المعلن';
const String kPropertyQueuePlace = 'الموقع';
const String kPropertyQueuePlaceAny = 'كل المواقع';
const String kPropertyQueuePlaceUnknown = 'هذا الموقع غير متاح للتصفية';
const String kPropertyQueueLicence = 'الترخيص';
const String kPropertyQueueLicenceValid = 'ساري';
const String kPropertyQueueLicenceLapsed = 'منتهٍ';
const String kPropertyQueueDisputes = 'النزاعات';
const String kPropertyQueueDisputesYes = 'أفصح عن نزاع';
const String kPropertyQueueDisputesNo = 'بلا نزاع';
const String kPropertyQueuePhotos = 'الصور';
const String kPropertyQueuePhotosYes = 'بصور';
const String kPropertyQueuePhotosNo = 'بلا صور';
const String kPropertyQueuePrice = 'السعر (ريال)';
const String kPropertyQueueArea = 'المساحة (م²)';
const String kPropertyQueueFrom = 'من';
const String kPropertyQueueTo = 'إلى';
const String kPropertyQueueWaiting = 'مدة الانتظار (يوم)';
const String kPropertyQueueWaitingAtLeast = 'لا تقل عن';
const String kPropertyQueueWaitingUnder = 'أقل من';
const String kPropertyQueueApply = 'تطبيق';
const String kPropertyQueueReset = 'مسح الكل';
const String kPropertyQueueNumberInvalid = 'أدخل أرقامًا صحيحة';

// ------------------------------------------------------------- what the app will not send
const String kPropertyQueueQueryEmpty = 'اكتب حرفًا أو رقمًا للبحث';
const String kPropertyQueuePriceRange = 'أقل سعر أكبر من أعلى سعر';
const String kPropertyQueueAreaRange = 'أصغر مساحة أكبر من أكبر مساحة';
const String kPropertyQueueWaitingRange = 'مدة الانتظار: الحد الأدنى يجب أن يكون أقل من الحد الأعلى';
const String kPropertyQueueWaitingTooLong = 'أقصى مدة انتظار 3650 يومًا';

const Map<PropertyQueueFilterProblem, String> kPropertyQueueProblems = <PropertyQueueFilterProblem, String>{
  PropertyQueueFilterProblem.emptyQuery: kPropertyQueueQueryEmpty,
  PropertyQueueFilterProblem.priceRange: kPropertyQueuePriceRange,
  PropertyQueueFilterProblem.areaRange: kPropertyQueueAreaRange,
  PropertyQueueFilterProblem.waitingRange: kPropertyQueueWaitingRange,
  PropertyQueueFilterProblem.waitingTooLong: kPropertyQueueWaitingTooLong,
};

/// A picked place as G13's ids, by the board's rule (properties_api.dart): a region's own row with
/// no district picked is the whole province, `regionId` alone; a city is `cityId`, with `districtId`
/// when a district was picked — a region's own row too, which is the seat city its districts hang on
/// («الرياض» + «العليا»: `cityId` and `districtId`, never `regionId` alone with the district
/// dropped, which queued the whole province under a district's name; pathwalk F66). Null when the
/// catalogue does not hold the city, or the district in it: such a pick is said, never widened to
/// the city or to anywhere. An empty pick is no place.
({int? regionId, int? cityId, int? districtId})? propertyQueuePlaceIds(PlaceNames names, PlaceSelection picked) {
  if (picked.isEmpty) return (regionId: null, cityId: null, districtId: null);
  final int? id = names.cityId(picked.city.trim());
  if (id == null) return null;
  final String district = picked.district.trim();
  if (district.isEmpty) {
    return names.isRegion(id)
        ? (regionId: id, cityId: null, districtId: null)
        : (regionId: null, cityId: id, districtId: null);
  }
  final int? districtId = names.districtId(id, district);
  return districtId == null ? null : (regionId: null, cityId: id, districtId: districtId);
}

/// The sheet's narrowings on: the filter's count less the search, which shows in its own box.
int propertyQueueSheetCount(PropertyQueueFilter f) => f.activeCount - (f.q.trim().isNotEmpty ? 1 : 0);

/// The search box, the «تصفية» button with its count, the sort menu, and «مسح التصفية» while anything
/// narrows. It holds no filter of its own: [filter] is the page's, and every change goes back
/// through [onSearch], [onFilters], [onSort] and [onClear].
class PropertyQueueFilterBar extends StatelessWidget {
  const PropertyQueueFilterBar({
    super.key,
    required this.filter,
    required this.search,
    required this.onSearch,
    required this.onFilters,
    required this.onSort,
    required this.onClear,
  });

  final PropertyQueueFilter filter;
  final TextEditingController search;
  final ValueChanged<String> onSearch;
  final VoidCallback onFilters;
  final ValueChanged<PropertyQueueSort> onSort;
  final VoidCallback onClear;

  @override
  Widget build(BuildContext context) {
    final int count = propertyQueueSheetCount(filter);
    return Padding(
      padding: EdgeInsets.fromLTRB(12.w, 8.h, 12.w, 2.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          ValueListenableBuilder<TextEditingValue>(
            valueListenable: search,
            builder: (BuildContext ctx, TextEditingValue value, Widget? _) => TextField(
              key: const ValueKey<String>('propertyQueueSearch'),
              controller: search,
              // Stops at G13's 60 CODE POINTS (`q` maxLength 60, Ajv), the unit the server counts and the cut behind the box counts: a text field's own `maxLength` counted letters as a reader sees them.
              inputFormatters: const <TextInputFormatter>[CodePointLimit(PropertyQueueFilter.qMax)],
              textInputAction: TextInputAction.search,
              onSubmitted: onSearch,
              style: TextStyle(fontSize: 13.r),
              decoration: InputDecoration(
                hintText: kPropertyQueueSearchHint,
                hintStyle: TextStyle(fontSize: 12.r, color: AppTheme.textFaint),
                counterText: '',
                isDense: true,
                filled: true,
                fillColor: AppTheme.card,
                prefixIcon: Icon(Icons.search, size: 20.r, color: AppTheme.textFaint),
                suffixIcon: value.text.isEmpty
                    ? null
                    : IconButton(
                        tooltip: kPropertyQueueSearchClear,
                        icon: const Icon(Icons.close),
                        onPressed: () {
                          search.clear();
                          onSearch('');
                        },
                      ),
                // The board's own field: a quiet border, not the theme's black one (walk, phone 2).
                border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(14.r), borderSide: BorderSide(color: AppTheme.border)),
                enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(14.r), borderSide: BorderSide(color: AppTheme.border)),
              ),
            ),
          ),
          SizedBox(height: 6.h),
          Row(
            children: <Widget>[
              OutlinedButton.icon(
                key: const ValueKey<String>('propertyQueueFilters'),
                onPressed: onFilters,
                style: OutlinedButton.styleFrom(visualDensity: VisualDensity.compact),
                icon: const Icon(Icons.tune, size: 18),
                label: Text(count > 0 ? '$kPropertyQueueFilters ($count)' : kPropertyQueueFilters,
                    style: TextStyle(fontSize: 12.r)),
              ),
              SizedBox(width: 8.w),
              // All the room the two buttons leave: a narrow phone ellipsises the order's name, never
              // the row (a Spacer beside it took half and overflowed the 400-wide design).
              Expanded(
                child: PopupMenuButton<PropertyQueueSort>(
                  key: const ValueKey<String>('propertyQueueSort'),
                  tooltip: kPropertyQueueSort,
                  initialValue: filter.sort,
                  onSelected: onSort,
                  itemBuilder: (BuildContext ctx) => <PopupMenuEntry<PropertyQueueSort>>[
                    for (final PropertyQueueSort s in PropertyQueueSort.values)
                      PopupMenuItem<PropertyQueueSort>(
                          value: s, child: Text(kPropertyQueueSortLabels[s]!, style: TextStyle(fontSize: 13.r))),
                  ],
                  child: Padding(
                    padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 8.h),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        Icon(Icons.sort, size: 18, color: AppTheme.accent),
                        SizedBox(width: 4.w),
                        Flexible(
                          child: Text('$kPropertyQueueSort: ${kPropertyQueueSortLabels[filter.sort]}',
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(fontSize: 12.r, color: AppTheme.accent, fontWeight: FontWeight.w600)),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              if (filter.narrows)
                TextButton(
                  key: const ValueKey<String>('propertyQueueClear'),
                  onPressed: onClear,
                  child: Text(kPropertyQueueClear, style: TextStyle(fontSize: 12.r)),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Opens the filter sheet on [current]; answers the narrowings chosen (with [current]'s search and
/// order, which live outside the sheet), or null when dismissed. Only a filter with no
/// [PropertyQueueFilter.problem] comes back: the sheet says what is wrong and stays open.
Future<PropertyQueueFilter?> showPropertyQueueFilterSheet(
  BuildContext context, {
  required PropertyQueueFilter current,
  required PlaceNames names,
}) {
  return showModalBottomSheet<PropertyQueueFilter>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.white,
    shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20.r))),
    builder: (BuildContext ctx) => _FilterSheet(current: current, names: names),
  );
}

/// A number field's text as a number: Arabic-Indic digits read as digits, the Arabic decimal and
/// thousands marks and commas understood. '' is "no bound" (null); anything else that is not a
/// number at or above zero is [_Bad].
Object? _number(String raw, {bool whole = false}) {
  final String t = toLatinDigits(raw).replaceAll('٫', '.').replaceAll(RegExp('[,٬\\s]'), '');
  if (t.isEmpty) return null;
  final num? n = whole ? int.tryParse(t) : num.tryParse(t);
  if (n == null || n < 0 || (n is double && !n.isFinite)) return const _Bad();
  return n;
}

class _Bad {
  const _Bad();
}

class _FilterSheet extends StatefulWidget {
  const _FilterSheet({required this.current, required this.names});

  final PropertyQueueFilter current;
  final PlaceNames names;

  @override
  State<_FilterSheet> createState() => _FilterSheetState();
}

class _FilterSheetState extends State<_FilterSheet> {
  String? _type;
  String? _offer;
  String? _role;
  int? _regionId;
  int? _cityId;
  int? _districtId;
  PropertyQueueLicence? _licence;
  bool? _disputes;
  bool? _photos;
  final TextEditingController _priceMin = TextEditingController();
  final TextEditingController _priceMax = TextEditingController();
  final TextEditingController _areaMin = TextEditingController();
  final TextEditingController _areaMax = TextEditingController();
  final TextEditingController _waitOver = TextEditingController();
  final TextEditingController _waitUnder = TextEditingController();
  String? _error;

  @override
  void initState() {
    super.initState();
    _take(widget.current);
  }

  void _take(PropertyQueueFilter f) {
    _type = f.propertyType;
    _offer = f.offerType;
    _role = f.advertiserRole;
    _regionId = f.regionId;
    _cityId = f.cityId;
    _districtId = f.districtId;
    _licence = f.licence;
    _disputes = f.hasDisputes;
    _photos = f.hasPhotos;
    _priceMin.text = f.priceMin == null ? '' : '${f.priceMin}';
    _priceMax.text = f.priceMax == null ? '' : '${f.priceMax}';
    _areaMin.text = f.areaMin == null ? '' : '${f.areaMin}';
    _areaMax.text = f.areaMax == null ? '' : '${f.areaMax}';
    _waitOver.text = f.waitingOverDays == null ? '' : '${f.waitingOverDays}';
    _waitUnder.text = f.waitingUnderDays == null ? '' : '${f.waitingUnderDays}';
    _error = null;
  }

  @override
  void dispose() {
    for (final TextEditingController c in <TextEditingController>[_priceMin, _priceMax, _areaMin, _areaMax, _waitOver, _waitUnder]) {
      c.dispose();
    }
    super.dispose();
  }

  String get _placeLabel {
    final PlaceNames n = widget.names;
    if (_regionId != null) return n.cityName(_regionId);
    if (_cityId == null) return kPropertyQueuePlaceAny;
    return PlaceSelection(city: n.cityName(_cityId), district: n.districtName(_districtId)).label;
  }

  /// The board's picker, mapped by [propertyQueuePlaceIds]; a place the catalogue does not hold is
  /// said, and the place left as it was.
  Future<void> _pickPlace() async {
    final PlaceNames n = widget.names;
    final PlaceSelection? picked = await showPlacePicker(
      context,
      selected: PlaceSelection(
          city: _regionId != null ? n.cityName(_regionId) : n.cityName(_cityId), district: n.districtName(_districtId)),
      includeAll: true,
    );
    if (picked == null || !mounted) return;
    final ({int? regionId, int? cityId, int? districtId})? ids = propertyQueuePlaceIds(n, picked);
    setState(() {
      if (ids == null) {
        _error = kPropertyQueuePlaceUnknown;
        return;
      }
      _error = null;
      _regionId = ids.regionId;
      _cityId = ids.cityId;
      _districtId = ids.districtId;
    });
  }

  void _apply() {
    final List<Object?> numbers = <Object?>[
      _number(_priceMin.text), _number(_priceMax.text), _number(_areaMin.text), _number(_areaMax.text),
      _number(_waitOver.text, whole: true), _number(_waitUnder.text, whole: true),
    ];
    if (numbers.any((Object? n) => n is _Bad)) {
      setState(() => _error = kPropertyQueueNumberInvalid);
      return;
    }
    final PropertyQueueFilter next = widget.current.narrowedAs(PropertyQueueFilter(
      propertyType: _type,
      offerType: _offer,
      advertiserRole: _role,
      regionId: _regionId,
      cityId: _cityId,
      districtId: _districtId,
      licence: _licence,
      hasDisputes: _disputes,
      hasPhotos: _photos,
      priceMin: numbers[0] as num?,
      priceMax: numbers[1] as num?,
      areaMin: numbers[2] as num?,
      areaMax: numbers[3] as num?,
      waitingOverDays: numbers[4] as int?,
      waitingUnderDays: numbers[5] as int?,
    ));
    final PropertyQueueFilterProblem? problem = next.problem;
    if (problem != null && problem != PropertyQueueFilterProblem.emptyQuery) {
      setState(() => _error = kPropertyQueueProblems[problem]);
      return;
    }
    Navigator.of(context).pop(next);
  }

  Widget _heading(String text) => Padding(
        padding: EdgeInsets.only(top: 12.h, bottom: 6.h),
        child: Text(text, style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold)),
      );

  Widget _choices<T>(T? value, List<(T?, String)> options, ValueChanged<T?> onPick) => Wrap(
        spacing: 6.w,
        runSpacing: 6.h,
        children: <Widget>[
          for (final (T?, String) o in options)
            ChoiceChip(
              label: Text(o.$2, style: TextStyle(fontSize: 12.r)),
              selected: value == o.$1,
              selectedColor: AppTheme.accent.withValues(alpha: 0.12),
              onSelected: (_) => setState(() => onPick(o.$1)),
            ),
        ],
      );

  Widget _dropdown(String? value, List<(String, String)> options, ValueChanged<String?> onPick) =>
      DropdownButtonFormField<String?>(
        initialValue: value,
        isExpanded: true,
        menuMaxHeight: 360.h,
        decoration: InputDecoration(
            isDense: true, border: OutlineInputBorder(borderRadius: BorderRadius.circular(12.r))),
        items: <DropdownMenuItem<String?>>[
          DropdownMenuItem<String?>(value: null, child: Text(kPropertyQueueAll, style: TextStyle(fontSize: 13.r))),
          for (final (String, String) o in options)
            DropdownMenuItem<String?>(value: o.$1, child: Text(o.$2, style: TextStyle(fontSize: 13.r))),
        ],
        onChanged: (String? v) => setState(() => onPick(v)),
      );

  Widget _range(TextEditingController from, TextEditingController to, {String fromLabel = kPropertyQueueFrom,
      String toLabel = kPropertyQueueTo, bool whole = false}) {
    InputDecoration deco(String label) => InputDecoration(
        labelText: label, isDense: true, border: OutlineInputBorder(borderRadius: BorderRadius.circular(12.r)));
    final TextInputType keys = TextInputType.numberWithOptions(decimal: !whole);
    // The digits of every script as 0-9, as they are typed (the owner, 4 Dec 2026: «add arabic numbers everywhere»); a box that takes a fraction reads «٫» as the point too. The sheet's own reader
    // ([_number]) understands the marks and commas, so nothing else is filtered here.
    final List<TextInputFormatter> digits = whole ? const <TextInputFormatter>[LatinDigitsFormatter()] : const <TextInputFormatter>[LatinDigitsFormatter(decimal: true)];
    return Row(
      children: <Widget>[
        Expanded(child: TextField(controller: from, keyboardType: keys, inputFormatters: digits, decoration: deco(fromLabel))),
        SizedBox(width: 8.w),
        Expanded(child: TextField(controller: to, keyboardType: keys, inputFormatters: digits, decoration: deco(toLabel))),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.85),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Padding(
                padding: EdgeInsets.fromLTRB(20.w, 16.h, 20.w, 0),
                child: Text(kPropertyQueueSheetTitle, style: TextStyle(fontSize: 16.r, fontWeight: FontWeight.bold)),
              ),
              Flexible(
                child: SingleChildScrollView(
                  padding: EdgeInsets.fromLTRB(20.w, 4.h, 20.w, 8.h),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: <Widget>[
                      _heading(kPropertyQueueType),
                      _dropdown(_type, <(String, String)>[
                        for (final PropertyTypeSpec t in kPropertyTypes.values) (t.key, t.label),
                      ], (String? v) => _type = v),
                      _heading(kPropertyQueueOffer),
                      _dropdown(_offer, <(String, String)>[
                        for (final PropertyOfferType o in PropertyOfferType.values) (o.name, o.label),
                      ], (String? v) => _offer = v),
                      _heading(kPropertyQueueRole),
                      _choices<String>(_role, <(String?, String)>[
                        (null, kPropertyQueueAll),
                        for (final AdvertiserRole r in AdvertiserRole.values) (r.name, r.label),
                      ], (String? v) => _role = v),
                      _heading(kPropertyQueuePlace),
                      OutlinedButton.icon(
                        key: const ValueKey<String>('propertyQueuePlace'),
                        onPressed: _pickPlace,
                        icon: const Icon(Icons.place_outlined, size: 18),
                        label: Align(
                          alignment: AlignmentDirectional.centerStart,
                          child: Text(_placeLabel, style: TextStyle(fontSize: 13.r)),
                        ),
                      ),
                      _heading(kPropertyQueueLicence),
                      _choices<PropertyQueueLicence>(_licence, const <(PropertyQueueLicence?, String)>[
                        (null, kPropertyQueueAll),
                        (PropertyQueueLicence.valid, kPropertyQueueLicenceValid),
                        (PropertyQueueLicence.lapsed, kPropertyQueueLicenceLapsed),
                      ], (PropertyQueueLicence? v) => _licence = v),
                      _heading(kPropertyQueueDisputes),
                      _choices<bool>(_disputes, const <(bool?, String)>[
                        (null, kPropertyQueueAll),
                        (true, kPropertyQueueDisputesYes),
                        (false, kPropertyQueueDisputesNo),
                      ], (bool? v) => _disputes = v),
                      _heading(kPropertyQueuePhotos),
                      _choices<bool>(_photos, const <(bool?, String)>[
                        (null, kPropertyQueueAll),
                        (true, kPropertyQueuePhotosYes),
                        (false, kPropertyQueuePhotosNo),
                      ], (bool? v) => _photos = v),
                      _heading(kPropertyQueuePrice),
                      _range(_priceMin, _priceMax),
                      _heading(kPropertyQueueArea),
                      _range(_areaMin, _areaMax),
                      _heading(kPropertyQueueWaiting),
                      _range(_waitOver, _waitUnder,
                          fromLabel: kPropertyQueueWaitingAtLeast, toLabel: kPropertyQueueWaitingUnder, whole: true),
                    ],
                  ),
                ),
              ),
              // Outside the scrolling fields, so «تطبيق», which is outside them too, never seems to do
              // nothing: a refusal at the foot of a long sheet was off screen (walk, phone 2).
              if (_error != null)
                Padding(
                  padding: EdgeInsets.fromLTRB(20.w, 6.h, 20.w, 0),
                  child: Text(_error!,
                      key: const ValueKey<String>('propertyQueueSheetError'),
                      style: TextStyle(fontSize: 12.r, color: const Color(0xFFB3261E))),
                ),
              Padding(
                padding: EdgeInsets.fromLTRB(20.w, 4.h, 20.w, 12.h),
                child: Row(
                  children: <Widget>[
                    TextButton(
                      onPressed: () => setState(() => _take(const PropertyQueueFilter())),
                      child: Text(kPropertyQueueReset, style: TextStyle(fontSize: 13.r)),
                    ),
                    const Spacer(),
                    ElevatedButton(
                      key: const ValueKey<String>('propertyQueueApply'),
                      onPressed: _apply,
                      style: ElevatedButton.styleFrom(elevation: 0, backgroundColor: AppTheme.accent),
                      child: Text(kPropertyQueueApply, style: TextStyle(fontSize: 13.r, color: Colors.white)),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
