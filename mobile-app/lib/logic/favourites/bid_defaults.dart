// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data/models/service_application_model.dart';

/// The contractor's standing answers on the offer form.
///
/// A contractor bidding on ten projects a week was retyping the same pitch,
/// the same materials answer and the same validity window every time — and the
/// message is the field with a ten-character minimum, so the cost of a quick
/// bid was mostly typing. Retyping also makes offers *worse*: people shorten
/// what they have to write again, so the tenth pitch is the weakest.
///
/// Stored on the device, not the account. These are drafting conveniences, not
/// data — nobody else ever reads them, they are worthless on a server, and
/// keeping them local means a contractor can set them up before the network
/// comes back on site.
///
/// **A default is a starting point, never a submission.** The form is
/// pre-filled and every field stays editable; nothing here is ever written to
/// an offer the contractor did not look at.
class BidDefaults extends ChangeNotifier {
  BidDefaults._();

  static final BidDefaults instance = BidDefaults._();

  static const String _messageKey = 'bidDefaultMessage';
  static const String _validDaysKey = 'bidDefaultValidDays';
  static const String _materialsKey = 'bidDefaultMaterials';

  /// Matches the cap on the offer's own message field.
  static const int maxMessageLength = 500;

  String _message = '';
  int _validDays = 0;
  QuoteMaterials _materials = QuoteMaterials.unspecified;

  SharedPreferences? _prefs;

  String get message => _message;
  int get validDays => _validDays;
  QuoteMaterials get materials => _materials;

  /// Whether anything has been set up worth pre-filling from.
  bool get hasAny =>
      _message.trim().isNotEmpty ||
      _validDays > 0 ||
      _materials != QuoteMaterials.unspecified;

  /// Never throws: a device that cannot read its preferences must still let the
  /// contractor bid, just without the shortcut.
  Future<void> load() async {
    try {
      _prefs = await SharedPreferences.getInstance();
      _message = _clampMessage(_prefs?.getString(_messageKey) ?? '');
      _validDays = _clampDays(_prefs?.getInt(_validDaysKey) ?? 0);
      _materials = _materialsFromName(_prefs?.getString(_materialsKey));
    } catch (e, s) {
      debugPrint('BidDefaults.load failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  Future<void> save({
    required String message,
    required int validDays,
    required QuoteMaterials materials,
  }) async {
    _message = _clampMessage(message);
    _validDays = _clampDays(validDays);
    _materials = materials;

    try {
      _prefs ??= await SharedPreferences.getInstance();
      await _prefs?.setString(_messageKey, _message);
      await _prefs?.setInt(_validDaysKey, _validDays);
      await _prefs?.setString(_materialsKey, _materials.name);
    } catch (e, s) {
      debugPrint('BidDefaults.save failed: $e');
      debugPrintStack(stackTrace: s);
    }
    notifyListeners();
  }

  Future<void> clear() => save(
        message: '',
        validDays: 0,
        materials: QuoteMaterials.unspecified,
      );

  static String _clampMessage(String raw) {
    final String trimmed = raw.trim();
    return trimmed.length <= maxMessageLength
        ? trimmed
        : trimmed.substring(0, maxMessageLength);
  }

  static int _clampDays(int raw) {
    if (raw <= 0) return 0;
    return raw > kMaxQuoteDurationDays ? kMaxQuoteDurationDays : raw;
  }

  static QuoteMaterials _materialsFromName(String? raw) {
    for (final QuoteMaterials value in QuoteMaterials.values) {
      if (value.name == raw) return value;
    }
    return QuoteMaterials.unspecified;
  }
}
