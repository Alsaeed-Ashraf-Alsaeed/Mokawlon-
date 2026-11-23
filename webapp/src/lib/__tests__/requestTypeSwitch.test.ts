// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A project's answers stay when its type is changed (the app's request_form_page.dart `_pickType`, which moves the type, the trades and
// the scope and never touches `_specs`; what is sent is filtered at the send by `requestSpecsToSend`). The site's `pickType` emptied
// every answer, so a customer who started a structure («بناء عظم») and moved to turnkey («مبنى تسليم مفتاح») lost the «نوع المبنى»
// both ask, and every answer of the type he went back to. Here the form runs as a function, its state held by stand-ins for React's
// hooks: the switch keeps what the customer wrote (the shared answers, and the other type's own for when he goes back to it), and
// the send, after the switch, carries only the new type's questions.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], refs: [] as Array<{ current: unknown }>, i: 0, r: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useRef: (initial: unknown) => {
    const k = hooks.r++;
    if (!(k in hooks.refs)) hooks.refs[k] = { current: initial };
    return hooks.refs[k];
  },
  useMemo: (f: () => unknown) => f(),
  // The form's two effects restore a draft and keep one: neither is the switch's business.
  useEffect: () => {},
}));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock("motion/react", async (original) => ({ ...(await original<object>()), useReducedMotion: () => false }));
vi.mock("@/lib/uploadWait", async (original) => ({
  ...(await original<object>()),
  useUploadWait: () => ({ uploading: 0, said: null, taps: 0, reporter: () => () => {}, holds: () => false, label: (own: string) => own }),
}));
const sent = vi.hoisted(() => ({ saved: [] as Array<Record<string, unknown>> }));
vi.mock("@/components/me/requestChoice", () => ({
  loadRequestEngine: async () => ({
    landing: "/me/requests",
    similarOpen: async () => false,
    upload: async () => ({ url: "", uploadId: null }),
    save: async (_existing: unknown, fields: Record<string, unknown>) => { sent.saved.push(fields); return { ok: true }; },
    publish: async (fields: Record<string, unknown>) => { sent.saved.push(fields); return { ok: true }; },
  }),
}));
vi.mock("@/components/me/nafath/requireNafath", () => ({ requireNafath: async () => true }));

import { RequestForm } from "@/components/me/RequestForm";
import { ChoiceCards } from "@/components/me/RequestTypePicker";
import { SpecInput } from "@/components/catalogue/SpecInput";
import { PROJECT_TYPES, fieldsFor, type ProjectScope, type SpecField } from "@/lib/generated/projectSchema";
import { askedServiceFromJson } from "@/lib/models/askedService";
import { hiddenFollowUp, validateProjectSpecs } from "@/lib/models/projectBrief";
import { requestSpecsToSend } from "@/lib/models/requestDraftRules";
import { TYPE_STEP } from "@/lib/models/requestTypeStep";

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}

const STRUCTURE = PROJECT_TYPES.structure;
const TURNKEY = PROJECT_TYPES.turnkey;
const SCOPE: ProjectScope = "supplyAndInstall";
const keysOf = (t: typeof STRUCTURE) => fieldsFor(t, SCOPE).map((f) => f.key);
const SHARED = keysOf(STRUCTURE).filter((k) => keysOf(TURNKEY).includes(k));
const ONLY_STRUCTURE = keysOf(STRUCTURE).filter((k) => !keysOf(TURNKEY).includes(k));
const ONLY_TURNKEY = keysOf(TURNKEY).filter((k) => !keysOf(STRUCTURE).includes(k));

