import type { WatchMode } from "@probevia/core";
import type { ElementKind } from "@probevia/schema";

export type AgentMessage =
  | { type: "ready" }
  | { type: "focus"; id: number }
  | { type: "input"; id: number; text: string; password: boolean }
  | { type: "select"; id: number; options: string[] }
  | { type: "file" }
  | { type: "click"; ids: number[]; x: number; y: number }
  | { type: "press"; key: string; id?: number }
  | { type: "point"; kind: ElementKind; name: string }
  | { type: "leave" }
  | { type: "pick"; id: number }
  | { type: "cancel" };

export interface AgentConfig {
  global: string;
  binding: string;
  labels: Record<ElementKind, string>;
}

export interface PageAgent {
  mode: WatchMode;
  passing: boolean;
  elements: Map<number, Element>;
  facts(element: Element): { kind: ElementKind; name: string };
  showMatches(elements: Element[]): void;
}

/* v8 ignore start */
export function installPageAgent({
  global,
  binding,
  labels,
}: AgentConfig): void {
  const scope = globalThis as unknown as Record<string, unknown>;
  if (scope[global]) return;

  const longestName = 60;
  const matchesShownMs = 4000;
  const interactive =
    "button,a[href],input,select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=switch],[role=tab],[role=menuitem],[role=option]";
  const keysInLists = ["ArrowDown", "ArrowUp"];
  const textTypes = [
    "text",
    "search",
    "email",
    "url",
    "tel",
    "password",
    "number",
    "date",
    "time",
    "datetime-local",
    "month",
    "week",
    "color",
    "range",
  ];
  const kindsByRole: Record<string, ElementKind> = {
    button: "button",
    link: "link",
    textbox: "field",
    searchbox: "field",
    spinbutton: "field",
    slider: "field",
    combobox: "select",
    listbox: "select",
    checkbox: "checkbox",
    switch: "checkbox",
    radio: "radio",
    heading: "heading",
    img: "image",
    tab: "item",
    menuitem: "item",
    option: "item",
  };

  const elements = new Map<number, Element>();
  const ids = new WeakMap<Element, number>();
  let lastId = 0;
  let swallowing = false;
  let pointed: Element | undefined;

  const idOf = (element: Element): number => {
    const known = ids.get(element);
    if (known !== undefined) return known;
    lastId += 1;
    ids.set(element, lastId);
    elements.set(lastId, element);
    return lastId;
  };

  const send = (message: AgentMessage): Promise<unknown> => {
    const call = scope[binding] as
      | ((message: AgentMessage) => Promise<unknown>)
      | undefined;
    return call ? call(message).catch(() => undefined) : Promise.resolve();
  };

  const clean = (text: string | null | undefined): string =>
    (text ?? "").replace(/\s+/g, " ").trim();

  const typeOf = (element: Element) =>
    element.localName === "input" ? (element as HTMLInputElement).type : "";

  const isTextField = (element: Element): boolean =>
    element.localName === "textarea" ||
    (element.localName === "input" && textTypes.includes(typeOf(element))) ||
    (element as HTMLElement).isContentEditable;

  const canType = (element: Element): boolean =>
    isTextField(element) &&
    !(element as HTMLInputElement).readOnly &&
    !(element as HTMLInputElement).disabled;

  const handlesClickItself = (element: Element): boolean =>
    canType(element) ||
    ["select", "option"].includes(element.localName) ||
    typeOf(element) === "file";

  const kindOf = (element: Element): ElementKind => {
    const role = element.getAttribute("role")?.trim().split(/\s+/)[0] ?? "";
    const byRole = kindsByRole[role];
    if (byRole) return byRole;
    const { localName } = element;
    const type = typeOf(element);
    if (localName === "button" || localName === "summary") return "button";
    if (["submit", "button", "reset", "image"].includes(type)) return "button";
    if (type === "checkbox" || type === "radio") return type;
    if (localName === "select") return "select";
    if (type === "file" || isTextField(element)) return "field";
    if (localName === "a") return "link";
    if (/^h[1-6]$/.test(localName)) return "heading";
    if (["img", "svg", "picture", "canvas"].includes(localName)) return "image";
    return clean(element.textContent) ? "text" : "element";
  };

  const labelText = (element: Element): string => {
    const label = (element as HTMLInputElement).labels?.[0];
    if (!label) return "";
    const copy = label.cloneNode(true) as Element;
    for (const inner of copy.querySelectorAll("input,select,textarea,button")) {
      inner.remove();
    }
    return clean(copy.textContent);
  };

  const nameOf = (element: Element): string => {
    const labelledBy = (element.getAttribute("aria-labelledby") ?? "")
      .split(/\s+/)
      .map((id) => (id ? document.getElementById(id)?.textContent : ""))
      .join(" ");
    const ownValue = ["submit", "button", "reset"].includes(typeOf(element))
      ? (element as HTMLInputElement).value
      : "";
    const isField = ["input", "select", "textarea"].includes(element.localName);
    const name = [
      element.getAttribute("aria-label"),
      labelledBy,
      labelText(element),
      ownValue,
      isField ? "" : element.textContent,
      element.getAttribute("placeholder"),
      element.getAttribute("alt"),
      element.getAttribute("title"),
      element.getAttribute("name"),
    ]
      .map(clean)
      .find(Boolean);
    const characters = [...(name ?? "")];
    return characters.length > longestName
      ? `${characters.slice(0, longestName).join("")}…`
      : characters.join("");
  };

  const targetOf = (event: Event): Element | undefined => {
    const [first] = event.composedPath();
    const node = first as Node | undefined;
    if (node?.nodeType === Node.ELEMENT_NODE) return node as Element;
    return node?.parentElement ?? undefined;
  };

  const controlFor = (element: Element): Element => {
    const near = element.closest(interactive);
    if (near) return near;
    const label = element.closest("label");
    return label?.control ?? element;
  };

  const elementToPick = (element: Element): Element => {
    const near = element.closest(interactive);
    if (!near || near === element) return element;
    const own = clean(element.textContent);
    return own === "" || own === clean(near.textContent) ? near : element;
  };

  const layer = document.createElement("probevia-layer");
  const shadow = layer.attachShadow({ mode: "closed" });
  Object.assign(layer.style, {
    all: "initial",
    position: "fixed",
    inset: "0",
    zIndex: "2147483647",
    pointerEvents: "none",
  });

  const styled = (
    tag: string,
    styles: Partial<CSSStyleDeclaration>,
  ): HTMLElement => {
    const element = document.createElement(tag);
    Object.assign(element.style, styles);
    return element;
  };

  const boxAround = (element: Element, color: string): HTMLElement => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return styled("div", {
      position: "fixed",
      boxSizing: "border-box",
      left: `${left - 2}px`,
      top: `${top - 2}px`,
      width: `${width + 4}px`,
      height: `${height + 4}px`,
      border: `2px solid ${color}`,
      borderRadius: "3px",
      background: `${color}22`,
    });
  };

  const show = (...shapes: HTMLElement[]) => {
    shadow.replaceChildren(...shapes);
    if (shapes.length === 0) layer.remove();
    else if (!layer.isConnected) document.documentElement.append(layer);
  };

  const highlight = (element: Element | undefined) => {
    pointed = element;
    if (!element) {
      show();
      return;
    }
    const { left, top, bottom } = element.getBoundingClientRect();
    const name = nameOf(element);
    const tag = styled("div", {
      position: "fixed",
      left: `${Math.max(4, left - 2)}px`,
      top: `${top > 28 ? top - 26 : bottom + 4}px`,
      maxWidth: "min(480px, 90vw)",
      padding: "2px 8px",
      borderRadius: "3px",
      background: "#6741ca",
      color: "#ffffff",
      font: "12px/18px system-ui, sans-serif",
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis",
    });
    tag.textContent = [labels[kindOf(element)], name]
      .filter(Boolean)
      .join(" · ");
    show(boxAround(element, "#6741ca"), tag);
  };

  let pointTimer: ReturnType<typeof setTimeout> | undefined;
  const reportPointed = () => {
    if (pointTimer !== undefined) return;
    pointTimer = setTimeout(() => {
      pointTimer = undefined;
      if (agent.mode !== "pick" || !pointed) return;
      const kind = kindOf(pointed);
      void send({ type: "point", kind, name: nameOf(pointed) });
    }, 60);
  };

  let mode: WatchMode = "off";
  const agent: PageAgent = {
    get mode() {
      return mode;
    },
    set mode(next: WatchMode) {
      mode = next;
      if (next !== "pick") highlight(undefined);
    },
    passing: false,
    elements,
    facts: (element) => ({ kind: kindOf(element), name: nameOf(element) }),
    showMatches: (matches) => {
      const boxes = matches.map((element) => boxAround(element, "#1f7a3e"));
      show(...boxes);
      setTimeout(() => {
        if (boxes[0]?.isConnected) show();
      }, matchesShownMs);
    },
  };
  Object.defineProperty(scope, global, { value: agent });

  const stop = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  const isOrdinaryClick = (event: MouseEvent) =>
    event.button === 0 &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    !event.altKey;

  const takesOver = (event: Event): boolean =>
    event.isTrusted && !agent.passing;

  const onPress = (event: Event) => {
    if (!takesOver(event)) return;
    if (event.type === "pointerdown") swallowing = false;
    const target = targetOf(event);
    if (mode === "pick" && target) {
      stop(event);
      if (event.type !== "pointerdown") return;
      swallowing = true;
      void send({ type: "pick", id: idOf(elementToPick(target)) });
      return;
    }
    if (swallowing) {
      stop(event);
      return;
    }
    if (mode !== "record" || !target) return;
    const control = controlFor(target);
    if (handlesClickItself(control)) {
      if (event.type === "pointerdown") {
        void send({ type: "focus", id: idOf(control) });
      }
      return;
    }
    if (isOrdinaryClick(event as MouseEvent)) stop(event);
  };
  for (const name of ["pointerdown", "pointerup", "mousedown", "mouseup"]) {
    window.addEventListener(name, onPress, true);
  }

  window.addEventListener(
    "click",
    (event) => {
      if (event.isTrusted && agent.passing) {
        setTimeout(() => {
          agent.passing = false;
        });
      }
      if (!takesOver(event)) return;
      if (mode === "pick" || swallowing) {
        swallowing = false;
        stop(event);
        return;
      }
      const target = targetOf(event);
      if (mode !== "record" || !target || !isOrdinaryClick(event)) return;
      const control = controlFor(target);
      if (handlesClickItself(control)) return;
      stop(event);
      const ids = [...new Set([control, target])].map(idOf);
      void send({ type: "click", ids, x: event.clientX, y: event.clientY });
    },
    true,
  );

  window.addEventListener(
    "pointermove",
    (event) => {
      const target = targetOf(event);
      if (mode !== "pick" || !target) return;
      const element = elementToPick(target);
      if (element !== pointed) highlight(element);
      reportPointed();
    },
    true,
  );
  window.addEventListener(
    "scroll",
    () => {
      if (mode === "pick" && pointed) highlight(pointed);
    },
    true,
  );
  document.addEventListener("mouseleave", () => {
    if (mode !== "pick") return;
    highlight(undefined);
    void send({ type: "leave" });
  });

  window.addEventListener(
    "focusin",
    (event) => {
      const target = targetOf(event);
      if (mode !== "record" || !target) return;
      if (canType(target) || target.localName === "select") {
        void send({ type: "focus", id: idOf(target) });
      }
    },
    true,
  );

  window.addEventListener(
    "input",
    (event) => {
      const target = targetOf(event);
      if (mode !== "record" || !target || !event.isTrusted) {
        return;
      }
      const field = isTextField(target)
        ? target
        : target.closest("[contenteditable]");
      if (!field || !isTextField(field)) return;
      const password = typeOf(field) === "password";
      const text = (field as HTMLElement).isContentEditable
        ? (field.textContent ?? "")
        : (field as HTMLInputElement).value;
      void send({
        type: "input",
        id: idOf(field),
        text: password ? "" : text,
        password,
      });
    },
    true,
  );

  window.addEventListener(
    "change",
    (event) => {
      const target = targetOf(event);
      if (mode !== "record" || !target || !event.isTrusted) {
        return;
      }
      if (typeOf(target) === "file") void send({ type: "file" });
      if (target.localName !== "select") return;
      const select = target as HTMLSelectElement;
      const all = [...select.options];
      const options = [...select.selectedOptions].map((option) => {
        const label = clean(option.label);
        const isUnique =
          label !== "" &&
          all.filter((other) => clean(other.label) === label).length === 1;
        return isUnique ? label : option.value;
      });
      void send({ type: "select", id: idOf(target), options });
    },
    true,
  );

  const wantsKey = (key: string, target: Element | undefined): boolean => {
    if (key === "Escape") return true;
    if (keysInLists.includes(key)) {
      const list =
        "[aria-autocomplete],[aria-haspopup],[role=combobox],[role=listbox],[role=menu]";
      return target?.closest(list) !== null && target?.localName !== "select";
    }
    if (key !== "Enter" || !target) return false;
    if (target.localName === "textarea") return false;
    if ((target as HTMLElement).isContentEditable) return false;
    return (
      isTextField(target) || !target.closest("button,a[href],summary,select")
    );
  };

  window.addEventListener(
    "keydown",
    (event) => {
      if (!takesOver(event) || event.isComposing) return;
      const { key } = event;
      if (mode === "pick") {
        if (key !== "Escape") return;
        stop(event);
        highlight(undefined);
        void send({ type: "cancel" });
        return;
      }
      if (mode !== "record") return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
        return;
      }
      const target = targetOf(event);
      if (!wantsKey(key, target)) return;
      stop(event);
      const hasTarget =
        target && target !== document.body && target.localName !== "html";
      void send({
        type: "press",
        key,
        ...(hasTarget ? { id: idOf(target) } : {}),
      });
    },
    true,
  );

  void send({ type: "ready" }).then((initial) => {
    if (typeof initial === "string") agent.mode = initial as WatchMode;
  });
}
/* v8 ignore stop */
