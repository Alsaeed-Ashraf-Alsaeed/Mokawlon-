-- منصة مقاولون — a project shows its poster's first name, and nothing else of them (the owner, 29 September 2026).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- The owner, 29 September 2026: "people should see at least some data in public"; asked how much,
-- **a · first name only** (YOUR-STEPS). The board card and the project page show the poster's first
-- name, and no photo. Until now neither carried anything of the customer: the board's views hold
-- `customer_id` for D1's blocks filter, and no route publishes it.
--
-- ## What a first name is — decided by the implementing session, recorded in YOUR-STEPS
--
-- The first word of the account name — two words when the first is «عبد» or «أبو», which begin one
-- name in Arabic («عبد الله», «أبو محمد») — and only when it is made of LETTERS: Arabic or Latin,
-- read composed (NFC), the tatweel and at most three Arabic marks after each letter, words joined by
-- a space, an apostrophe or a hyphen, forty characters at most. A FAMILY NAME JOINED BY A HYPHEN
-- stays out of it where it can be told: a name with an Arabic letter in it splits on the hyphen
-- («محمد-القحطاني» → «محمد», «Ali-القحطاني» → «Ali»), and a Latin one is cut at a hyphen or an
-- apostrophe followed by Al or El («Ahmed-AlQahtani» → «Ahmed»), keeping «Jean-Luc» and «O'Brien»
-- (rev, OC-4). A Latin family name joined otherwise («Ahmed-Hassan») cannot be told from a
-- hyphenated given name and shows — recorded, not missed. Anything else publishes NOTHING: a name
-- that begins with a phone number, an e-mail address, a digit or a symbol, or one word longer than
-- a name, is ''. An allowlist on purpose: a denylist of what a phone or an address looks like would
-- have to list every way one can be typed, and the way it missed would be printed on a public page.
--
-- ## Stored, not joined
--
-- Joining `accounts` into the board's views would run `accounts_read`'s seven-way row policy on
-- every row of every page (34x at 50,000 rows, measured in batch 21), and a guest may not see a
-- customer's account row at all. So the answer is stored on the project, as `owner_visible` is
-- (0309), and kept by the same two kinds of trigger:
--
--   - `requests_set_poster_first_name`, BEFORE INSERT OR UPDATE OF customer_id, poster_first_name:
--     derives it from the customer's account. On an UPDATE OF the column itself it derives it again,
--     so the column always says what the account's name says — a script cannot write another value
--     into it.
--   - `accounts_poster_first_name`, AFTER UPDATE OF name: a renamed customer's projects follow,
--     written only where the value differs; `requests_customer` serves the WHERE.
--
-- The app cannot write the column: `requests` is granted to it column by column (0040), and a
-- column added later carries neither an INSERT nor an UPDATE grant. The reporting login reads it,
-- as it reads `accounts.name` — 0312's rule: every column of `requests` is readable to reporting
-- except the ones hidden on purpose, and the test holds that set.
--
-- ## Where it is read
--
-- `request_board` and `request_shown` gain the column at their end, and D1 and D2 publish it as
-- `posterFirstName`. No other surface changes: «عروضي», the quotes and the notices are as they were.

