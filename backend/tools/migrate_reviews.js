// Backfills the reviews migration described in `REVIEWS_MIGRATION.md`.
//
// Run from the repo owner's own machine, against production, with a service
// account key:
//
//   GOOGLE_APPLICATION_CREDENTIALS=~/keys/mokawlon-admin.json \
//     node backend/tools/migrate_reviews.js --phase audit
//
// Nothing in `tools/` is deployed and this file is no exception: it is a
// one-shot operator tool that runs on the Admin SDK, which bypasses security
// rules entirely. That is the only reason it can write `hires` (`allow write:
// if false`) and the four server-owned aggregates on `users/{phone}` at all.
//
// ## The three properties every phase holds
//
// **Idempotent.** Reviews are written with `create()` and an id derived from
// their contents, hires with `arrayUnion` on a merge, aggregates with a
// recomputation from the subcollection. Running a phase twice changes nothing;
// running it while the app is live changes nothing it did not already intend.
//
// **Resumable.** Users are paged by `__name__` in blocks of 200 and the last id
// of every page is printed and logged, so a run that dies at user 900 resumes
// with `--start-after <that phone>` rather than from the top. Firestore has no
// offset that is not a scan, and `__name__` is the only ordering every user
// document is guaranteed to have.
//
// **Safe by default.** Without `--commit` every phase reads, computes, logs and
// prints exactly what it would have written, and writes nothing. A migration
// tool whose default is to write is a tool that eventually writes by accident.
//
// ## The phases, in order
//
// See the usage text at the bottom of this file — it is the authoritative list
// and it is what `--help` prints. There is no phase 4 on purpose.

const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');
// Imported from the modular entry point rather than reached through
// `admin.firestore.FieldValue`, matching `backend/functions/index.js` — where the
// namespaced accessor came back undefined under the emulator's wrapper and
// `verifyOtp` threw instead of answering. This entry point resolves identically
// in both environments, and this script is run against the emulator during
// rehearsal before it is ever pointed at production.
const {FieldValue, FieldPath} = require('firebase-admin/firestore');

// ------------------------------------------------------------------ constants

/// Users read per page. Firestore's cost is per document either way; the block
/// size is about how much work is lost when a run dies, and 200 is roughly a
/// second of it.
const USER_PAGE_SIZE = 200;

/// Reviews read per page out of one subject's subcollection in phase 3. A
/// contractor with 4,000 reviews must not be held in memory as one array.
const REVIEW_PAGE_SIZE = 500;

/// Firestore's hard ceiling on a batched write is 500 operations. 400 leaves
/// room to append a write to a group without re-chunking, and keeps a single
/// failed commit's blast radius smaller during the per-document retry below.
const BATCH_LIMIT = 400;

/// The phone shape `looksLikePhone` accepts in `firestore.rules.next`, and the
/// shape `verifyOtp` mints a uid in. A user document keyed by anything else can
/// never write a review and can never be the subject of one, because the rule
/// builds the id it expects out of `request.auth.uid` and compares.
const PHONE_PATTERN = /^\+[0-9]{6,15}$/;

/// `ReviewCriterion.values` in `lib/data/models/rate__model.dart`, by `.name`,
/// which is the wire format on both sides. Duplicated rather than shared
/// because Dart and Node have no common source; a criterion added there and not
/// here is silently left out of `criteriaAvg`, which is why phase 3 logs any
/// criteria key it does not recognise instead of dropping it quietly.
const CRITERIA = ['workmanship', 'punctuality', 'cleanliness', 'priceAccuracy'];

/// The range `firestore.rules.next` accepts on create, and the range
/// `onReviewWritten` averages over — `MIN_CRITERION`/`MAX_CRITERION` there.
///
/// A score outside it is dropped, never pulled to the edge. A clamped 7 is a 5
/// nobody wrote, and it moves the contractor's average by an amount that
/// depends on which of the two writers touched the document last: the trigger
/// recomputes from the subcollection and never clamps, so a row this script
/// clamped in would be counted at its stored value there and at 5 here, and the
/// stars on the card would stop describing the score the feed is sorted by.
const RATE_MIN = 1;
const RATE_MAX = 5;

/// How many reviews `criteriaAvg` is computed over, newest first — the same cap
/// and the same window as `REVIEW_CRITERIA_SCAN_LIMIT` in `backend/functions/index.js`.
///
/// Without it this script averages a contractor's criteria over every review
/// they have and the trigger averages them over the newest 500, so the bars
/// would change value the next time anyone reviewed that account, with nothing
/// having gone wrong.
const REVIEW_CRITERIA_SCAN_LIMIT = 500;

/// The rating prior, and it is deliberately switched off.
///
/// `ratingScore` is the directory's new sort key. With a prior it would be a
/// Bayesian average — every contractor's score pulled toward
/// `RATING_PRIOR_MEAN` by `RATING_PRIOR_WEIGHT` imaginary reviews, which is the
/// standard fix for the live bug where one 5.0 outranks fifty 4.8s.
///
/// It ships at weight 0 because turning it on reorders the top of the feed on
/// the same day the data moves, and then nobody can tell a ranking change from
/// a migration fault. Raise the weight (3 is the usual starting point), re-run
/// phase 3, and change it in `onReviewWritten` in the same commit — the two
/// must always agree, and the field, the index and the query are identical
/// either way.
///
/// The formula below is written so that weight 0 reduces to exactly the plain
/// average — same floating-point result, not merely the same value to a few
/// decimals — so this constant can be raised later without the switch itself
/// moving a single score.
const RATING_PRIOR_MEAN = 4.0;
/// Weight of the prior, in reviews.
///
/// At 0 the score is the plain average, and a single five-star tap outranks a
/// contractor with fifty reviews at 4.9 — so the directory's top is whoever was
/// rated once, most generously. That was correct *during* the migration, where
/// a reordering would have been indistinguishable from a migration fault, and
/// the formula below was written so raising it later moves no score by
/// accident.
///
/// The migration is done, so it is raised. At 5 a rating is worth something
/// only once a few of them agree:
///
///   1 review  x 5.0  ->  4.17
///   1 review  x 3.0  ->  3.83
///   20 reviews x 4.8 ->  4.64   (correctly above both)
///
/// The mean is 4.0 rather than 3.0 because an unrated Saudi contractor in this
/// directory is not presumed mediocre — they are presumed ordinary, and one
/// enthusiastic customer should nudge them, not crown them.
const RATING_PRIOR_WEIGHT = 5;

/// Where the JSONL run log lands. One object per line, one line per decision,
/// including the ones that were dry runs: this is the only record of what the
/// migration did to a live database, and it has to survive the terminal
/// scrollback that produced it.
const LOG_DIR = '/tmp';

// ------------------------------------------------------------------ arguments

function parseArgs(argv) {
  const args = {
    phase: '',
    commit: false,
    dryRun: false,
    verify: false,
    prune: false,
    confirmExport: false,
    startAfter: '',
    project: '',
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '--phase':
        args.phase = argv[++i] || '';
        break;
      case '--start-after':
        args.startAfter = argv[++i] || '';
        break;
      case '--project':
        args.project = argv[++i] || '';
        break;
      case '--commit':
        args.commit = true;
        break;
      case '--dry-run':
        args.dryRun = true;
        break;
      case '--verify':
        args.verify = true;
        break;
      case '--prune':
        args.prune = true;
        break;
      case '--confirm-export':
        args.confirmExport = true;
        break;
      case '--help':
      case '-h':
        args.help = true;
        break;
      default:
        throw new Error(`unknown argument: ${arg}`);
    }
  }

  // Passing both says two opposite things about a run against production, and
  // guessing which one was meant is exactly the guess this tool must not make.
  if (args.commit && args.dryRun) {
    throw new Error('--commit and --dry-run contradict each other');
  }
  return args;
}

// -------------------------------------------------------------------- logging

