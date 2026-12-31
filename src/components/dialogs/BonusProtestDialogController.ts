import { AppState } from "../../state/AppState";
import { Cycle } from "../../state/Cycle";
import { getProtestDetails, getProtestingBonusTeamName } from "./ProtestDialogController";
import { IPendingBonusProtestEvent } from "../../state/UIState";

export function commit(appState: AppState, cycle: Cycle): void {
    const pendingProtestEvent: IPendingBonusProtestEvent | undefined = appState.uiState.pendingBonusProtestEvent;
    if (pendingProtestEvent) {
        const teamName: string = getProtestingBonusTeamName(appState.activeGame, cycle, pendingProtestEvent);
        const existingProtest = cycle.bonusProtests?.find((protest) => {
            return (
                protest.questionIndex === pendingProtestEvent.questionIndex &&
                protest.partIndex === pendingProtestEvent.partIndex
            );
        });

        if (existingProtest) {
            existingProtest.givenAnswer = pendingProtestEvent.givenAnswer;
            existingProtest.reason = pendingProtestEvent.reason;
            existingProtest.teamName = teamName;
            Object.assign(existingProtest, getProtestDetails(pendingProtestEvent));
        } else {
            cycle.addBonusProtest(
                pendingProtestEvent.questionIndex,
                pendingProtestEvent.partIndex,
                pendingProtestEvent.givenAnswer,
                pendingProtestEvent.reason,
                teamName,
                getProtestDetails(pendingProtestEvent)
            );
        }

        appState.uiState.resetPendingBonusProtest();
    }
}

export function changePart(appState: AppState, part: string | number): void {
    appState.uiState.updatePendingBonusProtestPart(part);
}

export function cancel(appState: AppState): void {
    appState.uiState.resetPendingBonusProtest();
}
