/**
 * A Firestore project id that another agent's test run cannot collide with.
 *
 * ## The failure this prevents
 *
 * `firebase emulators:exec` reuses an emulator that is already running rather
 * than refusing to start a second one. So when two people — or, in this repo,
 * two agents — run the rules suites at the same time, both sets of tests land
 * in ONE emulator. That is harmless while their data is namespaced apart, and
 * catastrophic the moment it is not: every suite here calls
 * `env.clearFirestore()` in `beforeEach`, which wipes the whole project
 * namespace, so two concurrent runs of the same file delete each other's seeds
 * mid-test.
 *
 * What that looks like from the outside is a suite that fails somewhere
 * different every time and passes when you run it alone — including, memorably,
 * `assertFails` reporting "expected the request to fail, but it succeeded",
 * because the document whose absence was being proven had just been recreated
 * by somebody else's `beforeEach`. Nothing about the message points at the
 * cause, so the natural response is to go looking for a hole in
 * `firestore.rules` that is not there.
 *
 * A suite that is red for reasons unrelated to the rules is worse than no suite:
 * it is the one guarding the only thing standing between this data and the open
 * internet, and a guard that cries wolf gets ignored.
 *
 * ## Why the pid
 *
 * Short, free, and unique among processes alive at the same time — which is
 * exactly the window that matters. Base 36 and the last four characters keep
 * the id inside the length a project id may be; two runs far enough apart to
 * reuse a pid cannot overlap by definition.
 *
 * ## What deliberately does NOT use this
 *
 * The trigger suites — `fanout`, `verification-trigger`, `listing-expiry`,
 * `wathq-decisions`, `otp-idempotency`, `complaints-register` — pin
 * `mokawlon-test` because they run against the FUNCTIONS emulator, and the
 * functions are loaded under the project the CLI was given. Renaming the
 * project there would leave the triggers listening to a database nobody writes
 * to, and every one of those suites would pass while testing nothing.
 *
 * `storage.test.js` is left alone for a smaller reason: the emulator derives
 * the default bucket from the project id, and renaming the project renames the
 * bucket out from under it.
 */
module.exports = function isolatedProject(name) {
  return `${name}-${process.pid.toString(36).slice(-4)}`;
};
