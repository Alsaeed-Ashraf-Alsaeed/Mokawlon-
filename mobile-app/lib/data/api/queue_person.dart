// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PERSON BEHIND A MODERATOR'S QUEUE ROW (S-C3b, 0432; the owner, 12 Nov 2026, through taker: «the same avatar on the admin
// page»). The four admin queues send who published each row, each under its own name:
//   /admin/properties  ownerId,     ownerImageUrl
//   /admin/listings    sellerId,    sellerImageUrl
//   /admin/requests    customerId,  customerImageUrl
//   /admin/ads         publisherId, publisherImageUrl
// The id opens that person's public profile through the moderators' own door (`by-account`, ProfileDoor.account). It is an
// account id, which only a moderator is given, so it rides BESIDE the row and never in the model (Property, Listing,
// AskedService, SponsoredAd), which every board and page shares and which a moderator's row hands on to the ad's own page.
library;

/// Who published a queue row: their account id, the key of the moderators' door to their profile, and their picture ('' when
/// they have none).
class QueuePerson {
  const QueuePerson(this.id, this.imageUrl);

  final String id;
  final String imageUrl;
}

final Expando<QueuePerson> _people = Expando<QueuePerson>('the person behind a queue row');

/// The person [row] was read with, or null for a row the queue named nobody on (its name line then stays as it was, with no
/// picture and no tap).
QueuePerson? queuePersonOf(Object row) => _people[row];

/// Reads `<role>Id` and `<role>ImageUrl` off the queue's item [item] and keeps them beside [row], the model read from the same
/// item. An item without an id gives none. Returns [row].
T withQueuePerson<T extends Object>(T row, Map<String, dynamic> item, String role) {
  final Object? id = item['${role}Id'], image = item['${role}ImageUrl'];
  if (id is String && id.trim().isNotEmpty) _people[row] = QueuePerson(id, image is String ? image.trim() : '');
  return row;
}
