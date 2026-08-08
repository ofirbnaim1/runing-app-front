import assert from 'node:assert/strict';
import test from 'node:test';
import { createAsyncActionGate } from './asyncActionGate.ts';

test('async action gate allows only one overlapping create action', async () => {
  const gate = createAsyncActionGate();
  let callCount = 0;
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });

  const action = async () => {
    callCount += 1;
    await pending;
    return 'created';
  };

  const first = gate.run(action);
  const second = gate.run(action);

  assert.equal(callCount, 1);
  assert.equal(await second, undefined);

  release();

  assert.equal(await first, 'created');
  assert.equal(callCount, 1);
  assert.equal(gate.isRunning, false);
});

test('async action gate unlocks after a failed action', async () => {
  const gate = createAsyncActionGate();
  let callCount = 0;

  await assert.rejects(
    () => gate.run(async () => {
      callCount += 1;
      throw new Error('request failed');
    }),
    /request failed/,
  );

  assert.equal(gate.isRunning, false);

  const result = await gate.run(async () => {
    callCount += 1;
    return 'created-after-retry';
  });

  assert.equal(result, 'created-after-retry');
  assert.equal(callCount, 2);
});
