import { chartPoints, couple, dayNumber, isRealDate, themeOfDay, today } from "@/lib/today/model";

export const todayEngine = { today, points: chartPoints, dayNumber, themeOfDay, pair: couple, isRealDate };
export type TodayEngine = typeof todayEngine;
