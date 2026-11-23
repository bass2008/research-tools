import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { clearBirth, loadBirth } from "@/lib/storage";
import { applyVkDate } from "./applyVkDate";

const date = { birth: "1987-11-09", sex: "f" as const };
let answer: () => Promise<Response>;
const fetchMock = vi.fn((_url: string, _init?: RequestInit) => answer());

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}
const calls = () => fetchMock.mock.calls.map(([url, init]) => [init?.method ?? "GET", String(url), init?.body ? JSON.parse(String(init.body)) : null]);

beforeEach(() => {
  answer = async () => Response.json({ items: [], me: null, pair: null });
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("localStorage", memoryStorage());
});
afterEach(() => { clearBirth(); vi.unstubAllGlobals(); });

it("writes «Моя дата» to the account and waits for it even before the page knows it is signed in", async () => {
  let release!: () => void;
  answer = () => new Promise((resolve) => { release = () => resolve(Response.json({ items: [], me: date, pair: null })); });
  let done = false;
  const applied = applyVkDate("ru", date, { save: true, create: false }).then(() => { done = true; });
  await new Promise((r) => setTimeout(r, 0));
  expect(done).toBe(false);
  release();
  await applied;
  expect(calls()).toEqual([["PUT", "/api/people", { me: date }]]);
  expect(loadBirth()).toMatchObject(date);
});

it("sends «Моя дата» once when the page already knows it is signed in", async () => {
  localStorage.setItem("arcana.signed", "1");
  await applyVkDate("ru", date, { save: true, create: false });
  expect(calls().filter(([method]) => method === "PUT")).toHaveLength(1);
});

it("only creates the chart when «Сохранить» is off", async () => {
  answer = async () => Response.json({ id: 1 });
  await applyVkDate("ru", date, { save: false, create: true });
  expect(calls()).toEqual([["POST", "/api/matrices", { birth: date.birth, sex: date.sex }]]);
  expect(loadBirth()).toBeNull();
});

it("a refused write is an error, not a silent loss", async () => {
  answer = async () => Response.json({ detail: "Нужен вход" }, { status: 401 });
  await expect(applyVkDate("ru", date, { save: true, create: false })).rejects.toThrow();
  expect(loadBirth()).toBeNull();
});

it("a refused «Моя дата» still creates the chart, and the error reaches the page", async () => {
  answer = async () => Response.json({ detail: "Сбой" }, { status: 500 });
  fetchMock.mockImplementationOnce(async () => Response.json({ detail: "Сбой" }, { status: 500 }))
    .mockImplementationOnce(async () => Response.json({ id: 1 }));
  await expect(applyVkDate("ru", date, { save: true, create: true })).rejects.toThrow();
  expect(calls()).toEqual([["PUT", "/api/people", { me: date }], ["POST", "/api/matrices", { birth: date.birth, sex: date.sex }]]);
  expect(loadBirth()).toBeNull();
});
