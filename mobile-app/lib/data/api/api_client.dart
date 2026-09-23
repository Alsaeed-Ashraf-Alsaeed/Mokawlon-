// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:convert';
import 'dart:io' show Platform;

import 'package:http/http.dart' as http;

import 'api_config.dart';

/// What the API said no with: the status, the `code` every client switches
/// on, and the validation `issues` when there are any. Arabic copy is the
/// screen's job, by code — never by status, which is why the code is here.
///
/// `status == 0` is the network: nothing answered, or nothing parseable did.
class ApiException implements Exception {
  const ApiException(this.status, this.code, {this.issues = const <String>[]});

  final int status;
  final String code;
  final List<String> issues;

  bool get isNetwork => status == 0;

  @override
  String toString() => 'ApiException($status $code${issues.isEmpty ? '' : ' $issues'})';
}

/// One transport for every `lib/data/api/*` client: the base URL, the two
/// app headers, a timeout, JSON in and out, and the error envelope turned into
/// [ApiException]. The [http.Client] is injected so a test drives it with
/// `MockClient` from `package:http/testing.dart` and no network or Firebase.
class ApiClient {
  ApiClient({
    required this.baseUrl,
    http.Client? client,
    this.build = '',
    this.platform = '',
    this.timeout = const Duration(seconds: 20),
  }) : _client = client ?? http.Client();

  /// The build's own configuration: [ApiConfig.baseUrl] and [ApiConfig.build],
  /// the platform from the runtime.
  factory ApiClient.fromEnvironment({http.Client? client}) => ApiClient(
        baseUrl: ApiConfig.baseUrl,
        client: client,
        build: ApiConfig.build,
        platform: Platform.isIOS ? 'ios' : 'android',
      );

  final String baseUrl;
  final String build;
  final String platform;
  final Duration timeout;
  final http.Client _client;

  Map<String, String> get _headers => <String, String>{
        'Accept': 'application/json',
        'Accept-Language': 'ar',
        if (build.isNotEmpty) 'X-Mokawlon-Build': build,
        if (platform.isNotEmpty) 'X-Mokawlon-Platform': platform,
      };

  /// `GET path?query`, decoded. A `null` query value is left out, so a caller
  /// passes its optional filters without branching; a `List<String>` value is
  /// sent as a repeated key (`categories=a&categories=b`), which is how the
  /// API takes a plural.
  Future<Map<String, dynamic>> getJson(
    String path, {
    Map<String, Object?> query = const <String, Object?>{},
  }) async {
    // Widening the map to carry a repeated key spent the refusal the old
    // `Map<String, String?>` gave for free: a wrong-typed value (an int, a
    // `List<dynamic>`) was a compile error and would now vanish from the URL —
    // and a dropped board parameter is a dropped FILTER, which widens the
    // board. Rebuilt here as a thrown ArgumentError (c8, 53b).
    final Map<String, Object> params = <String, Object>{};
    for (final MapEntry<String, Object?> e in query.entries) {
      final Object? v = e.value;
      if (v == null) continue;
      if (v is String || v is List<String>) {
        params[e.key] = v;
      } else {
        throw ArgumentError('getJson: unsupported query value for ${e.key}: ${v.runtimeType}');
      }
    }
    final Uri base = Uri.parse('$baseUrl$path');
    final Uri url = params.isEmpty ? base : base.replace(queryParameters: params);
    http.Response response;
    try {
      response = await _client.get(url, headers: _headers).timeout(timeout);
    } catch (_) {
      throw const ApiException(0, 'network');
    }
    return decode(response);
  }

  /// The body as JSON, or the envelope as an [ApiException]. Public so a
  /// client that streams or posts can share the one reading of the envelope.
  static Map<String, dynamic> decode(http.Response response) {
    dynamic body;
    try {
      body = jsonDecode(utf8.decode(response.bodyBytes));
    } catch (_) {
      throw ApiException(response.statusCode >= 200 && response.statusCode < 300 ? 0 : response.statusCode, 'network');
    }
    if (response.statusCode >= 200 && response.statusCode < 300) {
      return body is Map<String, dynamic> ? body : <String, dynamic>{'value': body};
    }
    final dynamic error = body is Map ? body['error'] : null;
    final String code = error is Map && error['code'] is String ? error['code'] as String : 'bad_request';
    final List<String> issues = error is Map && error['issues'] is List
        ? (error['issues'] as List).map((dynamic i) => i.toString()).toList()
        : const <String>[];
    throw ApiException(response.statusCode, code, issues: issues);
  }

  void close() => _client.close();
}
