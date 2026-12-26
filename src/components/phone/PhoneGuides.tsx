import * as React from "react";
import { observer } from "mobx-react-lite";

import * as FormattedTextParser from "../../parser/FormattedTextParser";
import * as PacketState from "../../state/PacketState";
import { IFormattedText } from "../../parser/IFormattedText";
import { useAppState } from "../../contexts/StateContext";
import { IGameFormat } from "../../state/IGameFormat";
import { ITossupWord } from "../../state/PacketState";
import { UIState } from "../../state/UIState";
import { buildReadingLayout, guideSyllables, IGuidedUnit, ReadingUnit } from "../ClueLines";
import { FormattedText } from "../FormattedText";
import { respellingToIpa } from "../RespellingToIpa";

/** What changes how much room the pronunciation guides take */
export function getGuideKey(uiState: UIState): string {
    return uiState.pronunciationGuidesAbove
        ? `above/${uiState.pronunciationGuideAboveSize}/${uiState.pronunciationGuidesIpa}`
        : "after";
}

/** Words with their pronunciation guide small above them. Only the line it's on grows to make room. */
export const GuidedWords = observer(function GuidedWords(props: IGuidedWordsProps): JSX.Element {
    const uiState: UIState = useAppState().uiState;
    const { unit } = props;
    // The guide covers a run at the start; words between them and the guide follow
    const covered: number = unit.anchored.filter((value) => value).length;
    const rest: ITossupWord[] = unit.words.slice(covered);
    const tail: JSX.Element | undefined = unit.tail.length > 0 ? <FormattedText segments={unit.tail} /> : undefined;
    const color: string | undefined = uiState.pronunciationGuideColor;
    const spaced = (words: ITossupWord[]): JSX.Element[] =>
        words.map((word, index) => (
            <React.Fragment key={index}>
                {index > 0 ? " " : undefined}
                {props.renderWord(word)}
            </React.Fragment>
        ));
    return (
        <>
            <span className="mq-ph-nowrap">
                <span className="mq-ph-guided" title={unit.guide}>
                    <span
                        className="mq-ph-guide"
                        data-guide={props.guideFor}
                        style={{ fontSize: `${uiState.pronunciationGuideAboveSize}em`, color }}
                    >
                        {uiState.pronunciationGuidesIpa
                            ? respellingToIpa(unit.guide)
                            : guideSyllables(unit.guide).map((syllable, index) =>
                                  syllable.stressed ? <b key={index}>{syllable.text}</b> : syllable.text
                              )}
                    </span>
                    <span className="mq-ph-guided-words" style={{ borderColor: color }}>
                        {spaced(unit.words.slice(0, covered))}
                    </span>
                </span>
                {rest.length === 0 ? tail : undefined}
            </span>
            {rest.length > 0 && (
                <>
                    {" "}
                    {spaced(rest)}
                    {tail}
                </>
            )}
        </>
    );
});

export interface IGuidedWordsProps {
    unit: IGuidedUnit;
    renderWord: (word: ITossupWord) => JSX.Element;

    /** The word a tap on the guide means */
    guideFor?: number;
}

/** Bonus text or an answer line, with its guides where the reader wants them */
export const PhoneText = observer(function PhoneText(props: { text: string; gameFormat: IGameFormat }): JSX.Element {
    const uiState: UIState = useAppState().uiState;
    const { text, gameFormat } = props;
    const isAbove: boolean = uiState.pronunciationGuidesAbove;
    const units: ReadingUnit[] | undefined = React.useMemo(() => {
        const all: ReadingUnit[] = isAbove ? toUnits(text, gameFormat) : [];
        return all.some((unit) => unit.kind === "guided") ? all : undefined;
    }, [text, gameFormat, isAbove]);
    const segments: IFormattedText[] = React.useMemo(() => PacketState.getBonusWords(text, gameFormat), [text, gameFormat]);
    if (units == undefined) {
        return (
            <>
                {segments.map((segment, index) =>
                    segment.pronunciation === true ? (
                        <span key={index} className="mq-ph-aside">
                            <FormattedText segments={[segment]} />
                        </span>
                    ) : (
                        <FormattedText key={index} segments={[segment]} />
                    )
                )}
            </>
        );
    }

    const plainWord = (word: ITossupWord): JSX.Element => <FormattedText segments={word.word} />;
    return (
        <>
            {units.map((unit, index) => (
                <React.Fragment key={index}>
                    {unit.kind === "guided" ? (
                        <GuidedWords unit={unit} renderWord={plainWord} />
                    ) : unit.kind === "word" ? (
                        plainWord(unit.word)
                    ) : (
                        <span className="mq-ph-aside">
                            <FormattedText segments={unit.words.flatMap((word) => word.word)} />
                        </span>
                    )}{" "}
                </React.Fragment>
            ))}
        </>
    );
});

function toUnits(text: string, gameFormat: IGameFormat): ReadingUnit[] {
    const words: ITossupWord[] = FormattedTextParser.splitFormattedTextIntoWords(text, {
        pronunciationGuideMarkers: gameFormat.pronunciationGuideMarkers,
    })
        .filter((word) => word.some((segment) => segment.text.trim() !== ""))
        .map((word, index) =>
            word[0].pronunciation === true
                ? { word, textIndex: index, nonWordIndex: index, canBuzzOn: false }
                : { word, textIndex: index, wordIndex: index, isLastWord: false, canBuzzOn: true }
        );
    return buildReadingLayout(words, []).units;
}
