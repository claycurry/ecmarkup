import { describe, it } from 'node:test';
import assert from 'node:assert';
import { extractHtmlFiles, extractLayout, extractLayoutFromAll, layoutScriptPath, generateLayoutScript, injectLayoutScriptTag, injectLayoutsIntoFiles } from '../lib/virtualize.js';
import type { ElementLayout } from '../lib/virtualize.js';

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

  it('builds parent/children tree structure', async () => {
    const layout = await extractLayout(SIMPLE_HTML);
    const container = layout.find(el => el.id === 'spec-container')!;
    assert.strictEqual(container.parent, null, 'root should have null parent');
    assert.strictEqual(container.index, 0, 'root should be index 0');
    assert(container.children.length > 0, 'root should have children');

    const section = layout.find(el => el.id === 'sec-intro')!;
    assert.strictEqual(section.parent, container.index, 'section parent should be container');
    assert(container.children.includes(section.index), 'container children should include section');

    const h1 = layout.find(el => el.tagName === 'h1')!;
    assert.strictEqual(h1.parent, section.index, 'h1 parent should be section');
    assert(section.children.includes(h1.index), 'section children should include h1');

    for (const el of layout) {
      assert(typeof el.index === 'number', `${el.tagName} should have numeric index`);
      if (el.parent !== null) {
        const parentEl = layout[el.parent];
        assert(parentEl.children.includes(el.index), `parent of ${el.tagName} should list it as child`);
      }
    }
  });

  it('includes xpath for every element', async () => {
    const layout = await extractLayout(SIMPLE_HTML);
    for (const el of layout) {
      assert(typeof el.xpath === 'string' && el.xpath.length > 0, `${el.tagName} should have an xpath`);
      assert(el.xpath.startsWith('/html'), `xpath should start with /html, got ${el.xpath}`);
    }
    const container = layout.find(el => el.id === 'spec-container');
    assert(container, 'should find spec-container');
    assert(container.xpath.includes('div'), 'container xpath should include div');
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

const SAMPLE_LAYOUT: ElementLayout[] = [
  { index: 0, parent: null, children: [1], xpath: '/html/body/div[5]', tagName: 'div', id: 'spec-container', x: 0, y: 10, width: 800, height: 65 },
  { index: 1, parent: 0, children: [2], xpath: '/html/body/div[5]/section', tagName: 'section', id: 'sec-intro', x: 0, y: 10, width: 800, height: 65 },
  { index: 2, parent: 1, children: [], xpath: '/html/body/div[5]/section/h1', tagName: 'h1', id: '', x: 0, y: 10, width: 800, height: 37 },
];

describe('layoutScriptPath', () => {
  it('maps root HTML to virtual/ subdirectory', () => {
    assert.strictEqual(layoutScriptPath('docs/index.html', 'docs'), 'docs/virtual/index.js');
  });

  it('maps nested HTML preserving subdirectory structure', () => {
    assert.strictEqual(layoutScriptPath('docs/multipage/intro.html', 'docs'), 'docs/virtual/multipage/intro.js');
  });
});

describe('generateLayoutScript', () => {
  it('produces a script assigning window.__SPEC_LAYOUT__', () => {
    const script = generateLayoutScript(SAMPLE_LAYOUT);
    assert(script.includes('window.__SPEC_LAYOUT__'), 'should assign the global');
    assert(script.startsWith("'use strict';"), 'should start with use strict');
  });

  it('round-trips the layout data', () => {
    const script = generateLayoutScript(SAMPLE_LAYOUT);
    const match = script.match(/window\.__SPEC_LAYOUT__ = (.+);/);
    assert(match, 'should contain assignment');
    const parsed = JSON.parse(match![1]);
    assert.deepStrictEqual(parsed, SAMPLE_LAYOUT);
  });

  it('handles special characters in element ids', () => {
    const layout: ElementLayout[] = [
      { index: 0, parent: null, children: [], xpath: '/html/body/div', tagName: 'div', id: 'sec-"quotes"', x: 0, y: 0, width: 100, height: 50 },
    ];
    const script = generateLayoutScript(layout);
    const match = script.match(/window\.__SPEC_LAYOUT__ = (.+);/);
    assert(match, 'should contain assignment');
    const parsed = JSON.parse(match![1]);
    assert.strictEqual(parsed[0].id, 'sec-"quotes"');
  });
});

describe('injectLayoutScriptTag', () => {
  it('injects an async script tag before </body>', () => {
    const html = '<html><body><p>hello</p></body></html>';
    const result = injectLayoutScriptTag(html, 'virtual/index.js');
    assert(result.includes('<script async src="virtual/index.js"></script>'), 'should contain async script tag');
    assert(result.indexOf('virtual/index.js') < result.indexOf('</body>'), 'script should appear before </body>');
  });

  it('appends script tag if no </body> exists', () => {
    const html = '<html><p>no body</p></html>';
    const result = injectLayoutScriptTag(html, 'virtual/index.js');
    assert(result.endsWith('</script>'), 'tag appended at end');
  });
});

describe('injectLayoutsIntoFiles', () => {
  it('creates JS file and injects async script tag into HTML', () => {
    const files = new Map<string | null, string | Buffer>([
      ['docs/index.html', '<html><body><div id="spec-container"></div></body></html>'],
      ['docs/style.css', 'body {}'],
    ]);
    const layouts = new Map([['docs/index.html', SAMPLE_LAYOUT]]);
    injectLayoutsIntoFiles(files, layouts, 'docs');

    const jsContent = files.get('docs/virtual/index.js') as string;
    assert(jsContent, 'should create virtual/index.js');
    assert(jsContent.includes('window.__SPEC_LAYOUT__'), 'JS file should assign the global');

    const html = files.get('docs/index.html') as string;
    assert(html.includes('<script async src="virtual/index.js"></script>'), 'HTML should reference the JS file');
    assert(!html.includes('window.__SPEC_LAYOUT__'), 'HTML should not contain inline layout data');

    assert.strictEqual(files.get('docs/style.css'), 'body {}', 'non-HTML files unchanged');
  });

  it('handles multipage paths correctly', () => {
    const files = new Map<string | null, string | Buffer>([
      ['docs/multipage/intro.html', '<html><body></body></html>'],
    ]);
    const layouts = new Map([['docs/multipage/intro.html', SAMPLE_LAYOUT]]);
    injectLayoutsIntoFiles(files, layouts, 'docs');

    assert(files.has('docs/virtual/multipage/intro.js'), 'should create nested JS file');
    const html = files.get('docs/multipage/intro.html') as string;
    assert(html.includes('<script async src="../virtual/multipage/intro.js"></script>'), 'script src should be relative to HTML location');
  });

  it('skips files with empty layout', () => {
    const original = '<html><body></body></html>';
    const files = new Map<string | null, string | Buffer>([['docs/page.html', original]]);
    const layouts = new Map([['docs/page.html', [] as ElementLayout[]]]);
    injectLayoutsIntoFiles(files, layouts, 'docs');
    assert.strictEqual(files.get('docs/page.html'), original, 'should not modify file');
    assert(!files.has('docs/virtual/page.js'), 'should not create JS file');
  });

  it('skips layout entries with no matching file', () => {
    const files = new Map<string | null, string | Buffer>([['docs/a.html', '<html><body></body></html>']]);
    const layouts = new Map([['docs/missing.html', SAMPLE_LAYOUT]]);
    injectLayoutsIntoFiles(files, layouts, 'docs');
    assert(!files.has('docs/virtual/missing.js'), 'should not create JS for missing HTML');
  });

  it('handles Buffer content in the files map', () => {
    const files = new Map<string | null, string | Buffer>([
      ['docs/buf.html', Buffer.from('<html><body></body></html>')],
    ]);
    const layouts = new Map([['docs/buf.html', SAMPLE_LAYOUT]]);
    injectLayoutsIntoFiles(files, layouts, 'docs');
    assert(files.has('docs/virtual/buf.js'), 'should create JS file');
    const html = files.get('docs/buf.html') as string;
    assert(html.includes('script async'), 'should inject script tag');
  });
});
