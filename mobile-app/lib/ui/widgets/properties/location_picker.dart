// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:http/http.dart' as http;

import '../../../data/models/asked_service_model.dart' show AskedService;
import '../../../data/places.dart';
import '../../../data/properties/maps_config.dart';
import '../../../shared.dart';
import '../../../styles/app_theme.dart';
import '../place_picker.dart';
import '../custom_textformfield.dart';
import 'pin_map.dart';

/// Where a listing is: the answer the location step collects.
///
/// A plain value object held by the form's parent `State`, so the step's
/// widgets can be disposed by the `PageView` without losing the answer.
class PropertyLocation {
  PropertyLocation({
    this.city = '',
    this.district = '',
    this.lat,
    this.lng,
    this.locationUrl = '',
  });

  String city;
  String district;
  double? lat;
  double? lng;
  String locationUrl;

  bool get hasPin => lat != null && lng != null;
}

/// One Mapbox Geocoding result.
///
/// Unlike Google's Autocomplete, the geocoder answers with the coordinates
/// already attached, so choosing a suggestion needs no second billed call and
/// no session token to make that pair cheap. What was two requests and a
/// token dance is one request.
class _PlaceSuggestion {
  const _PlaceSuggestion({
    required this.description,
    required this.lat,
    required this.lng,
    required this.district,
  });

  /// What the row shows: Mapbox's `place_name`, already in Arabic.
  final String description;
  final double lat;
  final double lng;

  /// The neighbourhood, when the geocoder named one — used to prefill the
  /// district field, and empty when it did not.
  final String district;
}

/// The location step of the property form.
///
/// The city AND the حي come from [PlaceField] and only from it. The
/// vocabulary is append-only and every filter compares by equality, so a
/// place string geocoded out of Mapbox would file the listing under a spelling
/// no filter returns.
///
/// The district used to be a free-text box, and that was the same defect the
/// city field was fixed for one level down: «النرجس», «حي النرجس» and «النرجس »
/// are three districts to an equality filter and one district to the person
/// typing them. What the address search fills now is the *pin* — and a
/// district only when the suggestion's neighbourhood is one the vocabulary
/// actually lists.
class PropertyLocationPicker extends StatefulWidget {
  const PropertyLocationPicker({
    super.key,
    required this.value,
    required this.onChanged,
    this.enabled = true,
    this.pinRequired = false,
    this.showPlaceField = true,
    this.showLinkField = true,
  });

  final PropertyLocation value;

  /// False where the form asks the place itself (the request form's own city step), so the
  /// picker brings only the search, the map, the pin and the optional link — the owner, 6 Nov
  /// 2026: «post a project» asked the customer to paste a link; "make it like publish a property
  /// where they pick the location then mapbox". The map's camera still follows [value]'s city.
  final bool showPlaceField;

  /// False where the form does not ask for a pasted maps link (the request form, owner 10 Nov 2026:
  /// "google map link remove it"): the pin is the location, and a link already stored on the value
  /// is carried through an edit untouched, not shown and not wiped.
  final bool showLinkField;
  final ValueChanged<PropertyLocation> onChanged;
  final bool enabled;

  /// Marks the map and explains why an unset pin will block the step. Said
  /// before the step refuses, because the pin is the only field whose absence
  /// is invisible on the listing itself — the ad publishes and simply never
  /// appears on the map.
  final bool pinRequired;

  @override
  State<PropertyLocationPicker> createState() => _PropertyLocationPickerState();
}

class _PropertyLocationPickerState extends State<PropertyLocationPicker> {
  late final TextEditingController _mapsUrl =
      TextEditingController(text: widget.value.locationUrl);
  final TextEditingController _search = TextEditingController();

  Timer? _debounce;
  List<_PlaceSuggestion> _suggestions = <_PlaceSuggestion>[];
  bool _searching = false;

  @override
  void dispose() {
    _debounce?.cancel();
    _mapsUrl.dispose();
    _search.dispose();
    super.dispose();
  }

  void _emit() => widget.onChanged(widget.value);

  // ------------------------------------------------------------ places search

  void _onQueryChanged(String raw) {
    _debounce?.cancel();
    final String query = raw.trim();
    if (query.length < 3) {
      setState(() => _suggestions = <_PlaceSuggestion>[]);
      return;
    }
    // 450ms of quiet before a billed request — typing must not stream
    // keystrokes to a paid API.
    _debounce = Timer(const Duration(milliseconds: 450), () {
      _fetchSuggestions(query);
    });
  }

