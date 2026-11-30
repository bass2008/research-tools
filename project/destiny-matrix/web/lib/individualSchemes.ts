import type { Lang } from "./i18n/lang";

export const schemeLabel = (L: Lang, kind: "year" | "pair" | "personal", year?: number) =>
  kind === "year" ? (L === "en" ? `Matrix of ${year}` : `Матрица ${year} года`)
    : kind === "pair" ? (L === "en" ? "Couple matrix" : "Матрица пары") : (L === "en" ? "Your matrix" : "Ваша матрица");

export const yearSchemeCaption = (L: Lang, year: number) => L === "en"
  ? `The ${year} matrix by Lisovskaya’s “Prognostics”: the centre is the background of the year; the top and the upper left corner are the plus; the right and the bottom the minus; the left — people; the upper right — the weak spot; the lower corners — what the year is good for. Inside — the three thirds of the year; lines join one card standing on several points.`
  : `Матрица ${year} года по «Прогностике» Лисовской: центр — фон года; сверху и в левом верхнем углу — плюс, справа и снизу — минус; слева — люди; правый верхний угол — слабое место; нижние углы — для чего хорош год. Внутри — три трети года; линии соединяют точки, где стоит одна карта.`;

export const matrixSchemeCaption = (L: Lang, forecast: boolean) => forecast
  ? (L === "en" ? "Your personal matrix. Next to the cards, the scheme the card stands on highlights its points: the year, a month or yours."
    : "Ваша личная матрица. Рядом с картами в главах — схема, на которой стоит карта: года, месяца или ваша, с подсвеченными точками.")
  : L === "en" ? "Your matrix. Next to the cards in each chapter, the same scheme highlights the points discussed."
    : "Ваша матрица. Рядом с картами в главах — та же схема с подсвеченными точками, о которых идёт речь.";
