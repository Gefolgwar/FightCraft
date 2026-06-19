import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../../..");

function readWorkspaceFile(path) {
  return readFileSync(resolve(root, path), "utf8");
}

describe("map UI action delegation", () => {
  it("uses delegated POI shop and castle actions instead of inline handlers or globals", () => {
    const source = readWorkspaceFile("www/map/poi-render.js");

    expect(source).not.toMatch(/on(?:click|mousedown|mouseup|mouseleave|touchstart|touchend)=/);
    expect(source).not.toMatch(
      /window\.(?:showItemPreview|hideItemPreview|buyItem|showCastleDialog|showShopMenu|showVaultDialog|startCombat)\b/,
    );
    expect(source).toContain('data-action="attack-castle"');
    expect(source).toContain('data-action="buy-shop-item"');
    expect(source).toContain('data-action="close-poi-dialog"');
    expect(source).toContain("data-item-preview-id");
  });

  it("uses delegated citadel actions instead of onclick handlers or window.openStorage", () => {
    const source = readWorkspaceFile("www/map/kingdom.js");

    expect(source).not.toMatch(/\.onclick\s*=/);
    expect(source).not.toMatch(/window\.openStorage\b/);
    expect(source).toContain('dataset.action = "citadel-tax-management"');
    expect(source).toContain('dataset.action = "challenge-throne"');
    expect(source).toContain('dataset.action = "claim-throne"');
    expect(source).toContain('dataset.action = "open-storage"');
  });
});