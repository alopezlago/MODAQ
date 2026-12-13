import * as React from "react";
import { observer } from "mobx-react-lite";
import { FocusZone, FocusZoneDirection, memoizeFunction, mergeStyleSets } from "@fluentui/react";

import * as TossupQuestionController from "./TossupQuestionController";
import { IBuzzFeedback, UIState } from "../state/UIState";
import { Bonus, ITossupWord, Tossup } from "../state/PacketState";
import * as RoundTiming from "../scorecard/RoundTiming";
import { QuestionWord } from "./QuestionWord";
import { BuzzMenu } from "./BuzzMenu";
import { Cycle } from "../state/Cycle";
import { Answer } from "./Answer";
import type { IFormattedText } from "../parser/IFormattedText";
import { TossupProtestDialog } from "./dialogs/TossupProtestDialog";
import { CancelButton } from "./CancelButton";
import { AppState } from "../state/AppState";
import { PostQuestionMetadata } from "./PostQuestionMetadata";
import { IGameFormat } from "../state/IGameFormat";
import { BuzzFeedback } from "./BuzzFeedback";
import { PlayerPad } from "./PlayerPad";
import { ReaderFollowerDebug } from "./ReaderFollowerDebug";
import { ReaderFollowerIndicator } from "./ReaderFollowerIndicator";
import { ReaderFollowerSession } from "./ReaderFollowerSession";
import { ErrataButton } from "./ErrataButton";
import { useTiebreakers } from "../contexts/TiebreakerContext";
import { AboveTossupContext } from "../contexts/AboveTossupContext";
import { BelowTossupContext } from "../contexts/BelowTossupContext";
import { FormattedText } from "./FormattedText";
import {
    buildReadingLayout,
    clueLinesOf,
    guideSyllables,
    IGuidedUnit,
    IPhrase,
    IReadingLayout,
    ReadingUnit,
} from "./ClueLines";
import { respellingToIpa } from "./RespellingToIpa";
import {
    IProsodyColors,
    IProsodyScale,
    IProsodyStyle,
    IWordProsody,
    prosodyColors,
    prosodyOf,
    prosodyScale,
    prosodyStyle,
} from "./Prosody";

