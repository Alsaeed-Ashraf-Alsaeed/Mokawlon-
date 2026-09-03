import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/comment_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/data/models/project.dart';
import 'package:real_state/data/models/rate__model.dart';

/// Deserialization is the app's blast radius: these models are built inside
/// `.map()` over a Firestore page, so one field of the wrong type used to take
/// down an entire list rather than one card. Every "tolerates" case below is a
/// shape that exists in the production database.
void main() {
  group('UserModel', () {
    test('reads a fully populated document', () {
      final UserModel user = UserModel.fromJson(<String, dynamic>{
        'name': 'أحمد',
        'location': 'الرياض',
        'phone': '+966500000001',
        'stars': '4.5',
        'hourlyRate': '120',
        'wasCustomer': false,
        'services': <String>['مقاول عام'],
        'commulativeRating': 4.5,
      });

      expect(user.name, 'أحمد');
      expect(user.location, 'الرياض');
      expect(user.services, <String>['مقاول عام']);
      expect(user.commulativeRating, 4.5);
      expect(user.wasCustomer, isFalse);
    });

    test('survives a completely empty document', () {
      // A half-written account must render as a blank card, not throw.
      final UserModel user = UserModel.fromJson(<String, dynamic>{});

      expect(user.name, '');
      expect(user.services, isEmpty);
      expect(user.commulativeRating, isNull);
    });

    test('tolerates numeric values in the string-typed rate and stars fields',
        () {
      final UserModel user = UserModel.fromJson(<String, dynamic>{
        'stars': 4,
        'hourlyRate': 120,
      });

      expect(user.stars, '4');
      expect(user.hourlyRate, '120');
    });

    test('keeps an unrated contractor null rather than zero', () {
      // The UI reads null as "not rated yet"; 0 would show an empty star row
      // on every brand new account.
      expect(
        UserModel.fromJson(<String, dynamic>{'name': 'x'}).commulativeRating,
        isNull,
      );
    });

    test('replaces a stored NaN rating with a finite number', () {
      // Documents written before the divide-by-zero guard hold NaN here, which
      // crashes RatingBar and poisons an orderBy.
      final UserModel user =
          UserModel.fromJson(<String, dynamic>{'commulativeRating': double.nan});

      expect(user.commulativeRating, isNotNull);
      expect(user.commulativeRating!.isFinite, isTrue);
    });

    test('round-trips through toJson', () {
      final UserModel user = UserModel.fromJson(<String, dynamic>{
        'name': 'أحمد',
        'phone': '+966500000001',
        'location': 'جدة',
        'wasCustomer': true,
        'services': <String>['تشطيب'],
      });

      final UserModel again = UserModel.fromJson(user.toJson());

      expect(again.name, user.name);
      expect(again.phone, user.phone);
      expect(again.location, user.location);
      expect(again.wasCustomer, user.wasCustomer);
      expect(again.services, user.services);
    });

    test('gives every list field a growable list', () {
      // The profile screens append to these in place after loading.
      final UserModel user = UserModel.fromJson(<String, dynamic>{});
      expect(() => user.services.add('مقاول عام'), returnsNormally);
      expect(() => user.projects.add(<String, dynamic>{}), returnsNormally);
      expect(() => user.assessments.add(<String, dynamic>{}), returnsNormally);
    });
  });

  group('AskedService', () {
    test('a document written before the flag shipped reads as open', () {
      // The whole open/closed feature depends on this: legacy requests have no
      // isOpen key and must not silently vanish from the contractors' list.
      final AskedService service =
          AskedService.fromJson(<String, dynamic>{'serviceDetails': 'بناء فيلا'});

      expect(service.isOpen, isTrue);
    });

    test('honours an explicit closed flag', () {
      expect(
        AskedService.fromJson(<String, dynamic>{'isOpen': false}).isOpen,
        isFalse,
      );
    });

    test('counters absent from legacy documents read as zero', () {
      final AskedService service = AskedService.fromJson(<String, dynamic>{});

      expect(service.applicationsCount, 0);
      expect(service.views, 0);
    });

    test('counters stored as strings or doubles still read as ints', () {
      final AskedService service = AskedService.fromJson(<String, dynamic>{
        'applicationsCount': '3',
        'views': 10.0,
      });

      expect(service.applicationsCount, 3);
      expect(service.views, 10);
    });

    test('a missing location stays empty rather than inventing a city', () {
      // This used to fall back to 'الرياض'. A request stored with no city is
      // not in Riyadh: the fabricated value rendered on the card, was copied
      // onto the contractor's offer as `projectLocation` and went out in the
      // matching-project push, all for a city no Riyadh filter could return.
      expect(AskedService.fromJson(<String, dynamic>{}).location, '');
      expect(
        AskedService.fromJson(<String, dynamic>{'location': ''}).location,
        '',
      );
    });

    test('labels a missing location rather than showing a blank chip', () {
      expect(
        AskedService.fromJson(<String, dynamic>{}).locationLabel,
        'مدينة غير محددة',
      );
      expect(
        AskedService.fromJson(<String, dynamic>{'location': ' جدة '})
            .locationLabel,
        'جدة',
      );
    });

    test('round-trips through toJson', () {
      final AskedService service = AskedService.fromJson(<String, dynamic>{
        'customerName': 'سارة',
        'serviceDetails': 'تشطيب شقة',
        'location': 'جدة',
        'isOpen': false,
        'applicationsCount': 2,
        'views': 9,
      });

      final AskedService again = AskedService.fromJson(service.toJson());

      expect(again.customerName, 'سارة');
      expect(again.isOpen, isFalse);
      expect(again.applicationsCount, 2);
      expect(again.views, 9);
    });
  });

  group('AskedServiceFilter', () {
    test('all matches both states', () {
      expect(AskedServiceFilter.all.matches(true), isTrue);
      expect(AskedServiceFilter.all.matches(false), isTrue);
    });

    test('open matches only open requests', () {
      expect(AskedServiceFilter.open.matches(true), isTrue);
      expect(AskedServiceFilter.open.matches(false), isFalse);
    });

    test('closed matches only closed requests', () {
      expect(AskedServiceFilter.closed.matches(false), isTrue);
      expect(AskedServiceFilter.closed.matches(true), isFalse);
    });
  });

  group('GoodModel', () {
    test('tolerates a price stored as a number', () {
      // This threw and killed the whole goods page.
      expect(
        GoodModel.fromJson(<String, dynamic>{'price': 1500}).price,
        '1500',
      );
    });

    test('keeps a missing location null, meaning unfiltered', () {
      expect(GoodModel.fromJson(<String, dynamic>{}).location, isNull);
    });

    test('keeps a present location', () {
      expect(
        GoodModel.fromJson(<String, dynamic>{'location': 'الدمام'}).location,
        'الدمام',
      );
    });

    test('reads the large-equipment flag in every encoding', () {
      expect(
        GoodModel.fromJson(<String, dynamic>{'wasLargeEquipment': true})
            .wasLargeEquipment,
        isTrue,
      );
      expect(
        GoodModel.fromJson(<String, dynamic>{'wasLargeEquipment': 1})
            .wasLargeEquipment,
        isTrue,
      );
      expect(
        GoodModel.fromJson(<String, dynamic>{}).wasLargeEquipment,
        isFalse,
      );
    });

    test('round-trips through toJson', () {
      final GoodModel good = GoodModel.fromJson(<String, dynamic>{
        'name': 'رافعة',
        'price': '5000',
        'location': 'الرياض',
        'wasLargeEquipment': true,
      });

      final GoodModel again = GoodModel.fromJson(good.toJson());

      expect(again.name, 'رافعة');
      expect(again.price, '5000');
      expect(again.location, 'الرياض');
      expect(again.wasLargeEquipment, isTrue);
    });
  });

  group('RateModel', () {
    test('reads a whole-number rating that Firestore collapsed to an int', () {
      // `e['rate'] as double` threw on every 4.0 that round-tripped.
      final RateModel rate = RateModel.fromJson(<String, dynamic>{'rate': 4});

      expect(rate.rate, 4.0);
      expect(rate.rate, isA<double>());
    });

    test('reads a fractional rating', () {
      expect(RateModel.fromJson(<String, dynamic>{'rate': 4.5}).rate, 4.5);
    });

    test('a missing rate is zero rather than a crash', () {
      expect(RateModel.fromJson(<String, dynamic>{}).rate, 0.0);
    });
  });

  group('CommentModel and ProjectModel', () {
    test('both survive an empty document', () {
      expect(CommentModel.fromJson(<String, dynamic>{}).body, '');
      expect(ProjectModel.fromJson(<String, dynamic>{}).name, '');
    });

    test('both round-trip', () {
      final CommentModel comment = CommentModel.fromJson(<String, dynamic>{
        'body': 'عمل ممتاز',
        'commenterName': 'خالد',
      });
      expect(CommentModel.fromJson(comment.toJson()).body, 'عمل ممتاز');

      final ProjectModel project = ProjectModel.fromJson(<String, dynamic>{
        'name': 'فيلا',
        'comment': 'تسليم مفتاح',
      });
      expect(ProjectModel.fromJson(project.toJson()).name, 'فيلا');
    });
  });

  group('ContentReport', () {
    test('serialises enums by name, not by index', () {
      // Reordering either enum must never relabel reports already filed.
      final ContentReport report = ContentReport(
        reporterPhone: '+966500000001',
        reportedPhone: '+966500000002',
        kind: ReportedContentKind.good,
        reason: ReportReason.scam,
        details: 'محاولة نصب',
        contentId: 'abc',
        contentSummary: 'رافعة',
        createdAt: DateTime.utc(2026, 8, 29),
      );

      final Map<String, dynamic> json = report.toJson();

      expect(json['kind'], 'good');
      expect(json['reason'], 'scam');
      expect(json['status'], 'pending');
      expect(json['createdAt'], '2026-08-29T00:00:00.000Z');
    });

    test('a new report is always pending, which the rules require', () {
      // firestore.rules rejects a create whose status is anything else.
      expect(
        ContentReport(
          reporterPhone: '',
          reportedPhone: '+966500000002',
          kind: ReportedContentKind.profile,
          reason: ReportReason.other,
          details: '',
          contentId: '',
          contentSummary: '',
          createdAt: DateTime.utc(2026),
        ).toJson()['status'],
        'pending',
      );
    });

    test('every reason and kind carries an Arabic label', () {
      for (final ReportReason reason in ReportReason.values) {
        expect(reason.label.trim(), isNotEmpty, reason: '$reason');
      }
      for (final ReportedContentKind kind in ReportedContentKind.values) {
        expect(kind.label.trim(), isNotEmpty, reason: '$kind');
      }
    });

    test('a guest can report, so an empty reporter is allowed', () {
      final ContentReport report = ContentReport(
        reporterPhone: '',
        reportedPhone: '+966500000002',
        kind: ReportedContentKind.chatMessage,
        reason: ReportReason.offensive,
        details: '',
        contentId: 'm1',
        contentSummary: 'سب',
        createdAt: DateTime.utc(2026),
      );

      expect(report.toJson()['reporterPhone'], '');
      expect(report.toJson()['reportedPhone'], '+966500000002');
    });
  });
}
