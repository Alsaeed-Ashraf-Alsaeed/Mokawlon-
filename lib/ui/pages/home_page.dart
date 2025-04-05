import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_phoenix/flutter_phoenix.dart';
import 'package:flutter_rating_bar/flutter_rating_bar.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';
import 'package:marquee/marquee.dart';
import 'package:path/path.dart' as path;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/goodes_page.dart';
import 'package:real_state/ui/pages/workers_by_ratings_oage.dart';
import 'package:real_state/ui/pages/workers_page.dart';
import 'package:real_state/ui/widgets/custom_textformfield.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../data.dart';
import '../../data/models/company_model.dart';
import '../../data/web_services/users_firestore/Users_firestore.dart';
import 'asked_services_page.dart';
import 'full_good_page.dart';

class HomePage extends StatefulWidget {
  const HomePage({Key? key, required this.phone}) : super(key: key);
  final String phone;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  UserModel? userModel;
  late UsersCubit usersCubit;
  List<GoodModel> goods2 = [];
  bool tapping = false;
  List<AskedService> askedServices = [];
  List<UserModel> workersByRatings = [];

  bool wasAddingService = false;
  bool wasUploadingImage = false;
  String userName = '';
  String userImageUrl = '';
  String projectImageUrl = '';
  bool wasUpdatingName = false;
  bool wasTypingName = false;
  bool openUpdateNameBar = false;
  bool openUpdateServiceBar = false;
  bool openUpdateGoodBar = false;
  bool openUpdateHourEateBar = false;
  bool openUpdateAboutMeBar = false;
  bool openUpdateAddJobsDoneBar = false;
  bool openCommissionBar = false;
  bool wasLargeEquipment = false;
  bool showUserServices = false;
  bool openAskForServiceBar = false;
  bool isSiginingOut = false;
  TextEditingController nameController = TextEditingController();
  TextEditingController serviceController = TextEditingController();
  TextEditingController goodNameController = TextEditingController();
  TextEditingController goodPriceController = TextEditingController();
  TextEditingController hourRateController = TextEditingController();
  TextEditingController aboutMeController = TextEditingController();
  TextEditingController projectNameController = TextEditingController();
  TextEditingController projectCommentController = TextEditingController();
  TextEditingController commissonController = TextEditingController();
  TextEditingController askForServiceController = TextEditingController();
  GlobalKey<ScaffoldState> scafKey = GlobalKey();

  String goodImageUrl = '';
  double commession = 0;
  bool showAddGoodFields = false;
  bool wasAddingGood = false;
  bool wasUploadingGoodImage = false;
  bool wasUpdatingHourRate = false;
  bool wasUpdatingAboutMe = false;
  bool wasUpdatingJobsDone = false;
  bool wasUloadingProjectImage = false;
  bool showCommissionPromiseAgain = true;
  bool wasUploadingAskedService = false;

  bool wasCustomer() {
    return userModel!.wasCustomer;
  }

  void setCurrentUserData() async {
    userModel = await usersCubit.getCurrentUserData(widget.phone)!;
  }

  @override
  void initState() {
    usersCubit = BlocProvider.of<UsersCubit>(context);
    setCurrentUserData();
    usersCubit.paginateAllGoods();
    usersCubit.paginateAllAskedServices();
    usersCubit.paginateAllWorkersByRatings(true);
    // subscribeToTopicServices();
    showCommissonPromise(null, null);
    // showNotificationRequest();
    super.initState();
  }

  void setTheState() {
    setState(() {});
  }

  bool navigated = false;

