import type { PairData, TodayData } from "@/lib/today/data";
import type { PeopleChange, Person } from "@/lib/today/close";
import type { pointsFor } from "@/lib/today/points";
import type { TodayEngine } from "./engine";

export interface TodayDeps {
  root: HTMLElement;
  shadow: ShadowRoot;
  birth: string | null;
  paid: boolean;
  account: boolean;
  people: Person[];
  // a signed-in visitor without a date here: the personal matrices saved in the account
  accountDates: { birth: string; title?: string | null; renamed?: boolean }[];
  changePeople: (change: PeopleChange) => Promise<Person[]>;
  lang: "ru" | "en";
  hidePerson: (id: string) => Promise<boolean>;
  points: ReturnType<typeof pointsFor>;
  unitKey: (id: string, p: Record<string, number>) => string | null;
  loadPairTexts: (keys: string[]) => Promise<NonNullable<TodayDeps["pair"]>["units"]>;
  engine: TodayEngine;
  data: TodayData | null;
  pair?: PairData | null;
  dayTexts: Record<string, { title?: string; text?: string; step?: string }>;
  saveBirth: (iso: string) => void;
  forget: () => void;
  prices: { month: string | null; perDay: string | null; gift: string };
  restore: unknown;
  keepPick: (get: () => unknown) => void;
}
