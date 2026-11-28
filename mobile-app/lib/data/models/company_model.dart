// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'json_parsing.dart';
import 'ratings_summary_model.dart';
import 'verification.dart';
import '../../ui/widgets/notifications/arabic_relative_time.dart' show arabicCounted, arabicDayForms, arabicHourForms;

class UserModel {
  String name, location, date, serial,imageUrl,hourlyRate,aboutMe;
  String phone, stars;

  /// The API's identity for this account (54b): the uuid and the address a
  /// profile is fetched by (C2), where the Firestore document was keyed by the
  /// phone. '' on a document; never written back (`toJson` omits both).
  String apiId, slug;

  /// Whether this model was read whole from the public profile (C2's detail):
  /// its portfolio and published fields are what a customer sees. Only
  /// `contractorJsonFromApi(detail: true)` sets it. A directory card, and the
  /// account's own model from `/me` — which carries the phone but whose
  /// `projects` are always [] — are not the profile (rev22, API-ONLY W-1).
  /// Never written back.
  bool isPublicProfile;

  /// «N عمل منجز»: the served count, else the document's list.
  int get jobsDoneTotal => jobsDoneCount ?? jobsDone.length;
  List services=[];
  List jobsDone=[];

  /// The API publishes how many jobs were done, not the list (54c). The
  /// readers ask [jobsDoneTotal], which is this when the API answered and the
  /// list's length when a document did. Never written back.
  int? jobsDoneCount;

  /// How many past works the profile holds (C2's `portfolioTotal`); `projects` is only its first
  /// page (the server's PORTFOLIO_PREVIEW, 12). Null where nobody served it: a document, a card,
  /// `/me`. The readers ask [portfolioCount]. Never written back.
  int? portfolioTotal;

  /// «الأعمال السابقة (N)»: the served total, else the list in hand.
  int get portfolioCount => portfolioTotal ?? projects.length;

  /// The number the profile's واتساب opens (C2's `whatsapp`: the proved WhatsApp number, else the
  /// published phone); '' where nobody served it, and then the button uses [phone]. Never written back.
  String whatsapp;

  /// What واتساب dials: [whatsapp] when served, else [phone] (main2's parity sweep, rule 2).
  String get whatsappNumber => whatsapp.trim().isNotEmpty ? whatsapp.trim() : phone;
  List assessments=[];
  num? commulativeRating;
  bool wasCustomer;

  /// Whether this contractor is currently taking on work.
  ///
  /// A contractor whose yard is full still sat at the top of the directory,
  /// still got called, and still had to turn people away one phone call at a
  /// time — which costs them goodwill and costs the customer days. Saying so
  /// once is cheaper for everybody.
  ///
  /// **Defaults to `true`, and every account written before this field existed
  /// reads as available.** The opposite default would silently mark the entire
  /// existing contractor base as unavailable the moment this shipped.
  bool isAvailable;

  /// Where this contractor's identity check stands.
  ///
  /// **Read-only from the client's point of view.** No API write takes it:
  /// `PATCH /me` answers 400 to a field it does not write (me-routes.ts) — see
  /// [VerificationRequest] for why that asymmetry is the entire feature. It is
  /// carried on the model so the badge can be drawn; it is never sent back.
  ///
  /// Defaults to [VerificationStatus.unverified], which is what every existing
  /// account reads as.
  VerificationStatus verificationStatus;

  /// When verification was granted. Empty unless [verificationStatus] is
  /// [VerificationStatus.verified].
  String verifiedAt;

  /// Why the last decision went the way it did — shown to the contractor on
  /// their own profile so a rejection is actionable rather than a dead end.
  String verificationNote;

  /// Whether a badge should be drawn to other people.
  bool get isVerified => verificationStatus.isPublicBadge;

  /// Whether this account's identity was asserted through النفاذ الوطني الموحد.
  ///
  /// Distinct from [verificationStatus], which is our own moderators reading
  /// documents somebody uploaded. This one is the state's, and المادة الثامنة/٢
  /// asks for it specifically before a property advertisement may be published.
  ///
  /// **Server-owned, exactly like [verificationStatus].** No API write takes
  /// it: `PATCH /me` answers 400 to a field it does not write (me-routes.ts).
  /// Carried here so the badge, the banner and the dot
  /// can be drawn; never sent back in [toJson].
  ///
  /// The national ID itself is NOT here and never will be: `users/{phone}` is
  /// world-readable, so the number lives in `users/{phone}/private/identity`,
  /// which no client may read. What is public is that the state confirmed this
  /// person — not who they are.
  bool nafathVerified;

  /// When that assertion was made. Empty unless [nafathVerified].
  String nafathVerifiedAt;

  /// The account's FAL licence is verified and current (0484, `/me`'s `falVerified`): «فال» under the name on «حسابي»
  /// (the owner, 19 Nov 2026). The server's, like [nafathVerified]: never sent back in [toJson].
  bool falVerified;