/// The JSONL run log.
///
/// Opened before a single document is read, so a run can never get as far as
/// writing to Firestore with nowhere to record what it wrote. After that a
/// failed line is reported once and the run continues — losing the log of a
/// write that already landed is bad, but aborting halfway through a batch
/// because /tmp filled up is worse.
class RunLog {
  constructor(phase) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    this.path = path.join(LOG_DIR, `migrate_reviews-${phase}-${stamp}.jsonl`);
    this.fd = fs.openSync(this.path, 'a');
    this.phase = phase;
    this.broken = false;
    this.lines = 0;
  }

  write(event, fields) {
    if (this.broken) return;
    try {
      fs.writeSync(this.fd, `${JSON.stringify({
        at: new Date().toISOString(),
        phase: this.phase,
        event,
        ...fields,
      })}\n`);
      this.lines++;
    } catch (err) {
      this.broken = true;
      console.warn('run log write failed', {
        path: this.path,
        detail: err.message,
      });
    }
  }

  close() {
    try {
      fs.closeSync(this.fd);
    } catch (err) {
      console.warn('run log close failed', {detail: err.message});
    }
  }
}

// -------------------------------------------------------------------- helpers

function chunk(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/// Reads a stored value as a finite number, mirroring `asNum` in
/// `lib/data/models/json_parsing.dart`.
///
/// Not defensive decoration: `rate` genuinely arrives as a `String` on some
/// documents (the app's own helpers accept numeric text everywhere else), and
/// `NaN`/`Infinity` are genuinely in there — older builds divided by zero and
/// wrote the result into `commulativeRating`. Returns `null` for anything that
/// is not a finite number, so callers must decide what to do rather than
/// silently getting a 0 that averages like a real score.
function toFiniteNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/// The one validity test in this file, and it is `onReviewWritten`'s: finite,
/// and inside the range the rules accept. Nothing is clamped — see `RATE_MIN`.
///
/// Takes a `toFiniteNumber` result, so `null` (unparseable, NaN, Infinity)
/// fails on the first clause exactly as a non-finite number does.
function isValidScore(value) {
  return Number.isFinite(value) && value >= RATE_MIN && value <= RATE_MAX;
}

function asText(value) {
  return typeof value === 'string' ? value : '';
}

function isPhoneId(id) {
  return typeof id === 'string' && PHONE_PATTERN.test(id);
}

/// The rater's phone, under either wire name.
///
/// `RateModel.toJson` writes both — `raterPhone` is what the rules compare
/// against `request.auth.uid`, `rateAdderPhone` is the older name a dozen call
/// sites still read — and every element written before that change carries only
/// the old one.
function raterOf(element) {
  const preferred = asText(element.raterPhone).trim();
  return preferred || asText(element.rateAdderPhone).trim();
}

/// Whether an error is Firestore's ALREADY_EXISTS, which is what a re-run of
/// phase 2 is *supposed* to produce on every document it already wrote.
///
/// Checked three ways because the code arrives as the gRPC number through the
/// Admin SDK, as the string form through some wrappers, and as neither when the
/// transport rewrites it — and mistaking it for a real failure would turn a
/// free re-run into a run that reports thousands of errors.
function isAlreadyExists(err) {
  return err.code === 6
      || err.code === 'already-exists'
      || /ALREADY_EXISTS/i.test(err.message || '');
}

/// A document id Firestore will actually accept, and that addresses one
/// document rather than a subcollection.
///
/// The '/' check is the one that matters. Review ids are built by
/// concatenation, so a slash inside a `projectDate` or a `date` would silently
/// turn `reviews/{rater}|{date}` into a path two levels deeper — the same
/// failure `projectDateOk()` in `firestore.rules.next` refuses at the door.
function isUsableDocId(id) {
  return typeof id === 'string'
      && id.length > 0
      && id.length <= 1500
      && !id.includes('/')
      && id !== '.'
      && id !== '..'
      && !/^__.*__$/.test(id);
}

// ---------------------------------------------------------------- user paging

/// Walks `users` in blocks of [USER_PAGE_SIZE], ordered by `__name__`.
///
/// The cursor is the last document id of the page, which is also exactly what
/// `--start-after` takes — so the resume hint printed on a failure is a
/// command the operator can paste, not a number they have to interpret.
async function forEachUserPage(db, args, log, handler) {
  let cursor = args.startAfter || null;
  let users = 0;
  let pages = 0;

  for (;;) {
    let query = db
      .collection('users')
      .orderBy(FieldPath.documentId())
      .limit(USER_PAGE_SIZE);
    if (cursor) query = query.startAfter(cursor);

    let page;
    try {
      page = await query.get();
    } catch (err) {
      console.error('user page read failed', {
        after: cursor || '(start)',
        detail: err.message,
      });
      throw err;
    }

    if (page.empty) break;

    try {
      await handler(page.docs);
    } catch (err) {
      // The resume point is the page we were *entering*, not the one we
      // finished: a handler that died halfway has to redo its own page, and
      // every phase is idempotent precisely so that redoing it is free.
      console.error('page handler failed — resume with the printed cursor', {
        resumeAfter: cursor || '(start)',
        detail: err.message,
      });
      throw err;
    }

    cursor = page.docs[page.docs.length - 1].id;
    users += page.docs.length;
    pages++;
    log.write('page', {lastId: cursor, users});
    console.log('page done', {pages, users, lastId: cursor});

    if (page.docs.length < USER_PAGE_SIZE) break;
  }

  return {users, pages, lastId: cursor};
}

// -------------------------------------------------------------- batch writing

/// `create()`s every write, in blocks of [BATCH_LIMIT], treating ALREADY_EXISTS
/// as a skip.
///
/// A batch is all-or-nothing, so one already-migrated review would fail the
/// other 399 with it. On any commit failure the group is retried one document
/// at a time, which isolates the existing rows as skips and leaves a real
/// failure attributable to a single id. That retry is what makes re-running
/// phase 2 free rather than merely harmless.
async function createAll(db, writes, log, {dryRun}) {
  const totals = {created: 0, skipped: 0, failed: 0, wouldWrite: 0};
  if (writes.length === 0) return totals;

  if (dryRun) {
    // `wouldWrite`, not `created`: nothing here has been measured against what
    // is already in the database. Counting these as creations made a dry run
    // after a committed run report every migrated review as new, which is the
    // one number an operator reads as "the run did not land" — and the reflex
    // is to run it again against production.
    totals.wouldWrite = writes.length;
    return totals;
  }

  for (const group of chunk(writes, BATCH_LIMIT)) {
    const batch = db.batch();
    for (const write of group) batch.create(write.ref, write.data);

    try {
      await batch.commit();
      totals.created += group.length;
      continue;
    } catch (err) {
      log.write('batchRetry', {
        size: group.length,
        alreadyExists: isAlreadyExists(err),
        detail: err.message,
      });
    }

    for (const write of group) {
      try {
        await write.ref.create(write.data);
        totals.created++;
      } catch (err) {
        if (isAlreadyExists(err)) {
          totals.skipped++;
          log.write('skipExisting', {path: write.ref.path});
        } else {
          totals.failed++;
          console.error('create failed', {
            path: write.ref.path,
            detail: err.message,
          });
          log.write('createFailed', {
            path: write.ref.path,
            detail: err.message,
          });
        }
      }
    }
  }

  return totals;
}

/// Merging `set()`s in blocks of [BATCH_LIMIT]. Used by the phases that update
/// documents which already exist and must keep every field this script does not
/// name — a non-merging set on a user document would drop `assessments`,
/// `comments` and the profile with them.
async function setAll(db, writes, log, {dryRun}) {
  const totals = {written: 0, failed: 0};
  if (writes.length === 0) return totals;

  if (dryRun) {
    totals.written = writes.length;
    return totals;
  }

  for (const group of chunk(writes, BATCH_LIMIT)) {
    const batch = db.batch();
    for (const write of group) batch.set(write.ref, write.data, {merge: true});

    try {
      await batch.commit();
      totals.written += group.length;
      continue;
    } catch (err) {
      log.write('batchRetry', {size: group.length, detail: err.message});
    }

    for (const write of group) {
      try {
        await write.ref.set(write.data, {merge: true});
        totals.written++;
      } catch (err) {
        totals.failed++;
        console.error('set failed', {
          path: write.ref.path,
          detail: err.message,
        });
        log.write('setFailed', {path: write.ref.path, detail: err.message});
      }
    }
  }

  return totals;
}

// ------------------------------------------------------- shared reading logic

/// Every `(contractor -> set of project dates)` this customer actually approved
/// an offer on.
///
/// This is the fact the hire index is an index *of*, and the only thing in the
/// database that proves a hire — which is why `hires` is `allow write: if
/// false` and why phase 0 measures every hire document against this. An
/// application the contractor filed and approved themselves cannot appear here,
/// because `.next` splits create from update and only the project's owner may
/// set `approved`.
///
/// The project date is read from the document's `date` FIELD, falling back to
/// its id. Those are the same string for every request the app has ever
/// written, but `AskedService.fromJson` is handed the data alone and never sees
/// the id — so the client's `_recordHire` stamps the field, the review carries
/// the field, and matching the id here instead would produce a `serviceDates`
/// entry no review ever compares equal to.
///
/// Returns `{approvals, mismatches, failed}`, and `failed` is the field every
/// caller has to read BEFORE acting on the map.
///
/// An empty map used to say two opposite things: "this customer approved
/// nobody", and "a read threw and this script knows nothing about this
/// customer". Every pass downstream acts on that emptiness by REMOVING an
/// entitlement — phase 0 calls the hire an orphan, phase 1 strips its dates,
/// `--prune --commit` deletes the document — so one transient failure was one
/// customer's real hires gone, with no undo and with the run still exiting 0.
/// `failed` counts the reads that threw so nobody has to infer it.
async function readApprovals(userRef, log) {
  const approvals = new Map();
  const mismatches = [];
  let failed = 0;

  let services;
  try {
    services = await userRef.collection('askedServices').get();
  } catch (err) {
    console.error('askedServices read failed', {
      customer: userRef.id,
      detail: err.message,
    });
    log.write('readFailed', {
      customer: userRef.id,
      collection: 'askedServices',
      detail: err.message,
    });
    // Nothing was read, so the empty map is not a fact about this customer.
    return {approvals, mismatches, failed: 1};
  }

  for (const service of services.docs) {
    const data = service.data() || {};
    const fieldDate = asText(data.date).trim();
    const serviceDate = fieldDate || service.id;
    if (fieldDate && fieldDate !== service.id) {
      // Handed back, not merely logged. This is the one condition under which
      // this script and `onApplicationApproved` write DIFFERENT strings into
      // `serviceDates` for the same job — one takes the field, the other the id
      // — and a review carrying either one is then denied against the other.
      // A JSONL line no report reads and no exit status reflects is not a gate.
      const mismatch = {
        customer: userRef.id,
        docId: service.id,
        field: fieldDate,
      };
      mismatches.push(mismatch);
      log.write('serviceDateMismatch', mismatch);
    }

    let applications;
    try {
      applications = await service.ref.collection('applications').get();
    } catch (err) {
      console.error('applications read failed', {
        customer: userRef.id,
        serviceDate,
        detail: err.message,
      });
      log.write('readFailed', {
        customer: userRef.id,
        serviceDate,
        collection: 'applications',
        detail: err.message,
      });
      // Counted, not swallowed. Walking on left an approval that exists out of
      // the map, which every caller reads as a hire nothing backs.
      failed++;
      continue;
    }

    for (const application of applications.docs) {
      const app = application.data() || {};
      if (app.status !== 'approved') continue;

      const contractor = asText(app.contractorPhone).trim() || application.id;
      if (!contractor) continue;

      let record = approvals.get(contractor);
      if (!record) {
        record = {
          contractorPhone: contractor,
          contractorName: asText(app.contractorName).trim(),
          serviceDates: new Set(),
          latestDate: '',
          projectSummary: '',
        };
        approvals.set(contractor, record);
      }

      record.serviceDates.add(serviceDate);
      // `date` is `DateTime.now().toString()`, which sorts lexicographically,
      // so "most recent" needs no parsing — and parsing it would be the risk,
      // since the format has no timezone and changed across builds.
      if (serviceDate > record.latestDate) {
        record.latestDate = serviceDate;
        record.projectSummary = excerpt(asText(data.serviceDetails));
      }
      if (!record.contractorName) {
        record.contractorName = asText(app.contractorName).trim();
      }
    }
  }

  return {approvals, mismatches, failed};
}

/// Mirrors `UsersCubit._excerpt`, so a hire this script writes and a hire the
/// client wrote for the same project carry the same `projectSummary` and the
/// merge is genuinely a no-op rather than a rewrite of the same field with a
/// different value.
function excerpt(raw, max = 120) {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max)}...`;
}

/// Every date a hire document claims, from the list and from the display field.
function hireDates(data) {
  const dates = new Set();
  if (Array.isArray(data.serviceDates)) {
    for (const value of data.serviceDates) {
      const text = asText(value).trim();
      if (text) dates.add(text);
    }
  }
  const single = asText(data.serviceDate).trim();
  if (single) dates.add(single);
  return dates;
}

// ------------------------------------------------------------ phase 0: audit

/// The classes phase 0 counts.
///
/// `blocking` says whether a non-zero count means "stop and fix the data";
/// everything else is a class this script already has a defined answer for, and
/// the answer is stated here so the operator reading the report does not have
/// to go and find it in the code. The process gate is still the exit status:
/// phase 0 exits non-zero while ANY class is non-zero, so a wrapper script
/// cannot run the rest of the migration behind the operator's back. Deciding
/// that the handled classes are acceptable is a human act, and running phase 1
/// afterwards is how the human records it.
const AUDIT_CLASSES = {
  badUserId: {
    blocking: true,
    what: 'user doc id is not +digits — the account can neither write nor '
        + 'receive a review under looksLikePhone, whatever this migration does',
  },
  rateNotFinite: {
    blocking: true,
    what: 'assessment rate is NaN, Infinity or unparseable — phase 2 drops the '
        + 'row and phase 3 excludes it from the average',
  },
  rateOutOfRange: {
    blocking: true,
    what: 'assessment rate is outside 1..5 — phase 2 drops the row and phase 3 '
        + 'leaves it out of the average, the same test onReviewWritten applies',
  },
  missingRater: {
    blocking: true,
    what: 'no rateAdderPhone/raterPhone — half of the review id is missing, so '
        + 'phase 2 cannot write the row at all',
  },
  missingDate: {
    blocking: true,
    what: 'no date — a legacy row with no projectDate has nothing left to '
        + 'build an id from, and orderBy(date) would not place it',
  },
  selfReview: {
    blocking: true,
    what: 'rater is the subject — a self-rating, which .next refuses outright '
        + '(request.auth.uid != phone)',
  },
  duplicatePair: {
    blocking: false,
    what: 'two elements share (rater, projectDate) — phase 2 keeps both under '
        + '|2, |3 in array order; the newest build cannot create these',
  },
  emptyProjectDate: {
    blocking: false,
    what: 'no projectDate — every rating written before the hire gate existed. '
        + 'Phase 2 writes these as {rater}|legacy-{date} with legacy: true, '
        + 'and they render without the verified badge. Expected to be large',
  },
  orphanHire: {
    blocking: true,
    what: 'hire document with no approved application behind any of its dates '
        + '— forged or orphaned under today\'s open rules, and each one is a '
        + 'standing entitlement to review a stranger. Phase 1 empties its '
        + 'serviceDates; --prune deletes the document itself',
  },
  unbackedHireDate: {
    blocking: true,
    what: 'hire carries a date with no approved application alongside dates '
        + 'that have one — a forged or stale entry riding on a real hire, and '
        + 'the whole reason hires is `allow write: if false`. Phase 1 removes '
        + 'exactly these dates with arrayRemove',
  },
  serviceDateMismatch: {
    blocking: true,
    what: 'askedServices doc id and its `date` field disagree — the one case '
        + 'where this script and onApplicationApproved write DIFFERENT strings '
        + 'into serviceDates, so a review matching one is denied against the '
        + 'other. Fix the row before phase 1',
  },
  readFailed: {
    blocking: true,
    what: 'a read threw while measuring this customer — the hire counts below '
        + 'are incomplete for them, so this report cannot clear phase 1 and '
        + '--prune must not be run until it comes back clean',
  },
  cumulativeNotFinite: {
    blocking: false,
    what: 'commulativeRating is NaN/Infinity — the old client\'s divide-by-'
        + 'zero. Phase 3 overwrites it from the subcollection',
  },
};

const AUDIT_EXAMPLES = 5;

async function phaseAudit(db, args, log) {
  const counts = {};
  const examples = {};
  for (const name of Object.keys(AUDIT_CLASSES)) {
    counts[name] = 0;
    examples[name] = [];
  }

  const record = (klass, detail) => {
    counts[klass]++;
    if (examples[klass].length < AUDIT_EXAMPLES) examples[klass].push(detail);
    log.write(klass, detail);
  };

  const walked = await forEachUserPage(db, args, log, async (docs) => {
    for (const doc of docs) {
      const subject = doc.id;
      const data = doc.data() || {};

      if (!isPhoneId(subject)) record('badUserId', {subject});

      if (data.commulativeRating !== undefined
          && data.commulativeRating !== null
          && toFiniteNumber(data.commulativeRating) === null) {
        record('cumulativeNotFinite', {
          subject,
          stored: String(data.commulativeRating),
        });
      }

      const assessments = Array.isArray(data.assessments) ? data.assessments : [];
      const seenPairs = new Set();

      for (let i = 0; i < assessments.length; i++) {
        const element = assessments[i];
        if (!element || typeof element !== 'object') {
          record('missingRater', {subject, index: i, note: 'not an object'});
          continue;
        }

        const rater = raterOf(element);
        const date = asText(element.date).trim();
        const projectDate = asText(element.projectDate).trim();
        const rate = toFiniteNumber(element.rate);

        if (!rater) record('missingRater', {subject, index: i, date});
        if (!date) record('missingDate', {subject, index: i, rater});
        if (rate === null) {
          record('rateNotFinite', {
            subject,
            index: i,
            rater,
            stored: String(element.rate),
          });
        } else if (rate < 1 || rate > 5) {
          record('rateOutOfRange', {subject, index: i, rater, rate});
        }
        if (rater && rater === subject) {
          record('selfReview', {subject, index: i, date, rate});
        }
        if (!projectDate) record('emptyProjectDate', {subject, index: i, rater});

        // Phase 2's collision key, character for character — a legacy row
        // keys on `legacy-{date}`, not on an empty projectDate. Counting
        // duplicates by `{rater}|{projectDate}` alone reported every
        // pre-hire-gate rating by the same customer as colliding with every
        // other one, and missed the legacy rows that genuinely do collide, so
        // the number in this report was wrong in both directions.
        const id = projectDate
          ? `${rater}|${projectDate}`
          : `${rater}|legacy-${date}`;
        if (rater && seenPairs.has(id)) {
          record('duplicatePair', {subject, index: i, rater, projectDate, id});
        }
        seenPairs.add(id);
      }

      // Every customer's askedServices, not only the ones that already have a
      // hire document. `serviceDateMismatch` is a property of the request row
      // itself and phase 1 will walk all of them, so an audit that skipped the
      // customers with no hires yet reported a clean run on data phase 1 was
      // about to write two incompatible strings from.
      const scan = await readApprovals(doc.ref, log);
      for (const mismatch of scan.mismatches) {
        record('serviceDateMismatch', mismatch);
      }
      if (scan.failed > 0) {
        // Measuring hires against an approval set that is missing reads would
        // report real hires as orphans, which is the row an operator then
        // clears with --prune.
        record('readFailed', {
          customer: subject,
          reads: scan.failed,
          collection: 'askedServices/applications',
        });
        continue;
      }
      const approvals = scan.approvals;

      // The hire index, measured against the approvals it is supposed to be an
      // index of. Both live under this same customer document, so this costs no
      // second walk of the collection.
      let hires;
      try {
        hires = await doc.ref.collection('hires').get();
      } catch (err) {
        console.error('hires read failed', {
          customer: subject,
          detail: err.message,
        });
        record('readFailed', {
          customer: subject,
          collection: 'hires',
          detail: err.message,
        });
        continue;
      }
      if (hires.empty) continue;

      for (const hire of hires.docs) {
        const hireData = hire.data() || {};
        const contractor = asText(hireData.contractorPhone).trim() || hire.id;
        const approved = approvals.get(contractor);
        const claimed = [...hireDates(hireData)];
        const backed = claimed.filter((d) => approved && approved.serviceDates.has(d));

        if (backed.length === 0) {
          record('orphanHire', {
            customer: subject,
            contractor,
            claimed,
            path: hire.ref.path,
          });
        } else if (backed.length < claimed.length) {
          record('unbackedHireDate', {
            customer: subject,
            contractor,
            unbacked: claimed.filter((d) => !backed.includes(d)),
          });
        }
      }
    }
  });

  // The report. Printed as one flat object per class so it is greppable, and
  // written to the log so the numbers survive the terminal.
  let blocking = 0;
  let outstanding = 0;
  console.log('');
  console.log('--- audit ---------------------------------------------------');
  for (const [name, meta] of Object.entries(AUDIT_CLASSES)) {
    const count = counts[name];
    if (count > 0) {
      outstanding++;
      if (meta.blocking) blocking += count;
    }
    console.log(`${count === 0 ? ' ok ' : meta.blocking ? 'STOP' : 'note'} ${name}`, {
      count,
      what: meta.what,
    });
    for (const example of examples[name]) console.log('     e.g.', example);
  }
  console.log('-------------------------------------------------------------');

  log.write('auditSummary', {counts, users: walked.users});

  console.log('audit complete', {
    users: walked.users,
    blocking,
    outstanding,
    log: log.path,
  });

  if (outstanding > 0) {
    console.log('');
    console.log('Phase 0 exits 1 while any class is non-zero. Read the STOP '
      + 'rows first — those are data this migration cannot represent. The '
      + '"note" rows already have an answer, stated above; running phase 1 is '
      + 'how you record that you accept it.');
  }
  return outstanding === 0 ? 0 : 1;
}

// ------------------------------------------------------------ phase 1: hires

/// Rebuilds `users/{customer}/hires/{contractor}` from the approvals.
///
/// `serviceDates` is rebuilt to hold exactly the dates an approved application
/// backs: it accumulates with `arrayUnion` and is never assigned, and a second
/// write `arrayRemove`s the dates nothing approves.
///
/// Never assigned is the correction `REVIEWS_MIGRATION.md` calls load-bearing:
/// the review rule matches a review's `projectDate` against this list, so a
/// customer who hired the same contractor twice and had the earlier project
/// overwritten would be refused the review for it forever, with no way to earn
/// it back short of hiring a third time.
///
/// Removing what nothing backs is the other half, and it is the half that makes
/// the list mean anything. `hires` is client-written today under permissive
/// rules, so a date in it is a claim, not a fact — and every claim is a
/// standing entitlement to review a stranger, which is precisely what `allow
/// write: if false` exists to stop. Adding the approved dates and leaving the
/// rest is not a rebuild, it is a laundering step: one legitimate hire would
/// carry any number of invented dates through the migration untouched, and
/// `--prune` would not catch them because it only deletes documents where NO
/// date is backed.
///
/// `hiredAt` is written only when the document is new. It means "when this hire
/// was recorded", and stamping today's date onto a hire the client wrote months
/// ago would replace a real fact with an artefact of the migration.
async function phaseHires(db, args, log) {
  const totals = {
    customers: 0,
    hires: 0,
    created: 0,
    written: 0,
    failed: 0,
    revoked: 0,
    datesRemoved: 0,
    pruned: 0,
    skippedSelf: 0,
    readFailed: 0,
  };

  const walked = await forEachUserPage(db, args, log, async (docs) => {
    const writes = [];
    const removals = [];
    const deletes = [];

    for (const doc of docs) {
      const customer = doc.id;
      const scan = await readApprovals(doc.ref, log);
      const approvals = scan.approvals;

      // A read that threw is not "this customer approved nobody", and the two
      // passes below cannot tell them apart: both act on an absent approval by
      // taking an entitlement away. Under `--prune --commit` that is a real
      // hire deleted on the strength of a transient failure, so the run stops
      // instead — before this page's deletes are issued, since they are only
      // committed once every customer on it has been read. The printed cursor
      // resumes it.
      const readIncomplete = (what, detail) => {
        totals.readFailed++;
        log.write('readIncomplete', {customer, what, detail});
        if (args.prune) {
          throw new Error(
            `--prune refuses to continue: ${what} failed for ${customer}. `
            + 'Pruning against an incomplete approval set deletes hires that '
            + 'are real. Fix the read and resume with --start-after.');
        }
      };

      let existing;
      try {
        existing = await doc.ref.collection('hires').get();
      } catch (err) {
        console.error('hires read failed', {customer, detail: err.message});
        log.write('readFailed', {
          customer,
          collection: 'hires',
          detail: err.message,
        });
        readIncomplete('hires read', err.message);
        continue;
      }

      const existingIds = new Set(existing.docs.map((d) => d.id));
      if (approvals.size > 0) totals.customers++;

      for (const record of approvals.values()) {
        // A customer approving their own offer is not a hire, and a self-hire
        // would be a self-review entitlement — which `.next` refuses anyway, so
        // the only thing writing it would achieve is a document that looks like
        // permission and is not.
        if (record.contractorPhone === customer) {
          totals.skippedSelf++;
          log.write('skipSelfHire', {customer});
          continue;
        }

        if (record.serviceDates.size === 0) continue;

        const isNew = !existingIds.has(record.contractorPhone);
        const data = {
          contractorPhone: record.contractorPhone,
          serviceDate: record.latestDate,
          serviceDates: FieldValue.arrayUnion(...record.serviceDates),
        };
        // Only when there is something to say. A merge that carries '' is not
        // a no-op — it overwrites — so naming these unconditionally blanks a
        // name the client already wrote and a summary the trigger derived from
        // a request row this walk could not read, and the profile loses the
        // value it has been rendering. `onApplicationApproved` guards the same
        // two fields the same way, which is the other half of why the two
        // writers can run in parallel through step 7 of the runbook.
        if (record.contractorName) data.contractorName = record.contractorName;
        if (record.projectSummary) data.projectSummary = record.projectSummary;
        if (isNew) data.hiredAt = new Date().toISOString();

        writes.push({
          ref: doc.ref.collection('hires').doc(record.contractorPhone),
          data,
        });
        totals.hires++;
        if (isNew) totals.created++;
        log.write('hire', {
          customer,
          contractor: record.contractorPhone,
          dates: [...record.serviceDates],
          isNew,
        });
      }

      if (scan.failed > 0) {
        readIncomplete('askedServices/applications read', 'partial approvals');
        continue;
      }

      // The revoke pass. Phase 1 holds the authoritative approval set — the
      // only thing in this database that proves a hire — so this is the one
      // place that can say a date is invented, and `--prune` alone cannot: it
      // deletes documents where ZERO dates are backed, which is why a single
      // real hire has been enough to launder every forged date filed beside it.
      //
      // A SECOND write, not a wider first one: `arrayUnion` and `arrayRemove`
      // cannot address the same field in the same `set()`, and the union has to
      // land first so a date that is both claimed and approved survives.
      // `orphanHire` — nothing backed at all — still leaves the document to
      // `--prune`, where the runbook put it, but its list is emptied either
      // way, and an empty list is what actually revokes the entitlement:
      // `hireCovers` in `.next` asks whether the review's projectDate is IN it.
      for (const hire of existing.docs) {
        const hireData = hire.data() || {};
        const contractor = asText(hireData.contractorPhone).trim() || hire.id;
        const approved = approvals.get(contractor);
        const claimed = [...hireDates(hireData)];
        const backs = (d) => approved !== undefined
                          && approved.serviceDates.has(d);

        // Only the list can be removed from, and only the list is read by the
        // rule. The display `serviceDate` is rewritten by the union above
        // whenever an approval exists, and goes with the document when it does
        // not.
        const stored = Array.isArray(hireData.serviceDates)
          ? [...new Set(hireData.serviceDates
              .map((d) => asText(d).trim())
              .filter((d) => d.length > 0))]
          : [];
        const unbacked = stored.filter((d) => !backs(d));

        // Orphaned means orphaned AFTER the rebuild, not before it.
        //
        // `claimed` is only what the document held when we read it. The union
        // above is, in the same pass, about to add every date this customer
        // genuinely approved — so a hire whose stored list is entirely
        // unbacked can still be a real hire whose dates simply had not been
        // recorded yet (the client's `_recordHire` swallows its own failures,
        // which is exactly how a record ends up incomplete). Testing the
        // pre-existing list alone deletes those, and with them the customer's
        // right to review work that was really done.
        const backedAfterRebuild =
            claimed.some(backs) || (approved && approved.serviceDates.size > 0);

        if (!backedAfterRebuild) {
          if (args.prune) {
            deletes.push(hire.ref);
            log.write('prune', {
              customer,
              contractor,
              claimed,
              path: hire.ref.path,
            });
            continue;
          }
        }

        if (unbacked.length === 0) continue;

        removals.push({
          ref: hire.ref,
          data: {serviceDates: FieldValue.arrayRemove(...unbacked)},
        });
        totals.revoked++;
        totals.datesRemoved += unbacked.length;
        log.write('revokeHireDates', {
          customer,
          contractor,
          unbacked,
          path: hire.ref.path,
        });
      }
    }

    const written = await setAll(db, writes, log, {dryRun: !args.commit});
    totals.written += written.written;
    totals.failed += written.failed;

    // After the unions, in their own commit, so the ordering above holds even
    // when the two writes for one document fall in different batches.
    const revoked = await setAll(db, removals, log, {dryRun: !args.commit});
    totals.written += revoked.written;
    totals.failed += revoked.failed;

    for (const ref of deletes) {
      if (!args.commit) {
        totals.pruned++;
        continue;
      }
      try {
        await ref.delete();
        totals.pruned++;
      } catch (err) {
        totals.failed++;
        console.error('prune failed', {path: ref.path, detail: err.message});
        log.write('pruneFailed', {path: ref.path, detail: err.message});
      }
    }
  });

  log.write('hiresSummary', {...totals, users: walked.users});
  console.log('hires complete', {
    dryRun: !args.commit,
    users: walked.users,
    ...totals,
    log: log.path,
  });
  // A read that failed left some customer's hire index unrebuilt, and the
  // operator has to know that before the next phase treats it as authoritative.
  return totals.failed === 0 && totals.readFailed === 0 ? 0 : 1;
}

