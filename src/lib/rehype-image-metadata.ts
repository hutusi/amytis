import { visit } from 'unist-util-visit';
import { Root, Element } from 'hast';
import { getCdnImageUrl, resolveContentImagePath } from './image-utils';
import { measurePublicImage } from './public-image-size';

interface Options {
  slug?: string;
  cdnBaseUrl?: string;
}

export default function rehypeImageMetadata(options: Options) {
  return (tree: Root) => {
    visit(tree, 'element', (node: Element) => {
      if (node.tagName === 'img' && node.properties && typeof node.properties.src === 'string') {
        const src = node.properties.src as string;

        // Path resolution is shared with feed rendering (resolveContentImagePath)
        // so a co-located image points at the same file on both surfaces.
        const publicPath = resolveContentImagePath(src, options.slug);
        if (!publicPath) return;

        // Always resolve to the public path (and apply CDN prefix if configured).
        // Path resolution must happen regardless of whether the file exists locally,
        // so that images hosted only on CDN still get the correct URL.
        node.properties.src = getCdnImageUrl(publicPath, options.cdnBaseUrl ?? '');

        // Enrich with dimensions only when the file is available locally
        // (measurePublicImage skips a src with a query or fragment: with a
        // CDN configured, a query may be a resize transform).
        const size = measurePublicImage(publicPath);
        if (size) {
          node.properties.width = size.width;
          node.properties.height = size.height;
        }
      }
    });
  };
}
