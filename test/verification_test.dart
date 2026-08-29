import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/verification.dart';

UserModel _user({Map<String, dynamic> extra = const <String, dynamic>{}}) {
  return UserModel.fromJson(<String, dynamic>{
    'phone': '+966500000001',
    'name': 'مقاول',
    'wasCustomer': false,
    ...extra,
  });
}

void main() {
  group('status parsing', () {
    test('an account with no status is unverified', () {
      // Every existing account. The safe direction.
      expect(_user().verificationStatus, VerificationStatus.unverified);
      expect(_user().isVerified, isFalse);
    });

    test('an unknown status degrades to unverified, never to a badge', () {
      // A build that does not recognise a status must not render it as one.
      expect(
        _user(extra: <String, dynamic>{'verificationStatus': 'platinum'})
            .verificationStatus,
        VerificationStatus.unverified,
      );
    });

    test('only verified draws a public badge', () {
      expect(VerificationStatus.verified.isPublicBadge, isTrue);
      // "Pending" shown publicly would let a contractor buy a half-badge by
      // submitting something that never passes.
      expect(VerificationStatus.pending.isPublicBadge, isFalse);
      expect(VerificationStatus.rejected.isPublicBadge, isFalse);
      expect(VerificationStatus.unverified.isPublicBadge, isFalse);
    });

    test('only unverified and rejected may submit', () {
      expect(VerificationStatus.unverified.canSubmit, isTrue);
      expect(VerificationStatus.rejected.canSubmit, isTrue);
      // Re-submitting while under review would queue a second one.
      expect(VerificationStatus.pending.canSubmit, isFalse);
      expect(VerificationStatus.verified.canSubmit, isFalse);
    });
  });

  group('the client never writes the status back', () {
    test('toJson omits every server-owned field', () {
      // If it did not, `firestore.rules` would reject every ordinary profile
      // save the moment a contractor was verified.
      final Map<String, dynamic> json = _user(extra: <String, dynamic>{
        'verificationStatus': 'verified',
        'verifiedAt': '2026-08-20',
        'verificationNote': 'ok',
      }).toJson();

      expect(json.containsKey('verificationStatus'), isFalse);
      expect(json.containsKey('verifiedAt'), isFalse);
      expect(json.containsKey('verificationNote'), isFalse);
    });

    test('but the status is still read and rendered', () {
      final UserModel verified = _user(extra: <String, dynamic>{
        'verificationStatus': 'verified',
        'verifiedAt': '2026-08-20',
      });
      expect(verified.isVerified, isTrue);
      expect(verified.verifiedAt, '2026-08-20');
    });
  });

  group('document number format', () {
    const VerificationDocument cr =
        VerificationDocument.commercialRegistration;
    const VerificationDocument freelance =
        VerificationDocument.freelanceCertificate;

    test('a commercial registration is exactly ten digits', () {
      expect(VerificationRules.isWellFormed('1010101010', cr), isTrue);
      expect(VerificationRules.isWellFormed('101010101', cr), isFalse);
      expect(VerificationRules.isWellFormed('10101010101', cr), isFalse);
    });

    test('spaces and dashes are stripped, not rejected', () {
      // People paste these from a certificate. Refusing punctuation would be
      // pedantry, not validation.
      expect(VerificationRules.isWellFormed('1010-1010 10', cr), isTrue);
      expect(VerificationRules.normalise('1010-1010 10'), '1010101010');
    });

    test('empty and non-numeric are refused with a usable message', () {
      expect(VerificationRules.describeProblem('', cr), isNotNull);
      expect(VerificationRules.describeProblem('   ', cr), isNotNull);
      expect(VerificationRules.describeProblem('سجل تجاري', cr), isNotNull);
    });

    test('the message names the actual requirement', () {
      // A rejection the contractor cannot act on is a dead end.
      expect(VerificationRules.describeProblem('123', cr), contains('10'));
    });

    test('a freelance certificate accepts a wider range', () {
      expect(VerificationRules.isWellFormed('123456', freelance), isTrue);
      expect(VerificationRules.isWellFormed('12345678901234567890', freelance),
          isTrue);
      expect(VerificationRules.isWellFormed('12345', freelance), isFalse);
      expect(
        VerificationRules.isWellFormed('123456789012345678901', freelance),
        isFalse,
      );
    });

    test('a ten-digit CR is not automatically a valid freelance number', () {
      // The two documents have genuinely different shapes; sharing one check
      // would let a wrong-type submission through.
      expect(VerificationRules.isWellFormed('12345', cr), isFalse);
    });
  });

  group('the request written to Firestore', () {
    test('always asks for pending — a client may only ever ask', () {
      final VerificationRequest request = VerificationRequest(
        contractorPhone: '+966500000001',
        contractorName: 'مقاول',
        document: VerificationDocument.commercialRegistration,
        documentNumber: '1010101010',
        submittedAt: '2026-08-20 10:00:00.000',
      );
      // The rules refuse any other value, and the trigger decides the outcome.
      expect(request.toJson()['status'], 'pending');
    });

    test('round-trips its document type by name', () {
      final VerificationRequest request = VerificationRequest(
        contractorPhone: '+966500000001',
        contractorName: 'مقاول',
        document: VerificationDocument.freelanceCertificate,
        documentNumber: '123456',
        submittedAt: '2026-08-20 10:00:00.000',
      );
      final Map<String, dynamic> json = request.toJson();
      expect(json['document'], 'freelanceCertificate');
      expect(
        VerificationRequest.fromJson(json).document,
        VerificationDocument.freelanceCertificate,
      );
    });

    test('an unknown document type degrades rather than throwing', () {
      expect(
        VerificationRequest.fromJson(<String, dynamic>{'document': 'passport'})
            .document,
        VerificationDocument.commercialRegistration,
      );
    });
  });
}
