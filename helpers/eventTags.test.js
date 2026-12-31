const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

async function load() {
  return import("./eventTags.js");
}

describe("suggested event tag", () => {
  it("uses a shared tag, the most common tag, or none", async () => {
    const { suggestedEventTag } = await load();
    assert.deepEqual(suggestedEventTag([["Fam"], ["Fam", "College"]]), { name: "Fam", reason: "shared" });
    assert.deepEqual(suggestedEventTag([["Fam"], ["College"], ["Fam"]]), { name: "Fam", reason: "most" });
    assert.deepEqual(suggestedEventTag([["College"], ["Fam"]]), { name: "College", reason: "most" });
    assert.equal(suggestedEventTag([[], []]), null);
    assert.equal(suggestedEventTag([]), null);
  });
});