  Future<void> _fetchSuggestions(String query) async {
    if (!MapsConfig.configured) return;
    setState(() => _searching = true);
    try {
      final Uri uri = Uri.https(
        'api.mapbox.com',
        '/geocoding/v5/mapbox.places/${Uri.encodeComponent(query)}.json',
        <String, String>{
          'access_token': MapsConfig.token,
          // Saudi Arabia only, answered in Arabic. `proximity` biases the
          // ranking towards the city the author already chose, so "الملز"
          // finds the Riyadh one rather than a lookalike four regions away.
          'country': 'sa',
          'language': 'ar',
          'limit': '5',
          'types': 'address,neighborhood,locality,place,poi',
          'proximity': '${MapsConfig.defaultLng},${MapsConfig.defaultLat}',
        },
      );
      final http.Response response =
          await http.get(uri).timeout(const Duration(seconds: 8));
      final dynamic body = jsonDecode(response.body);
      final List<_PlaceSuggestion> next = <_PlaceSuggestion>[];
      if (body is Map && body['features'] is List) {
        for (final dynamic feature in body['features'] as List) {
          if (feature is! Map) continue;
          final String name = (feature['place_name'] as String? ?? '').trim();
          // GeoJSON order: [longitude, latitude]. Reading these the other way
          // round puts every pin in the sea, and the bounds check below would
          // then silently drop the lot.
          final dynamic centre = feature['center'];
          if (name.isEmpty || centre is! List || centre.length < 2) continue;
          final num? lng = centre[0] as num?;
          final num? lat = centre[1] as num?;
          if (!MapsConfig.insideKingdom(lat, lng)) continue;
          next.add(_PlaceSuggestion(
            description: name,
            lat: lat!.toDouble(),
            lng: lng!.toDouble(),
            district: _districtOf(feature),
          ));
        }
      }
      if (mounted) setState(() => _suggestions = next);
    } catch (_) {
      // A failed search is an empty list, never an error banner — the step
      // works without search at all.
      if (mounted) setState(() => _suggestions = <_PlaceSuggestion>[]);
    } finally {
      if (mounted) setState(() => _searching = false);
    }
  }

  /// The neighbourhood Mapbox attached to a result, or ''.
  ///
  /// Read from `context`, which is the hierarchy of places the feature sits
  /// in — the entry whose id starts with `neighborhood` is the district a
  /// Saudi address would name. Absent for most rural results, which is why the
  /// field it prefills stays editable.
  static String _districtOf(Map<dynamic, dynamic> feature) {
    final dynamic context = feature['context'];
    if (context is! List) return '';
    for (final dynamic entry in context) {
      if (entry is! Map) continue;
      final String id = (entry['id'] as String? ?? '');
      if (id.startsWith('neighborhood')) {
        return (entry['text'] as String? ?? '').trim();
      }
    }
    return '';
  }

  /// Applies a chosen suggestion: the pin, and the حي when the geocoder named
  /// one the vocabulary actually lists.
  ///
  /// The name used to be written through verbatim, which is how a `placeTags`
  /// entry no filter can produce got there — Mapbox's idea of a neighbourhood
  /// is a caption, and the district is a vocabulary now. Anything it does not
  /// match is dropped rather than stored: the author still has [PlaceField],
  /// and a listing filed under a spelling no picker offers is a listing the
  /// district filter can never return.
  void _pickSuggestion(_PlaceSuggestion suggestion) {
    FocusScope.of(context).unfocus();
    setState(() {
      _suggestions = <_PlaceSuggestion>[];
      _search.text = suggestion.description;
      widget.value.lat = suggestion.lat;
      widget.value.lng = suggestion.lng;
      if (widget.value.district.trim().isEmpty &&
          Districts.isDistrictOf(widget.value.city, suggestion.district)) {
        widget.value.district = suggestion.district.trim();
      }
    });
    _emit();
  }

