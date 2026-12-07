import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import type { AcceptedPlugin } from 'postcss';
import { MasonPostcss } from '@effect/ui-nativescript/node';
import { describe, expect, it } from 'vitest';

const appDir = import.meta.dirname;
const req = createRequire(import.meta.url);
const postcss = req('postcss') as typeof import('postcss');
const nsTailwind = req('@nativescript/tailwind') as AcceptedPlugin;

describe('apps/mobile Mason PostCSS pipeline', () => {
  it('preserves px units on line-height so lengths are not treated as multipliers', async () => {
    const transform = async (css: string) =>
      (
        await postcss([MasonPostcss.plugin({ nsTailwind })]).process(css, {
          from: undefined,
        })
      ).css;

    await expect(transform('.a { line-height: calc(var(--spacing) * 8) }'))
      .resolves.toMatch(/line-height:\s*32px/);
    await expect(transform('.a { line-height: 2rem }'))
      .resolves.toMatch(/line-height:\s*32px/);
    await expect(transform('.a { line-height: 1.25rem }'))
      .resolves.toMatch(/line-height:\s*20px/);
    await expect(transform('.a { line-height: 1.25 }'))
      .resolves.toMatch(/line-height:\s*1\.25/);
    await expect(transform('.a { line-height: 1 }'))
      .resolves.toMatch(/line-height:\s*1\b/);
  });

  it('resolves Tailwind utilities through the app pipeline', async () => {
    const css = `@import "tailwindcss";\n@source inline("text-2xl leading-8 leading-none gap-4 grid-cols-3");`;
    const result = await postcss(MasonPostcss.plugins({ projectRoot: appDir }) as never).process(css, {
      from: resolve(appDir, 'src/app.css'),
    });

    expect(result.css).toMatch(/\.leading-8\s*\{[^}]*line-height:\s*32px/);
    expect(result.css).not.toMatch(/\.leading-8\s*\{[^}]*line-height:\s*32\s*;/);
    expect(result.css).toMatch(/\.leading-none\s*\{[^}]*line-height:\s*1\b/);
    expect(result.css).toMatch(/\.gap-4\s*\{[^}]*gap:\s*16\b/);
    expect(result.css).toMatch(/\.grid-cols-3\s*\{[^}]*grid-template-columns:\s*1fr 1fr 1fr/);
  });
});
