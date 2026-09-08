// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';

import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';
import 'package:url_launcher/url_launcher.dart';

import 'styles/my_style.dart';

/// Hands [uri] to whichever app can open it, and tells the user when none can.
///
/// A bare `launchUrl` throws a `PlatformException` if nothing on the device
/// handles the scheme — WhatsApp not installed, a tablet with no dialer — and
/// most call sites neither awaited it nor caught it, so the button did nothing
/// at all and the user was left tapping it. The product page's "اتصال" and
/// "واتساب" buttons and the commission link were all in that state.
///
/// `canLaunchUrl` is deliberately *not* consulted first. On Android 11+ it
/// answers from the manifest's `<queries>` list, and a missing entry makes it
/// report false for an app that is installed — so asking it can only turn a
/// working link into a refusal. Attempting the launch and reporting the real
/// failure is the honest order. (The `<queries>` block is declared regardless,
/// because the plugin still needs it to resolve the intent.)
Future<bool> openExternalUri(
  BuildContext context,
  Uri uri, {
  required String failureMessage,
}) async {
  bool launched = false;
  try {
    launched = await launchUrl(uri, mode: LaunchMode.externalApplication);
  } catch (_) {
    launched = false;
  }
  if (!context.mounted) return launched;
  if (!launched) showAlertToast(failureMessage, context);
  return launched;
}

/// A `whatsapp://send` URI with the text safely percent-encoded.
///
/// The Arabic greeting was being interpolated into the URI raw. `Uri.parse`
/// keeps those bytes as-is, and any '#' or '&' a caller ever puts in a product
/// name would silently truncate the message — the '#' turning the rest into a
/// fragment WhatsApp never sees.
Uri whatsAppUri({required String phone, required String message}) {
  return Uri.parse(
    'whatsapp://send?phone=${Uri.encodeComponent(phone)}'
    '&text=${Uri.encodeComponent(message)}',
  );
}

/// A `whatsapp://send` URI with **no recipient**: WhatsApp opens on its own
/// contact picker with [message] ready to forward.
///
/// This is the app's share sheet. In this market a contractor is chosen the
/// way the rest of the household is consulted — the profile gets forwarded to
/// a family WhatsApp group — and WhatsApp is the one channel every user of
/// this app demonstrably has. A `share_plus` dependency would add the system
/// sheet for the sake of channels nobody here forwards to.
Uri whatsAppShareUri({required String message}) {
  return Uri.parse(
    'whatsapp://send?text=${Uri.encodeComponent(message)}',
  );
}

void adjustCursor(controller, setState) {
  if (controller.selection ==
      TextSelection.fromPosition(
          TextPosition(offset: controller.text.length - 1))) {
    controller.selection = TextSelection.fromPosition(
        TextPosition(offset: controller.text.length));
    setState;
  }
}

Future showAlertDialog({required context, required Widget content}) async {
  showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
            contentPadding: EdgeInsets.all(10.r),
            insetPadding:
                EdgeInsets.only(top: 30.h, bottom: 30, left: 20.w, right: 20.w),
            content: SingleChildScrollView(child: content),
            backgroundColor: MyStyles.c2,
          ));
}

void showSnackBar(txt, context) {
  ScaffoldMessenger.of(context).showSnackBar(
    SnackBar(
      content: Text(
        txt,
        style: MyStyles.textsmall,
        textDirection: TextDirection.rtl,
      ),
    ),
  );
}

void showAlertToast(String message, context) {
  showToast(message,
      duration: const Duration(seconds: 4),
      context: context,
      position: StyledToastPosition.top,
      backgroundColor: Colors.redAccent,
      toastHorizontalMargin: 20.w);
}

void showDoneToast(String message, context) {
  showToast(message,
      duration: const Duration(seconds: 4),
      context: context,
      position: StyledToastPosition.top,
      backgroundColor: Colors.green,
      toastHorizontalMargin: 20.w);
}
