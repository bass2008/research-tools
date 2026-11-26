import { afterEach, expect, it, vi } from "vitest";
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "arcana-sense.com" }), cookies: async () => ({ get: () => undefined }) }));
import { GET as manifest } from "../mobile/updates/manifest/route";
import { GET as file } from "../mobile/updates/files/[key]/route";

afterEach(() => vi.unstubAllGlobals());

it("hands the app the signed update manifest byte for byte, with the protocol headers both ways", async () => {
  const body = new TextEncoder().encode('--b\r\nContent-Disposition: form-data; name="manifest"\r\n\r\n{"id":"x"}\r\n--b--\r\n');
  const fetcher = vi.fn(async () => new Response(body, { status: 200, headers: {
    "content-type": "multipart/mixed; boundary=b", "expo-protocol-version": "1", "x-internal": "no" } }));
  vi.stubGlobal("fetch", fetcher);
  const req = new Request("https://0.0.0.0:3000/api/mobile/updates/manifest", { headers: { Host: "arcana-sense.com",
    "expo-runtime-version": "1.0.0", "expo-channel-name": "test", "eas-client-id": "c1", cookie: "destiny_session=s" } });
  const res = await manifest(req);
  expect(new Uint8Array(await res.arrayBuffer())).toEqual(body);
  expect(res.headers.get("content-type")).toBe("multipart/mixed; boundary=b");
  expect(res.headers.get("expo-protocol-version")).toBe("1");
  expect(res.headers.get("x-internal")).toBeNull();
  const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toMatch(/\/api\/mobile\/updates\/manifest$/);
  const sent = init.headers as Record<string, string>;
  expect(sent["expo-runtime-version"]).toBe("1.0.0");
  expect(sent["eas-client-id"]).toBe("c1");
  expect(sent.cookie).toBeUndefined();
});

it("passes no-update answers through and refuses a malformed file key before the API", async () => {
  const fetcher = vi.fn(async () => new Response(null, { status: 204, headers: { "expo-protocol-version": "1" } }));
  vi.stubGlobal("fetch", fetcher);
  const res = await manifest(new Request("https://0.0.0.0:3000/api/mobile/updates/manifest", { headers: { Host: "arcana-sense.com" } }));
  expect(res.status).toBe(204);
  expect((await file(new Request("https://0.0.0.0:3000/x"), { params: Promise.resolve({ key: "../api.db" }) })).status).toBe(404);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
