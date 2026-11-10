// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 10 Nov 2026: "the next arrow in the stepper in the properties addition should look to left".
// The Material arrows mirror with the text direction (`matchTextDirection`), so in this right-to-left app
// `Icons.arrow_back` is drawn «→» and `Icons.arrow_forward` «←»: «التالي» must carry the forward one. The three
// publish forms (property, project, marketplace) share the stepper's shape and had the same arrow.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  // Each form's last step has its own glyph; the arrow is the other arm of the same conditional.
  const Map<String, String> forms = <String, String>{
    'lib/ui/pages/property_form_page.dart': 'icon: last ? Icons.fact_check_outlined : Icons.arrow_forward,',
    'lib/ui/pages/request_form_page.dart': 'icon: last ? Icons.send_outlined : Icons.arrow_forward,',
    'lib/ui/pages/listing_form_page.dart': 'icon: last ? Icons.fact_check_outlined : Icons.arrow_forward,',
  };

  test('THE PREMISE: the Material arrows mirror with the text direction, so «forward» points left in Arabic', () {
    expect(Icons.arrow_forward.matchTextDirection, isTrue);
    expect(Icons.arrow_back.matchTextDirection, isTrue);
  });

  forms.forEach((String path, String line) {
    test('«التالي» CARRIES THE FORWARD ARROW in $path, and the back arrow is gone from it', () {
      // Code only: a line commented out must not satisfy a check that it is there.
      final String code = File(path).readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');
      expect(code, contains(line));
      expect(code, isNot(contains('Icons.arrow_back')));
    });
  });
}
