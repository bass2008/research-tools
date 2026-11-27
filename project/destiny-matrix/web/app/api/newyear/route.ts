import { forward } from "../_lib/upstream";

export const dynamic = "force-dynamic";

// New Year layer flags for the browser: static pages cannot know them at build time.
export async function GET(req: Request) {
  return forward("/newyear", { source: req });
}
