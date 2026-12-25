import { AppState } from "../../state/AppState";
import { Cycle } from "../../state/Cycle";
import { ITossupProtestEvent } from "../../state/Events";
import { getProtestDetails } from "./ProtestDialogController";

export function commit(appState: AppState, cycle: Cycle): void {
    const pendingProtestEvent: ITossupProtestEvent | undefined = appState.uiState.pendingTossupProtestEvent;
    if (pendingProtestEvent) {
        const existingProtest = cycle.tossupProtests?.find((protest) => {
            return (
                protest.questionIndex === pendingProtestEvent.questionIndex &&
                protest.teamName === pendingProtestEvent.teamName
            );
        });

        if (existingProtest) {
            existingProtest.givenAnswer = pendingProtestEvent.givenAnswer;
            existingProtest.reason = pendingProtestEvent.reason;
            Object.assign(existingProtest, getProtestDetails(pendingProtestEvent));
        } else {
            cycle.addTossupProtest(
                pendingProtestEvent.teamName,
                pendingProtestEvent.questionIndex,
                pendingProtestEvent.position,
                pendingProtestEvent.givenAnswer,
                pendingProtestEvent.reason,
                getProtestDetails(pendingProtestEvent)
            );
        }

        appState.uiState.resetPendingTossupProtest();
    }
}

export function cancel(appState: AppState): void {
    appState.uiState.resetPendingTossupProtest();
}
