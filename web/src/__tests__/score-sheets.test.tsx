// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@/test/render";
import { afterEach, expect, it, vi } from "vitest";
import ScoreSheets from "@/components/tournament/score-sheets";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("has every sheet in the document when the print dialog opens, then removes them", () => {
  let printed = "";
  vi.stubGlobal(
    "print",
    vi.fn(() => {
      printed = document.querySelector(".score-sheets")?.textContent ?? "";
    }),
  );
  render(
    <ScoreSheets
      title="Cúp lớp"
      venue="D8-201, HUST"
      sheets={[
        { roomId: 7n, round: 1, board: 1, white: "#1 An", black: "#2 Bình" },
        { roomId: 9n, round: 1, board: 2, white: "#3 Chi", black: "#4 Dũng" },
      ]}
    />,
  );
  expect(document.querySelector(".score-sheets")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "In biên bản (2 ván)" }));
  for (const text of ["Biên bản số 7", "Biên bản số 9", "#4 Dũng", "D8-201"])
    expect(printed).toContain(text);

  act(() => void window.dispatchEvent(new Event("afterprint")));
  expect(document.querySelector(".score-sheets")).toBeNull();
});
