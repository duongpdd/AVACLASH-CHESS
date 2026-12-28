import { useReadContract } from "wagmi";
import { tournamentContract } from "@/hooks/use-tournament-tx";

/** Prize split and venue are fixed at creation. An empty venue means online play. */
export function useTournamentFormat(id?: bigint) {
  const { data, isPending } = useReadContract({
    ...tournamentContract,
    functionName: "getFormat",
    args: [id ?? 0n],
    query: { enabled: id !== undefined, staleTime: Infinity, retry: 1 },
  });
  return { prizeBps: data?.[0], venue: data?.[1], isPending };
}
