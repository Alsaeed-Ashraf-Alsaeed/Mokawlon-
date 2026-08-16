import 'package:flutter/foundation.dart' show defaultTargetPlatform, kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_rating_bar/flutter_rating_bar.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/comment_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/main.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../data/models/project.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../widgets/custom_textformfield.dart';

class EachWorkerPage extends StatefulWidget {
  EachWorkerPage({Key? key, required this.worker}) : super(key: key);

  UserModel worker;

  @override
  State<EachWorkerPage> createState() => _EachWorkerPageState();
}

class _EachWorkerPageState extends State<EachWorkerPage> {
  UserModel? eachWorker;

  late UsersCubit usersCubit;
  late NotificationsCubit notificationsCubit;
  ScrollController scrollController = ScrollController();
  List<ProjectModel> projects = [];
  List<CommentModel> comments = [];
  bool wasAddingCommet = false;
  bool showRateBar = false;
  bool checkConfesssion = false;
  bool wasAddingRating = false;
  bool openCommissionBar = false;

  /// Nullable on purpose: a guest never has one, and the old `late` field threw
  /// a `LateInitializationError` the moment any build path read it. It is also
  /// populated asynchronously by `UsersCubit`, so it can still be null for a
  /// signed-in user who taps fast — every read goes through the helpers below.
  UserModel? currentUser;
  double rate = 3;
  double? workerRate;

  /// A user may never rate or comment on their own profile.
  bool get isViewingSelf {
    final UserModel? me = currentUser;
    return me != null && me.phone.isNotEmpty && me.phone == eachWorker!.phone;
  }

  /// The owner's rule: a customer can rate and comment on a contractor, a
  /// contractor cannot. Contractors and guests still see everything read-only.
  bool get canAssess {
    final UserModel? me = currentUser;
    return !isGuestUser && me != null && me.wasCustomer && !isViewingSelf;
  }

  void setProjects() {
    projects =
        eachWorker!.projects.map((e) => ProjectModel.fromJson(e)).toList();
    setTheState();
  }

  void setTheState() {
    setState(() {});
  }

  /// `launchUrl` throws a `PlatformException` when no app can handle the URI
  /// (WhatsApp not installed, an emulator with no dialer). It is asked first,
  /// awaited, and any failure is shown as an Arabic toast instead of crashing.
  Future<void> openExternal(Uri uri, String failureMessage) async {
    bool launched = false;
    try {
      if (await canLaunchUrl(uri)) {
        launched = await launchUrl(uri, mode: LaunchMode.externalApplication);
      }
    } catch (_) {
      launched = false;
    }
    if (!mounted) return;
    if (!launched) showAlertToast(failureMessage, context);
  }

  String confession =
      'أقسم أن التقيم الذي الذي أقوم بإضافته هو تقييم حقيقي و قائم علي تجربه حقيقه بيني وبين المقاول وأنا مسؤول أمام الله عن هذا التقييم  ';

  TextEditingController commentController = TextEditingController();

  void setComments() {
    comments =
        eachWorker!.comments.map((e) => CommentModel.fromJson(e)).toList();
    comments.sort(
      (a, b) => b.date.compareTo(a.date),
    );
  }

  @override
  void initState() {
    usersCubit = BlocProvider.of<UsersCubit>(context);
    notificationsCubit = BlocProvider.of<NotificationsCubit>(context);
    eachWorker = widget.worker;
    setComments();
    setProjects();
    // No force-unwrap: `currentUserModel` is filled in asynchronously after
    // sign-in, so it can legitimately still be null here.
    currentUser = isGuestUser ? null : usersCubit.currentUserModel;

    super.initState();
  }

