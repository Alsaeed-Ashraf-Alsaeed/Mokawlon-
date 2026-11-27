// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data.dart';
import '../../data/arabic_text.dart';
import '../../data/places.dart';
import '../../styles/app_theme.dart';

/// A place, as far down as the person chose to go.
///
/// [city] is an `AllCities.cities` entry — a region standing for the whole
/// province, or a city inside one. [district] is a `Districts` entry of that
/// city, or empty.
class PlaceSelection {
  const PlaceSelection({this.city = '', this.district = ''});

  final String city;
  final String district;

  bool get isEmpty => city.trim().isEmpty;

  /// What the field shows: the narrowest rung first, because that is the part
  /// the reader is checking.
  String get label {
    if (city.trim().isEmpty) return '';
    return district.trim().isEmpty ? city : '$district — $city';
  }

  PlaceSelection copyWith({String? city, String? district}) => PlaceSelection(
        city: city ?? this.city,
        district: district ?? this.district,
      );

  @override
  bool operator ==(Object other) =>
      other is PlaceSelection && other.city == city && other.district == district;

  @override
  int get hashCode => Object.hash(city, district);
}

/// Picks a place by narrowing: المنطقة ← المدينة ← الحي.
///
/// ## What it replaces
///
/// [showCityPicker], which offered all 139 places as one flat, searchable
/// list. That list reads the way the data is *stored* rather than the way
/// anybody thinks about where they are — الدرعية and الرياض sat as peers a
/// hundred rows apart — and it stopped at the city, which for الرياض is seven
/// million people. Underneath it the publish form asked for the الحي as free
/// text, which is the same defect the city field was fixed for one level down:
/// «النرجس», «حي النرجس» and «النرجس » are three districts to an equality
/// filter and one district to the person typing them, so a listing filed under
/// a typo is invisible to the search that wants it.
///
/// So: a drill-down, and every rung is **picked**. Nothing here is typed except
/// the search that jumps you down the list you are already on.
///
/// ## Stopping early is a finished answer
///
/// Each stage carries a row that accepts what has been chosen so far — the
/// whole province, or the whole city. That is not a concession: `placeTags`
/// answers a region tag and a city tag through the same `array-contains`, so a
/// province-wide search costs exactly what a district search costs. A city the
/// vocabulary lists no districts for simply has no third stage, which is what
/// every city had before [Districts] existed.
///
/// ## One string, two rungs
///
/// الرياض names the province and the city inside it, and `AllCities.cities`
/// has one entry for the pair because that is what the stored documents hold —
/// the 13 regions were the entire list at launch. So the city stage offers the
/// region's own name first, as its seat, labelled so the two identical rows are
/// not read as a bug.
Future<PlaceSelection?> showPlacePicker(
  BuildContext context, {
  PlaceSelection? selected,
  /// Filter screens set this: it adds the rows that widen back out — كل
  /// المناطق, كل مدن المنطقة, كل الأحياء. Without it a person who picked a
  /// city has no way back to the unfiltered list short of leaving the page.
  bool includeAll = false,

  /// Whether to offer the third rung at all.
  ///
  /// Off for anything the database stores a city for and no حي — a
  /// contractor's account, a project, a goods listing. Offering a district
  /// there would let somebody narrow a search to a field the documents do not
  /// carry, which returns nothing and reads as a broken filter rather than as
  /// an empty one.
  bool districts = true,
}) {
  return showModalBottomSheet<PlaceSelection>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (_) => _PlaceSheet(
      selected: selected ?? const PlaceSelection(),
      includeAll: includeAll,
      districts: districts,
    ),
  );
}

enum _Stage { region, city, district }

class _PlaceSheet extends StatefulWidget {
  const _PlaceSheet({
    required this.selected,
    required this.includeAll,
    required this.districts,
  });

  final PlaceSelection selected;
  final bool includeAll;
  final bool districts;

  @override
  State<_PlaceSheet> createState() => _PlaceSheetState();
}

class _PlaceSheetState extends State<_PlaceSheet> {
  final TextEditingController _search = TextEditingController();

  late String _region = AllCities.regionOf(widget.selected.city);
  /// The city rung's current value, or `''` when the selection names a whole
  /// province rather than a city.
  ///
  /// The seat and its province are the same string — الرياض is both — so this
  /// cannot be read off the value alone. A حي attached to it is the evidence:
  /// a province cannot have one, so a selection carrying one was made at the
  /// city rung. Without that, a bare region opens as a province, which is the
  /// wider and safer reading for a filter.
  ///
  /// Getting this wrong costs a tap rather than data: reopening the picker to
  /// change the حي of a listing in الرياض used to land on the city stage with
  /// the district forgotten, instead of on the district stage where it was
  /// left. The website's `atCityRung` decides the same question the same way.
  late String _city = AllCities.isRegion(widget.selected.city) &&
          widget.selected.district.trim().isEmpty
      ? ''
      : widget.selected.city;
  late _Stage _stage = _openingStage();
  String _query = '';

