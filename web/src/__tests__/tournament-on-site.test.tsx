// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@/test/render";
import { afterEach, expect, it, vi } from "vitest";
import { keccak256 } from "viem";
import messages from "@/messages/vi.json";
import TournamentPlayPage from "@/views/tournament-play/tournament-play-view";

const { send, reads } = vi.hoisted(() => {
  const referee = "0x1111111111111111111111111111111111111111";
  const zeroHash = `0x${"0".repeat(64)}`;
  return {
    send: vi.fn().mockResolvedValue(undefined),
    reads: {
      getRoom: {
        playerA: "0x2222222222222222222222222222222222222222",
        playerB: "0x3333333333333333333333333333333333333333",
        creatorIsWhite: true,
        status: 3,
      },
      results: [0n, 0, false, false, zeroHash, zeroHash],
      getFormat: [[10000], "D8-201, HUST"],
      getTournament: {
        reviewer: referee,
        phase: 1,
        completionDeadline: 1000n,
        reviewUntil: 0n,
      },
      getOpenAppeals: [],
    } as Record<string, unknown>,
  };
});

vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("room=7&id=0"),
}));
vi.mock("@/config/env", () => ({
  CHAIN_ID: 43113,
  NETWORK_NAME: "Avalanche Fuji",
  RELAY_URL: "wss://example.test",
  TOURNAMENT_ADDRESS: "0x4444444444444444444444444444444444444444",
  tournamentEnabled: true,
  ZERO_ADDRESS: "0x0000000000000000000000000000000000000000",
}));
vi.mock("wagmi", () => ({
  useAccount: () => ({
    address: "0x1111111111111111111111111111111111111111",
    chainId: 43113,
  }),
  useBlock: () => ({ data: { timestamp: 100n } }),
  useReadContract: ({ functionName }: { functionName: string }) => ({
    data: reads[functionName],
    refetch: vi.fn(),
  }),
}));
vi.mock("@/hooks/use-tournament-tx", () => ({
  tournamentContract: {},
  useTournamentTx: () => ({ send, busy: false, message: "" }),
}));

const bytes = new Uint8Array([1, 2, 3]);
const sheet = new File([bytes], "sheet.jpg", { type: "image/jpeg" });
const sheetHash = keccak256(bytes);
const pending = { ...reads };
afterEach(() => {
  cleanup();
  send.mockClear();
  Object.assign(reads, pending);
});

it("lets the referee enter an over-the-board result without a game-server record", async () => {
  render(<TournamentPlayPage />);
  expect(screen.getByText(/bàn cờ thật tại D8-201, HUST/)).toBeDefined();
  expect(
    screen.getByText(messages.ui.messageEnterTheResultFromTheScoreSheet),
  ).toBeDefined();
  expect(screen.queryByText(messages.ui.messageLoadingGameRecord)).toBeNull();

  fireEvent.click(screen.getByLabelText(messages.ui.messageApprovedOutcome));
  fireEvent.click(
    screen.getByRole("option", { name: messages.ui.messageBlackWins }),
  );
  const approve = screen.getByRole("button", {
    name: messages.ui.messageApproveMatch,
  });
  const photo = screen.getByLabelText(messages.ui.messageScoreSheetPhoto);
  fireEvent.submit(approve);
  await screen.findByText(messages.ui.messageChooseTheScoreSheetPhoto);
  expect(send).not.toHaveBeenCalled();
  fireEvent.change(photo, { target: { files: [sheet] } });
  fireEvent.submit(approve);
  await waitFor(() =>
    expect(send).toHaveBeenCalledWith({
      functionName: "review",
      args: [7n, 1, sheetHash],
    }),
  );
});

it("tells whether a score sheet photo is the one behind the result", async () => {
  reads.results = [0n, 1, true, true, `0x${"0".repeat(64)}`, sheetHash];
  render(<TournamentPlayPage />);
  const input = screen.getByLabelText(
    messages.ui.messageVerifyTheScoreSheetPhoto,
  );
  fireEvent.change(input, { target: { files: [sheet] } });
  await screen.findByText(messages.ui.messageThePhotoMatches);
  fireEvent.change(input, {
    target: { files: [new File(["edited"], "sheet.jpg")] },
  });
  await screen.findByText(messages.ui.messageThePhotoDoesNotMatch);
});
