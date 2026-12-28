/**
 * Groups round-robin games into rounds that can be played at the same time, so
 * nobody sits at two boards at once. Circle method: with an even number of
 * players the last seat stays fixed and the others rotate around it.
 */
export function scheduleRounds<T extends { white: string; black: string }>(
  players: readonly string[],
  matches: readonly T[],
) {
  const seats = new Map(
    players.map((player, seat) => [player.toLowerCase(), seat]),
  );
  const cycle = players.length - 1 + (players.length % 2);
  const boards = new Map<number, number>();
  return matches
    .map((match) => {
      const a = seats.get(match.white.toLowerCase()) ?? 0;
      const b = seats.get(match.black.toLowerCase()) ?? 0;
      const sum = Math.max(a, b) === cycle ? 2 * Math.min(a, b) : a + b;
      return { match, round: (sum % cycle) + 1 };
    })
    .sort((x, y) => x.round - y.round)
    .map(({ match, round }) => {
      const board = (boards.get(round) ?? 0) + 1;
      boards.set(round, board);
      return { match, round, board };
    });
}
