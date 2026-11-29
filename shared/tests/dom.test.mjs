import assert from 'node:assert/strict';
import test from 'node:test';
import { escapeHtml } from '../dom.js';

test('escapeHtml makes markup, entities and both quote marks inert', () => {
  assert.equal(escapeHtml(`<img src=x onerror="alert('x')"> & &amp;`),
    '&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt; &amp; &amp;amp;');
  assert.equal(escapeHtml(42), '42');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml('plain text'), 'plain text');
});
