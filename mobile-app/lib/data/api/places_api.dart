// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/foundation.dart';

import 'api_client.dart';

/// The place catalogue the API serves at `GET /places`: every id a board
/// filter takes and a card carries, with its Arabic name. Fetched ONCE per
/// process, through [PlacesApi.shared], and kept (the server caches it an hour); a card resolves its
/// `cityId`/`districtId` here instead of reading a name per row, and a filter
/// turns the name the picker chose back into the id the API wants.
class PlaceNames {
  PlaceNames({
    required this.regions,
    required this.cities,
    required this.districts,
  });

  factory PlaceNames.fromJson(Map<String, dynamic> json) {
    List<Map<String, dynamic>> rows(String key) =>
        (json[key] is List ? json[key] as List : const <dynamic>[])
            .whereType<Map>()
            .map((Map m) => Map<String, dynamic>.from(m))
            .toList();
    return PlaceNames(
      regions: <int, String>{for (final Map<String, dynamic> r in rows('regions')) _int(r['id']): bare('${r['name']}')},
      cities: <int, PlaceCity>{
        for (final Map<String, dynamic> c in rows('cities'))
          _int(c['id']): PlaceCity(id: _int(c['id']), name: bare('${c['name']}'), regionId: _int(c['regionId']), isRegion: c['isRegion'] == true),
      },
      districts: <int, PlaceDistrict>{
        for (final Map<String, dynamic> d in rows('districts'))
          _int(d['id']): PlaceDistrict(id: _int(d['id']), cityId: _int(d['cityId']), name: bare('${d['name']}')),
      },
    );
  }

  static int _int(dynamic v) => v is int ? v : (v is num ? v.toInt() : int.tryParse('$v') ?? 0);

  /// [name] without the tatweel (U+0640). The catalogue spelled «مكة المكرمة» and «الجوف» with one until the
  /// server's 0564 (F-sweep F03), and the app's own vocabulary now spells them bare; read through this, a catalogue
  /// of either spelling gives the vocabulary's names, and a name saved by an older build (a draft) still finds its id.
  /// The tatweel only: the catalogue's names are the canonical ones, so nothing broader is folded.
  static String bare(String name) => name.replaceAll('\u0640', '');

  final Map<int, String> regions;
  final Map<int, PlaceCity> cities;
  final Map<int, PlaceDistrict> districts;

  /// '' for an unknown or absent id — the model's own "unstated".
  String cityName(dynamic id) => id == null ? '' : (cities[_int(id)]?.name ?? '');
  String districtName(dynamic id) => id == null ? '' : (districts[_int(id)]?.name ?? '');
  String regionName(dynamic id) => id == null ? '' : (regions[_int(id)] ?? '');

  /// The id for a city name as the picker spells it, or null. A REGION's own
  /// row (`isRegion`) is what the API filters on with `region=`, so the caller
  /// asks [isRegion] before choosing the parameter.
  int? cityId(String name) {
    final String want = bare(name);
    for (final PlaceCity c in cities.values) {
      if (c.name == want) return c.id;
    }
    return null;
  }

  bool isRegion(int cityId) => cities[cityId]?.isRegion == true;

  int? districtId(int cityId, String name) {
    final String want = bare(name);
    for (final PlaceDistrict d in districts.values) {
      if (d.cityId == cityId && d.name == want) return d.id;
    }
    return null;
  }
}

class PlaceCity {
  const PlaceCity({required this.id, required this.name, required this.regionId, required this.isRegion});
  final int id;
  final String name;
  final int regionId;
  final bool isRegion;
}

class PlaceDistrict {
  const PlaceDistrict({required this.id, required this.cityId, required this.name});
  final int id;
  final int cityId;
  final String name;
}

class PlacesApi {
  PlacesApi(this._client);

  /// The one every store built from the environment reads through, so the
  /// catalogue is downloaded once per PROCESS. The memo below is per instance,
  /// and each store used to build its own instance: fifteen stores read places,
  /// and one launch fetched /places five times (the phone lane's reviewer, from
  /// P-16's device run). Unsigned, as the catalogue is public. A test builds
  /// its own with a client of its own.
  static PlacesApi shared() => _shared ??= PlacesApi(ApiClient.fromEnvironment());
  static PlacesApi? _shared;

  /// For a test that counts the downloads from a fresh process.
  @visibleForTesting
  static void forgetShared() => _shared = null;

  final ApiClient _client;
  Future<PlaceNames>? _catalogue;

  /// The catalogue, fetched once. A failed fetch is not kept, so the next
  /// caller tries again rather than living with an empty map.
  Future<PlaceNames> catalogue() {
    final Future<PlaceNames> pending = _catalogue ??= _client
        .getJson('/places')
        .then(PlaceNames.fromJson)
        .catchError((Object e) {
      _catalogue = null;
      throw e;
    });
    return pending;
  }
}
