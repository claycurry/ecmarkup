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

export function virtualize(spec: Spec): void {
  logSummary(spec.generatedFiles);
}
