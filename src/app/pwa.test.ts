import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { APP_NAME } from './constants';

// Spec 12 "PWA identity". These values are what make iOS open every route
// inside the installed app instead of a browser view, so a typo here is a
// user-visible regression that nothing else would catch.
const manifest = JSON.parse(readFileSync(resolve('public/manifest.webmanifest'), 'utf8')) as Record<
  string,
  unknown
>;
const html = readFileSync(resolve('index.html'), 'utf8');

describe('web app manifest', () => {
  test('claims the whole origin as its scope', () => {
    // The fix for /settings opening in a browser view: without scope, iOS
    // treats only the saved path as the app.
    expect(manifest.scope).toBe('/');
    expect(String(manifest.start_url).startsWith(String(manifest.scope))).toBe(true);
  });

  test('opens on the library, not the public home page', () => {
    // P8-01: `/` becomes the marketing page (PLAN.md 15), which an installed
    // app must never land on.
    expect(manifest.start_url).toBe('/recipes');
    // `id` stays `/` so the install keeps its identity instead of registering
    // as a new app when start_url changes.
    expect(manifest.id).toBe('/');
  });

  test('is a standalone app named from the one constant', () => {
    expect(manifest.display).toBe('standalone');
    expect(manifest.name).toBe(APP_NAME);
    expect(manifest.short_name).toBe(APP_NAME);
  });

  test('carries the section 12 colors', () => {
    expect(manifest.theme_color).toBe('#8B9B6C');
    expect(manifest.background_color).toBe('#F4EDE8');
  });

  test('does not lock orientation', () => {
    expect(manifest).not.toHaveProperty('orientation');
  });

  test('carries the 192 and 512 px basket icons (P3-01)', () => {
    const icons = manifest.icons as Array<{ src: string; sizes: string; type: string }>;
    expect(icons.map((i) => i.sizes).sort()).toEqual(['192x192', '512x512']);
    for (const icon of icons) {
      expect(icon.type).toBe('image/png');
      expect(icon.src).toMatch(/^\/icons\/icon-(192|512)\.png$/);
      expect(existsSync(resolve('public' + icon.src))).toBe(true);
    }
  });
});

describe('index.html', () => {
  test('links the manifest', () => {
    expect(html).toContain('rel="manifest"');
    expect(html).toContain('href="/manifest.webmanifest"');
  });

  test('keeps the iOS standalone hints for older versions', () => {
    expect(html).toContain('name="apple-mobile-web-app-capable" content="yes"');
    expect(html).toContain('name="apple-mobile-web-app-status-bar-style"');
    expect(html).toContain(`name="apple-mobile-web-app-title" content="${APP_NAME}"`);
  });

  test('sets a theme color so the chrome strip is not white', () => {
    expect(html).toContain('name="theme-color"');
  });

  test('still covers the safe areas', () => {
    expect(html).toContain('viewport-fit=cover');
  });

  test('links the apple-touch-icon (P3-01)', () => {
    expect(html).toContain('rel="apple-touch-icon"');
    expect(html).toContain('href="/icons/icon-192.png"');
  });
});
