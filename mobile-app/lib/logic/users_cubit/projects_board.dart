// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:real_state/data/models/company_model.dart';

/// Whether the projects board is drawn and read for this reader: the projects customers have posted for
/// quotes, as the home feed's «المشاريع المعروضة», its «عرض المزيد» page, the contractor's «المشاريع» tab, the
/// saved projects and a notice's fallback to the board.
///
/// The owner, 12 Nov 2026, first-hand: «projects listing should not appear to the normal user», then «no keep it
/// for the guest , no need for the server update». So a guest sees it and a contractor sees it; a signed-in
/// customer never does. A signed-in account whose profile has not arrived yet does not either, so a customer's
/// screen never flashes the board while the profile is read; a contractor's appears when it lands.
///
/// The app's choice only: the board's route still answers a customer who asks it (no server change, by the
/// owner's word).
bool seesProjectsBoard({required bool guest, required UserModel? user}) =>
    guest || (user != null && !user.wasCustomer);
