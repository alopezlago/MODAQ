import * as React from "react";
import { observer } from "mobx-react-lite";
import {
    DetailsList,
    CheckboxVisibility,
    SelectionMode,
    IColumn,
    Label,
    Text,
    ISelection,
    TooltipHost,
    DirectionalHint,
} from "@fluentui/react";
import { mergeStyleSets } from "@fluentui/react";

import { CycleItemList } from "./cycleItems/CycleItemList";
import { Cycle } from "../state/Cycle";
import { AppState } from "../state/AppState";
import { useAppState } from "../contexts/StateContext";

const numberKey = "number";
const cycleKey = "cycle";

const cellClassName = "ms-List-cell";

// Needed for filling in dummy values into an interface
// eslint-disable-next-line @typescript-eslint/no-empty-function
function dummyFunction() {}

export const EventViewer = observer(function EventViewer(): JSX.Element | null {
    const appState: AppState = useAppState();
    const [lastIndex, setLastIndex] = React.useState<number>(-1);
    const containerRef: React.MutableRefObject<HTMLDivElement | null> = React.useRef(null);

    const classes: IEventViewerClassNames = getClassNames(appState.uiState.isEventLogHidden);

    const activeItemChangedHandler = React.useCallback(
        (item: IEventViewerRow, index?: number) => {
            if (index != undefined) {
                appState.uiState.setCycleIndex(index);
            }
        },
        [appState.uiState]
    );

    const renderColumnHandler = (item?: Cycle, index?: number, column?: IColumn): JSX.Element => {
        if (item === undefined || index === undefined || column === undefined) {
            return <></>;
        }

        return onRenderItemColumn(item, appState, index, column);
    };

    // The questions to list: regulation, plus overtime only once the game is in
    // it. While the score is tied (0-0 at the start of every game) MODAQ counts
    // every question past regulation as a possible tiebreaker, so a 26-question
    // packet listed 26 rows from question 1 when the game will most likely end
    // at 20.
    const playable = appState.activeGame.playableCycles;
    const shownCycles = playable.slice(
        0,
        Math.max(appState.activeGame.gameFormat.regulationTossupCount, appState.uiState.cycleIndex + 1)
    );

    const columns: IColumn[] = [
        {
            key: numberKey,
            fieldName: "number",
            name: "#",
            minWidth: 20,
            maxWidth: 40,
            ariaLabel: "Question number",
            isResizable: true,
            isRowHeader: true,
            data: appState.uiState.cycleIndex,
        },
        {
            key: cycleKey,
            fieldName: "cycle",
            name: "Events",
            minWidth: 80,
            isResizable: true,
            isMultiline: true,
            // We need to pass the scores in, instead of the game, since the callback won't be in a reactive context, so
            // the computed will be recalculated each time
            // TODO: Consider adding autoruns for scores/finalScore so we don't have to consider what context it's run
            // in. Just swapping scores with a scores2 value set during autorun didn't work initially, so it needs more
            // investigation.
            data: appState.activeGame.scores.slice(0, shownCycles.length),
        },
    ];

    // DetailsList doesn't know how to change its selection when the cycle index changes unless we tell it how to select it
    const selection: ISelection = {
        count: 1,
        mode: SelectionMode.single,
        canSelectItem: () => true,
        setChangeEvents: dummyFunction,
        setItems: dummyFunction,
        getItems: () => [],
        getSelection: () => [{}],
        getSelectedIndices: () => [appState.uiState.cycleIndex],
        getSelectedCount: () => 1,
        isRangeSelected: (): boolean => false,
        isAllSelected: () => appState.uiState.cycleIndex === shownCycles.length,
        isIndexSelected: (index) => index === appState.uiState.cycleIndex,
        isKeySelected: () => false,
        setAllSelected: dummyFunction,
        setKeySelected: dummyFunction,
        setIndexSelected: (index: number): void => appState.uiState.setCycleIndex(index),
        selectToKey: dummyFunction,
        selectToIndex: (index: number): void => appState.uiState.setCycleIndex(index),
        toggleAllSelected: dummyFunction,
        toggleKeySelected: dummyFunction,
        toggleIndexSelected: (index: number): void => appState.uiState.setCycleIndex(index),
        toggleRangeSelected: dummyFunction,
    };

    // This makes sure that the selected event is always in view
    if (lastIndex !== appState.uiState.cycleIndex) {
        setLastIndex(appState.uiState.cycleIndex);

        if (containerRef.current !== null) {
            const eventViewerContainer: HTMLDivElement = containerRef.current;
            const selectedCell: Element | undefined = eventViewerContainer.getElementsByClassName(cellClassName)[
                appState.uiState.cycleIndex
            ];
            if (selectedCell != undefined) {
                const eventContainerBoundingRect: DOMRect = eventViewerContainer.getBoundingClientRect();
                const selectedCellBoundingRect: DOMRect = selectedCell.getBoundingClientRect();

                // Scroll the log itself rather than calling scrollIntoView, which walks up and scrolls EVERY
                // scrollable ancestor — the page included. On a tall page (a shootout, where the buzz panel
                // carries the chat and the leaderboard) moving to the next question dragged the whole window
                // down a little each time.
                if (eventContainerBoundingRect.y > selectedCellBoundingRect.y) {
                    eventViewerContainer.scrollTop -= eventContainerBoundingRect.y - selectedCellBoundingRect.y;
                } else if (eventContainerBoundingRect.bottom < selectedCellBoundingRect.bottom) {
                    eventViewerContainer.scrollTop += selectedCellBoundingRect.bottom - eventContainerBoundingRect.bottom;
                }
            }
        }
    }

    // This needs to re-render based on cycleIndex so it can select the current one
    return (
        <div
            className={`${classes.eventViewerContainer} modaq-event-viewer event-viewer`}
            data-is-scrollable="true"
            ref={containerRef}
        >
            <DetailsList
                checkboxVisibility={CheckboxVisibility.hidden}
                selectionMode={SelectionMode.single}
                columns={columns}
                items={shownCycles}
                onActiveItemChanged={activeItemChangedHandler}
                onRenderItemColumn={renderColumnHandler}
                selection={selection}
            />
        </div>
    );
});

