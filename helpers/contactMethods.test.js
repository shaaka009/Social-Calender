const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

async function load() {
  return import("./contactMethods.js");
}

describe("social handles", () => {
  it("shows one @ on handles and leaves email, phone, and URLs alone", async () => {
    const { displayContactValue, handleFieldValue, showsHandlePrefix } = await load();

    assert.equal(displayContactValue("Instagram", "bob"), "@bob");
    assert.equal(displayContactValue("Twitter", "@bob"), "@bob");
    assert.equal(displayContactValue("Snapchat", "@@snap"), "@snap");
    assert.equal(displayContactValue("TikTok", "dancer"), "@dancer");
    assert.equal(displayContactValue("Telegram", "hello"), "@hello");
    assert.equal(displayContactValue("Email", "a@b.com"), "a@b.com");
    assert.equal(displayContactValue("Phone", "5551234567"), "5551234567");
    assert.equal(displayContactValue("LinkedIn", "ada"), "ada");
    assert.equal(displayContactValue("Instagram", "https://instagram.com/bob"), "https://instagram.com/bob");
    assert.equal(displayContactValue("Telegram", "+1 555 123 4567"), "+1 555 123 4567");

    assert.equal(handleFieldValue("Instagram", "@bob"), "bob");
    assert.equal(handleFieldValue("X", "@@bob"), "bob");
    assert.equal(handleFieldValue("Email", "a@b.com"), "a@b.com");
    assert.equal(showsHandlePrefix("Instagram", ""), true);
    assert.equal(showsHandlePrefix("Email", "a@b.com"), false);
    assert.equal(showsHandlePrefix("Instagram", "instagram.com/bob"), false);
  });
});
