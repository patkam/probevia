export interface ElementFacts {
  label?: string;
  placeholder?: string;
  testId?: string;
  text?: string;
  css: string;
  password: boolean;
}

/* v8 ignore start */
export function readElementFacts(element: Element): ElementFacts {
  const clean = (text: string | null | undefined) =>
    text?.replace(/\s+/g, " ").trim() || undefined;
  const isUnique = (selector: string) =>
    document.querySelectorAll(selector).length === 1;
  const cssOf = (start: Element): string => {
    const path: string[] = [];
    let current: Element | null = start;
    while (current && current !== document.documentElement) {
      const tag = current.localName;
      const { id } = current;
      const name = current.getAttribute("name");
      if (id && isUnique(`#${CSS.escape(id)}`)) {
        path.unshift(`#${CSS.escape(id)}`);
        break;
      }
      const siblings = [...(current.parentElement?.children ?? [])].filter(
        (sibling) => sibling.localName === tag,
      );
      const position =
        siblings.length > 1
          ? `:nth-of-type(${siblings.indexOf(current) + 1})`
          : "";
      path.unshift(
        name && current === start
          ? `${tag}[name="${CSS.escape(name)}"]${position}`
          : `${tag}${position}`,
      );
      if (isUnique(path.join(" > "))) break;
      current = current.parentElement;
    }
    return path.join(" > ");
  };
  const field = element as HTMLInputElement;
  const isField = ["input", "textarea", "select"].includes(element.localName);
  const label = field.labels?.[0]?.cloneNode(true) as Element | undefined;
  for (const inner of label?.querySelectorAll("input,select,textarea,button") ??
    []) {
    inner.remove();
  }
  return {
    label: clean(element.getAttribute("aria-label") ?? label?.textContent),
    placeholder: clean(element.getAttribute("placeholder")),
    testId: element.getAttribute("data-testid") ?? undefined,
    text: isField ? undefined : clean(element.textContent),
    css: cssOf(element),
    password: isField && field.type === "password",
  };
}

export function isOnlyMatch(elements: Element[], expected: Element): boolean {
  return elements.length === 1 && elements[0] === expected;
}
/* v8 ignore stop */
