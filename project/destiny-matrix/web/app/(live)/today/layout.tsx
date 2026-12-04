// A personal page: rendered per request, as every page was before the [site]/[lang] tree.
export const dynamic = "force-dynamic";

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
