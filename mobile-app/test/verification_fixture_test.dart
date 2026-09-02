import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/verification.dart';

/// Emits the **real** wire shape of a verification submission for the rules
/// suite to check against `firestore.rules`.
///
/// The Dart tests and the rules tests were written independently, each with its
/// own hand-made fixture. That is exactly how a shape drift survives both: the
/// model can rename a field and the rules keep passing against an object that
/// no longer resembles what the app sends. The consequence would be silent and
/// total — every real submission refused with `permission-denied` while every
/// test stayed green.
///
/// So the fixture is generated here, from the model itself, and consumed there.
void main() {
  test('writes the wire fixture the rules suite checks', () async {
    final VerificationRequest request = VerificationRequest(
      contractorPhone: '+966500000001',
      contractorName: 'عبدالله محمد',
      document: VerificationDocument.commercialRegistration,
      documentNumber: '1010101010',
      submittedAt: '2026-08-20 10:00:00.000',
      documentPath: 'verificationDocs/+966500000001/abc.png',
    );

    final Directory dir = Directory('build/fixtures');
    await dir.create(recursive: true);
    await File('${dir.path}/verification_request.json')
        .writeAsString(jsonEncode(request.toJson()));

    // Sanity: the fields the rules key on must actually be there.
    final Map<String, dynamic> json = request.toJson();
    expect(json['contractorPhone'], '+966500000001');
    expect(json['status'], 'pending');
    expect(json['document'], 'commercialRegistration');
    // Rules cap the document at 60 fields.
    expect(json.length, lessThan(60));
  });
}
