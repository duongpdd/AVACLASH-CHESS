// @vitest-environment happy-dom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@/test/render";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CreateTournament from "@/components/tournament/create-tournament";
import type { TournamentTx } from "@/hooks/use-tournament-tx";
import { tournamentRevertMessage } from "@/utils/tournament-errors";
import messages from "@/messages/vi.json";

const organizer = "0x1000000000000000000000000000000000000001";
const relay = "0x2000000000000000000000000000000000000002";
const referee = "0x3000000000000000000000000000000000000003";

vi.mock("wagmi", () => ({
  useAccount: () => ({ address: organizer }),
  useReadContract: () => ({ data: relay }),
}));
vi.mock("@/config/env", () => ({
  CHAIN_ID: 43113,
  TOURNAMENT_ADDRESS: "0x4000000000000000000000000000000000000004",
}));

const send = vi.fn();
const submitted = () =>
  send.mock.calls.filter(([call]) => call?.functionName === "createTournament");

const format = () => submitted()[0][0].args.slice(7);
const choose = (field: string, option: string) => {
  fireEvent.click(screen.getByLabelText(field));
  fireEvent.click(screen.getByRole("option", { name: option }));
};
const chooseFormat = (label: string) =>
  fireEvent.click(screen.getByRole("radio", { name: new RegExp(label) }));
const setPlace = (place: number, value: string) =>
  fireEvent.change(screen.getByLabelText(`Hạng ${place} (%)`), {
    target: { value },
  });
const addPlace = () =>
  fireEvent.click(screen.getByRole("button", { name: "Thêm hạng" }));
const submitForm = () =>
  fireEvent.submit(screen.getByRole("button", { name: /Tạo giải/ }));

async function submit(reviewer: string, configure?: () => void) {
  render(
    <CreateTournament
      tx={{ send, busy: false } as unknown as TournamentTx}
      now={1000n}
      onCreated={() => {}}
    />,
  );
  chooseFormat(messages.ui.messagePlayedOnline.split(",")[0]);
  fireEvent.change(screen.getByLabelText(/Tên giải/), {
    target: { value: "Cup" },
  });
  fireEvent.change(screen.getByLabelText(/Ví trọng tài/), {
    target: { value: reviewer },
  });
  fireEvent.change(screen.getByLabelText(/Điều lệ/), {
    target: { value: "Rules" },
  });
  setPlace(1, "100");
  configure?.();
  submitForm();
}

beforeEach(() => send.mockResolvedValue(undefined));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("create tournament referee", () => {
  it("rejects the organizer wallet before sending", async () => {
    await submit(organizer);
    expect(
      await screen.findByText(
        messages.ui.messageRefereeMustDifferFromOrganizer,
      ),
    ).toBeDefined();
    expect(submitted()).toHaveLength(0);
  });

  it("rejects the relay wallet before sending", async () => {
    await submit(relay);
    expect(
      await screen.findByText(messages.ui.messageRefereeCannotBeRelay),
    ).toBeDefined();
    expect(submitted()).toHaveLength(0);
  });

  it("sends a separate referee wallet", async () => {
    await submit(referee);
    await waitFor(() => expect(submitted()).toHaveLength(1));
  });
});

describe("create tournament prizes and venue", () => {
  it("starts on site and asks for a venue only there", () => {
    render(
      <CreateTournament
        tx={{ send, busy: false } as unknown as TournamentTx}
        now={1000n}
        onCreated={() => {}}
      />,
    );
    expect(screen.getByLabelText(/Địa điểm thi đấu/)).toBeDefined();
    chooseFormat(messages.ui.messagePlayedOnline.split(",")[0]);
    expect(screen.queryByLabelText(/Địa điểm thi đấu/)).toBeNull();
  });

  it("makes the organizer enter the split", async () => {
    await submit(referee, () => setPlace(1, ""));
    await waitFor(() =>
      expect(
        screen.getByLabelText("Hạng 1 (%)").getAttribute("aria-invalid"),
      ).toBe("true"),
    );
    expect(submitted()).toHaveLength(0);
  });

  it("can give the whole pool to the winner", async () => {
    await submit(referee);
    await waitFor(() => expect(submitted()).toHaveLength(1));
    expect(format()).toEqual([[10000], ""]);
  });

  it("holds back a split until it adds up to 100%", async () => {
    await submit(referee, () => {
      setPlace(1, "50.5");
      addPlace();
      setPlace(2, "30");
    });
    const first = screen.getByLabelText("Hạng 1 (%)");
    await waitFor(() =>
      expect(first.getAttribute("aria-invalid")).toBe("true"),
    );
    expect(submitted()).toHaveLength(0);
    addPlace();
    setPlace(3, "19.5");
    expect(first.getAttribute("aria-invalid")).toBe("false");
    submitForm();
    await waitFor(() => expect(submitted()).toHaveLength(1));
    expect(format()).toEqual([[5050, 3000, 1950], ""]);
  });

  it("drops places that two players cannot fill", async () => {
    await submit(referee, () => {
      setPlace(1, "65");
      addPlace();
      setPlace(2, "35");
      addPlace();
      choose("Số kỳ thủ", "2");
    });
    await waitFor(() => expect(submitted()).toHaveLength(1));
    expect(format()).toEqual([[6500, 3500], ""]);
  });

  it("needs a venue for an on-site tournament", async () => {
    await submit(referee, () => chooseFormat(messages.ui.messagePlayedOnSite));
    expect(
      await screen.findByText(messages.ui.messageEnterTheVenue),
    ).toBeDefined();
    expect(submitted()).toHaveLength(0);
    fireEvent.change(screen.getByLabelText(/Địa điểm thi đấu/), {
      target: { value: " D8-201 " },
    });
    submitForm();
    await waitFor(() => expect(submitted()).toHaveLength(1));
    expect(format()).toEqual([[10000], "D8-201"]);
  });
});

describe("tournament revert messages", () => {
  it("decodes a nested InvalidInput custom error", () => {
    const error = { cause: { cause: { data: "0xb4fa3fb3" } } };
    expect(tournamentRevertMessage(error)).toBe(
      "messageTournamentInvalidInput",
    );
  });

  it("ignores errors without decodable revert data", () => {
    expect(tournamentRevertMessage(new Error("network"))).toBeUndefined();
    expect(tournamentRevertMessage({ data: "0x12345678" })).toBeUndefined();
  });
});
