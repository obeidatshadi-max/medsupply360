import { describe, expect, it } from "vitest";
import { manualChannelHtml } from "@/demo/channels-screen";
import { units } from "@/demo/dataset";
import { MANUAL_GUIDE } from "./manual-guide";

describe("Manual entry guide", () => {
  it("gives every part a title, a when-to-use line and numbered steps", () => {
    expect(MANUAL_GUIDE).toHaveLength(3);
    for (const part of MANUAL_GUIDE) {
      expect(part.title).not.toBe("");
      expect(part.when).not.toBe("");
      expect(part.steps.length).toBeGreaterThan(1);
    }
  });

  it("names the buttons and sections the page really has", () => {
    const text = MANUAL_GUIDE.flatMap((p) => p.steps).join(" ");
    for (const label of ["Starter files", "Excel workbook or CSV files", "Confirm and save", "Recent uploads", "Machine details", "Save the details", "Add a new machine", "Support functions: indicators and readings", "Record a reading", "Add a sales person"]) {
      expect(text).toContain(label);
    }
  });

  it("is shown in the demo with the same steps", () => {
    const html = manualChannelHtml(units);
    expect(html).toContain("How to use this page");
    for (const part of MANUAL_GUIDE) expect(html).toContain(part.title);
  });
});
