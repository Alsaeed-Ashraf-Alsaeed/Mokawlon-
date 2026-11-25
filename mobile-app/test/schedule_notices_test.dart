// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The schedule talk's notices (offrw B2c, push 4b; 0514's notices, B4B-SITE-HALF §5; case NT16, RR13): each move writes ONE notice to the other side
// in its own transaction, `applicationUpdate` on the project with the OFFER's id. The customer's tap opens the offers list scrolled to and marking that
// offer, the contractor's opens «عرضي على هذا المشروع» — the routing 4a built for the price notices, held here for the schedule's own four.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_reads.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/my_quote_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:real_state/ui/pages/project_offers_page.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552160053', _contractor = '+966552160052';
const String _project = '01a0c1d2-0000-7000-8000-00000000ef51';
const String _offer = '01a0c1d2-0000-7000-8000-00000000ef77';

/// The four notices 0514 writes, as the inbox reads them (title and body from the migration; `by_system` false, `application_id` the offer's).
const List<(String, String)> _written = <(String, String)>[
  ('اقتراح موعد جديد', 'يقترح خالد موعدًا جديدًا للتنفيذ: من 5 ديسمبر إلى 25 ديسمبر: "أبكر من فضلك"'),
  ('موعد جديد مقابل', 'يقترح مؤسسة البناء موعدًا جديدًا للتنفيذ: من 6 ديسمبر إلى 25 ديسمبر'),
  ('تم قبول الموعد الجديد', 'وافق خالد على الموعد الجديد: من 5 ديسمبر إلى 25 ديسمبر، ونُقلت المواعيد لأن الموعد قُبل في 25 نوفمبر'),
  ('تم رفض الموعد الجديد', 'لم يوافق خالد على الموعد الجديد: "بعيد"'),
];

NotificationModel _notice(String title, String body) => NotificationModel.fromJson(<String, dynamic>{
      'type': 'applicationUpdate', 'title': title, 'body': body, 'read': false, 'createdAt': '2026-11-25T09:00:00.000Z',
      'targetType': 'request', 'targetId': _project, 'applicationId': _offer,
    }, id: 'n1');

AskedService _projectAs({required bool own}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _project, 'customerPhone': own ? _customer : '', 'date': '2026-11-10T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ كامل',
      'status': 'open', 'isOpen': true, 'services': <String>['سباكة'], 'applicationsCount': 1,
    });

class _Own implements RequestsOwnerReads {
  _Own(this.own);
  final AskedService? own;
  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) async => id == _project ? own : null;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Board implements RequestsReads {
  _Board(this.row);
  final AskedService? row;
  @override
  Future<AskedService?> fetchOne(String idOrSlug) async => idOrSlug == _project ? row : null;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Quotes implements ContractorQuotes, CustomerQuotes {
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async => const QuotesOnPage(<ServiceApplication>[]);
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => null;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Users extends UsersCubit {
  _Users(this.myPhone, {AskedService? own, AskedService? board}) : super() {
    contractorQuotes = _Quotes();
    customerQuotes = _Quotes();
    requestsOwner = _Own(own);
    requestsReads = _Board(board);
    currentUserModel = UserModel(
      name: 'حساب', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[], comments: <dynamic>[], phone: myPhone,
      stars: '0', wasCustomer: myPhone == _customer, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  final String myPhone;
  @override
  String get phone => myPhone;
}

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  for (final (String, String) w in _written) {
    testWidgets('«${w.$1}»: the model keeps the offer\'s id and the type; the customer\'s tap names that offer, the contractor\'s opens his quote', (WidgetTester tester) async {
      final NotificationModel n = _notice(w.$1, w.$2);
      expect(n.type, NotificationType.applicationUpdate);
      expect(n.applicationId, _offer);
      late BuildContext context;
      Future<Widget?> resolve(_Users users) async {
        await tester.pumpWidget(BlocProvider<UsersCubit>.value(
          value: users,
          child: Builder(builder: (BuildContext c) {
            context = c;
            return const SizedBox();
          }),
        ));
        return resolveNotificationTarget(context, n.targetType, n.targetId, type: n.type, applicationId: n.applicationId);
      }

      final Widget? customer = await resolve(_Users(_customer, own: _projectAs(own: true)));
      expect(customer, isA<ProjectOffersPage>());
      expect((customer! as ProjectOffersPage).focusApplicationId, _offer);
      expect(await resolve(_Users(_contractor, board: _projectAs(own: false))), isA<MyQuotePage>());
    });
  }
}
