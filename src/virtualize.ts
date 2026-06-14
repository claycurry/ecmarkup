import type Spec from './Spec';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
const escape: (_: string) => string = require('html-escape');

export interface ElementLayout {
  index: number;
  parent: number | null;
  children: number[];
  xpath: string;
  tagName: string;
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

async function launchBrowser() {
  const { chromium } = await import('playwright');
  return chromium.launch({ headless: true });
}

function evaluateLayout() {
  function xpathSegment(el: Element): string {
    const tag = el.tagName.toLowerCase();
    const parent = el.parentElement;
    if (!parent) return '/' + tag;
    const siblings = Array.from(parent.children).filter(c => c.tagName === el.tagName);
    const index = siblings.length > 1 ? `[${siblings.indexOf(el) + 1}]` : '';
    return '/' + tag + index;
  }
  function xpathTo(el: Element): string {
    const parts: string[] = [];
    let cur: Element | null = el;
    while (cur && cur !== document.documentElement) {
      parts.push(xpathSegment(cur));
      cur = cur.parentElement;
    }
    parts.push('/html');
    return parts.reverse().join('');
  }
  const container = document.getElementById('spec-container');
  if (!container) return [];
  const results: { index: number; parent: number | null; children: number[]; xpath: string; tagName: string; id: string; x: number; y: number; width: number; height: number }[] = [];
  const walk = (el: Element, parentIndex: number | null, parentXPath: string) => {
    const myIndex = results.length;
    const xpath = parentIndex === null ? xpathTo(el) : parentXPath + xpathSegment(el);
    const rect = el.getBoundingClientRect();
    results.push({
      index: myIndex,
      parent: parentIndex,
      children: [],
      xpath,
      tagName: el.tagName.toLowerCase(),
      id: el.id,
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
    });
    if (parentIndex !== null) {
      results[parentIndex].children.push(myIndex);
    }
    for (const child of el.children) {
      walk(child, myIndex, xpath);
    }
  };
  walk(container, null, '');
  return results;
}

async function extractLayoutFromPage(browser: import('playwright').Browser, loadPage: (page: import('playwright').Page) => Promise<void>): Promise<ElementLayout[]> {
  const page = await browser.newPage();
  try {
    await page.setViewportSize({ width: 800, height: 600 });
    await loadPage(page);
    const results = await page.evaluate(evaluateLayout);
    if (results.length === 0) {
      console.error(`[extractLayout] no spec-container found or subtree is empty`);
    } else {
      console.error(`[extractLayout] extracted ${results.length} element(s)`);
    }
    return results;
  } finally {
    await page.close();
  }
}

export async function extractLayout(html: string | Buffer, sharedBrowser?: import('playwright').Browser): Promise<ElementLayout[]> {
  const content = typeof html === 'string' ? html : html.toString('utf-8');
  const ownsBrowser = !sharedBrowser;
  const browser = sharedBrowser ?? await launchBrowser();
  try {
    return await extractLayoutFromPage(browser, page => page.setContent(content, { waitUntil: 'load' }));
  } finally {
    if (ownsBrowser) {
      await browser.close();
    }
  }
}

export async function extractLayoutFromFile(filePath: string, browser: import('playwright').Browser): Promise<ElementLayout[]> {
  const fileUrl = 'file://' + path.resolve(filePath);
  return extractLayoutFromPage(browser, page => page.goto(fileUrl, { waitUntil: 'load' }).then(() => {}));
}

function commonAncestorDir(paths: string[]): string {
  if (paths.length === 0) return process.cwd();
  const resolved = paths.map(p => path.resolve(p));
  const segments = resolved[0].split(path.sep);
  let depth = segments.length;
  for (let i = 1; i < resolved.length; i++) {
    const parts = resolved[i].split(path.sep);
    depth = Math.min(depth, parts.length);
    for (let j = 0; j < depth; j++) {
      if (segments[j] !== parts[j]) {
        depth = j;
        break;
      }
    }
  }
  return segments.slice(0, depth).join(path.sep) || path.sep;
}

function writeFilesToTempDir(files: Map<string | null, string | Buffer>): { tmpDir: string; baseDir: string } {
  const filePaths = [...files.keys()].filter((k): k is string => k !== null);
  const dirPaths = filePaths.map(p => path.dirname(path.resolve(p)));
  const baseDir = commonAncestorDir(dirPaths);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ecmarkup-virtualize-'));
  for (const [name, content] of files) {
    if (name == null) continue;
    const rel = path.relative(baseDir, path.resolve(name));
    const dest = path.join(tmpDir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content);
  }
  return { tmpDir, baseDir };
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
    console.error(`[virtualize]   ${label}: ${bytes} bytes`);
  }
}

function logSummary(files: Map<string | null, string | Buffer>): void {
  console.error(`[virtualize] input: ${files.size} generated file(s), ${totalByteLength(files)} bytes total`);
  logFileSizes(files);
}

export function extractHtmlFiles(files: Map<string | null, string | Buffer>): [string, string | Buffer][] {
  return [...files.entries()]
    .filter((entry): entry is [string, string | Buffer] => entry[0] !== null && entry[0].endsWith('.html'));
}

function logHtmlFilesToVirtualize(htmlFiles: [string, string | Buffer][]): void {
  if (htmlFiles.length === 0) {
    console.error('[htmlFilesToVirtualize] no HTML files found to virtualize');
  } else {
    console.error(`[htmlFilesToVirtualize] identified ${htmlFiles.length} HTML file(s) to virtualize:`);
    for (const [name] of htmlFiles) {
      console.error(`[htmlFilesToVirtualize]   ${name}`);
    }
  }
}

