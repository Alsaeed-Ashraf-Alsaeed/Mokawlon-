// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:convert';

/// One server-sent event: its name, its data, and the id it carried ('' for none).
///
/// The API's two streams (J7 a conversation, K3 the inbox) write `event:` and `data:` on every
/// event, `id:` on a message, `retry:` once, and `: ping` as a keepalive (stream-routes.ts).
class SseEvent {
  const SseEvent({required this.event, required this.data, this.id = ''});

  final String event;
  final String data;
  final String id;

  /// [data] as the JSON object the API writes, or an empty map for anything else.
  Map<String, dynamic> get json {
    try {
      final Object? value = jsonDecode(data);
      return value is Map<String, dynamic> ? value : const <String, dynamic>{};
    } catch (_) {
      return const <String, dynamic>{};
    }
  }
}

/// The events in [bytes], as the EventSource format defines them: a field per line, an event at
/// each blank line, a line beginning with `:` a comment (the keepalive). Several `data:` lines join
/// with a newline; an event with no `event:` field is a `message`; one with no data is dropped, as
/// a browser drops it. A line may end in CR LF, CR or LF, and a value loses one leading space.
///
/// Cancelling the events cancels [bytes] at once, which closes the connection: an `async*` reader
/// waiting inside `await for` let it go only when the next byte arrived, and a quiet stream sends
/// one every twenty-five seconds.
///
/// With [silence], a connection that sends no line for that long — not even the keepalive — is
/// taken for dead and let go: [bytes] is cancelled, and the events fail with a [TimeoutException]
/// and end, so the reader knows it lost the connection and asks again. A connection can die
/// without closing (a phone that changed cell, a proxy that dropped it), and then nothing else
/// would ever end it.
Stream<SseEvent> parseSse(Stream<List<int>> bytes, {Duration? silence}) {
  String event = '';
  String id = '';
  final List<String> data = <String>[];
  StreamSubscription<String>? lines;
  late final StreamController<SseEvent> out;
  Timer? quiet;

  void watch() {
    if (silence == null) return;
    quiet?.cancel();
    quiet = Timer(silence, () {
      unawaited(lines?.cancel());
      if (out.isClosed) return;
      out.addError(TimeoutException('no line from the stream', silence));
      unawaited(out.close());
    });
  }

  void field(String line) {
    watch();
    if (line.isEmpty) {
      if (data.isNotEmpty) out.add(SseEvent(event: event.isEmpty ? 'message' : event, data: data.join('\n'), id: id));
      event = '';
      id = '';
      data.clear();
      return;
    }
    if (line.startsWith(':')) return;
    final int colon = line.indexOf(':');
    final String name = colon < 0 ? line : line.substring(0, colon);
    String value = colon < 0 ? '' : line.substring(colon + 1);
    if (value.startsWith(' ')) value = value.substring(1);
    switch (name) {
      case 'event':
        event = value;
      case 'data':
        data.add(value);
      case 'id':
        if (!value.contains('\u0000')) id = value;
      default:
        // `retry:` and anything unknown: the client keeps its own pace.
        break;
    }
  }

  out = StreamController<SseEvent>(
    onListen: () {
      watch();
      lines = bytes.transform(utf8.decoder).transform(const LineSplitter()).listen(field, onError: out.addError,
          onDone: () {
        quiet?.cancel();
        unawaited(out.close());
      });
    },
    onPause: () => lines?.pause(),
    onResume: () => lines?.resume(),
    onCancel: () {
      quiet?.cancel();
      return lines?.cancel();
    },
  );
  return out.stream;
}
