import { forward } from "../../_lib/upstream";

export const dynamic = "force-dynamic";

// The app's check of a stand: the site answers and reaches the API.
export const GET = () => forward("/health/ping");
