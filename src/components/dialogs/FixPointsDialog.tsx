import * as React from "react";
import { observer } from "mobx-react-lite";
import { DefaultButton, DialogFooter, Dropdown, IDropdownOption, Label, PrimaryButton, Stack, Text } from "@fluentui/react";

import * as GameFormats from "../../state/GameFormats";
import { AppState } from "../../state/AppState";
import { Cycle } from "../../state/Cycle";
import { IBonusAnswerPart, ITossupAnswerEvent } from "../../state/Events";
import { GameState } from "../../state/GameState";
import { ModalVisibilityStatus } from "../../state/ModalVisibilityStatus";
import { useAppState } from "../../contexts/StateContext";
import { ModalDialog } from "./ModalDialog";

const automaticKey = "automatic";

// A packet's bonus can come out with a part missing, so there's always room for the usual three
const minimumBonusParts = 3;

/**
 * What each buzz and bonus part on one question is worth, set by hand: for when the packet or MODAQ got it wrong (a
 * power mark that's missing or in the wrong place, say).
 */
export const FixPointsDialog = observer(function FixPointsDialog(): JSX.Element {
    const appState: AppState = useAppState();
    const cycleIndex: number | undefined = appState.uiState.dialogState.fixPointsCycleIndex;
    const cycle: Cycle | undefined = cycleIndex == undefined ? undefined : appState.game.cycles[cycleIndex];

    return (
        <ModalDialog
            title={`Fix points on question ${(cycleIndex ?? 0) + 1}`}
            visibilityStatus={ModalVisibilityStatus.FixPoints}
            onDismiss={() => appState.uiState.dialogState.hideFixPointsDialog()}
        >
            {cycle && <FixPointsDialogBody key={cycleIndex} appState={appState} cycle={cycle} />}
        </ModalDialog>
    );
});

const FixPointsDialogBody = observer(function FixPointsDialogBody(props: IFixPointsDialogBodyProps): JSX.Element {
    const { appState, cycle } = props;
    const game: GameState = appState.game;
    const buzzes: ITossupAnswerEvent[] = cycle.orderedBuzzes;
    const bonusParts: IBonusAnswerPart[] = cycle.bonusAnswer?.parts ?? [];
    const receivingTeam: string = cycle.bonusAnswer?.receivingTeamName ?? "";

    const [buzzPoints, setBuzzPoints] = React.useState<(number | undefined)[]>(() =>
        buzzes.map((buzz) => buzz.marker.overridePoints)
    );
    const [parts, setParts] = React.useState<IBonusAnswerPart[]>(() =>
        cycle.bonusAnswer == undefined
            ? []
            : Array.from({ length: Math.max(minimumBonusParts, bonusParts.length) }, (_, i) => ({
                  teamName: bonusParts[i]?.teamName ?? "",
                  points: bonusParts[i]?.points ?? 0,
              }))
    );

    const close = (): void => appState.uiState.dialogState.hideFixPointsDialog();
    const save = (): void => {
        buzzes.forEach((buzz, i) => {
            if (buzz.marker.overridePoints !== buzzPoints[i]) {
                cycle.setBuzzPoints(buzz, buzzPoints[i]);
            }
        });

        // Parts the packet doesn't have are only added if somebody scored on them
        const lastScored: number = parts.reduce((last, part, i) => (part.points > 0 ? i : last), -1);
        parts.forEach((part, i) => {
            const current: IBonusAnswerPart | undefined = bonusParts[i];
            if (current == undefined ? i <= lastScored : current.points !== part.points || current.teamName !== part.teamName) {
                cycle.setBonusPartAnswer(i, part.teamName, part.points);
            }
        });
        close();
    };

    const setPart = (index: number, part: IBonusAnswerPart): void =>
        setParts(parts.map((current, i) => (i === index ? part : current)));

    return (
        <>
            <Stack tokens={{ childrenGap: 10 }}>
                {buzzes.map((buzz, i) => {
                    const { name, teamName } = buzz.marker.player;
                    const isCorrect: boolean = buzz.marker.points > 0;
                    const values: number[] = isCorrect
                        ? GameFormats.getTossupValues(game.gameFormat).filter((value) => value > 0)
                        : [...new Set([0, game.gameFormat.negValue])];
                    const options: IDropdownOption[] = [
                        { key: automaticKey, text: `Automatic (${game.getAutomaticBuzzScore(cycle, buzz)})` },
                        ...values.map((value) => ({ key: value, text: `${value}` })),
                    ];
                    return (
                        <Dropdown
                            key={`${teamName}_${name}`}
                            label={`${name}${name === teamName ? "" : ` (${teamName})`}, ${isCorrect ? "correct" : "wrong"}`}
                            options={options}
                            selectedKey={buzzPoints[i] ?? automaticKey}
                            onChange={(_, option) => {
                                const next: number | undefined =
                                    option == undefined || option.key === automaticKey ? undefined : Number(option.key);
                                setBuzzPoints(buzzPoints.map((points, j) => (j === i ? next : points)));
                            }}
                        />
                    );
                })}
                {parts.length > 0 && <Label>{`Bonus, ${receivingTeam}`}</Label>}
                {parts.map((part, i) => (
                    <Stack horizontal={true} key={i} tokens={{ childrenGap: 10 }} verticalAlign="center">
                        <Text styles={{ root: { minWidth: 50 } }}>{`Part ${i + 1}`}</Text>
                        <Dropdown
                            ariaLabel={`Points for part ${i + 1}`}
                            styles={{ root: { minWidth: 80 } }}
                            options={[...new Set([0, 5, 10, 15, 20, part.points])]
                                .sort((left, right) => left - right)
                                .map((value) => ({ key: value, text: `${value}` }))}
                            selectedKey={part.points}
                            onChange={(_, option) => {
                                const points = Number(option?.key ?? 0);
                                setPart(
                                    i,
                                    points === 0
                                        ? { teamName: "", points: 0 }
                                        : { teamName: part.teamName || receivingTeam, points }
                                );
                            }}
                        />
                        {game.gameFormat.bonusesBounceBack && part.points > 0 && (
                            <Dropdown
                                ariaLabel={`Team that scored part ${i + 1}`}
                                styles={{ root: { minWidth: 140 } }}
                                options={game.teamNames.map((name) => ({ key: name, text: name }))}
                                selectedKey={part.teamName}
                                onChange={(_, option) =>
                                    option && setPart(i, { teamName: String(option.key), points: part.points })
                                }
                            />
                        )}
                    </Stack>
                ))}
                <Text variant="small">
                    To change who buzzed, or whether they were right, click the word they buzzed on.
                </Text>
            </Stack>
            <DialogFooter>
                <PrimaryButton text="Save" onClick={save} />
                <DefaultButton text="Cancel" onClick={close} />
            </DialogFooter>
        </>
    );
});

interface IFixPointsDialogBodyProps {
    appState: AppState;
    cycle: Cycle;
}
