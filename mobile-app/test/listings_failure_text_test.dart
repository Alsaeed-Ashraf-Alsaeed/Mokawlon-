// ListingsCubit.failureText (P-45): the one sentence for each failure a seller can act on, shared by the listing form
// and «عروضي» — each page with its own words only for a failure nothing names. Its own file, so the form's arms
// (listing_form_cap_test) compile on a lib without it and show the form's old sentence.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';

// The sentences, written out: an expectation read from the code would agree with whatever the code says.
const String _cap = 'لديك 10 عروض قيد المراجعة — انتظر اعتمادها قبل إضافة المزيد';
const String _formGeneral = 'تعذر إرسال العرض، برجاء المحاولة مرة أخرى';
const String _myListingsGeneral = 'تعذر تنفيذ العملية، حاول مرة أخرى';

void main() {
  test('ONE SENTENCE FOR EACH FAILURE A SELLER CAN ACT ON, on the form and in «عروضي» alike; each page its own '
      'words for one nothing names', () {
    for (final String token in <String>[
      'too-many-pending', 'firestore-permission-denied', 'firestore-unavailable', 'unavailable', 'unknown_unit'
    ]) {
      expect(ListingsCubit.failureText(token, otherwise: _formGeneral),
          ListingsCubit.failureText(token, otherwise: _myListingsGeneral), reason: token);
    }
    expect(ListingsCubit.failureText('too-many-pending', otherwise: ''), _cap);
    expect(ListingsCubit.failureText('firestore-unavailable', otherwise: ''), 'لا يوجد اتصال بالإنترنت، حاول مرة أخرى');
    // The API's own `unavailable` (H4/H5's guard, a 503 when the API runs without its auth or database) is the API's
    // sentence, as the site says it — not Firestore's no connection.
    expect(ListingsCubit.failureText('unavailable', otherwise: ''), 'الخدمة غير متاحة حالياً، برجاء المحاولة لاحقا');
    expect(ListingsCubit.failureText('unknown_unit', otherwise: ''), kApiMessages['unknown_unit']);
    expect(<String>[
      ListingsCubit.failureText(null, otherwise: _formGeneral),
      ListingsCubit.failureText('zz_not_a_code', otherwise: _myListingsGeneral),
    ], <String>[_formGeneral, _myListingsGeneral]);
    // The server's own reason for the cap has the same sentence in the API's table (a page that shows the reason
    // itself, as the site's does, says the same).
    expect(kApiMessages['too_many_pending'], _cap);
  });
}