  @override
  void dispose() {
    scrollController.dispose();
    commentController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // The signed-in model arrives asynchronously; pick it up as soon as it is
    // there instead of staying null for the life of the page.
    currentUser ??= isGuestUser ? null : usersCubit.currentUserModel;
    return Scaffold(
      body: SizedBox(
        height: 800.h,
        width: 400.w,
        child: CustomScrollView(
          slivers: [
            SliverAppBar(
              backgroundColor: Colors.black,
              pinned: true,
              toolbarHeight: 0,
              expandedHeight: 270.0.h,
              bottom: PreferredSize(
                preferredSize: Size(400.w, 80.h),
                child: Container(
                  padding: EdgeInsets.all(5.r),
                  width: 400.w,
                  height: 40.h,
                  color: Colors.black87,
                  child: FittedBox(
                    child: Text(
                      eachWorker!.name,
                      textAlign: TextAlign.center,
                      overflow: TextOverflow.ellipsis,
                      style: MyStyles.textMedium.copyWith(
                        fontSize: 13.r,
                      ),
                    ),
                  ),
                ),
              ),
              flexibleSpace: FlexibleSpaceBar(
                background: eachWorker!.imageUrl.isEmpty
                    ? Image.asset(
                        'assets/images/const.png',
                        fit: BoxFit.fitHeight,
                      )
                    : Image.network(
                        eachWorker!.imageUrl,
                        fit: BoxFit.contain,
                        // Firebase Storage answers 402 while billing is closed;
                        // fall back to the bundled asset instead of a grey box.
                        errorBuilder: (ctx, error, stack) => Image.asset(
                          'assets/images/const.png',
                          fit: BoxFit.fitHeight,
                        ),
                      ),
              ),
            ),
            SliverToBoxAdapter(
              child: Container(
                clipBehavior: Clip.antiAliasWithSaveLayer,
                decoration: const BoxDecoration(
                  image: DecorationImage(
                      image: AssetImage(
                        'assets/images/back.jpg',
                      ),
                      fit: BoxFit.cover),
                ),
                padding: EdgeInsets.all(7.r),
                width: 400.w,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    buildFirstSliverItems(
                        text: eachWorker!.hourlyRate.isEmpty
                            ? 'لم يحدد سعر الساعه حتي الأن'
                            : '${eachWorker!.hourlyRate}ريال \\ الساعه',
                        icon: Icons.attach_money_rounded),
                    buildFirstSliverItems(
                        text: eachWorker!.location, icon: Icons.location_on),
                    SizedBox(
                      height: 5.w,
                    ),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: [
                        if (canAssess)
                          InkWell(
                              onTap: () {
                                showRateBar =
                                    showRateBar == false ? true : false;
                                setTheState();
                              },
                              splashColor: Colors.orangeAccent,
                              child: Icon(
                                !showRateBar
                                    ? Icons.arrow_drop_down
                                    : Icons.arrow_drop_up_outlined,
                                size: 45.r,
                                color: Colors.orangeAccent,
                              )),
                        if (canAssess)
                          FittedBox(
                            child: Text(
                              ' قييم ${eachWorker!.name.split(' ')[0]}',
                              style: MyStyles.textsmall.copyWith(
                                  color: Colors.orangeAccent, fontSize: 17.r),
                            ),
                          ),
                        // Guests keep the ratings read-only, with a prompt
                        // instead of controls that cannot work for them.
                        if (isGuestUser)
                          FittedBox(
                            child: Text(
                              'سجّل الدخول للتقييم',
                              style: MyStyles.textsmall.copyWith(
                                  color: Colors.orangeAccent, fontSize: 14.r),
                            ),
                          ),
                        const Expanded(child: SizedBox()),
                        SizedBox(
                          width: 15.w,
                        ),
                        Row(
                          children: [
                            Text(
                              eachWorker!.commulativeRating == null
                                  ? ""
                                  : 'نجمة',
                              style: MyStyles.textsmall.copyWith(
                                  color: Colors.orangeAccent, fontSize: 17.r),
                            ),
                            SizedBox(
                              width: 5.w,
                            ),
                            Text(
                              eachWorker!.commulativeRating == null
                                  ? ""
                                  : ' ${eachWorker!.commulativeRating!.toStringAsPrecision(1)}',
                              style: MyStyles.textsmall.copyWith(
                                  color: Colors.orangeAccent, fontSize: 17.r),
                            ),
                          ],
                        ),
                        SizedBox(
                          width: 10.w,
                        ),
                        if (eachWorker!.assessments.isNotEmpty)
                          RatingBar.builder(
                            textDirection: TextDirection.rtl,
                            ignoreGestures: true,
                            initialRating: double.parse(eachWorker!
                                .commulativeRating!
                                .toStringAsPrecision(1)),
                            itemSize: 20.r,
                            minRating: 0,
                            direction: Axis.horizontal,
                            allowHalfRating: true,
                            itemCount: 5,
                            itemPadding:
                                const EdgeInsets.symmetric(horizontal: 2.0),
                            itemBuilder: (context, _) => Icon(
                              Icons.star,
                              color: Colors.amber,
                              size: 10.r,
                            ),
                            onRatingUpdate: (rating) {},
                          ),
                        if (eachWorker!.assessments.isEmpty)
                          Text(' لا يوجد أي تقييمات حتى الأن',
                              style: MyStyles.textsmall.copyWith(
                                  color: Colors.orangeAccent, fontSize: 15.r)),
                        SizedBox(
                          width: 15.w,
                        ),
                        Icon(
                          Icons.assessment_outlined,
                          size: 25.r,
                          color: Colors.white54,
                        )
                      ],
                    ),
                    if (canAssess) buildRatingBar(),
                    buildFirstSliverItems(
                        text: eachWorker!.services.join(' * '),
                        icon: Icons.home_repair_service_sharp),
                    SizedBox(
                      height: 12.w,
                    ),
                    SizedBox(
                      width: 370.w,
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.center,
                        mainAxisAlignment: MainAxisAlignment.end,
                        children: [
                          InkWell(
                            onTap: () => openExternal(
                              Uri.parse('tel:${eachWorker!.phone}'),
                              'تعذر فتح تطبيق الاتصال',
                            ),
                            child: Text(
                              'أضغط هنا',
                              style: MyStyles.textMedium.copyWith(
                                  fontSize: 12.r,
                                  fontFamily: 'font11',
                                  color: Colors.orangeAccent),
                              textAlign: TextAlign.end,
                            ),
                          ),
                          SizedBox(
                            width: 9.w,
                          ),
                          SelectableText(
                            eachWorker!.phone,
                            style: MyStyles.textMedium.copyWith(
                                fontSize: 12.r,
                                fontFamily: 'font11',
                                color: Colors.orangeAccent),
                            textAlign: TextAlign.end,
                          ),
                          FittedBox(
                            child: Text(
                              'للتواصل عبر الجوال ',
                              style: MyStyles.textMedium.copyWith(
                                  fontSize: 12.r, fontFamily: 'font11'),
                              textAlign: TextAlign.end,
                            ),
                          ),
                          SizedBox(
                            width: 10.w,
                          ),
                          Icon(
                            Icons.phone,
                            size: 20.r,
                            color: Colors.white54,
                          )
                        ],
                      ),
                    ),
                    SizedBox(
                      height: 5.w,
                    ),
                    SizedBox(
                      width: 370.w,
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.center,
                        mainAxisAlignment: MainAxisAlignment.end,
                        children: [
                          InkWell(
                            onTap: () => openExternal(
                              Uri.parse(
                                  'https://wa.me/${eachWorker!.phone.replaceAll(RegExp(r'[^0-9]'), '')}'
                                  '?text=${Uri.encodeComponent('مرحبا أتواصل معك عبر منصة مقاولون')}'),
                              'تعذر فتح الواتس أب، تأكد من تثبيته',
                            ),
                            child: Text(
                              'أضغط هنا',
                              style: MyStyles.textMedium.copyWith(
                                  fontSize: 12.r,
                                  fontFamily: 'font11',
                                  color: Colors.orangeAccent),
                              textAlign: TextAlign.end,
                            ),
                          ),
                          SizedBox(
                            width: 10.w,
                          ),
                          FittedBox(
                            child: Text(
                              'للتواصل عبر الواتس أب ',
                              style: MyStyles.textMedium.copyWith(
                                  fontSize: 12.r, fontFamily: 'font11'),
                              textAlign: TextAlign.end,
                            ),
                          ),
                          SizedBox(
                            width: 10.w,
                          ),
                          Icon(
                            Icons.chat,
                            size: 20.r,
                            color: Colors.white54,
                          )
                        ],
                      ),
                    ),
                    SizedBox(
                      height: 5.w,
                    ),
                  ],
                ),
              ),
            ),
            buildSliverAppBar('نبذه عن المقاول'),
            SliverToBoxAdapter(
              child: Container(
                  clipBehavior: Clip.antiAliasWithSaveLayer,
                  decoration: const BoxDecoration(
                    image: DecorationImage(
                        image: AssetImage(
                          'assets/images/back.jpg',
                        ),
                        fit: BoxFit.cover),
                  ),
                  padding: EdgeInsets.all(10.r),
                  width: 400.w,
                  child: eachWorker!.aboutMe.isEmpty
                      ? Center(
                          child: Text(
                            '...... لا يوجد نبذه شخصيه ',
                            style: MyStyles.textsmall,
                          ),
                        )
                      : Container(
                          child: Text(
                            eachWorker!.aboutMe,
                            style: MyStyles.textsmall
                                .copyWith(color: Colors.white),
                            textAlign: TextAlign.center,
                          ),
                        )),
            ),
            buildSliverAppBar('تعليقات العملاء'),
            SliverToBoxAdapter(
              child: Container(
                height: 240.h,
                clipBehavior: Clip.antiAliasWithSaveLayer,
                decoration: const BoxDecoration(
                  image: DecorationImage(
                      image: AssetImage(
                        'assets/images/back.jpg',
                      ),
                      fit: BoxFit.cover),
                ),
                padding: EdgeInsets.all(10.r),
                width: 400.w,
                child: Stack(
                  children: [
                    comments.isEmpty
                        ? Center(
                            child: Text(
                              '...... لا يوجد تعليقات',
                              style: MyStyles.textsmall,
                            ),
                          )
                        : Container(
                            child: ListView.separated(
                              physics: comments.isEmpty
                                  ? const NeverScrollableScrollPhysics()
                                  : null,
                              itemCount: comments.length,
                              controller: scrollController,
                              padding: EdgeInsets.zero,
                              itemBuilder: (ctx, idx) {
                                return Container(
                                  padding: EdgeInsets.all(5.r),
                                  decoration: BoxDecoration(
                                    borderRadius: BorderRadius.circular(10.r),
                                    color: Colors.black45,
                                  ),
                                  width: 400.w,
                                  child: Row(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    mainAxisAlignment: MainAxisAlignment.end,
                                    children: [
                                      Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.end,
                                        children: [
                                          FittedBox(
                                            child: Text(
                                              comments[idx].commenterName,
                                              style: MyStyles.textsmall
                                                  .copyWith(
                                                      color:
                                                          Colors.orangeAccent,
                                                      fontSize: 13.r),
                                            ),
                                          ),
                                          SizedBox(
                                              width: 290.w,
                                              child: Text(
                                                comments[idx].body,
                                                style: MyStyles.textsmall
                                                    .copyWith(fontSize: 12.r),
                                                textAlign: TextAlign.end,
                                              )),
                                        ],
                                      ),
                                      SizedBox(
                                        width: 10.w,
                                      ),
                                      // `backgroundImage` has no error hook, so
                                      // the network case is drawn as a clipped
                                      // Image.network that can fall back.
                                      ClipOval(
                                        child: SizedBox(
                                          width: 50.r,
                                          height: 50.r,
                                          child: comments[idx]
                                                  .commenterImageUrl
                                                  .isEmpty
                                              ? Image.asset(
                                                  'assets/images/owner1.png',
                                                  fit: BoxFit.cover,
                                                )
                                              : Image.network(
                                                  comments[idx]
                                                      .commenterImageUrl,
                                                  fit: BoxFit.cover,
                                                  errorBuilder:
                                                      (ctx, error, stack) =>
                                                          Image.asset(
                                                    'assets/images/owner1.png',
                                                    fit: BoxFit.cover,
                                                  ),
                                                ),
                                        ),
                                      ),
                                      SizedBox(
                                        width: 5.w,
                                      ),
                                    ],
                                  ),
                                );
                              },
                              separatorBuilder: (ctx, idx) => SizedBox(
                                height: 10.h,
                              ),
                            ),
                          ),
                    if (canAssess)
                      Positioned(
                        bottom: 0,
                        child: CircleAvatar(
                          radius: 25.r,
                          child: FloatingActionButton(
                            backgroundColor: Colors.orangeAccent,
                            elevation: 10.r,
                            onPressed: () async {
                              showCommentsDialog(context);
                            },
                            child: Icon(
                              Icons.comment_rounded,
                              size: 30.r,
                              color: Colors.white,
                            ),
                          ),
                        ),
                      )
                  ],
                ),
              ),
            ),
            buildSliverAppBar('معرض المشاريع'),
            SliverToBoxAdapter(
              child: Container(
                  height: 230.h,
                  clipBehavior: Clip.antiAliasWithSaveLayer,
                  decoration: const BoxDecoration(
                    image: DecorationImage(
                        image: AssetImage(
                          'assets/images/back.jpg',
                        ),
                        fit: BoxFit.cover),
                  ),
                  padding: EdgeInsets.all(10.r),
                  width: 400.w,
                  child: eachWorker!.projects.isEmpty
                      ? Center(
                          child: Text(
                            '...... لايوجد مشاريع حتي الان',
                            style: MyStyles.textsmall,
                          ),
                        )
                      : ListView.separated(
                          physics: eachWorker!.projects.isEmpty
                              ? const NeverScrollableScrollPhysics()
                              : null,
                          padding: EdgeInsets.zero,
                          itemBuilder: (ctx, idx) => Container(
                            padding: EdgeInsets.all(5.r),
                            width: 370.w,
                            height: 180.h,
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(10.r),
                              color: Colors.black45,
                            ),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.center,
                              children: [
                                Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    SizedBox(
                                      height: 10.h,
                                    ),
                                    SizedBox(
                                      width: 230.w,
                                      child: SingleChildScrollView(
                                        reverse: true,
                                        scrollDirection: Axis.horizontal,
                                        child: FittedBox(
                                          child: Text(
                                            projects[idx].name,
                                            textAlign: TextAlign.end,
                                            textDirection: TextDirection.rtl,
                                            style: TextStyle(
                                              fontSize: 13.r,
                                              color: Colors.orangeAccent,
                                            ),
                                          ),
                                        ),
                                      ),
                                    ),
                                    SizedBox(
                                      height: 5.h,
                                    ),
                                    SizedBox(
                                        width: 230.w,
                                        height: 120.h,
                                        child: SingleChildScrollView(
                                            child: Text(
                                          projects[idx].comment,
                                          style: MyStyles.textsmall
                                              .copyWith(fontSize: 11.r),
                                          textAlign: TextAlign.end,
                                        ))),
                                  ],
                                ),
                                SizedBox(
                                  width: 9.w,
                                ),
                                ClipRRect(
                                  borderRadius: BorderRadius.circular(20.r),
                                  child: SizedBox(
                                    height: 165.h,
                                    width: 130.w,
                                    child: projects[idx].imageUrl.isEmpty
                                        ? Image.asset(
                                            'assets/images/const.png',
                                            fit: BoxFit.cover,
                                          )
                                        : Image.network(
                                            projects[idx].imageUrl,
                                            fit: BoxFit.cover,
                                            errorBuilder:
                                                (ctx, error, stack) =>
                                                    Image.asset(
                                              'assets/images/const.png',
                                              fit: BoxFit.cover,
                                            ),
                                          ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          separatorBuilder: (ctx, idx) => SizedBox(
                            height: 10.h,
                          ),
                          itemCount: projects.length,
                        )),
            ),
          ],
        ),
      ),
    );
  }


  Row buildCommissionRow({
    required text,
    required onTap,
  }) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        InkWell(
          onTap: onTap,
          child: Text(
            'إضغط هنا',
            style: MyStyles.textsmall.copyWith(color: Colors.orangeAccent),
            textAlign: TextAlign.end,
          ),
        ),
        SizedBox(
          width: 20.w,
        ),
        Text(
          text,
          style: MyStyles.textsmall.copyWith(color: Colors.white),
          textAlign: TextAlign.end,
        ),
      ],
    );
  }

  AnimatedContainer buildRatingBar() {
    return AnimatedContainer(
      duration: const Duration(milliseconds: 900),
      width: 400.w,
      height: showRateBar == true ? 350.h : 0.h,
      padding: EdgeInsets.all(10.r),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(10.r),
        color: Colors.black45,
      ),
      child: SingleChildScrollView(
        child: Column(
          children: [
            Text(
              'قيم الأن',
              style: MyStyles.textsmall,
            ),
            SizedBox(
              height: 10.h,
            ),
            RatingBar.builder(
              initialRating: 3,
              minRating: 0,
              direction: Axis.horizontal,
              allowHalfRating: true,
              itemCount: 5,
              itemPadding: const EdgeInsets.symmetric(horizontal: 4.0),
              itemBuilder: (context, _) => const Icon(
                Icons.star,
                color: Colors.amber,
              ),
              onRatingUpdate: (rating) {
                rate = rating;
              },
            ),
            SizedBox(
              height: 20.h,
            ),
            Container(
                padding: EdgeInsets.all(10.r),
                height: 100.h,
                child: Text(
                  confession,
                  style: MyStyles.textsmall,
                  textAlign: TextAlign.end,
                )),
            CheckboxListTile(
                side: const BorderSide(
                  color: Colors.white,
                ),
                activeColor: Colors.redAccent,
                contentPadding: EdgeInsetsDirectional.only(start: 17.w),
                title: Text(
                  "عند الموافق علي هذا الحقل فأنا أوافق علي هذا القسم وأصبح مسؤول بشكل كامل عن التقييم, وسوف يتم مراجعة التقييم إذا تم ثبوت أن التقييم غير صحيح سوف يتم حظر رقم الهاتف الخاص بك بشكل نهائي",
                  style: MyStyles.textsmall.copyWith(
                    color: const Color.fromRGBO(213, 194, 194, 1.0),
                    fontSize: 12.r,
                  ),
                  textAlign: TextAlign.end,
                ),
                value: checkConfesssion,
                onChanged: (val) {
                  checkConfesssion = val!;
                  setTheState();
                }),
            SizedBox(
              height: 17.h,
            ),
            if (wasAddingRating == false)
              SizedBox(
                height: 30.h,
                width: 200.w,
                child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                        backgroundColor: Colors.orange),
                    onPressed: () async {
                      final UserModel? me = currentUser;
                      // Belt and braces: the button is only built for a
                      // customer, but never let a contractor, a guest or a
                      // self-view slip a write through.
                      if (!canAssess || me == null) {
                        showAlertToast(
                            'التقييم متاح للعملاء فقط', context);
                        return;
                      }
                      if (!checkConfesssion) {
                        showAlertToast('برجاء الموافقه علي شرط القسم', context);
                        return;
                      }

                      RateModel rateModel = RateModel(
                        rateAdderPhone: me.phone,
                        date: DateTime.now().toString(),
                        rate: rate,
                      );
                      wasAddingRating = true;
                      setTheState();

                      try {
                        await usersCubit.addRatingsFromCubit(
                            workerToBeRated: eachWorker!,
                            rateModel: rateModel);
                      } catch (_) {
                        if (!mounted) return;
                        wasAddingRating = false;
                        setTheState();
                        showAlertToast('تعذر إضافة التقييم، حاول مرة أخرى',
                            context);
                        return;
                      }

                      // Only mirror the write locally once it landed, so a
                      // failed call cannot leave a phantom rating on screen.
                      eachWorker!.assessments.add(rateModel.toJson());
                      setWorkerRating();

                      if (!mounted) return;
                      wasAddingRating = false;
                      showRateBar = false;
                      setTheState();
                      showDoneToast('شكرا علي تقيمك', context);

                      // Side effect only: fired after the rating is stored and
                      // never awaited into the success path.
                      notifyRated(rater: me, rateModel: rateModel);
                    },
                    child: Text(
                      'أضف التقيم',
                      style: MyStyles.textsmall
                          .copyWith(color: Colors.black, fontSize: 20.r),
                    )),
              ),
            if (wasAddingRating) const LinearProgressIndicator(),
          ],
        ),
      ),
    );
  }

  /// Tells the rated contractor about a new rating.
  ///
  /// Deliberately fire-and-forget: `sendNotification` already swallows and
  /// reports its own failures, and a failed inbox write must never turn a
  /// stored rating into an error on screen. Self-notification is impossible
  /// here ([canAssess] blocks a self-view), but the guard is kept explicit.
  void notifyRated({required UserModel rater, required RateModel rateModel}) {
    final String recipient = eachWorker!.phone;
    if (recipient.isEmpty || recipient == rater.phone) return;

    notificationsCubit.sendNotification(
      recipientPhone: recipient,
      type: NotificationType.newRating,
      title: 'تقييم جديد',
      body:
          '${rater.name} قام بتقييمك بـ ${rateModel.rate.toStringAsFixed(1)} من 5',
      targetId: recipient,
      targetType: NotificationTarget.worker,
    );
  }

  /// Tells the commented-on contractor, with a short excerpt of the comment.
  void notifyCommented(
      {required UserModel commenter, required String commentBody}) {
    final String recipient = eachWorker!.phone;
    if (recipient.isEmpty || recipient == commenter.phone) return;

    final String excerpt = commentBody.length > 60
        ? '${commentBody.substring(0, 60)}...'
        : commentBody;

    notificationsCubit.sendNotification(
      recipientPhone: recipient,
      type: NotificationType.newComment,
      title: 'تعليق جديد',
      body: '${commenter.name}: $excerpt',
      targetId: recipient,
      targetType: NotificationTarget.worker,
    );
  }

  void setWorkerRating() {
    List allRatings = [];
    if (eachWorker!.assessments.isNotEmpty) {
      allRatings = eachWorker!.assessments.map((e) => e['rate']).toList();
    }

    double newRate = 0;
    double sumOfAllRatings = 0;

    for (var rate in allRatings) {
      sumOfAllRatings += rate;
    }

    newRate = sumOfAllRatings / allRatings.length;
    eachWorker!.commulativeRating = newRate;
  }

  void showCommentsDialog(BuildContext context) {
    showAlertDialog(
      context: context,
      content: Column(
        children: [
          CustomField(
            onTap: () {
              adjustCursor(commentController, setTheState);
            },
            hint: 'أضف التعليق هنا ........',
            controller: commentController,
            maxLines: 8,
            height: 150.h,
          ),
          SizedBox(
            height: 20.h,
          ),
          SizedBox(
            height: 30.h,
            width: 140.w,
            child: ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: MyStyles.c2,
              ),
              child: const Text('إضافة التعليق'),
              onPressed: () async {
                final UserModel? me = currentUser;
                if (!canAssess || me == null) {
                  showAlertToast('التعليق متاح للعملاء فقط', context);
                  return;
                }
                if (wasAddingCommet) return; // no double submit

                // `trim()` first: the old check used `isNotEmpty`, so a body of
                // spaces passed. Words are counted on a whitespace *run*, and a
                // character cap is enforced separately - counting tokens alone
                // let a single 50,000-character word straight through.
                final String body = commentController.text.trim();
                final int words = body.isEmpty
                    ? 0
                    : body.split(RegExp(r'\s+')).length;
                if (body.isEmpty || words > 40 || body.length > 400) {
                  showAlertToast(
                      'يجب أن لا يتعدى التعليق 40 كلمه أو 400 حرف وألا يكون فارغا',
                      context);
                  return;
                }

                final CommentModel commentModel = CommentModel(
                  body: body,
                  date: DateTime.now().toString(),
                  commenterName: me.name,
                  commenterImageUrl: me.imageUrl,
                );

                wasAddingCommet = true;
                try {
                  await usersCubit.addCommentToWorkerFromCubit(
                    commentModel: commentModel,
                    workerPhone: eachWorker!.phone,
                  );
                } catch (_) {
                  wasAddingCommet = false;
                  if (!mounted) return;
                  showAlertToast('تعذر إضافة التعليق، حاول مرة أخرى', context);
                  return;
                }
                wasAddingCommet = false;

                // Mirrored locally only after the write landed.
                widget.worker.comments.add(commentModel.toJson());
                comments.add(commentModel);
                comments.sort(
                  (a, b) => b.date.compareTo(a.date),
                );

                if (!mounted) return;
                commentController.clear();
                setState(() {});
                if (comments.length > 2 && scrollController.hasClients) {
                  scrollController.animateTo(
                      scrollController.position.minScrollExtent,
                      duration: const Duration(milliseconds: 700),
                      curve: Curves.linear);
                }
                Navigator.of(context).pop();
                showDoneToast('تم إضافه التعليق بنجاح', context);

                notifyCommented(commenter: me, commentBody: body);
              },
            ),
          ),
        ],
      ),
    );
  }

  SliverAppBar buildSliverAppBar(String title) {
    return SliverAppBar(
      backgroundColor: MyStyles.c2,
      pinned: true,
      toolbarHeight: 0,
      flexibleSpace: Container(
        color: Colors.black54,
        child: FlexibleSpaceBar(
          titlePadding: EdgeInsets.symmetric(vertical: 13.h),
          background: Padding(
            // `Platform` comes from dart:io and throws on web; this project has
          // a web target, so the check goes through `defaultTargetPlatform`.
          padding: EdgeInsets.all(
              !kIsWeb && defaultTargetPlatform == TargetPlatform.android
                  ? 10.r
                  : 14.r),
            child: FittedBox(
              child: Text(
                title,
                textAlign: TextAlign.center,
                overflow: TextOverflow.ellipsis,
                style: MyStyles.textMedium.copyWith(
                  fontSize: 5,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Column buildFirstSliverItems({required String text, required icon}) {
    return Column(
      children: [
        SizedBox(
          height: 10.h,
        ),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.end,
          children: [
            Container(
              width: 340.w,
              height: 20.h,
              alignment: AlignmentDirectional.centerEnd,
              child: SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                reverse: true,
                child: Text(
                  text,
                  textDirection: TextDirection.rtl,
                  style: MyStyles.textMedium.copyWith(
                    fontSize: 11.r,
                  ),
                ),
              ),
            ),
            SizedBox(
              width: 14.w,
            ),
            Icon(
              icon,
              size: 20.r,
              color: Colors.white54,
            )
          ],
        ),
      ],
    );
  }
}
