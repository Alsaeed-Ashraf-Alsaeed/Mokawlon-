// منصة مقاولون — the rule a person's name meets on the new backend past its length: a letter or a digit in it, in any
// script (core's acceptedName, which A3 and B2 apply), so «!!!», or zero-width characters alone, are no name. The
// sign-up pages ask it before they send a code, because A3 would refuse such a name only after it, with the code
// spent (the W-1 round-3 review's X2). The website's signup asks the same (validateAccountName, webapp/src/lib/phone.ts).
import 'package:real_state/data/api/api_messages.dart' show kApiFieldMessages;

final RegExp _letterOrDigit = RegExp(r'[\p{L}\p{N}]', unicode: true);

/// Null when [name] has a letter or a digit in it; otherwise the API's own
/// sentence for a refused name.
String? accountNameRefusal(String name) =>
    _letterOrDigit.hasMatch(name) ? null : kApiFieldMessages['name'];
