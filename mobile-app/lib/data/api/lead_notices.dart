// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/company_model.dart';
import '../notifications/notification_events.dart';
import '../web_services/users_firestore/notifications_firestore.dart';
import 'api_client.dart';
import 'secure_token_store.dart';

/// A lead's notice to the contractor it concerns — somebody opened a call or a WhatsApp to them
/// from their profile, «تواصل جديد» — whichever store keeps the contractor's inbox. A SEAM, because
/// the two differ in who writes the notice: on Firestore the caller's phone writes it into the
/// contractor's inbox, copy and all; on the API the caller only says so (C9, W-8j), and the server
/// writes it in its own copy, with the caller as the actor, at most once a day per pair and within
/// the caller's meter (0344); a contractor who blocked the caller gets a row their inbox and badge
/// leave out (0337), as every door's notice. A build chooses by `ApiConfig.enabled`, once, in
/// `NotificationsCubit`.
abstract class LeadNotices {
  /// Whether [contacted] can address [contractor]: by the phone on Firestore, by the account on
  /// the API. Nothing is sent to a contractor this store cannot address.
  bool canTell(UserModel contractor);

  /// Tells [contractor] that [caller] opened a call or a WhatsApp to them. Any refusal is the
  /// store's to raise; the caller treats it as best effort.
  Future<void> contacted(UserModel contractor, UserModel caller);
}

/// The notice written into the contractor's Firestore inbox, as the profile page wrote it before
/// this seam: [NotificationEvents.contractorContacted], keyed by phone.
class LeadNoticesFirestore implements LeadNotices {
  LeadNoticesFirestore(this._notifications);

  final NotificationsFirestore _notifications;

  @override
  bool canTell(UserModel contractor) => contractor.phone.isNotEmpty;

  @override
  Future<void> contacted(UserModel contractor, UserModel caller) async {
    await _notifications.createEvent(
      recipientPhone: contractor.phone,
      event: NotificationEvents.contractorContacted(
        customerName: caller.name,
        customerPhone: caller.phone,
        workerPhone: contractor.phone,
      ),
    );
  }
}

/// C9, `POST /contractors/:id/contacted`, signed: the contractor by the account in the path and
/// nothing else from the client — the server's copy, the bearer's account as the actor. A 204
/// whether or not a notice was written (told already today, a meter spent, a contractor hidden or
/// gone): the answer says nothing of the contractor's state.
class LeadNoticesApi implements LeadNotices {
  LeadNoticesApi(this._client);

  factory LeadNoticesApi.fromEnvironment() => LeadNoticesApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  @override
  bool canTell(UserModel contractor) => contractor.apiId.isNotEmpty;

  @override
  Future<void> contacted(UserModel contractor, UserModel caller) async {
    await _client.postJson('/contractors/${contractor.apiId}/contacted', <String, dynamic>{}, auth: true, noContent: true);
  }
}
