// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data/models/service_application_model.dart';
import '../../data/text_cut.dart';

/// The contractor's standing answers on the offer form.
///
/// A contractor bidding on ten projects a week was retyping the same pitch,
/// the same materials answer every time — and the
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
  // An offer never expires (the owner, 16 Nov 2026: «the offer should never expire»), so there is no
  // standing validity window any more; a value an older version saved is removed on the next save.
  static const String _validDaysKey = 'bidDefaultValidDays';
  static const String _materialsKey = 'bidDefaultMaterials';
  // No tax is asked any more (the owner, 18 Nov 2026); a value an older version saved is removed on the next save.
  static const String _vatKey = 'bidDefaultVat';

  /// Matches the cap on the offer's own message field.
  static const int maxMessageLength = 500;

  String _message = '';
  QuoteMaterials _materials = QuoteMaterials.unspecified;

  SharedPreferences? _prefs;

  String get message => _message;
  QuoteMaterials get materials => _materials;

  /// Whether anything has been set up worth pre-filling from.
  bool get hasAny =>
      _message.trim().isNotEmpty ||
      _materials != QuoteMaterials.unspecified;

  /// Never throws: a device that cannot read its preferences must still let the
  /// contractor bid, just without the shortcut.
  Future<void> load() async {
    try {
      _prefs = await SharedPreferences.getInstance();
      _message = _clampMessage(_prefs?.getString(_messageKey) ?? '');
      _materials = _materialsFromName(_prefs?.getString(_materialsKey));
    } catch (e, s) {
      debugPrint('BidDefaults.load failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  Future<void> save({
    required String message,
    required QuoteMaterials materials,
  }) async {
    _message = _clampMessage(message);
    _materials = materials;

    try {
      _prefs ??= await SharedPreferences.getInstance();
      await _prefs?.setString(_messageKey, _message);
      await _prefs?.remove(_validDaysKey);
      await _prefs?.setString(_materialsKey, _materials.name);
      await _prefs?.remove(_vatKey);
    } catch (e, s) {
      debugPrint('BidDefaults.save failed: $e');
      debugPrintStack(stackTrace: s);
    }
    notifyListeners();
  }

  Future<void> clear() => save(
        message: '',
        materials: QuoteMaterials.unspecified,
      );

  static String _clampMessage(String raw) {
    return cutText(raw.trim(), maxMessageLength);
  }

  static QuoteMaterials _materialsFromName(String? raw) {
    for (final QuoteMaterials value in QuoteMaterials.values) {
      if (value.name == raw) return value;
    }
    return QuoteMaterials.unspecified;
  }
}
