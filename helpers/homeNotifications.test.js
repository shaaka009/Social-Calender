const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

async function load() {
  return import('./homeNotifications.js');
}

describe('home notification host name', () => {
  it('uses the event host name the same way event cards do', async () => {
    const { notificationHostName } = await load();
    const events = [{ id: 9, host: { id: 2, first_name: 'Maya', last_name: 'Chen' } }];
    assert.equal(
      notificationHostName({ type: 'UPCOMING_EVENT', event: 9 }, events),
      'Maya',
    );
    assert.equal(
      notificationHostName({ type: 'UPCOMING_EVENT', event: 9 }, [{ id: 9, host: { last_name: 'Chen' } }]),
      'Chen',
    );
    assert.equal(notificationHostName({ type: 'NO_CONTACT', person: { first_name: 'Maya' } }, events), null);
  });

  it('falls back to the invite sender when the event is not on the dashboard yet', async () => {
    const { notificationHostName } = await load();
    assert.equal(
      notificationHostName({ type: 'EVENT_INVITE', event: 3, person: { first_name: 'Maya' } }, []),
      'Maya',
    );
  });
});

describe('home notification sort', () => {
  it('puts the soonest upcoming event first, then past events, then other reminders', async () => {
    const { sortHomeNotifications } = await load();
    const later = { id: 1, type: 'UPCOMING_EVENT', event: 20, date: '2027-01-10' };
    const sooner = { id: 2, type: 'EVENT_INVITE', event: 10, date: '2027-01-02' };
    const yesterday = { id: 3, type: 'UPCOMING_EVENT', event: 30, date: '2026-12-30' };
    const lastWeek = { id: 4, type: 'EVENT_INVITE', event: 40, date: '2026-12-20' };
    const noContact = { id: 5, type: 'NO_CONTACT', date: '2026-01-01' };
    const birthday = { id: 6, type: 'BIRTHDAY', date: '2026-12-31' };
    const events = [
      { id: 10, start_date: '2027-01-02' },
      { id: 20, start_date: '2027-01-10' },
      { id: 30, start_date: '2026-12-30' },
      { id: 40, start_date: '2026-12-20' },
    ];

    const sorted = sortHomeNotifications(
      [later, noContact, yesterday, birthday, sooner, lastWeek],
      events,
      '2026-12-31',
    );

    assert.deepEqual(sorted.map((item) => item.id), [2, 1, 3, 4, 5, 6]);
  });

  it('keeps the server order when two events share a date', async () => {
    const { sortHomeNotifications } = await load();
    const first = { id: 1, type: 'EVENT_INVITE', event: 1, date: '2027-01-04' };
    const second = { id: 2, type: 'UPCOMING_EVENT', event: 2, date: '2027-01-04' };
    const sorted = sortHomeNotifications(
      [first, second],
      [{ id: 1, start_date: '2027-01-04' }, { id: 2, start_date: '2027-01-04' }],
      '2026-12-31',
    );
    assert.deepEqual(sorted.map((item) => item.id), [1, 2]);
  });
});
