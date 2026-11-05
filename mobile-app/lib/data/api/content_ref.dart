// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'api_client.dart' show ApiException;
import 'saved_remote.dart' show isApiId;

/// Whether O1b or M2b refused because the content is the caller's own (409 `self`): the server's word that the page
/// is the viewer's, where the page's own check could not say it (its door failed, or was not asked). The page then
/// draws what it draws on one's own: no ⋮ and no contact bar (rev22's F-2 on REPORT-BY-CONTENT-app).
bool isOwnContentRefusal(Object error) => error is ApiException && error.status == 409 && error.reason == 'self';

/// The four kinds of content whose page names nobody (REPORT-BY-CONTENT).
enum ContentRefKind { property, listing, sponsoredAd, request }

/// What a report or a block names when its page names nobody: a property, a listing, a sponsored advert or a
/// request, by the API's id (O1b `POST /reports/by-content`, M2b `POST /me/blocked/by-content`). The page holds no
/// account to name — an owner's id is never on a card or a detail (the owner, 27 Oct) — so the server finds whom
/// the content is about, and tells nothing of whom but, from a block, the account to lift it by.
class ContentRef {
  const ContentRef(this.kind, this.id);

  final ContentRefKind kind;

  /// The content's id, as the API names it.
  final String id;

  /// O1b's and M2b's body: exactly one field, J2 BY ADVERT's name for it (backend/api/src/content-schema.ts).
  Map<String, String> get body => <String, String>{
        switch (kind) {
          ContentRefKind.property => 'propertyId',
          ContentRefKind.listing => 'listingId',
          ContentRefKind.sponsoredAd => 'sponsoredAdId',
          ContentRefKind.request => 'requestId',
        }: id,
      };

  /// M1's `via.kind` for this content (0354), which [blockedLabel] reads.
  String get viaKind => kind.name;
}

/// [id] as content a report or a block can name, or null where it is no id of the API's (O1b and M2b take
/// nothing else), so a page shows no menu it cannot send.
ContentRef? contentRefOf(ContentRefKind kind, String id) => isApiId(id) ? ContentRef(kind, id) : null;

/// What a row of «المحظورون» shows, as the site's `blockedLabel` (webapp/src/components/me/blockedEngine.ts): the
/// account's name where the caller may read it; else, for a block made from an advert's or a request's page (M2b),
/// the title of what it was made from, which the caller saw there (0354; the owner, 5 Nov: no name is revealed, and
/// the row is the advert's title); else '' («حساب», the page's own word for a row with no name).
String blockedLabel(String name, {String viaKind = '', String viaTitle = ''}) {
  if (name.isNotEmpty) return name;
  if (viaTitle.isNotEmpty) return '${viaKind == 'request' ? 'صاحب طلب' : 'معلن'}: $viaTitle';
  return '';
}