/** A valid answer to a question, by its kind. */
function answerFor(f: SpecField): unknown {
  if (f.kind === "choice") return f.options![0];
  if (f.kind === "multiChoice") return [f.options![0]];
  if (f.kind === "boolean") return true;
  if (f.kind === "text") return "نص صحيح";
  return Math.min(Math.max(f.min ?? 1, 1), f.max ?? 1000);
}
/** The structure's answers: every question either type asks, valid; the «نوع المبنى» both ask a known one. */
const ANSWERS: Record<string, unknown> = {};
for (const f of [...fieldsFor(STRUCTURE, SCOPE), ...fieldsFor(TURNKEY, SCOPE)]) ANSWERS[f.key] = answerFor(f);
ANSWERS.buildingSubType = "عمارة شقق سكنية";
const OWN = { soilReportAvailable: true, slabsCount: 4 };
Object.assign(ANSWERS, OWN);

const props = () => ({
  phone: "+9665XXXXXXXX",
  owner: null,
  existing: askedServiceFromJson(
    {
      projectType: "structure", contractScope: SCOPE, specs: ANSWERS, location: "الرياض", services: STRUCTURE.trades,
      serviceDetails: "هيكل خرساني لعمارة سكنية من ثلاثة أدوار على أرض مستقلة مع الأساسات والأعمدة والأسقف",
    },
    { id: "2026-11-23 10:00:00", customerPhone: "+9665XXXXXXXX" },
  ),
});

function draw(): unknown {
  hooks.i = 0; hooks.r = 0;
  return RequestForm(props() as Parameters<typeof RequestForm>[0]) as unknown;
}
/** The form on a structure project, with a hand for the type tiles and the send. */
function mount() {
  hooks.states = []; hooks.refs = []; sent.saved = [];
  draw();
  const pick = (key: string) => {
    const tiles = all(draw(), (e) => e.type === ChoiceCards && e.props.label === TYPE_STEP.service)[0];
    (tiles.props.onPick as (key: string) => void)(key);
  };
  /** The answer a question is drawn with, and whether it is drawn at all. */
  const drawnAnswer = (key: string) => {
    const inputs = all(draw(), (e) => e.type === SpecInput && (e.props.field as SpecField).key === key);
    return inputs.length === 0 ? "not drawn" : inputs[0].props.value;
  };
  /** The answers the form holds: the state shaped like them, whichever type draws them now. */
  const held = () => hooks.states.find((s) => s && typeof s === "object" && !Array.isArray(s) && "soilReportAvailable" in (s as object)) as Record<string, unknown>;
  const typeNow = () => hooks.states.find((s) => s === "structure" || s === "turnkey");
  const send = async () => {
    const form = all(draw(), (e) => e.type === "form")[0];
    await (form.props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} });
  };
  return { pick, drawnAnswer, held, typeNow, send };
}

beforeEach(() => { hooks.states = []; hooks.refs = []; hooks.i = 0; hooks.r = 0; sent.saved = []; });

describe("the two types share questions, and each has its own", () => {
  it("«نوع المبنى» is asked by both; the slabs, the roof, the soil report and the grade only by the structure", () => {
    expect(SHARED).toContain("buildingSubType");
    expect(ONLY_STRUCTURE).toEqual(expect.arrayContaining(["soilReportAvailable", "slabsCount"]));
    expect(ONLY_TURNKEY.length).toBeGreaterThan(0);
  });
});

describe("changing the type keeps the answers already given", () => {
  it("structure → turnkey: the «نوع المبنى» the customer chose is still drawn on the new type's question, and so are the other shared answers", () => {
    const form = mount();
    expect(form.typeNow()).toBe("structure");
    expect(form.drawnAnswer("buildingSubType")).toBe("عمارة شقق سكنية");
    form.pick("turnkey");
    expect(form.typeNow()).toBe("turnkey");
    expect(form.drawnAnswer("buildingSubType")).toBe("عمارة شقق سكنية");
    for (const k of SHARED) expect(form.drawnAnswer(k), k).toEqual(ANSWERS[k]);
  });

  it("the structure's own questions are not drawn under turnkey, but are held: back on the structure they are as they were", () => {
    const form = mount();
    form.pick("turnkey");
    for (const k of ONLY_STRUCTURE) expect(form.drawnAnswer(k), k).toBe("not drawn");
    expect(form.held()).toMatchObject(OWN);
    form.pick("structure");
    expect(form.typeNow()).toBe("structure");
    expect(form.drawnAnswer("slabsCount")).toBe(OWN.slabsCount);
    expect(form.drawnAnswer("soilReportAvailable")).toBe(true);
  });

  it("nothing the customer wrote is lost to a switch there and back, and a switch writes nothing the customer did not", () => {
    const form = mount();
    const before = { ...form.held() };
    form.pick("turnkey");
    form.pick("structure");
    form.pick("turnkey");
    expect(form.held()).toEqual(before);
  });
});

