import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ModalFrame, trapStep } from "./AdminModal";

describe("Tab в окне админки", () => {
  const frame = "окно", fields = ["первое", "среднее", "последнее"];

  it("с последнего поля — на первое, назад с первого — на последнее", () => {
    expect(trapStep(fields, "последнее", frame, false)).toBe("первое");
    expect(trapStep(fields, "первое", frame, true)).toBe("последнее");
  });

  it("с самого окна — на первое или последнее поле", () => {
    expect(trapStep(fields, frame, frame, false)).toBe("первое");
    expect(trapStep(fields, frame, frame, true)).toBe("последнее");
  });

  it("между полями — обычный шаг браузера", () => {
    expect(trapStep(fields, "среднее", frame, false)).toBeNull();
    expect(trapStep(fields, "среднее", frame, true)).toBeNull();
    expect(trapStep([], frame, frame, false)).toBeNull();
  });
});

describe("разметка окна админки", () => {
  it("диалог назван своим заголовком", () => {
    const html = renderToStaticMarkup(<ModalFrame title="Сведения" titleId="t1" testId="details" className="modal">текст</ModalFrame>);
    expect(html).toMatch(/^<div class="modal" role="dialog" aria-modal="true" aria-labelledby="t1" tabindex="-1" data-testid="details">/);
    expect(html).toContain('<h4 id="t1">Сведения</h4>текст');
  });

  it("окно с отправкой — форма", () => {
    const html = renderToStaticMarkup(<ModalFrame title="Матрица" titleId="t2" testId="grant-dialog" className="modal"
      onSubmit={() => {}}>поля</ModalFrame>);
    expect(html).toMatch(/^<form class="modal" role="dialog"[^>]*data-testid="grant-dialog"/);
  });
});
