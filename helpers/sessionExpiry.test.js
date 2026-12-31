const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

// The helper is ESM; load it the same way the app does.
async function load() {
  return import('./sessionExpiry.js');
}

describe('session expiry', () => {
  it('ends the session when refresh is rejected', async () => {
    const { shouldEndSession } = await load();
    assert.equal(shouldEndSession({ status: 401, refreshToken: 'still-here' }), true);
    assert.equal(shouldEndSession({ status: 400, refreshToken: 'still-here' }), true);
  });

  it('ends the session when the refresh token is already gone', async () => {
    const { shouldEndSession } = await load();
    assert.equal(shouldEndSession({ status: 200, refreshToken: null }), true);
  });

  it('keeps the session when refresh failed for a temporary server error', async () => {
    const { shouldEndSession } = await load();
    assert.equal(shouldEndSession({ status: 503, refreshToken: 'still-here' }), false);
    assert.equal(shouldEndSession({ status: 429, refreshToken: 'still-here' }), false);
  });
});
