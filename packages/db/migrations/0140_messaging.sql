-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- المحادثات — the one collection in this database whose reads were never open.
--
-- `firestore.rules:2288` explains why, and the reasoning is the whole design:
-- a thread id is `sorted(digits(a), digits(b)).join('_')`, so it is *derivable*
-- from two phone numbers — and "the website publishes 2,513 contractor phone
-- numbers in its own sitemap, which makes one half of every contractor's thread
-- ids public by design". An open read there is not "a guest can browse", it is
-- "anyone can read any conversation in the product, signed out, by constructing
-- the id".
--
-- Two of the three consequences were live bugs that the rules file records
-- having closed by hand:
--
--   * a signed-in stranger could `set(..., merge)` themselves into any thread
--     whose id they derived — "evicting one party and reading the whole
--     conversation. Both were possible."
--   * a message could be injected into any thread, correctly attributed to the
--     sender: "being unable to forge somebody else's name is no protection when
--     the message lands in their inbox regardless."
--
-- Here the id is a uuid nobody can derive, the pair is a constraint rather than
-- a string, and membership is a column rather than a list a client writes. The
-- third consequence — that the id encodes two phone numbers — goes with it.
--
-- ## The pair, as a constraint
--
-- `ChatThreadModel.idFor` sorts the two numbers so that A→B and B→A cannot
-- become two threads, and the comment beneath it records the bug that made it
-- clean the numbers *before* sorting: `'+966…2'` sorted before `'966…1'`
-- because `+` precedes any digit, "so the same two people produced two
-- different thread ids depending on whether one number was written with the
-- leading + and the other without — two conversations, each invisible from the
-- other side". `party_low < party_high` with a UNIQUE over the pair is that
-- sort, done by the database, on values with no punctuation in them.
--
-- Column origins: [doc] a field of the Firestore document · [derived] computed
-- from one · [new] no source.

-- Up Migration

CREATE TABLE conversations (
  id           uuid PRIMARY KEY DEFAULT uuidv7(),

  -- [doc] participants — exactly two, and the ordering is the constraint.
  party_low    uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  party_high   uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,

  -- [doc] projectSummary, 200. "Written once, when the thread is created, and
  -- never updated. It is a label for how the conversation began, not a live
  -- link — if the two go on to discuss a second project, re-labelling the
  -- thread would rewrite history they can both scroll back through."
  project_summary text NOT NULL DEFAULT '' CHECK (length(project_summary) <= 200),
  -- [new] The project it was opened about, when there was one. The label is a
  -- snapshot on purpose; this is the join, and it does not change what the
  -- label says.
  request_id   uuid REFERENCES requests ON DELETE SET NULL,

  -- [doc] lastMessageText / lastMessageAt / lastMessageSender — denormalised
  -- "so the chat list is a single query with no per-thread read", which is
  -- still the right shape here. What changes is who writes them: in Firestore
  -- the sending client did, and `chat_firestore.dart:54` records the bug that
  -- caused — a second `set` "wiped whatever lastMessage* and unread a message
  -- sent in between had already written, blanking the list". Here a trigger
  -- writes them and the application role cannot name them at all.
  last_message_text   text NOT NULL DEFAULT '' CHECK (length(last_message_text) <= 4000),
  last_message_at     timestamptz,
  last_message_sender uuid REFERENCES accounts ON DELETE SET NULL,

  -- [doc] unread — a map of phone to count. Two columns, because there are
  -- exactly two participants and a map with two keys is a map because the
  -- document had nowhere else to put it.
  unread_low   int NOT NULL DEFAULT 0 CHECK (unread_low >= 0),
  unread_high  int NOT NULL DEFAULT 0 CHECK (unread_high >= 0),
  -- What makes those two numbers derivable rather than adjusted. Without a read
  -- marker, "how many are unread" is not a question the row can answer, so a
  -- withdrawn message could only be subtracted blindly — zeroing a badge while
  -- a message the recipient has never seen sat in the thread, and never adding
  -- it back when a moderator's takedown was overruled. `-infinity` means
  -- nothing has been read yet, which is what a new conversation means.
  read_low_at  timestamptz NOT NULL DEFAULT '-infinity',
  read_high_at timestamptz NOT NULL DEFAULT '-infinity',

  legacy_key   text UNIQUE CHECK (legacy_key IS NULL OR length(legacy_key) <= 120),
  created_at   timestamptz NOT NULL DEFAULT now(),

  -- One thread per pair, whichever order it was opened in.
  CHECK (party_low < party_high),
  UNIQUE (party_low, party_high)
);

