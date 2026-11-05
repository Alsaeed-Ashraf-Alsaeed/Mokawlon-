# Mokawlon

Two front ends over one backend, which is moving from Firebase to Postgres
(`backend/`). The Flutter app is API-only (owner, 2 November 2026): every read
and write goes through `backend/api`, and it keeps Firebase for push alone.

```
mobile-app/   the Flutter app — Android and iOS, and the source the web build compiles from
webapp/       the browser build and its Vercel deployment
functions/    Cloud Functions
backend/rules-tests/  security-rules tests, run against the Firestore emulator
site/         the privacy and support pages served by Firebase Hosting
tools/        one-off migration and seeding scripts
```

`firebase.json`, `firestore.rules`, `firestore.indexes.json` and `storage.rules`
sit at the root because they are the Firebase backend's, which the live app and
the site's unmigrated reads were built on. The new app build reads none of them.

## The apps

`mobile-app/` is the Flutter project, and it is the whole app — 175 Dart files.
Run every `flutter` command from inside it:

```bash
cd mobile-app
flutter pub get
flutter analyze lib test
flutter test
# the API build's own run: it needs a run that names an API, as every release
# build must (docs/APPLE_DEPLOY.md); a build without one opens on a wall
flutter test --dart-define=API_URL=http://api.invalid test/api_build/store_choices.dart
```

`webapp/` is the browser deployment. Flutter compiles the same Dart to the web,
so the site is a second output of `mobile-app` rather than a separate codebase —
which is what keeps its behaviour identical to the phone app. It is not building
yet; `webapp/README.md` records exactly what is in the way.

Agents working in this repo: read `AGENTS.md` first.
