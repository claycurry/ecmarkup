import type Spec from './Spec';
import { chromium } from 'playwright';

export interface ElementLayout {
  tagName: string;
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export async function extractLayout(html: string | Buffer): Promise<ElementLayout[]> {
  const content = typeof html === 'string' ? html : html.toString('utf-8');
  console.log(`[extractLayout] launching headless chromium`);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 800, height: 600 });
    await page.setContent(content, { waitUntil: 'load' });
    const results = await page.evaluate(() => {
      const container = document.getElementById('spec-container');
      if (!container) return [];
      const results: { tagName: string; id: string; x: number; y: number; width: number; height: number }[] = [];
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
    if (results.length === 0) {
      console.log(`[extractLayout] no spec-container found or subtree is empty`);
    } else {
      console.log(`[extractLayout] extracted ${results.length} element(s):`);
      for (const r of results) {
        console.log(`[extractLayout]   <${r.tagName}${r.id ? ` id="${r.id}"` : ''}> x=${r.x} y=${r.y} w=${r.width} h=${r.height}`);
      }
    }
    return results;
  } finally {
    await browser.close();
    console.log(`[extractLayout] browser closed`);
  }
}

function totalByteLength(files: Map<string | null, string | Buffer>): number {
  let total = 0;
  for (const content of files.values()) {
    total += typeof content === 'string' ? Buffer.byteLength(content) : content.length;
  }
  return total;
}

function logFileSizes(files: Map<string | null, string | Buffer>): void {
  for (const [name, content] of files) {
    const label = name ?? '(stdout)';
    const bytes = typeof content === 'string' ? Buffer.byteLength(content) : content.length;
    console.log(`[virtualize]   ${label}: ${bytes} bytes`);
  }
}

function logSummary(files: Map<string | null, string | Buffer>): void {
  console.log('[virtualize] stub — not yet implemented');
  console.log(`[virtualize] input: ${files.size} generated file(s), ${totalByteLength(files)} bytes total`);
  logFileSizes(files);
  console.log('[virtualize] output: no transformations applied (stub)');
}

export function extractHtmlFiles(files: Map<string | null, string | Buffer>): [string, string | Buffer][] {
  return [...files.entries()]
    .filter((entry): entry is [string, string | Buffer] => entry[0] !== null && entry[0].endsWith('.html'));
}

function logHtmlFilesToVirtualize(htmlFiles: [string, string | Buffer][]): void {
  if (htmlFiles.length === 0) {
    console.log('[htmlFilesToVirtualize] no HTML files found to virtualize');
  } else {
    console.log(`[htmlFilesToVirtualize] identified ${htmlFiles.length} HTML file(s) to virtualize:`);
    for (const [name] of htmlFiles) {
      console.log(`[htmlFilesToVirtualize]   ${name}`);
    }
  }
}

export async function extractLayoutFromAll(
  htmlFiles: [string, string | Buffer][],
): Promise<Map<string, ElementLayout[]>> {
  const layoutsByFile = new Map<string, ElementLayout[]>();
  for (const [name, content] of htmlFiles) {
    const layout = await extractLayout(content);
    console.log(`[virtualize] ${name}: extracted layout for ${layout.length} element(s)`);
    layoutsByFile.set(name, layout);
  }
  return layoutsByFile;
}

export async function virtualize(spec: Spec): Promise<void> {
  logSummary(spec.generatedFiles);

  const htmlFilesToVirtualize = extractHtmlFiles(spec.generatedFiles);
  logHtmlFilesToVirtualize(htmlFilesToVirtualize);

  const layouts = await extractLayoutFromAll(htmlFilesToVirtualize);
}
