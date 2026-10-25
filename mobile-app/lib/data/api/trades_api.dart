// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/foundation.dart';

import 'api_client.dart';

/// The trade catalogue the API serves at `GET /trades` (54a): the id C1's
/// `trade` takes and every card's `trades` carries, with its Arabic label —
/// the same labels the app's own trade list holds, so a picker's word turns
/// into an id here and an id on a card turns back into a chip. Fetched ONCE
/// per process, through [TradesApi.shared] (the server caches it an hour); a
/// failed fetch is not kept.
class TradeNames {
  TradeNames(this.labels);

  factory TradeNames.fromJson(Map<String, dynamic> json) {
    final Map<int, String> labels = <int, String>{};
    if (json['items'] is List) {
      for (final dynamic row in json['items'] as List) {
        if (row is Map && row['id'] is num && row['label'] is String) {
          labels[(row['id'] as num).toInt()] = row['label'] as String;
        }
      }
    }
    return TradeNames(labels);
  }

  final Map<int, String> labels;

  /// '' for an id the catalogue does not hold — the model's own "no chip".
  String label(dynamic id) => id is num ? (labels[id.toInt()] ?? '') : '';

  /// The id for a label as the picker spells it, or null.
  int? idOf(String label) {
    for (final MapEntry<int, String> e in labels.entries) {
      if (e.value == label) return e.key;
    }
    return null;
  }
}

class TradesApi {
  TradesApi(this._client);

  /// The one every store built from the environment reads through — see
  /// [PlacesApi.shared], for the same reason: eight stores read trades.
  static TradesApi shared() => _shared ??= TradesApi(ApiClient.fromEnvironment());
  static TradesApi? _shared;

  /// For a test that counts the downloads from a fresh process.
  @visibleForTesting
  static void forgetShared() => _shared = null;

  final ApiClient _client;
  Future<TradeNames>? _catalogue;

  Future<TradeNames> catalogue() {
    final Future<TradeNames> pending = _catalogue ??= _client
        .getJson('/trades')
        .then(TradeNames.fromJson)
        .catchError((Object e) {
      _catalogue = null;
      throw e;
    });
    return pending;
  }
}
