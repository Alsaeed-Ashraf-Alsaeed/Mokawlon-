// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE BOX OVER A COMPLAINANT'S CASE THAT SHOWS ITS NOTE ON RECORD (e2e E2/L29, 12 Dec 2026). After an appeal and a withdrawal the box still
// said «نتيجة المعالجة» over the closure's old words, an answer the case no longer had. It now says what the note is: a closure's result,
// what a request for a clarification asks, or nothing (the log keeps every stage's words). Every title is written here by hand.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/complaint.dart';
import 'package:real_state/ui/pages/complaints_page.dart';

void main() {
  test('a closure by a decision: «نتيجة المعالجة»; a request for a clarification: «المطلوب منك»; every other status: no box', () {
    final Map<ComplaintStatus, String?> want = <ComplaintStatus, String?>{
      ComplaintStatus.resolved: 'نتيجة المعالجة',
      ComplaintStatus.rejected: 'نتيجة المعالجة',
      ComplaintStatus.awaitingComplainant: 'المطلوب منك',
      ComplaintStatus.received: null,
      ComplaintStatus.inReview: null,
      ComplaintStatus.appealed: null,
      ComplaintStatus.withdrawn: null,
    };
    expect(want.keys.toSet(), ComplaintStatus.values.toSet(), reason: 'every status is answered here');
    for (final ComplaintStatus s in ComplaintStatus.values) {
      expect(complaintNoteTitle(s), want[s], reason: s.name);
    }
  });
}
