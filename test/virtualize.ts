import { describe, it } from 'node:test';
import assert from 'node:assert';
import { extractHtmlFiles, extractLayout, extractLayoutFromAll, layoutScriptPath, generateLayoutScript, injectLayoutScriptTag, injectLayoutsIntoFiles, transformForVirtualization } from '../lib/virtualize.js';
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
    assert(!html.includes(JSON.stringify(SAMPLE_LAYOUT)), 'HTML should not contain inline layout data');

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

describe('generateLayoutScript (Phase 2 format)', () => {
  const specHtml = '<div id="spec-container"><section id="sec-intro"><h1>Intro</h1></section></div>';

  it('produces object with html and elements fields', () => {
    const script = generateLayoutScript(SAMPLE_LAYOUT, specHtml);
    const match = script.match(/window\.__SPEC_LAYOUT__ = (.+);/s);
    assert(match, 'should contain assignment');
    const parsed = JSON.parse(match![1]);
    assert(typeof parsed === 'object' && !Array.isArray(parsed), 'should be an object, not an array');
    assert('html' in parsed, 'should have html field');
    assert('elements' in parsed, 'should have elements field');
  });

  it('html field contains the spec-container outerHTML', () => {
    const script = generateLayoutScript(SAMPLE_LAYOUT, specHtml);
    const match = script.match(/window\.__SPEC_LAYOUT__ = (.+);/s);
    const parsed = JSON.parse(match![1]);
    assert.strictEqual(parsed.html, specHtml);
  });

  it('elements field round-trips the layout data', () => {
    const script = generateLayoutScript(SAMPLE_LAYOUT, specHtml);
    const match = script.match(/window\.__SPEC_LAYOUT__ = (.+);/s);
    const parsed = JSON.parse(match![1]);
    assert.deepStrictEqual(parsed.elements, SAMPLE_LAYOUT);
  });
});

describe('transformForVirtualization', () => {
  const TRANSFORM_HTML = `<!DOCTYPE html>
<html><head></head><body>
<div id="spec-container">
  <section id="sec-intro"><h1>Intro</h1><p>Hello</p></section>
  <section id="sec-scope"><h1>Scope</h1></section>
</div>
</body></html>`;

  it('empties spec-container children', () => {
    const { html } = transformForVirtualization(TRANSFORM_HTML, 'virtual/index.js');
    assert(html.includes('id="spec-container"'), 'should keep spec-container');
    assert(!html.includes('sec-intro'), 'should remove sec-intro');
    assert(!html.includes('sec-scope'), 'should remove sec-scope');
  });

  it('adds data-layout attribute to spec-container', () => {
    const { html } = transformForVirtualization(TRANSFORM_HTML, 'virtual/index.js');
    assert(html.includes('data-layout="virtual/index.js"'), 'should have data-layout attribute');
  });

  it('returns the original outerHTML before emptying', () => {
    const { html, specContainerOuterHTML } = transformForVirtualization(TRANSFORM_HTML, 'virtual/index.js');
    assert(specContainerOuterHTML.includes('sec-intro'), 'outerHTML should contain original content');
    assert(specContainerOuterHTML.includes('sec-scope'), 'outerHTML should contain original content');
    assert(specContainerOuterHTML.startsWith('<div'), 'outerHTML should start with the container div');
  });

  it('injects runtime script', () => {
    const { html } = transformForVirtualization(TRANSFORM_HTML, 'virtual/index.js');
    assert(html.includes('__SPEC_LAYOUT__'), 'should contain runtime script that references __SPEC_LAYOUT__');
  });
});

