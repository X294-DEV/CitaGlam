require('ts-node/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { streamStoredFile } = require('../src/receipts/stored-files');

test('#26: un comprobante antiguo no reconocido se descarga como archivo genérico', () => {
  const directory = mkdtempSync(join(tmpdir(), 'cgbg-legacy-receipt-'));
  const legacyFile = join(directory, 'legacy-proof.bin');
  const contents = Buffer.from('formato-antiguo-no-previsualizable');
  writeFileSync(legacyFile, contents);

  try {
    const stream = streamStoredFile(legacyFile, 'comprobante-antiguo');
    const headers = stream.getHeaders();

    assert.equal(headers.type, 'application/octet-stream');
    assert.equal(headers.disposition, 'attachment; filename="comprobante-antiguo"');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
