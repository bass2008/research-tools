import RootDocument, { rootMetadata, VIEWPORT } from "@/app/_lib/RootDocument";

export const viewport = VIEWPORT;

// No path is rendered at build: the site and language come from runtime profiles. A page without per-visitor
// input is rendered on its first request and kept; Next then answers a repeat with a 304 by its ETag.
export async function generateStaticParams() {
  return [];
}

export default RootDocument;

export const generateMetadata = rootMetadata;
