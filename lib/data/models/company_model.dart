import 'json_parsing.dart';
import 'verification.dart';

class UserModel {
  String name, location, date, serial,imageUrl,hourlyRate,aboutMe;
  String phone, stars;
  List services=[];
  List jobsDone=[];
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
  /// **Read-only from the client's point of view.** `firestore.rules` refuses
  /// any write from a client SDK that would change it — see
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
  List projects,comments,goods ;
  UserModel({
    required this.name,
    required this.location,
    required this.date,
    required this.serial,
    required this.services,
    required this.comments,
    required this.phone,
    required this.stars,
    required this.wasCustomer,
    required this.jobsDone,
    required this.assessments,
    required this.imageUrl,
    required this.hourlyRate,
    required this.goods,
    required this.projects,
    this.commulativeRating,
    this.aboutMe = '',
    this.isAvailable = true,
    this.verificationStatus = VerificationStatus.unverified,
    this.verifiedAt = '',
    this.verificationNote = '',
  });

  Map<String, dynamic> toJson() {
    return {
      'name': name,
      'location': location,
      'date': date,
      'serial': serial,
      'services':services,
      'comments': comments,
      'phone': phone,
      'stars': stars,
      'wasCustomer': wasCustomer,
       'jobsDone':jobsDone,
      'assessments':assessments,
      'imageUrl':imageUrl,
      'hourlyRate':hourlyRate,
      'goods':goods,
      "aboutMe":aboutMe,
      'projects':projects,
      'commulativeRating':commulativeRating,
      'isAvailable': isAvailable,
      // `verificationStatus`, `verifiedAt` and `verificationNote` are
      // deliberately absent. The rules reject any client write that changes
      // them, so including them here would make every ordinary profile save
      // fail the moment a contractor was verified.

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
      // Stored as a String but semantically numeric: tolerate documents that
      // hold a number here instead of text.
      stars: asString(e['stars']),
      wasCustomer: asBool(e['wasCustomer']),
      assessments: asList(e['assessments']),
      jobsDone: asList(e['jobsDone']),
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
      verificationStatus: verificationStatusFrom(e['verificationStatus']),
      verifiedAt: asString(e['verifiedAt']),
      verificationNote: asString(e['verificationNote']),
    );
  }
}