// ---------------------------------------------------------- phase 2: reviews

/// Copies every `assessments` element into `users/{subject}/reviews/{id}`.
///
/// The array is NOT touched. Every installed build reads reviews out of it and
/// will keep doing so until the version gate has retired them — phase 5, a week
/// after the rest, is what finally removes it, and only then.
///
/// Legacy `comments` are NOT folded in. They carry no score, so mixing them
/// into a collection whose whole purpose is to be averaged would move every
/// affected contractor's rating by inventing opinions those commenters never
/// expressed. They stay where they are and keep rendering; `each_worker_page.
/// dart` says why in the code.
///
/// The id:
///   {rater}|{projectDate}        when there is a projectDate — the id the
///                                rules BUILD and compare, so a migrated review
///                                is one the same customer can never duplicate
///   {rater}|legacy-{date}        otherwise, plus legacy: true. Prefixed rather
///                                than left bare so a legacy id can never
///                                collide with a real {rater}|{projectDate}
///                                written later by the app
///   ...|2, ...|3                 on collision within one subject, in array
///                                order — deterministic, so a re-run assigns
///                                every row the same id it had last time and
///                                every create comes back ALREADY_EXISTS
async function phaseReviews(db, args, log) {
  const totals = {
    subjects: 0,
    elements: 0,
    created: 0,
    skipped: 0,
    failed: 0,
    wouldWrite: 0,
    droppedNoRater: 0,
    droppedNoRate: 0,
    droppedBadRate: 0,
    droppedBadId: 0,
    droppedSelf: 0,
    legacy: 0,
    collisions: 0,
    droppedCriteria: 0,
  };

  const walked = await forEachUserPage(db, args, log, async (docs) => {
    const writes = [];

    for (const doc of docs) {
      const subject = doc.id;
      const data = doc.data() || {};
      const assessments = Array.isArray(data.assessments) ? data.assessments : [];
      if (assessments.length === 0) continue;

      totals.subjects++;
      const used = new Map();

      for (let i = 0; i < assessments.length; i++) {
        const element = assessments[i];
        totals.elements++;
        if (!element || typeof element !== 'object' || Array.isArray(element)) {
          totals.droppedNoRater++;
          log.write('dropNotAnObject', {subject, index: i});
          continue;
        }

        const rater = raterOf(element);
        const date = asText(element.date).trim();
        const projectDate = asText(element.projectDate).trim();

        // Without a rater there is no id and no author: the review would be
        // unattributable, unreplyable and unprovable. Phase 0 counts these.
        if (!rater) {
          totals.droppedNoRater++;
          log.write('dropNoRater', {subject, index: i, date});
          continue;
        }

        // A self-rating. `.next` refuses one outright — `request.auth.uid !=
        // phone` on create — so copying it in would put the single document in
        // this subcollection that the ruleset this migration exists to deploy
        // would never have accepted, and phase 3 would then average an account
        // into its own directory position. `phaseHires` skips a self-hire for
        // exactly the same reason; the two have to agree or the gate and the
        // reviews behind it describe different sets of people.
        if (rater === subject) {
          totals.droppedSelf++;
          log.write('dropSelfReview', {subject, index: i, date});
          continue;
        }

        const raw = toFiniteNumber(element.rate);
        if (raw === null) {
          // A NaN row is what poisoned `commulativeRating` and
          // `orderBy('commulativeRating')` in the first place. It carries no
          // recoverable opinion — there is no number to keep — so it is dropped
          // here and stays readable in the frozen array until phase 5.
          totals.droppedNoRate++;
          log.write('dropNoRate', {
            subject,
            index: i,
            rater,
            stored: String(element.rate),
          });
          continue;
        }

        // Out of range is dropped, not pulled to the edge. `.next` refuses a
        // rate outside 1..5 on create and `onReviewWritten` leaves it out of
        // both the sum and the count, so a clamped row would be a document the
        // rules would not have accepted, counted here at 5 and there at
        // nothing — the two averages for one contractor diverging silently,
        // which is the whole failure mode phase 3's header warns about.
        if (!isValidScore(raw)) {
          totals.droppedBadRate++;
          log.write('dropRateOutOfRange', {subject, index: i, rater, rate: raw});
          continue;
        }
        const rate = raw;

        const isLegacy = projectDate.length === 0;
        if (isLegacy && !date) {
          // No projectDate and no date leaves nothing to build an id out of.
          totals.droppedBadId++;
          log.write('dropNoId', {subject, index: i, rater});
          continue;
        }

        let id = isLegacy ? `${rater}|legacy-${date}` : `${rater}|${projectDate}`;
        const seen = used.get(id) || 0;
        used.set(id, seen + 1);
        if (seen > 0) {
          id = `${id}|${seen + 1}`;
          totals.collisions++;
          log.write('collision', {subject, index: i, id});
        }

        if (!isUsableDocId(id)) {
          totals.droppedBadId++;
          log.write('dropBadId', {subject, index: i, id});
          continue;
        }

        // Verbatim, then corrected. Copying first is what carries fields this
        // script has never heard of — anything a later build added and this one
        // does not know to name — into the new document instead of quietly
        // discarding them.
        const review = {};
        for (const [key, value] of Object.entries(element)) {
          if (value !== undefined) review[key] = value;
        }

        review.raterPhone = rater;
        review.subjectPhone = subject;
        review.projectDate = projectDate;
        review.rate = rate;
        // Carried across unchanged, deliberately: the reviews list is ordered
        // by `date`, and rewriting it into ISO-8601 here would silently
        // reshuffle every profile relative to what its owner has been looking
        // at for a year.
        review.date = date;
        if (isLegacy) {
          review.legacy = true;
          totals.legacy++;
        }

        const criteria = normalizeCriteria(element.criteria, (key) => {
          totals.droppedCriteria++;
          // The key is the only part of this worth having. `CRITERIA` is
          // duplicated from Dart with no shared source, so an unrecognised key
          // is how a criterion added to `ReviewCriterion` and not here shows
          // up — and a count with no name cannot tell that from a typo.
          log.write('dropCriterion', {subject, index: i, rater, key});
        });
        if (criteria) {
          review.criteria = criteria;
        } else {
          delete review.criteria;
        }

        // `reply`/`replyDate` are preserved exactly as stored. A contractor's
        // public answer is theirs, and `.next` only lets them write it once —
        // losing it here would take away the reply and the right to give it in
        // the same move.
        if (!asText(review.reply).trim()) {
          delete review.reply;
          delete review.replyDate;
        }

        writes.push({ref: doc.ref.collection('reviews').doc(id), data: review});
      }
    }

    const result = await createAll(db, writes, log, {dryRun: !args.commit});
    totals.created += result.created;
    totals.skipped += result.skipped;
    totals.failed += result.failed;
    totals.wouldWrite += result.wouldWrite;
  });

  log.write('reviewsSummary', {...totals, users: walked.users});
  console.log('reviews complete', {
    dryRun: !args.commit,
    users: walked.users,
    ...totals,
    log: log.path,
  });
  return totals.failed === 0 ? 0 : 1;
}

