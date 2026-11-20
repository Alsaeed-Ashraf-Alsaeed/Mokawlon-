// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../data/models/company_model.dart';
import '../../../data/nafath/nafath_gate.dart';
import '../../../logic/users_cubit/user_cubit.dart';
import 'nafath_notice.dart';
import 'nafath_verify_sheet.dart';

/// Why the Nafath sheet opened over a door: said on its first step ([NafathVerifySheet.why]).
const String kNafathFirstLine =
    'لا يمكن النشر أو التواصل مع أحد على المنصة قبل توثيق هويتك عبر النفاذ الوطني. يكفي التوثيق مرة واحدة، ونكمل بعده من حيث توقفت.';

/// Nobody publishes anything or contacts anyone without Nafath (the owner, 20 Nov 2026, first-hand: «no one can publish a
/// project or a good or contacting anyone without nafath verficatIon», and «so to publish a good or a project or to message
/// anyone you have to verify through nafath first»; asked whether property adverts and sponsored ads too: «1- yes anythng
/// should require nafath»). Asked FIRST at every door that publishes or contacts, before anything is written:
/// * a project, a good, a property advert or a sponsored ad sent, edited (an edit sends it back to review), reopened,
///   switched back on, taken back from sold or closed, or renewed;
/// * a chat opened (by an account, by an advert, by a hire), a message or a photo sent;
/// * a quote filed or filed again, a price answered (accepted, declined or countered), a site visit proposed or
///   confirmed, a quote accepted (the hire opens the chat), a contractor invited.
/// Never asked of what takes something down or turns something away: a close, a switch-off, a withdrawal, a quote turned
/// down, a visit declined.
///
/// The server refuses the same writes (migration 0498: `403 forbidden {reason: nafath_required}`, said by [apiMessage]);
/// this asks before the write, so the person verifies on the spot and the door goes on, with nothing they typed lost.
///
/// True when the door may go on: the account is verified, or the platform does not ask (the switch, `GET /config/nafath`),
/// or the sheet just verified it. False when the sheet was closed unverified: the door then does nothing, and its page
/// stays as it was.
///
/// The switch is read at each ask, and only for an account not verified ([NafathConfig.fetch], not the run's cached read):
/// a switch turned on while the app is open is met here, not at the server's refusal; and a read held across the run is a
/// future one ask can leave unsettled for every later one. A verified account reads nothing. A read that fails is off, as
/// everywhere ([NafathConfig.fetch]): the server's own refusal is then said in words ([apiMessage]).
///
/// No account in [context] (a guest): true, so the door's own sign-in question comes first.
Future<bool> requireNafath(BuildContext context) async {
  final UsersCubit? users = _usersOf(context);
  final UserModel? me = users?.currentUserModel;
  if (me == null || me.nafathVerified) return true;
  final NafathGate gate = await NafathConfig.fetch();
  if (!gate.requiredForPublishers) return true;
  if (!context.mounted) return false;
  final bool verified = await showNafathVerifySheet(context, gate: gate, why: kNafathFirstLine, onVerified: readMeAgain(context));
  // The next door is not asked again while the account is read again (the sheet's onVerified): the model the cubit holds
  // says so now, as the property form's own flag does ([_PropertyFormPageState._nafathDone]).
  if (verified) me.nafathVerified = true;
  return verified;
}

UsersCubit? _usersOf(BuildContext context) {
  try {
    return context.read<UsersCubit>();
  } catch (_) {
    return null;
  }
}
