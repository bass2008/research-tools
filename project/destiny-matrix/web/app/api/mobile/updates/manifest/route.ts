import { rawForward } from "@/app/api/_lib/rawUpstream";
export const dynamic = "force-dynamic";
const ASK = ["expo-platform", "expo-runtime-version", "expo-channel-name", "expo-current-update-id", "expo-embedded-update-id",
  "eas-client-id", "expo-recent-failed-update-ids", "expo-fatal-error", "expo-protocol-version", "expo-expect-signature",
  "expo-extra-params", "arcana-store"];
const ANSWER = ["content-type", "expo-protocol-version", "expo-sfv-version", "cache-control"];
export async function GET(req: Request) { return rawForward(req, "/mobile/updates/manifest", ASK, ANSWER); }