export const TossupQuestion = observer(function TossupQuestion(props: IQuestionProps): JSX.Element {
    const classes: ITossupQuestionClassNames = getClassNames();
    const tiebreakers = useTiebreakers();

    const selectedWordRef: React.MutableRefObject<null> = React.useRef(null);
    const tossupTextRef: React.MutableRefObject<HTMLDivElement | null> = React.useRef(null);
    const [lastTossup, setLastTossup] = React.useState(props.tossup);

    if (lastTossup !== props.tossup) {
        setLastTossup(props.tossup);
        if (tossupTextRef.current != null) {
            // Reset the scrollbar to go back to the top so they can read from the beginning
            tossupTextRef.current.scrollTop = 0;

            // The new question's words reuse the old ones' elements by position, so a word that had keyboard focus
            // would show its focus box on the same spot in the new question
            const focusedElement: Element | null = document.activeElement;
            if (focusedElement instanceof HTMLElement && tossupTextRef.current.contains(focusedElement)) {
                focusedElement.blur();
            }
        }
    }

    // Follow the reader with the microphone, if it's enabled. Listening starts when the feature is turned on and
    // keeps running from tossup to tossup; only the words being followed change.
    const isReaderFollowingEnabled: boolean = props.appState.uiState.trackReaderWithMicrophone;
    const readerFollowerRestartCount: number = props.appState.uiState.readerFollowerRestartCount;
    const readerFollowerSessionRef: React.MutableRefObject<ReaderFollowerSession | undefined> = React.useRef();
    React.useEffect(() => {
        if (!isReaderFollowingEnabled) {
            return;
        }

        const session: ReaderFollowerSession = new ReaderFollowerSession(props.appState);
        readerFollowerSessionRef.current = session;
        return () => {
            readerFollowerSessionRef.current = undefined;
            session.dispose();
        };
    }, [props.appState, isReaderFollowingEnabled, readerFollowerRestartCount]);

    // Once there's a correct buzz the tossup is over (the reader moves on to the bonus), so stop following it.
    // Wrong buzzes keep the tossup live, so keep following.
    const isTossupOver: boolean = props.cycle.correctBuzz != undefined;
    const gameFormat: IGameFormat = props.appState.activeGame.gameFormat;
    const scorecardOn: boolean = props.appState.uiState.roundScorecard && RoundTiming.isRoundTimingActive();
    React.useEffect(() => {
        readerFollowerSessionRef.current?.setVoiceTracking(scorecardOn);
    }, [scorecardOn, isReaderFollowingEnabled, readerFollowerRestartCount]);
    // Experimental: with the moderator scorecard on, the bonus that follows is followed too, only to time it
    const timedBonus: Bonus | undefined =
        isTossupOver && scorecardOn ? props.appState.activeGame.packet.bonuses[props.bonusIndex] : undefined;
    React.useEffect(() => {
        const session: ReaderFollowerSession | undefined = readerFollowerSessionRef.current;
        if (timedBonus != undefined) {
            session?.setBonus(timedBonus, gameFormat);
        } else {
            session?.setTossup(isTossupOver ? undefined : props.tossup, gameFormat);
        }
    }, [props.tossup, gameFormat, isReaderFollowingEnabled, isTossupOver, readerFollowerRestartCount, timedBonus]);

    const correctBuzzIndex: number = props.cycle.correctBuzz?.marker.position ?? -1;
    const wrongBuzzIndexes: number[] = (props.cycle.wrongBuzzes ?? [])
        .filter((buzz) => buzz.tossupIndex === props.tossupNumber - 1)
        .map((buzz) => buzz.marker.position);

    const words: ITossupWord[] = props.tossup.getWords(props.appState.activeGame.gameFormat);

    // Experimental: each word drawn the way it's said (see Prosody.ts). getWords makes new word objects on every
    // call, so the layout is worked out from these ones, each render; it's a pass over a few hundred words.
    const scale: IProsodyScale | undefined = prosodyScale(props.appState.uiState.prosody);
    const prosody: Map<ITossupWord, IWordProsody> | undefined =
        scale != undefined
            ? prosodyOf(
                  buildReadingLayout(words, gameFormat.powers.map((power) => power.marker))
              )
            : undefined;
    // Colors, unless turned off
    const colors: IProsodyColors | undefined =
        prosody != undefined && props.appState.uiState.prosodyColor
            ? prosodyColors(props.appState.uiState.useDarkMode)
            : undefined;

    // The variable font that carries width and grade, when prosody is on and it's chosen
    const useFlex: boolean = prosody != undefined && props.appState.uiState.prosodyFont;

    // With prosody on, bold means loud, so the packet's power bold isn't drawn. Only the words that are read: the (*)
    // and the end marker stay as they are.
    const unbold = (segments: IFormattedText[]): IFormattedText[] =>
        segments.map((segment) => (segment.bolded ? { ...segment, bolded: false } : segment));

    // The question and its answer line share the variable font
    const flexFont: React.CSSProperties | undefined = useFlex
        ? { fontFamily: `"Prosody Flex", ${props.appState.uiState.fontFamily}` }
        : undefined;

    const wordKey = (word: ITossupWord): string =>
        word.canBuzzOn ? `qw_${word.wordIndex}` : `nqw_${word.nonWordIndex}`;
    const renderWord = (word: ITossupWord, trailingSpace = true): JSX.Element => (
        <QuestionWordWrapper
            key={wordKey(word)}
            correctBuzzIndex={correctBuzzIndex}
            index={word.canBuzzOn ? word.wordIndex : undefined}
            isLastWord={word.canBuzzOn && word.isLastWord}
            selectedWordRef={selectedWordRef}
            trailingSpace={trailingSpace}
            prosodyStyle={
                prosody != undefined
                    ? prosodyStyle(
                          prosody.get(word),
                          scale,
                          colors,
                          useFlex,
                          props.appState.uiState.prosodyPitch
                      )
                    : undefined
            }
            word={prosody?.has(word) ? unbold(word.word) : word.word}
            wrongBuzzIndexes={wrongBuzzIndexes}
            {...props}
        />
    );

    const uiState: UIState = props.appState.uiState;
    const tossupNumber: JSX.Element = <span key="tuNumber">{props.tossupNumber}. </span>;
    let questionWords: React.ReactNode[];
    // Extra class for the question text: the paragraph view with guides above spaces its lines out
    let questionTextLayoutClass: string | undefined;
    const prosodyLines: string | undefined =
        props.appState.uiState.prosody === "expressive" && props.appState.uiState.prosodyPitch
            ? getProsodyClassNames().roomyLines
            : undefined;
    if (!uiState.clueLines && !uiState.pronunciationGuidesAbove) {
        questionWords = [tossupNumber, ...words.map((word) => renderWord(word))];
    } else {
        const guidesAbove: boolean = uiState.pronunciationGuidesAbove;
        const layout: IReadingLayout = buildReadingLayout(
            words,
            gameFormat.powers.map((power) => power.marker)
        );
        const layoutClasses: ILayoutClassNames = getLayoutClassNames(
            uiState.pronunciationGuideColor ?? (uiState.useDarkMode ? "#f2c060" : "#7a4d00"),
            uiState.pronunciationGuideAboveSize
        );

        // In the paragraph view the guide sits in the space between lines, which are spaced out evenly to make room;
        // in clue lines a line with a guide grows to fit it
        const guidesInLeading = !uiState.clueLines;
        if (guidesAbove && guidesInLeading) {
            questionTextLayoutClass = layoutClasses.spacedParagraph;
        }

        const renderGuidedAbove = (unit: IGuidedUnit, spaceAfter: boolean): JSX.Element => {
            // The anchored words are a run at the start; any words between them and the guide follow
            const anchoredCount: number = unit.anchored.filter((value) => value).length;
            const anchoredWords: ITossupWord[] = unit.words.slice(0, anchoredCount);
            const rest: ITossupWord[] = unit.words.slice(anchoredCount);
            // IPA carries its own stress marks, so it isn't split into bold syllables
            const guideContent: JSX.Element[] = uiState.pronunciationGuidesIpa
                ? [
                      <span key="ipa" className={layoutClasses.ipa}>
                          {respellingToIpa(unit.guide)}
                      </span>,
                  ]
                : guideSyllables(unit.guide).map((syllable, index) => (
                      <span key={index} className={syllable.stressed ? layoutClasses.stressed : undefined}>
                          {syllable.text}
                      </span>
                  ));
            return (
                <span key={`guided_${wordKey(unit.words[0])}`} className={layoutClasses.guided}>
                    <span className={guidesInLeading ? layoutClasses.guidedWordsInLeading : layoutClasses.guidedWords}>
                        <span
                            className={`${layoutClasses.guideText} ${
                                guidesInLeading ? layoutClasses.guideOverWords : layoutClasses.guideAtTop
                            }`}
                            aria-hidden="true"
                        >
                            {guideContent}
                        </span>
                        {/* Invisible and no height: only makes the box at least as wide as the guide */}
                        <span className={layoutClasses.guideSizer} aria-hidden="true">
                            {guideContent}
                        </span>
                        <span title={unit.guide}>
                            {anchoredWords.map((word, index) => renderWord(word, index < anchoredWords.length - 1))}
                        </span>
                    </span>
                    {rest.length > 0 ? "\u00a0" : undefined}
                    {rest.map((word, index) => renderWord(word, index < rest.length - 1))}
                    {unit.tail.length > 0 ? <FormattedText segments={unit.tail} /> : undefined}
                    {spaceAfter ? "\u00a0" : undefined}
                </span>
            );
        };
        const renderUnit = (unit: ReadingUnit, spaceAfter: boolean): JSX.Element[] => {
            if (unit.kind === "word") {
                return [renderWord(unit.word, spaceAfter)];
            }

            if (unit.kind === "other" || !guidesAbove) {
                const all: ITossupWord[] = unit.kind === "other" ? unit.words : unit.words.concat(unit.guideWords);
                return all.map((word, index) => renderWord(word, index < all.length - 1 || spaceAfter));
            }

            return [renderGuidedAbove(unit, spaceAfter)];
        };
        const renderUnits = (units: ReadingUnit[], spaceAtEnd: boolean): JSX.Element[] =>
            units.flatMap((unit, index) => renderUnit(unit, index < units.length - 1 || spaceAtEnd));

        if (!uiState.clueLines) {
            questionWords = [tossupNumber, ...renderUnits(layout.units, true)];
            if (layout.end != undefined) {
                questionWords.push(renderWord(layout.end));
            }
        } else {
            const clues: IPhrase[][] = clueLinesOf(layout.units, uiState.clueLinesSplitSentences);
            questionWords = clues.map((clue, clueIndex) => (
                <span
                    key={`clue_${clueIndex}`}
                    className={
                        clue[0]?.midSentence
                            ? `${layoutClasses.clue} ${layoutClasses.clueInSentence}`
                            : layoutClasses.clue
                    }
                >
                    {clueIndex === 0 ? tossupNumber : undefined}
                    {renderUnits(
                        clue.flatMap((phrase) => phrase.units),
                        false
                    )}
                    {clueIndex === clues.length - 1 && layout.end != undefined ? (
                        <> {renderWord(layout.end)}</>
                    ) : undefined}
                </span>
            ));

            // A tossup with no text still needs its end marker to be buzzable
            if (clues.length === 0) {
                questionWords = [tossupNumber, ...(layout.end != undefined ? [renderWord(layout.end)] : [])];
            }
        }
    }

    const throwOutClickHandler: () => void = () => {
        TossupQuestionController.throwOutTossup(
            props.appState,
            props.cycle,
            props.tossupNumber,
            // With host-provided tiebreakers, a throw-out that leaves the packet
            // short automatically subs in the next unused tiebreaker.
            tiebreakers ? () => void tiebreakers.subInIfNeeded() : undefined
        );
    };
    const selectWordFromClickHandler = React.useCallback(
        (event: React.MouseEvent<HTMLDivElement>) =>
            TossupQuestionController.selectWordFromClick(props.appState, event),
        [props.appState]
    );
    // Only on the question being read: the event log's past tossups have nothing new to show.
    const hostBelowTossup: React.ReactNode = React.useContext(BelowTossupContext);
    const hostAboveTossup: React.ReactNode = React.useContext(AboveTossupContext);
    const isBeingRead: boolean =
        props.cycle === props.appState.activeGame.cycles[props.appState.uiState.cycleIndex];
    const belowTossup: React.ReactNode = isBeingRead ? hostBelowTossup : undefined;
    const aboveTossup: React.ReactNode = isBeingRead ? hostAboveTossup : undefined;

    // Need tossuptext/answer in one container, X in the other
    return (
        <div className={`${classes.tossupContainer} tossup`}>
            <TossupProtestDialog appState={props.appState} cycle={props.cycle} />
            <div ref={tossupTextRef}>
                {aboveTossup}
                <FocusZone
                    as="div"
                    className={[classes.tossupQuestionText, questionTextLayoutClass ?? prosodyLines]
                        .filter((name) => name != undefined)
                        .join(" ")}
                    style={flexFont}
                    shouldRaiseClicks={true}
                    direction={FocusZoneDirection.bidirectional}
                    onClick={selectWordFromClickHandler}
                    onDoubleClick={selectWordFromClickHandler}
                >
                    {questionWords}
                </FocusZone>
                {belowTossup}
                {/* The player pad keeps clear of this (see PlayerPadPlacement) */}
                <div data-tossup-answer="true" style={flexFont}>
                    <Answer text={props.tossup.answer} />
                    <PostQuestionMetadata metadata={props.tossup.metadata} />
                </div>
                <PlayerPad appState={props.appState} tossup={props.tossup} />
                <BuzzFeedback appState={props.appState} />
                <ReaderFollowerDebug appState={props.appState} />
            </div>
            <div className={classes.sideButtons}>
                <ErrataButton questionNumber={props.tossupNumber} questionType="tossup" />
                <CancelButton
                    className="throw-out-tossup"
                    tooltip="Throw out tossup"
                    onClick={throwOutClickHandler}
                />
                <ReaderFollowerIndicator uiState={props.appState.uiState} />
            </div>
        </div>
    );
});

