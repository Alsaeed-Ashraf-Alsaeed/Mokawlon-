// منصة مقاولون — the force-update lever, and the one document that is not data.
//
// `config/appVersion` is the smallest collection in the export and the most
// dangerous row in the product: it is what walls an old build out of the app.
// `SECURITY.md:85-100` is about exactly this document, and the hazard is in the
// shape rather than the values — Firestore stored ONE `updateUrl` beside two
// per-platform build floors, so raising `minBuildIos` sends every iPhone user
// to a Play Store button.
//
// `app_version` is per platform, `update_url` and all, which is why the schema
// splits what Firestore left joined. The loader therefore has to invent the
// second URL, and it refuses to: the Play URL is carried across for android and
// ios gets an EMPTY string, because an empty update URL is a visible gap and a
// wrong one is a wall. `0170_config` makes `min_build > 0` require a non-empty
// `update_url`, so this cannot be raised for ios until somebody supplies it —
// the constraint is the reminder, not a comment.
import { load } from '../verifiers.mjs';
import { Quarantine } from '../quarantine.mjs';
import { insertRow, alreadyLoaded } from '../insert.mjs';

export const id = 'config';
export const source = 'config';
export const sources = ['config', 'info'];
// The identity-map entities this loader writes. Declared rather than inferred:
// `social` names four of its six through a variable, so nothing reading the
// source can see them. The runner refuses an entity written but not declared,
// and `loaders.test.mjs` refuses one declared but not covered by a verifier —
// which is how `messages` went unverified while its loader's `covers: ['chats']`
// looked satisfied. (`mokawlon-40`.)
export const entities = ['app_config'];
export const targets = ['app_version', 'app_config'];
export const after = ['accounts'];
export const REASONS_HERE = ['config_not_settings'];

export const FLAGS_HERE = ['ios_update_url_missing'];
export async function run({ sql, dir, runId, log }) {
  const q = new Quarantine(sql, runId);
  let loaded = 0, considered = 0;
  const counts = { versions: 0, settings: 0 };

  {
    const done = await alreadyLoaded(sql, 'app_config');
    const docs = load('config', dir).filter((d) => !done.has(d.path));
    considered += docs.length;
    await q.clearOpen('config', docs.map((d) => d.path), REASONS_HERE);
    for (const d of docs) {
      const data = d.data ?? {};
      if (d.id === 'appVersion') {
        // `app_version` is seeded at `min_build = 0` by the migration so the
        // gate is never empty. These are UPDATEs, not inserts.
        for (const [platform, build] of [['android', data.minBuildAndroid],
                                         ['ios', data.minBuildIos]]) {
          // THE iOS FLOOR IS LOWERED TO ZERO, and this is the one place in the
          // migration where a production value is deliberately not carried
          // across. It needs saying plainly.
          //
          // Live today: `minBuildIos: 20` with a single `updateUrl` pointing at
          // Google Play. So an iPhone user below build 20 is already being shown
          // a button that cannot help them — the defect SECURITY.md:60-100
          // describes. `0170_config` refuses to represent that state at all:
          // a non-zero `min_build` requires a non-empty `update_url`.
          //
          // The two ways to satisfy it are to copy the Play URL onto ios, which
          // reproduces a known defect in a schema built to refuse it, or to open
          // the gate until somebody supplies an App Store URL. Opening it is the
          // safe direction: the worst case is an old build that keeps working,
          // against a failure mode where a user is stopped and handed nothing.
          //
          // Flagged, and it is an owner's decision to close again — listed in
          // YOUR-STEPS rather than left in a migration run nobody re-reads.
          const floor = platform === 'ios' ? 0 : Number(build ?? 0);
          if (platform === 'ios' && Number(build ?? 0) > 0) q.flag('ios_update_url_missing');
          await sql.query(
            `UPDATE app_version
                SET min_build = $2,
                    update_url = $3,
                    note = $4
              WHERE platform = $1`,
            [platform, floor,
             // Only android gets the URL, because only android's URL exists.
             platform === 'android' ? String(data.updateUrl ?? '').slice(0, 500) : '',
             platform === 'ios'
               ? `floor OPENED at migration (Firestore held ${build ?? 0}); needs an `
                 + 'App Store URL first — SECURITY.md:60-100'
               : 'migrated from config/appVersion']);
          counts.versions++;
        }
        // And the whole document, verbatim, so nothing in it is lost to the
        // reshaping above.
        await insertRow(sql, 'app_config', {
          // `^[a-z][a-zA-Z0-9_]{2,40}$` — no dots, so not `appVersion.legacy`.
          key: 'legacyAppVersion', value: JSON.stringify(data),
          note: 'the Firestore document as it stood at migration, kept because '
              + 'app_version splits it across two rows and drops one URL',
          is_public: false,
        });
        counts.settings++;
      } else {
        await insertRow(sql, 'app_config', {
          key: `legacy${d.id.charAt(0).toUpperCase()}${d.id.slice(1)}`
            .replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40),
          value: JSON.stringify(data),
          note: 'migrated from config/' + d.id, is_public: false,
        });
        counts.settings++;
      }
      // `app_config` is keyed by text, so the map row names the KEY rather than
      // a uuid — which `migration_id_map` could not express until this loader
      // needed it to. Without it a settings document is either uncounted or
      // unmappable, and both put it outside the arithmetic.
      await mapKey(sql, runId, d.path, 'app_config',
                   d.id === 'appVersion' ? 'legacyAppVersion'
                     : `legacy${d.id.charAt(0).toUpperCase()}${d.id.slice(1)}`
                         .replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40));
      loaded++;
    }
  }

  // `info/1` is `{updated: true}` — a deploy marker the app wrote once and
  // nothing reads. Recorded rather than ignored, so the collection is inside
  // the arithmetic and nobody has to rediscover what it was.
  {
    const docs = load('info', dir);
    considered += docs.length;
    await q.clearOpen('info', docs.map((d) => d.path), REASONS_HERE);
    for (const d of docs) {
      await q.expected('info', d.path, 'config_not_settings',
                       'a deploy marker, not a setting: nothing reads it',
                       JSON.stringify(d.data ?? {}));
    }
  }

  log(`  app_version rows=${counts.versions} settings=${counts.settings}`);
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