CREATE FUNCTION first_name_of(full_name text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  WITH cleaned AS (
    -- Composed first (NFC): a decomposed «José» becomes the Latin-1 é, and a stack of combining
    -- marks, which composes to nothing, stays outside the letters below (rev, OC-4 fix). The
    -- direction marks a keyboard or a paste leaves in a name (LRM, RLM, ALM) say nothing about it, a
    -- no-break space is a space, and the typographic apostrophe iOS types is an apostrophe.
    SELECT btrim(translate(replace(normalize(coalesce(full_name, ''), NFC), U&'\00A0', ' '),
                           U&'\2019\200E\200F\061C', ''''),
                 E' \t\r\n') AS s
  ), words AS (
    -- A name with an Arabic letter anywhere in it splits on a hyphen too: Arabic given names are not
    -- hyphenated, so «محمد-القحطاني» and «Ali-القحطاني» are a first name and a family name (rev, OC-4).
    SELECT regexp_split_to_array(s,
             CASE WHEN s ~ '[\u0621-\u063A\u0641-\u064A\u0671-\u06D3\u06D5]' THEN E'[ \t\r\n-]+'
                  ELSE E'[ \t\r\n]+' END) AS w
      FROM cleaned
  ), first AS (
    SELECT CASE WHEN w[1] IN ('عبد', 'أبو', 'ابو') AND array_length(w, 1) >= 2
                THEN w[1] || ' ' || w[2] ELSE w[1] END AS n
      FROM words
  ), cut AS (
    -- A Latin first word keeps its hyphen or apostrophe (Jean-Luc, O'Brien) but not a family name
    -- joined by one: from a joiner followed by Al or El, in any case, it is cut («Ahmed-AlQahtani»).
    -- A family name joined without Al or El («Ahmed-Hassan») cannot be told from a hyphenated given
    -- name and is kept: cutting at every hyphen would make «Jean-Luc» «Jean» (recorded, OC-4 fix).
    SELECT regexp_replace(n, '[''-][AaEe][Ll].*$', '') AS n FROM first
  ), shape AS (
    -- A word: a letter, then letters or the tatweel, each followed by at most three Arabic marks
    -- (U+064B–065F and the dagger alif U+0670: a shadda, a vowel and a dagger alif are three), so a
    -- stack of marks cannot print a tall glyph across a card. No Latin combining mark is in it: NFC
    -- has composed every one that makes a letter. Latin: A–Z, Latin-1 (× and ÷ excluded) and Latin
    -- Extended-A (Turkish ğ, ş, ı among them); Arabic: U+0621–063A, 0641–064A, 0671–06D3, 06D5. No
    -- digit of any script is in either class (U+0660–0669 and U+06F0–06F9 fall outside the ranges).
    SELECT '[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u017F\u0621-\u063A\u0641-\u064A\u0671-\u06D3\u06D5][\u064B-\u065F\u0670]{0,3}'
           || '(?:[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u017F\u0621-\u063A\u0640-\u064A\u0671-\u06D3\u06D5][\u064B-\u065F\u0670]{0,3})*' AS word
  )
  SELECT CASE WHEN n ~ ('^' || word || '([ ''-]' || word || ')*$') AND length(n) <= 40 THEN n ELSE '' END
    FROM cut, shape
$$;

COMMENT ON FUNCTION first_name_of(text) IS
  'The first name a project shows of its poster (0318): the first word of the account name, two '
  'when it begins «عبد» or «أبو», no family name joined by a hyphen in Arabic or led by Al or El in '
  'Latin, and only when made of letters — anything else is the empty string.';

ALTER TABLE requests ADD COLUMN poster_first_name text NOT NULL DEFAULT ''
  CONSTRAINT requests_poster_first_name_length CHECK (length(poster_first_name) <= 40);

CREATE FUNCTION trg_set_poster_first_name() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- From the account, always — on an UPDATE OF the column itself too, so nothing written into it
  -- directly survives. No ETL bypass: the loader's projects are the ones it most needs to fill.
  NEW.poster_first_name := coalesce(
    (SELECT first_name_of(a.name) FROM accounts a WHERE a.id = NEW.customer_id), '');
  RETURN NEW;
END $$;

CREATE TRIGGER requests_set_poster_first_name
  BEFORE INSERT OR UPDATE OF customer_id, poster_first_name ON requests
  FOR EACH ROW EXECUTE FUNCTION trg_set_poster_first_name();

CREATE FUNCTION trg_poster_first_name() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE first_ text := first_name_of(NEW.name);
BEGIN
  -- Written only where it differs, as `trg_owner_visibility` writes its flag.
  UPDATE requests SET poster_first_name = first_
   WHERE customer_id = NEW.id AND poster_first_name IS DISTINCT FROM first_;
  RETURN NULL;
END $$;

CREATE TRIGGER accounts_poster_first_name
  AFTER UPDATE OF name ON accounts
  FOR EACH ROW WHEN (OLD.name IS DISTINCT FROM NEW.name)
  EXECUTE FUNCTION trg_poster_first_name();

-- Every project already stored, from its customer's account — only where the default is wrong. The
-- statement names the column, so the trigger above derives each value; the expression here only
-- picks the rows. It stamps `updated_at` through `requests_touch`, as 0309's did; every database
-- today is built from empty, so it meets no rows.
UPDATE requests r
   SET poster_first_name = first_name_of(a.name)
  FROM accounts a
 WHERE a.id = r.customer_id
   AND first_name_of(a.name) <> '';

GRANT SELECT (poster_first_name) ON requests TO mokawlon_ro;

-- Both views gain the column at their end; every WITH clause repeated, because a replace without
-- one resets `security_invoker` and the row policy stops applying.
CREATE OR REPLACE VIEW request_board WITH (security_invoker = true) AS
  SELECT r.id, r.slug, r.details,
         r.city_id, r.region_id, r.district_id,
         r.project_type_key, r.contract_scope, r.budget_min, r.budget_max,
         r.is_urgent, r.specs,
         r.applications_count, r.published_at, r.search,
         r.customer_id,
         coalesce(v.views, 0) AS views,
         r.services_unmapped,
         r.poster_first_name
    FROM requests r
    LEFT JOIN content_view_counts v ON v.target = 'request' AND v.content_id = r.id
   WHERE r.status = 'open' AND r.deleted_at IS NULL;

CREATE OR REPLACE VIEW request_shown WITH (security_invoker = true) AS
  SELECT r.id, r.slug, r.details,
         r.city_id, r.region_id, r.district_id,
         r.project_type_key, r.contract_scope, r.budget_min, r.budget_max,
         r.is_urgent, r.specs,
         r.applications_count, r.published_at, r.search,
         r.customer_id,
         coalesce(v.views, 0) AS views,
         r.services_unmapped,
         r.status,
         r.poster_first_name
    FROM requests r
    LEFT JOIN content_view_counts v ON v.target = 'request' AND v.content_id = r.id
   WHERE r.status IN ('open', 'closed', 'inProgress', 'completed') AND r.deleted_at IS NULL;