// We need to use a wrapper component so we can give it a key. Otherwise, React will complain
const QuestionWordWrapper = observer(function QuestionWordWrapper(props: IQuestionWordWrapperProps) {
    const uiState: UIState = props.appState.uiState;
    const selected: boolean = props.index === uiState.selectedWordIndex;
    const buzzFeedback: IBuzzFeedback | undefined = uiState.buzzFeedback;

    const buzzMenu: JSX.Element | undefined =
        selected && props.index != undefined && uiState.buzzMenuState.visible ? (
            <BuzzMenu
                appState={props.appState}
                bonusIndex={props.bonusIndex}
                cycle={props.cycle}
                isLastWord={props.isLastWord}
                wordIndex={props.index}
                target={props.selectedWordRef}
                tossup={props.tossup}
                tossupNumber={props.tossupNumber}
            />
        ) : undefined;

    return (
        <>
            <QuestionWord
                index={props.index}
                word={props.word}
                selected={props.index === uiState.selectedWordIndex}
                placing={selected && uiState.buzzPointPlacement != undefined}
                flash={
                    buzzFeedback != undefined &&
                    buzzFeedback.position === props.index &&
                    // Only on the question the buzz was recorded on (see IBuzzFeedback.cycleIndex)
                    (buzzFeedback.cycleIndex == undefined ||
                        props.appState.game.cycles[buzzFeedback.cycleIndex] === props.cycle)
                        ? buzzFeedback.kind
                        : undefined
                }
                correct={props.index === props.correctBuzzIndex}
                wrong={props.wrongBuzzIndexes.findIndex((position) => position === props.index) >= 0}
                componentRef={selected ? props.selectedWordRef : undefined}
                style={props.prosodyStyle}
            />
            {buzzMenu}
            {props.trailingSpace === false ? undefined : <>&nbsp;</>}
        </>
    );
});