  /// Whether the account shows an official seal under its name on «حسابي»: «نفاذ» or «فال». ONE getter for the two places that
  /// must agree, the header (`ProfileHeaderCard`) and the verification card's heading (`VerificationStatusCard`): an account that
  /// shows a seal is not headed «غير موثق» (the owner's path walk, item 50). REGA's mark is an advert's, never an account's.
  bool get showsOfficialMark => nafathVerified || falVerified;

  // ------------------------------------------------------ reputation, served
  //
  // All four are the server's: the review trigger keeps them on Postgres, and
  // no API write takes them (`PATCH /me` answers 400 to a field it does not
  // write). That asymmetry is the whole point: `ratingScore` is what the
  // directory is ordered by, so an account that could write it could rank itself.
  //
  // They were absent on every Firestore document until the migration's
  // aggregates phase ran, which is why each has a fallback to the legacy
  // array. See `REVIEWS_MIGRATION.md`.

  /// How many reviews this user has. `null` before the backfill.
  int? ratingCount;

  /// The ratings of all three kinds, projects, properties and goods, with their combination, as `GET /me` counts them (S-R; owner,
  /// 12 Nov 2026: every account has the three, and the card on its profile shows the combination). Null until the server serves
  /// them, and not the contractor's project rating above.
  RatingsSummary? ratings;

  /// THE CARD'S STARS (owner, 15 Nov 2026, first-hand: «use the starts on hte cards and this should be the over all rating which is
  /// the avrage of the three ratings types the goods the projects and hre properties»): the overall, the average of the kinds' own
  /// averages over the kinds that have a rating, with every rating it is made of, as the directory (C1) and the contractor page (C2)
  /// serve it in `overall` (0456). Null where the server sent none, a server from before it: the card then draws the project rating,
  /// as it did. Never [commulativeRating], which stays the PROJECT average the contractor page shows under «تقييم المشاريع».
  KindRating? overallRating;

  /// The directory's sort key. Never displayed; never written by a client.
  num? ratingScore;

  /// Per-criterion averages, keyed by `ReviewCriterion.name`.
  ///
  /// Served rather than computed on the client because the profile paginates
  /// its reviews: averaging the page in hand would silently report the newest
  /// fifteen as if they were all of them.
  Map<String, dynamic> criteriaAvg;

  /// How many reviews to show a count for, whichever shape they are in.
  ///
  /// Prefers the served count and falls back to the legacy array, so the number
  /// is right on both sides of the migration.
  int get reviewCount => ratingCount ?? assessments.length;

  // ------------------------------------------------------------ how fast
  //
  // How long this contractor takes to answer a published project, kept as a
  // running total rather than a list so reading it costs nothing: it is on the
  // user document every card and profile already loads.
  //
  // Speed is the strongest single predictor of who wins the job in this
  // category — Bark's own guidance is that most buyers go with the first
  // business that answers them — and it is the one thing a new contractor with
  // no reviews yet can actually compete on. It is also a fact about them the
  // customer currently has no way to find out before ringing round.
  //
  // Accrues going forward only. Both fields are absent on every existing
  // account, which reads as "not enough data" rather than as "slow" — see
  // [responseMinutes].

  /// How many published projects this contractor has quoted on.
  int quoteResponses;

  /// Their total time-to-quote across those projects, in minutes.
  num quoteResponseMinutes;

  /// Their average time to answer a project, or `null` until there is enough
  /// to say.
  ///
  /// Three is the floor. One fast answer is luck and two is a coincidence; a
  /// badge drawn off either would be a claim the app cannot stand behind, and
  /// this one is shown to customers choosing who to call.
  double? get responseMinutes {
    if (quoteResponses < 3 || quoteResponseMinutes <= 0) return null;
    return quoteResponseMinutes / quoteResponses;
  }

  /// "خلال ساعة", "خلال 3 ساعات", "خلال يومين" — or `null` when unknown.
  String? get responseLabel {
    final double? minutes = responseMinutes;
    if (minutes == null) return null;
    if (minutes < 90) return 'خلال ساعة';
    if (minutes < 60 * 24) return 'خلال ${arabicCounted((minutes / 60).round(), arabicHourForms)}';
    return 'خلال ${arabicCounted((minutes / (60 * 24)).round(), arabicDayForms)}';
  }

  /// Whether they answer inside a working day, which is the threshold worth
  /// drawing attention to.
  bool get respondsFast {
    final double? minutes = responseMinutes;
    return minutes != null && minutes <= 60 * 8;
  }
  List projects,comments,goods ;
  UserModel({
    required this.name,
    required this.location,
    required this.date,
    required this.serial,
    required this.services,
    required this.comments,
    required this.phone,
    this.apiId = '',
    this.slug = '',
    required this.stars,
    required this.wasCustomer,
    required this.jobsDone,
    this.jobsDoneCount,
    this.portfolioTotal,
    this.whatsapp = '',
    required this.assessments,
    required this.imageUrl,
    required this.hourlyRate,
    required this.goods,
    required this.projects,
    this.commulativeRating,
    this.aboutMe = '',
    this.isAvailable = true,
    this.ratingCount,
    this.ratings,
    this.overallRating,
    this.ratingScore,
    this.criteriaAvg = const <String, dynamic>{},
    this.quoteResponses = 0,
    this.quoteResponseMinutes = 0,
    this.verificationStatus = VerificationStatus.unverified,
    this.verifiedAt = '',
    this.verificationNote = '',
    this.nafathVerified = false,
    this.nafathVerifiedAt = '',
    this.falVerified = false,
    this.isPublicProfile = false,
  });

