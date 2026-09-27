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

  test('A MILESTONE PAST THE QUOTE\'S OWN BOUNDS is named before anything is sent — its amount, its days — and a whole staged bid within them passes (rev, H5-1b-3a)', () {
    ProposedStage st({String title = 'الأساسات', num amount = 20000, int days = 10}) =>
        ProposedStage(id: 'p1', title: title, amount: amount, durationDays: days);
    // The sentences written out, not read from the function under test.
    expect(stageProblem(<ProposedStage>[st(title: '  ')]), 'اكتب اسمًا لكل مرحلة في عرضك');
    expect(stageProblem(<ProposedStage>[st(), st(amount: 150000000)]), 'اكتب مبلغًا صحيحًا لكل مرحلة', reason: 'one extra zero on one stage');
    expect(stageProblem(<ProposedStage>[st(days: 4000)]), 'اكتب مدة صحيحة بالأيام لكل مرحلة', reason: '4000 typed for 400');
    expect(stageProblem(<ProposedStage>[st(amount: 100000000, days: 3650)]), isNull, reason: 'the bounds themselves are allowed');
    expect(stageProblem(const <ProposedStage>[]), isNull, reason: 'a lump-sum bid has no milestones to check');
  });

  test('a milestone\'s name is bounded where the API and the column bound it', () {
    expect(ProposedStage.maxTitleLength, 120, reason: 'the API\'s schema and 0040\'s CHECK (title 1–120)');
  });
}