-- [doc] `chats/{chatId}/messages/{id}`. A uuidv7 primary key is time-ordered,
-- so an SSE reconnect backfills with `id > :lastEventId` rather than needing a
-- second cursor column.
CREATE TABLE messages (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  conversation_id uuid NOT NULL REFERENCES conversations ON DELETE CASCADE,
  -- [doc] senderPhone. "A message may only be sent under the sender's own
  -- name", which was one of the two load-bearing rules; the other was that it
  -- may only be sent into a conversation they are in. Both are below.
  sender_id       uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,

  -- [doc] text, 4000 · imageUrl, 2048
  text            text NOT NULL DEFAULT '' CHECK (length(text) <= 4000),
  image_url       text CHECK (image_url IS NULL OR length(image_url) BETWEEN 1 AND 2048),

  -- [doc] sentAt — "written as a server timestamp so ordering cannot be skewed
  -- by a device with a wrong clock". The trigger below stamps it for the same
  -- reason, and the column is not writable by the application role.
  sent_at         timestamptz NOT NULL DEFAULT now(),
  legacy_key      text UNIQUE CHECK (legacy_key IS NULL OR length(legacy_key) <= 200),

  -- [new] A message is immutable to the people in the thread — `allow update,
  -- delete: if false` — and removable by a moderator acting on a report. That
  -- route did not exist at all before: `report_targets` carried `chatMessage`
  -- with nowhere to point it, so a reported message could be triaged and not
  -- taken down.
  deleted_at      timestamptz,

  CHECK (text <> '' OR image_url IS NOT NULL)
);

-- The thread list: my conversations, newest activity first.
CREATE INDEX conversations_of_low  ON conversations (party_low, last_message_at DESC, id);
CREATE INDEX conversations_of_high ON conversations (party_high, last_message_at DESC, id);
CREATE INDEX conversations_request ON conversations (request_id) WHERE request_id IS NOT NULL;
CREATE INDEX conversations_last_sender ON conversations (last_message_sender)
  WHERE last_message_sender IS NOT NULL;