describe("the send, after the switch, carries only the new type's questions", () => {
  it("what the form sends is the turnkey's: the shared answers go, the structure's own do not", async () => {
    const form = mount();
    form.pick("turnkey");
    await form.send();
    expect(sent.saved).toHaveLength(1);
    const body = sent.saved[0];
    expect(body.typeKey).toBe("turnkey");
    const specs = body.specs as Record<string, unknown>;
    expect(specs.buildingSubType).toBe("عمارة شقق سكنية");
    for (const k of ONLY_STRUCTURE) expect(Object.keys(specs), k).not.toContain(k);
    // Whatever goes is a question this type asks, and the server's own check of the answers passes.
    const asked = fieldsFor(TURNKEY, SCOPE).filter((f) => !hiddenFollowUp(f, ANSWERS)).map((f) => f.key);
    expect(Object.keys(specs).every((k) => asked.includes(k))).toBe(true);
    expect(validateProjectSpecs(TURNKEY, SCOPE, specs)).toBeNull();
  });

  it("the same answers sent as a structure carry the structure's own too (the filter is the type's, not a loss at the switch)", async () => {
    const form = mount();
    form.pick("turnkey");
    form.pick("structure");
    await form.send();
    const specs = sent.saved[0].specs as Record<string, unknown>;
    expect(sent.saved[0].typeKey).toBe("structure");
    expect(specs).toMatchObject(OWN);
    expect(requestSpecsToSend(STRUCTURE, SCOPE, ANSWERS)).toMatchObject(OWN);
  });

  it("requestSpecsToSend holds the new type to its own questions, whatever else the customer answered", () => {
    const sentAsTurnkey = requestSpecsToSend(TURNKEY, SCOPE, ANSWERS);
    for (const k of ONLY_STRUCTURE) expect(Object.keys(sentAsTurnkey), k).not.toContain(k);
    expect(sentAsTurnkey.buildingSubType).toBe("عمارة شقق سكنية");
  });
});

describe("the app does the same", () => {
  const dart = readFileSync(join(__dirname, "../../../../mobile-app/lib/ui/pages/request_form_page.dart"), "utf8");
  const form = readFileSync(join(__dirname, "../../components/me/RequestForm.tsx"), "utf8");

  it("_pickType moves the type, the trades and the scope, and leaves the answers; the send filters them", () => {
    const pick = dart.match(/void _pickType\(ProjectTypeSpec spec\) \{([\s\S]*?)\n  \}/)?.[1] ?? "";
    expect(pick).toContain("_typeKey = spec.key;");
    expect(pick).toContain("_services = tradesOnTypeChange(");
    expect(pick).not.toContain("_specs");
    expect(dart).toContain("final Map<String, dynamic> specs = requestSpecsToSend(spec, scope, _specs);");
  });

  it("the site's pickType does not clear the answers either, and its send filters them", () => {
    const pick = form.slice(form.indexOf("function pickType("), form.indexOf("function pickFound("));
    expect(pick).toContain("setTypeKey(key);");
    expect(pick).not.toContain("setSpecs");
    expect(form).toContain("const sent = requestSpecsToSend(spec, scope, specs);");
  });
});
