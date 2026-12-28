"use client";

import { useUiCopy } from "@/i18n/use-ui-copy";
import { useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { Button } from "@/components/ui/button";

export type ScoreSheet = {
  roomId: bigint;
  round: number;
  board: number;
  white: string;
  black: string;
};

const outcomes = [
  "messageWhiteWins",
  "messageBlackWins",
  "messageDraw2",
] as const;

/**
 * Prints one paper record per over-the-board game. Players may not carry
 * devices into the hall, so they sign the result here. The referee then
 * approves it on chain with the hash of a photo of this sheet. Real names are
 * written by hand and never stored.
 */
export default function ScoreSheets({
  title,
  venue,
  sheets,
}: {
  title: string;
  venue: string;
  sheets: readonly ScoreSheet[];
}) {
  const uiText = useUiCopy();
  const [printing, setPrinting] = useState(false);
  function print() {
    // The sheets must be in the document before the print dialog reads it.
    flushSync(() => setPrinting(true));
    window.addEventListener("afterprint", () => setPrinting(false), {
      once: true,
    });
    window.print();
  }
  return (
    <>
      <Button type="button" onClick={print}>
        {uiText("messagePrintScoreSheets", { p0: sheets.length })}
      </Button>
      {printing &&
        createPortal(
          <div className="score-sheets">
            {sheets.map((sheet) => (
              <Sheet
                key={sheet.roomId.toString()}
                title={title}
                venue={venue}
                sheet={sheet}
              />
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

function Sheet({
  title,
  venue,
  sheet,
}: {
  title: string;
  venue: string;
  sheet: ScoreSheet;
}) {
  const uiText = useUiCopy();
  const number = sheet.roomId.toString();
  return (
    <section aria-label={uiText("messageScoreSheetNumber", { p0: number })}>
      <header>
        <strong>{uiText("messageScoreSheetNumber", { p0: number })}</strong>
        <span>
          {uiText("messageRoundBoard", { p0: sheet.round, p1: sheet.board })}
        </span>
      </header>
      <p>{title}</p>
      <p>
        {uiText("messageOnSiteAt", { p0: venue })} ·{" "}
        {uiText("messageSheetDateAndTime")}
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">{uiText("messagePlayer")}</th>
            <th scope="col">{uiText("messageSheetFullName")}</th>
            <th scope="col">{uiText("messageSheetSignature")}</th>
          </tr>
        </thead>
        <tbody>
          {[`♔ ${sheet.white}`, `♚ ${sheet.black}`].map((player) => (
            <tr key={player}>
              <th scope="row">
                {player}
                <br />☐ {uiText("messageSheetAbsent")}
              </th>
              <td />
              <td />
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        {uiText("messageSheetResult")}{" "}
        {outcomes.map((outcome) => `☐ ${uiText(outcome)}`).join("   ")}
      </p>
      <p>{uiText("messageSheetNotes")}</p>
    </section>
  );
}