/// The per-criterion scores, or `null` when there are none worth writing.
///
/// Unknown keys are dropped, matching `RateModel._criteriaFrom`, which already
/// drops them on read — so keeping them would only add weight to a document
/// nothing can display. Out-of-range and non-finite values are dropped rather
/// than zeroed or clamped: a zero here would be averaged into `criteriaAvg` as
/// an opinion, an unscored criterion is absent rather than bad, and
/// `criteriaAveragesFor` in `backend/functions/index.js` applies this same test to the
/// same whitelist — so a value this function reshaped would be one the trigger
/// scores differently the next time anyone reviews the account.
function normalizeCriteria(raw, onDrop) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const out = {};
  for (const name of CRITERIA) {
    const value = toFiniteNumber(raw[name]);
    if (!isValidScore(value)) continue;
    out[name] = value;
  }
  for (const key of Object.keys(raw)) {
    if (!CRITERIA.includes(key)) onDrop(key);
  }
  return Object.keys(out).length > 0 ? out : null;
}

// ------------------------------------------------------- phase 3: aggregates

/// Recomputes the four server-owned aggregates from the `reviews`
/// subcollection.
///
/// ## This arithmetic is `onReviewWritten`'s arithmetic
///
/// The trigger in `backend/functions/index.js` computes `commulativeRating`,
/// `ratingCount`, `ratingScore` and `criteriaAvg` from the same subcollection,
/// and `aggregate()` below is written to be readable side by side with it.
/// THEY MUST NOT DRIFT. If they ever disagree, the directory keeps ordering
/// itself by a `ratingScore` the stars on the cards no longer describe — and
/// nothing errors, nothing logs, and the only symptom is a feed that ranks
/// people wrongly. Change one, change the other, in the same commit, and re-run
/// this phase.
///
/// The four things that have to match, stated so neither side has to be read to
/// find out what the other does:
///
///   1. VALIDITY. `Number.isFinite(rate) && rate >= 1 && rate <= 5`, and
///      NOTHING IS CLAMPED. A clamp is an opinion nobody expressed, and one
///      side clamping while the other drops moves a contractor's average by an
///      amount that depends on which writer touched the document last.
///   2. THE COUNT BASIS. `ratingCount` counts the reviews that pass (1), and
///      the average divides by that same number — so the numerator and the
///      denominator can never describe different sets of reviews.
///   3. THE CRITERIA WHITELIST. `CRITERIA` here, `ReviewCriterion` in Dart. A
///      key outside it is dropped, loudly, in phase 2.
///   4. THE SCAN CAP. `criteriaAvg` covers the newest
///      `REVIEW_CRITERIA_SCAN_LIMIT` reviews by `date`, descending — the exact
///      window `criteriaAveragesFor` pages through.
///
/// Nothing is rounded, for the same reason: rounding is a second step, and a
/// second step is a second place for the two implementations to differ. The
/// display layer rounds.
///
/// At count 0 this returns average 0 and an empty `criteriaAvg`, which is half
/// of the one zero shape — see `phaseAggregates` for the other half, and for
/// why `ratingScore` is deleted rather than written.
function aggregate(reviews) {
  let sum = 0;
  let count = 0;

  for (const review of reviews) {
    const rate = toFiniteNumber(review.rate);
    if (!isValidScore(rate)) continue;
    sum += rate;
    count++;
  }

  const criteriaSums = {};
  const criteriaCounts = {};
  for (const review of criteriaWindow(reviews)) {
    const criteria = review.criteria;
    if (!criteria || typeof criteria !== 'object') continue;
    for (const name of CRITERIA) {
      const value = toFiniteNumber(criteria[name]);
      if (!isValidScore(value)) continue;
      criteriaSums[name] = (criteriaSums[name] || 0) + value;
      criteriaCounts[name] = (criteriaCounts[name] || 0) + 1;
    }
  }

  const average = count === 0 ? 0 : sum / count;

  // Written as the shrinkage formula with the weight in it, so that raising
  // RATING_PRIOR_WEIGHT is the only edit turning the prior on. At weight 0 the
  // numerator is `sum + 0` and the denominator `count + 0`, which is `sum /
  // count` — the plain average, bit for bit.
  const score = count === 0
    ? 0
    : (sum + RATING_PRIOR_MEAN * RATING_PRIOR_WEIGHT)
      / (count + RATING_PRIOR_WEIGHT);

  const criteriaAvg = {};
  for (const name of CRITERIA) {
    if (!criteriaCounts[name]) continue;
    criteriaAvg[name] = criteriaSums[name] / criteriaCounts[name];
  }

  return {average, count, score, criteriaAvg};
}

