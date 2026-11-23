// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A DOM just big enough for react-dom/client to draw elements and text into, and to be pressed (there is no jsdom here): the
// tests that need REAL React, with its error boundaries and its lazy components, draw into this. Not a browser: no layout, no
// style, no focus. Every node keeps its attributes and the listeners given it, so a test reads what was drawn and presses what is on screen.
type Listener = (event: unknown) => void;

export interface FakeNode {
  nodeType: number; nodeName: string; tagName?: string; childNodes: FakeNode[]; parentNode: FakeNode | null; ownerDocument: unknown;
  style: Record<string, unknown>; namespaceURI: string; nodeValue?: string; textContent: string;
  attrs: Record<string, string>; listeners: Array<[string, Listener, unknown]>;
  readonly firstChild: FakeNode | null; readonly lastChild: FakeNode | null; readonly nextSibling: FakeNode | null;
  appendChild(c: FakeNode): FakeNode; insertBefore(c: FakeNode, ref: FakeNode | null): FakeNode; removeChild(c: FakeNode): FakeNode;
  setAttribute(name: string, value: string): void; removeAttribute(name: string): void; getAttribute(name: string): string | null;
  addEventListener(type: string, fn: Listener, capture?: unknown): void; removeEventListener(): void;
}

export function fakeDocument() {
  const make = (nodeType: number, nodeName: string): FakeNode => {
    const node: FakeNode = {
      nodeType, nodeName, tagName: nodeType === 1 ? nodeName : undefined, childNodes: [], parentNode: null, ownerDocument: null, style: {},
      namespaceURI: "http://www.w3.org/1999/xhtml", attrs: {}, listeners: [],
      get firstChild() { return node.childNodes[0] ?? null; },
      get lastChild() { return node.childNodes[node.childNodes.length - 1] ?? null; },
      get nextSibling() { const i = node.parentNode?.childNodes.indexOf(node) ?? -1; return i < 0 ? null : node.parentNode!.childNodes[i + 1] ?? null; },
      get textContent() { return node.nodeType === 3 ? String(node.nodeValue ?? "") : node.childNodes.map((c) => c.textContent).join(""); },
      set textContent(v: string) { node.childNodes.forEach((c) => { c.parentNode = null; }); node.childNodes = []; if (v) node.appendChild(doc.createTextNode(v)); },
      appendChild(c: FakeNode) { return node.insertBefore(c, null); },
      insertBefore(c: FakeNode, ref: FakeNode | null) {
        if (c.parentNode) c.parentNode.removeChild(c);
        const at = ref ? node.childNodes.indexOf(ref) : node.childNodes.length;
        node.childNodes.splice(at < 0 ? node.childNodes.length : at, 0, c);
        c.parentNode = node;
        return c;
      },
      removeChild(c: FakeNode) { node.childNodes.splice(node.childNodes.indexOf(c), 1); c.parentNode = null; return c; },
      setAttribute(name: string, value: string) { node.attrs[name] = String(value); },
      removeAttribute(name: string) { delete node.attrs[name]; },
      getAttribute(name: string) { return name in node.attrs ? node.attrs[name] : null; },
      addEventListener(type: string, fn: Listener, capture?: unknown) { node.listeners.push([type, fn, capture]); },
      removeEventListener() {},
    };
    node.ownerDocument = doc;
    return node;
  };
  const doc = {
    nodeType: 9,
    createElement: (tag: string) => make(1, tag.toUpperCase()),
    createElementNS: (_ns: string, tag: string) => make(1, tag.toUpperCase()),
    createTextNode: (text: string) => { const n = make(3, "#text"); n.nodeValue = text; return n; },
    createComment: (text: string) => { const n = make(8, "#comment"); n.nodeValue = text; return n; },
    defaultView: null as unknown,
    activeElement: null as unknown,
    documentElement: { dataset: {} as Record<string, string> },
    addEventListener() {},
    removeEventListener() {},
  };
  doc.defaultView = { document: doc, HTMLIFrameElement: class {} };
  return doc;
}

/** What is drawn under a node, as text and element names: «<div>…</div>». */
export const html = (n: FakeNode): string =>
  n.nodeType === 3 ? String(n.nodeValue) : n.nodeType === 8 ? "" : `<${n.nodeName.toLowerCase()}>${n.childNodes.map(html).join("")}</${n.nodeName.toLowerCase()}>`;

/** Every element under `n` (and `n`), in document order. */
export const elements = (n: FakeNode): FakeNode[] => (n.nodeType === 1 ? [n, ...n.childNodes.flatMap(elements)] : []);

/** The native event a press makes, handed to the listeners React put on the root: the bubble-phase ones, as the browser calls them. */
export function press(root: FakeNode, target: FakeNode): void {
  const event = { type: "click", target, bubbles: true, cancelable: true, defaultPrevented: false, timeStamp: 0, preventDefault() {}, stopPropagation() {} };
  for (const [type, fn, capture] of root.listeners) if (type === "click" && !capture) fn(event);
}
