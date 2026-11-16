// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:convert';
import 'dart:io' show Platform;

import 'package:http/http.dart' as http;

import 'api_config.dart';
import 'session_events.dart';
import 'sse.dart';
import 'tokens.dart';

/// What the API said no with: the status, the `code` every client switches
/// on, and the validation `issues` when there are any. Arabic copy is the
/// screen's job, by code — never by status, which is why the code is here.
///
/// `status == 0` is the network: nothing answered, or nothing parseable did.
class ApiException implements Exception {
  const ApiException(this.status, this.code, {this.issues = const <String>[], this.extra = const <String, dynamic>{}});

  final int status;
  final String code;
  final List<String> issues;

  /// What the envelope carried beside the code: `retryAfterSeconds` on a
  /// cooldown, `attemptsRemaining` on a wrong code, `reason` on a revoked
  /// session or a conflict, `field` on a refused form value.
  final Map<String, dynamic> extra;

  int? get retryAfterSeconds => extra['retryAfterSeconds'] is num ? (extra['retryAfterSeconds'] as num).toInt() : null;
  int? get attemptsRemaining => extra['attemptsRemaining'] is num ? (extra['attemptsRemaining'] as num).toInt() : null;
  String? get reason => extra['reason'] is String ? extra['reason'] as String : null;

  bool get isNetwork => status == 0;

  @override
  String toString() => 'ApiException($status $code${issues.isEmpty ? '' : ' $issues'})';
}

/// Whether a send that failed is worth another try from the box it was written in (the ratings audit, 16 Nov 2026): no network,
/// the server's own fault, a meter, or anything that is not the server's answer. A refusal by name (already rated, not yours,
/// gone, not allowed) would say the same again: its box closes, and the page says why.
bool sendMayBeTriedAgain(Object error) =>
    error is! ApiException || error.isNetwork || error.status >= 500 || error.code == 'rate_limited';