  @override
  Widget build(BuildContext context) {
    return WillPopScope(
      onWillPop: () async {
        bool pop = false;
        await showModalBottomSheet(
            backgroundColor: Colors.white54.withOpacity(0),
            context: context,
            builder: (ctx) => Container(
                  decoration: BoxDecoration(
                      color: MyStyles.c1,
                      borderRadius: BorderRadius.only(
                        topRight: Radius.circular(20.r),
                        topLeft: Radius.circular(20.r),
                      )),
                  height: 200.h,
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(
                        'هل تود بالفعل الخروج ؟',
                        style: MyStyles.textMedium.copyWith(color: MyStyles.c2),
                      ),
                      SizedBox(
                        height: 20.h,
                      ),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          SizedBox(
                            height: 30.h,
                            width: 80.w,
                            child: ElevatedButton(
                              style: ElevatedButton.styleFrom(
                                backgroundColor: MyStyles.c2,
                              ),
                              child: Text(
                                "نعم",
                                style: MyStyles.textsmall,
                              ),
                              onPressed: () {
                                Navigator.of(context).pop();
                                pop = true;
                              },
                            ),
                          ),
                          SizedBox(
                            width: 40.w,
                          ),
                          SizedBox(
                            height: 30.h,
                            width: 80.w,
                            child: ElevatedButton(
                              style: ElevatedButton.styleFrom(
                                backgroundColor: MyStyles.c2,
                              ),
                              child: Text("لا", style: MyStyles.textsmall),
                              onPressed: () {
                                Navigator.of(context).pop();
                                pop = false;
                              },
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ));
        return pop;
      },
      child: Scaffold(
        key: scafKey,
        endDrawer: buildDrawer(),
        body: Container(
          height: 800.h,
          width: 400.w,
          color: MyStyles.c1,
          padding: EdgeInsets.symmetric(vertical: 10.h, horizontal: 0.w),
          child: ListView(
            padding: EdgeInsets.zero,
            children: [
              SizedBox(
                height: 27.h,
              ),
              SizedBox(
                height: 70.h,
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    Expanded(child: SizedBox()),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        SizedBox(
                          height: 8.h,
                        ),
                        Text(
                          userName,
                          style:
                              MyStyles.textsmall.copyWith(color: MyStyles.c2),
                        ),
                      ],
                    ),
                    BlocBuilder<UsersCubit, UserStates>(
                        builder: (context, states) {
                      return InkWell(
                        onTap: () {
                          scafKey.currentState!.openEndDrawer();
                        },
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            if (userModel != null)
                              Column(
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  SizedBox(
                                    height: 10.h,
                                  ),
                                  Text(
                                    userModel!.name,
                                    style: MyStyles.textsmall.copyWith(
                                        color: MyStyles.c2, fontSize: 13),
                                  ),
                                  SizedBox(
                                    height: 2.h,
                                  ),
                                  if (wasCustomer())
                                    SizedBox(
                                      height: 20.h,
                                      width: 100.w,
                                      child: ElevatedButton(
                                          style: ElevatedButton.styleFrom(
                                            backgroundColor: MyStyles.c2,
                                          ),
                                          onPressed: () {
                                            scafKey.currentState!
                                                .openEndDrawer();
                                            openAskForServiceBar = true;
                                            setState(() {});
                                          },
                                          child: Text(
                                            'طلب خدمة',
                                            style: MyStyles.textsmall,
                                          )),
                                    ),
                                ],
                              ),
                            CircleAvatar(
                              backgroundColor: MyStyles.c1,
                              radius: 40.r,
                              child: Center(
                                child: Container(
                                  decoration: BoxDecoration(
                                    boxShadow: const [
                                      BoxShadow(
                                        color: Colors.black87,
                                        blurRadius: 7,
                                        offset: Offset(3, 5), // Shadow position
                                      ),
                                    ],
                                    borderRadius: BorderRadius.circular(200.r),
                                  ),
                                  child: userModel == null
                                      ? const SizedBox()
                                      : CircleAvatar(
                                          radius: 25.r,
                                          backgroundColor: MyStyles.c2,
                                          backgroundImage:
                                              userModel!.imageUrl.isEmpty
                                                  ? AssetImage(
                                                      userModel!.wasCustomer
                                                          ? 'assets/images/owner1.png'
                                                          : 'assets/images/default.png',
                                                    ) as ImageProvider
                                                  : NetworkImage(
                                                      userModel!.imageUrl),
                                        ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      );
                    }),
                  ],
                ),
              ),
              SizedBox(
                height: 5.h,
              ),
              Center(
                child: Container(
                  constraints: const BoxConstraints(),
                  height: 150.h,
                  width: 392.w,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(9.r),
                    boxShadow: const [
                      BoxShadow(
                        color: Colors.black87,
                        blurRadius: 8,
                        offset: Offset(3, 6), // Shadow position
                      ),
                    ],
                    image: const DecorationImage(
                      image: AssetImage('assets/images/back.jpg'),
                      fit: BoxFit.cover,
                    ),
                    color: MyStyles.c2,
                  ),
                  child: Column(
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: [
                        SizedBox(
                          height: 9.h,
                        ),
                        Image.asset(
                          'assets/images/main_logo.png',
                          width: 90.w,
                          height: 80.h,
                          fit: BoxFit.cover,
                        ),
                        SizedBox(
                          height: 10.h,
                        ),
                        SizedBox(
                          width: 380.w,
                          height: 30.h,
                          child: Marquee(
                            text:
                                'مقاولون        مهندسون         فنيون        مشاريع        منتجات         خدمات          بيع           شراء          ',
                            scrollAxis: Axis.horizontal,
                            textDirection: TextDirection.rtl,
                            velocity: 20,
                            style: TextStyle(
                                fontWeight: FontWeight.bold,
                                color: Colors.white,
                                fontSize: 17.r),
                          ),
                        ),
                      ]),
                ),
              ),
              SizedBox(
                height: 15.h,
              ),
              Text(
                '   الخدمات ',
                textAlign: TextAlign.end,
                style: MyStyles.textMedium.copyWith(
                  color: MyStyles.c2,
                  fontSize: 20.r,
                ),
              ),
              buildServicesListView(context),
              Row(
                children: [
                  InkWell(
                    onTap: () {
                      Navigator.of(context).push(MaterialPageRoute(
                          builder: (ctx) => BlocProvider.value(
                              value: usersCubit,
                              child: const AskedServicesPage())));
                    },
                    child: Text(
                      '< عرض المزيد',
                      style: MyStyles.textsmall.copyWith(
                        color: MyStyles.c2,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                  const Expanded(child: SizedBox()),
                  Text(
                    '  المشاريع المعروضة ',
                    textAlign: TextAlign.end,
                    style: MyStyles.textMedium.copyWith(
                      color: MyStyles.c2,
                      fontSize: 20.r,
                    ),
                  ),
                ],
              ),
              buildAskedServicesListView(context),
              Row(
                children: [
                  InkWell(
                    onTap: () {
                      Navigator.of(context).push(
                        MaterialPageRoute(
                            builder: (ctx) => BlocProvider.value(
                                  value: usersCubit,
                                  child: const GoodsPage(),
                                )),
                      );
                    },
                    child: Text(
                      '< عرض المزيد',
                      style: MyStyles.textsmall.copyWith(
                        color: MyStyles.c2,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                  const Expanded(child: SizedBox()),
                  Text(
                    '   معرض المنتجات ',
                    textAlign: TextAlign.end,
                    style: MyStyles.textMedium.copyWith(
                      color: MyStyles.c2,
                      fontSize: 20.r,
                    ),
                  ),
                ],
              ),
              buildGoodsListView(context),
              Row(
                children: [
                  InkWell(
                    onTap: () {
                      Navigator.of(context).push(
                        MaterialPageRoute(
                            builder: (ctx) => BlocProvider.value(
                                  value: usersCubit,
                                  child: const WorkersByRatingPage(),
                                )),
                      );
                    },
                    child: Text(
                      '< عرض المزيد',
                      style: MyStyles.textsmall.copyWith(
                        color: MyStyles.c2,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                  const Expanded(child: SizedBox()),
                  Text('الأفضل تَقْيِيمَا',
                      textAlign: TextAlign.end,
                      style: MyStyles.textMedium.copyWith(
                        color: MyStyles.c2,
                        fontSize: 20.r,
                      )),
                ],
              ),
              buildRatedWorkersListView(),
            ],
          ),
        ),
      ),
    );
  }

  Widget buildServicesListView(BuildContext context) {
    return SizedBox(
      height: 70.h,
      child: ListView.separated(
        reverse: true,
        separatorBuilder: (ctx, idx) => SizedBox(
          width: 0.w,
        ),
        scrollDirection: Axis.horizontal,
        itemCount: jobs.length,
        padding: EdgeInsets.zero,
        itemBuilder: (ctx, idx) => InkWell(
          onTap: () {
            Navigator.of(context).push(
              MaterialPageRoute(
                  builder: (ctx) => BlocProvider.value(
                        value: usersCubit,
                        child: WorkersPage(
                          job: jobs[idx],
                        ),
                      )),
            );
          },
          child: Container(
            margin: EdgeInsets.symmetric(horizontal: 9.w, vertical: 9.h),
            clipBehavior: Clip.antiAliasWithSaveLayer,
            decoration: BoxDecoration(
              image: const DecorationImage(
                  image: AssetImage(
                    'assets/images/back.jpg',
                  ),
                  fit: BoxFit.cover),
              boxShadow: const [
                BoxShadow(
                  color: Colors.black87,
                  blurRadius: 8,
                  offset: Offset(3, 6), // Shadow position
                ),
              ],
              borderRadius: BorderRadius.circular(10.r),
              color: MyStyles.c2,
            ),
            height: 50.h,
            width: 90.w,
            alignment: AlignmentDirectional.center,
            child: Text(
              jobs[idx],
              style: MyStyles.textMedium.copyWith(fontSize: 13.r),
              textAlign: TextAlign.center,
            ),
          ),
        ),
      ),
    );
  }

  Widget buildGoodsListView(BuildContext context) {
    return BlocBuilder<UsersCubit, UserStates>(buildWhen: ((previous, current) {
      if (current is UserGoodsStates) {
        return true;
      } else {
        return false;
      }
    }), builder: (context, states) {
      if (states is UserGoodsStates) {
        goods2 = states.goods;
        return SizedBox(
          height: 110.h,
          child: ListView.separated(
            separatorBuilder: (ctx, idx) => SizedBox(
              width: 15.w,
            ),
            reverse: true,
            scrollDirection: Axis.horizontal,
            itemCount: goods2.length,
            padding: EdgeInsets.zero,
            itemBuilder: (ctx, idx) => InkWell(
              onTap: () {
                Navigator.of(context).push(MaterialPageRoute(
                    builder: (ctx) => FullGoodPage(
                          good: goods2[idx],
                        )));
              },
              child: Stack(
                children: [
                  Container(
                    clipBehavior: Clip.antiAliasWithSaveLayer,
                    margin: EdgeInsets.only(right: idx == 0 ? 10.w : 0),
                    decoration: BoxDecoration(
                      boxShadow: const [
                        BoxShadow(
                          color: Colors.black87,
                          blurRadius: 8,
                          offset: Offset(3, 6), // Shadow position
                        ),
                      ],
                      borderRadius: BorderRadius.circular(10.r),
                      color: MyStyles.c2,
                    ),
                    height: 100.h,
                    width: 96.w,
                    child: FadeInImage(
                      image: NetworkImage(
                        goods2[idx].imagesUrl,
                      ),
                      fit: BoxFit.cover,
                      placeholder:
                          const AssetImage('assets/images/loading2.gif'),
                    ),
                  ),
                  Positioned(
                    top: 56.h,
                    child: Container(
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.only(
                          bottomRight: Radius.circular(10.r),
                          bottomLeft: Radius.circular(10.r),
                          topRight: Radius.circular(5.r),
                          topLeft: Radius.circular(5.r),
                        ),
                        color: Colors.black87,
                      ),
                      width: 96.w,
                      height: 45.h,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.center,
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Container(
                            padding: EdgeInsets.symmetric(horizontal: 3.w),
                            width: 90.w,
                            child: Text(
                              goods2[idx].name,
                              overflow: TextOverflow.ellipsis,
                              style:
                                  MyStyles.textMedium.copyWith(fontSize: 10.r),
                              textAlign: TextAlign.center,
                            ),
                          ),
                          SizedBox(
                            width: 80,
                            child: Text(
                              goods2[idx].price,
                              overflow: TextOverflow.ellipsis,
                              style:
                                  MyStyles.textMedium.copyWith(fontSize: 10.r),
                              textAlign: TextAlign.center,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      } else {
        return Center(
            child: SizedBox(
          height: 110.h,
        ));
      }
    });
  }

  Widget buildAskedServicesListView(BuildContext context) {
    return BlocBuilder<UsersCubit, UserStates>(buildWhen: ((previous, current) {
      if (current is CustomersAskedServices) {
        return true;
      } else {
        return false;
      }
    }), builder: (context, states) {
      if (states is CustomersAskedServices) {
        askedServices = states.askedServices;
        return SizedBox(
          height: 150.h,
          child: ListView.separated(
            separatorBuilder: (ctx, idx) => SizedBox(width: 10.w),
            reverse: true,
            scrollDirection: Axis.horizontal,
            itemCount: askedServices.length,
            padding: EdgeInsets.zero,
            itemBuilder: (ctx, idx) => InkWell(
              onTap: () {

                if(!isGuestUser){
                  Navigator.of(context).push(MaterialPageRoute(
                      builder: (ctx) => BlocProvider.value(
                          value: usersCubit,
                          child: FullAskedServcePoge(
                              askedService: askedServices[idx]))));
                }

                showToast('الرجاء تسجيل الدخول للوصول إلى هذه الصفحة');


              },
              child: Container(
                clipBehavior: Clip.antiAliasWithSaveLayer,
                padding: EdgeInsets.all(5.r),
                margin: EdgeInsets.only(
                  right: idx == 0 ? 13.w : 7.w,
                  bottom: 10.h,
                ),
                decoration: BoxDecoration(
                  boxShadow: const [
                    BoxShadow(
                      color: Colors.black87,
                      blurRadius: 8,
                      offset: Offset(3, 6), // Shadow position
                    ),
                  ],
                  image: const DecorationImage(
                    image: AssetImage('assets/images/back.jpg'),
                    fit: BoxFit.cover,
                  ),
                  borderRadius: BorderRadius.circular(10.r),
                  color: MyStyles.c2,
                ),
                width: 145.w,
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        SizedBox(
                          width: 90.w,
                          child: Text(
                            askedServices[idx].customerName,
                            style: MyStyles.textsmall.copyWith(fontSize: 12.r),
                            textAlign: TextAlign.end,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        SizedBox(
                          width: 3.w,
                        ),
                        CircleAvatar(
                          backgroundColor: Colors.black54,
                          radius: 20.r,
                          backgroundImage:
                              askedServices[idx].customerImageUrl.isEmpty
                                  ? const AssetImage('assets/images/owner1.png')
                                      as ImageProvider
                                  : NetworkImage(
                                      askedServices[idx].customerImageUrl),
                        ),
                      ],
                    ),
                    SizedBox(
                      height: 5.h,
                    ),
                    Container(
                      padding: EdgeInsets.all(5.r),
                      decoration: BoxDecoration(
                        color: Colors.black26,
                        borderRadius: BorderRadius.circular(5.r),
                      ),
                      width: 165.w,
                      height: 90.h,
                      constraints: BoxConstraints(
                        maxHeight: 80.h,
                      ),
                      child: Text(
                        askedServices[idx].serviceDetails,
                        style: MyStyles.textsmall.copyWith(fontSize: 12.r),
                        textAlign: TextAlign.end,
                        overflow: TextOverflow.ellipsis,
                        maxLines: 3,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      } else {
        return Center(
            child: SizedBox(
          height: 140.h,
        ));
      }
    });
  }

  Widget buildRatedWorkersListView() {
    return BlocBuilder<UsersCubit, UserStates>(buildWhen: ((previous, current) {
      if (current is WorkersByRatingStates) {
        return true;
      } else {
        return false;
      }
    }), builder: (context, states) {
      if (states is WorkersByRatingStates) {
        workersByRatings = states.workersByRating;

        return SizedBox(
          height: 200.h,
          child: ListView.separated(
            padding: EdgeInsets.zero,
            reverse: true,
            itemCount: workersByRatings.length,
            scrollDirection: Axis.horizontal,
            itemBuilder: (ctx, idx) => InkWell(
              onTap: () {
                Navigator.of(context).push(MaterialPageRoute(
                    builder: (ctx) =>
                        EachWorkerPage(worker: workersByRatings[idx])));
              },
              child: Stack(
                children: [
                  Container(
                    clipBehavior: Clip.antiAliasWithSaveLayer,
                    height: 185.h,
                    width: 170.w,
                    decoration: BoxDecoration(
                      boxShadow: const [
                        BoxShadow(
                          color: Colors.black87,
                          blurRadius: 8,
                          offset: Offset(3, 6), // Shadow position
                        ),
                      ],
                      borderRadius: BorderRadius.circular(25.r),
                      color: const Color.fromRGBO(241, 237, 237, 1.0),
                    ),
                    margin:
                        EdgeInsets.symmetric(horizontal: 5.w, vertical: 8.h),
                    child: workersByRatings[idx].imageUrl.isEmpty
                        ? Image.asset('assets/images/default.png')
                        : Image.network(
                            workersByRatings[idx].imageUrl,
                            fit: BoxFit.cover,
                          ),
                  ),
                  Positioned(
                    bottom: 8,
                    right: 4,
                    child: Container(
                      decoration: BoxDecoration(
                        color: Colors.black87,
                        borderRadius: BorderRadius.vertical(
                          top: Radius.circular(15.r),
                          bottom: Radius.circular(25.r),
                        ),
                      ),
                      height: 80.h,
                      width: 170.w,
                      child: SingleChildScrollView(
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          crossAxisAlignment: CrossAxisAlignment.center,
                          children: [
                            SizedBox(
                              height: 10.h,
                            ),
                            Container(
                              padding: EdgeInsets.symmetric(horizontal: 7.w),
                              height: 20.h,
                              child: Text(
                                workersByRatings[idx].name,
                                overflow: TextOverflow.ellipsis,
                                style:
                                    MyStyles.textsmall.copyWith(fontSize: 13.r),
                              ),
                            ),
                            SizedBox(
                              height: 3.h,
                            ),
                            Container(
                              width: 160.w,
                              alignment: Alignment.center,
                              child: Text(
                                workersByRatings[idx].services.join('  *  '),
                                style: MyStyles.textsmall.copyWith(
                                    color: Colors.white54, fontSize: 12.r),
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                            SizedBox(
                              height: 3.h,
                            ),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Text(
                                  workersByRatings[idx].assessments.isEmpty
                                      ? ''
                                      : '${workersByRatings[idx].commulativeRating!.toStringAsPrecision(2)} ',
                                  style: MyStyles.textsmall.copyWith(
                                      color: Colors.orangeAccent,
                                      fontSize: 14.r),
                                ),
                                workersByRatings[idx].assessments.isEmpty
                                    ? Text('لا يوجد تقيمات حتي الأن',
                                        style: MyStyles.textsmall.copyWith(
                                            color: Colors.orangeAccent,
                                            fontSize: 15.r))
                                    : RatingBar.builder(
                                        textDirection: TextDirection.rtl,
                                        ignoreGestures: true,
                                        initialRating: (double.parse(
                                            workersByRatings[idx]
                                                .commulativeRating!
                                                .toString())),
                                        itemSize: 15.r,
                                        unratedColor: Colors.white54,
                                        minRating: 0,
                                        direction: Axis.horizontal,
                                        allowHalfRating: true,
                                        itemCount: 5,
                                        itemPadding: const EdgeInsets.symmetric(
                                            horizontal: 2.0),
                                        itemBuilder: (context, _) => Icon(
                                          Icons.star,
                                          color: Colors.amber,
                                          size: 10.r,
                                        ),
                                        onRatingUpdate: (rating) {},
                                      ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            separatorBuilder: (ctx, idx) => SizedBox(
              width: 10.w,
            ),
          ),
        );
      } else {
        return Center(
          child: Column(
            children: [
              SizedBox(
                height: 100.h,
              ),
              CircularProgressIndicator(
                color: MyStyles.c2,
              ),
            ],
          ),
        );
      }
    });
  }

  Widget buildDrawer() {
    return BlocBuilder<UsersCubit, UserStates>(buildWhen: ((previous, current) {
      if (current is UserDataStates) {
        return true;
      } else {
        return false;
      }
    }), builder: (context, states) {
      return Drawer(
        width: 300.w,
        backgroundColor: MyStyles.c1,
        child: SingleChildScrollView(
          child: SizedBox(
            height: 800.h,
            child: Center(
              child: SingleChildScrollView(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.start,
                  children: [
                    Container(
                      height: 340.h,
                      decoration: BoxDecoration(
                        boxShadow: const [
                          BoxShadow(
                            color: Colors.black87,
                            blurRadius: 8,
                            offset: Offset(3, 6), // Shadow position
                          ),
                        ],
                        image: const DecorationImage(
                          image: AssetImage('assets/images/back.jpg'),
                          fit: BoxFit.cover,
                        ),
                        borderRadius: BorderRadius.only(
                          bottomLeft: Radius.circular(40.r),
                          bottomRight: Radius.circular(40.r),
                        ),
                      ),
                      child: Column(
                        children: [
                          SizedBox(
                            height: 35.h,
                          ),
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisAlignment: MainAxisAlignment.end,
                            children: [
                              Column(
                                mainAxisAlignment: MainAxisAlignment.start,
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  if (userModel!.wasCustomer)
                                    SizedBox(
                                      height: 40.h,
                                    ),
                                  SizedBox(
                                    height: 5.h,
                                  ),
                                  buildUserRowData(
                                      userModel!.name, Icons.person, 15),
                                  SizedBox(height: 9.h),
                                  if (userModel!.wasCustomer)
                                    SizedBox(
                                      height: 10.h,
                                    ),
                                  buildUserRowData(
                                      userModel!.phone, Icons.phone, 12),
                                  SizedBox(
                                    height: 2.h,
                                  ),
                                  if (!wasCustomer())
                                    buildUserRowData(
                                      userModel!.services.join(' * '),
                                      Icons.home_repair_service_sharp,
                                      12,
                                    ),
                                  SizedBox(
                                    height: 2.h,
                                  ),
                                  if (!wasCustomer())
                                    Row(
                                      children: [
                                        Text(
                                          'ريال \\ الساعه',
                                          style: MyStyles.textsmall,
                                        ),
                                        Text(
                                          userModel!.hourlyRate,
                                          style: MyStyles.textsmall,
                                        ),
                                        Icon(
                                          Icons.attach_money_outlined,
                                          size: 20.r,
                                          color: Colors.blueGrey,
                                        )
                                      ],
                                    ),
                                ],
                              ),
                              SizedBox(
                                width: 10.w,
                              ),
                              Stack(
                                children: [
                                  Container(
                                    margin: EdgeInsets.all(5.r),
                                    height: 90.h,
                                    width: 90.w,
                                    clipBehavior: Clip.antiAliasWithSaveLayer,
                                    decoration: const BoxDecoration(
                                      color: Colors.black54,
                                      shape: BoxShape.circle,
                                    ),
                                    child: userModel!.imageUrl.isEmpty
                                        ? Image.asset(
                                            userModel!.wasCustomer
                                                ? 'assets/images/owner1.png'
                                                : 'assets/images/const.png',
                                            fit: BoxFit.contain,
                                          )
                                        : Image.network(
                                            userModel!.imageUrl,
                                            fit: BoxFit.contain,
                                          ),
                                  ),
                                  if (wasUploadingImage == false)
                                    Positioned(
                                      bottom: 1.h,
                                      child: InkWell(
                                        onTap: () async {
                                          wasUploadingImage = true;
                                          setState(() {});
                                          await BlocProvider.of<UsersCubit>(
                                                  context)
                                              .updateProfileImageUrl()
                                              .onError((e, s) async {
                                            wasUploadingImage = false;
                                            setState(() {});
                                          });
                                          wasUploadingImage = false;
                                          setState(() {});
                                        },
                                        child: CircleAvatar(
                                          backgroundColor: Colors.black87,
                                          radius: 20.r,
                                          child: Icon(
                                            Icons.add_a_photo,
                                            size: 25.r,
                                            color: Colors.orange,
                                          ),
                                        ),
                                      ),
                                    ),
                                  if (wasUploadingImage)
                                    const Center(
                                      child: CircularProgressIndicator(
                                        color: Colors.deepOrangeAccent,
                                      ),
                                    ),
                                ],
                              ),
                              SizedBox(
                                width: 5.w,
                              ),
                            ],
                          ),
                          SizedBox(
                            height: 10.h,
                          ),
                          if (!wasCustomer())
                            Container(
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.vertical(
                                    top: Radius.circular(20.r),
                                    bottom: Radius.circular(20.r)),
                                color: Colors.black26,
                              ),
                              height: 135.h,
                              width: 330.w,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.center,
                                children: [
                                  Text(
                                    ' .... نبذة عني ....',
                                    style: MyStyles.textsmall.copyWith(
                                        color: Colors.white, fontSize: 12.r),
                                  ),
                                  SizedBox(
                                    height: 5.h,
                                  ),
                                  SizedBox(
                                    width: 280.w,
                                    height: 100.h,
                                    child: SingleChildScrollView(
                                      child: Text(
                                        userModel!.aboutMe.isEmpty
                                            ? 'قم بأضافه نبذه عنك لكي تصل إلي أصحاب العمل'
                                            : userModel!.aboutMe,
                                        style: MyStyles.textsmall.copyWith(
                                            color: Colors.white,
                                            fontSize: 12.r),
                                        textAlign: TextAlign.center,
                                        textDirection: TextDirection.rtl,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          if (wasCustomer())
                            SizedBox(
                              height: 125.h,
                            ),
                        ],
                      ),
                    ),
                    SizedBox(
                      height: 30.h,
                    ),
                    Container(
                      decoration: BoxDecoration(
                        boxShadow: const [
                          BoxShadow(
                            color: Colors.black87,
                            blurRadius: 8,
                            offset: Offset(3, 6), // Shadow position
                          ),
                        ],
                        image: const DecorationImage(
                          image: AssetImage('assets/images/back.jpg'),
                          fit: BoxFit.cover,
                        ),
                        borderRadius: BorderRadius.only(
                          topRight: Radius.circular(40.r),
                          topLeft: Radius.circular(40.r),
                        ),
                      ),
                      child: Container(
                        width: 350.w,
                        padding:
                            EdgeInsets.only(left: 3.w, right: 1.w, top: 20.h),
                        constraints: BoxConstraints(
                          minHeight: 435.h,
                        ),
                        child: SingleChildScrollView(
                          physics: const NeverScrollableScrollPhysics(),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.center,
                            children: [
                              if (!wasCustomer()) buildCommissonColum(),
                              SizedBox(
                                height: 5.h,
                              ),
                              buildAnimatedColum(
                                icon: Icons.drive_file_rename_outline,
                                fieldBool: openUpdateNameBar,
                                onTap: () {
                                  openUpdateNameBar =
                                      openUpdateNameBar == false ? true : false;
                                  setTheState();
                                },
                                height: 140.h,
                                text: 'عدل الأسم من هنا',
                                controller: nameController,
                                hint: 'الأسم الجديد هنا',
                                column: Column(
                                  children: [
                                    if (wasUpdatingName == false)
                                      buildDrawerButton(
                                        text: 'تعديل الأسم',
                                        icon: (Icons.edit),
                                        width: 140.w,
                                        onTap: () async {
                                          if (nameController.text.length < 3) {
                                            showToast(
                                              'يجب ان لا يقل الأسم عن 3 أحرف',
                                              position: StyledToastPosition.top,
                                              context: context,
                                              backgroundColor: Colors.red,
                                              duration:
                                                  const Duration(seconds: 3),
                                            );
                                          } else {
                                            wasUpdatingName = true;
                                            setState(() {});
                                            await BlocProvider.of<UsersCubit>(
                                                    context)
                                                .updateNameFromCubit(
                                                    context: context,
                                                    name: nameController.text,
                                                    phone: widget.phone);
                                            userName = nameController.text;
                                            nameController.clear();
                                            wasUpdatingName = false;
                                            setState(() {});
                                          }
                                        },
                                      ),
                                    if (wasUpdatingName)
                                      const CircularProgressIndicator(
                                        color: Colors.orange,
                                      ),
                                  ],
                                ),
                              ),
                              SizedBox(
                                height: 10.h,
                              ),
                              if (userModel!.wasCustomer)
                                buildAnimatedColum(
                                  fieldBool: openAskForServiceBar,
                                  onTap: () {
                                    openAskForServiceBar =
                                        openAskForServiceBar == true
                                            ? false
                                            : true;
                                    setState(() {});
                                  },
                                  text:
                                      'ماذا تريد ؟ (أطلب تنفيذ خدمة أو مشروع) ',
                                  height: 190.h,
                                  fieldHeight: 100.h,
                                  maxLines: 5,
                                  hint: 'تفاصيل الخدمة ....',
                                  controller: askForServiceController,
                                  column: Column(
                                    children: [
                                      if (wasUploadingAskedService == false)
                                        buildDrawerButton(
                                            width: 200.w,
                                            text: 'أنشر طلبك',
                                            icon: Icons.share,
                                            onTap: () async {
                                              if (askForServiceController.text
                                                      .split(' ')
                                                      .length <
                                                  3) {
                                                showAlertToast(
                                                    'لا يمكن أن تكون تفاصيل الخدمة أقل من ثلاث كلمات',
                                                    context);
                                              } else {
                                                AskedService askedService =
                                                    AskedService(
                                                        customerName:
                                                            userModel!.name,
                                                        customerImageUrl:
                                                            userModel!.imageUrl,
                                                        customerPhone:
                                                            userModel!.phone,
                                                        serviceDetails:
                                                            askForServiceController
                                                                .text,
                                                        location:
                                                            userModel!.location,
                                                        date: DateTime.now()
                                                            .toString());
                                                wasUploadingAskedService = true;
                                                setState(() {});
                                                await usersCubit
                                                    .uploadAskedService(
                                                        askedService, context);
                                                wasUploadingAskedService =
                                                    false;
                                                askForServiceController.clear();
                                                openAskForServiceBar = false;
                                                setState(() {});
                                                sendNotification();
                                              }
                                            }),
                                      if (wasUploadingAskedService == true)
                                        SizedBox(
                                          height: 40.h,
                                          width: 40.w,
                                          child:
                                              const CircularProgressIndicator(
                                            color: Colors.white,
                                          ),
                                        ),
                                    ],
                                  ),
                                  icon: Icons.home_repair_service,
                                ),
                              if (!wasCustomer())
                                buildAnimatedColum(
                                    icon: Icons.home_repair_service,
                                    fieldBool: openUpdateServiceBar,
                                    onTap: () {
                                      openUpdateServiceBar =
                                          openUpdateServiceBar == false
                                              ? true
                                              : false;
                                      setTheState();
                                    },
                                    text: 'أضف خدمة جديدة',
                                    height: 150.h,
                                    hint: ' أسم الخدمة هنا ......',
                                    controller: serviceController,
                                    column: Column(
                                      children: [
                                        SizedBox(
                                          width: 10.w,
                                        ),
                                        if (wasAddingService == false)
                                          buildDrawerButton(
                                            text: 'إضافه خدمه ',
                                            icon: (Icons.design_services),
                                            width: 140.w,
                                            onTap: () async {
                                              if (userModel!.services.length >=
                                                  10) {
                                                showAlertToast(
                                                    'لا يمكن إضافه كثر من 10 خدمات',
                                                    context);
                                              } else {
                                                if (serviceController
                                                        .text.length <
                                                    3) {
                                                  showToast(
                                                    'يجب ان لا تقل عدد الحروف عن 3 أحرف',
                                                    position:
                                                        StyledToastPosition.top,
                                                    context: context,
                                                    backgroundColor: Colors.red,
                                                    duration: const Duration(
                                                        seconds: 3),
                                                  );
                                                } else {
                                                  wasAddingService = true;
                                                  setState(() {});
                                                  await BlocProvider.of<
                                                          UsersCubit>(context)
                                                      .addNewService(
                                                          service:
                                                              serviceController
                                                                  .text
                                                                  .trim(),
                                                          context: context);
                                                  serviceController.clear();
                                                  wasAddingService = false;
                                                  setState(() {});
                                                  sendNotification();
                                                }
                                              }
                                            },
                                          ),
                                        if (wasAddingService)
                                          const CircularProgressIndicator(
                                            color: Colors.orange,
                                          ),
                                        SizedBox(
                                          height: 10.h,
                                        ),
                                      ],
                                    )),
                              SizedBox(
                                height: 10.h,
                              ),
                              if (!wasCustomer())
                                Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    InkWell(
                                      onTap: () {
                                        showUserServices =
                                            showUserServices == true
                                                ? false
                                                : true;
                                        setState(() {});
                                      },
                                      child: Icon(
                                        Icons.arrow_drop_down,
                                        size: 30.r,
                                        color: Colors.white,
                                      ),
                                    ),
                                    Text(
                                      'حذف خدمة',
                                      style: MyStyles.textsmall
                                          .copyWith(fontSize: 12.r),
                                    ),
                                    SizedBox(
                                      width: 5.w,
                                    ),
                                    Icon(
                                      Icons.delete_sweep_outlined,
                                      size: 27.r,
                                      color: Colors.white,
                                    )
                                  ],
                                ),
                              AnimatedContainer(
                                width: 280,
                                height: showUserServices ? 170.h : 0,
                                decoration: BoxDecoration(
                                  color: Colors.black54,
                                  borderRadius: BorderRadius.circular(10.r),
                                ),
                                padding: EdgeInsets.all(10.r),
                                duration: const Duration(
                                  milliseconds: 700,
                                ),
                                child: ListView.separated(
                                    separatorBuilder: (ctx, idx) => SizedBox(
                                          height: 10.h,
                                        ),
                                    itemCount: userModel!.services.length,
                                    padding: EdgeInsets.zero,
                                    itemBuilder: (ctx, idx) => Row(
                                          children: [
                                            SizedBox(
                                              width: 3.w,
                                            ),
                                            InkWell(
                                                onTap: () {
                                                  usersCubit.removeUserService(
                                                      userModel!.services[idx]);
                                                  userModel!.services
                                                      .removeWhere((e) =>
                                                          e ==
                                                          userModel!
                                                              .services[idx]);
                                                  setState(() {});
                                                },
                                                child: Icon(
                                                  Icons.delete,
                                                  size: 30.r,
                                                  color: Colors.red,
                                                )),
                                            const Expanded(child: SizedBox()),
                                            Text(
                                              userModel!.services[idx],
                                              style: MyStyles.textsmall,
                                            ),
                                            SizedBox(
                                              width: 7.w,
                                            ),
                                            Icon(
                                              Icons.circle,
                                              size: 14.r,
                                              color: Colors.white,
                                            ),
                                            SizedBox(
                                              width: 2.w,
                                            )
                                          ],
                                        )),
                              ),
                              SizedBox(
                                height: 10.h,
                              ),
                              buildAnimatedColum(
                                icon: Icons.sell,
                                fieldBool: openUpdateGoodBar,
                                onTap: () {
                                  openUpdateGoodBar =
                                      openUpdateGoodBar == false ? true : false;
                                  setTheState();
                                },
                                text: 'إضافه سلعة للبيع',
                                height: 320.h,
                                hint: 'إسم السلعة هنا بأختصار...',
                                controller: goodNameController,
                                column: Column(
                                  children: [
                                    CustomField(
                                        height: 40.h,
                                        width: 260.w,
                                        controller: goodPriceController,
                                        keyType: TextInputType.phone,
                                        hint: 'سعر السلعه',
                                        onTap: () {
                                          adjustCursor(
                                              goodPriceController, setState);
                                        }),
                                    SizedBox(
                                      height: 10.h,
                                    ),
                                    if (!wasUploadingImage)
                                      SizedBox(
                                          width: 260.w,
                                          child: ElevatedButton(
                                              style: ElevatedButton.styleFrom(
                                                  backgroundColor:
                                                      Colors.orange),
                                              onPressed: () async {
                                                wasUploadingImage = true;
                                                setState(() {});
                                                File? file;
                                                ImagePicker picker =
                                                    ImagePicker();
                                                XFile? xFile =
                                                    await picker.pickImage(
                                                        source: ImageSource
                                                            .gallery);
                                                if (xFile != null) {
                                                  String imageName =
                                                      path.basename(xFile.path);
                                                  file = File(xFile.path);
                                                  goodImageUrl =
                                                      await BlocProvider.of<
                                                                  UsersCubit>(
                                                              context)
                                                          .uploadImage(
                                                              file, imageName);
                                                }
                                                wasUploadingImage = false;
                                                setState(() {});
                                              },
                                              child: Text(
                                                'أرفق صوره للسلعه',
                                                style: TextStyle(
                                                    fontSize: 12.r,
                                                    color: Colors.black),
                                              ))),
                                    if (wasUploadingImage)
                                      LinearProgressIndicator(
                                        color: MyStyles.c1,
                                      ),
                                    Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.center,
                                      children: [
                                        Text(
                                          'هل السلعة هي معدات ثقيلة للتأجير ؟',
                                          style: MyStyles.textsmall
                                              .copyWith(fontSize: 10.r),
                                        ),
                                        SizedBox(
                                          height: 10.h,
                                        ),
                                        Transform.rotate(
                                          angle: pi,
                                          child: FittedBox(
                                            child: Switch(
                                                materialTapTargetSize:
                                                    MaterialTapTargetSize
                                                        .shrinkWrap,
                                                activeColor: Colors.white,
                                                value: wasLargeEquipment,
                                                onChanged: (val) {
                                                  wasLargeEquipment = val;
                                                  setState(() {});
                                                }),
                                          ),
                                        ),
                                      ],
                                    ),
                                    if (!wasUploadingImage)
                                      ElevatedButton(
                                          style: ElevatedButton.styleFrom(
                                              backgroundColor: Colors.orange),
                                          onPressed: () async {
                                            wasUploadingImage = true;
                                            setState(() {});
                                            if (goodImageUrl.isEmpty ||
                                                goodPriceController
                                                    .text.isEmpty ||
                                                goodNameController
                                                    .text.isEmpty) {
                                              showToast(
                                                  'يجب إضافه صوره للسلعه وعدم ترك أي الحقول فارغه',
                                                  context: context,
                                                  backgroundColor:
                                                      Colors.redAccent,
                                                  position:
                                                      StyledToastPosition.top);
                                            } else {
                                              GoodModel goodModel = GoodModel(
                                                  wasLargeEquipment:
                                                      wasLargeEquipment,
                                                  location: userModel!.location,
                                                  name: goodNameController.text
                                                      .trim(),
                                                  date:
                                                      DateTime.now().toString(),
                                                  phone: userModel!.phone,
                                                  comment: 'comment',
                                                  user: userModel!.name,
                                                  price:
                                                      goodPriceController.text,
                                                  imagesUrl: goodImageUrl);
                                              await BlocProvider.of<UsersCubit>(
                                                      context)
                                                  .addNewGoodFromCubit2(
                                                      goodModel, context);
                                              goodNameController.clear();
                                              goodPriceController.clear();
                                              showCommissonPromise(true, 10);
                                            }
                                            wasUploadingImage = false;
                                            setState(() {});
                                          },
                                          child: Text(
                                            'إضافه ...',
                                            style: TextStyle(
                                                fontSize: 12.r,
                                                color: Colors.black),
                                          )),
                                  ],
                                ),
                              ),
                              if (!wasCustomer())
                                SizedBox(
                                  height: 10.h,
                                ),
                              if (!wasCustomer())
                                buildAnimatedColum(
                                  keyType: TextInputType.phone,
                                  icon: Icons.attach_money_rounded,
                                  fieldBool: openUpdateHourEateBar,
                                  onTap: () {
                                    openUpdateHourEateBar =
                                        openUpdateHourEateBar == false
                                            ? true
                                            : false;
                                    setTheState();
                                  },
                                  text: 'إضافة و تعديل سعر ساعة العمل',
                                  height: 150.h,
                                  hint: ' سعر ساعة العمل هنا ....',
                                  controller: hourRateController,
                                  column: Column(
                                    children: [
                                      SizedBox(
                                        width: 10.w,
                                      ),
                                      SizedBox(
                                        width: 230.w,
                                        child: buildDrawerButton(
                                            text: 'تعديل سعر ساعة العمل ',
                                            icon: Icons.attach_money,
                                            onTap: () {
                                              if (hourRateController
                                                  .text.isEmpty) {
                                                showAlertToast(
                                                    'يجب إضافه سعر للساعه',
                                                    context);
                                              } else {
                                                wasUpdatingHourRate = true;
                                                setState(() {});
                                                BlocProvider.of<UsersCubit>(
                                                        context)
                                                    .updateHourRateFormCubit(
                                                        context: context,
                                                        rate:
                                                            ' ${hourRateController.text}   ');
                                                wasUpdatingHourRate = false;
                                                showDoneToast(
                                                    'تم التعديل بنجاح',
                                                    context);
                                                hourRateController.clear();
                                                setState(() {});
                                              }
                                            }),
                                      ),
                                    ],
                                  ),
                                ),
                              if (!wasCustomer())
                                buildAnimatedColum(
                                    icon: Icons.my_library_books,
                                    fieldBool: openUpdateAboutMeBar,
                                    onTap: () {
                                      openUpdateAboutMeBar =
                                          openUpdateAboutMeBar == false
                                              ? true
                                              : false;
                                      setTheState();
                                    },
                                    text: 'نبذة عن نفسك',
                                    height: 150.h,
                                    hint: ' 30 كلمه...',
                                    controller: aboutMeController,
                                    column: Column(
                                      children: [
                                        SizedBox(
                                          height: 10.h,
                                        ),
                                        buildDrawerButton(
                                            width: 270.w,
                                            text: 'إضغط هنا لإضافه النبذه',
                                            icon: Icons.work,
                                            onTap: () async {
                                              if (aboutMeController
                                                  .text.isEmpty) {
                                                showAlertToast(
                                                    'برجاء ملئ الحقل الخاص بالنبذه الشخصيه',
                                                    context);
                                              } else {
                                                if (aboutMeController.text
                                                        .split(' ')
                                                        .length >
                                                    40) {
                                                  showAlertToast(
                                                      'يجب أن لا يتعدي عدد الكلمات 40 كلمه',
                                                      context);
                                                } else {
                                                  wasUpdatingAboutMe = true;
                                                  setTheState();
                                                  await BlocProvider.of<
                                                          UsersCubit>(context)
                                                      .updateUserAboutMe(
                                                          aboutMeController
                                                              .text,
                                                          context);
                                                  wasUpdatingAboutMe = false;
                                                  aboutMeController.clear();
                                                  setTheState();
                                                }
                                              }
                                            }),
                                      ],
                                    )),
                              if (!wasCustomer())
                                buildAnimatedColum(
                                    icon: Icons.construction,
                                    fieldBool: openUpdateAddJobsDoneBar,
                                    onTap: () {
                                      openUpdateAddJobsDoneBar =
                                          openUpdateAddJobsDoneBar == false
                                              ? true
                                              : false;
                                      setTheState();
                                    },
                                    text: ' أضافة مشاريعك وخبراتك السابقة',
                                    height: 380.h,
                                    hint: 'أسم المشروع......',
                                    controller: projectNameController,
                                    column: Column(
                                      children: [
                                        CustomField(
                                            width: 260.w,
                                            height: 200.h,
                                            maxLines: 10,
                                            controller:
                                                projectCommentController,
                                            hint:
                                                'أضف تفاصيل أكثر عن المشروع......',
                                            onTap: () {
                                              adjustCursor(
                                                  projectCommentController,
                                                  setState);
                                            }),
                                        SizedBox(
                                          height: 10.h,
                                        ),
                                        if (!wasUloadingProjectImage)
                                          Row(
                                            mainAxisAlignment:
                                                MainAxisAlignment.center,
                                            children: [
                                              CircleAvatar(
                                                radius: 20.r,
                                                backgroundColor: Colors.black45,
                                                backgroundImage: projectImageUrl
                                                        .isEmpty
                                                    ? const AssetImage(
                                                            'assets/images/back.jpg')
                                                        as ImageProvider
                                                    : NetworkImage(
                                                        projectImageUrl),
                                              ),
                                              SizedBox(
                                                width: 7.w,
                                              ),
                                              SizedBox(
                                                width: 200.w,
                                                height: 30.h,
                                                child: ElevatedButton(
                                                  style:
                                                      ElevatedButton.styleFrom(
                                                    backgroundColor:
                                                        Colors.orange,
                                                  ),
                                                  onPressed: () async {
                                                    wasUloadingProjectImage =
                                                        true;
                                                    setTheState();
                                                    File? file;
                                                    ImagePicker picker =
                                                        ImagePicker();
                                                    XFile? xFile =
                                                        await picker.pickImage(
                                                            source: ImageSource
                                                                .gallery);
                                                    if (xFile != null) {
                                                      file = File(xFile.path);
                                                      projectImageUrl =
                                                          await usersCubit
                                                              .uploadImage(
                                                                  file,
                                                                  file.path
                                                                      .split(
                                                                          '/')
                                                                      .last);
                                                      setTheState();
                                                    }
                                                    wasUloadingProjectImage =
                                                        false;
                                                    setTheState();
                                                  },
                                                  child: FittedBox(
                                                    child: Text(
                                                      'قم بأضافه صوره مشروعك',
                                                      style: TextStyle(
                                                        fontSize: 15.r,
                                                        color: Colors.white,
                                                      ),
                                                      textAlign: TextAlign.end,
                                                    ),
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                        if (wasUloadingProjectImage)
                                          const LinearProgressIndicator(),
                                        SizedBox(
                                          height: 10.h,
                                        ),
                                        if (!wasUloadingProjectImage)
                                          SizedBox(
                                            width: 100.w,
                                            height: 30.h,
                                            child: ElevatedButton(
                                              style: ElevatedButton.styleFrom(
                                                backgroundColor: MyStyles.c2,
                                              ),
                                              onPressed: () async {
                                                if (projectCommentController
                                                        .text.isEmpty ||
                                                    projectNameController
                                                        .text.isEmpty ||
                                                    projectImageUrl.isEmpty) {
                                                  showAlertToast(
                                                      'يجب وضع أسم و وصف للمشروع مع إرفاق صوره له',
                                                      context);
                                                } else {
                                                  wasUloadingProjectImage =
                                                      true;
                                                  setTheState();
                                                  await usersCubit.addNewProject(
                                                      name:
                                                          projectNameController
                                                              .text
                                                              .trim(),
                                                      comment:
                                                          projectCommentController
                                                              .text
                                                              .trim(),
                                                      date: DateTime.now()
                                                          .toString(),
                                                      imageUrl:
                                                          projectImageUrl);
                                                  showDoneToast(
                                                      'تم إضافة المشروع',
                                                      context);
                                                  projectImageUrl = '';
                                                  projectNameController.clear();
                                                  projectCommentController
                                                      .clear();
                                                  wasUloadingProjectImage =
                                                      false;
                                                  setTheState();
                                                }
                                              },
                                              child: Text(
                                                'تاكيد',
                                                style: TextStyle(
                                                  fontSize: 15.r,
                                                  color: Colors.white,
                                                ),
                                              ),
                                            ),
                                          ),
                                      ],
                                    )),
                              SizedBox(
                                height: 10.h,
                              ),
                              if (!wasCustomer())
                                InkWell(
                                  onTap: () {
                                    Navigator.of(context)
                                        .push(MaterialPageRoute(
                                      builder: (ctx) =>
                                          EachWorkerPage(worker: userModel!),
                                    ));
                                  },
                                  child: SingleChildScrollView(
                                    child: Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.center,
                                      children: [
                                        Icon(
                                          Icons.arrow_back_ios_new,
                                          size: 20.r,
                                          color: Colors.white,
                                        ),
                                        SizedBox(
                                          width: 10.h,
                                        ),
                                        Text(
                                          'صفحتي كما تظهر لطالب الخدمه',
                                          style: TextStyle(
                                              fontSize: 12.r,
                                              color: Colors.white),
                                        ),
                                        SizedBox(
                                          width: 5.w,
                                        ),
                                        Icon(
                                          Icons.person,
                                          size: 25.r,
                                          color: Colors.white,
                                        )
                                      ],
                                    ),
                                  ),
                                ),
                              SizedBox(
                                height: 20.h,
                              ),
                              if (wasCustomer())
                                SizedBox(
                                    height:
                                        openAskForServiceBar ? 40.h : 190.h),
                              InkWell(
                                onTap: () {
                                  launchUrl(
                                    Uri.parse(
                                        "whatsapp://send?phone=+966559020008"),
                                  );
                                },
                                child: Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Text(
                                      'تواصل معنا',
                                      style: MyStyles.textsmall.copyWith(
                                          color: Colors.white, fontSize: 12.r),
                                    ),
                                    SizedBox(
                                      width: 10.w,
                                    ),
                                    Icon(
                                      Icons.call_end,
                                      size: 30.r,
                                      color: Colors.white60,
                                    )
                                  ],
                                ),
                              ),

                              SizedBox(
                                height: 10.h,
                              ),
                              StatefulBuilder(builder: (context, setState) {
                                return Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    if (isSiginingOut)
                                      SizedBox(
                                          width: 13.w,
                                          height: 13.h,
                                          child:
                                              const CircularProgressIndicator(
                                            color: Colors.red,
                                          )),
                                    SizedBox(
                                      width: 10.w,
                                    ),
                                    InkWell(
                                      onTap: () async {
                                        isSiginingOut = true;
                                        setState(() {});
                                        SharedPreferences pref1 =
                                            await SharedPreferences
                                                .getInstance();
                                        await pref1.remove('phone');
                                        await Future.delayed(
                                            const Duration(milliseconds: 1000));
                                        await pref1.remove('phone');
                                        await Phoenix.rebirth(context);
                                      },
                                      child: Row(
                                        mainAxisAlignment:
                                            MainAxisAlignment.center,
                                        children: [
                                          Text(
                                            'تسجيل الخروج',
                                            style: MyStyles.textsmall.copyWith(
                                                color: Colors.white,
                                                fontSize: 12.r),
                                          ),
                                          SizedBox(
                                            width: 5.w,
                                          ),
                                          Icon(
                                            Icons.power_settings_new,
                                            size: 30.r,
                                            color: Colors.red,
                                          )
                                        ],
                                      ),
                                    ),
                                  ],
                                );
                              }),
                              SizedBox(
                                height:
                                    10.h,
                              ),
                              StatefulBuilder(builder: (context, setState) {
                                return Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    if (isSiginingOut)
                                      SizedBox(
                                          width: 13.w,
                                          height: 13.h,
                                          child:
                                          const CircularProgressIndicator(
                                            color: Colors.red,
                                          )),
                                    SizedBox(
                                      width: 10.w,
                                    ),
                                    InkWell(
                                      onTap: () async {
                                        await UsersFirestore().deleteUser(userModel!.phone);
                                        isSiginingOut = true;
                                        setState(() {});
                                        SharedPreferences pref1 =
                                        await SharedPreferences
                                            .getInstance();
                                        await pref1.remove('phone');
                                        await Future.delayed(
                                            const Duration(milliseconds: 1000));
                                        await pref1.remove('phone');
                                        await Phoenix.rebirth(context);
                                      },
                                      child: Row(
                                        mainAxisAlignment:
                                        MainAxisAlignment.center,
                                        children: [
                                          Text(
                                            'حذف الحساب',
                                            style: MyStyles.textsmall.copyWith(
                                                color: Colors.white,
                                                fontSize: 12.r),
                                          ),
                                          SizedBox(
                                            width: 5.w,
                                          ),
                                          Icon(
                                            Icons.delete,
                                            size: 30.r,
                                            color: Colors.red,
                                          )
                                        ],
                                      ),
                                    ),
                                  ],
                                );
                              }),
                              SizedBox(
                                height:
                                20.h,
                              ),
                              SizedBox(
                                height:
                                MediaQuery.of(context).viewInsets.bottom,
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
    });
  }

  Column buildAnimatedColum({
    required bool fieldBool,
    required onTap,
    required text,
    required height,
    required hint,
    required controller,
    required column,
    required icon,
    double? fieldHeight,
    int? maxLines,
    TextInputType? keyType,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        InkWell(
          onTap: onTap,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                fieldBool ? Icons.arrow_drop_up : Icons.arrow_drop_down_rounded,
                size: 30.r,
                color: Colors.white,
              ),
              Text(
                text,
                style: MyStyles.textsmall.copyWith(fontSize: 12.r),
              ),
              SizedBox(
                width: 10.w,
              ),
              Icon(
                icon,
                size: 15.r,
                color: Colors.white,
              )
            ],
          ),
        ),
        AnimatedContainer(
          width: 290.w,
          height: fieldBool ? height : 0,
          decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(10.r), color: Colors.black45),
          duration: const Duration(milliseconds: 600),
          child: SingleChildScrollView(
            physics: const NeverScrollableScrollPhysics(),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                SizedBox(
                  height: 20.h,
                ),
                CustomField(
                    height: fieldHeight ?? 40.h,
                    keyType: keyType ?? TextInputType.text,
                    controller: controller,
                    width: 260.w,
                    hint: hint,
                    maxLines: maxLines,
                    onTap: () {
                      adjustCursor(controller, setState);
                    }),
                SizedBox(
                  height: 20.h,
                ),
                column,
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget buildUserRowData(String txt, icon, double size,
      {double? height, text2}) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.end,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (text2 != null) Text(text2),
        SizedBox(
          height: height ?? 20.h,
          width: 140.w,
          child: SingleChildScrollView(
            reverse: true,
            scrollDirection: Axis.horizontal,
            child: Text(
              txt,
              style: MyStyles.textMedium.copyWith(fontFamily: '', fontSize: 10),
              textAlign: TextAlign.end,
            ),
          ),
        ),
        SizedBox(
          width: 5.w,
        ),
        Icon(
          icon,
          size: 20.r,
          color: Colors.blueGrey,
        )
      ],
    );
  }

  Container buildDropDownButton() {
    return Container(
      alignment: AlignmentDirectional.center,
      width: 150.w,
      height: 40.h,
      decoration: BoxDecoration(boxShadow: const [
        BoxShadow(
          color: Colors.black87,
          blurRadius: 8,
          offset: Offset(3, 6), // Shadow position
        ),
      ], borderRadius: BorderRadius.circular(10.r), color: Colors.blueGrey),
      child: DropdownButtonHideUnderline(
        child: DropdownButton(
          iconEnabledColor: Colors.white,
          borderRadius: BorderRadius.circular(10.r),
          dropdownColor: Colors.black54,
          alignment: AlignmentDirectional.centerEnd,
          items: [
            ...userModel!.services
                .map((e) => DropdownMenuItem(
                      alignment: AlignmentDirectional.centerEnd,
                      value: e,
                      child: Text(
                        e,
                        style: MyStyles.textsmall,
                        textAlign: TextAlign.end,
                      ),
                    ))
                .toList(),
          ],
          onChanged: (val) {},
          hint: Text(
            '   خدماتي     ',
            style: MyStyles.textsmall,
            textAlign: TextAlign.center,
          ),
        ),
      ),
    );
  }

  Widget buildDrawerButton(
      {required text, required icon, required onTap, double? width, color}) {
    return InkWell(
      onTap: onTap,
      child: Container(
        alignment: Alignment.center,
        height: 28.h,
        width: width ?? 295.w,
        decoration: BoxDecoration(
          boxShadow: const [
            BoxShadow(
              color: Colors.black87,
              blurRadius: 8,
              offset: Offset(3, 6), // Shadow position
            ),
          ],
          borderRadius: BorderRadius.circular(4.r),
        ),
        child: ElevatedButton(
          style:
              ElevatedButton.styleFrom(backgroundColor: color ?? MyStyles.c2),
          onPressed: onTap,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(
                text,
                style: TextStyle(fontSize: 10.r, color: Colors.white),
              ),
              SizedBox(
                width: 4.w,
              ),
              Icon(
                icon,
                size: 15.r,
                color: Colors.white60,
              ),
            ],
          ),
        ),
      ),
    );
  }

  void showCommissonPromise(bool? showAgain, int? delay) async {
    SharedPreferences pref = await SharedPreferences.getInstance();

    await setShowCommissionPromiseAgain();

    if (showAgain ?? showCommissionPromiseAgain) {
      await Future.delayed(Duration(milliseconds: delay ?? 8000));
      bool? agree = false;
      if (!userModel!.wasCustomer) {
        await Future.delayed(const Duration(milliseconds: 300));
        showDialog(
            barrierDismissible: false,
            barrierColor: Colors.white.withOpacity(0.7),
            context: context,
            builder: (ctx) => StatefulBuilder(
                  builder: (ctx, setState) => WillPopScope(
                    onWillPop: () async {
                      return false;
                    },
                    child: AlertDialog(
                      backgroundColor: Colors.white.withOpacity(0),
                      insetPadding: EdgeInsets.only(
                          top: 100.h, bottom: 90.h, left: 35.w, right: 35.w),
                      contentPadding: EdgeInsets.zero,
                      content: Container(
                        padding: EdgeInsets.all(10.r),
                        clipBehavior: Clip.antiAliasWithSaveLayer,
                        decoration: BoxDecoration(
                          color: Colors.black87,
                          borderRadius: BorderRadius.circular(40.r),
                        ),
                        child: Column(
                          children: [
                            SizedBox(
                              height: 10.h,
                            ),
                            Text(
                              'معاهدة مقاولون',
                              style:
                                  MyStyles.textMedium.copyWith(fontSize: 15.r),
                            ),
                            SizedBox(
                              height: 20.h,
                            ),
                            Text(
                              '  بسم الله الرحمن الرحيم " وأوفوا بعهد الله إذا عاهدتم ولاتنقضوا الأيمان بعد توكيدها وقد جعلتم الله عليهم وكيلا',
                              style:
                                  MyStyles.textMedium.copyWith(fontSize: 12.r),
                              textAlign: TextAlign.center,
                            ),
                            SizedBox(
                              height: 20.h,
                            ),
                            Text(
                              ' أتعهد وأقسم بالله أنا مقدم الخدمة أن أدفع عمولة مقاولون ومقدارها 1٪ من قيمة الخدمة المقدمة أو البيع ، سواء تم تقديم الخدمة أو البيع عن طريق الموقع أو بسببه ',
                              style:
                                  MyStyles.textsmall.copyWith(fontSize: 12.r),
                              textAlign: TextAlign.end,
                            ),
                            SizedBox(
                              height: 30.h,
                            ),
                            Text(
                              ' كما أتعهد بدفع العمولة خلال 10 أيام من استلام مبلغ الخدمة أو البيعة ',
                              style:
                                  MyStyles.textsmall.copyWith(fontSize: 12.r),
                              textAlign: TextAlign.end,
                            ),
                            SizedBox(
                              height: 20.h,
                            ),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.end,
                              children: [
                                Text(
                                  'أتعهد وأقسم بذلك',
                                  style: MyStyles.textsmall,
                                  textAlign: TextAlign.center,
                                ),
                                Checkbox(
                                    activeColor: Colors.orangeAccent,
                                    checkColor: Colors.black,
                                    side: const BorderSide(
                                      color: Colors.white,
                                    ),
                                    value: agree,
                                    onChanged: (val) {
                                      agree = val;
                                      setState(() {});
                                    })
                              ],
                            ),
                            SizedBox(
                              height: 30.h,
                              width: 250.w,
                              child: ElevatedButton(
                                  style: ElevatedButton.styleFrom(
                                      backgroundColor: Colors.white),
                                  onPressed: () {
                                    if (agree!) {
                                      Navigator.of(context).pop();
                                    } else {
                                      showAlertToast(
                                          'برجاء الموافقة علي قسم المعاهدة ',
                                          context);
                                    }
                                  },
                                  child: Text(
                                    'إستخدام التطبيق',
                                    style: MyStyles.textsmall.copyWith(
                                      color: Colors.black,
                                      fontSize: 14.r,
                                    ),
                                    textAlign: TextAlign.center,
                                  )),
                            ),
                            SizedBox(
                              height: 10.h,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ));
      }

      pref.setBool('showAgain', false);
    }
  }

  Future setShowCommissionPromiseAgain() async {
    SharedPreferences pref = await SharedPreferences.getInstance();
    showCommissionPromiseAgain = pref.getBool('showAgain') ?? true;
  }

  Column buildCommissonColum() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.center,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            InkWell(
                onTap: () {
                  openCommissionBar = openCommissionBar == false ? true : false;
                  setTheState();
                },
                child: Icon(
                  openCommissionBar
                      ? Icons.arrow_drop_up
                      : Icons.arrow_drop_down_rounded,
                  size: 30.r,
                  color: Colors.white,
                )),
            SizedBox(
              width: 12.w,
            ),
            Text(
              'دفع العمولة',
              style: MyStyles.textsmall
                  .copyWith(fontSize: 12.r, color: Colors.white),
              textAlign: TextAlign.end,
            ),
            SizedBox(
              width: 14.w,
            ),
            Icon(
              Icons.warning_sharp,
              size: 15.r,
              color: Colors.white,
            )
          ],
        ),
        AnimatedContainer(
          padding: EdgeInsets.all(10.r),
          height: openCommissionBar ? 490.h : 0.h,
          duration: const Duration(milliseconds: 900),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(40.r),
            color: Colors.black45,
          ),
          child: SingleChildScrollView(
            physics: const NeverScrollableScrollPhysics(),
            child: Column(
              children: [
                Center(
                  child: Icon(
                    Icons.warning,
                    size: 40.r,
                    color: Colors.orange,
                  ),
                ),
                SizedBox(
                  height: 10.h,
                ),
                Text(
                  'أدخل مبلغ الخدمه أو مبلغ المنتج هنا',
                  style: MyStyles.textsmall
                      .copyWith(color: Colors.white, fontSize: 12),
                  textAlign: TextAlign.end,
                ),
                SizedBox(
                  height: 6.h,
                ),
                CustomField(
                    width: 300.w,
                    height: 40.h,
                    controller: commissonController,
                    hint: 'المبلغ الكلي',
                    onTap: () {},
                    perText: 'ريال',
                    keyType: TextInputType.phone),
                SizedBox(
                  height: 15.h,
                ),
                SizedBox(
                    width: 200.w,
                    height: 30.h,
                    child: ElevatedButton(
                        style: ElevatedButton.styleFrom(
                            backgroundColor: Colors.blueGrey),
                        onPressed: () {
                          commession =
                              double.parse(commissonController.text) * 0.01;
                          setState(() {});
                        },
                        child: Text(
                          'حساب العمولة',
                          style: TextStyle(fontSize: 12.r, color: Colors.white),
                        ))),
                SizedBox(
                  height: 5.h,
                ),
                if (commession != 0 && commissonController.text.isNotEmpty)
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(
                        'ريال فقط',
                        style: MyStyles.textsmall,
                      ),
                      Text(
                        ' $commession',
                        style:
                            TextStyle(fontSize: 20.r, color: Colors.redAccent),
                      ),
                      SizedBox(
                        width: 5.w,
                      ),
                      Text(
                        ' عمولة مقاولون  ',
                        style: MyStyles.textsmall,
                      ),
                    ],
                  ),
                Divider(thickness: 1.w, color: MyStyles.c1),
                Text(
                  'الدفع بإحدى الطرق في الأسفل',
                  style: MyStyles.textsmall
                      .copyWith(color: Colors.white, fontSize: 12.r),
                  textAlign: TextAlign.end,
                ),
                Column(
                  children: [
                    SizedBox(
                      height: 20.w,
                    ),
                    SizedBox(
                        width: 330.w,
                        child: Text(
                          ' الأولى , تحويل مبلغ العموله  علي  رقم الحساب المصرفي الدولي في الأسفل ',
                          style: MyStyles.textsmall
                              .copyWith(color: Colors.white, fontSize: 12.r),
                          textAlign: TextAlign.center,
                        )),
                    SizedBox(
                      height: 10.h,
                    ),
                    SizedBox(
                        width: 330.w,
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            SelectableText(
                              'SA9605000068204809109000',
                              style: MyStyles.textsmall.copyWith(
                                  color: Colors.orangeAccent, fontSize: 12.r),
                              textAlign: TextAlign.end,
                            ),
                            FittedBox(
                              child: Text(
                                '   IBAN',
                                style: MyStyles.textsmall.copyWith(
                                    color: Colors.orangeAccent, fontSize: 12.r),
                                textAlign: TextAlign.end,
                              ),
                            ),
                          ],
                        )),
                  ],
                ),
                SizedBox(
                  height: 20.h,
                ),
                SizedBox(
                    width: 330.w,
                    child: Text(
                      'الثانية, الدفع من خلال موقع سله الخاص بمقاولون وذلك من خلال الضغط علي الرابط في الأسفل ',
                      style: MyStyles.textsmall
                          .copyWith(color: Colors.white, fontSize: 12.r),
                      textAlign: TextAlign.center,
                    )),
                SizedBox(
                    width: 330.w,
                    child: Text(
                      '',
                      style: MyStyles.textsmall
                          .copyWith(color: Colors.redAccent, fontSize: 12.r),
                      textAlign: TextAlign.center,
                    )),
                InkWell(
                  onTap: () {
                    launchUrl(Uri.parse('https://salla.sa/muqawloon/vXAGRRZ'));
                  },
                  child: SizedBox(
                      width: 330.w,
                      child: Text(
                        'https://salla.sa/muqawloon/vXAGRRZ',
                        style: MyStyles.textsmall.copyWith(color: Colors.white),
                        textAlign: TextAlign.center,
                      )),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  void sendNotification() async {
    final data = {
      'to': '/topics/services',
      'notification': {
        'body': ' ',
        'title': ' تم طرح مشروع جديد   ',
      }
    };
    String url = 'https://fcm.googleapis.com/fcm/send';
    try {
      final result = await http.post(
        Uri.parse(url),
        body: jsonEncode(data),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'key=$serverKey',
        },
      );
    } catch (e) {}
  }
}
