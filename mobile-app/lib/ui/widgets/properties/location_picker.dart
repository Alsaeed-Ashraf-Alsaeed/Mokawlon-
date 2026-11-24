// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:http/http.dart' as http;

import '../../../data/models/asked_service_model.dart' show AskedService;
import '../../../data/places.dart';
import '../../../data/properties/district_geo.dart';
import '../../../data/properties/maps_config.dart';
import '../../../data/properties/place_geo.dart';
import '../../../styles/app_theme.dart';
import '../place_picker.dart';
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
    this.districts = const <String>[],
    this.city = '',
  });

  /// What the row shows: Mapbox's `place_name`, already in Arabic.
  final String description;
  final double lat;
  final double lng;

  /// The neighbourhoods the geocoder attached, in the order it gave them: the result itself when it IS a neighbourhood
  /// (a search for «الملقا» answers with the district), then the ones it sits in. Used to prefill the district field
  /// when one of them is a district of the picked city, and empty when it named none.
  final List<String> districts;

  /// The city the geocoder says it is in («الرياض»), as it wrote it; '' when it named none. Only ever used to fill an
  /// empty city, never to overwrite one the author picked.
  final String city;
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
    this.subject = 'العقار',
  });

  final PropertyLocation value;

  /// False where the form asks the place itself (the request form's own city step), so the
  /// picker brings only the search, the map and the pin — the owner, 6 Nov 2026: «post a project»
  /// asked the customer to paste a link; "make it like publish a property where they pick the
  /// location then mapbox". The map's camera still follows [value]'s city.
  ///
  /// No form asks for a pasted maps link any more (owner, 10 Nov 2026: "google map link remove it",
  /// then "remove google maps link from there too", then the same for the marketplace, whose form
  /// never had one): the pin is the location. A link already stored on [value] is carried through
  /// an edit untouched, not shown and not wiped, and [propertyMapsUrl] still opens it.
  final bool showPlaceField;

  /// What the pin marks, in the words of the form that owns the picker: «العقار» on the property form, «المشروع» on
  /// the project's (pathwalk F06: the project form's map hint said «لتحديد موقع العقار»).
  final String subject;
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
  final TextEditingController _search = TextEditingController();

  Timer? _debounce;
  List<_PlaceSuggestion> _suggestions = <_PlaceSuggestion>[];
  bool _searching = false;

  /// Which search is the latest: a slow answer to an earlier keystroke must not replace a newer one's.
  int _searchSeq = 0;

  /// The place the pin was last judged against, so a change of it — from this picker's own field, or from the form's
  /// (the project form picks its city outside this widget) — asks about a pin that no longer fits ([_recheckPin]).
  late String _placeSeen;

  /// The district this picker answers for: the value's, when this picker asks for it. A form that picks its place
  /// itself (`showPlaceField: false`, the project form) has no district field, so a district a search result carried
  /// must neither be stored nor police the taps (review of e8029e847: «يبعد بنحو 14 كم عن حي النرجس» on a form that
  /// never asked for a district).
  String get _district => widget.showPlaceField ? widget.value.district : '';

  String _placeKey() => '${widget.value.city}|$_district';

  /// The district a pin moved the form's district to, or null: said under the place field while it is true, and
  /// dropped when the author picks the place by hand or takes the pin away.
  String? _followedTo;

  /// Reads the open data of the districts (once per run) when the picker has a city to use it for: this is the first
  /// place a map «needs» it. Never at start-up: a picker exists only on the form's location step.
  void _warm() {
    if (!widget.showPlaceField || widget.value.city.trim().isEmpty || DistrictGeo.loaded != null) return;
    unawaited(DistrictGeo.ensureLoaded().then((_) {
      if (mounted) setState(() {});
    }));
  }

  @override
  void initState() {
    super.initState();
    // Read now, not on first use: a `late` initialiser is lazy, and by then the place may already have changed.
    _placeSeen = _placeKey();
    _warm();
  }

  @override
  void didUpdateWidget(PropertyLocationPicker old) {
    super.didUpdateWidget(old);
    final String now = _placeKey();
    if (now != _placeSeen) {
      _placeSeen = now;
      _warm();
      // After this frame: a dialog cannot be opened while the tree is being built.
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) unawaited(_recheckPin());
      });
    }
  }

  @override
  void dispose() {
    _debounce?.cancel();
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
    final int seq = ++_searchSeq;
    setState(() => _searching = true);
    try {
      final PlaceCentre? near = PlaceSearch.nearOf(widget.value.city, _district);
      final Uri uri = PlaceGeo.geocodeUri(
        PlaceSearch.queryFor(query, widget.value.city),
        <String, String>{
          'access_token': MapsConfig.token,
          // Saudi Arabia only, answered in Arabic. `proximity` biases the
          // ranking towards the place the author already chose, so "الملز"
          // finds the one in their city rather than a lookalike four regions away.
          'country': 'sa',
          'language': MapsConfig.language,
          'limit': '5',
          'types': 'address,neighborhood,locality,place,poi',
          'proximity': '${near?.lng ?? MapsConfig.defaultLng},${near?.lat ?? MapsConfig.defaultLat}',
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
            districts: PlaceSearch.districtsOf(feature),
            city: PlaceSearch.contextText(feature, 'place'),
          ));
        }
      }
      if (mounted && seq == _searchSeq) setState(() => _suggestions = next);
    } catch (_) {
      // A failed search is an empty list, never an error banner — the step
      // works without search at all.
      if (mounted && seq == _searchSeq) setState(() => _suggestions = <_PlaceSuggestion>[]);
    } finally {
      if (mounted && seq == _searchSeq) setState(() => _searching = false);
    }
  }

  /// Applies a chosen suggestion: the pin, and the حي when the geocoder named
  /// one the vocabulary actually lists, and the city when the author had not picked one.
  ///
  /// The name used to be written through verbatim, which is how a `placeTags`
  /// entry no filter can produce got there — Mapbox's idea of a neighbourhood
  /// is a caption, and the district is a vocabulary now. Anything it does not
  /// match is dropped rather than stored: the author still has [PlaceField],
  /// and a listing filed under a spelling no picker offers is a listing the
  /// district filter can never return.
  ///
  /// A result far from the place already picked is asked about, like a tap on the map ([_acceptPin]); declined, the
  /// list stays so another result can be taken.
  Future<void> _pickSuggestion(_PlaceSuggestion suggestion) async {
    FocusScope.of(context).unfocus();
    final PropertyLocation v = widget.value;
    final bool fillsCity = widget.showPlaceField && v.city.trim().isEmpty;
    final String city = fillsCity ? PlaceSearch.cityIn(suggestion.city) : v.city;
    if (!await _acceptPin(suggestion.lat, suggestion.lng, city: city, district: fillsCity ? '' : _district)) return;
    if (!mounted) return;
    setState(() {
      _suggestions = <_PlaceSuggestion>[];
      _search.text = suggestion.description;
      if (fillsCity && city.isNotEmpty) v.city = city;
      // The OUTLINE the result sits in is the district, whatever the geocoder called it; the geocoder's caption is only
      // for a result in no known outline. Read here, with the city now set (the data was read when the pin was taken).
      final String? under = widget.showPlaceField ? DistrictGeo.loaded?.districtAt(v.city, suggestion.lat, suggestion.lng, keep: v.district) : null;
      if (under != null) {
        if (v.district != under) {
          v.district = under;
          _followedTo = under;
        }
      } else if (widget.showPlaceField &&
          v.district.trim().isEmpty &&
          // A district only of the city the result is IN: «الروضة، المجمعه» is not Riyadh's الروضة (review of e8029e847).
          PlaceGeo.belongsTo(v.city, suggestion.city, suggestion.lat, suggestion.lng)) {
        v.district = PlaceSearch.districtIn(v.city, suggestion.districts);
      }
      v.lat = suggestion.lat;
      v.lng = suggestion.lng;
      // The place and the pin came together from one result: not «a place changed under a pin» ([_recheckPin]).
      _placeSeen = _placeKey();
    });
    _emit();
  }

  // ------------------------------------------------------- a pin and its place

  /// Whether a pin at [lat],[lng] is taken.
  ///
  /// Where the open data draws an OUTLINE round it, in a district of the picked city, the pin IS in that district and
  /// the form's district follows it (smallest outline when two hold it): nobody is asked, and [_followLine] says so.
  /// Anywhere else — a district the data has no outline for, a loose edge, the sea — the author is asked first when the
  /// pin is far from the place picked above it (pathwalk F25, 23 Nov 2026: «a tap there pins the ad in the wrong
  /// district with no warning»), and the district does NOT move: a district written from a guess would file the ad under
  /// the wrong one, which is worse than the question. Only a spot already known is used for the question, so a tap never
  /// waits on the network.
  Future<bool> _acceptPin(double lat, double lng, {String? city, String? district}) async {
    final String c = city ?? widget.value.city, d = district ?? _district;
    final String? follows = await _districtUnder(c, lat, lng, d);
    if (!mounted) return false;
    if (follows != null) return _takePin(lat, lng, follows: follows, city: c);
    final PinVerdict verdict = PlaceGeo.verdict(
      city: c,
      district: d,
      lat: lat,
      lng: lng,
      districtSpot: PlaceGeo.cached(c, d),
    );
    if (verdict == PinVerdict.fits) return _takePin(lat, lng);
    final bool keep = await _askFar(verdict, lat, lng, c, d);
    return keep && _takePin(lat, lng);
  }

  /// The district of [city] whose outline holds the point; null on a form with no district field (the project form), for
  /// no city, and where no outline holds it. Reads the open data the first time (a local asset: no network).
  ///
  /// [picked] is the district already chosen: a pin inside ITS outline keeps it (see [DistrictGeoData.districtAt]).
  Future<String?> _districtUnder(String city, double lat, double lng, String picked) async {
    if (!widget.showPlaceField || city.trim().isEmpty) return null;
    return (await DistrictGeo.ensureLoaded()).districtAt(city, lat, lng, keep: picked);
  }

  bool _takePin(double lat, double lng, {String? follows, String city = ''}) {
    if (!mounted) return false;
    setState(() {
      widget.value.lat = lat;
      widget.value.lng = lng;
      // Only the picker's own city: a result that fills an empty city sets its district itself, once the city is set.
      if (follows != null && city.trim() == widget.value.city.trim() && widget.value.district != follows) {
        widget.value.district = follows;
        _followedTo = follows;
        // The picker's own answer, to a pin it has just taken: not «a place changed under a pin» ([_recheckPin]).
        _placeSeen = _placeKey();
      } else if (follows == null) {
        // A pin that followed nothing: the line «الحي الآن … لأن الدبوس داخل حدوده» said of the pin before it, and is not
        // true of this one (pathwalk probe P1: it stayed up over a pin 6 km outside every outline).
        _followedTo = null;
      }
    });
    _emit();
    return true;
  }

  /// «تثبيت هنا» -> true, «اختيار نقطة أخرى» (or a tap outside) -> false.
  Future<bool> _askFar(PinVerdict verdict, double lat, double lng, String city, String district) async {
    final PlaceCentre? spot = PlaceGeo.cached(city, district) ?? PlaceGeo.ownCentre(city);
    final bool ofDistrict = verdict == PinVerdict.farFromDistrict;
    final String away = spot == null ? '' : ' بنحو ${_km(PlaceGeo.distanceKm(spot.lat, spot.lng, lat, lng))}';
    final bool? keep = await showDialog<bool>(
      context: context,
      builder: (BuildContext ctx) => AlertDialog(
        title: const Text('الموقع بعيد عن المكان المختار'),
        content: Text(
          'الدبوس الذي حدّدته يبعد$away عن ${ofDistrict ? 'حي ${district.trim()} في $city' : city}. '
          'إن كان ${widget.subject} هناك فعلًا فغيّر ${ofDistrict ? 'الحي' : 'المدينة'} أولًا، وإلا فاختر نقطة أقرب.',
        ),
        actions: <Widget>[
          TextButton(
            key: const ValueKey<String>('pinFarElsewhere'),
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('اختيار نقطة أخرى'),
          ),
          TextButton(
            key: const ValueKey<String>('pinFarKeep'),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('تثبيت هنا'),
          ),
        ],
      ),
    );
    return keep ?? false;
  }

  static String _km(double km) => km < 10 ? '${km.toStringAsFixed(1).replaceFirst('.0', '')} كم' : '${km.round()} كم';

  /// The place picked above changed while a pin stood: the author is asked whether to keep the pin when it does not fit
  /// the new place, because the pin that fitted «الملقا» does not fit «الورود».
  ///
  ///  * a new DISTRICT with an outline: the pin must be inside it, at any distance — a pin 3 km from the centre of a
  ///    district it is outside of is in another district, and the form would file the ad under the wrong one (probe P2:
  ///    pin at العليا's centre, then «السليمانية» picked by hand: nobody was asked). Inside it: nothing is said;
  ///  * anywhere else (a district with no outline, a city): the distance rule, as before, against the district's spot
  ///    (the geocoder's, waited for: one request, cached) or the city's.
  ///
  /// «إبقاء الدبوس» keeps the place and the pin as the author chose; no district follows until the pin moves.
  Future<void> _recheckPin() async {
    final PropertyLocation v = widget.value;
    if (!v.hasPin) return;
    final String city = v.city, district = _district;
    final double lat = v.lat!, lng = v.lng!;
    // The pin as it was when the question was raised: one placed while the spot was looked up, or while the dialog is
    // open, is the author's newer answer and is not judged by this one's.
    bool same() => mounted && v.city == city && _district == district && v.lat == lat && v.lng == lng;
    final DistrictShape? shape = district.trim().isEmpty ? null : (await DistrictGeo.ensureLoaded()).of(city, district);
    if (!same()) return;
    final String body;
    if (shape != null && shape.hasOutline) {
      if (shape.contains(lat, lng)) return;
      body = 'الدبوس الحالي خارج حدود حي ${district.trim()} في $city. هل تريد إزالته وتحديد الموقع من جديد؟';
    } else {
      final PlaceCentre? spot = district.trim().isEmpty ? null : await PlaceGeo.districtCentre(city, district);
      if (!same()) return;
      final PinVerdict verdict = PlaceGeo.verdict(city: city, district: district, lat: lat, lng: lng, districtSpot: spot);
      if (verdict == PinVerdict.fits) return;
      final PlaceCentre ref = (spot ?? PlaceGeo.ownCentre(city))!;
      final String away = ' بنحو ${_km(PlaceGeo.distanceKm(ref.lat, ref.lng, lat, lng))}';
      final bool ofDistrict = verdict == PinVerdict.farFromDistrict;
      body = 'الدبوس الحالي يبعد$away عن ${ofDistrict ? 'حي ${district.trim()} في $city' : city}. '
          'هل تريد إزالته وتحديد الموقع من جديد؟';
    }
    if (!mounted) return;
    final bool? remove = await showDialog<bool>(
      context: context,
      builder: (BuildContext ctx) => AlertDialog(
        title: const Text('الدبوس بعيد عن المكان الجديد'),
        content: Text(body),
        actions: <Widget>[
          TextButton(
            key: const ValueKey<String>('pinKeepAfterPlaceChange'),
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('إبقاء الدبوس'),
          ),
          TextButton(
            key: const ValueKey<String>('pinRemoveAfterPlaceChange'),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('إزالة الدبوس'),
          ),
        ],
      ),
    );
    if (remove != true || !same()) return;
    setState(() {
      v.lat = null;
      v.lng = null;
      _followedTo = null;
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
              // The author's own word now, not the pin's.
              _followedTo = null;
            });
            _emit();
          },
        ),
        // A slot that is always there: Flutter matches an unkeyed child by its place in the list, so a line that came and
        // went above the map moved everything below it (R9).
        if (widget.showPlaceField)
          _followedTo != null && _followedTo == widget.value.district ? _followLine(_followedTo!) : const SizedBox.shrink(),
        if (MapsConfig.placesConfigured) ...<Widget>[
          if (widget.showPlaceField) SizedBox(height: 16.h),
          _label('البحث عن الموقع', 'اكتب العنوان واختر من الاقتراحات لتحديد '
              'الموقع على الخريطة'),
          SizedBox(height: 8.h),
          _searchBox(),
          _suggestions.isNotEmpty ? _suggestionsList() : const SizedBox.shrink(),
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
            // KEYED. The map is a platform view: when its element is thrown away and made again the new view does not apply
            // the opening camera, and on Android it sat on the whole world (R9). Without a key it is matched by its place in
            // the list, and anything inserted above it — the line under the district, the suggestions — moved it.
            key: const ValueKey<String>('locationPickerPinMap'),
            lat: widget.value.lat,
            lng: widget.value.lng,
            // The camera follows the place picked above. Without it the map
            // opened on الرياض for everybody, so an author in جازان had a
            // thousand kilometres of panning between them and their own plot —
            // which is most of why so few listings carried a pin at all.
            city: widget.value.city,
            district: _district,
            enabled: widget.enabled,
            subject: widget.subject,
            districtFollowsPin: widget.showPlaceField,
            onPinned: _acceptPin,
          ),
          if (widget.showPlaceField && (DistrictGeo.loaded?.cityHasOutlines(widget.value.city) ?? false)) _followHint(),
          if (widget.value.hasPin) ...<Widget>[
            SizedBox(height: 8.h),
            _pinRow(),
          ],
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
    // A Material, not a coloured Container: the rows are ListTiles, which paint their ink on the nearest Material, so a
    // painted box between them hid the tap's splash (and Flutter's own check says so).
    return Container(
      margin: EdgeInsets.only(top: 6.h),
      child: Material(
        color: Colors.white,
        clipBehavior: Clip.antiAlias,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14.r),
          side: BorderSide(color: AppTheme.border),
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
      ),
    );
  }

  /// What a pin did to the district, said right under the district field it changed.
  Widget _followLine(String district) {
    return Padding(
      padding: EdgeInsets.only(top: 8.h),
      child: Container(
        key: const ValueKey<String>('districtFollowsPin'),
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
        decoration: BoxDecoration(
          color: AppTheme.tint.withValues(alpha: .5),
          borderRadius: BorderRadius.circular(12.r),
        ),
        child: Row(
          children: <Widget>[
            Icon(Icons.place, size: 16.r, color: AppTheme.accent),
            SizedBox(width: 8.w),
            Expanded(
              child: Text(
                'الحي الآن «$district» لأن الدبوس داخل حدوده',
                style: TextStyle(fontSize: 12.r, color: AppTheme.textPrimary),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// Said under the map where the open data draws district outlines for the picked city: the district follows the pin.
  Widget _followHint() {
    return Padding(
      padding: EdgeInsets.only(top: 6.h),
      child: Text(
        'الحي يتبع موضع الدبوس: ضعه داخل حي آخر من المدينة فيتغيّر الحي',
        key: const ValueKey<String>('districtFollowsHint'),
        style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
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
                      _followedTo = null;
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