/// The newest `REVIEW_CRITERIA_SCAN_LIMIT` reviews — the set
/// `criteriaAveragesFor` reads as `orderBy('date', 'desc').limit(...)`.
///
/// A row with no `date` FIELD is left out here because Firestore's `orderBy`
/// leaves it out there: including it would give a contractor criteria bars that
/// the very next review rewrites from a different set of documents, with
/// nothing having gone wrong and no way to tell which run was right. An empty
/// `date` is a different case — the field exists, so `orderBy` keeps it, and so
/// does this. Phase 2 writes `date` on every row it creates, so in practice
/// neither set should have anything in it.
function criteriaWindow(reviews) {
  // PRESENT, not non-empty. Firestore's `orderBy('date')` excludes a document
  // that lacks the field and includes one whose value is the empty string —
  // which sorts below every other string, so it lands last in a descending
  // window rather than being dropped from it. Filtering on emptiness here
  // would exclude a row the trigger counts, and the two would then publish
  // different criteria bars for the same contractor from the same data. That
  // is the one divergence this window exists to prevent.
  const dated = reviews.filter(
    (review) => review.date !== undefined && review.date !== null);
  dated.sort((a, b) => {
    const left = asText(a.date);
    const right = asText(b.date);
    if (left === right) return 0;
    return left > right ? -1 : 1;
  });
  return dated.slice(0, REVIEW_CRITERIA_SCAN_LIMIT);
}

