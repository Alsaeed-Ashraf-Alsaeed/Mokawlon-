// The picker carries the upload id (H4c-2): what the caller's uploader answers is what the form
// gets, one photo at a time, with the address alone from a store that has no id, and a failed
// upload counted rather than swallowed.
import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/ui/widgets/request/site_photos.dart';

const String _id = '01a0c1d2-0000-7000-8000-00000000000';

Widget _host(Widget child) => ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (_, __) => MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: child)),
      ),
    );

/// Frames driven by hand, not `pumpAndSettle`: a thumbnail's image load keeps scheduling frames
/// in a test (the request fails and the widget keeps trying), so "settled" never comes, while the
/// uploads themselves complete in a handful of pumps.
Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 12; i++) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}

void main() {
  late Directory dir;
  setUp(() => dir = Directory.systemTemp.createTempSync('site_photo_picker_test'));
  tearDown(() => dir.deleteSync(recursive: true));

  List<XFile> files(int n) => <XFile>[
        for (int i = 0; i < n; i++) XFile((File('${dir.path}/p$i.jpg')..writeAsBytesSync(<int>[0xFF, 0xD8, i])).path),
      ];

  testWidgets('each picked file goes through the caller\'s uploader, and the form receives the id beside the address, one photo at a time', (WidgetTester tester) async {
    final List<List<PickedPhoto>> seen = <List<PickedPhoto>>[];
    final List<String> uploaded = <String>[];
    int n = 0;
    await tester.pumpWidget(_host(StatefulBuilder(
      builder: (BuildContext context, StateSetter setState) => SitePhotoPicker(
        photos: seen.isEmpty ? const <PickedPhoto>[] : seen.last,
        pickFiles: () async => files(2),
        upload: (File f) async {
          uploaded.add(f.path.split('/').last);
          n++;
          return PickedPhoto(url: 'https://files.mokawlon.com/public/images/t2_$n.webp', uploadId: '$_id$n');
        },
        onChanged: (List<PickedPhoto> next) => setState(() => seen.add(next)),
      ),
    )));
    await tester.tap(find.text('أضف صورة'));
    await _settle(tester);

    expect(uploaded, <String>['p0.jpg', 'p1.jpg'], reason: 'the files went to the uploader in the order picked');
    expect(seen.length, 2, reason: 'reported after each upload, not once at the end');
    expect(seen.last.map((PickedPhoto p) => p.uploadId), <String?>['${_id}1', '${_id}2']);
    expect(seen.last.map((PickedPhoto p) => p.url).every((String u) => u.contains('/public/images/')), isTrue);
  });

  testWidgets('a store that answers the address alone hands the form a photo with no id', (WidgetTester tester) async {
    List<PickedPhoto> got = const <PickedPhoto>[];
    await tester.pumpWidget(_host(SitePhotoPicker(
      photos: const <PickedPhoto>[],
      pickFiles: () async => files(1),
      upload: (File f) async => const PickedPhoto(url: 'https://firebasestorage.test/o/images%2Fx.webp'),
      onChanged: (List<PickedPhoto> next) => got = next,
    )));
    await tester.tap(find.text('أضف صورة'));
    await _settle(tester);
    expect(got.length, 1);
    expect(got.single.uploadId, isNull);
  });

  testWidgets('a photo the uploader refuses is counted, not swallowed, and the ones that landed stay', (WidgetTester tester) async {
    List<PickedPhoto> got = const <PickedPhoto>[];
    int n = 0;
    await tester.pumpWidget(_host(SitePhotoPicker(
      photos: const <PickedPhoto>[],
      pickFiles: () async => files(3),
      upload: (File f) async {
        n++;
        if (n == 2) throw Exception('unsupported_type');
        return PickedPhoto(url: 'https://x/$n.webp', uploadId: '$_id$n');
      },
      onChanged: (List<PickedPhoto> next) => got = next,
    )));
    await tester.tap(find.text('أضف صورة'));
    await _settle(tester);
    expect(got.map((PickedPhoto p) => p.uploadId), <String?>['${_id}1', '${_id}3']);
    expect(find.text('تعذر رفع 1 من الصور'), findsOneWidget);
  });

  testWidgets('the ceiling holds: past it the picker trims what it takes and says so', (WidgetTester tester) async {
    List<PickedPhoto> got = const <PickedPhoto>[];
    await tester.pumpWidget(_host(SitePhotoPicker(
      photos: const <PickedPhoto>[PickedPhoto.fromUrl('https://x/have.webp')],
      maxImages: 2,
      pickFiles: () async => files(3),
      upload: (File f) async => PickedPhoto(url: 'https://x/${f.path.split('/').last}', uploadId: _id),
      onChanged: (List<PickedPhoto> next) => got = next,
    )));
    await tester.tap(find.text('أضف صورة'));
    await _settle(tester);
    expect(got.length, 2, reason: 'one held, room for one more, three picked');
    expect(find.textContaining('كحد أقصى'), findsOneWidget);
  });

  testWidgets('THE FORM IS TOLD how many photos are still uploading, and each photo is in its list BEFORE the count drops '
      '(the owner, 18 Nov 2026: a project posted mid-upload went out with none)', (WidgetTester tester) async {
    final List<String> events = <String>[];
    List<PickedPhoto> photos = const <PickedPhoto>[];
    int n = 0;
    await tester.pumpWidget(_host(StatefulBuilder(
      builder: (BuildContext context, StateSetter setState) => SitePhotoPicker(
        photos: photos,
        pickFiles: () async => files(2),
        upload: (File f) async {
          n++;
          return PickedPhoto(url: 'https://files.mokawlon.com/public/images/t2_$n.webp', uploadId: '$_id$n');
        },
        onChanged: (List<PickedPhoto> next) => setState(() {
          photos = next;
          events.add('photos ${next.length}');
        }),
        onUploadingChanged: (int left) => events.add('uploading $left'),
      ),
    )));
    await tester.tap(find.text('أضف صورة'));
    await _settle(tester);
    expect(events, <String>['uploading 2', 'photos 1', 'uploading 1', 'photos 2', 'uploading 0']);
  });

  testWidgets('a FAILED upload still brings the count down to none, so the form is never held for ever', (WidgetTester tester) async {
    final List<int> counts = <int>[];
    await tester.pumpWidget(_host(SitePhotoPicker(
      photos: const <PickedPhoto>[],
      pickFiles: () async => files(1),
      upload: (File f) async => throw Exception('offline'),
      onChanged: (_) {},
      onUploadingChanged: counts.add,
    )));
    await tester.tap(find.text('أضف صورة'));
    await _settle(tester);
    expect(counts, <int>[1, 0]);
  });
  testWidgets('A PICKER ON A STEP THE CUSTOMER LEAVES mid-upload stays alive until its photo lands: the photo reaches '
      'the form, the count comes down, and only then is the step let go (18 Nov 2026: «السابق» on the project form '
      'disposed the step, dropped the photo and held the form for good)', (WidgetTester tester) async {
    final List<String> events = <String>[];
    List<PickedPhoto> photos = const <PickedPhoto>[];
    final Completer<PickedPhoto> held = Completer<PickedPhoto>();
    final PageController pager = PageController();
    addTearDown(pager.dispose);
    await tester.pumpWidget(_host(StatefulBuilder(
      builder: (BuildContext context, StateSetter setState) => PageView(
        controller: pager,
        physics: const NeverScrollableScrollPhysics(),
        children: <Widget>[
          ListView(children: <Widget>[
            SitePhotoPicker(
              photos: photos,
              pickFiles: () async => files(1),
              upload: (File f) => held.future,
              onChanged: (List<PickedPhoto> next) => setState(() {
                photos = next;
                events.add('photos ${next.length}');
              }),
              onUploadingChanged: (int left) => events.add('uploading $left'),
            ),
          ]),
          const Center(child: Text('الخطوة التالية')),
        ],
      ),
    )));
    await tester.tap(find.text('أضف صورة'));
    await _settle(tester);
    expect(events, <String>['uploading 1']);

    pager.jumpToPage(1);
    await _settle(tester);
    expect(find.text('الخطوة التالية'), findsOneWidget, reason: 'the customer is on the next step');
    expect(find.byType(SitePhotoPicker, skipOffstage: false), findsOneWidget, reason: 'the step with the upload was let go');

    held.complete(const PickedPhoto(url: 'https://files.mokawlon.com/public/images/t2_1.webp', uploadId: '${_id}1'));
    await _settle(tester);
    expect(events, <String>['uploading 1', 'photos 1', 'uploading 0'], reason: 'the photo dropped, or the count left up');
    expect(find.byType(SitePhotoPicker, skipOffstage: false), findsNothing, reason: 'kept alive after its last upload ended');
  });

  testWidgets('A PICKER ITS FORM REMOVES mid-upload says «0» once, after that frame, and nothing when the upload lands: '
      'its form is never held by a picker that is gone (a «مطلوب» post has no photos)', (WidgetTester tester) async {
    final List<String> events = <String>[];
    final Completer<PickedPhoto> held = Completer<PickedPhoto>();
    bool shown = true;
    late StateSetter host;
    await tester.pumpWidget(_host(StatefulBuilder(
      builder: (BuildContext context, StateSetter setState) {
        host = setState;
        return shown
            ? SitePhotoPicker(
                photos: const <PickedPhoto>[],
                pickFiles: () async => files(1),
                upload: (File f) => held.future,
                onChanged: (List<PickedPhoto> next) => events.add('photos ${next.length}'),
                // As a form's does: its own setState, which is refused while the tree is being finalised.
                onUploadingChanged: (int left) => host(() => events.add('uploading $left')),
              )
            : const Text('لا صور');
      },
    )));
    await tester.tap(find.text('أضف صورة'));
    await _settle(tester);
    expect(events, <String>['uploading 1']);

    host(() => shown = false);
    await _settle(tester);
    expect(events, <String>['uploading 1', 'uploading 0'], reason: 'its form left waiting for a picker that is gone');
    held.complete(const PickedPhoto(url: 'https://files.mokawlon.com/public/images/t2_1.webp', uploadId: '${_id}1'));
    await _settle(tester);
    expect(events, <String>['uploading 1', 'uploading 0'], reason: 'a removed picker still reported');
    expect(tester.takeException(), isNull);
  });
}