  /// Opens where the reader left off rather than at the top.
  ///
  /// Someone reopening the picker to change their حي should not have to walk
  /// the province and the city again to get back to the rung they came for.
  _Stage _openingStage() {
    if (widget.districts && _city.isNotEmpty && Districts.has(_city)) {
      return _Stage.district;
    }
    if (_region.isNotEmpty) return _Stage.city;
    return _Stage.region;
  }

  /// Whether [city] opens a third rung on THIS sheet.
  bool _hasDistricts(String city) => widget.districts && Districts.has(city);

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  void _goto(_Stage stage) {
    setState(() {
      _stage = stage;
      _query = '';
      _search.clear();
    });
  }

  // ------------------------------------------------------------------ rows

  List<String> get _rows {
    List<String> all;
    switch (_stage) {
      case _Stage.region:
        all = AllCities.regions.keys.toList(growable: false);
        break;
      case _Stage.city:
        all = AllCities.citiesOf(_region);
        break;
      case _Stage.district:
        all = Districts.of(_city);
        break;
    }
    final String needle = normalizeArabic(_query.trim());
    if (needle.isEmpty) return all;
    // Folded on both sides, like every search in the app: 'مكـة المكرمة' and
    // 'الجـوف' carry a tatweel and are otherwise impossible to type.
    return all
        .where((String v) => normalizeArabic(v).contains(needle))
        .toList(growable: false);
  }

  void _pickRow(String value) {
    switch (_stage) {
      case _Stage.region:
        setState(() {
          _region = value;
          // Everything below resets. Keeping a حي from الرياض under a newly
          // chosen جازان is how a filter comes to describe a place that does
          // not exist, and the sheet would not show it.
          _city = '';
        });
        _goto(_Stage.city);
        break;
      case _Stage.city:
        setState(() => _city = value);
        if (_hasDistricts(value)) {
          _goto(_Stage.district);
        } else {
          // No third rung for this city — the city IS the answer.
          Navigator.of(context).pop(PlaceSelection(city: value));
        }
        break;
      case _Stage.district:
        Navigator.of(context).pop(PlaceSelection(city: _city, district: value));
        break;
    }
  }

  /// The row that accepts what has been chosen so far and closes.
  void _acceptHere() {
    switch (_stage) {
      case _Stage.region:
        // Only reachable with [includeAll]: it clears the filter.
        Navigator.of(context).pop(const PlaceSelection());
        break;
      case _Stage.city:
        Navigator.of(context).pop(PlaceSelection(city: _region));
        break;
      case _Stage.district:
        Navigator.of(context).pop(PlaceSelection(city: _city));
        break;
    }
  }

  String get _acceptLabel {
    if (_stage == _Stage.region) return 'كل المناطق';
    if (_stage == _Stage.city) return 'كل مدن $_region';
    return 'كل أحياء $_city';
  }

  String get _title {
    if (_stage == _Stage.region) return 'اختر المنطقة';
    if (_stage == _Stage.city) return 'اختر المدينة';
    return 'اختر الحي';
  }

  String get _hint {
    if (_stage == _Stage.region) return 'ابحث عن منطقة';
    if (_stage == _Stage.city) return 'ابحث عن مدينة';
    return 'ابحث عن حي';
  }

  /// The rung above, or null at the top. Drives both the back arrow and the
  /// breadcrumb, so the two can never disagree about where "up" is.
  _Stage? get _up {
    if (_stage == _Stage.region) return null;
    if (_stage == _Stage.city) return _Stage.region;
    return _Stage.city;
  }

