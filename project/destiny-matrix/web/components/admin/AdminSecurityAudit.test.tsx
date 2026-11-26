import { describe, expect, it } from "vitest";

import { forLocale } from "@/lib/adminLocale";

import { ACTION } from "./AdminSecurityAudit";

// which events the API writes is checked against this map by api/tests/test_security_journal.py
describe("security journal labels", () => {
  it("has an English label for every event", () => {
    for (const [action, label] of Object.entries(ACTION)) {
      expect(forLocale("en").t(label), action).not.toMatch(/[а-яё]/i);
    }
  });
  it("tells Google and VK ID apart from password sign-in", () => {
    expect(new Set([ACTION.login, ACTION.google_login, ACTION.vk_login]).size).toBe(3);
    expect(new Set([ACTION.register, ACTION.google_register, ACTION.vk_register]).size).toBe(3);
  });
});
