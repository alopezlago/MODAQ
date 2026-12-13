// Experimental (moderator scorecard): feeds RoundTiming from the game as the moderator plays it -- the question on
// screen, rulings entered on it, bonus parts scored, and buzzes recognized by hand. Returns a disposer.

import { comparer, reaction } from "mobx";

import * as RoundTiming from "./RoundTiming";
import { AppState } from "../state/AppState";
import { Cycle } from "../state/Cycle";
import * as GameFormats from "../state/GameFormats";

export function watchRoundTiming(appState: AppState): () => void {
    // Reads the length first: MobX doesn't track an index past the end, so a watch started before the game's cycles
    // exist would otherwise never hear about them
    const currentCycle = (): Cycle | undefined => {
        const cycles: Cycle[] = appState.game.cycles;
        const cycleIndex: number = appState.uiState.cycleIndex;
        return cycleIndex < cycles.length ? cycles[cycleIndex] : undefined;
    };
    const rulingCountOf = (cycle: Cycle | undefined): number =>
        cycle == undefined ? 0 : (cycle.correctBuzz ? 1 : 0) + (cycle.wrongBuzzes?.length ?? 0);

    let manualBuzz: { cycleIndex: number; rulings: number } | undefined;

    const disposers: (() => void)[] = [
        // Game format (whether bonuses are played in this round)
        reaction(
            () => [appState.uiState.roundScorecard, appState.game.isLoaded, GameFormats.hasBonuses(appState.game.gameFormat)] as const,
            ([on, isLoaded, hasBonuses]) => {
                if (on && isLoaded) {
                    RoundTiming.recordGameFormat(hasBonuses);
                }
            },
            { fireImmediately: true }
        ),
        // The question on screen
        reaction(
            () => [appState.uiState.roundScorecard, appState.game.isLoaded, appState.uiState.cycleIndex] as const,
            ([on, isLoaded, cycleIndex], previous) => {
                if (on && isLoaded) {
                    if (previous != undefined && previous[0] && previous[1] && cycleIndex > previous[2]) {
                        RoundTiming.recordQuestionLeft(previous[2]);
                    }
                    RoundTiming.recordQuestionShown(cycleIndex, appState.game.getTossupIndex(cycleIndex) + 1);
                }
            },
            { fireImmediately: true }
        ),
        // Rulings entered on it. Compared by value: a co-reader's change rebuilds the cycle objects
        reaction(
            () => {
                const cycle: Cycle | undefined = currentCycle();
                return {
                    cycleIndex: appState.uiState.cycleIndex,
                    correct:
                        cycle?.correctBuzz != undefined
                            ? { position: cycle.correctBuzz.marker.position, points: cycle.correctBuzz.marker.points }
                            : undefined,
                    wrong: (cycle?.wrongBuzzes ?? []).map((buzz) => ({
                        position: buzz.marker.position,
                        points: buzz.marker.points,
                    })),
                    parts: (cycle?.bonusAnswer?.parts ?? []).map((part) => part.points),
                };
            },
            (next, previous) => {
                if (previous == undefined || next.cycleIndex !== previous.cycleIndex) {
                    return;
                }

                if (next.wrong.length > previous.wrong.length) {
                    const lastWrong = next.wrong[next.wrong.length - 1];
                    RoundTiming.recordRuling(false, lastWrong.position, lastWrong.points);
                }
                if (
                    next.correct != undefined &&
                    (previous.correct == undefined ||
                        next.correct.position !== previous.correct.position ||
                        next.correct.points !== previous.correct.points)
                ) {
                    RoundTiming.recordRuling(true, next.correct.position, next.correct.points);
                }
                next.parts.forEach((points, index) => {
                    if (previous.parts.length > 0 && points !== previous.parts[index]) {
                        RoundTiming.recordBonusPartScored(index, points);
                    }
                });
            },
            { equals: comparer.structural }
        ),
        // A buzz recognized by hand: Space, or the buzz menu opening. Closing it without a ruling records a cancel
        // so an accidental click or Escape doesn't inflate the next buzz's wait time.
        reaction(
            () => appState.uiState.buzzPointPlacement != undefined || appState.uiState.buzzMenuState.visible,
            (recognizing) => {
                const cycleIndex: number = appState.uiState.cycleIndex;
                const rulings: number = rulingCountOf(currentCycle());
                if (recognizing) {
                    manualBuzz = { cycleIndex, rulings };
                    RoundTiming.recordBuzzRecognized("manual");
                } else {
                    if (manualBuzz != undefined && manualBuzz.cycleIndex === cycleIndex && rulings === manualBuzz.rulings) {
                        RoundTiming.recordBuzzCleared("manual");
                    }
                    manualBuzz = undefined;
                }
            }
        ),
    ];
    return () => disposers.forEach((dispose) => dispose());
}
