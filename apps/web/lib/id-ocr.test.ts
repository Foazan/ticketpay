// The NIK vote across several reads of the same card: `pnpm --filter @ticketpay/web test:unit`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { vote } from './id-ocr';

const NIK = '3573014101010001';

test('two identical reads win over a third', () => {
  assert.equal(vote([NIK, '9573014101010001', NIK]), NIK);
});

test('three different reads: digit-by-digit majority', () => {
  // Each read has one different digit wrong (3→9, 4→1, last 1→7).
  assert.equal(vote(['9573014101010001', '3573011101010001', '3573014101010007']), NIK);
});

test('one read only, or none', () => {
  assert.equal(vote([null, NIK, null]), NIK);
  assert.equal(vote([null, null]), null);
});
