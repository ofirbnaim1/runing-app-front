import assert from 'node:assert/strict';
import test from 'node:test';
import { repairBase64Blob } from './binaryBlob.ts';

const pdfBytes = new TextEncoder().encode('%PDF-1.4\n%binary\n');

test('a PDF that arrived as base64 text is decoded back to its bytes', async () => {
  const asText = new Blob([Buffer.from(pdfBytes).toString('base64')], { type: 'application/pdf' });
  const repaired = await repairBase64Blob(asText);
  assert.equal(repaired.type, 'application/pdf');
  assert.deepEqual(new Uint8Array(await repaired.arrayBuffer()), pdfBytes);
});

test('a real binary file is returned unchanged', async () => {
  const real = new Blob([pdfBytes], { type: 'application/pdf' });
  assert.equal(await repairBase64Blob(real), real);
});
