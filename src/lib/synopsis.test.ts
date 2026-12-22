/** @vitest-environment happy-dom */
import { expect, it } from 'vitest';
import { synopsisText } from './synopsis';

it('keeps the words and line breaks, drops the markup', () => {
  expect(synopsisText('A <i>boy</i> &amp; his dog.<br>\n<br>\n(Source: MAL)')).toBe(
    'A boy & his dog.\n\n(Source: MAL)',
  );
  expect(synopsisText('Hi<img src=x onerror="alert(1)">')).toBe('Hi');
});
