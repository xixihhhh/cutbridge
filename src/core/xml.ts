/**
 * Pure TypeScript zero-dependency XML parser and serializer for NLE XML formats
 * (FCPXML v1.10, Premiere Pro / FCP7 xmeml v4).
 *
 * Handles XML declarations, DOCTYPE, comments, CDATA sections, numeric/named
 * entity decoding/escaping, self-closing tags, attributes with single or double
 * quotes, and deterministic pretty-printed serialization.
 */

export interface XmlElement {
  tag: string;
  attrs: Record<string, string>;
  children: XmlElement[];
  text: string;
}

export function decodeXmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (full, entity: string) => {
    switch (entity) {
      case "amp":
        return "&";
      case "lt":
        return "<";
      case "gt":
        return ">";
      case "quot":
        return '"';
      case "apos":
        return "'";
      default: {
        if (entity.startsWith("#x") || entity.startsWith("#X")) {
          const code = parseInt(entity.slice(2), 16);
          return Number.isFinite(code) ? String.fromCodePoint(code) : full;
        }
        if (entity.startsWith("#")) {
          const code = parseInt(entity.slice(1), 10);
          return Number.isFinite(code) ? String.fromCodePoint(code) : full;
        }
        return full;
      }
    }
  });
}

export function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function escapeXmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Parse an XML document string into a root `XmlElement` tree. */
export function parseXml(source: string): XmlElement {
  const input = source.replace(/^\uFEFF/, "");
  const len = input.length;
  let pos = 0;

  const stack: XmlElement[] = [];
  let root: XmlElement | null = null;

  function skipWhitespace(): void {
    while (pos < len && /\s/.test(input[pos]!)) pos++;
  }

  function parseAttributes(): Record<string, string> {
    const attrs: Record<string, string> = {};
    while (pos < len) {
      skipWhitespace();
      const ch = input[pos];
      if (!ch || ch === ">" || ch === "/" || ch === "?") break;

      const nameStart = pos;
      while (pos < len && !/[\s=/>?]/.test(input[pos]!)) pos++;
      const name = input.slice(nameStart, pos);
      if (!name) break;

      skipWhitespace();
      let value = "";
      if (input[pos] === "=") {
        pos++;
        skipWhitespace();
        const quote = input[pos];
        if (quote === '"' || quote === "'") {
          pos++;
          const valStart = pos;
          while (pos < len && input[pos] !== quote) pos++;
          value = decodeXmlEntities(input.slice(valStart, pos));
          if (input[pos] === quote) pos++;
        } else {
          const valStart = pos;
          while (pos < len && !/[\s/>]/.test(input[pos]!)) pos++;
          value = decodeXmlEntities(input.slice(valStart, pos));
        }
      }
      attrs[name] = value;
    }
    return attrs;
  }

  while (pos < len) {
    const lt = input.indexOf("<", pos);
    if (lt === -1) {
      if (stack.length > 0) {
        const trailing = decodeXmlEntities(input.slice(pos));
        if (trailing.trim()) stack[stack.length - 1]!.text += trailing;
      }
      break;
    }

    if (lt > pos && stack.length > 0) {
      const rawText = input.slice(pos, lt);
      if (rawText.length > 0) {
        stack[stack.length - 1]!.text += decodeXmlEntities(rawText);
      }
    }

    pos = lt;

    // Processing instruction <?xml ... ?>
    if (input.startsWith("<?", pos)) {
      const end = input.indexOf("?>", pos + 2);
      if (end === -1) throw new Error("Unterminated XML processing instruction");
      pos = end + 2;
      continue;
    }

    // Comment <!-- ... -->
    if (input.startsWith("<!--", pos)) {
      const end = input.indexOf("-->", pos + 4);
      if (end === -1) throw new Error("Unterminated XML comment");
      pos = end + 3;
      continue;
    }

    // CDATA <![CDATA[ ... ]]>
    if (input.startsWith("<![CDATA[", pos)) {
      const end = input.indexOf("]]>", pos + 9);
      if (end === -1) throw new Error("Unterminated XML CDATA section");
      if (stack.length > 0) {
        stack[stack.length - 1]!.text += input.slice(pos + 9, end);
      }
      pos = end + 3;
      continue;
    }

    // DOCTYPE <!DOCTYPE ...>
    if (input.startsWith("<!", pos)) {
      let depth = 0;
      pos += 2;
      while (pos < len) {
        const ch = input[pos]!;
        if (ch === "[") depth++;
        else if (ch === "]") depth = Math.max(0, depth - 1);
        else if (ch === ">" && depth === 0) {
          pos++;
          break;
        }
        pos++;
      }
      continue;
    }

    // Closing tag </tag>
    if (input.startsWith("</", pos)) {
      pos += 2;
      const gt = input.indexOf(">", pos);
      if (gt === -1) throw new Error("Unterminated XML closing tag");
      const closeTag = input.slice(pos, gt).trim();
      pos = gt + 1;

      const top = stack.pop();
      if (!top) {
        throw new Error(`Unexpected closing tag </${closeTag}>`);
      }
      if (top.tag !== closeTag) {
        throw new Error(`Mismatched XML closing tag: expected </${top.tag}>, got </${closeTag}>`);
      }
      // Trim whitespace-only text on parent container nodes that have child elements
      if (top.children.length > 0 && !top.text.trim()) {
        top.text = "";
      }
      continue;
    }

    // Opening tag <tag ...> or <tag .../>
    pos++; // skip '<'
    const tagStart = pos;
    while (pos < len && !/[\s/>]/.test(input[pos]!)) pos++;
    const tag = input.slice(tagStart, pos);
    if (!tag) {
      throw new Error(`Invalid XML tag at offset ${pos}`);
    }

    const attrs = parseAttributes();
    skipWhitespace();

    let selfClosing = false;
    if (input[pos] === "/") {
      selfClosing = true;
      pos++;
    }
    if (input[pos] !== ">") {
      throw new Error(`Expected '>' in XML tag <${tag}> at offset ${pos}`);
    }
    pos++;

    const elem: XmlElement = { tag, attrs, children: [], text: "" };
    if (stack.length > 0) {
      stack[stack.length - 1]!.children.push(elem);
    } else if (!root) {
      root = elem;
    }

    if (!selfClosing) {
      stack.push(elem);
    }
  }

  if (stack.length > 0) {
    throw new Error(`Unclosed XML tag <${stack[stack.length - 1]!.tag}>`);
  }
  if (!root) {
    throw new Error("Empty XML document");
  }
  return root;
}