-- A thread's messages, newest first, and the keyset is the primary key.
CREATE INDEX messages_thread ON messages (conversation_id, id DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX messages_sender ON messages (sender_id, id DESC);

-- The last-message trio and both counters are the trigger's. `project_summary`
-- is the author's, once — see `conversation_open`, which is the only thing that
-- sets it.
SELECT app_lock_cols('conversations', ARRAY[
  'id', 'party_low', 'party_high', 'project_summary', 'request_id', 'legacy_key',
  'created_at', 'last_message_text', 'last_message_at', 'last_message_sender',
  'unread_low', 'unread_high', 'read_low_at', 'read_high_at'], '{}');
SELECT app_lock_cols('messages', ARRAY[
  'id', 'conversation_id', 'sender_id', 'sent_at', 'legacy_key', 'deleted_at'],
  ARRAY['id', 'conversation_id', 'sender_id']::text[]);
-- Immutable once sent, and said twice: the grant, and a trigger that also holds
-- against the owner.
REVOKE UPDATE, DELETE ON messages FROM mokawlon_app;
-- And the thread itself. `firestore.rules:2289` is `allow delete: if false` —
-- one of the ten absolute prohibitions in that file — while the default grant
-- gave DELETE here and `conversations_party` is a FOR ALL policy, so a party
-- could delete their own thread. No feature asks to.
--
-- It was bounded and bounded by accident: a thread WITH messages already could
-- not go, because the cascade onto `messages` hits `messages_immutable` and the
-- whole statement fails. So only empty threads were reachable. That is why this
-- is a grant rather than a trigger — the protection that existed was a side
-- effect of a rule written about something else. (`mokawlon-90`.)
REVOKE DELETE ON conversations FROM mokawlon_app;
-- A conversation is between two named people about a named project. Analytics
-- gets that it happened and nothing that was said.
SELECT app_hide_cols('conversations', 'mokawlon_ro'::regrole,
                     ARRAY['project_summary', 'last_message_text', 'legacy_key']);
-- And the same column, denied to the application role, for a reason the
-- paragraph above states and then stops one role short. Everything it says
-- about analytics reading a social graph is true of `mokawlon_app`, which is
-- not an analyst with a query tool but the login every HTTP response is served
-- through. `chat_threads` names its eleven columns and does not name this one,
-- so no view breaks and no endpoint loses anything.
--
-- The revoke has to be the mechanism rather than a convention, because
-- `REVOKE SELECT (legacy_key)` does nothing to a role holding table-level
-- SELECT: a column cannot be subtracted from a table grant. `app_hide_cols`
-- takes the table grant away and gives back the columns by name, which is why
-- it exists and why a wildcard view over a table it has been used on stops
-- resolving. (`mokawlon-2f`.)
SELECT app_hide_cols('conversations', 'mokawlon_app'::regrole, ARRAY['legacy_key']);
SELECT app_hide_cols('conversations', 'mokawlon_worker'::regrole, ARRAY['legacy_key']);
-- `legacy_key` joins them, and it is worse in kind than the message text.
--
-- A Firestore chat id is `sorted(digits(a), digits(b)).join('_')` — TWO phone
-- numbers by construction, which is the reason this file's header gives for the
-- thread id having to stop being one. It stopped being the ADDRESS; it is still
-- in the table as `legacy_key`, and `mokawlon_ro` could read it while being
-- correctly denied `accounts.phone`.
--
-- So it is not one leaked number, it is a social graph: who talked to whom, in
-- plaintext, for every conversation ever migrated. Five rows in this export and
-- it only grows, because a legacy key is kept forever by design.
--
-- `location_raw` was a user typing a number into the wrong box. This is the
-- schema faithfully carrying what Firestore used as a key, so it will be true
-- of `legacy_*` columns this migration has not written yet. (`mokawlon-90`,
-- from a content sweep over the 68 text columns analytics can read.)
SELECT app_hide_cols('messages', 'mokawlon_ro'::regrole,
  ARRAY['text', 'image_url', 'legacy_key']);
SELECT app_hide_cols('messages', 'mokawlon_app'::regrole, ARRAY['legacy_key']);
SELECT app_hide_cols('messages', 'mokawlon_worker'::regrole, ARRAY['legacy_key']);
-- `messages.legacy_key` is the message's whole source path, and a message path
-- sits UNDER the composite chat id -- so it carries both parties too, one level
-- down from the column above and by the same construction.

-- ---------------------------------------------------------------------------
-- Who is in this conversation
-- ---------------------------------------------------------------------------
CREATE FUNCTION conversation_has(p_conversation uuid, p_account uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM conversations c
                  WHERE c.id = p_conversation
                    AND p_account IN (c.party_low, c.party_high))
$$;

-- Opening one. The pair is normalised here rather than by the caller, so A→B
-- and B→A reach the same row and the second caller gets the first caller's
-- thread instead of a duplicate.
--
-- `projectSummary` is set only when the row is created: "re-labelling the
-- thread would rewrite history they can both scroll back through."
CREATE FUNCTION conversation_open(p_other uuid, p_summary text DEFAULT '',
                                  p_request uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); lo uuid; hi uuid; found uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501';
  END IF;
  IF p_other IS NULL OR p_other = me THEN
    RAISE EXCEPTION 'a conversation has two people in it' USING ERRCODE = '23514';
  END IF;
  lo := least(me, p_other); hi := greatest(me, p_other);

  SELECT id INTO found FROM conversations WHERE party_low = lo AND party_high = hi;
  IF found IS NOT NULL THEN RETURN found; END IF;

  INSERT INTO conversations (party_low, party_high, project_summary, request_id)
  VALUES (lo, hi, left(coalesce(p_summary, ''), 200), p_request)
  ON CONFLICT (party_low, party_high) DO UPDATE SET party_low = EXCLUDED.party_low
  RETURNING id INTO found;
  RETURN found;
END $$;
-- The grant for this one is in 0150, not here, and that is not tidiness.
-- `0150_social` does `CREATE OR REPLACE FUNCTION conversation_open` to add the
-- block check, which fires the event trigger in `bootstrap.sql` again and takes
-- the grant back. A grant placed before a later replace is silently undone —
-- which is the hazard that comes with making definers unreachable by default,
-- and is worth one comment at each end rather than a rediscovery.

-- ---------------------------------------------------------------------------
-- Sending
-- ---------------------------------------------------------------------------
-- The two rules that were load-bearing in `firestore.rules`, and one that could
-- not be written there at all: the server's clock.
CREATE FUNCTION trg_messages_insert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF NEW.sender_id IS DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION 'a message is sent under the name of the person sending it'
      USING ERRCODE = '42501';
  END IF;
  IF NOT conversation_has(NEW.conversation_id, NEW.sender_id) THEN
    RAISE EXCEPTION 'not a party to this conversation' USING ERRCODE = '42501';
  END IF;
  -- DECISION P: REFUSED OPENLY. This REVERSES the policy the schema used to
  -- carry deliberately; the superseded reasoning is kept as a gravestone beside
  -- `conversation_open` in 0150, because two tests are named after it and a
  -- reader who finds only inverted tests will read it as a bug and fix it back.
  --
  -- The owner was given "silently not delivered" against "refused openly" and
  -- chose refusal, accepting in the question itself that it reveals the block.
  --
  -- WHAT THAT SETTLES IS NON-DELIVERY, NOT WORDING (`mokawlon-2f`). This raises a
  -- CODE; the API maps `blocked` to 403 and the Arabic sentence is the client's.
  -- Whether that sentence names the block ("you are blocked") or stays neutral
  -- ("this person is not accepting messages") is a second product decision the
  -- owner has not been asked, and it is not taken here.
  --
  -- SYMMETRIC ON PURPOSE, NOT BY INHERITANCE. `blocked_between` matches a block
  -- in either direction, so the BLOCKER is refused too. That is the intended
  -- shape rather than a side effect of the helper: their remedy is to unblock,
  -- and `conversation_open` has always refused them, so the two doors now agree
  -- instead of one being stricter than the other.
  -- Through a definer, and NOT by reading `conversations` here. This trigger
  -- runs as the invoking role, so a guard that consults an RLS table itself sees
  -- what the caller sees — and a refusal decided from rows the caller may not
  -- see does not fire against the caller it exists to constrain. The first
  -- version of this did read the table inline and schema-audit refused it.
  --
  -- The forward reference is safe because plpgsql resolves names when it RUNS:
  -- `conversation_blocked` is created in 0150, which needs `blocks`. A
  -- `LANGUAGE sql` body would have failed at CREATE instead.
  IF conversation_blocked(NEW.conversation_id) THEN
    RAISE EXCEPTION 'blocked' USING ERRCODE = '42501';
  END IF;
  IF NEW.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'a message is sent, not withdrawn' USING ERRCODE = '23514';
  END IF;
  NEW.sent_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER messages_insert BEFORE INSERT ON messages
  FOR EACH ROW EXECUTE FUNCTION trg_messages_insert();
-- Immutable in content, withdrawable by a moderator — and `deny_change` cannot
-- say that, because it refuses every update including the takedown route
-- `report_targets` now points here. So the rule is written out: the only column
-- that may move is `deleted_at`, and the grant says who may move it (the app
-- role cannot name it at all, so `report_resolve` is the only way).
CREATE FUNCTION trg_messages_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_etl() THEN RETURN coalesce(NEW, OLD); END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'a message is a record, not a working copy' USING ERRCODE = '42501';
  END IF;
  IF (to_jsonb(NEW) - 'deleted_at') IS DISTINCT FROM (to_jsonb(OLD) - 'deleted_at') THEN
    RAISE EXCEPTION 'a message is not edited once it is sent' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
-- WHAT ELSE DEPENDS ON THIS: it is also what stops a conversation with history
-- being destroyed. `conversations` cascades onto `messages`, so a DELETE of the
-- parent reaches this trigger and the whole statement fails. That was the only
-- thing protecting a thread until the grant above was corrected, and it is
-- still what protects one from any future caller that holds the grant.
--
-- It disappears the moment somebody follows the house idiom and the ETL bypass
-- here widens — `app_is_etl()` already lets the ETL delete a thread and all its
-- messages, which is deliberate, and is exactly as strong as "no loader does
-- that". The same shape appears at `complaints_guard`, where freezing
-- `against_id` is what stops an account named in a complaint being erased.
-- Neither property was written anywhere until they were found twice in a week.
CREATE TRIGGER messages_immutable BEFORE UPDATE OR DELETE ON messages
  FOR EACH ROW EXECUTE FUNCTION trg_messages_immutable();

-- `ChatFirestore.imagePreviewText` — «📷 صورة» — and the rule beside it: "a
-- photo with a caption previews as the caption; the glyph only stands in when
-- there are none." One definition, where the preview is written, instead of the
-- two the Dart comment asks to be kept in sync.
CREATE FUNCTION message_preview(p_text text, p_image text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS
$$ SELECT CASE WHEN btrim(coalesce(p_text, '')) <> '' THEN p_text
               WHEN p_image IS NOT NULL THEN '📷 صورة' ELSE '' END $$;

-- The counters, from the markers. Named and shared, because three paths can
-- change the answer — a message arriving, one being withdrawn or restored, and
-- somebody reading — and three half-recomputes is how they drift apart.
CREATE FUNCTION conversation_recount(p_conversation uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c conversations%ROWTYPE; latest messages%ROWTYPE;
BEGIN
  SELECT * INTO c FROM conversations WHERE id = p_conversation;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT * INTO latest FROM messages m
   WHERE m.conversation_id = c.id AND m.deleted_at IS NULL
   ORDER BY m.id DESC LIMIT 1;

  UPDATE conversations SET
    last_message_text   = coalesce(message_preview(latest.text, latest.image_url), ''),
    last_message_at     = latest.sent_at,
    last_message_sender = latest.sender_id,
    unread_low  = (SELECT count(*) FROM messages m
                    WHERE m.conversation_id = c.id AND m.deleted_at IS NULL
                      AND m.sender_id = c.party_high AND m.sent_at > c.read_low_at),
    unread_high = (SELECT count(*) FROM messages m
                    WHERE m.conversation_id = c.id AND m.deleted_at IS NULL
                      AND m.sender_id = c.party_low AND m.sent_at > c.read_high_at)
  WHERE id = c.id;
END $$;

CREATE FUNCTION trg_messages_fanout() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE conversations c
     SET last_message_text = message_preview(NEW.text, NEW.image_url),
         last_message_at = NEW.sent_at,
         last_message_sender = NEW.sender_id,
         -- The counter belongs to whoever did NOT send it.
         unread_low  = c.unread_low  + CASE WHEN NEW.sender_id = c.party_high THEN 1 ELSE 0 END,
         unread_high = c.unread_high + CASE WHEN NEW.sender_id = c.party_low  THEN 1 ELSE 0 END
   WHERE c.id = NEW.conversation_id;
  RETURN NULL;
END $$;
CREATE TRIGGER messages_fanout AFTER INSERT ON messages
  FOR EACH ROW EXECUTE FUNCTION trg_messages_fanout();

-- A withdrawn message has to leave the preview too, and that is not a
-- decrement — it is a recompute, for the same reason `trg_reviews_aggregate`
-- recomputes rather than adjusts. Without it a message taken down for abuse
-- stays on the chat-list screen of both parties, in full, including the person
-- it was aimed at, until somebody happens to send another one. That is the half
-- of a takedown a complainant actually sees.
--
-- Keyed on `deleted_at` changing in either direction, so `report_restore` puts
-- the preview back the same way it puts the message back.
CREATE FUNCTION trg_messages_withdrawn() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM conversation_recount(NEW.conversation_id);
  RETURN NULL;
END $$;
CREATE TRIGGER messages_withdrawn AFTER UPDATE OF deleted_at ON messages
  FOR EACH ROW WHEN (OLD.deleted_at IS DISTINCT FROM NEW.deleted_at)
  EXECUTE FUNCTION trg_messages_withdrawn();

-- `markRead` — "one write, and only when it would change".
CREATE FUNCTION conversation_mark_read(p_conversation uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id();
BEGIN
  IF me IS NULL OR NOT conversation_has(p_conversation, me) THEN
    RAISE EXCEPTION 'not a party to this conversation' USING ERRCODE = '42501';
  END IF;
  UPDATE conversations
     SET read_low_at  = CASE WHEN party_low  = me THEN now() ELSE read_low_at  END,
         read_high_at = CASE WHEN party_high = me THEN now() ELSE read_high_at END
   WHERE id = p_conversation
     AND ((party_low = me AND unread_low > 0) OR (party_high = me AND unread_high > 0));
  IF FOUND THEN PERFORM conversation_recount(p_conversation); END IF;
END $$;
REVOKE ALL ON FUNCTION conversation_mark_read(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION conversation_mark_read(uuid) TO mokawlon_app;

-- ---------------------------------------------------------------------------
-- The list a party actually reads
-- ---------------------------------------------------------------------------
-- `participantNames` is dropped, like every other snapshot of another document
-- in this schema: it existed "so the list never has to read the users
-- collection", and a join costs nothing.
CREATE VIEW chat_threads WITH (security_invoker = true) AS
  SELECT c.id, c.party_low, c.party_high, c.project_summary, c.request_id,
         c.last_message_text, c.last_message_at, c.last_message_sender,
         c.unread_low, c.unread_high, c.created_at,
         lo.name AS name_low, hi.name AS name_high,
         lo.image_url AS image_low, hi.image_url AS image_high
    FROM conversations c
    JOIN accounts lo ON lo.id = c.party_low
    JOIN accounts hi ON hi.id = c.party_high;

-- ---------------------------------------------------------------------------
-- A reported message now has somewhere to go
-- ---------------------------------------------------------------------------
-- `0120_reports` left this row with a NULL `target_table` and a test naming it,
-- because the table did not exist yet. It does.
UPDATE report_targets
   SET target_table = 'messages', owner_column = 'sender_id',
       hide_at_column = 'deleted_at'
 WHERE kind = 'chatMessage';

-- ---------------------------------------------------------------------------
-- Where every field of a `chats` document lands
-- ---------------------------------------------------------------------------
--   participants[]      -> party_low + party_high, sorted by the database
--   projectSummary      -> project_summary
--   lastMessageText     -> last_message_text  [derived] via message_preview
--   lastMessageAt       -> last_message_at
--   lastMessageSender   -> last_message_sender
--   unread{}            -> unread_low + unread_high
--   participantNames{}  -> dropped: a snapshot of accounts.name — JOIN
--   the document id     -> legacy_key (and the pair it encoded is the UNIQUE)
--
-- and of a message:
--
--   senderPhone -> sender_id · text -> text · imageUrl -> image_url
--   sentAt      -> sent_at, stamped by the server rather than asked for
