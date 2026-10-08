// منصة مقاولون — notifications, push tokens, and the per-actor push meter.
//
// 232 notifications, 41 device tokens, 5 quota rows. The whole of this table is
// within 180 days already, so the plan's retention cut never fires on this
// export — which is worth stating rather than leaving as an untested branch
// somebody later assumes has run.
//
// The interesting column is `target_id`. Firestore stored a target as a string
// whose shape depended on the type — a phone for a worker, a document id for a
// property, `{phone}/{date}` for a request or a good — and nothing enforced
// that it pointed anywhere. Here it is a real uuid when the thing it names
// loaded, and `legacy_target` keeps the original string either way, because a
// notification whose target is gone is still a notification the person
// received.
import { load } from '../verifiers.mjs';
import { Quarantine } from '../quarantine.mjs';
import { insertRow, alreadyLoaded } from '../insert.mjs';
import { parseDate } from './accounts.mjs';
import { readEnum } from '../enum-read.mjs';

export const id = 'notifications';
export const source = '*/notifications';
export const sources = ['*/notifications', '*/fcmTokens', 'actor_push_quota'];
// The identity-map entities this loader writes. Declared rather than inferred:
// `social` names four of its six through a variable, so nothing reading the
// source can see them. The runner refuses an entity written but not declared,
// and `loaders.test.mjs` refuses one declared but not covered by a verifier —
// which is how `messages` went unverified while its loader's `covers: ['chats']`
// looked satisfied. (`mokawlon-40`.)
export const entities = ['notifications', 'push_tokens', 'push_quota'];
export const targets = ['notifications', 'push_tokens', 'push_quota'];
export const after = ['accounts', 'contractors', 'requests', 'listings',
                      'properties', 'ads'];
export const REASONS_HERE = ['notification_orphan', 'push_token_orphan',
                             'push_token_reassigned', 'push_quota_orphan'];

export const FLAGS_HERE = ['enum_value_unknown', 'target_unresolved'];
/** `users/{phone}/notifications/{id}` → the recipient's phone. */
const ownerOf = (path) => path.split('/')[1];

const str = (v, max) => String(v ?? '').slice(0, max);

// THE ENUM COLUMNS, read as Firebase read them (`enum-read.mjs`; LB-2b). Each was cast raw, so one
// value the type does not list rolled back the whole load, and the Admin SDK writes notifications
// where `firestore.rules` never looks.
//
// A type the app does not name reads as `system` (`notificationTypeFromWire`). NOT NULL with no
// default, so an absent one is flagged too.
const NOTIFICATION_TYPE = {
  values: ['newRating', 'newComment', 'serviceRequested', 'matchingProject', 'goodInterest', 'applicationUpdate',
           'requestUpdate', 'contactRequest', 'newMessage', 'sponsoredAdUpdate', 'propertyUpdate', 'listingUpdate',
           'system'],
  fallback: 'system',
};
// A target is a type AND a string, or neither: `(target_type IS NULL) = (target_id IS NULL AND
// legacy_target IS NULL)` (0160). A type the enum does not list (the app's `chat` among them), a type
// with no string, or a string with no type each failed the cast or that CHECK. The app opened nothing
// for any of them (`notifications_page.dart` falls to `default`), so such a notification loads with
// no target, flagged; the original is in the export.
const NOTIFICATION_TARGET = { values: ['worker', 'good', 'request', 'sponsoredAd', 'property', 'listing'], fallback: null };
const targetTypeOf = (d) => {
  const type = readEnum(NOTIFICATION_TARGET, d.targetType).value;
  return type !== null && str(d.targetId, 200) !== '' ? type : null;
};
// The rules allow any string up to 20 for a device's platform, and the app sends
// `Platform.operatingSystem` off a phone ('macos'). Firebase's fan-out never read it, so anything else
// loads as android, flagged: the token is what reaches the device.
const DEVICE_PLATFORM = { values: ['ios', 'android', 'web'], fallback: 'android' };

export const FIELDS = {
  notifications: {
    // As Firebase read them (above). In FIELDS so L11 compares them with what loaded.
    type: (d) => readEnum(NOTIFICATION_TYPE, d.type).value,
    target_type: (d) => targetTypeOf(d),
    title: (d) => str(d.title, 120),
    body: (d) => str(d.body, 500),
    read: (d) => d.read === true,
    by_system: (d) => d.bySystem === true,
    created_at: (d) => parseDate(d.createdAt),
    // The original target string, whatever it was and whether or not it
    // resolves. `target_id` is the resolved uuid; this is the receipt.
    // Only beside a target type: the CHECK above (LB-2b).
    legacy_target: (d) => (targetTypeOf(d) === null ? null : str(d.targetId, 200) || null),
  },
  push_tokens: {
    created_at: (d) => parseDate(d.updatedAt),
    updated_at: (d) => parseDate(d.updatedAt),
  },
};

