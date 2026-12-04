import RootDocument, { rootMetadata, VIEWPORT } from "@/app/_lib/RootDocument";

// Pages with forms, sessions and per-visitor prices: rendered per request, their language read from the request,
// so a switch of language keeps what was typed (app/[site]/[lang] is the tree of pages rendered once).
export const viewport = VIEWPORT;

export default RootDocument;

export const generateMetadata = rootMetadata;
