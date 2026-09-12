// منصة مقاولون — a fixture that must NOT compile.
//
// `erasableSyntaxOnly` in the package tsconfig is one line of configuration
// with no behaviour of its own: delete it and the suite passes, the typecheck
// passes, and the protection is gone silently. That is a behavioural shadow —
// a guard whose absence nothing reds — so this file is the pin.
//
// An `enum` is the cheapest of the three unstrippable syntaxes. Node refuses to
// LOAD a module containing one, and without the flag `tsc` accepts it happily,
// which is the exact gap this pins: a compiler that runs, reads the right
// files, and cannot express the constraint the runtime enforces.
//
// It lives outside `include: ["src/**/*.ts", "test/**/*.ts"]` on purpose. In
// `test/` it would break the real typecheck instead of being compiled on
// demand. (`mokawlon-2f`, who built this and its control.)
enum Unerasable { a }
export const x = Unerasable.a;
