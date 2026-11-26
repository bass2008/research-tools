import { expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { waitGoesOn } from "./useLetterWait";

it("only a spent or expired key ends the wait; the network, 5xx and 429 do not (audit 24.11 T1)", () => {
  expect(waitGoesOn(new TypeError("Failed to fetch"))).toBe(true);
  expect(waitGoesOn(new ApiError("offline", 0))).toBe(true);
  expect(waitGoesOn(new ApiError("busy", 502))).toBe(true);
  expect(waitGoesOn(new ApiError("slow down", 429))).toBe(true);
  expect(waitGoesOn(new ApiError("expired", 400))).toBe(false);
  expect(waitGoesOn(new ApiError("gone", 401))).toBe(false);
});
