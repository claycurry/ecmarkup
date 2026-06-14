import { describe, it } from 'node:test';
import assert from 'node:assert';
import { extractHtmlFiles } from '../lib/virtualize.js';

describe('extractHtmlFiles', () => {
  it('extracts only .html entries', () => {
    const files = new Map<string | null, string | Buffer>([
      ['docs/index.html', '<html>main</html>'],
      ['docs/multipage/intro.html', '<html>intro</html>'],
      ['docs/assets/ecmarkup.js', 'console.log("js")'],
      ['docs/assets/ecmarkup.css', 'body {}'],
    ]);
    const result = extractHtmlFiles(files);
    assert.strictEqual(result.length, 2);
    assert.deepStrictEqual(result.map(([name]) => name), [
      'docs/index.html',
      'docs/multipage/intro.html',
    ]);
  });

  it('excludes null keys (stdout output)', () => {
    const files = new Map<string | null, string | Buffer>([
      [null, '<html>stdout</html>'],
      ['out.html', '<html>file</html>'],
    ]);
    const result = extractHtmlFiles(files);
    assert.strictEqual(result.length, 1);
    assert.strictEqual(result[0][0], 'out.html');
  });

  it('returns empty array when no HTML files exist', () => {
    const files = new Map<string | null, string | Buffer>([
      ['script.js', 'var x = 1;'],
      ['style.css', 'body {}'],
    ]);
    const result = extractHtmlFiles(files);
    assert.strictEqual(result.length, 0);
  });

  it('returns empty array for an empty map', () => {
    const files = new Map<string | null, string | Buffer>();
    const result = extractHtmlFiles(files);
    assert.strictEqual(result.length, 0);
  });

  it('preserves Buffer content', () => {
    const buf = Buffer.from('<html>buffered</html>');
    const files = new Map<string | null, string | Buffer>([
      ['page.html', buf],
    ]);
    const result = extractHtmlFiles(files);
    assert.strictEqual(result.length, 1);
    assert.strictEqual(result[0][1], buf);
  });
});
