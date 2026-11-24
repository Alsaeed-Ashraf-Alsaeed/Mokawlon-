// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Which files of the site build a Mapbox map, however they name what they got from the loader. A helper of the tests, not a test.
 *
 * The «four maps» guards used to find a map by `new gl.Map({` or `new mapboxgl.Map({`: a fifth map built through `new lib.Map({` (or through a name
 * destructured from the loader) passed them, and was never held to anything (the review of round 18, LATER-R2-4). A map is found here by what every
 * map has, whatever the loader is called:
 *  - a BUILDER hands Mapbox its element as `container: <ref>.current`, or calls `new <anything>.Map(`;
 *  - a LOADER takes Mapbox GL in at run time: it calls `loadMapboxGL(`, or imports `mapbox-gl` as a value (a dynamic `import("mapbox-gl")` or an
 *    `import … from "mapbox-gl"` that is not `import type`).
 * Comments are taken out first: a sentence that mentions `new gl.Map(` is not a map.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/** A source without its comments (block and line), keeping strings as they are as far as these patterns need. */
export function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");
}

export interface MapSources { builders: string[]; loaders: string[] }

/** Reads each file of `files` (path to text) and says which build a map and which load Mapbox GL. */
export function findMapSources(files: Record<string, string>): MapSources {
  const builders: string[] = [];
  const loaders: string[] = [];
  for (const [path, text] of Object.entries(files)) {
    const code = withoutComments(text);
    const builds = /new\s+[\w$.]+\.Map\s*\(/.test(code) || /\bcontainer\s*:\s*[\w$.]+\.current\b/.test(code);
    const loads =
      /\bloadMapboxGL\s*\(/.test(code) ||
      /\bimport\s*\(\s*["']mapbox-gl["']\s*\)/.test(code) ||
      /^\s*import\s+(?!type\b)[^;]*?\bfrom\s+["']mapbox-gl["']/m.test(code);
    if (builds) builders.push(path);
    if (loads) loaders.push(path);
  }
  return { builders: builders.sort(), loaders: loaders.sort() };
}

/** The site's own sources (every .ts and .tsx under `src`, tests excluded), read, and sorted into builders and loaders. */
export function siteMapSources(src: string): MapSources {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return name === "__tests__" ? [] : walk(path);
      return /\.tsx?$/.test(name) ? [path] : [];
    });
  return findMapSources(Object.fromEntries(walk(src).map((f) => [relative(src, f), readFileSync(f, "utf8")])));
}