/// Reads one subject's reviews, paged, so a heavily reviewed contractor is
/// never held in memory as one array.
async function readReviews(userRef, log) {
  const reviews = [];
  let cursor = null;

  for (;;) {
    let query = userRef
      .collection('reviews')
      .orderBy(FieldPath.documentId())
      .limit(REVIEW_PAGE_SIZE);
    if (cursor) query = query.startAfter(cursor);

    let page;
    try {
      page = await query.get();
    } catch (err) {
      console.error('reviews read failed', {
        subject: userRef.id,
        detail: err.message,
      });
      log.write('readFailed', {
        subject: userRef.id,
        collection: 'reviews',
        detail: err.message,
      });
      return null;
    }

    if (page.empty) break;
    for (const doc of page.docs) reviews.push(doc.data() || {});
    if (page.docs.length < REVIEW_PAGE_SIZE) break;
    cursor = page.docs[page.docs.length - 1].id;
  }

  return reviews;
}

const VERIFY_TOLERANCE = 0.005;

async function phaseAggregates(db, args, log) {
  const totals = {
    subjects: 0,
    rated: 0,
    unrated: 0,
    written: 0,
    failed: 0,
    diverged: 0,
    readFailed: 0,
  };

  const walked = await forEachUserPage(db, args, log, async (docs) => {
    const writes = [];

    for (const doc of docs) {
      const subject = doc.id;
      const data = doc.data() || {};
      const reviews = await readReviews(doc.ref, log);
      if (reviews === null) {
        totals.readFailed++;
        continue;
      }

      totals.subjects++;
      const agg = aggregate(reviews);

      // ONE zero shape, and it is `onReviewWritten`'s: at count 0 the trigger
      // writes `commulativeRating: 0`, `ratingCount: 0`, `criteriaAvg: {}` and
      // DELETES `ratingScore`. `aggregate()` returns 0 and {} at count 0, so
      // naming the fields unconditionally here is that shape exactly.
      //
      // Deleting `ratingScore` is the load-bearing half. The new directory
      // query carries no `isNull` filter because it does not need one —
      // Firestore drops documents that lack the `orderBy` field — so writing 0
      // there does not park unrated accounts at the bottom of the feed, it puts
      // all ~1,675 of them INTO the top-rated feed at 0.0 stars, which is every
      // account in the database.
      //
      // Writing the whole shape rather than only the fields that moved is also
      // what finally clears the old client's divide-by-zero: an account whose
      // rows all dropped out used to keep its stored `commulativeRating` of NaN
      // forever, because this phase touched nothing at count 0. And the trigger
      // already writes 0 into that field, so a script that left it absent would
      // make one unrated account read differently from another purely by which
      // writer touched it last.
      const update = {
        commulativeRating: agg.average,
        ratingCount: agg.count,
        criteriaAvg: agg.criteriaAvg,
        ratingScore: agg.count > 0 ? agg.score : FieldValue.delete(),
        ratingUpdatedAt: new Date().toISOString(),
      };
      if (agg.count > 0) totals.rated++; else totals.unrated++;

      writes.push({ref: doc.ref, data: update});
      log.write('aggregate', {
        subject,
        count: agg.count,
        average: agg.average,
        score: agg.score,
        criteria: Object.keys(agg.criteriaAvg),
      });

      if (!args.verify) continue;

      const stored = toFiniteNumber(data.commulativeRating);
      const hasStored = data.commulativeRating !== undefined
                     && data.commulativeRating !== null;
      const drifted = hasStored
        ? (stored === null || Math.abs(stored - agg.average) > VERIFY_TOLERANCE)
        : agg.count > 0 && agg.average > VERIFY_TOLERANCE;

      if (!drifted) continue;

      totals.diverged++;
      const arrayLength = Array.isArray(data.assessments)
        ? data.assessments.length : 0;
      const detail = {
        subject,
        stored: hasStored ? String(data.commulativeRating) : '(absent)',
        recomputed: agg.average,
        reviews: agg.count,
        assessments: arrayLength,
      };
      log.write('diverged', detail);
      console.log('diverged', detail);
    }

    const result = await setAll(db, writes, log, {dryRun: !args.commit});
    totals.written += result.written;
    totals.failed += result.failed;
  });

  if (args.verify) {
    // Three things make a stored average legitimately disagree with a
    // recomputed one, and all three are expected on this data set. A difference
    // that is none of them is the one worth chasing.
    console.log('');
    console.log('--- verify --------------------------------------------------');
    console.log('diverged', {
      subjects: totals.diverged,
      tolerance: VERIFY_TOLERANCE,
    });
    console.log('Every subject above differs by more than', VERIFY_TOLERANCE,
      'stars. Three classes of difference are EXPECTED:');
    console.log(' 1. NaN rows. The old client counted every element with a '
      + 'non-null `rate` toward the denominator — including NaN and Infinity, '
      + 'which is how `commulativeRating` became NaN in the first place. Phase '
      + '2 drops those rows, so the new average is over fewer of them.');
    console.log(' 2. Audit-dropped rows. Elements phase 2 refused: no rater, '
      + 'no usable id, no finite rate. They counted toward the stored average '
      + 'and cannot count toward this one. `assessments` minus `reviews` above '
      + 'is exactly how many.');
    console.log(' 3. The count basis. The stored value was written by whichever '
      + 'client last rated that contractor, from ITS view of the array — older '
      + 'builds averaged a stale in-memory list, and out-of-range rates are '
      + 'dropped here and were counted there. A stale summary of an array that '
      + 'has since grown is not an error, it is what this phase fixes.');
    console.log('');
    console.log('This run exits 1 while `diverged` is non-zero. Step 7 of the '
      + 'runbook gates on --verify being clean, and a gate a wrapper script '
      + 'cannot read is a gate that passes itself.');
    console.log('-------------------------------------------------------------');
  }

  log.write('aggregatesSummary', {...totals, users: walked.users});
  console.log('aggregates complete', {
    dryRun: !args.commit,
    users: walked.users,
    priorWeight: RATING_PRIOR_WEIGHT,
    ...totals,
    log: log.path,
  });
  // `--verify` is the runbook's hard gate before step 7, so a divergence has to
  // reach the exit status. Reporting one on stdout and exiting 0 left the gate
  // to whoever happened to read the scrollback.
  const clean = totals.failed === 0
             && totals.readFailed === 0
             && !(args.verify && totals.diverged > 0);
  return clean ? 0 : 1;
}