export const build = (table, srcEl) =>
  Object.fromEntries(Object.entries(FIELDS[table]).map(([k, f]) => [k, f(srcEl)]));

export async function run({ sql, dir, runId, log }) {
  const q = new Quarantine(sql, runId);

  const { rows: accs } = await sql.query(
    'SELECT legacy_phone, id FROM accounts WHERE legacy_phone IS NOT NULL');
  const byPhone = new Map(accs.map((a) => [a.legacy_phone, a.id]));

  const { rows: mapped } = await sql.query(
    'SELECT source_path, entity, entity_id FROM migration_id_map');
  const byPath = new Map(mapped.map((m) => [`${m.entity}:${m.source_path}`, m.entity_id]));
  const { rows: slugs } = await sql.query(
    'SELECT legacy_slug, id FROM listings WHERE legacy_slug IS NOT NULL');
  const byLegacySlug = new Map(slugs.map((l) => [l.legacy_slug, l.id]));

  /**
   * The resolved uuid for one of Firestore's six target shapes, or null.
   *
   * Null is not an error. A notification about a listing that was deleted
   * before the migration is still a real notification, and dropping it would
   * be rewriting somebody's history to make a foreign key happy.
   */
  const resolveTarget = (type, raw) => {
    if (!raw) return null;
    switch (type) {
      case 'worker':      return byPhone.get(raw) ?? null;
      case 'request':     return byPath.get(`requests:users/${raw.replace('/', '/askedServices/')}`)
                              ?? byPath.get(`requests:askedServices/${raw}`) ?? null;
      case 'property':    return byPath.get(`properties:properties/${raw}`) ?? null;
      case 'sponsoredAd': return byPath.get(`sponsored_ads:sponsoredAds/${raw}`) ?? null;
      case 'good':        return byPath.get(`listings:users/${raw.replace('/', '/goods/')}`)
                              ?? byLegacySlug.get(raw.replace('/', '__')) ?? null;
      case 'listing':     return byPath.get(`listings:listings/${raw}`)
                              ?? byLegacySlug.get(raw) ?? null;
      default:            return null;
    }
  };

  let loaded = 0, considered = 0;
  const counts = { notifications: 0, tokens: 0, quota: 0 };

  // -- notifications --------------------------------------------------------
  {
    const done = await alreadyLoaded(sql, 'notifications');
    const docs = load('*/notifications', dir).filter((d) => !done.has(d.path));
    considered += docs.length;
    await q.clearOpen('*/notifications', docs.map((d) => d.path), REASONS_HERE);
    for (const d of docs) {
      const account = byPhone.get(ownerOf(d.path));
      if (!account) {
        await q.add('*/notifications', d.path, 'notification_orphan',
                    'the recipient did not load; see that account',
                    JSON.stringify(d.data ?? {}));
        continue;
      }
      const data = d.data ?? {};
      const targetType = targetTypeOf(data);
      const targetId = resolveTarget(targetType, data.targetId);
      if (targetType && !targetId) q.flag('target_unresolved');
      const type = readEnum(NOTIFICATION_TYPE, data.type);
      const targetDropped = targetType === null
        && (String(data.targetType ?? '').trim() !== '' || str(data.targetId, 200) !== '');
      if (type.unknown || !String(data.type ?? '').trim() || targetDropped) q.flag('enum_value_unknown');
      const row = await insertRow(sql, 'notifications', {
        account_id: account,
        target_id: targetId,
        actor_id: byPhone.get(data.actorPhone) ?? null,
        ...build('notifications', data),
      }, 'id', { type: 'notification_type', target_type: 'notification_target' });
      await mapRow(sql, runId, d.path, 'notifications', row.id);
      counts.notifications++; loaded++;
    }
  }

  // -- push_tokens ----------------------------------------------------------
  {
    const done = await alreadyLoaded(sql, 'push_tokens');
    const docs = load('*/fcmTokens', dir).filter((d) => !done.has(d.path));
    considered += docs.length;
    await q.clearOpen('*/fcmTokens', docs.map((d) => d.path), REASONS_HERE);

    // One token is one handset, which is why `push_tokens.token` is the primary
    // key. Firestore filed tokens under the OWNER, so the same device
    // registering under a second account produced two documents and no
    // complaint — one such token in this export, the two registrations six days
    // apart, which is a logout and a different login on one phone.
    //
    // Newest wins; the earlier is parked. Sorting here rather than letting the
    // insert fail is the difference between a decision and an exception:
    // `ON CONFLICT DO NOTHING` would have kept whichever came first in file
    // order, which has nothing to do with which is true.
    const stamp = (d) => String(d.data?.updatedAt?.$ts ?? d.data?.updatedAt ?? '');
    const newestFirst = [...docs].sort((a, b) => stamp(b).localeCompare(stamp(a)));
    const claimed = new Set();

    for (const d of newestFirst) {
      const account = byPhone.get(ownerOf(d.path));
      // The token is the document id AND a field. The id is authoritative, the
      // same way it is for `users`: a field can disagree with the key it is
      // filed under, and only one of the two is what Firestore indexed.
      const token = d.id || d.data?.token;
      if (!account || !token) {
        await q.add('*/fcmTokens', d.path, 'push_token_orphan',
                    account ? 'no token on the document' : 'the device owner did not load',
                    // NOT the token itself: it is a push credential, and whoever
                    // holds one can send to that handset.
                    JSON.stringify({ platform: d.data?.platform ?? null }));
        continue;
      }
      if (claimed.has(token)) {
        await q.add('*/fcmTokens', d.path, 'push_token_reassigned',
                    'a newer registration of this device exists under another account',
                    JSON.stringify({ platform: d.data?.platform ?? null }));
        continue;
      }
      claimed.add(token);
      const platform = readEnum(DEVICE_PLATFORM, d.data?.platform);
      if (platform.unknown) q.flag('enum_value_unknown');
      await insertRow(sql, 'push_tokens', {
        token, account_id: account,
        platform: platform.value,
        // The Firestore-era kind (0294): pushed to for thirty days after switch day, retired by
        // A6, replaced when the device re-files through V1. Stated, because the column has no
        // default — every writer says which kind it files.
        legacy: true,
        ...build('push_tokens', d.data ?? {}),
      }, null, { platform: 'device_platform' });
      // Keyed by the TOKEN, because that is this table's primary key. Mapping
      // it to the owner made the map row ambiguous — an account has many
      // tokens — so nothing could join through it to check one.
      await mapKey(sql, runId, d.path, 'push_tokens', token);
      counts.tokens++; loaded++;
    }
  }

  // -- push_quota -----------------------------------------------------------
  // Live meter state rather than history, and it is loaded for one reason: a
  // sender who has used 58 of today's 60 must not get 60 more because the
  // database changed underneath them. It expires by itself the next day.
  {
    const done = await alreadyLoaded(sql, 'push_quota');
    const docs = load('actor_push_quota', dir).filter((d) => !done.has(d.path));
    considered += docs.length;
    await q.clearOpen('actor_push_quota', docs.map((d) => d.path), REASONS_HERE);
    for (const d of docs) {
      const account = byPhone.get(d.data?.actorPhone);
      if (!account) {
        await q.add('actor_push_quota', d.path, 'push_quota_orphan',
                    'the actor did not load; the meter resets tomorrow regardless',
                    JSON.stringify({ dayStamp: d.data?.dayStamp ?? null }));
        continue;
      }
      // `dayStamp` is a UTC date and `push_quota.day` is a Riyadh one — the
      // divergence `0160_notifications` records. Carried across as written
      // rather than shifted: re-deriving a Riyadh day from a UTC stamp needs
      // the hour, and the stamp does not have one.
      await insertRow(sql, 'push_quota', {
        account_id: account,
        day: d.data?.dayStamp ?? null,
        sent: Number(d.data?.sentToday ?? 0),
        last_sent_at: d.data?.lastSeenAt ? parseDate(d.data.lastSeenAt) : null,
      });
      await mapRow(sql, runId, d.path, 'push_quota', account);
      counts.quota++; loaded++;
    }
  }

  log(`  notifications=${counts.notifications} tokens=${counts.tokens} quota=${counts.quota}`);
  log(`  quarantined: ${q.summary()}`);
  log(`  flagged:     ${q.flagSummary()}`);
  return { sourceRows: considered, loaded, quarantined: q.total, flags: q.flags };
}

async function mapKey(sql, runId, path, entity, key) {
  await sql.query(
    `INSERT INTO migration_id_map (source_path, entity, entity_key, run_id)
     VALUES ($1,$2,$3,$4) ON CONFLICT (source_path, entity) DO NOTHING`,
    [path, entity, key, runId]);
}

async function mapRow(sql, runId, path, entity, entityId) {
  await sql.query(
    `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id)
     VALUES ($1,$2,$3,$4) ON CONFLICT (source_path, entity) DO NOTHING`,
    [path, entity, entityId, runId]);
}
