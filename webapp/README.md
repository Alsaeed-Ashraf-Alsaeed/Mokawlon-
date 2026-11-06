# webapp

The browser build of Mokawlon, and the Vercel project that serves it.

Empty so far — this directory is the place the web deployment will live, not a
second copy of the app. The app itself stays in `../mobile-app`: it is a Flutter
project, and Flutter compiles the same Dart to the browser, so the web build is
a second output of that one codebase rather than a rewrite. That is the only
route that keeps behaviour identical to the phone app, which is the requirement
this split was made to serve.

The Firebase backend is deliberately *not* under either app. `backend/functions/`,
`firestore.rules`, `storage.rules` and `firestore.indexes.json` sit at the repo
root because both the phone app and the browser app talk to the same Firestore,
the same Cloud Functions and the same rules. There is one backend and two
front ends.

## Known work before this can be built

A `flutter build web --release` run against the current tree fails, and it is
worth writing down where, because it is not where you would guess:

* **The app's own code compiles clean.** Nothing in `mobile-app/lib` was
  rejected by the web compiler. `dart:io` appears in eleven files, all on image
  upload paths, and several `kIsWeb` guards are already in place.
* **The build dies inside `firebase_storage_web 3.6.22`**, which calls JS
  interop APIs (`jsify`, `dartify`, `handleThenable`) that the current Dart SDK
  has removed. The Firebase packages are two majors behind — `firebase_core`
  2.32 against 4.14, `cloud_firestore` 4.17 against 6.9, `firebase_auth` 4.16
  against 6.6 — so this is a Firebase upgrade, and it lands on the phone app
  too.

Then, specific to the browser:

* `putFile(File)` in `firebase_storage.dart` (the app's Firebase build, removed in API-ONLY f4894927) had no web implementation; uploads
  need `putData(bytes)`. Same for `FlutterImageCompress.compressAndGetFile` and
  `ui.ImmutableBuffer.fromFilePath`.
* Phone-number sign-in needs reCAPTCHA configured, and the deployed domain
  added to Firebase Auth's authorised domains.
* Firebase Storage needs a CORS rule for the deployed origin.
* FCM in a browser needs a service worker and a VAPID key.
* The UI is laid out with `flutter_screenutil` against a 400x800 phone design,
  so on a desktop viewport it renders as a stretched phone until that is
  addressed.
