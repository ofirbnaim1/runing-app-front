import assert from 'node:assert/strict';
import test from 'node:test';
import { toPlainText } from './plainText.ts';

test('drops the inline HTML the comparison insights carry', () => {
  assert.equal(
    toPlainText('<span class="font-semibold text-white">Easy Run</span> has the fastest average pace at 05:02.'),
    'Easy Run has the fastest average pace at 05:02.',
  );
  assert.equal(toPlainText('Line one<br/>line two'), 'Line oneline two');
  assert.equal(toPlainText('<b>Tempo</b> <em>and</em> <a href="x">intervals</a>'), 'Tempo and intervals');
});

test('decodes the basic named and numeric entities', () => {
  assert.equal(toPlainText('Tom &amp; Jerry &lt;3 &quot;fast&quot; &apos;easy&apos;'), 'Tom & Jerry <3 "fast" \'easy\'');
  assert.equal(toPlainText('5&#58;02 &#x2014; done'), '5:02 — done');
  assert.equal(toPlainText('a&nbsp;b'), 'a b');
});

test('decodes once and keeps unknown or invalid entities as written', () => {
  assert.equal(toPlainText('&amp;lt;b&amp;gt;'), '&lt;b&gt;');
  assert.equal(toPlainText('&copy; &#0; &#xD800;'), '&copy; &#0; &#xD800;');
});

test('encoded tags stay visible as text instead of being stripped', () => {
  assert.equal(toPlainText('&lt;span&gt;Easy&lt;/span&gt;'), '<span>Easy</span>');
});

test('keeps a "<" that is not a tag and tidies whitespace', () => {
  assert.equal(toPlainText('Run <3 tempo'), 'Run <3 tempo');
  assert.equal(toPlainText('  pace\n\t< 5:00  '), 'pace < 5:00');
});

test('empty input gives an empty string', () => {
  assert.equal(toPlainText(null), '');
  assert.equal(toPlainText(undefined), '');
  assert.equal(toPlainText(''), '');
  assert.equal(toPlainText('<span></span>'), '');
});
