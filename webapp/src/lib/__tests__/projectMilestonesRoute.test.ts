// منصة مقاولون — /me/chats/[id]/milestones on the server: read in the visitor's own transaction through core's threadMilestones (the
// API's GET /chats/:id/milestones) and, once the hire is found, core's threadWithMessages for the chat's names and figures, with
// one message; a visitor with no session is sent to sign in and back; a chat that is not theirs, not a project's, or has no hire
// is not found, and nothing more is read for it; the browser's view is handed the page read field by field, the other one's
// name as the chat says it, and the price the customer accepted.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ProjectMilestones as CorePage } from "../../../../backend/core/src/milestones.ts";
import type { Thread } from "../../../../backend/core/src/chat.ts";

const server = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase", visitor: true, asked: [] as string[],
  page: null as unknown, thread: null as unknown,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => server.mode }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    server.asked.push("asVisitor");
    return server.visitor ? { value: await read({ query: async () => ({ rows: [] }) }) } : null;
  },
}));
vi.mock("../../../../backend/core/src/milestones.ts", () => ({
  threadMilestones: async (_tx: unknown, id: string) => (server.asked.push(`threadMilestones ${id}`), server.page),
}));
vi.mock("../../../../backend/core/src/chat.ts", () => ({
  threadWithMessages: async (_tx: unknown, id: string, limit: number) =>
    (server.asked.push(`threadWithMessages ${id} ${limit}`), server.thread && { thread: server.thread, messages: [] }),
}));
vi.mock("@/components/me/MeShell", () => ({
  MeShell: function MeShell(p: { title: string; lede?: ReactNode; action?: ReactNode; children?: ReactNode }) {
    return createElement("main", { "data-title": p.title }, createElement("p", { "data-lede": "" }, p.lede), p.action, p.children);
  },
}));
vi.mock("@/components/nav/AppLink", () => ({
  AppLink: function AppLink(p: { href: string; children?: ReactNode }) { return createElement("a", { href: p.href }, p.children); },
}));
vi.mock("@/components/milestones/MilestonesPageView", () => ({
  MilestonesPageView: function MilestonesPageView() { return createElement("x-milestones"); },
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { server.asked.push(`redirect ${to}`); throw new Error(`NEXT_REDIRECT ${to}`); },
  notFound: () => { server.asked.push("notFound"); throw new Error("NEXT_NOT_FOUND"); },
}));

const CHAT = "01a0c1d2-0000-7000-8000-00000000c481";
const M1 = "01a0c1d2-0000-7000-8000-00000000b001";
const PAGE: CorePage = {
  requestId: "01a0c1d2-0000-7000-8000-00000000a481", role: "customer", hire: "hired", otherGone: false, closing: null, canReview: false,
  milestones: [{
    id: M1, title: "التبليط", details: "", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 12000, state: "active", mine: false,
    fromOffer: true, createdAt: "2026-11-18T09:00:00.000Z", ask: null,
  }],
};
function thread(over: Partial<Thread> = {}, about: Record<string, unknown> | null = {}): Thread {
  return {
    id: CHAT, otherId: "x", otherName: "مؤسسة ضحى", otherImageUrl: "", otherGone: false, projectSummary: "  ترميم حمام  ",
    requestId: null, advertKind: "request", advertId: "r", lastMessageText: "", lastMessageAt: null, lastMessageMine: false, unread: 0,
    createdAt: "2026-11-01T09:00:00.000Z", closedAt: null, closedAs: null, person: null,
    about: about === null ? null : ({
      kind: "request", title: "ترميم فيلا", mine: true, status: "inProgress", projectTypeKey: null, trades: [], budgetMin: null,
      budgetMax: null, isUrgent: false, applicationsCount: 1, cityId: null, districtId: null, quote: "accepted", hire: "hired",
      agreedPrice: 50000, milestones: null, ...about,
    } as unknown as Thread["about"]),
    ...over,
  };
}

beforeEach(() => {
  server.mode = "api"; server.visitor = true; server.asked.length = 0; server.page = PAGE; server.thread = thread();
});

/** An async server component's output, awaited all the way down (into a Suspense's children too). */
async function resolved(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(resolved));
  if (!isValidElement(node)) return node;
  const el = node as ReactElement<{ children?: ReactNode }>;
  if (typeof el.type === "function" && el.type.constructor.name === "AsyncFunction") {
    return resolved(await (el.type as (p: unknown) => Promise<ReactNode>)(el.props));
  }
  if (el.props.children === undefined) return el;
  return { ...el, props: { ...el.props, children: await resolved(el.props.children) } } as ReactElement;
}
function elements(node: unknown, out: ReactElement[] = []): ReactElement[] {
  if (Array.isArray(node)) { for (const n of node) elements(n, out); return out; }
  if (node && typeof node === "object" && "props" in node) {
    out.push(node as ReactElement);
    const p = (node as ReactElement<{ children?: unknown; action?: unknown; fallback?: unknown }>).props;
    elements(p.children, out);
    elements(p.action, out);
  }
  return out;
}
async function open(id = CHAT) {
  const { default: Page } = await import("@/app/me/chats/[id]/milestones/page");
  return resolved(await Page({ params: Promise.resolve({ id }) }));
}
const named = (tree: ReactElement[], name: string) =>
  tree.filter((e) => typeof e.type === "function" && (e.type as { name?: string }).name === name);

