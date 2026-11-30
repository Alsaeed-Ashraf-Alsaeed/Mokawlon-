import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/models/profile_completeness.dart';
import 'package:real_state/logic/favourites/bid_defaults.dart';
import 'package:real_state/logic/notifications_prefs/notification_prefs.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt. The signed-in account whose old mutes are planted below (offrw BL5 review, MEDIUM-1):
// an older build saved a signed-in person's mutes under `mutedNotificationChannels|<phone>`, and the app loads per account, `load(owner: <phone>)`.
const String _me = '+966552160053';

UserModel _contractor({
  List<dynamic>? services,
  String hourlyRate = '',
  String aboutMe = '',
  String imageUrl = '',
  List<dynamic>? projects,
  bool wasCustomer = false,
}) {
  return UserModel(
    name: 'مقاول',
    location: 'الرياض',
    date: '',
    serial: '',
    services: services ?? <dynamic>[],
    comments: <dynamic>[],
    phone: '+966500000001',
    stars: '',
    wasCustomer: wasCustomer,
    jobsDone: <dynamic>[],
    assessments: <dynamic>[],
    imageUrl: imageUrl,
    hourlyRate: hourlyRate,
    goods: <dynamic>[],
    projects: projects ?? <dynamic>[],
    aboutMe: aboutMe,
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    await NotificationPrefs.instance.load();
    await BidDefaults.instance.load();
  });

  group('notification channels', () {
    test('every wire type maps to a channel', () {
      // A total mapping: a type added later cannot silently become unroutable.
      for (final NotificationType type in NotificationType.values) {
        expect(channelFor(type), isNotNull);
      }
    });

    test('every channel is reachable from at least one type', () {
      // The inverse of the test above, and the one that matters to a user: a
      // channel no type maps to is a switch on the settings screen that
      // governs nothing. `matchingProjects` was exactly that — first in the
      // list, the reason the screen exists, and wired to nothing, because the
      // fan-out it names was typed `serviceRequested` along with every stage
      // move and bid invitation.
      final Set<NotificationChannel> reachable = <NotificationChannel>{
        for (final NotificationType type in NotificationType.values)
          channelFor(type),
      };

      expect(reachable, containsAll(NotificationChannel.values));
    });

    test('NOTHING IS MUTED (the owner, 30 Nov 2026): a stored mute of «مشاريع جديدة» changes nothing, and nothing else of the account moves either', () async {
      // As an older build left it: the switch that publishes one project to every contractor, turned off.
      SharedPreferences.setMockInitialValues(<String, Object>{
        'mutedNotificationChannels': <String>['matchingProjects'],
        'mutedNotificationChannels|$_me': <String>['matchingProjects'],
      });
      await NotificationPrefs.instance.load(owner: _me);
      expect(NotificationPrefs.instance.allows(NotificationType.matchingProject), isTrue, reason: 'the fan-out the switch used to hide arrives');
      expect(NotificationPrefs.instance.allows(NotificationType.serviceRequested), isTrue);
      expect(NotificationPrefs.instance.allows(NotificationType.newMessage), isTrue);
      expect(NotificationPrefs.instance.isMuted(NotificationChannel.matchingProjects), isFalse);
      expect(NotificationPrefs.instance.isEnabled(NotificationChannel.matchingProjects), isTrue);
    });

    test('messages cannot be muted', () {
      // A direct message is a person waiting for an answer.
      expect(NotificationChannel.messages.canMute, isFalse);
      expect(NotificationChannel.matchingProjects.canMute, isTrue);
    });

    test('the property deal (S-A): the question can never be muted, its results ride the switches that name them — each exactly', () {
      // A table, not a spot check: moving dealProposed into a mutable channel would cost a person the question they were asked, and
      // the other three drifting would put a result behind a switch that does not say so.
      expect(channelFor(NotificationType.dealProposed), NotificationChannel.messages);
      expect(channelFor(NotificationType.dealConfirmed), NotificationChannel.myWork);
      expect(channelFor(NotificationType.dealDeclined), NotificationChannel.myWork);
      expect(channelFor(NotificationType.propertyRated), NotificationChannel.reputationAndLeads);
      expect(channelFor(NotificationType.dealProposed).canMute, isFalse);
      for (final NotificationType t in <NotificationType>[
        NotificationType.dealConfirmed, NotificationType.dealDeclined, NotificationType.propertyRated,
      ]) {
        expect(channelFor(t).canMute, isTrue, reason: '$t has a switch of its own to silence it');
      }
    });

    test('the administration (a moderator\'s decision): its own channel — and the set of types NO switch can silence is exactly four (the map; no switch moves now)', () async {
      // A table, not a spot check. `moderation` rides a channel of its own: it was never a switch, so what an administration decides about
      // a person was never behind «تحديثات أعمالك وعروضك»; the channel stays fixed, with its own reason.
      expect(channelFor(NotificationType.moderation), NotificationChannel.moderation);
      expect(NotificationChannel.moderation.canMute, isFalse);
      expect(NotificationChannel.moderation.whyFixed, isNotNull);
      expect(NotificationChannel.moderation.whyFixed, isNot(NotificationChannel.messages.whyFixed),
          reason: 'the messages\' reason (a person is waiting for your answer) is untrue of a decision');
      // The moderators' own doorbells are `system`, on the switch that says "something of mine moved": the neighbours did not move.
      expect(channelFor(NotificationType.system), NotificationChannel.myWork);
      expect(channelFor(NotificationType.sponsoredAdUpdate), NotificationChannel.myWork);
      expect(channelFor(NotificationType.propertyUpdate), NotificationChannel.myWork);
      expect(channelFor(NotificationType.listingUpdate), NotificationChannel.myWork);
      expect(channelFor(NotificationType.requestUpdate), NotificationChannel.myWork);
      // The whole set of types no channel can silence, by name: a new one has to be added here on purpose.
      final Set<NotificationType> fixed = <NotificationType>{
        for (final NotificationType t in NotificationType.values)
          if (!channelFor(t).canMute) t,
      };
      expect(fixed, <NotificationType>{
        NotificationType.newMessage, NotificationType.dealProposed, NotificationType.moderation, NotificationType.projectMilestone,
      });
      // Every switch "turned off" at once (the call a switch used to make): the four arrive, and so does every other type.
      for (final NotificationChannel c in NotificationChannel.values) {
        await NotificationPrefs.instance.setMuted(c, true);
      }
      for (final NotificationType t in fixed) {
        expect(NotificationPrefs.instance.allows(t), isTrue, reason: '$t arrives with every switch off');
      }
      expect(NotificationPrefs.instance.isEnabled(NotificationChannel.moderation), isTrue);
      expect(NotificationPrefs.instance.mutedCount, 0, reason: 'nothing is muted: not even the three switches that used to move');
    });

    test('A STORED MUTE, of ANY channel, as an older build left it, is ignored on load: every type is allowed, nothing is muted, and the stored key is left as it was', () async {
      const List<String> stored = <String>['moderation', 'messages', 'myWork', 'matchingProjects', 'reputationAndLeads'];
      SharedPreferences.setMockInitialValues(<String, Object>{'mutedNotificationChannels': stored, 'mutedNotificationChannels|$_me': stored});
      await NotificationPrefs.instance.load(owner: _me);
      for (final NotificationType t in NotificationType.values) {
        expect(NotificationPrefs.instance.allows(t), isTrue, reason: '$t arrives');
        expect(NotificationPrefs.instance.allows(t, opens: 'propertyQueue'), isTrue, reason: '$t, a doorbell, arrives');
        expect(NotificationPrefs.instance.allows(t, opens: 'property'), isTrue, reason: '$t, with a place that is no queue, arrives');
      }
      for (final NotificationChannel c in NotificationChannel.values) {
        expect(NotificationPrefs.instance.isMuted(c), isFalse, reason: c.name);
        expect(NotificationPrefs.instance.isEnabled(c), isTrue, reason: c.name);
      }
      expect(NotificationPrefs.instance.mutedCount, 0);
      expect(NotificationPrefs.instance.typesToLeaveOutOfTheBell(listedModerator: false), isEmpty);
      expect(NotificationPrefs.instance.typesToLeaveOutOfTheBell(listedModerator: true), isEmpty);
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      expect(prefs.getStringList('mutedNotificationChannels'), stored, reason: 'erase nothing: the guest\'s key stays, and nothing reads it');
      expect(prefs.getStringList('mutedNotificationChannels|$_me'), stored, reason: 'erase nothing: the account\'s key stays, and nothing reads it');
    });

    test('everything is on by default', () {
      for (final NotificationChannel channel in NotificationChannel.values) {
        expect(NotificationPrefs.instance.isEnabled(channel), isTrue);
      }
      expect(NotificationPrefs.instance.allows(NotificationType.newRating),
          isTrue);
    });

    test('setMuted stores nothing and changes nothing: not a mute, not an unmute, and the key an older build wrote is not touched', () async {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      await NotificationPrefs.instance.setMuted(NotificationChannel.reputationAndLeads, true);
      await NotificationPrefs.instance.setMuted(NotificationChannel.myWork, true);
      await NotificationPrefs.instance.setMuted(NotificationChannel.myWork, false);
      expect(prefs.getKeys(), isEmpty, reason: 'nothing was written');
      expect(NotificationPrefs.instance.allows(NotificationType.newRating), isTrue);
      expect(NotificationPrefs.instance.allows(NotificationType.newComment), isTrue);
      expect(NotificationPrefs.instance.allows(NotificationType.applicationUpdate), isTrue);
      expect(NotificationPrefs.instance.allows(NotificationType.newMessage), isTrue);
      // And with a stored mute already there: the same calls leave it exactly as it was.
      SharedPreferences.setMockInitialValues(<String, Object>{
        'mutedNotificationChannels': <String>['myWork'],
        'mutedNotificationChannels|$_me': <String>['myWork'],
      });
      await NotificationPrefs.instance.load(owner: _me);
      final SharedPreferences again = await SharedPreferences.getInstance();
      await NotificationPrefs.instance.setMuted(NotificationChannel.myWork, false);
      await NotificationPrefs.instance.setMuted(NotificationChannel.reputationAndLeads, true);
      expect(again.getKeys(), <String>{'mutedNotificationChannels', 'mutedNotificationChannels|$_me'});
      expect(again.getStringList('mutedNotificationChannels'), <String>['myWork']);
      expect(again.getStringList('mutedNotificationChannels|$_me'), <String>['myWork']);
      expect(NotificationPrefs.instance.allows(NotificationType.applicationUpdate), isTrue, reason: 'the stored mute of «تحديثات أعمالك وعروضك» hides nothing');
    });

    test('muting messages is refused even if asked directly', () async {
      await NotificationPrefs.instance
          .setMuted(NotificationChannel.messages, true);
      expect(NotificationPrefs.instance.allows(NotificationType.newMessage),
          isTrue);
    });

    test('a stage update is never lost to the matching-projects switch',
        () async {
      // A stage approval is `serviceRequested`; the matching fan-out is
      // `matchingProject`. Splitting the two types is what lets this hold —
      // while they shared one, the switch below could not act on either.
      await NotificationPrefs.instance
          .setMuted(NotificationChannel.matchingProjects, true);
      expect(
          NotificationPrefs.instance.allows(NotificationType.serviceRequested),
          isTrue);
    });

    test('there is no choice to survive a restart: after setMuted and a reload every channel is still on, and nothing was stored', () async {
      await NotificationPrefs.instance.setMuted(NotificationChannel.reputationAndLeads, true);
      await NotificationPrefs.instance.load(owner: _me);
      expect(NotificationPrefs.instance.isMuted(NotificationChannel.reputationAndLeads), isFalse);
      expect(NotificationPrefs.instance.isEnabled(NotificationChannel.reputationAndLeads), isTrue);
      expect((await SharedPreferences.getInstance()).getKeys(), isEmpty);
    });

    test('a customer is never nagged', () {
      final ProfileCompleteness result =
          ProfileCompleteness.of(_contractor(wasCustomer: true));
      expect(result.percent, 100);
      expect(result.shouldPrompt, isFalse);
      expect(result.gaps, isEmpty);
    });

    test('an empty contractor profile scores zero', () {
      final ProfileCompleteness result =
          ProfileCompleteness.of(_contractor());
      expect(result.percent, 0);
      expect(result.shouldPrompt, isTrue);
    });

    test('trades are the first thing to fix, because work cannot reach them',
        () {
      // The feature that routes new projects by trade cannot see a contractor
      // with no services at all.
      expect(ProfileCompleteness.of(_contractor()).topGap!.label,
          'أضف تخصصاتك');
    });

    test('the weights sum to a full profile', () {
      final ProfileCompleteness full = ProfileCompleteness.of(_contractor(
        services: <dynamic>['كهربائي'],
        hourlyRate: '120',
        aboutMe: 'خبرة عشر سنوات',
        imageUrl: 'https://example.com/a.png',
        projects: <dynamic>[<String, dynamic>{'name': 'فيلا'}],
      ));
      expect(full.percent, 100);
      expect(full.isComplete, isTrue);
      expect(full.shouldPrompt, isFalse);
    });

    test('a whitespace-only field does not count as filled in', () {
      final ProfileCompleteness result =
          ProfileCompleteness.of(_contractor(aboutMe: '   '));
      expect(result.gaps.any((ProfileGap g) => g.label == 'اكتب نبذة عنك'),
          isTrue);
    });

    test('the prompt stops before 100%', () {
      // Everything that earns work, portfolio skipped (served as none): informative, not nagged.
      final ProfileCompleteness result = ProfileCompleteness.of(_contractor(
        services: <dynamic>['كهربائي'],
        hourlyRate: '120',
        aboutMe: 'خبرة',
        imageUrl: 'https://example.com/a.png',
      )..portfolioTotal = 0);
      expect(result.percent, 90);
      expect(result.shouldPrompt, isFalse);
    });

    test('a model that does not carry the works (the account\'s own, from /me) is scored over the four it does: complete with all four', () {
      // profile_completeness_me_model_test.dart holds this on the real /me mapping; here the model is built by hand.
      final ProfileCompleteness result = ProfileCompleteness.of(_contractor(
        services: <dynamic>['كهربائي'],
        hourlyRate: '120',
        aboutMe: 'خبرة',
        imageUrl: 'https://example.com/a.png',
      ));
      expect(result.percent, 100);
      expect(result.gaps, isEmpty);
    });

    test('gaps come back most costly first', () {
      final List<ProfileGap> gaps = ProfileCompleteness.of(_contractor()).gaps;
      for (int i = 1; i < gaps.length; i++) {
        expect(gaps[i - 1].weight, greaterThanOrEqualTo(gaps[i].weight));
      }
    });
  });

  group('BidDefaults', () {
    test('nothing is pre-filled until something is set', () {
      expect(BidDefaults.instance.hasAny, isFalse);
      expect(BidDefaults.instance.message, '');
    });

    test('defaults round-trip across a restart', () async {
      await BidDefaults.instance.save(message: 'خبرة 12 سنة في التشطيبات');
      await BidDefaults.instance.load();

      expect(BidDefaults.instance.message, 'خبرة 12 سنة في التشطيبات');
      expect(BidDefaults.instance.hasAny, isTrue);
    });

    test('no materials answer is kept: «شروط السعر» left the sheet (the owner, 20 Nov 2026), and an older version\'s saved one '
        'pre-fills nothing and is removed on the next save', () async {
      SharedPreferences.setMockInitialValues(<String, Object>{'bidDefaultMaterials': 'included'});
      await BidDefaults.instance.load();
      expect(BidDefaults.instance.hasAny, isFalse, reason: 'an old materials answer alone pre-fills nothing');
      await BidDefaults.instance.save(message: 'شيء');
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      expect(prefs.containsKey('bidDefaultMaterials'), isFalse);
    });

    test('no validity window is kept: an older version\'s saved one is removed on the next save', () async {
      // An offer never expires (the owner, 16 Nov 2026: «the offer should never expire»).
      SharedPreferences.setMockInitialValues(<String, Object>{'bidDefaultValidDays': 30});
      await BidDefaults.instance.load();
      expect(BidDefaults.instance.hasAny, isFalse, reason: 'an old window alone pre-fills nothing');
      await BidDefaults.instance.save(message: 'شيء');
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      expect(prefs.containsKey('bidDefaultValidDays'), isFalse);
    });

    test('the message is capped at the offer field\'s own limit', () async {
      await BidDefaults.instance.save(message: 'ا' * 5000);
      expect(BidDefaults.instance.message.length, BidDefaults.maxMessageLength);
    });

    test('clearing resets everything', () async {
      await BidDefaults.instance.save(message: 'شيء');
      await BidDefaults.instance.clear();
      expect(BidDefaults.instance.hasAny, isFalse);
    });
  });

  group('reportable content', () {
    test('an offer is reportable, and labelled', () {
      // It was the only user-written surface in the app with no way to report
      // it — Guideline 1.2 asks for every kind, not most kinds.
      expect(ReportedContentKind.values, contains(ReportedContentKind.offer));
      expect(ReportedContentKind.offer.label, 'عرض سعر');
    });

    test('every kind still has a label', () {
      for (final ReportedContentKind kind in ReportedContentKind.values) {
        expect(kind.label, isNotEmpty);
      }
    });
  });
}
