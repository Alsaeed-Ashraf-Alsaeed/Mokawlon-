import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:http/http.dart' as http;

import '../../../data/models/asked_service_model.dart' show AskedService;
import '../../../data/properties/maps_config.dart';
import '../../../shared.dart';
import '../../../styles/app_theme.dart';
import '../city_picker.dart';
import '../custom_textformfield.dart';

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

/// One Places Autocomplete suggestion.
class _PlaceSuggestion {
  const _PlaceSuggestion({required this.placeId, required this.description});
  final String placeId;
  final String description;
}

/// The location step of the property form.
///
/// The city comes from [CityField] and **only** from it — the `AllCities`
/// vocabulary is append-only and every filter compares by equality, so a
/// city string geocoded out of Google would file the listing under a
/// spelling no filter returns. What Places search fills is the *pin* and the
/// *district*, which are free-form by design.
class PropertyLocationPicker extends StatefulWidget {
  const PropertyLocationPicker({
    super.key,
    required this.value,
    required this.onChanged,
    this.enabled = true,
  });

  final PropertyLocation value;
  final ValueChanged<PropertyLocation> onChanged;
  final bool enabled;

  @override
  State<PropertyLocationPicker> createState() => _PropertyLocationPickerState();
}

class _PropertyLocationPickerState extends State<PropertyLocationPicker> {
  late final TextEditingController _district =
      TextEditingController(text: widget.value.district);
  late final TextEditingController _mapsUrl =
      TextEditingController(text: widget.value.locationUrl);
  final TextEditingController _search = TextEditingController();

  Timer? _debounce;
  List<_PlaceSuggestion> _suggestions = <_PlaceSuggestion>[];
  bool _searching = false;

  /// One Autocomplete session per focus-to-selection round, which is how
  /// Google bills the cheaper session rate rather than per keystroke.
  String _sessionToken = _newToken();

  static String _newToken() {
    final Random random = Random();
    return List<String>.generate(
      32,
      (_) => random.nextInt(16).toRadixString(16),
    ).join();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _district.dispose();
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
    if (!MapsConfig.placesConfigured) return;
    setState(() => _searching = true);
    try {
      final Uri uri = Uri.https(
        'maps.googleapis.com',
        '/maps/api/place/autocomplete/json',
        <String, String>{
          'input': query,
          'components': 'country:sa',
          'language': 'ar',
          'sessiontoken': _sessionToken,
          'key': MapsConfig.placesKey,
        },
      );
      final http.Response response =
          await http.get(uri).timeout(const Duration(seconds: 8));
      final dynamic body = jsonDecode(response.body);
      final List<_PlaceSuggestion> next = <_PlaceSuggestion>[];
      if (body is Map && body['predictions'] is List) {
        for (final dynamic p in body['predictions'] as List) {
          if (p is Map && p['place_id'] is String && p['description'] is String) {
            next.add(_PlaceSuggestion(
              placeId: p['place_id'] as String,
              description: p['description'] as String,
            ));
          }
        }
      }
      if (mounted) setState(() => _suggestions = next.take(5).toList());
    } catch (_) {
      // A failed search is an empty list, never an error banner — the step
      // works without search at all.
      if (mounted) setState(() => _suggestions = <_PlaceSuggestion>[]);
    } finally {
      if (mounted) setState(() => _searching = false);
    }
  }

  Future<void> _pickSuggestion(_PlaceSuggestion suggestion) async {
    FocusScope.of(context).unfocus();
    setState(() {
      _suggestions = <_PlaceSuggestion>[];
      _search.text = suggestion.description;
    });
    try {
      final Uri uri = Uri.https(
        'maps.googleapis.com',
        '/maps/api/place/details/json',
        <String, String>{
          'place_id': suggestion.placeId,
          'fields': 'geometry,address_components',
          'language': 'ar',
          'sessiontoken': _sessionToken,
          'key': MapsConfig.placesKey,
        },
      );
      // The Details call closes this billing session; the next search opens
      // a fresh one.
      _sessionToken = _newToken();
      final http.Response response =
          await http.get(uri).timeout(const Duration(seconds: 8));
      final dynamic body = jsonDecode(response.body);
      final dynamic result = body is Map ? body['result'] : null;
      if (result is! Map) return;

      final dynamic location =
          ((result['geometry'] as Map?)?['location']) as Map?;
      final num? lat = location?['lat'] as num?;
      final num? lng = location?['lng'] as num?;
      if (lat != null && lng != null) {
        // Clamp-checked, not clamped: a pin outside the Kingdom is refused
        // by the rules, so it is dropped here rather than teleported.
        final bool inside = lat >= MapsConfig.minLat &&
            lat <= MapsConfig.maxLat &&
            lng >= MapsConfig.minLng &&
            lng <= MapsConfig.maxLng;
        if (inside) {
          widget.value.lat = lat.toDouble();
          widget.value.lng = lng.toDouble();
        }
      }

      // The district, from the components Google names a neighbourhood or
      // sublocality — filled only when the author has not typed one.
      if (_district.text.trim().isEmpty &&
          result['address_components'] is List) {
        for (final dynamic component in result['address_components'] as List) {
          if (component is! Map) continue;
          final List<dynamic> types =
              component['types'] is List ? component['types'] as List : const [];
          if (types.contains('neighborhood') ||
              types.contains('sublocality') ||
              types.contains('sublocality_level_1')) {
            final String name = (component['long_name'] as String? ?? '').trim();
            if (name.isNotEmpty) {
              _district.text = name;
              widget.value.district = name;
            }
            break;
          }
        }
      }
      if (mounted) setState(() {});
      _emit();
    } catch (_) {
      // Losing the details call loses the pin, not the listing.
    }
  }

  // -------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        CityField(
          value: widget.value.city,
          enabled: widget.enabled,
          label: 'المدينة',
          onChanged: (String city) {
            setState(() => widget.value.city = city);
            _emit();
          },
        ),
        SizedBox(height: 16.h),
        _label('الحي', 'يظهر على الإعلان بجانب المدينة'),
        SizedBox(height: 8.h),
        CustomField(
          width: double.infinity,
          height: 52.h,
          maxLength: 60,
          controller: _district,
          enabled: widget.enabled,
          hint: 'مثال: النرجس',
          onChanged: (String text) {
            widget.value.district = text.trim();
            _emit();
          },
          onTap: () => adjustCursor(_district, setState),
        ),
        if (MapsConfig.placesConfigured) ...<Widget>[
          SizedBox(height: 16.h),
          _label('البحث عن الموقع', 'اكتب العنوان واختر من الاقتراحات لتحديد '
              'الموقع على الخريطة'),
          SizedBox(height: 8.h),
          _searchBox(),
          if (_suggestions.isNotEmpty) _suggestionsList(),
        ],
        if (widget.value.hasPin) ...<Widget>[
          SizedBox(height: 10.h),
          _pinRow(),
        ],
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
