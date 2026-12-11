# Deal records are kept for at least three years

**The rule:** the record of every deal made through Mokawlon is kept for at
least three years from the day the deal was made. A deal is a hire, a sale of
goods, or a property deal. Legal audit issue 17, 11 December 2026.

**Why:** the E-Commerce Regulation, Art. 18(2)(ح), requires a platform that
connects buyers and sellers to keep adequate data on the contracts made through
it «لمدة لا تقل عن (ثلاث) سنوات من تاريخ إبرام العقد». If another law sets a
longer period, the longer one applies. For example, VAT records are kept six
years, but that applies only if the platform charges for deals, which it does
not (no commission, 9 December 2026). The Consumer Protection Law of 27
November 2026 repeals the E-Commerce Law when it takes effect, around May 2027.
Check this rule against its implementing regulation when that is published.

## What a deal record is

The record of each kind of deal is a root table, plus every table that hangs
from it by a foreign key, at any depth:

| Deal | Root | What hangs from it (today) |
|---|---|---|
| A hire | `applications` (the accepted offer), `engagements` | price lines, milestones, the price and schedule talks, the offer's changes, the plan and its stages, photos and events, the project's asks, the parties, their reviews and scores, the hire's chat messages, the contractor's count of jobs done |
| A sale of goods | `listing_deals` | `listing_reviews` |
| A property deal | `property_deals` | `property_reviews` |

The tables a delete would cascade from into those are held to the same rule:
`accounts`, `contractor_profiles`, `conversations`, `requests`, `listings` and
`properties`.

## How the rule holds today

Nothing erases these rows:

- Deleting an account only marks it, and every record stays (the owner, 17
  September 2026). A withdrawn advert or project and a moderator's takedown are
  marks too.
- The app and the worker sign in as roles that cannot delete or truncate any of
  these tables, directly or through a view. There are two exceptions, used
  before a deal is made, and both refuse once it is:
  - A contractor may withdraw an offer that has not been decided. The row
  security `applications_decided_stay` keeps an accepted offer.
  - The trigger on `proposed_stages` refuses any change to a hired offer's
  milestones.
- Only two database functions delete from these tables. `quote_price_lines_set`
  and `quote_stages_set` replace an undecided offer's price lines and
  milestones. On an accepted offer they answer `already_approved` and change
  nothing.
- A chat message cannot be deleted at all outside the data loader
  (`trg_messages_immutable`).

`backend/db/test/deal_records_cannot_be_erased.test.mjs` checks all of the
above on every push. It works out the set of tables from the schema itself, so
a new table that hangs from a deal is covered without anyone listing it.

## When you change something here

- **A new kind of deal** needs a new root: add its table to `ROOTS` in that
  test.
- **A sweep that deletes old data** (one is planned for the records that need
  no keeping, issue F5 of the audit) must skip every table above. If it ever
  must reach one, it may delete only rows whose deal is more than three years
  old, and only with the owner's word.
- **A new grant of DELETE, or a new function that deletes,** on one of these
  tables makes the test fail. Show the new door refuses a deal once it is made
  before you add it to the test's list.
- **The owner's own role** can still delete anything, through a migration or by
  hand. Never do that to a deal record.

## Sources

- E-Commerce Law and Regulation, Arabic compiled text, Reg. Art. 18(2)(ح): <https://qadha.org.sa/files/shares/%D9%86%D8%B8%D8%A7%D9%85%20%D8%A7%D9%84%D8%AA%D8%AC%D8%A7%D8%B1%D8%A9%20%D8%A7%D9%84%D8%A5%D9%84%D9%83%D8%AA%D8%B1%D9%88%D9%86%D9%8A%D8%A9%20%D9%88%D9%84%D8%A7%D8%A6%D8%AD%D8%AA%D9%87%20%D8%A7%D9%84%D8%AA%D9%86%D9%81%D9%8A%D8%B0%D9%8A%D8%A9.pdf>
- E-Commerce Law, English: <https://misa.gov.sa/app/uploads/2025/07/E-Commerce-Law.pdf>
- VAT records, six years: <https://zatca.gov.sa/en/HelpCenter/guidelines/Documents/Guideline-for-Tax-Invoicing-and-Records-under-VAT-Provisions.pdf>
