# Mokawlon

Two front ends over one Firebase backend.

```
mobile-app/   the Flutter app — Android and iOS, and the source the web build compiles from
webapp/       the browser build and its Vercel deployment
functions/    Cloud Functions
backend/rules-tests/  security-rules tests, run against the Firestore emulator
site/         the privacy and support pages served by Firebase Hosting
tools/        one-off migration and seeding scripts
```

`firebase.json`, `firestore.rules`, `firestore.indexes.json` and `storage.rules`
sit at the root because they are shared: one Firestore, one set of rules, one
set of functions, serving both front ends.

## The apps

`mobile-app/` is the Flutter project, and it is the whole app — 175 Dart files.
Run every `flutter` command from inside it:

```bash
cd mobile-app
flutter pub get
flutter analyze lib test
flutter test
# the API build's own run: only true of a build that names an API
flutter test --dart-define=API_URL=http://api.invalid test/api_build/store_choices.dart
```

`webapp/` is the browser deployment. Flutter compiles the same Dart to the web,
so the site is a second output of `mobile-app` rather than a separate codebase —
which is what keeps its behaviour identical to the phone app. It is not building
yet; `webapp/README.md` records exactly what is in the way.

Agents working in this repo: read `AGENTS.md` first.
