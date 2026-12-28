import { expect, it } from "vitest";
import { scheduleRounds } from "@/utils/round-robin";

it.each([2, 3, 4, 5, 6, 7, 8])(
  "seats %i players in full rounds without double bookings",
  (size) => {
    const players = Array.from({ length: size }, (_, i) => `0xP${i}`);
    const matches = players.flatMap((white, i) =>
      players
        .slice(i + 1)
        .map((black) => ({ white, black: black.toLowerCase() })),
    );
    const schedule = scheduleRounds(players, matches);
    expect(schedule).toHaveLength(matches.length);

    const boards = Math.floor(size / 2);
    const rounds = size % 2 ? size : size - 1;
    for (let round = 1; round <= rounds; round++) {
      const games = schedule.filter((game) => game.round === round);
      expect(games.map(({ board }) => board)).toEqual(
        Array.from({ length: boards }, (_, i) => i + 1),
      );
      const seated = games.flatMap(({ match }) => [
        match.white.toLowerCase(),
        match.black.toLowerCase(),
      ]);
      expect(new Set(seated).size).toBe(boards * 2);
    }
  },
);
