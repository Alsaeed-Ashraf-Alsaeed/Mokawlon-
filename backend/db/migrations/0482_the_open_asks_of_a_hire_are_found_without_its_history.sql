-- منصة مقاولون — the open asks of one hire are found without walking its history (milestones batch 2; the owner, 17 and 18 Nov
-- 2026: design D, «requests and answers are cards in the conversation»).
--
-- TWO READS ASK FOR THEM, both in core:
--   * the project chat's top card (core/src/chat.ts, cardSql's `about.milestones.waitsForMe`): «طلب بانتظارك» when the other side
--     asked something this person has not answered yet — a milestone, a change, a removal, «تم الإنجاز» or the close. J1 asks it
--     for every project chat on a page and J3 for the room's one;
--   * the milestones page (core/src/milestones.ts, hireMilestones): the ask waiting on each milestone, and the close.
--
-- Without this index the planner has two roads, neither bounded by what the hire has open (0482's test, measured):
-- 0481's `project_asks_engagement`, which holds every ask the hire ever had (answered asks are kept: delete = mark only), bounded by
-- the asking meter alone (20 an hour, 60 a day, per person); or `project_asks_one_open` (on milestone_id), which holds every open ask
-- of EVERY hire, filtered down to this one's. A hire has few OPEN asks at once: one per milestone and one close
-- (`project_asks_one_close`), at most 41 (40 live milestones, 0481's cap). This index holds only those, by hire.
--
-- `state = 'open'` is a text equality, which is leakproof, so the predicate is proved under the table's row security too.

CREATE INDEX project_asks_open ON project_asks (engagement_id) WHERE state = 'open';