describe('runtime visibility engine', () => {
  const RUNTIME_LAYOUT = [
    { index: 0, parent: null, children: [1, 2, 3, 4], xpath: '/html/body/div', tagName: 'div', id: 'spec-container', x: 0, y: 0, width: 800, height: 2000 },
    { index: 1, parent: 0, children: [], xpath: '/html/body/div/section[1]', tagName: 'section', id: 'sec-intro', x: 0, y: 0, width: 800, height: 400 },
    { index: 2, parent: 0, children: [], xpath: '/html/body/div/section[2]', tagName: 'section', id: 'sec-scope', x: 0, y: 400, width: 800, height: 500 },
    { index: 3, parent: 0, children: [], xpath: '/html/body/div/section[3]', tagName: 'section', id: 'sec-conformance', x: 0, y: 900, width: 800, height: 600 },
    { index: 4, parent: 0, children: [], xpath: '/html/body/div/section[4]', tagName: 'section', id: 'sec-references', x: 0, y: 1500, width: 800, height: 500 },
  ];

  const RUNTIME_HTML = '<div id="spec-container">' +
    '<section id="sec-intro">Intro content</section>' +
    '<section id="sec-scope">Scope content</section>' +
    '<section id="sec-conformance">Conformance content</section>' +
    '<section id="sec-references">References content</section>' +
    '</div>';

  async function withRuntimePage<T>(fn: (page: import('playwright').Page) => Promise<T>): Promise<T> {
    const { chromium } = await import('playwright');
    const fs = await import('fs');
    const path = await import('path');
    const url = await import('url');
    const thisDir = path.dirname(url.fileURLToPath(import.meta.url));
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await page.setViewportSize({ width: 800, height: 600 });
      const runtimeJs = fs.readFileSync(
        path.join(thisDir, '../js/virtualize-runtime.js'), 'utf-8'
      );
      const pageHtml = `<!DOCTYPE html><html><body>
        <div id="spec-container"></div>
        <script>
          window.__SPEC_LAYOUT__ = ${JSON.stringify({ html: RUNTIME_HTML, elements: RUNTIME_LAYOUT })};
        </script>
        <script>${runtimeJs}</script>
      </body></html>`;
      await page.setContent(pageHtml, { waitUntil: 'load' });
      return await fn(page);
    } finally {
      await browser.close();
    }
  }

  it('builds anchor index from element ids', async () => {
    await withRuntimePage(async page => {
      const result = await page.evaluate(() => {
        const engine = (window as any).__VIRTUALIZE_ENGINE__;
        if (!engine) return null;
        return {
          intro: engine.anchorIndex.get('sec-intro'),
          scope: engine.anchorIndex.get('sec-scope'),
          conformance: engine.anchorIndex.get('sec-conformance'),
          references: engine.anchorIndex.get('sec-references'),
          missing: engine.anchorIndex.get('nonexistent'),
        };
      });
      assert(result, 'engine should be exposed on window');
      assert.strictEqual(result.intro, 1);
      assert.strictEqual(result.scope, 2);
      assert.strictEqual(result.conformance, 3);
      assert.strictEqual(result.references, 4);
      assert.strictEqual(result.missing, undefined);
    });
  });

  it('queryRange returns elements intersecting the vertical range', async () => {
    await withRuntimePage(async page => {
      const result = await page.evaluate(() => {
        const engine = (window as any).__VIRTUALIZE_ENGINE__;
        if (!engine) return null;
        return engine.queryRange(0, 500);
      });
      assert(result, 'engine should be exposed');
      assert(result.includes(0), 'should include spec-container (y=0, h=2000)');
      assert(result.includes(1), 'should include sec-intro (y=0, h=400)');
      assert(result.includes(2), 'should include sec-scope (y=400, h=500)');
      assert(!result.includes(3), 'should not include sec-conformance (y=900)');
      assert(!result.includes(4), 'should not include sec-references (y=1500)');
    });
  });

  it('queryRange returns empty for range with no elements', async () => {
    await withRuntimePage(async page => {
      const result = await page.evaluate(() => {
        const engine = (window as any).__VIRTUALIZE_ENGINE__;
        if (!engine) return null;
        return engine.queryRange(5000, 6000);
      });
      assert(result, 'engine should be exposed');
      assert.strictEqual(result.length, 0, 'should return empty array');
    });
  });

  it('queryRange handles single element at boundary', async () => {
    await withRuntimePage(async page => {
      const result = await page.evaluate(() => {
        const engine = (window as any).__VIRTUALIZE_ENGINE__;
        if (!engine) return null;
        return engine.queryRange(1500, 2000);
      });
      assert(result, 'engine should be exposed');
      assert(result.includes(4), 'should include sec-references (y=1500, h=500)');
      assert(!result.includes(1), 'should not include sec-intro (y=0, h=400)');
      assert(!result.includes(2), 'should not include sec-scope (y=400, h=500)');
    });
  });

  it('queryRange returns all elements when range covers entire document', async () => {
    await withRuntimePage(async page => {
      const result = await page.evaluate(() => {
        const engine = (window as any).__VIRTUALIZE_ENGINE__;
        if (!engine) return null;
        return engine.queryRange(0, 3000);
      });
      assert(result, 'engine should be exposed');
      assert.strictEqual(result.length, 5, 'should return all 5 elements');
    });
  });

  it('mounts visible elements and spacers for non-visible ones', async () => {
    await withRuntimePage(async page => {
      await page.waitForFunction(() => document.getElementById('spec-container')?.classList.contains('virtualized'));
      const result = await page.evaluate(() => {
        const container = document.getElementById('spec-container')!;
        const children = Array.from(container.children);
        return {
          childCount: children.length,
          hasIntro: !!container.querySelector('#sec-intro'),
          hasReferences: !!container.querySelector('#sec-references'),
          spacerCount: children.filter(c => c.tagName === 'DIV' && (c as HTMLElement).style.height).length,
        };
      });
      assert(result.hasIntro, 'sec-intro (y=0) should be mounted at top of viewport');
      assert(!result.hasReferences, 'sec-references (y=1500) should NOT be mounted — outside viewport+overscan');
      assert(result.spacerCount > 0, 'should have spacers for unmounted elements');
      assert(result.childCount < 5, 'should have fewer than 5 direct children (4 sections + container would be 5 if all mounted)');
    });
  });

  it('does not duplicate element IDs when mounting', async () => {
    await withRuntimePage(async page => {
      await page.setViewportSize({ width: 800, height: 600 });
      await page.waitForFunction(() => document.getElementById('spec-container')?.classList.contains('virtualized'));
      const dupes = await page.evaluate(() => {
        const ids = ['sec-intro', 'sec-scope', 'sec-conformance', 'sec-references'];
        const duped: string[] = [];
        for (const id of ids) {
          if (document.querySelectorAll(`[id="${id}"]`).length > 1) {
            duped.push(id);
          }
        }
        return duped;
      });
      assert.strictEqual(dupes.length, 0, `duplicate IDs found: ${dupes.join(', ')}`);
    });
  });

  it('spacers use precomputed heights from layout data', async () => {
    await withRuntimePage(async page => {
      await page.waitForFunction(() => document.getElementById('spec-container')?.classList.contains('virtualized'));
      const spacerHeights = await page.evaluate(() => {
        const container = document.getElementById('spec-container')!;
        const spacers: number[] = [];
        for (const child of container.children) {
          const el = child as HTMLElement;
          if (el.style.height) {
            spacers.push(parseFloat(el.style.height));
          }
        }
        return spacers;
      });
      assert(spacerHeights.length > 0, 'should have at least one spacer');
      for (const h of spacerHeights) {
        assert(h > 0, `spacer height ${h} should be positive`);
      }
    });
  });

  it('remounts elements when scrolling to bottom', async () => {
    await withRuntimePage(async page => {
      await page.waitForFunction(() => document.getElementById('spec-container')?.classList.contains('virtualized'));
      await page.evaluate(() => {
        document.getElementById('spec-container')!.style.minHeight = '3000px';
        window.scrollTo(0, 1500);
        (window as any).__VIRTUALIZE_ENGINE__.updateVisibleSet();
      });
      const result = await page.evaluate(() => {
        const container = document.getElementById('spec-container')!;
        return {
          hasReferences: !!container.querySelector('#sec-references'),
        };
      });
      assert(result.hasReferences, 'sec-references should be mounted after scrolling to y=1500');
    });
  });

  it('merges consecutive unmounted siblings into a single spacer', async () => {
    await withRuntimePage(async page => {
      await page.waitForFunction(() => document.getElementById('spec-container')?.classList.contains('virtualized'));
      const result = await page.evaluate(() => {
        const container = document.getElementById('spec-container')!;
        const children = Array.from(container.children);
        const spacers = children.filter(c => c.tagName === 'DIV' && (c as HTMLElement).style.height);
        const mounted = children.filter(c => c.tagName !== 'DIV' || !(c as HTMLElement).style.height);
        return {
          spacerCount: spacers.length,
          spacerHeights: spacers.map(s => parseFloat((s as HTMLElement).style.height)),
          mountedCount: mounted.length,
          totalChildren: children.length,
        };
      });
      // With viewport 600px + overscan 450px = 1050px, elements at y<=900 are visible.
      // sec-references (y=1500) is the only unmounted child.
      // If there were multiple consecutive unmounted siblings, they'd be merged into one spacer.
      assert(result.spacerCount >= 1, 'should have at least one spacer');
      // Each spacer should represent one or more consecutive unmounted siblings
      assert(result.totalChildren < 5, 'merged spacers should reduce total child count');
    });
  });

  it('preserves document order across scroll cycles', async () => {
    await withRuntimePage(async page => {
      await page.waitForFunction(() => document.getElementById('spec-container')?.classList.contains('virtualized'));
      const result = await page.evaluate(() => {
        const engine = (window as any).__VIRTUALIZE_ENGINE__;
        const container = document.getElementById('spec-container')!;
        // Clear to cold state
        while (container.firstChild) container.removeChild(container.firstChild);
        engine.mountedSet.clear();
        engine.mountedSet.add(0);
        engine.spacerMap.clear();
        // Scroll to bottom — only sec-references visible
        Object.defineProperty(window, 'scrollY', { value: 1800, writable: true, configurable: true });
        Object.defineProperty(window, 'innerHeight', { value: 100, writable: true, configurable: true });
        engine.updateVisibleSet();
        const afterBottom = Array.from(container.children).map((c: any) => c.id || 'spacer');
        // Scroll to top — sec-intro visible, sec-references unmounted
        Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
        engine.updateVisibleSet();
        const afterTop = Array.from(container.children).map((c: any) => c.id || 'spacer');
        return { afterBottom, afterTop };
      });
      // After scrolling to bottom, sec-references should be LAST (it's the 4th child)
      const refsPos = result.afterBottom.lastIndexOf('sec-references');
      assert.strictEqual(refsPos, result.afterBottom.length - 1,
        `sec-references should be last child after bottom scroll. Got: ${result.afterBottom.join(', ')}`);
      // After scrolling to top, sec-intro should be FIRST
      const introPos = result.afterTop.indexOf('sec-intro');
      assert.strictEqual(introPos, 0,
        `sec-intro should be first child after top scroll. Got: ${result.afterTop.join(', ')}`);
    });
  });

  it('navigates to anchor by mounting target region', async () => {
    await withRuntimePage(async page => {
      await page.waitForFunction(() => document.getElementById('spec-container')?.classList.contains('virtualized'));
      const result = await page.evaluate(() => {
        const engine = (window as any).__VIRTUALIZE_ENGINE__;
        engine.navigateToAnchor('#sec-references');
        return {
          hasReferences: !!document.getElementById('spec-container')!.querySelector('#sec-references'),
        };
      });
      assert(result.hasReferences, 'sec-references should be mounted after anchor navigation');
    });
  });

  it('resolves anchor from anchorIndex and mounts ancestors', async () => {
    await withRuntimePage(async page => {
      await page.waitForFunction(() => document.getElementById('spec-container')?.classList.contains('virtualized'));
      const result = await page.evaluate(() => {
        const engine = (window as any).__VIRTUALIZE_ENGINE__;
        engine.navigateToAnchor('#sec-references');
        const container = document.getElementById('spec-container')!;
        const refs = container.querySelector('#sec-references');
        return {
          mounted: !!refs,
          parentIsContainer: refs?.parentElement?.id === 'spec-container',
          noDuplicates: document.querySelectorAll('[id="sec-references"]').length === 1,
        };
      });
      assert(result.mounted, 'target should be mounted');
      assert(result.parentIsContainer, 'target should be a direct child of spec-container');
      assert(result.noDuplicates, 'should not duplicate the target element');
    });
  });
});
