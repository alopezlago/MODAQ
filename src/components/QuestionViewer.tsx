import React from "react";
import { observer } from "mobx-react-lite";

import * as CycleChooserController from "./CycleChooserController";
import { UIState } from "../state/UIState";
import { GameState } from "../state/GameState";
import { TossupQuestion } from "./TossupQuestion";
import { BonusQuestion } from "./BonusQuestion";
import { Cycle } from "../state/Cycle";
import {
    ISeparatorStyles,
    IStackStyles,
    memoizeFunction,
    mergeStyleSets,
    PrimaryButton,
    Separator,
    Stack,
    StackItem,
} from "@fluentui/react";
import { AppState } from "../state/AppState";
import { useAppState } from "../contexts/StateContext";
import { useTiebreakers } from "../contexts/TiebreakerContext";
import * as GameFormats from "../state/GameFormats";

const separatorStyles: Partial<ISeparatorStyles> = {
    root: {
        margin: "15px 10px",
    },
};

export const QuestionViewer = observer(function QuestionViewer() {
    const appState: AppState = useAppState();
    const tiebreakers = useTiebreakers();
    const fontSize: number = appState.uiState.questionFontSize;
    const fontFamily: string = appState.uiState.fontFamily;
    const classes: IQuestionViewerClassNames = getClassNames(appState.uiState.questionFontColor, fontSize);
    const game: GameState = appState.activeGame;
    const uiState: UIState = appState.uiState;

    // Optionally bring the bonus into view when the tossup on screen is marked correct. Only a change on the same
    // question counts, so loading a game or moving to a question that was already answered doesn't scroll.
    // Having scrolled down to bonuses, moving to another question (Previous / Next) brings its tossup back to the
    // top, or the reader would land partway down the next question.
    const bonusRef: React.MutableRefObject<HTMLDivElement | null> = React.useRef(null);
    const tossupRef: React.MutableRefObject<HTMLDivElement | null> = React.useRef(null);
    const currentCycle: Cycle | undefined = game.playableCycles[uiState.cycleIndex];
    const hasCorrectBuzz: boolean = currentCycle?.correctBuzz != undefined;
    const lastSeen: React.MutableRefObject<{ cycle: Cycle | undefined; correct: boolean }> = React.useRef({
        cycle: currentCycle,
        correct: hasCorrectBuzz,
    });
    const scrollToBonus: boolean = uiState.scrollToBonusOnCorrect && !uiState.oneQuestionAtATime;
    React.useEffect(() => {
        const previous = lastSeen.current;
        lastSeen.current = { cycle: currentCycle, correct: hasCorrectBuzz };
        if (!scrollToBonus) {
            return;
        }
        if (previous.cycle === currentCycle) {
            if (!previous.correct && hasCorrectBuzz) {
                bonusRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }
        } else if (previous.cycle != undefined && currentCycle != undefined) {
            // Straight there, not smooth: stepping through questions shouldn't animate each one.
            tossupRef.current?.scrollIntoView({ behavior: "auto", block: "start" });
        }
    }, [currentCycle, hasCorrectBuzz, scrollToBonus]);

    // The question being read can outlive the game it belonged to for a moment:
    // load a 20-question packet while sitting on question 23 of a 23-question
    // one and this index is past the end until something puts it back. Drawing
    // nothing for that one render is the difference between a reader seeing
    // their next packet and seeing "Something went wrong" — the clamp in
    // ModaqControl fixes the index straight after.
    const cycle: Cycle | undefined = game.playableCycles[uiState.cycleIndex];
    if (cycle == undefined) {
        return null;
    }
    const tossupIndex: number = game.getTossupIndex(uiState.cycleIndex);
    const bonusIndex: number = game.getBonusIndex(uiState.cycleIndex);

    // Unfortunately StackItems reset the font, so we have to override the font there
    const stackItemStyles: IStackStyles = {
        root: {
            fontFamily,
            fontSize,
        },
    };

    // Reading one question at a time, the reader sees either the tossup or its bonus, never both. Which one is up
    // is the step Previous/Next left them on.
    const oneQuestionAtATime: boolean = uiState.oneQuestionAtATime;
    const isOnBonus: boolean = CycleChooserController.isOnBonus(appState);
    const showTossup: boolean = !oneQuestionAtATime || !isOnBonus;
    // Tossup-only formats like IPNCT have no bonus, so neither it nor the separator above it belongs on screen
    const showBonus: boolean = (!oneQuestionAtATime || isOnBonus) && GameFormats.hasBonuses(game.gameFormat);

    let bonus: JSX.Element | null = null;
    const bonusInPlay: boolean = cycle.correctBuzz != undefined;
    if (!showBonus) {
        bonus = null;
    } else if (bonusIndex < 0 || bonusIndex >= game.packet.bonuses.length) {
        // TODO: Allow users to add more bonuses (maybe by appending to a packet)
        bonus = (
            <div>
                No more bonuses available. You will need to get some bonuses elsewhere, and tally this score elsewhere.
            </div>
        );
    } else if (
        !game.gameFormat.overtimeIncludesBonuses &&
        uiState.cycleIndex >= game.gameFormat.regulationTossupCount
    ) {
        bonus = <div>No bonuses during overtime.</div>;
    } else if (!uiState.hideBonusOnDeadTossup || cycle.correctBuzz != undefined) {
        bonus = (
            <BonusQuestion
                appState={appState}
                bonus={game.packet.bonuses[bonusIndex]}
                bonusIndex={bonusIndex}
                cycle={cycle}
                inPlay={bonusInPlay}
            />
        );
    }

    let tossup: JSX.Element | null = null;
    if (!showTossup) {
        tossup = null;
    } else if (tossupIndex >= 0 && tossupIndex < game.packet.tossups.length) {
        tossup = (
            <TossupQuestion
                appState={appState}
                bonusIndex={bonusIndex}
                tossupNumber={tossupIndex + 1}
                cycle={cycle}
                tossup={game.packet.tossups[tossupIndex]}
            />
        );
    } else if (tiebreakers != undefined) {
        // The host has tiebreaker questions available: offer them right here
        // instead of a dead end (subInIfNeeded appends the next unused one).
        tossup = (
            <div>
                <p>No more tossups available in the packet.</p>
                <PrimaryButton text="Add the next tiebreaker question" onClick={() => tiebreakers.subInIfNeeded()} />
            </div>
        );
    } else {
        // TODO: Move this and the bonus error message inside the components? Then it would be styled properly
        tossup = (
            <div>
                No more tossups available. You will need to get tiebreaker questions, and tally this score elsewhere.
            </div>
        );
    }

    // TODO: Handle the case where tossup is undefined. Alternatively, we need to disable the throw out question button
    // when we're on the last tossup.
    // This also means we need a way to import more questions when we need tiebreakers.

    return (
        <div className={classes.questionViewer}>
            <Stack>
                {showTossup && (
                    <StackItem styles={stackItemStyles}>
                        <div ref={tossupRef}>{tossup}</div>
                    </StackItem>
                )}
                {/* The separator divides the two questions, so it only belongs when both are on screen */}
                {showTossup && showBonus && (
                    <StackItem>
                        <Separator styles={separatorStyles} />
                    </StackItem>
                )}
                {showBonus && (
                    <StackItem styles={stackItemStyles}>
                        <div ref={bonusRef} data-bonus="true">
                            {bonus}
                        </div>
                    </StackItem>
                )}
            </Stack>
        </div>
    );
});

interface IQuestionViewerClassNames {
    questionViewer: string;
    separator: string;
}

const getClassNames = memoizeFunction(
    (fontColor: string | undefined, fontSize: number): IQuestionViewerClassNames =>
        mergeStyleSets({
            questionViewer: {
                border: "1px solid darkgray",
                padding: "5px 10px",
                fontSize,
                color: fontColor,
                lineHeight: "1.4",
            },
            separator: {
                borderTop: "1px dotted black",
                margin: "10px 0",
            },
        })
);