  Map<String, dynamic> toJson() {
    return {
      'name': name,
      'location': location,
      'date': date,
      'serial': serial,
      'services':services,
      'phone': phone,
      'stars': stars,
      'wasCustomer': wasCustomer,
       'jobsDone':jobsDone,
      'imageUrl':imageUrl,
      'hourlyRate':hourlyRate,
      'goods':goods,
      "aboutMe":aboutMe,
      'projects':projects,
      'isAvailable': isAvailable,
      'quoteResponses': quoteResponses,
      'quoteResponseMinutes': quoteResponseMinutes,
      // `verificationStatus`, `verifiedAt`, `verificationNote`,
      // `nafathVerified` and `nafathVerifiedAt` are deliberately absent. The
      // rules reject any client write that changes them, so including them
      // here would make every ordinary profile save fail the moment a
      // contractor was verified.
      //
      // `commulativeRating`, `ratingCount`, `ratingScore`, `criteriaAvg`,
      // `assessments` and `comments` are absent for the same reason, and one of
      // them is load-bearing rather than tidy: this map used to send
      // `commulativeRating: null` on every signup, and the create rule denies
      // an explicit null on a server-owned field. Emitting it would fail
      // account creation outright.

    };
  }

  factory UserModel.fromJson(Map e) {
    return UserModel(
      projects: asList(e['projects']),
      name: asString(e['name']),
      location: asString(e['location']),
      date: asString(e['date']),
      serial: asString(e['serial']),
      services: asList(e['services']),
      comments: asList(e['comments']),
      phone: asString(e['phone']),
      apiId: asString(e['apiId']),
      slug: asString(e['slug']),
      // Stored as a String but semantically numeric: tolerate documents that
      // hold a number here instead of text.
      stars: asString(e['stars']),
      wasCustomer: asBool(e['wasCustomer']),
      assessments: asList(e['assessments']),
      jobsDone: asList(e['jobsDone']),
      jobsDoneCount: e['jobsDoneCount'] is num ? (e['jobsDoneCount'] as num).toInt() : null,
      portfolioTotal: e['portfolioTotal'] is num ? (e['portfolioTotal'] as num).toInt() : null,
      whatsapp: asString(e['whatsapp']),
      imageUrl: asString(e['imageUrl']),
      hourlyRate: asString(e['hourlyRate']),
      goods: asList(e['goods']),
      aboutMe: asString(e['aboutMe']),
      // Documents written before the divide-by-zero guard can hold NaN, which
      // crashes RatingBar. Keep it non-null (the UI force-unwraps it whenever
      // `assessments` is non-empty) but make it a finite number.
      commulativeRating: asNullableNum(e['commulativeRating']),
      // Absent field => available. See [isAvailable].
      isAvailable: asBool(e['isAvailable'], fallback: true),
      // Absent until the migration's aggregates phase; both fall back.
      ratingCount: e['ratingCount'] == null
          ? null
          : asNum(e['ratingCount']).toInt(),
      ratings: RatingsSummary.tryParse(e['ratings']),
      // A block the server sent, as KindRating reads one (a count that is not whole, or an average outside 1-5, is no rating); none
      // sent, null, so the card can tell an older server from an unrated contractor.
      overallRating: e['overall'] is Map ? KindRating.parse(e['overall']) : null,
      ratingScore: asNullableNum(e['ratingScore']),
      criteriaAvg: e['criteriaAvg'] is Map
          ? Map<String, dynamic>.from(e['criteriaAvg'] as Map)
          : const <String, dynamic>{},
      quoteResponses: asNum(e['quoteResponses']).toInt(),
      quoteResponseMinutes: asNum(e['quoteResponseMinutes']),
      verificationStatus: verificationStatusFrom(e['verificationStatus']),
      verifiedAt: asString(e['verifiedAt']),
      verificationNote: asString(e['verificationNote']),
      // `== true`, NOT `asBool`. The lenient parse is right for a field a
      // human might have typed into the Firebase console; this one is the flag
      // that lets an account publish a regulated property advertisement, and
      // the API only ever sends it as a real boolean (me-routes.ts). Anything
      // else in that field is malformed, not a badge — which is exactly
      // how `firestore.rules` (`data.nafathVerified == true`) and the web half
      // (`raw === true`) read it.
      nafathVerified: e['nafathVerified'] == true,
      nafathVerifiedAt: asString(e['nafathVerifiedAt']),
      falVerified: e['falVerified'] == true,
      isPublicProfile: e['publicProfile'] == true,
    );
  }
}
