// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'company_model.dart';

/// One thing a contractor has not filled in yet, and why it costs them.
class ProfileGap {
  const ProfileGap({
    required this.label,
    required this.why,
    required this.weight,
  });

  final String label;

  /// What they lose by leaving it — stated as a consequence, not a nag.
  final String why;

  /// Share of the score, out of 100.
  final int weight;
}

/// How complete a contractor's profile is, and what to fix first.
///
/// This is not a vanity meter. The app now routes new projects to contractors
/// by trade, so **a contractor with no `services` is unreachable by the feature
/// that exists to bring them work** — they will never appear in a matched feed,
/// and they will never be notified about a project. That is invisible from
/// their side: the app simply stays quiet, and they conclude it does not work.
///
/// The weights say which gaps actually cost money, in order:
///
///  * trades decide whether the app can route work to them at all;
///  * a rate and a description decide whether a customer picks them over the
///    next card;
///  * a photo and portfolio are trust, which matters most when two contractors
///    are otherwise equal.
///
/// Pure and testable: no widgets, no I/O.
class ProfileCompleteness {
  const ProfileCompleteness({
    required this.percent,
    required this.gaps,
  });

  /// 0..100.
  final int percent;

  /// What is missing, most costly first. Empty when the profile is complete.
  final List<ProfileGap> gaps;

  bool get isComplete => gaps.isEmpty;

  /// The single thing worth fixing next, or `null`.
  ProfileGap? get topGap => gaps.isEmpty ? null : gaps.first;

  /// Whether the profile is weak enough to be worth interrupting them about.
  ///
  /// Deliberately not "anything under 100". A contractor who has filled in
  /// everything that earns them work and skipped the portfolio does not need a
  /// banner on their profile forever.
  bool get shouldPrompt => percent < 70;

  static bool _hasText(String value) => value.trim().isNotEmpty;

  /// Customers are scored as complete: none of this applies to them, and
  /// showing a customer a "your profile is 40% complete" banner would be
  /// pestering them to fill in fields that do nothing.
  factory ProfileCompleteness.of(UserModel user) {
    if (user.wasCustomer) {
      return const ProfileCompleteness(percent: 100, gaps: <ProfileGap>[]);
    }

    final List<ProfileGap> gaps = <ProfileGap>[];
    int score = 0;

    // 35 — the one that decides whether work can reach them at all.
    if (user.services.isNotEmpty) {
      score += 35;
    } else {
      gaps.add(const ProfileGap(
        label: 'أضف تخصصاتك',
        why: 'بدون تخصصات لن تصلك إشعارات المشاريع الجديدة ولن تظهر في نتائج '
            'العملاء',
        weight: 35,
      ));
    }

    // 20 — the first question a customer asks.
    if (_hasText(user.hourlyRate)) {
      score += 20;
    } else {
      gaps.add(const ProfileGap(
        label: 'حدد سعر ساعة العمل',
        why: 'العملاء يقارنون الأسعار قبل التواصل',
        weight: 20,
      ));
    }

    // 20 — what distinguishes two contractors in the same trade.
    if (_hasText(user.aboutMe)) {
      score += 20;
    } else {
      gaps.add(const ProfileGap(
        label: 'اكتب نبذة عنك',
        why: 'اشرح خبرتك ونوع الأعمال التي تنفذها',
        weight: 20,
      ));
    }

    // 15 — a card with a face gets opened more than one without.
    if (_hasText(user.imageUrl)) {
      score += 15;
    } else {
      gaps.add(const ProfileGap(
        label: 'أضف صورة لملفك',
        why: 'الملفات التي تحمل صورة تحظى بثقة أكبر',
        weight: 15,
      ));
    }

    // 10 — proof, which matters most when everything else is equal.
    if (user.projects.isNotEmpty) {
      score += 10;
    } else {
      gaps.add(const ProfileGap(
        label: 'أضف أعمالًا سابقة',
        why: 'صور أعمالك السابقة أقوى دليل على جودة تنفيذك',
        weight: 10,
      ));
    }

    // Most costly first, so `topGap` is always the one worth doing next.
    gaps.sort((ProfileGap a, ProfileGap b) => b.weight.compareTo(a.weight));

    return ProfileCompleteness(percent: score, gaps: gaps);
  }
}
