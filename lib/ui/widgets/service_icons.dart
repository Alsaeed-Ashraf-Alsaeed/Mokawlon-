import 'package:flutter/material.dart';

/// An icon for each entry of [jobs].
///
/// The services surface used to render 44 identical dark tiles that differed
/// only by their Arabic label, so finding a trade meant reading every tile.
/// A glyph gives each one a shape the eye can pick out while scrolling.
///
/// Keys are matched on the trimmed label because the list in `data.dart` has at
/// least one entry with a leading space (' نقل عفش'); looking up the raw string
/// would silently fall through to the default for it.
IconData serviceIcon(String job) =>
    _icons[job.trim()] ?? Icons.handyman_outlined;

const Map<String, IconData> _icons = <String, IconData>{
  'مقاول عام': Icons.engineering_outlined,
  'مقاول بنية تحتية': Icons.foundation_outlined,
  'مصنعي': Icons.precision_manufacturing_outlined,
  'عظم بالمواد': Icons.domain_outlined,
  'تسليم مفتاح': Icons.vpn_key_outlined,
  'تشطيب': Icons.format_paint_outlined,
  'نجار مسلح': Icons.carpenter_outlined,
  'حداد مسلح': Icons.construction_outlined,
  'بناء': Icons.apartment_outlined,
  'كهربائي': Icons.electrical_services_outlined,
  'سباك': Icons.plumbing_outlined,
  'مبلط': Icons.grid_on_outlined,
  'مليس': Icons.texture_outlined,
  'معلم جبس': Icons.roofing_outlined,
  'دهان': Icons.brush_outlined,
  'معلم حجر و رخام': Icons.dashboard_customize_outlined,
  'عامل': Icons.person_outline,
  'مورد مواد بناء': Icons.local_shipping_outlined,
  'تمديد غاز': Icons.local_fire_department_outlined,
  'تصنيع و توريد': Icons.factory_outlined,
  'مصاعد': Icons.elevator_outlined,
  'فني تكييف': Icons.ac_unit_outlined,
  'مكاتب هندسية': Icons.architecture_outlined,
  'إشراف هندسي': Icons.fact_check_outlined,
  'إشراف ومتابعة': Icons.visibility_outlined,
  'تصميم': Icons.design_services_outlined,
  'صيانة و تشغيل': Icons.build_outlined,
  'صيانة و نظافة': Icons.cleaning_services_outlined,
  'تأجير معدّات ثقيلة': Icons.agriculture_outlined,
  'سائق معدة': Icons.drive_eta_outlined,
  'ميكانيكي': Icons.car_repair,
  'ورشة تبريد': Icons.kitchen_outlined,
  'نجار موبليا': Icons.chair_outlined,
  'نجار باب و شباك': Icons.door_front_door_outlined,
  'نقل عفش': Icons.moving_outlined,
  'لحام': Icons.hardware_outlined,
  'مهندس موقع': Icons.engineering_outlined,
  'مهندس تصميم': Icons.draw_outlined,
  'مهندس مكتب فني': Icons.description_outlined,
  'مهندس إستشاري': Icons.support_agent_outlined,
  'حدادة': Icons.handyman_outlined,
  'ألمينيوم': Icons.window_outlined,
  'بويجي': Icons.imagesearch_roller_outlined,
  'أخرى': Icons.more_horiz,
};