export interface IQuestionProps {
    appState: AppState;
    bonusIndex: number;
    cycle: Cycle;
    tossup: Tossup;
    tossupNumber: number;
}

interface IQuestionWordWrapperProps {
    appState: AppState;
    bonusIndex: number;
    correctBuzzIndex: number;
    cycle: Cycle;
    index?: number;
    isLastWord: boolean;
    selectedWordRef: React.MutableRefObject<null>;
    tossup: Tossup;
    tossupNumber: number;
    // The non-breaking space after the word. Off where something else follows it directly (a guide's punctuation)
    // or where a normal space should let the line break (between phrases in clue lines).
    trailingSpace?: boolean;
    // Experimental prosody: how the word is drawn to show how it's said
    prosodyStyle?: IProsodyStyle;
    word: IFormattedText[];
    wrongBuzzIndexes: number[];
}

interface ITossupQuestionClassNames {
    tossupContainer: string;
    tossupQuestionText: string;
    sideButtons: string;
}

const getClassNames = (): ITossupQuestionClassNames =>
    mergeStyleSets({
        tossupContainer: {
            paddingLeft: "24px",
            display: "flex",
            justifyContent: "space-between",
        },
        tossupQuestionText: {
            display: "inline-block",
            marginBottom: "0.5em",
        },
        // The errata and throw-out buttons, with the microphone indicator under them when follow-along is on
        sideButtons: {
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
        },
    });

