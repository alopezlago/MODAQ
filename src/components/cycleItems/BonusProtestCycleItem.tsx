import React from "react";
import { observer } from "mobx-react-lite";

import { useAppState } from "../../contexts/StateContext";
import { AppState } from "../../state/AppState";
import { Cycle } from "../../state/Cycle";
import { IBonusProtestEvent } from "../../state/Events";
import { CycleItem } from "./CycleItem";

export const BonusProtestCycleItem = observer(function BonusProtestCycleItem(
    props: IBonusProtestCycleItemProps
): JSX.Element {
    const appState: AppState = useAppState();
    const deleteHandler = () => {
        if (appState.uiState.isSubmittedProtest(props.protest)) {
            appState.uiState.showRemoveBonusProtestDialog(props.cycle, props.protest.partIndex);
            return;
        }

        props.cycle.removeBonusProtest(props.protest.partIndex);
    };

    const text = `${props.protest.teamName} protests bonus #${props.protest.questionIndex + 1}, part ${
        props.protest.partIndex + 1
    }  (answer given: "${props.protest.givenAnswer}")`;

    return <CycleItem text={text} onDelete={deleteHandler} />;
});

export interface IBonusProtestCycleItemProps {
    cycle: Cycle;
    protest: IBonusProtestEvent;
}
