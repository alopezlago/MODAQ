import React from "react";
import { observer } from "mobx-react-lite";

import * as CustomProtestDialogController from "../dialogs/CustomProtestDialogController";
import { useAppState } from "../../contexts/StateContext";
import { AppState } from "../../state/AppState";
import { Cycle } from "../../state/Cycle";
import { ITossupProtestEvent } from "../../state/Events";
import { CycleItem } from "./CycleItem";

export const TossupProtestCycleItem = observer(function TossupProtestCycleItem(
    props: ITossupProtestCycleItemProps
): JSX.Element {
    const appState: AppState = useAppState();
    const deleteHandler = () => {
        props.cycle.removeTossupProtest(props.protest.teamName);
    };

    // If the buzz was correct, the team isn't protesting themselves. To futureproof us from dealing with the 3+
    // team case, call it "the other team"
    const teamName: string =
        props.cycle.correctBuzz?.marker.player.teamName === props.protest.teamName
            ? "The other team"
            : props.protest.teamName;

    const text = `${teamName} protests tossup #${props.protest.questionIndex + 1} at word ${
        props.protest.position + 1
    } (answer given: "${props.protest.givenAnswer}")`;
    // Protests that were submitted to the host can't be removed
    const isSubmitted: boolean = CustomProtestDialogController.isTossupProtestSubmitted(
        appState,
        props.protest.questionIndex,
        props.protest.teamName
    );
    return <CycleItem text={text} onDelete={isSubmitted ? undefined : deleteHandler} />;
});

export interface ITossupProtestCycleItemProps {
    cycle: Cycle;
    protest: ITossupProtestEvent;
}
