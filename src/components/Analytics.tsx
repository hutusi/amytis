import { siteConfig } from '../../site.config';

/**
 * The analytics providers' own script tags. A Server Component with plain
 * `<script async>`: next/script would add its loader (6KB) to every page to
 * insert the same tags after hydration.
 */
export default function Analytics() {
  const { providers, umami, plausible, google } = siteConfig.analytics;

  if (!providers || providers.length === 0) return null;

  return (
    <>
      {providers.includes('umami') && umami.websiteId && (
        <script async src={umami.src} data-website-id={umami.websiteId} />
      )}

      {providers.includes('plausible') && plausible.domain && (
        <script async src={plausible.src} data-domain={plausible.domain} />
      )}

      {providers.includes('google') && google.measurementId && (
        <>
          <script async src={`https://www.googletagmanager.com/gtag/js?id=${google.measurementId}`} />
          <script
            id="google-analytics"
            dangerouslySetInnerHTML={{
              __html: `
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('config', '${google.measurementId}');
            `,
            }}
          />
        </>
      )}
    </>
  );
}
