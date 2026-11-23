// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/widgets.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../data/models/asked_service_model.dart';
import '../../data/models/company_model.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../main.dart' show isGuestUser;

// Whether a thing on a card is the viewer's own, for the controls that make no sense on one's own item (the owner, 23 Nov
// 2026, pathwalk item 19: «nothing an owner cannot use on his own item»; saving yourself, or your own project, to a shortlist
// has no use). Answered only from what the card holds: a card that does not name its owner is not known to be anybody's, and
// the control stays — the server's own door is asked once on a PAGE (`ownsOnServer`), never once per card of a list.

/// The signed-in account's model, or null for a guest, while it is still loading, and in a tree that holds no [UsersCubit].
///
/// SELECTED, not read: a card drawn before the account has loaded (the launch's read is still on its way) must lose its heart
/// when the account arrives, not at the next rebuild of its list. `select` rebuilds the widget that asked only when the model
/// it selects changes, never on the cubit's other states, so the many cards of a board do not rebuild with every emission. Only
/// call it from a `build`.
UserModel? viewerOf(BuildContext context) {
  if (isGuestUser) return null;
  try {
    return context.select<UsersCubit, UserModel?>((UsersCubit cubit) => cubit.currentUserModel);
  } on ProviderNotFoundException {
    return null;
  }
}

/// [contractor] is the viewer: by account, and by phone where the card names one (the API's profile answers the proved contact
/// as its phone, which need not be the number its owner signs in with, so a phone match alone would miss — each_worker_page's
/// `isViewingSelf`).
bool viewerIsContractor(BuildContext context, UserModel contractor) {
  final UserModel? me = viewerOf(context);
  if (me == null) return false;
  if (me.apiId.isNotEmpty && me.apiId == contractor.apiId) return true;
  return me.phone.isNotEmpty && me.phone == contractor.phone;
}

/// [request] is the viewer's own project, where the row names its customer. A board's row never does (the API withholds the
/// customer), so there the bookmark stays until the page opens and asks the server.
bool viewerOwnsRequest(BuildContext context, AskedService request) {
  final UserModel? me = viewerOf(context);
  if (me == null) return false;
  return me.phone.isNotEmpty && request.customerPhone.isNotEmpty && me.phone == request.customerPhone;
}
