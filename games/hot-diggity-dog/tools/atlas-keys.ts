/**
 * Atlas key derivation — the single source of truth for frame naming.
 *
 * `prefix + '_' + basename`, kebab-case flattened to snake_case, extension and the
 * `@3x` master suffix stripped. Documented in SPEC.md Appendix B.
 *
 *   src/ui/plate-button.svg   + ui   -> ui_plate_button
 *   gen/meta/splash@3x.png    + meta -> meta_splash
 */

const EXTENSION = /\.(svg|png)$/i;
const MASTER_SUFFIX = /@3x$/i;

export function toAtlasKey(prefix: string, filePath: string): string {
  const fileName = filePath.split(/[\\/]/).pop() ?? filePath;
  const base = fileName.replace(EXTENSION, '').replace(MASTER_SUFFIX, '');
  if (base.length === 0) throw new Error(`Cannot derive an atlas key from "${filePath}"`);
  return `${prefix}_${base.replace(/-/g, '_')}`;
}
