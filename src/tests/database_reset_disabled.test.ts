import { describe, it } from 'node:test';
import assert from 'node:assert';
import { POST } from '../app/api/database/reset/route';
import { SimulationStore } from '../services/simulation';

describe('Database Reset Security & Passcode Engine', () => {
  it('rejects database reset call with missing body or empty passcode with HTTP 403 Forbidden', async () => {
    const emptyRequest = new Request('http://localhost/api/database/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    const response = await POST(emptyRequest);
    assert.strictEqual(response.status, 403, 'Should respond with 403 Forbidden');

    const data = await response.json();
    assert.strictEqual(data.success, false, 'Should return success=false');
    assert.ok(
      typeof data.error === 'string' && data.error.includes('كلمة مرور'),
      'Should include explicit Arabic error message requiring reset passcode'
    );
  });

  it('rejects database reset call with an incorrect passcode with HTTP 403 Forbidden', async () => {
    const fakeRequest = new Request('http://localhost/api/database/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'wrong-passcode-9999' })
    });

    const response = await POST(fakeRequest);
    assert.strictEqual(response.status, 403, 'Should respond with 403 Forbidden for invalid passcode');

    const data = await response.json();
    assert.strictEqual(data.success, false);
    assert.ok(
      typeof data.error === 'string' && data.error.includes('غير صحيحة'),
      'Should state that the passcode is incorrect'
    );
  });

  it('SimulationStore initializes resetPasscode with default 2026', () => {
    const store = new SimulationStore();
    assert.strictEqual(store.resetPasscode, '2026');
  });

  it('SimulationStore allows updating resetPasscode with validation', () => {
    const store = new SimulationStore();

    // Reject short passcode
    const invalidRes = store.setResetPasscode('12');
    assert.strictEqual(invalidRes.success, false);
    assert.strictEqual(store.resetPasscode, '2026');

    // Accept valid passcode
    const validRes = store.setResetPasscode('aman9988');
    assert.strictEqual(validRes.success, true);
    assert.strictEqual(store.resetPasscode, 'aman9988');
  });
});
