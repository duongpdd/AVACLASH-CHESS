/** Same rule as TournamentPrizePool._checkPrizeSplit: basis points, best place first. */
export function isPrizeSplit(bps: readonly number[]) {
  return (
    bps.every((share, i) => share > 0 && (i === 0 || share <= bps[i - 1])) &&
    bps.reduce((sum, share) => sum + share, 0) === 10000
  );
}

export function formatBps(bps: number, locale: string) {
  return new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 2,
  }).format(bps / 10000);
}
