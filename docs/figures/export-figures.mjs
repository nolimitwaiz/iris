// Writes the figures drawn in docs/framework.html out as standalone SVG files, so they show
// on GitHub and in any Markdown viewer. framework.html stays the source: edit a figure there,
// then run `node docs/figures/export-figures.mjs` from the repository root.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, '..', 'framework.html'), 'utf8');

// aria-labelledby prefix in framework.html → file name
const FIGURES = {
  fw: 'generation-2-pipeline',
  g1: 'generation-1-pipeline',
  fa: 'kernel-vs-reactive',
  fb: 'kernel-vs-myopic',
  fc: 'kernel-effects-compared',
  fd: 'generation-1-latency-fixes',
  fe: 'false-completion-share',
};

// The page's colour tokens, light first, with the dark set for viewers whose system is dark.
const LIGHT = '--bg:#f7f8fa;--surface:#fdfdfe;--surface-2:#eef1f5;--ink:#10151b;--ink-2:#4a535e;--ink-3:#7b858f;--rule:#dfe4ea;--accent:#2a78d6;--warn:#eb6834;--pass:#1baf7a;--fail:#e34948;';
const DARK = '--bg:#121619;--surface:#181d21;--surface-2:#1f262b;--ink:#e9edf0;--ink-2:#a8b2bb;--ink-3:#78828c;--rule:#293036;--accent:#3987e5;--warn:#d95926;--pass:#199e70;--fail:#e66767;';
const FONTS = '--body:"IBM Plex Sans",system-ui,-apple-system,"Segoe UI",Helvetica,Arial,sans-serif;--mono:"IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;';

// Every diagram and plot rule in framework.html, copied from its <style> blocks.
const rules = [...html.matchAll(/^\.(?:d|p|b)-[a-z]+\{[^}]*\}$|^\.leg\{[^}]*\}$/gm)].map(m => m[0]);
if (rules.length < 20) throw new Error(`expected the figure styles in framework.html, found ${rules.length} rules`);

const style = `<style>
svg{${LIGHT}${FONTS}}
@media (prefers-color-scheme:dark){svg{${DARK}}}
${rules.join('\n')}
.bg{fill:var(--bg)}
</style>`;

let written = 0;
for (const [prefix, name] of Object.entries(FIGURES)) {
  const re = new RegExp(`<svg([^>]*aria-labelledby="${prefix}-t[^"]*"[^>]*)>([\\s\\S]*?)</svg>`);
  const m = html.match(re);
  if (!m) throw new Error(`figure ${prefix} not found in framework.html`);
  const attrs = m[1].replace(/\s+width="\d+"/, '');
  const [, , w, h] = attrs.match(/viewBox="([\d.\s]+)"/)[1].trim().split(/\s+/).map(Number);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"${attrs} width="${w}" height="${h}">
${style}
<rect class="bg" x="0" y="0" width="${w}" height="${h}"/>
${m[2].trim()}
</svg>
`;
  writeFileSync(join(here, `${name}.svg`), svg);
  written++;
}
console.log(`wrote ${written} figures to ${here}`);
