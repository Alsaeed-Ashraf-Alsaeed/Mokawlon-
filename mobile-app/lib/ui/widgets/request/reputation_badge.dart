// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

import '../../../data/models/company_model.dart';
import '../../../data/models/ratings_summary_model.dart';
import '../notifications/arabic_relative_time.dart' show arabicCounted;

/// A user's rating, wherever it needs to appear outside their own profile.
///
/// Reads the same two fields, with the same tolerance, as [ContractorCard]:
/// `stars` is free text on legacy documents and `commulativeRating` may be
/// missing entirely, so both are parsed defensively and an unrated user is
/// **labelled** rather than shown as 0.0. A contractor deciding whether to
/// quote needs "لا يوجد تقييم" and "١.٢" to look different — they mean opposite
/// things.
double? ratingOf(UserModel user) {
  final num? cumulative = user.commulativeRating;
  if (cumulative != null && cumulative > 0) {
    return cumulative.toDouble().clamp(0, 5).toDouble();
  }
  final double? parsed = double.tryParse(user.stars.trim());
  if (parsed != null && parsed > 0) return parsed.clamp(0, 5).toDouble();
  return null;
}

/// How many ratings a user has actually received.
int ratingCountOf(UserModel user) => user.assessments.length;

/// «تقييم واحد», «تقييمان», «5 تقييمات», «12 تقييمًا»: [arabicCounted]'s forms for a count of ratings.
const List<String> kRatingCountForms = <String>['تقييم واحد', 'تقييمان', 'تقييمات', 'تقييمًا'];

/// The stars a contractor's CARD draws (the directory, «الأفضل تقييماً», the home strip, saved contractors), and what they are.
class CardStars {
  const CardStars({required this.rating, required this.count, required this.overall});

  /// One to five; null when there is no rating yet, which the card labels «جديد», never 0.0.
  final double? rating;

  /// How many ratings [rating] is made of; drawn only when [overall].
  final int count;

  /// True for the OVERALL (the server's `overall`, 0456); false only where the server sent none, and then [rating] is the
  /// project rating the card drew before, with no count.
  final bool overall;
}

/// The owner, 15 Nov 2026, first-hand: «use the starts on hte cards and this should be the over all rating which is the avrage of
/// the three ratings types the goods the projects and hre properties». So the card's stars are the overall the server serves on the
/// card ([UserModel.overallRating]) with every rating it is made of. A server that serves none leaves the card as it was: the
/// project rating, no count, under the words that say so.
CardStars cardStarsOf(UserModel user) {
  final KindRating? overall = user.overallRating;
  if (overall != null) {
    return CardStars(rating: overall.count > 0 ? overall.avg : null, count: overall.count, overall: true);
  }
  return CardStars(rating: ratingOf(user), count: 0, overall: false);
}

/// The line a shared contractor carries about their stars: the card's, in words. «التقييم: 4.8 من 5، 12 تقييمًا» for the overall
/// with every rating it is made of; «التقييم: 4.6 من 5» for the project rating where the server served no overall, as the share
/// said before; null when there is no rating to say.
String? cardStarsShareLine(UserModel user) {
  final CardStars stars = cardStarsOf(user);
  final double? rating = stars.rating;
  if (rating == null || rating <= 0) return null;
  final String number = rating.clamp(0, 5).toStringAsFixed(1);
  return stars.overall
      ? 'التقييم: $number من 5، ${arabicCounted(stars.count, kRatingCountForms)}'
      : 'التقييم: $number من 5';
}
