// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/services.dart';

/// The one way the app is drawn: upright. The owner, 15 Nov 2026, first-hand: «the app should be working vertical only as
/// now if the phone roated the app is rotattwd too and not good make it better the app should not rotate at all».
const List<DeviceOrientation> kAppOrientations = <DeviceOrientation>[DeviceOrientation.portraitUp];

/// Holds the app upright, whatever way the phone is turned.
///
/// Each platform already says so before any Dart runs, so nothing turns while the app starts: Android's only activity
/// (`android:screenOrientation="portrait"` in `AndroidManifest.xml`) and iOS's `Info.plist` (`UISupportedInterfaceOrientations`:
/// Portrait alone, on an iPhone-only target). This says it once more from Dart, for every screen the app opens after that.
/// `test/app_stays_upright_test.dart` holds all three.
Future<void> holdAppUpright() => SystemChrome.setPreferredOrientations(kAppOrientations);
