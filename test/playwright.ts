import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { chromium } from 'playwright';
import type { Browser, Page } from 'playwright';

const TEST_HTML = `<!DOCTYPE html>
<html>
<head><style>
  body { margin: 0; font: 16px serif; }
  h1 { margin: 10px 0; }
  p { margin: 8px 0; }
</style></head>
<body>
  <div id="spec-container">
    <section id="sec-intro">
      <h1>Introduction</h1>
      <p>This is the first paragraph.</p>
    </section>
    <section id="sec-scope">
      <h1>Scope</h1>
      <p>This is the scope section.</p>
      <p>It has two paragraphs.</p>
    </section>
  </div>
</body>
</html>`;

interface ElementRect {
  tagName: string;
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

describe('chromium layout extraction', () => {
  let browser: Browser;
  let page: Page;

  before(async () => {
    browser = await chromium.launch({ headless: true });
    page = await browser.newPage();
    await page.setViewportSize({ width: 800, height: 600 });
    await page.setContent(TEST_HTML, { waitUntil: 'load' });
  });

  after(async () => {
    await browser.close();
  });

  it('extracts getBoundingClientRect for every element in spec-container', async () => {
    const rects: ElementRect[] = await page.evaluate(() => {
      const container = document.getElementById('spec-container');
      if (!container) throw new Error('spec-container not found');
      const results: ElementRect[] = [];
      const walk = (el: Element) => {
        const rect = el.getBoundingClientRect();
        results.push({
          tagName: el.tagName.toLowerCase(),
          id: el.id,
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
        });
        for (const child of el.children) {
          walk(child);
        }
      };
      walk(container);
      return results;
    });

    console.log(JSON.stringify(rects, null, 2));

    assert(rects.length > 0, 'should find at least one element');

    const container = rects.find(r => r.id === 'spec-container');
    assert(container, 'spec-container should be in results');
    assert(container.width > 0, 'spec-container should have nonzero width');
    assert(container.height > 0, 'spec-container should have nonzero height');

    for (const rect of rects) {
      assert(typeof rect.x === 'number' && !Number.isNaN(rect.x), `${rect.tagName}#${rect.id} x should be a number`);
      assert(typeof rect.y === 'number' && !Number.isNaN(rect.y), `${rect.tagName}#${rect.id} y should be a number`);
      assert(rect.width >= 0, `${rect.tagName}#${rect.id} width should be non-negative`);
      assert(rect.height >= 0, `${rect.tagName}#${rect.id} height should be non-negative`);
    }
  });
});