// Expressive prosody raises and lowers words by a fifth of a line; a little more leading keeps them clear of the
// lines above and below. The paragraph view with guides above already has more.
const getProsodyClassNames = memoizeFunction(() =>
    mergeStyleSets({
        roomyLines: {
            lineHeight: "1.6",
        },
    })
);

interface ILayoutClassNames {
    clue: string;
    clueInSentence: string;
    guided: string;
    guidedWords: string;
    guidedWordsInLeading: string;
    guideText: string;
    guideAtTop: string;
    guideOverWords: string;
    spacedParagraph: string;
    stressed: string;
    ipa: string;
    guideSizer: string;
}

// Clue lines and guides above words, after the Round 14 reader preview.
const getLayoutClassNames = memoizeFunction(
    // guideScale: the guide's size relative to the question text
    (guideColor: string, guideScale: number): ILayoutClassNames =>
        mergeStyleSets({
            // Each clue starts a new line, with a hanging indent so clue starts stand out. Inside a clue the text
            // flows like a paragraph, filling each line.
            clue: {
                display: "block",
                paddingLeft: "1.1em",
                textIndent: "-1.1em",
                selectors: {
                    // A little more room between clues than between the lines inside one
                    "& + &": { marginTop: "0.4em" },
                    // Each word is a box of its own, so it would take the clue's negative indent too
                    "& [data-is-focusable='true']": { textIndent: "0" },
                },
            },
            // A clue that carries on the sentence before it: only a sentence starts at the margin, so every line of
            // this one sits at the indent, like a wrapped line
            clueInSentence: {
                textIndent: "0",
            },
            guided: {
                whiteSpace: "nowrap",
            },
            // Room for the guide only where there is one: that line grows, the rest of the question doesn't
            // A guide wider than its words widens the box (see guideSizer); the words sit in the middle and the
            // underline runs the whole width, so the reader sees how far the guide reaches
            guidedWords: {
                position: "relative",
                display: "inline-block",
                textIndent: "0",
                textAlign: "center",
                lineHeight: "normal",
                borderBottom: `2px solid ${guideColor}`,
                paddingTop: `calc(${guideScale} * 1.1em + 0.35em)`,
            },
            // Paragraph view: the box is just the words' height, so the guide can sit right above the letters
            guidedWordsInLeading: {
                position: "relative",
                display: "inline-block",
                textIndent: "0",
                textAlign: "center",
                lineHeight: "normal",
                borderBottom: `2px solid ${guideColor}`,
            },
            // Every line is spaced out the same, whether or not it has a guide, so the text doesn't jump. Words keep
            // their normal height, so a selected or hovered word isn't highlighted the whole height of the line.
            spacedParagraph: {
                // 2.4 with the default 75% guides; bigger guides need more room between lines
                lineHeight: `${1.65 + guideScale}`,
                selectors: {
                    "& [data-is-focusable='true']": { lineHeight: "normal" },
                },
            },
            // Starts at the words' left edge; a guide longer than its words runs past them without pushing the text
            // apart
            guideText: {
                position: "absolute",
                left: 0,
                right: 0,
                textAlign: "center",
                whiteSpace: "nowrap",
                fontSize: `${guideScale}em`,
                // A string: Fluent turns a bare 1 into 1px
                lineHeight: "1",
                fontWeight: 500,
                letterSpacing: "0.01em",
                // The words of a guide ("YO·seff yo·AH·heem") stand clear of each other
                wordSpacing: "0.4em",
                color: guideColor,
                pointerEvents: "none",
                userSelect: "none",
            },
            guideAtTop: {
                top: 0,
            },
            guideOverWords: {
                bottom: "calc(100% - 0.1em)",
            },
            stressed: {
                fontWeight: 800,
            },
            // IPA letters are told apart by small shapes (ɑ/a, ʊ/u): regular weight, no extra spacing
            ipa: {
                fontWeight: 400,
                letterSpacing: 0,
            },
            guideSizer: {
                display: "block",
                height: 0,
                overflow: "hidden",
                visibility: "hidden",
                whiteSpace: "nowrap",
                fontSize: `${guideScale}em`,
                fontWeight: 500,
                letterSpacing: "0.01em",
                wordSpacing: "0.4em",
                // A little past the guide on each side, so its ends don't touch the next word
                padding: "0 0.25em",
            },
        })
);
