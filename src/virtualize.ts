import type Spec from './Spec';

export function virtualize(spec: Spec): void {
  const fileCount = spec.generatedFiles.size;
  const totalBytes = [...spec.generatedFiles.values()].reduce(
    (sum, content) => sum + (typeof content === 'string' ? Buffer.byteLength(content) : content.length),
    0,
  );

  console.log('[virtualize] stub — not yet implemented');
  console.log(`[virtualize] input: ${fileCount} generated file(s), ${totalBytes} bytes total`);

  for (const [name] of spec.generatedFiles) {
    const label = name ?? '(stdout)';
    const content = spec.generatedFiles.get(name)!;
    const bytes = typeof content === 'string' ? Buffer.byteLength(content) : content.length;
    console.log(`[virtualize]   ${label}: ${bytes} bytes`);
  }

  console.log('[virtualize] output: no transformations applied (stub)');
}