export function layoutScriptPath(htmlFilePath: string, outDir: string): string {
  const rel = path.relative(outDir, htmlFilePath);
  const parsed = path.parse(rel);
  const jsRel = path.join('virtual', parsed.dir, parsed.name + '.js');
  return path.join(outDir, jsRel);
}

export function generateLayoutScript(layout: ElementLayout[], specContainerOuterHTML?: string): string {
  if (specContainerOuterHTML !== undefined) {
    const data = { html: specContainerOuterHTML, elements: layout };
    return `'use strict';\nwindow.__SPEC_LAYOUT__ = ${JSON.stringify(data)};\n`;
  }
  return `'use strict';\nwindow.__SPEC_LAYOUT__ = ${JSON.stringify(layout)};\n`;
}

export function injectLayoutScriptTag(html: string, scriptSrc: string): string {
  const tag = `<script async src="${escape(scriptSrc)}"></script>`;
  const idx = html.lastIndexOf('</body>');
  if (idx === -1) return html + tag;
  return html.slice(0, idx) + tag + html.slice(idx);
}

function getRuntimeScript(): string {
  return fs.readFileSync(path.join(__dirname, '..', 'js', 'virtualize-runtime.js'), 'utf-8');
}

export function transformForVirtualization(html: string, layoutScriptSrc: string): { html: string; specContainerOuterHTML: string } {
  const jsdom = require('jsdom');
  const dom = new jsdom.JSDOM(html);
  const document = dom.window.document;
  const container = document.getElementById('spec-container');
  if (!container) {
    return { html, specContainerOuterHTML: '' };
  }
  const specContainerOuterHTML = container.outerHTML;
  container.innerHTML = '';
  container.setAttribute('data-layout', layoutScriptSrc);
  const runtimeTag = document.createElement('script');
  runtimeTag.textContent = getRuntimeScript();
  document.body.appendChild(runtimeTag);
  return { html: dom.serialize(), specContainerOuterHTML };
}

export async function extractLayoutFromAll(
  htmlFiles: [string, string | Buffer][],
  allFiles?: Map<string | null, string | Buffer>,
  outDir?: string,
): Promise<Map<string, ElementLayout[]>> {
  const layoutsByFile = new Map<string, ElementLayout[]>();
  if (htmlFiles.length === 0) return layoutsByFile;
  console.error(`[extractLayout] launching headless chromium`);
  const browser = await launchBrowser();
  let tmpDir: string | undefined;
  try {
    if (allFiles && outDir) {
      const result = writeFilesToTempDir(allFiles);
      tmpDir = result.tmpDir;
      const baseDir = result.baseDir;
      console.error(`[extractLayout] wrote files to ${tmpDir} for styled layout extraction`);
      for (const [name] of htmlFiles) {
        const rel = path.relative(baseDir, path.resolve(name));
        const tmpFile = path.join(tmpDir, rel);
        const layout = await extractLayoutFromFile(tmpFile, browser);
        console.error(`[virtualize] ${name}: extracted layout for ${layout.length} element(s)`);
        layoutsByFile.set(name, layout);
      }
    } else {
      for (const [name, content] of htmlFiles) {
        const layout = await extractLayout(content, browser);
        console.error(`[virtualize] ${name}: extracted layout for ${layout.length} element(s)`);
        layoutsByFile.set(name, layout);
      }
    }
  } finally {
    await browser.close();
    console.error(`[extractLayout] browser closed`);
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
  return layoutsByFile;
}

export function injectLayoutsIntoFiles(
  files: Map<string | null, string | Buffer>,
  layouts: Map<string, ElementLayout[]>,
  outDir: string,
): void {
  for (const [name, layout] of layouts) {
    if (layout.length === 0) continue;
    const content = files.get(name);
    if (content == null) continue;

    const jsPath = layoutScriptPath(name, outDir);
    const htmlDir = path.dirname(name);
    const scriptSrc = path.relative(htmlDir, jsPath).split(path.sep).join('/');
    const html = typeof content === 'string' ? content : content.toString('utf-8');

    const { html: transformedHtml, specContainerOuterHTML } = transformForVirtualization(html, scriptSrc);
    const jsContent = generateLayoutScript(layout, specContainerOuterHTML);
    files.set(jsPath, jsContent);
    console.error(`[virtualize] wrote ${jsPath} (${layout.length} elements)`);

    const updated = injectLayoutScriptTag(transformedHtml, scriptSrc);
    files.set(name, updated);
    console.error(`[virtualize] transformed and injected layout into ${name}`);
  }
}

export async function virtualize(spec: Spec): Promise<void> {
  logSummary(spec.generatedFiles);

  const htmlFilesToVirtualize = extractHtmlFiles(spec.generatedFiles);
  logHtmlFilesToVirtualize(htmlFilesToVirtualize);

  const outDir = spec.opts.outfile
    ? spec.opts.multipage
      ? spec.opts.outfile
      : path.dirname(spec.opts.outfile)
    : process.cwd();

  const layouts = await extractLayoutFromAll(htmlFilesToVirtualize, spec.generatedFiles, outDir);
  injectLayoutsIntoFiles(spec.generatedFiles, layouts, outDir);
}
