import { afterEach, describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { siteConfig } from '../../site.config';
import Analytics from '@/components/Analytics';

const configured = structuredClone(siteConfig.analytics);
type Analytics = typeof siteConfig.analytics;

function html(settings: Partial<Analytics>): string {
  Object.assign(siteConfig.analytics, settings);
  return renderToStaticMarkup(Analytics());
}

describe('analytics script tags', () => {
  afterEach(() => {
    Object.assign(siteConfig.analytics, structuredClone(configured));
  });

  test('umami and plausible load without blocking the page and keep their site ids', () => {
    const page = html({
      providers: ['umami', 'plausible'],
      umami: { websiteId: 'site-1', src: 'https://stats.example.com/script.js' },
      plausible: { domain: 'example.com', src: 'https://plausible.example.com/js/script.js' },
    });
    expect(page).toContain('<script async="" src="https://stats.example.com/script.js" data-website-id="site-1"></script>');
    expect(page).toContain('<script async="" src="https://plausible.example.com/js/script.js" data-domain="example.com"></script>');
  });

  test('google loads its library and queues the page view for it', () => {
    const page = html({ providers: ['google'], google: { measurementId: 'G-TEST' } });
    expect(page).toContain('<script async="" src="https://www.googletagmanager.com/gtag/js?id=G-TEST"></script>');
    expect(page).toContain("gtag('config', 'G-TEST');");
    // Written as code, not as escaped text.
    expect(page).toContain("gtag('js', new Date());");
  });

  test('a provider without its id, and no provider at all, add nothing', () => {
    expect(html({ providers: ['umami', 'plausible', 'google'], umami: { websiteId: '', src: 'https://stats.example.com/script.js' } })).toBe('');
    expect(html({ providers: [] })).toBe('');
  });
});
