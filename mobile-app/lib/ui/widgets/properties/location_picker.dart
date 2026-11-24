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
    this.onRestoreCity,
    this.subject = 'العقار',
  }) : assert(showPlaceField || onRestoreCity != null, 'a form that picks its own city must say how to put it back');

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

  /// For a form that picks the city ITSELF (`showPlaceField: false`, the project form): puts the form's city back to the
  /// one given when the author answers «إلغاء» to a city changed under a standing pin ([_recheckPin]). The picker cannot
  /// do it from here, the city is the form's.
  final ValueChanged<String>? onRestoreCity;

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

  /// The city and district of the last SETTLED place: where «إلغاء» puts the place back to when a hand-pick under a
  /// standing pin is refused ([_recheckPin]). A place is settled when the picker itself wrote it with a pin, when a recheck
  /// found the pin at home in it, and when the author answered a question about it — NOT when it was merely picked: a
  /// second pick made while the first one's question was still being looked up would otherwise name the first as the place
  /// to go back to (probe E: «إلغاء» restored a district the author had never settled on).
  String _settledCity = '', _settledDistrict = '';

  /// Which recheck is the latest: one overtaken by a newer pick or a newer pin is dropped when its lookup comes back, so it
  /// never asks a second question about a place that has since been left or restored.
  int _recheckSeq = 0;

  /// The place as it stands has been seen: a change from it is «a place changed under a pin» ([_recheckPin]).
  void _markSeen() => _placeSeen = _placeKey();

  /// The place as it stands is SETTLED (see [_settledCity]); every question still pending about an earlier place is dropped.
  void _settle() {
    _markSeen();
    _settledCity = widget.value.city;
    _settledDistrict = _district;
    _recheckSeq++;
  }

  /// The district this picker answers for: the value's, when this picker asks for it. A form that picks its place
  /// itself (`showPlaceField: false`, the project form) has no district field, so a district a search result carried
  /// must neither be stored nor police the taps (review of e8029e847: «يبعد بنحو 14 كم عن حي النرجس» on a form that
  /// never asked for a district).
  String get _district => widget.showPlaceField ? widget.value.district : '';

  String _placeKey() => '${widget.value.city}|$_district';

  /// The district a pin moved the form's district to, or null: said under the place field while it is true, and
  /// dropped when the author picks the place by hand or takes the pin away.
  String? _followedTo;

  /// What the pin standing now says of itself when it is far from, or outside, the place picked above it: a WARNING in
  /// the slot where the follow line sits (one or the other, never both), until the next pin, a follow, or a change of the
  /// place. The pin is never refused or asked about (the owner, 24 Nov 2026: «any tab should be accepted but warn
  /// only»). [_warningSignal] hands the same text to the full-screen map, where the field is out of sight.
  String? _warningText;
  final ValueNotifier<String?> _warningSignal = ValueNotifier<String?>(null);

  /// Reads the open data of the districts (once per run) when the picker has a city to use it for: this is the first
  /// place a map «needs» it. Never at start-up: a picker exists only on the form's location step.
  void _warm() {
    if (!widget.showPlaceField || widget.value.city.trim().isEmpty || DistrictGeo.loaded != null) return;
    unawaited(DistrictGeo.ensureLoaded().then((_) {
      if (!mounted) return;
      // A pin that stood before the data came is judged now (never over a warning its own placing has already set).
      setState(() => _warningText ??= _warningOfStandingPin());
      _warningSignal.value = _warningText;
    }));
  }

  /// What the pin standing in the value says of itself, as a pin placed now would: null when there is none or it fits.
  String? _warningOfStandingPin() {
    final PropertyLocation v = widget.value;
    return v.hasPin ? _warningFor(v.city, _district, v.lat!, v.lng!) : null;
  }

  @override
  void initState() {
    super.initState();
    // Read now, not on first use: a `late` initialiser is lazy, and by then the place may already have changed.
    _settle();
    _warm();
    // A pin already standing — the form's step came back (the page view drops off-screen steps), a draft was restored, an
    // ad is being edited — says what it says at once; a district whose data is not read yet waits for [_warm].
    if (!widget.showPlaceField || _district.trim().isEmpty || DistrictGeo.loaded != null) {
      _warningText = _warningOfStandingPin();
      _warningSignal.value = _warningText;
    }
  }

  @override
  void didUpdateWidget(PropertyLocationPicker old) {
    super.didUpdateWidget(old);
    final String now = _placeKey();
    if (now != _placeSeen) {
      final String backCity = _settledCity, backDistrict = _settledDistrict;
      _markSeen();
      final int seq = ++_recheckSeq;
      // The place the warning spoke of is not the place now. (Not the signal itself while the tree is built.)
      if (_warningText != null) {
        _warningText = null;
        WidgetsBinding.instance.addPostFrameCallback((_) => _warningSignal.value = null);
      }
      _warm();
      // After this frame: a dialog cannot be opened while the tree is being built.
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) unawaited(_recheckPin(backCity, backDistrict, seq));
      });
    }
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    _warningSignal.dispose();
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
  /// A result far from, or outside, the place already picked is taken with a warning, like a tap on the map
  /// ([_acceptPin]).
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
        final String named = PlaceSearch.districtIn(v.city, suggestion.districts);
        // The caption is a guess, and the open data knows better: a district it draws an outline for, that does not hold
        // the result, is not the district of this result (probe A1: «حي العليا» at 13 km from العليا went in, and nobody
        // was asked). The district stays as it was, empty, for the author to pick.
        final DistrictShape? shape = named.isEmpty ? null : DistrictGeo.loaded?.of(v.city, named);
        if (shape == null || !shape.hasOutline || shape.contains(suggestion.lat, suggestion.lng)) v.district = named;
      }
      v.lat = suggestion.lat;
      v.lng = suggestion.lng;
      // The place and the pin came together from one result: not «a place changed under a pin» ([_recheckPin]).
      _settle();
      // Judged against the place AS IT IS NOW: the caption may have just named a district, and a point-only district is
      // far or near its pin like any other (the pin was taken against the place as it stood before the result).
      _warningText = under != null ? null : _warningOfStandingPin();
    });
    _warningSignal.value = _warningText;
    _emit();
  }

  // ------------------------------------------------------- a pin and its place

  /// Takes the pin at [lat],[lng]. ALWAYS: a pin is never refused and never asked about (the owner, 24 Nov 2026:
  /// «any tab should be accepted but warn only»); a tap, the full-screen map's tap and a chosen search result all come
  /// here.
  ///
  /// Where the open data draws an OUTLINE round it, in a district of the picked city, the pin IS in that district and
  /// the form's district follows it (smallest outline when two hold it, the picked one when it holds it): [_followLine]
  /// says so. Anywhere else — a district the data has no outline for, a loose edge, the sea — the district does NOT move
  /// (a district written from a guess would file the ad under the wrong one) and the pin is taken with a WARNING in the
  /// same place when it is outside the picked district's outline, or far from the picked place ([_warningFor]). Only a
  /// spot already known is used, so a tap never waits on the network.
  Future<bool> _acceptPin(double lat, double lng, {String? city, String? district}) async {
    final String c = city ?? widget.value.city, d = district ?? _district;
    final String? follows = await _districtUnder(c, lat, lng, d);
    if (!mounted) return false;
    if (follows != null) return _takePin(lat, lng, follows: follows, city: c);
    return _takePin(lat, lng, warning: _warningFor(c, d, lat, lng));
  }

  /// What a pin says of itself, or null when it fits the place picked above it.
  ///
  ///  * the picked district has an OUTLINE: null when the outline holds the pin (a restored district, data read after the
  ///    pin), else «خارج حدود» at any distance — the same question picking that district by hand under this pin asks
  ///    ([_recheckPin]);
  ///  * a district with no outline, or a city: the distance rule ([PlaceGeo.verdict]), «بنحو N كم».
  String? _warningFor(String city, String district, double lat, double lng) {
    final DistrictShape? shape = widget.showPlaceField && district.trim().isNotEmpty ? DistrictGeo.loaded?.of(city, district) : null;
    if (shape != null && shape.hasOutline) {
      // A pin the outline holds is at home (the district was restored, or the data came after the pin).
      if (shape.contains(lat, lng)) return null;
      return 'الدبوس خارج حدود حي ${district.trim()} في $city — تأكد من الموقع أو غيّر الحي';
    }
    final PlaceCentre? spot = PlaceGeo.cached(city, district);
    final PinVerdict verdict = PlaceGeo.verdict(city: city, district: district, lat: lat, lng: lng, districtSpot: spot);
    if (verdict == PinVerdict.fits) return null;
    final PlaceCentre? ref = spot ?? PlaceGeo.ownCentre(city);
    final String away = ref == null ? '' : ' بنحو ${_km(PlaceGeo.distanceKm(ref.lat, ref.lng, lat, lng))}';
    final bool ofDistrict = verdict == PinVerdict.farFromDistrict;
    return 'الدبوس يبعد$away عن ${ofDistrict ? 'حي ${district.trim()} في $city' : city} — '
        'تأكد من الموقع أو غيّر ${ofDistrict ? 'الحي' : 'المدينة'}';
  }

  /// The district of [city] whose outline holds the point; null on a form with no district field (the project form), for
  /// no city, and where no outline holds it. Reads the open data the first time (a local asset: no network).
  ///
  /// [picked] is the district already chosen: a pin inside ITS outline keeps it (see [DistrictGeoData.districtAt]).
  Future<String?> _districtUnder(String city, double lat, double lng, String picked) async {
    if (!widget.showPlaceField || city.trim().isEmpty) return null;
    return (await DistrictGeo.ensureLoaded()).districtAt(city, lat, lng, keep: picked);
  }

  bool _takePin(double lat, double lng, {String? follows, String city = '', String? warning}) {
    if (!mounted) return false;
    setState(() {
      widget.value.lat = lat;
      widget.value.lng = lng;
      // Only the picker's own city: a result that fills an empty city sets its district itself, once the city is set.
      if (follows != null && city.trim() == widget.value.city.trim() && widget.value.district != follows) {
        widget.value.district = follows;
        _followedTo = follows;
      } else if (follows == null) {
        // A pin that followed nothing: the line «الحي الآن … لأن الدبوس داخل حدوده» said of the pin before it, and is not
        // true of this one (pathwalk probe P1: it stayed up over a pin 6 km outside every outline).
        _followedTo = null;
      }
      // One or the other: the follow line, or this pin's warning. A pin that follows, or that fits, has none.
      _warningText = follows == null ? warning : null;
      // The author put this pin here, in this place: the place is settled (it is where «إلغاء» goes back to), and no
      // question still pending about an earlier pick is asked now. Not «a place changed under a pin» ([_recheckPin]).
      _settle();
    });
    _warningSignal.value = _warningText;
    _emit();
    return true;
  }

  static String _km(double km) => km < 10 ? '${km.toStringAsFixed(1).replaceFirst('.0', '')} كم' : '${km.round()} كم';

  /// The place picked above changed while a pin stood. The author cannot be left with a place and a pin outside it, so a
  /// pin that does not fit the new place is asked about, and there are two ways out (the owner, 24 Nov 2026: «the user
  /// can't pick a district and a pin outside it»):
  ///
  ///  * «إزالة الدبوس»: the new place stays, the pin goes, and the map frames the new place;
  ///  * «إلغاء» (or a tap outside the dialog, or back): the place goes BACK to what it was — the city too, if the pick
  ///    changed it — and the pin stays. The restored place is the settled one, so nothing asks again.
  ///
  /// What does not fit:
  ///
  ///  * a new DISTRICT with an outline: a pin outside it, at any distance — a pin 3 km from the centre of a district it
  ///    is outside of is in another district, and the form would file the ad under the wrong one (probe P2: pin at
  ///    العليا's centre, then «السليمانية» picked by hand: nobody was asked). Inside it: nothing is said;
  ///  * anywhere else (a district with no outline, a city): the distance rule, as before, against the district's spot
  ///    (the geocoder's, waited for: one request, cached) or the city's.
  ///
  /// A form that picks its own city (the project form) gets the same two answers: «إلغاء» asks it, through
  /// [PropertyLocationPicker.onRestoreCity], to put the city back.
  Future<void> _recheckPin(String backCity, String backDistrict, int seq) async {
    final PropertyLocation v = widget.value;
    final String city = v.city, district = _district;
    // This recheck is the latest, and nothing has been placed or picked since: one overtaken while its spot was looked up is
    // dropped, and so is one whose pin or place the author has changed (a newer answer is not judged by this question).
    bool current() => mounted && seq == _recheckSeq;
    // The place stands, and the pin at home or none: it is settled, the place «إلغاء» will go back to.
    void settled() {
      if (!current()) return;
      _settledCity = city;
      _settledDistrict = district;
    }

    if (!v.hasPin) {
      settled();
      return;
    }
    final double lat = v.lat!, lng = v.lng!;
    bool same() => current() && v.city == city && _district == district && v.lat == lat && v.lng == lng;
    final DistrictShape? shape = district.trim().isEmpty ? null : (await DistrictGeo.ensureLoaded()).of(city, district);
    if (!same()) return;
    final String title, body;
    if (shape != null && shape.hasOutline) {
      if (shape.contains(lat, lng)) {
        settled();
        return;
      }
      // At any distance — even 100 m — so it does not say «far».
      title = 'الدبوس خارج حدود الحي الجديد';
      body = 'الدبوس الحالي خارج حدود حي ${district.trim()} في $city. هل تريد إزالته وتحديد الموقع من جديد؟';
    } else {
      final PlaceCentre? spot = district.trim().isEmpty ? null : await PlaceGeo.districtCentre(city, district);
      if (!same()) return;
      final PinVerdict verdict = PlaceGeo.verdict(city: city, district: district, lat: lat, lng: lng, districtSpot: spot);
      if (verdict == PinVerdict.fits) {
        settled();
        return;
      }
      final PlaceCentre ref = (spot ?? PlaceGeo.ownCentre(city))!;
      final String away = ' بنحو ${_km(PlaceGeo.distanceKm(ref.lat, ref.lng, lat, lng))}';
      final bool ofDistrict = verdict == PinVerdict.farFromDistrict;
      title = 'الدبوس بعيد عن المكان الجديد';
      body = 'الدبوس الحالي يبعد$away عن ${ofDistrict ? 'حي ${district.trim()} في $city' : city}. '
          'هل تريد إزالته وتحديد الموقع من جديد؟';
    }
    if (!mounted) return;
    final bool? remove = await showDialog<bool>(
      context: context,
      builder: (BuildContext ctx) => AlertDialog(
        title: Text(title),
        content: Text(body),
        actions: <Widget>[
          TextButton(
            key: const ValueKey<String>('pinCancelPlaceChange'),
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('إلغاء'),
          ),
          TextButton(
            key: const ValueKey<String>('pinRemoveAfterPlaceChange'),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('إزالة الدبوس'),
          ),
        ],
      ),
    );
    if (!same()) return;
    if (remove == true) {
      setState(() {
        v.lat = null;
        v.lng = null;
        _followedTo = null;
        _warningText = null;
        _settle();
      });
      _warningSignal.value = null;
      _emit();
    } else {
      // «إلغاء», a tap outside, back: the place as it was, the pin kept. Settled first, so the rebuild this causes does not
      // ask about it again.
      setState(() {
        v.city = backCity;
        if (widget.showPlaceField) v.district = backDistrict;
        _followedTo = null;
        // What the restored place says of the pin standing in it, as it did before the pick.
        _warningText = _warningFor(backCity, widget.showPlaceField ? backDistrict : '', lat, lng);
        _settle();
      });
      _warningSignal.value = _warningText;
      // The form that owns the city puts it back (the project form); this picker's own place is already back.
      widget.onRestoreCity?.call(backCity);
      _emit();
    }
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
            final bool samePlace = picked.city == widget.value.city && picked.district == widget.value.district;
            setState(() {
              widget.value.city = picked.city;
              widget.value.district = picked.district;
              // The author's own word now, not the pin's.
              _followedTo = null;
              // The SAME place picked again leaves the pin where it was, and what it says of itself with it; a different
              // place is judged by the recheck its change brings (and the old warning goes with the place it spoke of).
              _warningText = samePlace ? _warningOfStandingPin() : null;
            });
            _warningSignal.value = _warningText;
            _emit();
          },
        ),
        // A slot that is always there, so what comes and goes here does not shift the unkeyed children below it (the search
        // box and its focus). The map does not rely on this: its KEY is what keeps it (R9, below). It holds the green
        // follow line OR the amber warning of the pin, never both, and nothing when the pin is as picked.
        _noteSlot(),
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
            // KEYED, and this is the fix for R9. The map is a platform view: when its element is thrown away and made again
            // the new view does not apply the opening camera, and on Android it sat on the whole world. Without a key it is
            // matched by its place in the list, and anything inserted above it — the line under the district, the
            // suggestions — made a new one. With the key the State is found wherever it has moved to. (The constant slots
            // above do not keep it alone: dropping this key turns the R9 test red.)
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
            warning: _warningSignal,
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

  Widget _noteSlot() {
    if (widget.showPlaceField && _followedTo != null && _followedTo == widget.value.district) return _followLine(_followedTo!);
    final String? warning = _warningText;
    return warning == null ? const SizedBox.shrink() : _warningLine(warning);
  }

  /// A pin far from, or outside, the place picked: said, and taken (the owner: «accepted but warn only»).
  Widget _warningLine(String text) {
    return Padding(
      padding: EdgeInsets.only(top: 8.h),
      child: Container(
        key: const ValueKey<String>('pinWarning'),
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
        decoration: BoxDecoration(
          color: const Color(0xFFFFF4E0),
          borderRadius: BorderRadius.circular(12.r),
        ),
        child: Row(
          children: <Widget>[
            Icon(Icons.warning_amber_rounded, size: 18.r, color: const Color(0xFFB26A00)),
            SizedBox(width: 8.w),
            Expanded(
              child: Text(text, style: TextStyle(fontSize: 12.r, height: 1.5, color: const Color(0xFF7A4A00))),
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
                      _warningText = null;
                    });
                    _warningSignal.value = null;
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
