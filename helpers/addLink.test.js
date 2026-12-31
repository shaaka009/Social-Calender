const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

async function load() {
  return import("./addLink.js");
}

describe("add contact link", () => {
  it("builds a link from a person id and rejects anything else", async () => {
    const { addContactUrl, parseAddPersonId } = await load();
    assert.equal(addContactUrl(42), "https://join-social.com/add/42");
    assert.equal(parseAddPersonId("42"), "42");
    assert.equal(addContactUrl("Ada Lovelace"), null);
    assert.equal(parseAddPersonId("0"), null);
    assert.equal(parseAddPersonId("../1"), null);
  });

  it("keeps the link until sign-in finishes", async () => {
    const { rememberAddLink, takeAddLink } = await load();
    rememberAddLink("42");
    assert.equal(takeAddLink(), "42");
    assert.equal(takeAddLink(), null);
  });
});
