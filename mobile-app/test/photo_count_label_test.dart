// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The site's count words (main2, 6 Nov 2026), the same on the app's project card.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/project_card.dart';

void main() {
  test('one, two, three to ten, and above ten each read as Arabic counts them', () {
    expect(photoCountLabel(1), 'صورة واحدة');
    expect(photoCountLabel(2), 'صورتان');
    expect(photoCountLabel(3), '3 صور');
    expect(photoCountLabel(10), '10 صور');
    expect(photoCountLabel(11), '11 صورة');
  });
}
