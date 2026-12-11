// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show TextInputFormatter;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data.dart';
import '../../data/api/api_messages.dart';
import '../../data/api/photo_uploads.dart';
import '../../data/models/company_model.dart';
import '../../data/models/sponsored_ad_model.dart';
import '../../logic/moderation/content_filter.dart';
import '../../logic/session/signed_in.dart';
import '../../logic/sponsored_cubit/sponsored_cubit.dart';
import '../../logic/sponsored_cubit/sponsored_states.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/latin_digits_formatter.dart';
import '../widgets/place_picker.dart';
import '../widgets/custom_textformfield.dart';
import '../widgets/home/profile_section.dart';
import '../widgets/home/remote_image.dart';
import '../widgets/request/site_photos.dart';
import '../widgets/request/trade_picker.dart';
import '../widgets/sponsored/sponsored_card.dart';
import '../widgets/nafath/nafath_guard.dart';

/// Field ceilings, mirroring the API's (ad-routes.ts).
///
/// Every one of these is enforced twice — here, where it stops somebody typing
/// past it, and by the API, where it stops anybody who is not using this
/// screen. The two numbers must not drift: a form that accepts more than the
/// API does produces a publish that fails at the last step with nothing useful
/// to say.
class _Limits {
  _Limits._();

  /// The card lays out two lines and no more.
  static const int title = 80;

  /// Long enough for a real pitch, short enough that a detail page is still a
  /// page rather than an article.
  static const int details = 1500;

  /// "٥٠٠٠ ريال قابل للتفاوض" and no longer. See [SponsoredAd.price] for why
  /// this is text at all.
  static const int price = 40;


  // There is deliberately no `location` entry. The city is chosen from
  // `AllCities` through [CityField], never typed, so there is no keystroke here
  // for a limit to stop — the rules still cap the field, because they have to
  // hold against a caller that is not this screen.

  /// Three, where a project request gets five.
  ///
  /// A request names every trade the *job* needs and is matched against
  /// contractors on all of them. An ad names what it is about, and one that
  /// claims five trades is an ad that claims to be about everything — which is
  /// what makes a sponsored strip stop being worth reading.
  static const int trades = 3;
}

/// Publishing — or re-publishing — one sponsored announcement.
///
/// A full page rather than the bottom sheet the other composers use. Those ask
/// for two or three fields; this asks for seven plus photos, and a sheet that
/// tall is one the keyboard fights with the whole way down.
///
/// ## What happens on submit
///
/// The ad is written at [SponsoredAdStatus.pending] and **is not visible to
/// anybody but its author and the admins** until an admin lets it through. That
/// is stated on the screen before the button is pressed, not discovered
/// afterwards: an author who expects their ad to appear immediately and finds
/// nothing will publish it three more times.
///
/// ## Editing
///
/// Passing [existing] re-opens the form on an ad that already exists, which is
/// what the reject flow needs — a refusal carries a reason, and a reason is only
/// worth writing if there is a way to act on it. Saving an edit sends the ad
/// back to review — or, where nothing changed, keeps it as it was (R22-W13-1).
class SponsoredAdFormPage extends StatefulWidget {
  const SponsoredAdFormPage({
    super.key,
    required this.user,
    required this.cubit,
    this.existing,
  });

  /// The publishing account. Its name and photo are copied onto the ad so the
  /// card can draw an author without a second read.
  final UserModel user;

  /// Needed only by [SitePhotoPicker], which uploads through it.
  final UsersCubit cubit;

  /// The ad being edited, or `null` when composing a new one.
  final SponsoredAd? existing;

  @override
  State<SponsoredAdFormPage> createState() => _SponsoredAdFormPageState();
}

class _SponsoredAdFormPageState extends State<SponsoredAdFormPage> {
  late final TextEditingController _title;
  late final TextEditingController _details;
  late final TextEditingController _price;
  late final TextEditingController _contact;

  late SponsoredAdKind _kind;
  late List<String> _trades;
  late List<PickedPhoto> _images;
  late String _location;

  bool _busy = false;
  String? _error;

  /// Photos still uploading ([SitePhotoPicker.onUploadingChanged]): the send waits for them, as the project form's
  /// does — a photo joins [_images] only once its upload is done.
  int _uploading = 0;
  bool get _photosUploading => _uploading > 0;

