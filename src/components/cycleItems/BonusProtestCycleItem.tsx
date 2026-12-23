import React from "react";
import { observer } from "mobx-react-lite";

import * as CustomProtestDialogController from "../dialogs/CustomProtestDialogController";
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
        props.cycle.removeBonusProtest(props.protest.partIndex);
    };

    const text = `${props.protest.teamName} protests bonus #${props.protest.questionIndex + 1}, part ${
        props.protest.partIndex + 1
    }  (answer given: "${props.protest.givenAnswer}")`;

    // Protests that were submitted to the host can't be removed
    const isSubmitted: boolean = CustomProtestDialogController.isBonusProtestSubmitted(
        appState,
        props.protest.questionIndex,
        props.protest.partIndex
    );
    return <CycleItem text={text} onDelete={isSubmitted ? undefined : deleteHandler} />;
});

export interface IBonusProtestCycleItemProps {
    cycle: Cycle;
    protest: IBonusProtestEvent;
}
