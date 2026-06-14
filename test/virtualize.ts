import { describe, it } from 'node:test';
import assert from 'node:assert';
import { extractHtmlFiles, extractLayout, extractLayoutFromAll } from '../lib/virtualize.js';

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

const SIMPLE_HTML = `<!DOCTYPE html>
<html><head><style>body { margin: 0; } h1 { margin: 10px 0; } p { margin: 8px 0; }</style></head>
<body>
  <div id="spec-container">
    <section id="sec-intro"><h1>Intro</h1><p>Hello</p></section>
  </div>
</body></html>`;

const NO_CONTAINER_HTML = `<!DOCTYPE html>
<html><body><div id="other">no spec-container here</div></body></html>`;

describe('extractLayout', () => {
  it('extracts geometry for all elements in spec-container', async () => {
    const layout = await extractLayout(SIMPLE_HTML);
    assert(layout.length > 0, 'should extract at least one element');

    const container = layout.find(el => el.id === 'spec-container');
    assert(container, 'should include spec-container itself');
    assert.strictEqual(container.tagName, 'div');
    assert(container.width > 0, 'container should have nonzero width');
    assert(container.height > 0, 'container should have nonzero height');

    const tags = layout.map(el => el.tagName);
    assert(tags.includes('section'), 'should include section');
    assert(tags.includes('h1'), 'should include h1');
    assert(tags.includes('p'), 'should include p');
  });

  it('returns valid numeric geometry for every element', async () => {
    const layout = await extractLayout(SIMPLE_HTML);
    for (const el of layout) {
      assert(typeof el.x === 'number' && !Number.isNaN(el.x), `${el.tagName} x is a number`);
      assert(typeof el.y === 'number' && !Number.isNaN(el.y), `${el.tagName} y is a number`);
      assert(el.width >= 0, `${el.tagName} width is non-negative`);
      assert(el.height >= 0, `${el.tagName} height is non-negative`);
    }
  });

  it('returns empty array when no spec-container exists', async () => {
    const layout = await extractLayout(NO_CONTAINER_HTML);
    assert.strictEqual(layout.length, 0);
  });

  it('accepts Buffer input', async () => {
    const layout = await extractLayout(Buffer.from(SIMPLE_HTML));
    assert(layout.length > 0, 'should extract elements from Buffer input');
  });

  it('children are positioned below their preceding siblings', async () => {
    const layout = await extractLayout(SIMPLE_HTML);
    const h1 = layout.find(el => el.tagName === 'h1');
    const p = layout.find(el => el.tagName === 'p');
    assert(h1 && p, 'should find both h1 and p');
    assert(p.y >= h1.y + h1.height, 'p should be positioned at or below the bottom of h1');
  });
});

describe('extractLayoutFromAll', () => {
  it('extracts layout for each HTML file', async () => {
    const htmlFiles: [string, string | Buffer][] = [
      ['a.html', SIMPLE_HTML],
      ['b.html', NO_CONTAINER_HTML],
    ];
    const result = await extractLayoutFromAll(htmlFiles);
    assert.strictEqual(result.size, 2);
    assert((result.get('a.html')!).length > 0, 'a.html should have layout entries');
    assert.strictEqual((result.get('b.html')!).length, 0, 'b.html should have no layout entries');
  });

  it('returns empty map for empty input', async () => {
    const result = await extractLayoutFromAll([]);
    assert.strictEqual(result.size, 0);
  });
});
