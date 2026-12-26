import { describe, expect, it } from "vitest";
import { childText, el, findChild, parseXml, serializeXml } from "../src/core/xml.js";

describe("Pure-TS XML parser & serializer", () => {
  it("parses declarations, DOCTYPE, comments, CDATA, entities, and attributes accurately", () => {
    const raw = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<!-- Sample comment -->
<fcpxml version='1.10'>
  <resources>
    <format id="r1" width="1920" height="1080"/>
  </resources>
  <note><![CDATA[A < B & C > D]]></note>
  <title name="Rock &amp; Roll &quot;Live&quot;">Hello &#x2605; World &amp; Crew</title>
</fcpxml>`;

    const root = parseXml(raw);
    expect(root.tag).toBe("fcpxml");
    expect(root.attrs.version).toBe("1.10");
    expect(findChild(findChild(root, "resources"), "format")?.attrs.width).toBe("1920");
    expect(childText(root, "note")).toBe("A < B & C > D");
    expect(findChild(root, "title")?.attrs.name).toBe('Rock & Roll "Live"');
    expect(childText(root, "title")).toBe("Hello ★ World & Crew");
  });

  it("round-trips serialized XML trees cleanly", () => {
    const tree = el("xmeml", { version: "4" }, [
      el("sequence", { id: "seq-1" }, [
        el("name", {}, 'Promo <2026> & "Cut"'),
        el("empty", { flag: "1" }),
      ]),
    ]);
    const xml = serializeXml(tree, { declaration: true, doctype: "xmeml" });
    expect(xml).toContain("<!DOCTYPE xmeml>");
    const reparsed = parseXml(xml);
    expect(childText(findChild(reparsed, "sequence"), "name")).toBe('Promo <2026> & "Cut"');
    expect(findChild(findChild(reparsed, "sequence"), "empty")?.attrs.flag).toBe("1");
  });

  it("rejects mismatched closing tags", () => {
    expect(() => parseXml("<a><b></a></b>")).toThrow(/Mismatched XML closing tag/);
  });
});
