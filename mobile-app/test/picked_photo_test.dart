// A photo in a form and in a draft (H4c-2): the address and, on the API, the upload id — and the
// draft shape that keeps a draft saved by the old Firebase build byte for byte what it was.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/photo_uploads.dart';

void main() {
  const String url = 'https://files.mokawlon.com/public/images/t2_01a0.webp';
  const String id = '01a0c1d2-0000-7000-8000-000000000009';

  test('a model\'s addresses become photos with no upload behind them', () {
    final List<PickedPhoto> photos = PickedPhoto.fromUrls(<String>[url, 'https://x/2.webp']);
    expect(photos.map((PickedPhoto p) => p.url), <String>[url, 'https://x/2.webp']);
    expect(photos.every((PickedPhoto p) => p.uploadId == null), isTrue);
    expect(PickedPhoto.fromUrls(null), isEmpty);
    expect(photos.urls, <String>[url, 'https://x/2.webp']);
  });

  test('the draft keeps the bare address when there is no upload — today\'s shape, unchanged — and a map when there is one', () {
    expect(const PickedPhoto(url: url).toDraft(), url);
    expect(const PickedPhoto(url: url, uploadId: id).toDraft(), <String, String>{'url': url, 'uploadId': id});
    expect(<PickedPhoto>[const PickedPhoto(url: url), const PickedPhoto(url: url, uploadId: id)].toDraft(),
        <Object>[url, <String, String>{'url': url, 'uploadId': id}]);
  });

  test('a draft reads back in either shape, in one list, cut to the form\'s ceiling — and anything that is not a photo is dropped, not thrown', () {
    final List<PickedPhoto> photos = PickedPhoto.listFromDraft(<Object?>[
      url,                                              // written by a build before ids were kept
      <String, String>{'url': 'https://x/2.webp', 'uploadId': id},
      <String, String>{'url': 'https://x/3.webp'},       // a map with no id is an address
      '',                                               // never a photo
      <String, Object>{'uploadId': id},                  // no address is nothing
      42,
      null,
      'https://x/4.webp',
    ], max: 3);
    expect(photos.map((PickedPhoto p) => p.url), <String>[url, 'https://x/2.webp', 'https://x/3.webp'],
        reason: 'three kept — the ceiling — in the draft\'s order, the junk skipped');
    expect(photos.map((PickedPhoto p) => p.uploadId), <String?>[null, id, null]);
    expect(PickedPhoto.listFromDraft('not a list', max: 6), isEmpty);
    expect(PickedPhoto.listFromDraft(null, max: 6), isEmpty);
  });

  test('a photo round-trips through the draft with its id intact', () {
    const PickedPhoto p = PickedPhoto(url: url, uploadId: id);
    final PickedPhoto back = PickedPhoto.fromDraft(p.toDraft())!;
    expect(<String?>[back.url, back.uploadId], <String?>[url, id]);
  });
}
