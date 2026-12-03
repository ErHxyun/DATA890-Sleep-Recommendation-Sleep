// Lets Node (22.18+, which strips TypeScript types itself) run the app's data modules for the
// evaluation: resolves extensionless and "@/" imports to .ts files and loads .json as modules.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));

export async function resolve(specifier, context, next) {
  let spec = specifier;
  if (spec.startsWith('@/')) spec = pathToFileURL(SRC + spec.slice(2)).href;
  if ((spec.startsWith('.') || spec.startsWith('file:')) && !/\.(ts|tsx|json|mjs|js)$/.test(spec)) {
    const base = new URL(spec, context.parentURL);
    for (const ext of ['.ts', '.tsx']) {
      const candidate = new URL(base.href + ext);
      if (existsSync(fileURLToPath(candidate))) return { url: candidate.href, shortCircuit: true };
    }
  }
  return next(spec, context);
}

export async function load(url, context, next) {
  if (url.endsWith('.json')) {
    const source = `export default ${readFileSync(fileURLToPath(url), 'utf8')}`;
    return { format: 'module', source, shortCircuit: true };
  }
  return next(url, context);
}
