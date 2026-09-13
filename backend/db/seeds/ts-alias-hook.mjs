// منصة مقاولون
// Lets Node import the site's modules by the `@/` path alias its tsconfig
// defines. Node strips TypeScript natively; it does not read tsconfig, so
// `@/lib/generated/geo` resolves to nothing without this.
//
//   node --import ./seeds/ts-alias-hook.mjs seeds/gen-seeds.mjs
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';

const WEBAPP_SRC = new URL('../../../webapp/src/', import.meta.url);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const base = new URL(specifier.slice(2), WEBAPP_SRC);
      for (const ext of ['', '.ts', '.tsx', '/index.ts']) {
        const url = new URL(base.href + ext);
        if (existsSync(url)) return { url: url.href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});