// ----------------------------------------------------------- phase 5: freeze

/// The ONLY field this phase may ever delete.
///
/// `comments` is not on this list and must never be added to it. The app's own
/// source states the decision, in `each_worker_page.dart`, next to the code
/// that renders them: *"deleting somebody's account of a job because the schema
/// changed under them is not a migration, it is data loss."* They carry no
/// score, nothing in the new model replaces them, and no phase of this
/// migration reads or copies them — so deleting them here would not be
/// completing the migration, it would be quietly reversing a decision taken
/// somewhere else. This script does not get to do that.
const FREEZE_FIELDS = ['assessments'];

/// A tripwire for a future edit of the line above.
function assertNeverComments(fields) {
  if (fields.includes('comments')) {
    throw new Error(
      'refusing to delete `comments`: see FREEZE_FIELDS and '
      + 'each_worker_page.dart — legacy comments are kept, on purpose');
  }
}

/// Deletes the frozen legacy array, a week after everything else and after a
/// `gcloud firestore export`.
///
/// Last for a reason that is not caution: every installed build reads reviews
/// out of `assessments`, and the fallback in build 20 reads it too. This may
/// only run once the version gate has retired those builds AND build 21 has
/// dropped the fallback. There is no undo — hence `--confirm-export`, which is
/// the operator asserting the export exists, because this script cannot check.
async function phaseFreeze(db, args, log) {
  assertNeverComments(FREEZE_FIELDS);

  if (args.commit && !args.confirmExport) {
    console.error('freeze refuses to write without --confirm-export');
    console.error('Take the export first:');
    console.error('  gcloud firestore export gs://<bucket>/pre-freeze '
      + '--project mokawlon-2c4da');
    return 1;
  }

  const totals = {subjects: 0, cleared: 0, written: 0, failed: 0, comments: 0};

  const walked = await forEachUserPage(db, args, log, async (docs) => {
    const writes = [];

    for (const doc of docs) {
      const data = doc.data() || {};
      totals.subjects++;
      if (Array.isArray(data.comments) && data.comments.length > 0) {
        totals.comments += data.comments.length;
      }
      if (!Array.isArray(data.assessments) || data.assessments.length === 0) {
        continue;
      }

      const update = {};
      for (const field of FREEZE_FIELDS) update[field] = FieldValue.delete();

      writes.push({ref: doc.ref, data: update});
      totals.cleared++;
      log.write('freeze', {
        subject: doc.id,
        assessments: data.assessments.length,
      });
    }

    const result = await setAll(db, writes, log, {dryRun: !args.commit});
    totals.written += result.written;
    totals.failed += result.failed;
  });

  log.write('freezeSummary', {...totals, users: walked.users});
  console.log('freeze complete', {
    dryRun: !args.commit,
    users: walked.users,
    fields: FREEZE_FIELDS,
    ...totals,
    commentsKept: totals.comments,
    log: log.path,
  });
  return totals.failed === 0 ? 0 : 1;
}

