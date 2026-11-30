import { describe, expect, it } from 'vitest';
import manifestSource from '../public/manifest.webmanifest?raw';
import serviceWorkerSource from '../public/sw.js?raw';

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

const manifest = JSON.parse(manifestSource) as {
  name: string;
  short_name: string;
  start_url: string;
  display: string;
  background_color: string;
  theme_color: string;
  icons: ManifestIcon[];
};
const publicFiles = Object.keys(import.meta.glob('../public/*', { query: '?url' }));

describe('PWA manifest (US14)', () => {
  it('has a name, standalone display, start URL and colors', () => {
    expect(manifest.name).toBeTruthy();
    expect(manifest.short_name.length).toBeLessThanOrEqual(12);
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.background_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('declares the 192 and 512 px icons required for installation', () => {
    const sizes = manifest.icons.map((icon) => icon.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
    expect(manifest.icons.some((icon) => icon.purpose === 'maskable')).toBe(true);
  });

  it('points every icon to a file that exists in public/', () => {
    for (const icon of manifest.icons) {
      expect(publicFiles).toContain(`../public${icon.src}`);
    }
  });
});

describe('service worker (US13)', () => {
  it('caches the facilities catalog and serves it when the network fails', () => {
    expect(serviceWorkerSource).toContain("'/api/facilities'");
    expect(serviceWorkerSource).toContain('x-cached-at');
    expect(serviceWorkerSource).toContain('x-from-cache');
    expect(serviceWorkerSource).toMatch(/addEventListener\('fetch'/);
  });
});