  @override
  Widget build(BuildContext context) {
    final List<String> rows = _rows;
    // The district stage always offers "no district": most listings outside
    // the biggest cities genuinely do not have one worth naming, and a stage
    // you cannot leave without answering is a stage that gets answered wrong.
    final bool showAccept = widget.includeAll || _stage == _Stage.district;

    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: Container(
        height: 580.h + MediaQuery.paddingOf(context).bottom,
        padding: EdgeInsets.only(bottom: MediaQuery.paddingOf(context).bottom),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.vertical(top: Radius.circular(22.r)),
        ),
        child: Column(
          children: <Widget>[
            SizedBox(height: 10.h),
            Container(
              width: 40.w,
              height: 4.h,
              decoration: BoxDecoration(
                color: Colors.grey.shade300,
                borderRadius: BorderRadius.circular(4.r),
              ),
            ),
            SizedBox(height: 12.h),
            _header(),
            if (_stage != _Stage.region) _breadcrumb(),
            SizedBox(height: 10.h),
            _searchBox(),
            SizedBox(height: 6.h),
            Expanded(
              child: rows.isEmpty && !showAccept
                  ? Center(
                      child: Text(
                        'لا توجد نتائج',
                        style: TextStyle(fontSize: 14.r, color: Colors.black45),
                      ),
                    )
                  : ListView.separated(
                      // A list of each stage's own, so each opens at its top: shared, a region picked after a
                      // scroll opened its cities as far down, «كل مدن …» and the first cities above the view.
                      key: ValueKey<_Stage>(_stage),
                      itemCount: rows.length + (showAccept ? 1 : 0),
                      separatorBuilder: (_, __) =>
                          Divider(height: 1.h, color: Colors.black12),
                      itemBuilder: (BuildContext ctx, int index) {
                        if (showAccept && index == 0) {
                          return _row(
                            _acceptLabel,
                            highlighted: true,
                            leading: Icons.public,
                            onTap: _acceptHere,
                          );
                        }
                        final String value =
                            rows[showAccept ? index - 1 : index];
                        final bool seat =
                            _stage == _Stage.city && value == _region;
                        final bool opensAnother = _stage == _Stage.region ||
                            (_stage == _Stage.city && _hasDistricts(value));
                        return _row(
                          seat ? '$value (المدينة)' : value,
                          selected: _isSelected(value),
                          trailingChevron: opensAnother,
                          onTap: () => _pickRow(value),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }

  bool _isSelected(String value) {
    if (_stage == _Stage.region) return value == _region;
    if (_stage == _Stage.city) return value == _city;
    return value == widget.selected.district;
  }

  Widget _header() {
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 8.w),
      child: Row(
        textDirection: TextDirection.rtl,
        children: <Widget>[
          SizedBox(
            width: 44.w,
            child: _up == null
                ? const SizedBox.shrink()
                : IconButton(
                    // Points the way "back" points in an RTL layout.
                    icon: Icon(Icons.arrow_forward, size: 20.r),
                    color: AppTheme.textSecondary,
                    onPressed: () => _goto(_up!),
                    tooltip: 'رجوع',
                  ),
          ),
          Expanded(
            child: Text(
              _title,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 17.r,
                fontWeight: FontWeight.bold,
                color: Colors.black87,
              ),
            ),
          ),
          SizedBox(width: 44.w),
        ],
      ),
    );
  }

  /// Where you are, and a tap back to any rung above. A three-stage drill-down
  /// without one is a place you can get lost in.
  Widget _breadcrumb() {
    final List<Widget> parts = <Widget>[
      _crumb(_region, () => _goto(_Stage.region)),
      if (_stage == _Stage.district) ...<Widget>[
        Text(' ‹ ',
            style: TextStyle(fontSize: 12.r, color: AppTheme.textFaint)),
        _crumb(_city, () => _goto(_Stage.city)),
      ],
    ];
    return Padding(
      padding: EdgeInsets.only(top: 4.h),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        textDirection: TextDirection.rtl,
        children: parts,
      ),
    );
  }

  Widget _crumb(String label, VoidCallback onTap) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(6.r),
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 4.w, vertical: 2.h),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12.5.r,
            color: AppTheme.accent,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
    );
  }

  Widget _searchBox() {
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 16.w),
      child: Container(
        height: 46.h,
        decoration: BoxDecoration(
          color: Colors.grey.shade100,
          borderRadius: BorderRadius.circular(12.r),
        ),
        child: Directionality(
          textDirection: TextDirection.rtl,
          child: Row(
            children: <Widget>[
              SizedBox(width: 12.w),
              Icon(Icons.search, size: 20.r, color: Colors.black38),
              Expanded(
                child: TextField(
                  controller: _search,
                  onChanged: (String value) => setState(() => _query = value),
                  textDirection: TextDirection.rtl,
                  textAlign: TextAlign.right,
                  style: TextStyle(fontSize: 15.r, color: Colors.black87),
                  decoration: InputDecoration(
                    border: InputBorder.none,
                    contentPadding: EdgeInsets.symmetric(horizontal: 10.w),
                    hintText: _hint,
                    hintTextDirection: TextDirection.rtl,
                    hintStyle:
                        TextStyle(fontSize: 14.r, color: Colors.grey.shade400),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _row(
    String label, {
    bool selected = false,
    bool highlighted = false,
    bool trailingChevron = false,
    IconData? leading,
    required VoidCallback onTap,
  }) {
    final Color colour =
        selected || highlighted ? AppTheme.accent : Colors.black87;
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 18.w, vertical: 14.h),
        child: Row(
          textDirection: TextDirection.rtl,
          children: <Widget>[
            if (leading != null) ...<Widget>[
              Icon(leading, size: 17.r, color: AppTheme.accent),
              SizedBox(width: 8.w),
            ],
            if (selected) ...<Widget>[
              Icon(Icons.check, size: 18.r, color: AppTheme.accent),
              SizedBox(width: 8.w),
            ],
            Expanded(
              child: Text(
                label,
                textDirection: TextDirection.rtl,
                textAlign: TextAlign.right,
                style: TextStyle(
                  fontSize: 15.r,
                  color: colour,
                  fontWeight: selected || highlighted
                      ? FontWeight.bold
                      : FontWeight.normal,
                ),
              ),
            ),
            // Says the row opens another list rather than closing the sheet —
            // the one thing a drill-down owes the person tapping it.
            if (trailingChevron)
              Icon(Icons.chevron_left, size: 20.r, color: Colors.black26),
          ],
        ),
      ),
    );
  }
}

/// Read-only field that opens [showPlacePicker] when tapped.
///
/// The counterpart of `CityField`, and the same bargain: the value can only
/// ever have come from the vocabulary, because there is no way to type into it.
class PlaceField extends StatelessWidget {
  const PlaceField({
    super.key,
    required this.value,
    required this.onChanged,
    this.label = 'الموقع',
    this.hint = 'اختر المنطقة والمدينة',
    this.error,
    this.enabled = true,
    this.includeAll = false,
    this.districts = true,
    this.description,
  });

  final PlaceSelection value;
  final ValueChanged<PlaceSelection> onChanged;
  final String label;
  final String hint;

  /// A line under [label], above the field, saying what the place is the place OF (goods plan §3.4: «المنطقة ثم المدينة ثم الحي حيث توجد البضاعة»). Null (every other form) draws
  /// exactly what the field always drew.
  final String? description;
  final String? error;
  final bool enabled;
  final bool includeAll;

  /// See [showPlacePicker.districts].
  final bool districts;

  @override
  Widget build(BuildContext context) {
    final bool empty = value.isEmpty;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text(
          label,
          textAlign: TextAlign.right,
          style: TextStyle(
            fontSize: 13.r,
            color: Colors.black54,
            fontWeight: FontWeight.w600,
          ),
        ),
        if (description != null) ...<Widget>[
          SizedBox(height: 2.h),
          Text(
            description!,
            textAlign: TextAlign.right,
            style: TextStyle(fontSize: 11.r, height: 1.5, color: AppTheme.textFaint),
          ),
        ],
        SizedBox(height: 8.h),
        InkWell(
          borderRadius: BorderRadius.circular(14.r),
          onTap: enabled
              ? () async {
                  FocusScope.of(context).unfocus();
                  final PlaceSelection? picked = await showPlacePicker(
                    context,
                    selected: empty ? null : value,
                    includeAll: includeAll,
                    districts: districts,
                  );
                  if (picked != null) onChanged(picked);
                }
              : null,
          child: Container(
            constraints: BoxConstraints(minHeight: 54.h),
            padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
            decoration: BoxDecoration(
              color: Colors.grey.shade50,
              borderRadius: BorderRadius.circular(14.r),
              border: Border.all(
                color:
                    error != null ? Colors.red.shade300 : Colors.grey.shade300,
              ),
            ),
            child: Directionality(
              textDirection: TextDirection.rtl,
              child: Row(
                children: <Widget>[
                  Icon(Icons.place_outlined, size: 20.r, color: Colors.black38),
                  SizedBox(width: 10.w),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        Text(
                          empty ? hint : value.city,
                          textDirection: TextDirection.rtl,
                          textAlign: TextAlign.right,
                          style: TextStyle(
                            fontSize: 15.r,
                            color:
                                empty ? Colors.grey.shade400 : Colors.black87,
                          ),
                        ),
                        // The حي on its own line rather than appended: it is
                        // the rung the reader is checking, and a long
                        // «النرجس — الرياض» on one line truncates the half
                        // that matters.
                        if (!empty && value.district.isNotEmpty) ...<Widget>[
                          SizedBox(height: 2.h),
                          Text(
                            'حي ${value.district}',
                            textDirection: TextDirection.rtl,
                            textAlign: TextAlign.right,
                            style: TextStyle(
                              fontSize: 12.5.r,
                              color: AppTheme.accent,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  Icon(Icons.keyboard_arrow_down,
                      size: 22.r, color: Colors.black38),
                ],
              ),
            ),
          ),
        ),
        if (error != null)
          Padding(
            padding: EdgeInsets.only(top: 6.h),
            child: Text(
              error!,
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 12.r, color: Colors.red.shade700),
            ),
          ),
      ],
    );
  }
}
