const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

async function load() {
  return import("./contactFilters.js");
}

const today = new Date(2027, 0, 1);

const contact = (target = {}) => ({
  status: "accepted",
  nickname: "",
  tags: [],
  target: {
    first_name: "Ada",
    last_name: "Lovelace",
    is_app_user: true,
    birthday: "1990-06-15",
    location: "Austin, Texas, United States",
    ...target,
  },
});

describe("contact filter matching", () => {
  it("combines manual, age, and city filters and drops missing year or city", async () => {
    const { contactMatchesFilters, ageFromBirthday } = await load();

    assert.equal(ageFromBirthday("1990-06-15", today), 36);
    assert.equal(ageFromBirthday("0000-06-15", today), null);
    assert.equal(ageFromBirthday(null, today), null);

    const appUser = contact();
    const manual = contact({
      first_name: "Manny",
      last_name: "Cole",
      is_app_user: false,
      birthday: "2000-01-02",
      location: "Denver, Colorado, United States",
    });
    const noYear = contact({ birthday: "0000-06-15" });
    const noCity = contact({ location: "" });

    assert.equal(contactMatchesFilters(appUser, { today }), true);
    assert.equal(contactMatchesFilters(appUser, { manualOnly: true, today }), false);
    assert.equal(contactMatchesFilters(manual, { manualOnly: true, today }), true);

    assert.equal(contactMatchesFilters(appUser, { ageMin: "30", ageMax: "40", today }), true);
    assert.equal(contactMatchesFilters(appUser, { ageMin: "40", today }), false);
    assert.equal(contactMatchesFilters(noYear, { ageMin: "18", today }), false);

    assert.equal(contactMatchesFilters(appUser, { location: "austin", today }), true);
    assert.equal(contactMatchesFilters(manual, { location: "austin", today }), false);
    assert.equal(contactMatchesFilters(noCity, { location: "austin", today }), false);

    assert.equal(
      contactMatchesFilters(manual, {
        manualOnly: true,
        ageMin: "20",
        ageMax: "30",
        location: "denver",
        today,
      }),
      true
    );
    assert.equal(
      contactMatchesFilters(manual, {
        manualOnly: true,
        ageMin: "20",
        location: "austin",
        today,
      }),
      false
    );

    assert.equal(contactMatchesFilters(appUser, { region: "texas", today }), true);
    assert.equal(contactMatchesFilters(appUser, { country: "united states", today }), true);
    assert.equal(contactMatchesFilters(manual, { region: "texas", today }), false);
    assert.equal(contactMatchesFilters(noCity, { region: "texas", today }), false);
    assert.equal(contactMatchesFilters(contact({ location: "Denver" }), { country: "united states", today }), false);

    const withOrg = { ...manual, effective_organization: "Studio" };
    assert.equal(contactMatchesFilters(withOrg, { organization: "studio", today }), true);
    assert.equal(contactMatchesFilters(manual, { organization: "studio", today }), false);
  });
});
