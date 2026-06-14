import type Spec from './Spec';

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

export function virtualize(spec: Spec): void {
  logSummary(spec.generatedFiles);
  
  
  const htmlFilesToVirtualize = extractHtmlFiles(spec.generatedFiles);
  logHtmlFilesToVirtualize(htmlFilesToVirtualize);
}
