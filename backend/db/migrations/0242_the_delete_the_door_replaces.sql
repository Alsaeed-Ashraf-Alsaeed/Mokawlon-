-- منصة مقاولون — the statement the withdrawal door exists to prevent is taken away.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- `mokawlon-a0`, batch 22, MEDIUM. 0241 made withdrawal soft BECAUSE a hard delete cascades
-- `listing_images` away and takes with it the only record of which uploads the photographs
-- came from — the objects then stay in the store for ever, paid for and unreachable. And the
-- hard delete was still granted. Measured as the app role, on its own listing:
--
--     DELETE FROM listings …        DELETED 1
--     its listing_images rows       0, cascaded
--     the uploads row               still ATTACHED, `detached_at` never set
--     will the sweep ever see it?   no — the object stays for ever
--
-- So the guarantee was stated in a door and not enforced by the grant, and the only thing
-- keeping it true was that no route issued that statement. That is exactly what
-- `listing_images` was before batch 20 gave it one.
--
-- A door that exists because a statement is harmful does not stop that statement. The grant
-- does. Same shape as 0237, which revoked the portfolio's writes when it built their doors.
--
-- AND THE LEVER FOR AN UNDO, recorded here because 0241 is applied and cannot say it: today
-- withdrawal detaches the photographs immediately, so there is nothing to restore a listing
-- to. If an undo is ever wanted, the change is to detach on the SWEEP's timetable instead —
-- the hour of grace then becomes the undo window, and nothing else moves.

-- Up Migration

-- The moderator's queue (H10/H11) is not built. If it ever needs to remove a listing
-- outright rather than reject it, that is a SECURITY DEFINER door of its own, with the
-- photographs handled the way `listing_withdraw` handles them — not this grant coming back.
REVOKE DELETE ON listings FROM mokawlon_app;

UPDATE app_write_surface
   SET del = false,
       why = 'a seller edits their own listing; status and expiry are locked, and withdrawal is listing_withdraw (0241) because a hard delete strands the photographs in the store for ever'
 WHERE table_name = 'listings';
