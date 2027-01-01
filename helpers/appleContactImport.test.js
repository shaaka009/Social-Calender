const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

async function load() {
  return import("./appleContactImport.js");
}

describe("apple contact import", () => {
  it("maps one contact onto the manual form fields", async () => {
    const { manualFieldsFromAppleContact } = await load();
    const fields = manualFieldsFromAppleContact({
      givenName: "Ada",
      familyName: "Lovelace",
      company: "Analytical Engines",
      emails: [{ address: "ada@example.com" }, { address: "ada@work.example" }],
      phones: [{ number: "5551234567" }, { number: "5559876543" }],
      birthday: { year: 1815, month: 12, day: 10 },
      note: "Met at a lecture",
      image: "file:///ada.jpg",
    });

    assert.equal(fields.first_name, "Ada");
    assert.equal(fields.last_name, "Lovelace");
    assert.equal(fields.organization, "Analytical Engines");
    assert.equal(fields.email, "ada@example.com");
    assert.equal(fields.phone, "5551234567");
    assert.deepEqual(fields.extra_contacts, [
      { type: "Phone", value: "5559876543" },
      { type: "Email", value: "ada@work.example" },
    ]);
    assert.equal(fields.birthday, "1815-12-10");
    assert.equal(fields.notes, "Met at a lecture");
    assert.equal(fields.image, "file:///ada.jpg");
  });

  it("warns when a saved contact already has the same email or phone", async () => {
    const { savedContactSharesEmailOrPhone } = await load();
    const saved = [{
      status: "accepted",
      target: {
        email: "Ada@Example.com",
        phone: "(555) 123-4567",
        extra_contacts: [{ type: "Email", value: "other@example.com" }],
      },
    }];

    assert.equal(savedContactSharesEmailOrPhone(saved, { email: "ada@example.com" }), true);
    assert.equal(savedContactSharesEmailOrPhone(saved, { phone: "5551234567" }), true);
    assert.equal(savedContactSharesEmailOrPhone(saved, {
      extra_contacts: [{ type: "Phone", value: "+1 555 123 4567" }],
    }), true);
    assert.equal(savedContactSharesEmailOrPhone(saved, { email: "new@example.com", phone: "5550000000" }), false);
    assert.equal(savedContactSharesEmailOrPhone(
      [{ status: "pending", target: { email: "ada@example.com" } }],
      { email: "ada@example.com" },
    ), false);
  });
});
