// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { PublisherLine } from "@/components/ratings/PublisherLine";
import type { HistoryPerson } from "@/lib/models/queueTile";

/**
 * The publisher's name line on a moderator's queue row (queue_person_line.dart's `QueuePersonLine`): the person's picture at the head of
 * the line and a tap that opens their public profile through the moderators' own door (`by-account`, 0432), by the account id the row
 * carries. A row that names nobody draws the line alone, with no picture and no tap.
 *
 * It is the advert pages' `PublisherLine` at the app's size (a 12-point radius, a 24-wide picture), over the person's own stars it does
 * not read: the queue's row carries none.
 */
export function QueuePersonLine({ person }: { person: HistoryPerson }) {
  if (person.link === null) {
    return <p data-queue-person="" className="text-[13px] leading-relaxed text-ink-muted">{person.line}</p>;
  }
  return (
    <div data-queue-person="" className="text-[13px] leading-relaxed text-ink-muted">
      <PublisherLine href={person.link.href} imageUrl={person.link.imageUrl} size={24} mark="person" stars={null}>
        {person.line}
      </PublisherLine>
    </div>
  );
}