  // -------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        if (widget.showPlaceField)
        PlaceField(
          value: PlaceSelection(
            city: widget.value.city,
            district: widget.value.district,
          ),
          enabled: widget.enabled,
          label: 'الموقع',
          hint: 'اختر المنطقة ثم المدينة ثم الحي',
          onChanged: (PlaceSelection picked) {
            setState(() {
              widget.value.city = picked.city;
              widget.value.district = picked.district;
            });
            _emit();
          },
        ),
        if (MapsConfig.placesConfigured) ...<Widget>[
          if (widget.showPlaceField) SizedBox(height: 16.h),
          _label('البحث عن الموقع', 'اكتب العنوان واختر من الاقتراحات لتحديد '
              'الموقع على الخريطة'),
          SizedBox(height: 8.h),
          _searchBox(),
          if (_suggestions.isNotEmpty) _suggestionsList(),
        ],
        if (MapsConfig.canRenderMaps) ...<Widget>[
          SizedBox(height: 12.h),
          _label(
            widget.pinRequired ? 'الموقع على الخريطة *' : 'الموقع على الخريطة',
            widget.pinRequired && !widget.value.hasPin
                ? 'مطلوب — بدون تحديد الموقع لن يظهر إعلانك للباحثين على الخريطة'
                : 'اضغط لوضع الدبوس، أو اختر من نتائج البحث أعلاه',
          ),
          SizedBox(height: 8.h),
          PinMap(
            lat: widget.value.lat,
            lng: widget.value.lng,
            // The camera follows the place picked above. Without it the map
            // opened on الرياض for everybody, so an author in جازان had a
            // thousand kilometres of panning between them and their own plot —
            // which is most of why so few listings carried a pin at all.
            city: widget.value.city,
            district: widget.value.district,
            enabled: widget.enabled,
            onPinned: (double lat, double lng) {
              setState(() {
                widget.value.lat = lat;
                widget.value.lng = lng;
              });
              _emit();
            },
          ),
          if (widget.value.hasPin) ...<Widget>[
            SizedBox(height: 8.h),
            _pinRow(),
          ],
        ],
        if (widget.showLinkField) ...<Widget>[
          SizedBox(height: 16.h),
          _label(
            'رابط الموقع من الخرائط',
            'اختياري — الصق رابطًا من خرائط قوقل أو آبل',
          ),
          SizedBox(height: 8.h),
          CustomField(
            width: double.infinity,
            height: 52.h,
            maxLength: 500,
            controller: _mapsUrl,
            enabled: widget.enabled,
            textDirection: TextDirection.ltr,
            textAlign: TextAlign.left,
            keyType: TextInputType.url,
            hint: 'https://maps.app.goo.gl/…',
            onChanged: (String text) {
              widget.value.locationUrl = text.trim();
              _emit();
            },
            onTap: () => adjustCursor(_mapsUrl, setState),
          ),
        ],
      ],
    );
  }

  Widget _label(String text, [String? hint]) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Text(
          text,
          textAlign: TextAlign.start,
          style: TextStyle(
            fontSize: 13.r,
            color: Colors.black54,
            fontWeight: FontWeight.w600,
          ),
        ),
        if (hint != null) ...<Widget>[
          SizedBox(height: 2.h),
          Text(
            hint,
            textAlign: TextAlign.start,
            style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
          ),
        ],
      ],
    );
  }

  Widget _searchBox() {
    return TextField(
      controller: _search,
      enabled: widget.enabled,
      onChanged: _onQueryChanged,
      style: TextStyle(fontSize: 13.r),
      decoration: InputDecoration(
        isDense: true,
        filled: true,
        fillColor: Colors.white,
        hintText: 'مثال: حي النرجس، الرياض',
        prefixIcon: _searching
            ? Padding(
                padding: EdgeInsets.all(12.r),
                child: SizedBox(
                  width: 16.r,
                  height: 16.r,
                  child: const CircularProgressIndicator(strokeWidth: 2),
                ),
              )
            : Icon(Icons.search, size: 20.r, color: AppTheme.textFaint),
        contentPadding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 12.h),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14.r),
          borderSide: BorderSide(color: AppTheme.border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14.r),
          borderSide: BorderSide(color: AppTheme.border),
        ),
      ),
    );
  }

  Widget _suggestionsList() {
    return Container(
      margin: EdgeInsets.only(top: 6.h),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(
        children: <Widget>[
          for (final _PlaceSuggestion suggestion in _suggestions)
            ListTile(
              dense: true,
              leading: Icon(Icons.place_outlined,
                  size: 18.r, color: AppTheme.accent),
              title: Text(
                suggestion.description,
                style: TextStyle(fontSize: 12.5.r),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
              onTap: () => _pickSuggestion(suggestion),
            ),
        ],
      ),
    );
  }

  Widget _pinRow() {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
      decoration: BoxDecoration(
        color: AppTheme.tint.withValues(alpha: .5),
        borderRadius: BorderRadius.circular(14.r),
      ),
      child: Row(
        children: <Widget>[
          Icon(Icons.check_circle, size: 18.r, color: AppTheme.accent),
          SizedBox(width: 8.w),
          Expanded(
            child: Text(
              'تم تحديد الموقع على الخريطة',
              style: TextStyle(fontSize: 12.r, color: AppTheme.textPrimary),
            ),
          ),
          TextButton(
            onPressed: !widget.enabled
                ? null
                : () {
                    setState(() {
                      widget.value.lat = null;
                      widget.value.lng = null;
                    });
                    _emit();
                  },
            child: Text('إزالة', style: TextStyle(fontSize: 12.r)),
          ),
        ],
      ),
    );
  }
}

/// The maps URL the detail page opens: the author's pasted link when it
/// passes the host whitelist, else a link built from the pin, else nothing.
String propertyMapsUrl(
    {required String locationUrl, double? lat, double? lng}) {
  final String pasted = AskedService.mapsUrlOrEmpty(locationUrl);
  if (pasted.isNotEmpty) return pasted;
  if (lat != null && lng != null) {
    return 'https://www.google.com/maps/search/?api=1&query=$lat%2C$lng';
  }
  return '';
}
