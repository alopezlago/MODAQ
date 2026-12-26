import { GameState } from "../../state/GameState";
import { Player } from "../../state/TeamState";

/** Points as they're said on a ruling: "+15", "−5", "0" */
export function signed(points: number): string {
    return points > 0 ? `+${points}` : points < 0 ? `−${-points}` : "0";
}

/** Points as a total: "−5", with a real minus sign */
export const plain = (points: number): string => String(points).replace("-", "−");

/** What each player has scored on tossups */
export function getPlayerPoints(game: GameState): (player: Player) => number {
    const points: Map<string, number> = new Map();
    const key = (player: { name: string; teamName: string }): string => JSON.stringify([player.teamName, player.name]);
    for (const cycle of game.playableCycles) {
        for (const buzz of cycle.orderedBuzzes) {
            const player: string = key(buzz.marker.player);
            points.set(player, (points.get(player) ?? 0) + game.getBuzzScore(cycle, buzz));
        }
    }

    return (player) => points.get(key(player)) ?? 0;
}
