import { expect, it } from "vitest";
import { vkDataStep, vkDestination, vkLoginQuery } from "./vkStep";

it("keeps the language of the destination and carries it as next", () => {
  expect(vkDataStep("/ru/account")).toBe("/ru/vk-data?next=%2Fru%2Faccount");
  expect(vkDataStep("/en/pay/done?order=a")).toBe("/en/vk-data?next=%2Fen%2Fpay%2Fdone%3Forder%3Da");
  expect(vkDataStep("/account")).toBe("/vk-data?next=%2Faccount");
});

it("carries the sign-in form's query, not a finished address, to the letter", () => {
  expect(vkLoginQuery("/ru/login?return=pair")).toBe("?return=pair");
  expect(vkLoginQuery("/ru/register?reading=7")).toBe("?reading=7");
  expect(vkLoginQuery("/ru/login")).toBe("");
  expect(vkLoginQuery(null)).toBe("");
});

it("leads where the person was going in the language of the page now", () => {
  expect(vkDestination("/ru/compatibility?save=1", "/ru/login?return=pair", "ru")).toBe("/ru/compatibility?save=1");
  expect(vkDestination("/ru/account", "/ru/login", "en")).toBe("/en/account");
  expect(vkDestination("/ru/account", "/ru/login?reading=7", "en")).toBe("/en/matrix/individual/7");
  expect(vkDestination("/ru/account", null, "en")).toBe("/en/account");
  expect(vkDestination("/ru/account", "/ru/login", "ru", true)).toBe("/ru/account/delete");
  expect(vkDestination("/ru/account", null, "en", true)).toBe("/en/account/delete");
});
