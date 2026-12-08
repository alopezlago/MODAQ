import { comparer, IReactionDisposer, reaction } from "mobx";

import { AppState } from "../state/AppState";
import { IErratum } from "../state/IErratum";

/**
 * Keeps the errata in step with the host: adopts the errata the host passes in (uiState.hostErrata), and tells the
 * host about every change the moderator makes (uiState.onErrataChange). Only call this once any saved state has been
 * restored, so the errata saved in localStorage don't overwrite the host's, and so restoring them isn't reported to
 * the host as a change the moderator made.
 * @returns A function that stops watching
 */
export function watchHostErrata(appState: AppState): () => void {
    // Adopt the host's errata now, and again whenever the host passes a new list
    const disposeHostErrataReaction: IReactionDisposer = reaction(
        () => appState.uiState.hostErrata,
        (hostErrata: IErratum[] | undefined) => {
            if (hostErrata != undefined) {
                appState.errata.setErrata(hostErrata);
            }
        },
        { fireImmediately: true }
    );

    // Starting a new game clears errata, since they describe the packet that was just played, so re-seed the host's
    // when that happens -- they're the host's to keep, not the game's.
    const disposeNewGameReaction: IReactionDisposer = reaction(
        () => appState.game.isLoaded,
        (isLoaded: boolean) => {
            const hostErrata: IErratum[] | undefined = appState.uiState.hostErrata;
            if (isLoaded && hostErrata != undefined && appState.errata.errata.length === 0) {
                appState.errata.setErrata(hostErrata);
            }
        }
    );

    // Created after the host's errata were adopted above, so they aren't echoed straight back to the host
    const disposeErrataChangeReaction: IReactionDisposer = reaction(
        () => appState.errata.errata.map((erratum) => ({ ...erratum })),
        (errata: IErratum[]) => appState.uiState.onErrataChange?.(errata),
        { equals: comparer.structural }
    );

    return () => {
        disposeHostErrataReaction();
        disposeNewGameReaction();
        disposeErrataChangeReaction();
    };
}