function onRenderItemColumn(item: Cycle, appState: AppState, index: number, column: IColumn): JSX.Element {
    switch (column?.key) {
        case numberKey:
            if (index == undefined) {
                return <></>;
            }

            if (column?.data === index) {
                return (
                    <u>
                        <Label>{index + 1}</Label>
                    </u>
                );
            }

            return <Label>{index + 1}</Label>;
        case cycleKey:
            const scores: number[][] = column.data;

            return (
                <>
                    <CycleItemList cycle={item} game={appState.activeGame} />
                    <ScoreLine appState={appState} scores={scores} index={index} />
                </>
            );
        default:
            return <></>;
    }
}

// The running score is a row of bare numbers in team order. That reads fine for
// two teams; at an individual tournament, where every competitor is their own
// team, "(15 - 30 - 45 - -5)" is a puzzle — nothing on screen says which number
// belongs to whom. Hovering (or tabbing to) the line names every one of them and
// says what this question changed.
const ScoreLine = observer(function ScoreLine(props: {
    appState: AppState;
    scores: number[][];
    index: number;
}): JSX.Element {
    const { appState, scores, index } = props;
    const classes: IEventViewerClassNames = getClassNames(appState.uiState.isEventLogHidden);
    const current: number[] = scores[index] ?? [];
    const previous: number[] | undefined = index > 0 ? scores[index - 1] : undefined;
    const teamNames: string[] = appState.game.teamNames;

    const rows: JSX.Element[] = teamNames.map((name, i) => {
        const total: number = current[i] ?? 0;
        const change: number = total - (previous?.[i] ?? 0);
        return (
            <tr key={`${name}_${i}`}>
                <td className={classes.tooltipName}>{name}</td>
                <td className={classes.tooltipScore}>{total}</td>
                <td className={classes.tooltipChange}>{change === 0 ? "" : change > 0 ? `+${change}` : `${change}`}</td>
            </tr>
        );
    });

    return (
        <TooltipHost
            content={undefined}
            directionalHint={DirectionalHint.rightCenter}
            tooltipProps={{
                onRenderContent: () => (
                    <div>
                        <div className={classes.tooltipTitle}>{`Score after question ${index + 1}`}</div>
                        <table className={classes.tooltipTable}>
                            <tbody>{rows}</tbody>
                        </table>
                    </div>
                ),
            }}
        >
            <Text className={classes.scoreLine}>{scoreLineText(appState, teamNames, current, previous)}</Text>
        </TooltipHost>
    );
});

// Two teams: the running score, "(40 · 25)". A dot, not a hyphen, between them, and a real minus sign, so a
// negative score never reads as part of the separator ("(-10 - 35)" was hard to read). Every competitor for themselves (a shootout, IPNCT): twenty numbers,
// nearly all of them 0, is unreadable — so just the people this question moved, with where it left them, in team
// order: "Ann 15 · Bo −5". The tooltip still lists everyone.
function scoreLineText(appState: AppState, teamNames: string[], current: number[], previous: number[] | undefined): string {
    if (!appState.game.isIndividualGame) {
        return `(${current.map((n) => (n < 0 ? `−${-n}` : String(n))).join(" · ")})`;
    }

    const moved: string[] = [];
    teamNames.forEach((name, i) => {
        const total: number = current[i] ?? 0;
        if (total !== (previous?.[i] ?? 0)) {
            moved.push(`${name} ${total < 0 ? `−${-total}` : total}`);
        }
    });
    return moved.length > 0 ? moved.join(" · ") : "No change";
}

interface IEventViewerClassNames {
    eventViewerContainer: string;
    scoreLine: string;
    tooltipChange: string;
    tooltipName: string;
    tooltipScore: string;
    tooltipTable: string;
    tooltipTitle: string;
}

interface IEventViewerRow {
    number: JSX.Element;
    cycle: JSX.Element;
}

const getClassNames = (isHidden: boolean): IEventViewerClassNames =>
    mergeStyleSets({
        eventViewerContainer: {
            border: "1px black solid",
            maxHeight: "90vh",
            overflowY: "auto",
            display: isHidden ? "none" : undefined,
        },
        // Dotted underline and a help cursor: the line is worth hovering, and
        // nothing else here is.
        scoreLine: {
            borderBottom: "1px dotted",
            cursor: "help",
        },
        tooltipTitle: {
            fontWeight: 600,
            marginBottom: 4,
        },
        tooltipTable: {
            borderCollapse: "collapse",
        },
        tooltipName: {
            paddingRight: 12,
            whiteSpace: "nowrap",
        },
        tooltipScore: {
            textAlign: "right",
            fontWeight: 600,
            whiteSpace: "nowrap",
        },
        tooltipChange: {
            textAlign: "right",
            paddingLeft: 8,
            whiteSpace: "nowrap",
        },
    });