describe("/me/chats/[id]/milestones", () => {
  it("reads the hire, then the chat with one message, in the visitor's one transaction; hands the view what it needs", async () => {
    const tree = elements(await open());
    expect(server.asked).toEqual(["asVisitor", `threadMilestones ${CHAT}`, `threadWithMessages ${CHAT} 1`]);
    const [shell] = named(tree, "MeShell");
    expect((shell.props as { title: string }).title).toBe("مراحل المشروع");
    expect((shell.props as { lede: string }).lede).toBe("بخصوص المشروع: ترميم فيلا");
    const [view] = named(tree, "MilestonesPageView");
    const props = view.props as { chatId: string; otherName: string; agreedPrice: number | null; now: string; initial: { milestones: { id: string; fromOffer: boolean }[] } };
    expect(props.chatId).toBe(CHAT);
    expect(props.otherName).toBe("مؤسسة ضحى");
    expect(props.agreedPrice).toBe(50000);
    expect(Number.isFinite(Date.parse(props.now))).toBe(true);
    expect(props.initial.milestones.map((m) => [m.id, m.fromOffer])).toEqual([[M1, true]]);
    // The way back to the chat, named as the chat names the other one.
    const html = renderToStaticMarkup(shell);
    expect(html).toContain(`href="/me/chats/${CHAT}"`);
    expect(html).toContain("مؤسسة ضحى");
  });

  it("an account that is gone is «حساب غير موجود»; a chat no longer reading its project falls back to its summary, with no price", async () => {
    server.thread = thread({ otherGone: true, otherName: "" }, null);
    const tree = elements(await open());
    const [view] = named(tree, "MilestonesPageView");
    expect((view.props as { otherName: string }).otherName).toBe("حساب غير موجود");
    expect((view.props as { agreedPrice: number | null }).agreedPrice).toBeNull();
    expect((named(tree, "MeShell")[0].props as { lede: string }).lede).toBe("بخصوص المشروع: ترميم حمام");
  });

  it("no session: the sign-in, and back to this page", async () => {
    server.visitor = false;
    await expect(open()).rejects.toThrow("NEXT_REDIRECT");
    expect(server.asked).toContain(`redirect /login?next=${encodeURIComponent(`/me/chats/${CHAT}/milestones`)}`);
  });

  it("not the visitor's, not a project's, or no hire: not found, and the chat is not read for it", async () => {
    server.page = null;
    await expect(open()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(server.asked).toEqual(["asVisitor", `threadMilestones ${CHAT}`, "notFound"]);
  });

  it("an id that is no chat's, and the Firebase build, are not found before anything is read", async () => {
    await expect(open("not-a-uuid")).rejects.toThrow("NEXT_NOT_FOUND");
    server.mode = "firebase";
    await expect(open()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(server.asked).toEqual(["notFound", "notFound"]);
  });

  it("while it reads, the shell and a skeleton shaped like the timeline", async () => {
    const { default: Page } = await import("@/app/me/chats/[id]/milestones/page");
    const suspense = (await Page({ params: Promise.resolve({ id: CHAT }) })) as ReactElement<{ fallback: ReactElement }>;
    const html = renderToStaticMarkup(suspense.props.fallback);
    expect(html).toContain('data-title="مراحل المشروع"');
    expect(html).toContain('aria-busy="true"');
    expect(html.match(/<li\b/g)?.length).toBe(3);
  });

  it("from the press, the route's own loading draws that same skeleton, not /me's list rows: one skeleton until the page lands", async () => {
    const { default: Page } = await import("@/app/me/chats/[id]/milestones/page");
    const { default: Loading } = await import("@/app/me/chats/[id]/milestones/loading");
    const { default: MeLoading } = await import("@/app/me/loading");
    const suspense = (await Page({ params: Promise.resolve({ id: CHAT }) })) as ReactElement<{ fallback: ReactElement }>;
    const pressed = renderToStaticMarkup(createElement(Loading));
    expect(pressed).toBe(renderToStaticMarkup(suspense.props.fallback));
    expect(pressed).toContain('data-title="مراحل المشروع"');
    // CONTROL: what /me's loading would have drawn here first is another skeleton.
    expect(renderToStaticMarkup(createElement(MeLoading))).not.toBe(pressed);
  });
});
