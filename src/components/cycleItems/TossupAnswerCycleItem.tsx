import React from "react";
import { observer } from "mobx-react-lite";

import { Cycle } from "../../state/Cycle";
import { ITossupAnswerEvent } from "../../state/Events";
import { CycleItem } from "./CycleItem";
import { GameState } from "../../state/GameState";
import { AppState } from "../../state/AppState";
import { useAppState } from "../../contexts/StateContext";

export const TossupAnswerCycleItem = observer(function TossupAnswerCycleItem(
    props: ITossupAnswerCycleItemProps
): JSX.Element {
    const appState: AppState = useAppState();
    const deleteHandler = () => {
        if (props.buzz.marker.points > 0) {
            props.cycle.removeCorrectBuzz();
        } else {
            props.cycle.removeWrongBuzz(props.buzz.marker.player, props.game.gameFormat);
        }
    };

    // What the buzz actually scored, by the same call the score is added up with
    const points: number = props.game.getBuzzScore(props.cycle, props.buzz);
    const byHand: string = props.buzz.marker.overridePoints == undefined ? "" : ", set by hand";
    const buzzDescription = `for ${points} ${props.buzz.marker.points > 0 ? "✓" : "✗"}${byHand}`;

    // A one-player team (a shootout, IPNCT) is just the name: "Ann (Ann)" said it twice.
    const { name, teamName } = props.buzz.marker.player;
    const text = `${name}${teamName === name ? "" : ` (${teamName})`} ${buzzDescription}`;
    return (
        <CycleItem
            text={text}
            onDelete={deleteHandler}
            onEdit={() => appState.uiState.dialogState.showFixPointsDialog(props.game.cycles.indexOf(props.cycle))}
            editTooltip="Fix points"
        />
    );
});

export interface ITossupAnswerCycleItemProps {
    cycle: Cycle;
    buzz: ITossupAnswerEvent;
    game: GameState;
}