/// What one refresh (A4) came to: the new pair, or none — and when the server refused it, the
/// refusal's own code, which the session ends with and a signed request is refused with.
typedef _Refreshed = ({Tokens? tokens, String? refusal});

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
    this.tokens,
    DateTime Function()? clock,
    void Function(String code)? onSessionEnded,
  })  : _client = client ?? http.Client(),
        _clock = clock ?? DateTime.now,
        _onSessionEnded = onSessionEnded ?? SessionEvents.reportEnded;

  /// The build's own configuration: [ApiConfig.baseUrl] and [ApiConfig.build],
  /// the platform from the runtime.
  factory ApiClient.fromEnvironment({http.Client? client, TokenStore? tokens}) => ApiClient(
        baseUrl: ApiConfig.baseUrl,
        client: client,
        build: ApiConfig.build,
        platform: Platform.isIOS ? 'ios' : 'android',
        tokens: tokens,
      );

  final String baseUrl;
  final String build;
  final String platform;
  final Duration timeout;
  final http.Client _client;
  final DateTime Function() _clock;

  /// Where the signed-in tokens live; null for a client that never signs in.
  final TokenStore? tokens;

  /// Told when this client ends the session — [SessionEvents] unless a test
  /// hands its own (58a).
  final void Function(String code) _onSessionEnded;

  /// The one code with which the API says a signed-in request's SESSION is
  /// over: `session_revoked`, the database's own answer (`app_session_assert`).
  /// It ends the session here directly (58a).
  static const Set<String> _sessionOver = <String>{'session_revoked'};

  /// The codes with which the API says THIS ACCESS TOKEN was not accepted —
  /// not that the session is over (58a fix, c8's 58a-1). `token_expired` is the
  /// clock; `token_invalid` is the verifier's catch-all, a signature from a key
  /// the server no longer lists included; `unauthenticated` on a request that
  /// WAS signed means the bearer did not arrive. A4 uses none of that — it
  /// hashes the opaque refresh token — so the refresh is the authority: it
  /// recovers a live session and ends a dead one (its refusal is `_endSession`).
  /// Ending on these directly turned a key rotation or a stripped header into
  /// every user's sign-out.
  static const Set<String> _tryRefresh = <String>{'token_expired', 'token_invalid', 'unauthenticated'};

  /// The one end in flight, so N requests refused together report it once.
  Future<void>? _ending;

  /// The refresh in flight for each refresh token, PROCESS-WIDE (58d): N
  /// concurrent refusals of the access token wait on one A4 rather than
  /// issuing N, across every client over the same store. Keyed by the store's
  /// [TokenStore.flightKey], not by this client: the app builds a client in
  /// five places, each over its own `SecureTokenStore()`, and they all hold the
  /// one refresh token. `session_rotate` forgives fewer than three concurrent
  /// presentations of one refresh token; the fourth is read as theft and
  /// revokes the family (c8, measured through the real door, 58a).
  static final Map<Object, Future<_Refreshed>> _flights = <Object, Future<_Refreshed>>{};

  Map<String, String> get _headers => <String, String>{
        'Accept': 'application/json',
        'Accept-Language': 'ar',
        if (build.isNotEmpty) 'X-Mokawlon-Build': build,
        if (platform.isNotEmpty) 'X-Mokawlon-Platform': platform,
      };

  /// `GET path?query`, decoded. A `null` query value is left out, so a caller
  /// passes its optional filters without branching; a `List<String>` value is
  /// sent as a repeated key (`categories=a&categories=b`), which is how the
  /// API takes a plural. With [auth] the bearer is attached and a
  /// `token_expired` is refreshed once.
  ///
  /// [authIfSignedIn] is the OPTIONAL sign-in (H5-0b-2a), for a public read whose
  /// answer depends on who asks — the projects board, which leaves out the caller's
  /// blocked customers, and a project's page, which a party opens after the board;
  /// the property board and the home strip (G1, G2), the market board and its strip
  /// (H1, H2), the contractors' directory (C1) and the gallery (C7), which leave out the
  /// advertisers, sellers and contractors the caller blocked.
  /// The bearer goes when there is a
  /// session and nothing goes when there is not; the refresh rules are [auth]'s.
  /// What differs is the end: a session the refresh or the database ends is ended
  /// here as ever — cleared, reported — and the request is then asked again AS A
  /// GUEST, so a board never fails because a sign-in lapsed.
  Future<Map<String, dynamic>> getJson(
    String path, {
    Map<String, Object?> query = const <String, Object?>{},
    bool auth = false,
    bool authIfSignedIn = false,
  }) async {
    // ONE OR THE OTHER (rev, H5-0b-2a): with both, a refused refresh reaches the second attempt
    // with no token and the signed path's `unauthenticated` answers where its contract is
    // `session_revoked`. Nothing asks for both; this keeps it that way.
    assert(!(auth && authIfSignedIn), 'getJson: a request is signed or optionally signed, not both');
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
    return _send((Map<String, String> headers) => _client.get(url, headers: headers),
        auth: auth, optional: authIfSignedIn);
  }

  /// Whether a session is held now: tokens in the store. For a write a guest
  /// may make too (a report, O1), which goes signed when there is one — so a
  /// session that ends on the way fails the write, saying so, rather than
  /// filing it as nobody (the phone lane's reviewer, P22b-2).
  Future<bool> hasSession() async => await tokens?.read() != null;

  /// `POST path` with a JSON body, decoded. [auth] attaches the bearer; a
  /// [noContent] call (204) answers an empty map.
  Future<Map<String, dynamic>> postJson(String path, Map<String, dynamic> body, {bool auth = false, bool noContent = false}) =>
      sendJson('POST', path, body, auth: auth, noContent: noContent);

  /// Any JSON method — POST, PATCH, PUT, DELETE — through the one path that
  /// attaches the bearer and refreshes once, so no verb grows its own rule.
  /// A DELETE with no body (H4h): the routes that take one answer 204 and
  /// nothing else, so an empty answer is the success, not a fault.
  Future<void> delete(String path, {bool auth = false}) => _send(
        (Map<String, String> headers) => _client.delete(Uri.parse('$baseUrl$path'), headers: headers),
        auth: auth,
        noContent: true,
      );

  Future<Map<String, dynamic>> sendJson(
    String method,
    String path,
    Map<String, dynamic> body, {
    bool auth = false,
    bool noContent = false,
  }) {
    final Uri url = Uri.parse('$baseUrl$path');
    final String encoded = jsonEncode(body);
    return _send(
      (Map<String, String> headers) {
        final http.Request req = http.Request(method, url)
          ..headers.addAll(<String, String>{...headers, 'Content-Type': 'application/json'})
          ..body = encoded;
        return _client.send(req).then(http.Response.fromStream);
      },
      auth: auth,
      noContent: noContent,
    );
  }

  /// One request, with the bearer when asked, and ONE retry after a refresh
  /// when the API did not accept the access token ([_tryRefresh]). A refused
  /// refresh is the end of the session: the store is cleared and the end
  /// reported. `session_revoked` ends it directly. A retry refused the same way
  /// after a GOOD refresh throws and keeps the store: the refresh has just
  /// proved the session alive, so the fault is the server's, and it heals when
  /// the server does.
  Future<Map<String, dynamic>> _send(
    Future<http.Response> Function(Map<String, String> headers) issue, {
    required bool auth,
    bool optional = false,
    bool noContent = false,
  }) =>
      _exchange(issue, auth: auth, optional: optional, read: (http.Response response) {
        if (noContent && response.statusCode >= 200 && response.statusCode < 300 && response.bodyBytes.isEmpty) {
          return const <String, dynamic>{};
        }
        return decode(response);
      });

  /// [_send]'s whole exchange — the bearer, the one retry after a refresh, a
  /// session the server ends ended here — with what to make of the final
  /// response left to [read]. One path for every request, so the rules above
  /// live once: a JSON answer is [_send]'s reader, a redirect's target is
  /// [location]'s.
  Future<T> _exchange<T>(
    Future<http.Response> Function(Map<String, String> headers) issue, {
    required bool auth,
    bool optional = false,
    required T Function(http.Response response) read,
  }) async {
    // A build given no API_URL fails closed (`ApiConfig`): nothing is sent —
    // not even the bare path, which the http client would refuse as `network`
    // and a reader would take for a lost signal. The app has no other backend.
    if (baseUrl.isEmpty) throw const ApiException(0, 'no_api_url');
    // Whether the LAST attempt carried a bearer. For [auth] it always did — an
    // attempt without one throws — but for an [optional] sign-in it can change
    // between attempts: a session ended mid-request is asked again unsigned.
    bool signed = false;
    Future<http.Response> attempt() async {
      final Map<String, String> headers = <String, String>{..._headers};
      signed = false;
      if (auth || optional) {
        final Tokens? t = await _currentTokens(required: auth);
        if (t != null) {
          headers['Authorization'] = 'Bearer ${t.accessToken}';
          signed = true;
        } else if (auth) {
          throw const ApiException(401, 'unauthenticated');
        }
      }
      try {
        return await issue(headers).timeout(timeout);
      } catch (_) {
        throw const ApiException(0, 'network');
      }
    }

    http.Response response = await attempt();
    if (signed && response.statusCode == 401 && _tryRefresh.contains(_codeOf(response))) {
      // Refused → the session is over, said in the refusal's own code;
      // unreachable → this request failed. The same rule as `_currentTokens`, in
      // ONE place (55a fix 2, c8: the collapse happened twice because the
      // decision lived in two). An OPTIONAL sign-in's refused refresh has
      // cleared the store, so its retry goes as a guest.
      await _refreshOrThrow(required: !optional);
      response = await attempt();
    }
    // WHICH 401s DOWNGRADE AN OPTIONAL SIGN-IN TO A GUEST, and which are thrown (rev, H5-0b-2a).
    // The server's 401 codes on a public read that was presented a token are `token_expired` and
    // `token_invalid` (the verifier's only two, backend/api/src/tokens.ts) and `session_revoked`
    // (`isSessionEnded`: one message for revoked, expired, deleted and suspended sessions alike) —
    // [_tryRefresh] and [_sessionOver] hold all three. A code in NEITHER is thrown, not downgraded:
    // the server's own rule is "never shown less, silently", so a new server 401 fails the board
    // loudly until it is placed in one of the two sets here, deliberately.
    //
    // A signed-in request the DATABASE refused because the session is over. Until
    // 58a only a refused REFRESH ended a session: a request answered
    // `session_revoked` left the tokens in place, and every call failed the same
    // way until the access token went stale. An optional sign-in is then asked
    // once more, unsigned — the store is empty now, so it cannot loop.
    if (signed && response.statusCode == 401) {
      final String? code = _codeOf(response);
      if (code != null && _sessionOver.contains(code)) {
        await _endSession(code);
        if (optional) response = await attempt();
      }
    }
    return read(response);
  }

  /// A signed stream of server-sent events at [path] (J7's conversation): the events as they arrive,
  /// once the API has answered 200 with `text/event-stream` — a 200 of anything else (a proxy's
  /// page) is no stream and is thrown as `network`, an outage, as the site's `sse.ts` takes it
  /// (R22-J3F-3); it was opened as one, and every page reset the room's backoff. Opening it is a signed request like any other — the bearer, the
  /// one retry after a refresh and a session the server ends are [_exchange]'s — and a refusal before
  /// the stream begins is thrown by name. [lastEventId] asks the server to replay what came after
  /// it. The timeout covers the answer's head only: an open stream is quiet between events by design.
  /// The stream ends when the server ends it; a connection that drops errors with `network`, and
  /// one that carries no line for [silence], when given, fails with a TimeoutException ([parseSse]).
  Future<Stream<SseEvent>> events(String path, {String lastEventId = '', Duration? silence}) {
    final Uri url = Uri.parse('$baseUrl$path');
    http.StreamedResponse? open;
    return _exchange(
      (Map<String, String> headers) async {
        final http.Request req = http.Request('GET', url)
          ..headers.addAll(<String, String>{
            ...headers,
            'Accept': 'text/event-stream',
            if (lastEventId.isNotEmpty) 'Last-Event-ID': lastEventId,
          });
        final http.StreamedResponse streamed = await _client.send(req);
        if (streamed.statusCode == 200 && (streamed.headers['content-type'] ?? '').toLowerCase().startsWith('text/event-stream')) {
          // Kept unread for [read]; the exchange is given its status alone.
          open = streamed;
          return http.Response('', 200);
        }
        return http.Response.fromStream(streamed);
      },
      auth: true,
      read: (http.Response response) {
        final http.StreamedResponse? streamed = open;
        if (response.statusCode != 200 || streamed == null) {
          decode(response); // a refusal throws by name
          throw const ApiException(0, 'network');
        }
        return parseSse(streamed.stream.handleError((Object _) => throw const ApiException(0, 'network')),
            silence: silence);
      },
    );
  }

  /// Where a signed-in read of [path] REDIRECTS, without following it — E5's
  /// photograph read answers a party with a 302 to a short-lived signed address
  /// on the store. The store's address carries its own authority, so it is
  /// fetched WITHOUT the bearer (a store refuses a second auth scheme), and
  /// never by this client.
  ///
  /// [path] is one of the signed reads this API offers, in the shape E1 writes
  /// it, and nothing else ([isSignedRead]): the bearer is only ever sent to this
  /// API, never to an address a response named. A refusal is the API's, by
  /// name; a 2xx that redirects nowhere is not an address.
  Future<String> location(String path) {
    if (!isSignedRead(path)) {
      return Future<String>.error(ArgumentError('location: not a signed read on this API: $path'));
    }
    final Uri url = Uri.parse(baseUrl).replace(path: path, query: null);
    return _exchange(
      (Map<String, String> headers) {
        final http.Request req = http.Request('GET', url)
          ..followRedirects = false
          ..headers.addAll(headers);
        return _client.send(req).then(http.Response.fromStream);
      },
      auth: true,
      read: (http.Response response) {
        final String to = response.headers['location'] ?? '';
        if (response.statusCode >= 300 && response.statusCode < 400 && to.isNotEmpty) return to;
        decode(response); // a refusal throws by name
        throw const ApiException(0, 'network');
      },
    );
  }

  /// The signed reads this API offers, by the shape of their path — the only
  /// paths [location] sends the bearer to. Four: a milestone's photograph,
  /// exactly as E1 writes its address (plan-routes:
  /// `/api/v1/requests/<id>/plan/stages/<id>/photos/<1–6>`), a contractor's
  /// verification document as a moderator opens it (P6:
  /// `/api/v1/admin/verification/<account>/document/<1–50>`, V3), and a
  /// complaint's file as a moderator opens it (Q8's file door:
  /// `/api/v1/admin/complaints/<case number>/evidence/<1–5>`, the case number
  /// in the route's own pattern), and a chat message's photograph as either party of an open
  /// conversation opens it (J-3, 0363: `/api/v1/chats/<id>/messages/<id>/photo`, which J3, J4 and
  /// J7 serve relative). A new private kind adds its own shape here.
  ///
  /// A shape, not a prefix: a prefix test on the raw string passed
  /// `/api/v1/../../admin`, and the bearer went to `/admin` on the API's origin —
  /// which is the website's too (finder, E-3a LOW 1); a check on the normalised
  /// address then still passed a double-encoded `%252e%252e`, which a hop that
  /// decodes twice would walk out on (the fix's NOTE B). Nothing here can carry a
  /// dot, a percent sign or a backslash, so no question of how the address is
  /// decoded on the way arises.
  static final List<RegExp> signedReadShapes = <RegExp>[
    RegExp('^/api/v1/requests/$_uuid/plan/stages/$_uuid/photos/[1-6]\$'),
    RegExp('^/api/v1/admin/verification/$_uuid/document/([1-9]|[1-4][0-9]|50)\$'),
    RegExp('^/api/v1/chats/$_uuid/messages/$_uuid/photo\$'),
    RegExp('^/api/v1/admin/complaints/[A-Za-z]{2}-[0-9]{4}-[0-9]{6}(-[A-Za-z0-9]{4})?/evidence/[1-5]\$'),
  ];
  static const String _uuid = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';

  /// Whether [path] is one of [signedReadShapes].
  static bool isSignedRead(String path) => signedReadShapes.any((RegExp shape) => shape.hasMatch(path));

  /// The stored tokens, refreshed first when the access token is stale — so
  /// a request never carries one that lapses in flight.
  ///
  /// A refresh refused here has ended the session, as one refused after the
  /// server turned the token away does, and a [required] sign-in says it the
  /// same way, in the refusal's own code ([_refreshOrThrow]). It said
  /// `unauthenticated` — «سجّل دخولك للمتابعة», a phone that held no session —
  /// for the same end reached by the clock rather than by the server, where the
  /// site says the refresh's refusal (the phone lane's reviewer, R22-P47-1b).
  /// An optional sign-in goes on as a guest; none held is still
  /// `unauthenticated`, said by the caller.
  Future<Tokens?> _currentTokens({bool required = false}) async {
    final Tokens? t = await tokens?.read();
    if (t == null) return null; // genuinely signed out
    if (!t.accessStaleAt(_clock())) return t;
    return _refreshOrThrow(required: required);
  }

  /// The refresh, with the reason it failed told apart — the one rule both
  /// doors share. A REFUSAL cleared the store: a [required] sign-in throws the
  /// refusal's own code — `session_revoked` for a session the server ended,
  /// `token_invalid` for a refresh token it never held — the code the end is
  /// reported with and the site's client says, and `session_revoked` when the
  /// store was emptied with no refusal read; an optional one answers null.
  /// Both doors threw the one constant `session_revoked`, so a `token_invalid`
  /// end said one sentence on the page and another in the sign-out's notice
  /// and on the site (the phone lane's reviewer, R22-F45-1). Anything else —
  /// the network, a 5xx, the refresh endpoint alone unhealthy — left the
  /// store, and that is a failed REQUEST, not a lapsed session: `network`.
  /// Before this a phone opened after lunch with no signal heard "sign in
  /// again" on every request until the signal returned (c8, 55a — twice, once
  /// per reader).
  Future<Tokens?> _refreshOrThrow({bool required = false}) async {
    final _Refreshed refreshed = await _refresh();
    if (refreshed.tokens != null) return refreshed.tokens;
    if (await tokens?.read() != null) throw const ApiException(0, 'network');
    if (required) throw ApiException(401, refreshed.refusal ?? 'session_revoked');
    return null;
  }

  /// A4, single-flight. The refresh token is rotated by the server: the new
  /// pair replaces the old in the store. A refusal (`session_revoked`,
  /// `token_invalid`) clears the store — the session is over — and answers no
  /// tokens and the refusal's code, to every caller waiting on the flight; the
  /// network answering nothing keeps the store and answers neither, so the
  /// caller fails this request without signing the phone out.
  Future<_Refreshed> _refresh() {
    final TokenStore? store = tokens;
    if (store == null) return Future<_Refreshed>.value((tokens: null, refusal: null));
    final Object key = store.flightKey;
    final Future<_Refreshed>? inFlight = _flights[key];
    if (inFlight != null) return inFlight;
    // Released by `whenComplete`, and only if this flight is still the one on
    // file: a body that finished before its first await would otherwise leave
    // a finished future behind (58a's lesson), and a stale release must never
    // remove a newer flight.
    late final Future<_Refreshed> flight;
    flight = _refreshOnce().whenComplete(() {
      if (identical(_flights[key], flight)) _flights.remove(key);
    });
    _flights[key] = flight;
    return flight;
  }

  Future<_Refreshed> _refreshOnce() async {
    const _Refreshed none = (tokens: null, refusal: null);
    final Tokens? current = await tokens?.read();
    if (current == null || current.refreshToken.isEmpty) return none;
    final Uri url = Uri.parse('$baseUrl/auth/refresh');
    http.Response response;
    try {
      response = await _client
          .post(url, headers: <String, String>{..._headers, 'Content-Type': 'application/json'}, body: jsonEncode(<String, dynamic>{'refreshToken': current.refreshToken}))
          .timeout(timeout);
    } catch (_) {
      return none;
    }
    // A security action keyed on a status the SERVER chooses: auth-routes.ts
    // answers 401 for both `token_invalid` and `session_revoked` (its A4
    // handler), and nothing but this comment holds the two together.
    if (response.statusCode == 401) {
      final String refusal = _codeOf(response) ?? 'session_revoked';
      await _endSession(refusal);
      return (tokens: null, refusal: refusal);
    }
    final Map<String, dynamic> json = decode(response);
    final Tokens fresh = Tokens.fromJson(json, now: _clock());
    if (!fresh.isComplete) return none;
    await tokens?.write(fresh);
    return (tokens: fresh, refusal: null);
  }

  /// The ONE place a session ends on this side (58a): the stored tokens are
  /// cleared and the end reported — but only by the client that emptied a store
  /// that held them. An empty store has already said it: a sign-out that cleared
  /// it itself, or another client that ended the same session a moment before,
  /// must not end it a second time.
  ///
  /// Released by `whenComplete`, not by a `finally` inside the body: a body that
  /// returns before its first `await` (a client with no store) would run its
  /// `finally` BEFORE `??=` assigned the future, leaving a finished future here
  /// for good — and every later end silently skipped.
  Future<void> _endSession(String code) =>
      _ending ??= _clearAndReport(code).whenComplete(() => _ending = null);

  Future<void> _clearAndReport(String code) async {
    final TokenStore? store = tokens;
    if (store == null || await store.read() == null) return;
    await store.clear();
    _onSessionEnded(code);
  }

  static String? _codeOf(http.Response response) {
    try {
      final dynamic body = jsonDecode(utf8.decode(response.bodyBytes));
      final dynamic error = body is Map ? body['error'] : null;
      return error is Map && error['code'] is String ? error['code'] as String : null;
    } catch (_) {
      return null;
    }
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
    final Map<String, dynamic> extra = error is Map
        ? <String, dynamic>{for (final MapEntry<dynamic, dynamic> e in error.entries) if (e.key != 'code' && e.key != 'issues') '${e.key}': e.value}
        : const <String, dynamic>{};
    throw ApiException(response.statusCode, code, issues: issues, extra: extra);
  }

  void close() => _client.close();
}
