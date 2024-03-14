
import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_rating_bar/flutter_rating_bar.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/comment_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../data/models/good_model.dart';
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
  ScrollController scrollController = ScrollController();
  List<GoodModel> workerGoods = [];
  List<ProjectModel> projects = [];
  List<CommentModel> comments = [];
  bool wasAddingCommet = false;
  bool showRateBar = false;
  bool checkConfesssion = false;
  bool wasAddingRating = false;
  bool openCommissionBar = false;
  late UserModel currentUser;
  double rate = 3;
  double? workerRate;

  void setProjects() {
    projects =
        eachWorker!.projects.map((e) => ProjectModel.fromJson(e)).toList();
    setTheState();
  }

  void setTheState() {
    setState(() {});
  }

  String confession =
      'أقسم أن التقيم الذي الذي أقوم بإضافته هو تقييم حقيقي و قائم علي تجربه حقيقه بيني وبين المقاول وأنا مسؤول أمام الله عن هذا التقييم  ';

  void setWorkerGoods() {

    workerGoods = eachWorker!.goods.map((e) => GoodModel.fromJson(e)).toList();
  }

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
    eachWorker = widget.worker;
    setComments();
    setProjects();
    currentUser = usersCubit.currentUserModel!;
    super.initState();
  }

  @override
  Widget build(BuildContext context) {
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
                        if (currentUser.wasCustomer)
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
                        if (currentUser.wasCustomer)
                          FittedBox(
                            child: Text(
                              ' قييم ${eachWorker!.name.split(' ')[0]}',
                              style: MyStyles.textsmall.copyWith(
                                  color: Colors.orangeAccent, fontSize: 17.r),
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
                            itemPadding: const EdgeInsets.symmetric(horizontal: 2.0),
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
                    buildRatingBar(),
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
                            onTap: () {
                              String whatsappUrl =
                                  "whatsapp://send?phone=${eachWorker!.phone}";
                              launchUrl(Uri.parse('tel:${eachWorker!.phone}'));
                            },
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
                              style: MyStyles.textMedium
                                  .copyWith(fontSize: 12.r, fontFamily: 'font11'),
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
                            onTap: () {
                              String whatsappUrl =
                                  "whatsapp://send?phone=${eachWorker!.phone}&text=مرحبا أتواصل معك عبر منصة مقاولون ";
                              launchUrl(Uri.parse(whatsappUrl));
                            },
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
                              style: MyStyles.textMedium
                                  .copyWith(fontSize: 12.r, fontFamily: 'font11'),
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
                                              style: MyStyles.textsmall.copyWith(
                                                  color: Colors.orangeAccent,fontSize: 13.r),
                                            ),
                                          ),
                                          SizedBox(
                                              width: 290.w,
                                              child: Text(
                                                comments[idx].body,
                                                style: MyStyles.textsmall.copyWith(fontSize: 12.r),
                                                textAlign: TextAlign.end,
                                              )),
                                        ],
                                      ),
                                      SizedBox(
                                        width: 10.w,
                                      ),
                                      CircleAvatar(
                                        radius: 25.r,
                                        backgroundColor: Colors.white54,
                                        backgroundImage: comments[idx]
                                                .commenterImageUrl
                                                .isEmpty
                                            ? const AssetImage(
                                                    'assets/images/owner1.png')
                                                as ImageProvider
                                            : NetworkImage(
                                                comments[idx].commenterImageUrl,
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
                    if (currentUser.wasCustomer)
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
                                          style: MyStyles.textsmall.copyWith(fontSize: 11.r),
                                          textAlign: TextAlign.end,
                                        ))),
                                  ],
                                ),
                                SizedBox(
                                  width: 9.w,
                                ),
                                Container(
                                  height: 1650.h,
                                  width: 130.w,
                                  decoration: BoxDecoration(
                                      borderRadius: BorderRadius.circular(20.r),
                                      image: DecorationImage(
                                          image: NetworkImage(
                                              projects[idx].imageUrl),
                                          fit: BoxFit.cover)),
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

  Column buildgoodsSliver() {
    return Column(
            children: [
              buildSliverAppBar('معرض المنتجات'),
              SliverToBoxAdapter(
                child: Container(
                    height: 750.h,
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
                    child: eachWorker!.goods.isEmpty
                        ? Center(
                            child: Text(
                              '...... لا يوجد منتجات للبيع حتى الأن',
                              style: MyStyles.textsmall,
                            ),
                          )
                        : GridView.builder(
                            physics: eachWorker!.projects.isEmpty
                                ? const NeverScrollableScrollPhysics()
                                : null,
                            shrinkWrap: true,
                            padding: EdgeInsets.only(top: 15.h),
                            gridDelegate:
                                SliverGridDelegateWithFixedCrossAxisCount(
                              crossAxisCount: 2,
                              crossAxisSpacing: 20.w,
                              mainAxisSpacing: 20.h,
                            ),
                            itemBuilder: (ctx, idx) => Container(
                              decoration: BoxDecoration(
                                  borderRadius: BorderRadius.circular(20.r),
                                  color: Colors.black54,
                                  image: DecorationImage(
                                    image: NetworkImage(
                                      workerGoods[idx].imagesUrl,
                                    ),
                                    fit: BoxFit.cover,
                                  )),
                              child: Column(
                                mainAxisAlignment: MainAxisAlignment.end,
                                children: [
                                  Container(
                                    height: 80.h,
                                    width: 190.w,
                                    decoration: BoxDecoration(
                                      borderRadius: BorderRadius.circular(20.r),
                                      color: Colors.black87,
                                    ),
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.center,
                                      mainAxisAlignment: MainAxisAlignment.center,
                                      children: [
                                        SizedBox(
                                          height: 5.h,
                                        ),
                                        Container(
                                            padding: EdgeInsets.symmetric(
                                                horizontal: 5.w),
                                            alignment:
                                                AlignmentDirectional.center,
                                            width: 185.w,
                                            child: SingleChildScrollView(
                                              scrollDirection: Axis.horizontal,
                                              reverse: true,
                                              child: Text(
                                                workerGoods[idx].name,
                                                style: MyStyles.textsmall,
                                              ),
                                            )),
                                        SizedBox(
                                          height: 5.h,
                                        ),
                                        Container(
                                            alignment:
                                                AlignmentDirectional.center,
                                            width: 180.w,
                                            child: Text(
                                              workerGoods[idx].price,
                                              style: MyStyles.textsmall.copyWith(
                                                  color: const Color.fromRGBO(
                                                      231, 93, 93, 1.0)),
                                            )),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            itemCount: workerGoods.length,
                          )),
              ),
            ],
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
                contentPadding: EdgeInsets.only(left: 17.w),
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
                      RateModel rateModel = RateModel(
                        rateAdderPhone: currentUser.phone,
                        date: DateTime.now().toString(),
                        rate: rate,
                      );
                      wasAddingRating = true;
                      setTheState();
                      eachWorker!.assessments.add(rateModel.toJson());
                      if (checkConfesssion) {
                        await BlocProvider.of<UsersCubit>(context)
                            .addRatingsFromCubit(
                                workerToBeRated: eachWorker!,
                                rateModel: rateModel);

                        setWorkerRating();
                        wasAddingRating = false;
                        showRateBar = false;
                        setTheState();
                        showDoneToast('شكرا علي تقيمك', context);
                      } else {
                        showAlertToast('برجاء الموافقه علي شرط القسم', context);
                      }
                      wasAddingRating = false;
                      setState(() {});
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
                if (commentController.text.split(' ').length < 40 &&
                    commentController.text.isNotEmpty) {
                  CommentModel commentModel = CommentModel(
                    body: commentController.text,
                    date: DateTime.now().toString(),
                    commenterName: currentUser.name,
                    commenterImageUrl: currentUser.imageUrl,
                  );
                  widget.worker.comments.add(commentModel.toJson());
                  BlocProvider.of<UsersCubit>(context)
                      .addCommentToWorkerFromCubit(
                    commentModel: commentModel,
                    workerPhone: eachWorker!.phone,
                  );

                  comments.add(commentModel);
                  comments.sort(
                    (a, b) => b.date.compareTo(a.date),
                  );

                  setState(() {});
                  if (comments.length > 2) {
                    scrollController.animateTo(
                        scrollController.position.minScrollExtent,
                        duration: const Duration(milliseconds: 700),
                        curve: Curves.linear);
                  }
                  Navigator.of(context).pop();
                  showDoneToast('تم إضافه التعليق بنجاح', context);
                } else {
                  showAlertToast(
                      'يجب أن لا يتعدى التعليق 40 كلمه أو يكون فارغا', context);
                }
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
            padding: EdgeInsets.only(top: 5.h),
            child: FittedBox(
              child: Text(
                title,
                textAlign: TextAlign.center,
                overflow: TextOverflow.ellipsis,
                style: MyStyles.textMedium
                    .copyWith(fontSize: 13.r, fontFamily: 'font11'),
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