// -------------------------------------------------------------------- usage

const USAGE = `
migrate_reviews.js — the reviews backfill for REVIEWS_MIGRATION.md

  GOOGLE_APPLICATION_CREDENTIALS=~/keys/mokawlon-admin.json \\
    node backend/tools/migrate_reviews.js --phase <name> [flags]

PHASES, in the order the runbook runs them

  --phase audit        Phase 0. Read-only. Counts and shows examples of every
                       shape this migration cannot represent, plus hire
                       documents with no approved application behind them.
                       Exits 1 while anything is outstanding; read the report
                       before running anything else.

  --phase hires        Phase 1. users -> askedServices -> applications; every
                       approved offer becomes an entry in
                       users/{customer}/hires/{contractor}, with the project
                       date accumulated into serviceDates by arrayUnion. Never
                       overwrites the list — a customer who hired the same
                       contractor twice keeps the right to review both jobs —
                       and a second write arrayRemoves every date no approved
                       application backs, because a date in a client-written
                       hire is a claim, not a fact. With --prune, also deletes
                       the documents phase 0 flagged as orphaned; --prune
                       refuses to continue past a read that failed.

  --phase reviews      Phase 2. Copies every assessments element into
                       users/{subject}/reviews/{rater}|{projectDate}, or
                       {rater}|legacy-{date} with legacy: true for rows written
                       before the hire gate existed. Does NOT touch the
                       assessments array — installed builds still read it — and
                       does NOT fold in the legacy comments array.

  --phase aggregates   Phase 3. Recomputes commulativeRating, ratingCount,
                       ratingScore, criteriaAvg and ratingUpdatedAt from the
                       subcollection, with onReviewWritten's arithmetic.
                       --verify reports every average that moved by more than
                       ${VERIFY_TOLERANCE}, explains the three expected causes, and
                       EXITS 1 while any remain — that is the runbook's gate.

                       There is no phase 4. Step 8 of the runbook is phases 2
                       and 3 RE-RUN, after the version gate has retired the old
                       builds, to sweep the reviews they wrote into the array
                       during the compatibility window. Both are idempotent, so
                       the sweep costs only what actually changed.

  --phase freeze       Phase 5. LAST, a week after the rest, after a gcloud
                       export and after build 21 has dropped the array
                       fallback. Deletes 'assessments' and nothing else — it
                       refuses to touch 'comments'.

FLAGS

  --commit             Actually write. WITHOUT IT EVERY PHASE IS A DRY RUN,
                       which is the default and the safe one.
  --dry-run            Explicitly ask for the default. Refuses with --commit.
  --verify             aggregates: report averages that moved, and exit 1 if any
                       did.
  --prune              hires: delete the orphaned hire documents. Refuses to
                       continue past a failed read — an approval set with a
                       hole in it looks exactly like a forged hire.
  --start-after <phone>  Resume. Takes the last id any run printed.
  --confirm-export     freeze: assert the gcloud export exists. Required to
                       write, because this script cannot check.
  --project <id>       Override the credential's project.

Every run writes a JSONL log to ${LOG_DIR}/migrate_reviews-<phase>-<stamp>.jsonl.
`;

// --------------------------------------------------------------------- main

const PHASES = {
  audit: phaseAudit,
  hires: phaseHires,
  reviews: phaseReviews,
  aggregates: phaseAggregates,
  freeze: phaseFreeze,
};

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    console.error(USAGE);
    return 2;
  }

  if (args.help || !args.phase) {
    console.log(USAGE);
    return args.help ? 0 : 2;
  }

  const phase = PHASES[args.phase];
  if (!phase) {
    console.error(`unknown phase: ${args.phase}`);
    console.error(USAGE);
    return 2;
  }

  // Opened before the SDK is touched: a run that cannot record what it did must
  // not be allowed to do it.
  const log = new RunLog(args.phase);

  admin.initializeApp(args.project ? {projectId: args.project} : undefined);
  const db = admin.firestore();

  console.log('migrate_reviews starting', {
    phase: args.phase,
    dryRun: !args.commit,
    verify: args.verify,
    prune: args.prune,
    startAfter: args.startAfter || '(start)',
    project: args.project || '(from credentials)',
    log: log.path,
  });
  log.write('start', {
    argv: process.argv.slice(2),
    dryRun: !args.commit,
    priorMean: RATING_PRIOR_MEAN,
    priorWeight: RATING_PRIOR_WEIGHT,
  });

  let code = 1;
  try {
    code = await phase(db, args, log);
  } catch (err) {
    console.error('phase failed', {phase: args.phase, detail: err.message});
    console.error(err.stack);
    log.write('failed', {detail: err.message});
    code = 1;
  } finally {
    log.write('end', {code});
    log.close();
  }

  if (!args.commit && code === 0 && args.phase !== 'audit') {
    console.log('');
    console.log('DRY RUN — nothing was written. Re-run with --commit.');
  }
  return code;
}

main().then((code) => {
  process.exitCode = code;
});
