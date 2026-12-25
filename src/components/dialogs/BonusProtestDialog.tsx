import * as React from "react";
import { observer } from "mobx-react-lite";

import * as BonusProtestDialogController from "./BonusProtestDialogController";
import { ProtestDialogBase } from "./ProtestDialogBase";
import { Cycle } from "../../state/Cycle";
import { Bonus } from "../../state/PacketState";
import { AppState } from "../../state/AppState";
import { ModalVisibilityStatus } from "../../state/ModalVisibilityStatus";
import { IPendingBonusProtestEvent } from "../../state/UIState";

export const BonusProtestDialog = observer(function BonusProtestDialog(props: IBonusProtestDialogProps): JSX.Element {
    const submitHandler = React.useCallback(() => BonusProtestDialogController.commit(props.appState, props.cycle), [
        props.appState,
        props.cycle,
    ]);
    const hideDialogHandler = (): void => BonusProtestDialogController.cancel(props.appState);

    const protestEvent: IPendingBonusProtestEvent | undefined = props.appState.uiState.pendingBonusProtestEvent;
    if (protestEvent == undefined) {
        // We shouldn't be showing anything if there's no pending bonus protest. Return undefined.
        return <></>;
    }

    return (
        <ProtestDialogBase
            appState={props.appState}
            hideDialog={hideDialogHandler}
            onSubmit={submitHandler}
            target={{ type: "bonus", cycle: props.cycle, event: protestEvent }}
            visibilityStatus={ModalVisibilityStatus.BonusProtest}
        />
    );
});

export interface IBonusProtestDialogProps {
    appState: AppState;
    bonus: Bonus;
    cycle: Cycle;
}
