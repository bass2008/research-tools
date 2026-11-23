import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import VkIdSignIn from "./VkIdSignIn";

it("renders no VK ID button before the API says the application is configured", () => {
  expect(renderToStaticMarkup(<VkIdSignIn locale="ru" destination={() => "/account"} />)).toBe("");
});
