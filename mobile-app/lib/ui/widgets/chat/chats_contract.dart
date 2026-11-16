// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../styles/app_theme.dart';
import '../../../styles/my_style.dart';

// THE CONTRACT LINE (owner, 13 Nov 2026, first-hand: «add to the top of the chats that this is your contract with the user», «that
// chatting with the user is the contract», then «not in the chat . if should be in the main chats cards in the top it has to be
// this is the contract»), SAID ONCE, IN A DIALOG (the owner, 16 Nov 2026, first-hand: «in the chats the your chat is the contrat
// display it onece when the user opnes the chats for the first time in alert dialog and with a chek box don;t show again»). The
// card that stood above the conversations from 13 Nov is gone: this dialog replaces it. It opens over the chats page (the tab, or
// the page a notice pushes), never inside a room; at most once in a run of the app for an account; and never again on this device
// for that account once its box is ticked. Read cost: none, the words are fixed and the choice is kept on the device.

/// The owner's words.
const String chatsContractText = 'محادثتك مع المستخدم هي العقد بينكما';

/// The box that keeps the dialog away for good.
const String kChatsContractNever = 'لا تظهر مرة أخرى';

/// The dialog's one button: the word of the app's other once-tip («عقاراتي»'s first-deal tip).
const String kChatsContractOk = 'فهمت';

/// When the dialog is owed: the box, kept on the device for each account, and the run's own memory of having shown it.
class ChatsContractPrefs {
  const ChatsContractPrefs._();

  static String _neverKey(String account) => 'chatsContractOff|$account';

  /// The accounts shown the dialog in this run of the app. In memory, so it lasts exactly one run: a box left unticked owes the
  /// dialog again at the next one.
  static final Set<String> _shownThisRun = <String>{};

  /// Whether [account] (the signed-in account, as the chats page knows it) is owed the dialog now. The device's store is read
  /// before anything is shown, so a ticked box never lets it flash. A store that cannot be read owes it: one tap closes it, and it
  /// is owed at most once a run.
  static Future<bool> owed(String account) async {
    if (account.isEmpty || _shownThisRun.contains(account)) return false;
    bool never = false;
    try {
      never = (await SharedPreferences.getInstance()).getBool(_neverKey(account)) ?? false;
    } catch (e) {
      debugPrint('ChatsContractPrefs: unreadable, showing the dialog: $e');
    }
    return !never && !_shownThisRun.contains(account);
  }

  /// Taken as the dialog opens, by whichever chats page opens it first: false when one already has, this run.
  static bool claim(String account) => _shownThisRun.add(account);

  /// The box ticked: never again on this device for [account]. A store that cannot be written forgets the tick, and the dialog is
  /// owed again at the next run, as if the box had been left alone.
  static Future<void> neverAgain(String account) async {
    _shownThisRun.add(account);
    try {
      await (await SharedPreferences.getInstance()).setBool(_neverKey(account), true);
    } catch (e) {
      debugPrint('ChatsContractPrefs: could not keep the box: $e');
    }
  }

  /// For tests: a new run of the app. The run's memory is forgotten; the device's store is the test's own mock.
  @visibleForTesting
  static void newRunForTesting() => _shownThisRun.clear();

  /// For tests about something else on the chats page: the dialog already shown to [account] in this run, so none opens.
  @visibleForTesting
  static void shownForTesting(String account) => _shownThisRun.add(account);
}

/// Opens [ChatsContractDialog] over the chats page at [context] when [account] is owed it and the page is still on screen after
/// the frame ([onScreen]: nothing above it, its tab the one shown). When it is not, nothing opens and nothing is taken: the page
/// asks again the next time it is shown. However the dialog closes (its button, a tap beside it, the back key), the box is read
/// as it was left.
Future<void> askChatsContract(BuildContext context, {required String account, required bool Function() onScreen}) async {
  if (!await ChatsContractPrefs.owed(account)) return;
  // After the frame that draws the page: what is above it is known then, and a route is never pushed from inside a build.
  await SchedulerBinding.instance.endOfFrame;
  if (!context.mounted || !onScreen() || !ChatsContractPrefs.claim(account)) return;
  bool never = false;
  await showDialog<void>(
    context: context,
    builder: (BuildContext _) => ChatsContractDialog(onNever: (bool on) => never = on),
  );
  if (never) await ChatsContractPrefs.neverAgain(account);
}

/// The dialog: the signed paper, the owner's words, the box, and «فهمت».
class ChatsContractDialog extends StatefulWidget {
  const ChatsContractDialog({super.key, required this.onNever});

  /// Told each time the box is ticked or unticked.
  final ValueChanged<bool> onNever;

  @override
  State<ChatsContractDialog> createState() => _ChatsContractDialogState();
}

class _ChatsContractDialogState extends State<ChatsContractDialog> {
  bool _never = false;

  void _setNever(bool on) {
    setState(() => _never = on);
    widget.onNever(on);
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      key: const ValueKey<String>('chatsContractDialog'),
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20.r)),
      // At a large text size the words and the box scroll inside the dialog rather than past the screen's edge.
      scrollable: true,
      // A signed paper: the conversation is the agreement.
      icon: Icon(Icons.history_edu_outlined, size: 34.r, color: AppTheme.accent),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text(
            chatsContractText,
            textAlign: TextAlign.center,
            style: AppTheme.title.copyWith(fontSize: 15.r, height: 1.55),
          ),
          SizedBox(height: 12.h),
          // The box and its words, one control: a tap on either ticks it, and a screen reader says them together.
          MergeSemantics(
            child: InkWell(
              key: const ValueKey<String>('chatsContractNever'),
              borderRadius: BorderRadius.circular(8.r),
              onTap: () => _setNever(!_never),
              child: Row(
                children: <Widget>[
                  Checkbox(
                    value: _never,
                    activeColor: AppTheme.accent,
                    onChanged: (bool? on) => _setNever(on ?? false),
                  ),
                  Expanded(
                    child: Text(kChatsContractNever, style: AppTheme.caption.copyWith(fontSize: 13.r)),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
      actions: <Widget>[
        SizedBox(
          width: double.infinity,
          child: ElevatedButton(
            key: const ValueKey<String>('chatsContractOk'),
            style: ElevatedButton.styleFrom(
              backgroundColor: MyStyles.c2,
              foregroundColor: Colors.white,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
            ),
            onPressed: () => Navigator.of(context).pop(),
            child: Text(kChatsContractOk, style: MyStyles.textsmall.copyWith(fontSize: 13.r)),
          ),
        ),
      ],
    );
  }
}