export function el(
  tag: string,
  attrs: Record<string, string | number | boolean | undefined> = {},
  childrenOrText?: XmlElement[] | string
): XmlElement {
  const cleanAttrs: Record<string, string> = {};
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined) cleanAttrs[k] = String(v);
  }
  if (typeof childrenOrText === "string") {
    return { tag, attrs: cleanAttrs, children: [], text: childrenOrText };
  }
  return { tag, attrs: cleanAttrs, children: childrenOrText ?? [], text: "" };
}

export function findChild(parent: XmlElement | undefined, tag: string): XmlElement | undefined {
  return parent?.children.find((c) => c.tag === tag);
}

export function findChildren(parent: XmlElement | undefined, tag: string): XmlElement[] {
  return parent ? parent.children.filter((c) => c.tag === tag) : [];
}

export function childText(parent: XmlElement | undefined, tag: string): string | undefined {
  const child = findChild(parent, tag);
  return child ? child.text.trim() : undefined;
}

/** Serialize an `XmlElement` tree into a cleanly indented XML string. */
export function serializeXml(
  root: XmlElement,
  opts?: { declaration?: boolean; doctype?: string; indent?: string }
): string {
  const indentUnit = opts?.indent ?? "  ";
  const lines: string[] = [];

  if (opts?.declaration !== false) {
    lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  }
  if (opts?.doctype) {
    lines.push(`<!DOCTYPE ${opts.doctype}>`);
  }

  function render(node: XmlElement, depth: number): void {
    const pad = indentUnit.repeat(depth);
    const attrStr = Object.entries(node.attrs)
      .map(([k, v]) => ` ${k}="${escapeXmlAttr(v)}"`)
      .join("");

    if (node.children.length === 0 && node.text.length === 0) {
      lines.push(`${pad}<${node.tag}${attrStr}/>`);
      return;
    }

    if (node.children.length === 0) {
      lines.push(`${pad}<${node.tag}${attrStr}>${escapeXmlText(node.text)}</${node.tag}>`);
      return;
    }

    lines.push(`${pad}<${node.tag}${attrStr}>`);
    if (node.text.trim().length > 0) {
      lines.push(`${pad}${indentUnit}${escapeXmlText(node.text)}`);
    }
    for (const child of node.children) {
      render(child, depth + 1);
    }
    lines.push(`${pad}</${node.tag}>`);
  }

  render(root, 0);
  return `${lines.join("\n")}\n`;
}
