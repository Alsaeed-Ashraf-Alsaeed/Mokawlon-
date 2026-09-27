// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A staged quote's milestone ids (H5-1b-3): a new milestone takes an id no milestone on the list
// carries. The form minted «p<length+1>», which after a removal was an id still in use — one key
// twice, which the API refuses as a whole save (0303 `duplicate_stage`). The website's twin is
// `webapp/src/lib/stageIds.ts`, held to the same cases.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/quote_form.dart';

ProposedStage _s(String id) => ProposedStage(id: id, title: 'مرحلة');

void main() {
  test('A MILESTONE\'S ID comes after the largest p<n>, never the list\'s length — «p2» removed from p1, p2, p3 does not mint «p3» again', () {
    expect(nextStageId(<ProposedStage>[_s('p1'), _s('p3')]), 'p4');
    expect(nextStageId(const <ProposedStage>[]), 'p1');
    expect(nextStageId(<ProposedStage>[_s('p1'), _s('p2'), _s('p3')]), 'p4');
    // An id of another shape is not a number to count past, and cannot be the next one.
    expect(nextStageId(<ProposedStage>[_s('foundation'), _s('p2')]), 'p3');
  });

  test('a milestone\'s name is bounded where the API and the column bound it', () {
    expect(ProposedStage.maxTitleLength, 120, reason: 'the API\'s schema and 0040\'s CHECK (title 1–120)');
  });
}