  void _uploadingNow(int n) {
    if (!mounted) return;
    setState(() {
      _uploading = n;
      if (!_photosUploading && _error == SponsoredAdFormPageWait.text) _error = null;
    });
  }

  /// The form is one long list: its banner is the top row and «إرسال للمراجعة» the last.
  final ScrollController _scroll = ScrollController();

  /// A send refused says why in the banner at the top, and the list is brought back up to it: said off screen, under
  /// the customer's thumb at the foot of the form, the tap read as nothing happening.
  void _say(String error) {
    setState(() => _error = error);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && _scroll.hasClients) {
        unawaited(_scroll.animateTo(0, duration: const Duration(milliseconds: 250), curve: Curves.easeOut));
      }
    });
  }

  bool get _isEditing => widget.existing != null;

  @override
  void initState() {
    super.initState();
    final SponsoredAd? existing = widget.existing;
    _title = TextEditingController(text: existing?.title ?? '');
    _details = TextEditingController(text: existing?.details ?? '');
    _price = TextEditingController(text: existing?.price ?? '');
    // No field asks for it any more (owner, 10 Nov 2026: contact is through the app only): a new advert
    // carries none, and an edit re-sends the stored one.
    _contact = TextEditingController(text: existing?.contactPhone ?? '');
    _kind = existing?.kind ?? SponsoredAdKind.offering;
    // A trade the app no longer offers («عامل», legal issue 19) is left out: the server refuses it (`trade_retired`).
    _trades = <String>[...?existing?.services.where((String t) => !isRetiredTrade(t))];
    _images = PickedPhoto.paired(existing?.images, existing?.uploadIds);
    // Falls back to the account's own city, which is right far more often than
    // it is wrong and saves the commonest ad a trip through the picker.
    _location = existing?.location ?? widget.user.location;

    // The live preview at the bottom of the form redraws as the author types,
    // so what they read on the mock card is always what they have written.
    _title.addListener(_redrawPreview);
    _price.addListener(_redrawPreview);
    _details.addListener(_redrawPreview);
  }

  void _redrawPreview() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _title.dispose();
    _details.dispose();
    _price.dispose();
    _contact.dispose();
    _scroll.dispose();
    super.dispose();
  }

  // ---------------------------------------------------------------- validation

  /// The first thing wrong with the form, or `null` when it may be submitted.
  ///
  /// Returns one message rather than annotating every field: an ad is one post
  /// from the author's point of view, which is the same reasoning
  /// [ContentFilter.rejectionReasonForAll] is built on.
  String? _validate() {
    final String title = _title.text.trim();
    final String details = _details.text.trim();

    if (title.length < 5) return 'اكتب عنوانًا واضحًا للإعلان';
    if (details.length < 20) {
      return 'اكتب تفاصيل الإعلان — 20 حرفًا على الأقل';
    }

    // Same gate every other public field in the app passes through, and for the
    // same Guideline 1.2 reason. Checked before the write, never after.
    final String? obscene = ContentFilter.rejectionReasonForAll(<String?>[
      title,
      details,
      _price.text,
    ]);
    if (obscene != null) return obscene;

    // The city was never validated — the picker was the only constraint, so a
    // value that reached this state published an ad filed under something no
    // filter returns. Empty stays legal on purpose: `SponsoredAd.location`
    // documents it as "not tied to one city", which is honest for a supplier
    // who delivers Kingdom-wide. What is refused is a *set* city that is not a
    // real place — the 'الكل' sentinel above all, which the prefill below can
    // inherit from an account that holds it.
    final String city = _location.trim();
    if (city.isNotEmpty && !AllCities.isPlace(city)) {
      return 'برجاء اختيار المدينة من القائمة';
    }

    return null;
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    // A photo joins the list only once its upload is done, so a send now would go without it.
    if (_photosUploading) {
      _say(SponsoredAdFormPageWait.text);
      return;
    }
    final String? problem = _validate();
    if (problem != null) {
      _say(problem);
      return;
    }

    // The session, not `widget.user.phone`: the bearer decides who publishes,
    // the write sends no `publisherPhone`, and this is the account the tokens
    // name ([SignedIn.phone]).
    final String uid = SignedIn.phone;
    if (uid.isEmpty) {
      // Publishing without a session cannot succeed, so say so here rather than
      // letting it fail at the write with a permission error.
      _say('انتهت جلسة الدخول. سجّل الدخول مرة أخرى لنشر إعلانك');
      return;
    }

    // Nafath before the write (0498; the owner, 20 Nov 2026, of sponsored ads: «1- yes anythng should require nafath»): a
    // new ad and an edit alike (an edit sends it back to review), the sheet over the form, which goes on once verified.
    if (!await requireNafath(context) || !mounted) return;

    setState(() {
      _busy = true;
      _error = null;
    });

    final SponsoredCubit cubit = context.read<SponsoredCubit>();
    final SponsoredAd? existing = widget.existing;
    final DateTime now = DateTime.now();

    final SponsoredAd ad = SponsoredAd(
      // An edit keeps the document it is editing; a new ad has no id until the
      // server assigns one.
      id: existing?.id ?? '',
      title: _title.text.trim(),
      details: _details.text.trim(),
      kind: _kind,
      publisherPhone: uid,
      publisherName: widget.user.name,
      // No picture is published with an advert (the API reads and writes none, pathwalk item 37): the card says the name and the person icon.
      publisherImageUrl: '',
      contactPhone: _contact.text.trim(),
      location: _location.trim(),
      services: _trades,
      price: _price.text.trim(),
      images: _images.urls,
      uploadIds: _images.uploadIds,
      // An edit keeps its original publication date, so re-submitting does not
      // jump the ad to the top of a queue ordered by it.
      date: existing?.date ?? now.toString(),
      expiresAt: now.add(const Duration(days: kSponsoredAdDurationDays))
          .toString(),
      status: SponsoredAdStatus.pending,
    );

    final bool ok = _isEditing
        ? await cubit.resubmit(ad)
        : await cubit.publish(ad) != null;

    if (!mounted) return;
    setState(() => _busy = false);

    if (!ok) {
      // THE SERVER'S OWN REASON when it has one (H4f-2): an unpaired trade, a photograph with no
      // upload, a contact that is no phone — a publisher has to be able to act on it.
      final SponsoredStates state = cubit.state;
      final String? code = state is SponsoredActionFailureState ? state.error : null;
      _say(writeFailureText(code, otherwise: 'تعذر إرسال الإعلان، برجاء المحاولة مرة أخرى'));
      return;
    }
    // An edit says what became of it, in the cubit's words: back into review, or — nothing
    // changed — kept as it was (R22-W13-1).
    final SponsoredStates done = cubit.state;
    showDoneToast(
        (_isEditing && done is SponsoredActionSuccessState ? done.message : null) ?? 'تم إرسال إعلانك للمراجعة',
        context);
    Navigator.of(context).pop(true);
  }

  // -------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(
        context,
        _isEditing ? 'تعديل الإعلان' : 'إعلان ممول',
      ),
      body: SafeArea(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () => FocusScope.of(context).unfocus(),
          child: ListView(
            controller: _scroll,
            padding: EdgeInsets.fromLTRB(16.w, 8.h, 16.w, 28.h),
            children: <Widget>[
              _intro(),
              SizedBox(height: 12.h),
              _noProperty(),
              SizedBox(height: 18.h),
              if (_error != null) ...<Widget>[
                _errorBanner(_error!),
                SizedBox(height: 14.h),
              ],
              _label('نوع الإعلان'),
              SizedBox(height: 8.h),
              _kindPicker(),
              SizedBox(height: 18.h),
              _label('عنوان الإعلان', 'سطر واحد يوضح ما تعرضه أو تبحث عنه'),
              SizedBox(height: 8.h),
              CustomField(
                width: double.infinity,
                height: 56.h,
                maxLength: _Limits.title,
                controller: _title,
                enabled: !_busy,
                hint: _kind == SponsoredAdKind.offering
                    ? 'مثال: مقاول تشطيبات — تنفيذ فلل بالرياض'
                    : 'مثال: مطلوب نجار مسلح لمشروع بجدة',
                onTap: () => adjustCursor(_title, setState),
              ),
              SizedBox(height: 16.h),
              _label('تفاصيل الإعلان'),
              SizedBox(height: 8.h),
              CustomField(
                width: double.infinity,
                height: 150.h,
                maxLines: 7,
                maxLength: _Limits.details,
                controller: _details,
                enabled: !_busy,
                hint: 'اشرح ما تقدمه أو ما تحتاجه، ومدة التنفيذ، وأي شروط…',
                onTap: () => adjustCursor(_details, setState),
              ),
              SizedBox(height: 18.h),
              _label('التخصصات', 'اختياري — حتى ${_Limits.trades} تخصصات'),
              SizedBox(height: 8.h),
              TradePicker(
                selected: _trades,
                maxSelection: _Limits.trades,
                onChanged: (List<String> next) =>
                    setState(() => _trades = next),
              ),
              SizedBox(height: 18.h),
              // المنطقة ← المدينة. An ad stores a city and no حي.
              PlaceField(
                value: PlaceSelection(city: _location),
                enabled: !_busy,
                label: 'المدينة',
                districts: false,
                onChanged: (PlaceSelection picked) =>
                    setState(() => _location = picked.city),
              ),
              SizedBox(height: 18.h),
              _label('السعر أو الميزانية', 'اختياري'),
              SizedBox(height: 8.h),
              CustomField(
                width: double.infinity,
                height: 52.h,
                maxLength: _Limits.price,
                controller: _price,
                enabled: !_busy,
                perText: 'ريال',
                hint: 'مثال: 5000 أو «حسب الاتفاق»',
                // Free text (a figure or «حسب الاتفاق»), so no digit filter: an Arabic-numeral keyboard's digits are folded to 0-9 as
                // they are typed, and the saved price and the card's preview read the same figure as every other number in the app.
                inputFormatters: const <TextInputFormatter>[LatinDigitsFormatter()],
                onTap: () => adjustCursor(_price, setState),
              ),
              SizedBox(height: 18.h),
              _label(
                'صور الإعلان',
                // No GIF (the owner, 19 Nov 2026: «no gifs for ads»): the uploads sign WebP, JPEG and PNG only (0295), so the
                // form promises no animated image.
                'اختياري — حتى $kMaxAdImages صور. الصور العريضة (بالعرض) تظهر أفضل في الغلاف',
              ),
              SizedBox(height: 8.h),
              SitePhotoPicker(
                // Keyed: this list matches its rows by place, and the banner above shifts every row under it when it
                // comes or goes — an unkeyed picker was built again from nothing, dropping the photos on their way.
                key: const ValueKey<String>('adPhotos'),
                upload: widget.cubit.uploadPublicPhoto,
                photos: _images,
                enabled: !_busy,
                maxImages: kMaxAdImages,
                onChanged: (List<PickedPhoto> next) =>
                    setState(() => _images = next),
                onUploadingChanged: _uploadingNow,
              ),
              SizedBox(height: 18.h),
              _label(
                'معاينة الإعلان',
                'هكذا سيظهر إعلانك بين العقارات والمشاريع والمنتجات',
              ),
              SizedBox(height: 8.h),
              _preview(),
              if (_images.length > 1) ...<Widget>[
                SizedBox(height: 10.h),
                _coverPicker(),
              ],
              SizedBox(height: 24.h),
              ProfileActionButton(
                // While a photo uploads the send says «جارٍ رفع الصور…», and a tap says to wait ([_submit]).
                text: _photosUploading
                    ? 'جارٍ رفع الصور…'
                    : (_isEditing ? 'إعادة الإرسال للمراجعة' : 'إرسال للمراجعة'),
                icon: Icons.campaign_outlined,
                busy: _busy,
                onTap: _submit,
              ),
              SizedBox(height: 10.h),
              Text(
                'بإرسال الإعلان فإنك توافق على شروط الاستخدام. الإعلانات '
                'المخالفة تُرفض ويتم إيقاف الحساب المتكرر.',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// Says what a sponsored ad is and what happens next, above the first field.
  ///
  /// "Reviewed first" is the half that matters: it is the difference between a
  /// user waiting and a user re-publishing four times. The line used to also
  /// say the placement was free and lasted 30 days; both claims were removed
  /// at the owner's request — pricing and duration are policy, and printing
  /// policy on the form means a screenshot outlives every change to it.
  Widget _intro() {
    return Container(
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: const Color(0xFFFFF8E6),
        borderRadius: AppTheme.radius,
        border: Border.all(color: const Color(0xFFE8C86A)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Icon(Icons.campaign, size: 22.r, color: const Color(0xFFB8860B)),
          SizedBox(width: 10.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  'إعلانك يظهر بين العقارات والمشاريع والمنتجات، بالتناوب مع الإعلانات الأخرى',
                  textAlign: TextAlign.right,
                  style: TextStyle(
                    fontSize: 14.r,
                    fontWeight: FontWeight.bold,
                    color: const Color(0xFF7A5A05),
                  ),
                ),
                SizedBox(height: 4.h),
                Text(
                  'تتم مراجعة كل إعلان قبل ظهوره.',
                  textAlign: TextAlign.right,
                  style: TextStyle(
                    fontSize: 12.r,
                    height: 1.5,
                    color: const Color(0xFF7A5A05),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// Legal issue 10: a sponsored advert never offers a property (at [kSponsoredNoPropertyTitle]). Said before the first field,
  /// on a new advert and on an edit alike, so nobody writes one and learns it only from the refusal.
  Widget _noProperty() {
    return Container(
      key: const ValueKey<String>('sponsoredAdNoProperty'),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: const Color(0xFFFDF0EE),
        borderRadius: AppTheme.radius,
        border: Border.all(color: const Color(0xFFE3A99C)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Icon(Icons.home_work_outlined, size: 22.r, color: const Color(0xFFB4442F)),
          SizedBox(width: 10.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  kSponsoredNoPropertyTitle,
                  textAlign: TextAlign.right,
                  style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold, color: const Color(0xFF8A2F1E)),
                ),
                SizedBox(height: 4.h),
                Text(
                  kSponsoredNoPropertyBody,
                  textAlign: TextAlign.right,
                  style: TextStyle(fontSize: 12.r, height: 1.5, color: const Color(0xFF8A2F1E)),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// The form's current state, shaped as the ad it would publish.
  ///
  /// Fallback title only: an empty headline makes the mock card collapse into
  /// something the real one can never be, and a placeholder reading as a
  /// placeholder ("عنوان الإعلان") is clearer than a blank strip.
  SponsoredAd _previewAd() {
    final DateTime now = DateTime.now();
    final String title = _title.text.trim();
    return SponsoredAd(
      id: widget.existing?.id ?? '',
      title: title.isEmpty ? 'عنوان الإعلان' : title,
      details: _details.text.trim(),
      kind: _kind,
      publisherPhone: widget.user.phone,
      publisherName: widget.user.name,
      // No picture is published with an advert (the API reads and writes none, pathwalk item 37): the card says the name and the person icon.
      publisherImageUrl: '',
      contactPhone: _contact.text.trim(),
      location: _location.trim(),
      services: _trades,
      price: _price.text.trim(),
      images: _images.urls,
      date: widget.existing?.date ?? now.toString(),
      expiresAt:
          now.add(const Duration(days: kSponsoredAdDurationDays)).toString(),
      status: SponsoredAdStatus.pending,
    );
  }

  /// The advert's card, live, drawn from whatever is currently in the form.
  ///
  /// This is the fix for badly-cropped covers: the banner crops every image to
  /// a wide strip, and until now the author discovered that *after* the review
  /// round-trip. Rendering the real [SponsoredAdCard] — not a lookalike —
  /// means the crop, the one-line truncation and the price chip are all shown
  /// exactly as the boards will show them, between the listings, while there is still time to
  /// swap the photo.
  Widget _preview() {
    return AbsorbPointer(
      child: SponsoredAdCard(ad: _previewAd(), onTap: () {}),
    );
  }

  /// Picks which photo the banner leads with, by tapping it.
  ///
  /// The cover has always been "the first image", but the only way to change
  /// the first image was to delete and re-upload in the right order — over a
  /// mobile connection, that is minutes of penalty for a one-tap decision.
  /// Tapping a thumbnail here moves it to the front, and the preview above
  /// redraws with the new crop immediately.
  Widget _coverPicker() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Text(
          'اضغط على صورة لجعلها صورة الغلاف',
          textAlign: TextAlign.right,
          style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
        ),
        SizedBox(height: 6.h),
        SizedBox(
          height: 56.r,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: _images.length,
            separatorBuilder: (_, __) => SizedBox(width: 8.w),
            itemBuilder: (BuildContext context, int index) {
              final bool isCover = index == 0;
              return InkWell(
                borderRadius: BorderRadius.circular(10.r),
                onTap: _busy || isCover
                    ? null
                    : () => setState(() {
                          final PickedPhoto promoted = _images.removeAt(index);
                          _images.insert(0, promoted);
                        }),
                child: Container(
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(10.r),
                    border: Border.all(
                      color: isCover ? AppTheme.accent : AppTheme.border,
                      width: isCover ? 2 : 1,
                    ),
                  ),
                  child: Stack(
                    children: <Widget>[
                      ClipRRect(
                        borderRadius: BorderRadius.circular(9.r),
                        child: RemoteImage(
                          url: _images[index].url,
                          width: 56.r,
                          height: 56.r,
                          backgroundColor: AppTheme.tint,
                        ),
                      ),
                      if (isCover)
                        PositionedDirectional(
                          bottom: 0,
                          start: 0,
                          end: 0,
                          child: Container(
                            color: AppTheme.accent,
                            padding: EdgeInsets.symmetric(vertical: 1.h),
                            child: Text(
                              'الغلاف',
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                fontSize: 8.5.r,
                                fontWeight: FontWeight.bold,
                                color: Colors.white,
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
      ],
    );
  }

  Widget _errorBanner(String message) {
    return Container(
      width: double.infinity,
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: const Color(0xFFFDECEA),
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: const Color(0xFFF5C6C2)),
      ),
      child: Text(
        message,
        textAlign: TextAlign.right,
        style: TextStyle(fontSize: 12.r, color: const Color(0xFFA1281C)),
      ),
    );
  }

  Widget _label(String text, [String? hint]) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Text(
          text,
          textAlign: TextAlign.right,
          style: TextStyle(
            fontSize: 13.r,
            fontWeight: FontWeight.w600,
            color: Colors.black54,
          ),
        ),
        if (hint != null) ...<Widget>[
          SizedBox(height: 2.h),
          Text(
            hint,
            textAlign: TextAlign.right,
            style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
          ),
        ],
      ],
    );
  }

  /// The one choice that changes who the ad is *for*, so it is the first thing
  /// asked and it is asked as two visible options rather than a dropdown.
  Widget _kindPicker() {
    return Row(
      children: <Widget>[
        for (final SponsoredAdKind kind in SponsoredAdKind.values) ...<Widget>[
          Expanded(child: _kindTile(kind)),
          if (kind != SponsoredAdKind.values.last) SizedBox(width: 10.w),
        ],
      ],
    );
  }

  Widget _kindTile(SponsoredAdKind kind) {
    final bool selected = _kind == kind;
    return InkWell(
      borderRadius: BorderRadius.circular(14.r),
      onTap: _busy ? null : () => setState(() => _kind = kind),
      child: Container(
        padding: EdgeInsets.symmetric(vertical: 14.h, horizontal: 10.w),
        decoration: BoxDecoration(
          color: selected ? AppTheme.tint : Colors.white,
          borderRadius: BorderRadius.circular(14.r),
          border: Border.all(
            color: selected ? AppTheme.accent : AppTheme.border,
            width: selected ? 1.6 : 1,
          ),
        ),
        child: Column(
          children: <Widget>[
            Icon(
              kind == SponsoredAdKind.offering
                  ? Icons.handyman_outlined
                  : Icons.search,
              size: 22.r,
              color: selected ? AppTheme.accent : AppTheme.textSecondary,
            ),
            SizedBox(height: 6.h),
            Text(
              kind.formLabel,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 12.r,
                fontWeight: selected ? FontWeight.bold : FontWeight.normal,
                color: selected ? AppTheme.accent : AppTheme.textPrimary,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// What the form says when its send is tapped while a photo is still uploading ([SitePhotoPicker.onUploadingChanged]).
abstract final class SponsoredAdFormPageWait {
  static const String text = 'انتظر حتى يكتمل رفع الصور ثم أرسل إعلانك للمراجعة';
}
