import * as React from "react";
import { observer } from "mobx-react-lite";

import type { IFormattedText } from "../parser/IFormattedText";
import { ITossupWord, Tossup } from "../state/PacketState";
import { IGameFormat } from "../state/IGameFormat";
import { useAppState } from "../contexts/StateContext";
import { AppState } from "../state/AppState";
import { buildReadingLayout } from "./ClueLines";
import { IProsodyColors, IProsodyScale, IWordProsody, prosodyColors, prosodyOf, prosodyScale, prosodyStyle } from "./Prosody";
import { QuestionWord } from "./QuestionWord";

/**
 * A bonus's lead-in or part drawn the way the Prosody view draws a tossup: word by word, with weight, width, color and
 * room after the word for pauses. Used in place of FormattedText while the view is on (see TossupQuestion for the
 * tossup's own).
 */
export const ProsodyBonusText = observer(function ProsodyBonusText(props: IProsodyBonusTextProps): JSX.Element | null {
    const appState: AppState = useAppState();
    const uiState = appState.uiState;

    // The end marker the tossup adds is dropped: a bonus has none
    const words: ITossupWord[] = React.useMemo(
        () => new Tossup(props.text, "").getWords(props.gameFormat).slice(0, -1),
        [props.text, props.gameFormat]
    );

    const scale: IProsodyScale | undefined = prosodyScale(uiState.prosody);
    if (scale == undefined) {
        return null;
    }

    const prosody: Map<ITossupWord, IWordProsody> = prosodyOf(
        buildReadingLayout(words, [])
    );
    // A bonus that isn't in play is dimmed, so no hue on it
    const colors: IProsodyColors | undefined =
        uiState.prosodyColor && !props.disabled ? prosodyColors(uiState.useDarkMode) : undefined;
    const useFlex: boolean = uiState.prosodyFont;
    const flexFont: React.CSSProperties | undefined = useFlex
        ? { fontFamily: `"Prosody Flex", ${uiState.fontFamily}` }
        : undefined;

    // Bold means loud in this view, so the packet's bold isn't drawn on the words that are read
    const unbold = (segments: IFormattedText[]): IFormattedText[] =>
        segments.map((segment) => (segment.bolded ? { ...segment, bolded: false } : segment));

    return (
        <span className={props.className} style={flexFont}>
            {props.prefix}
            {words.map((word, index) => (
                <React.Fragment key={index}>
                    <QuestionWord
                        index={undefined}
                        word={prosody.has(word) ? unbold(word.word) : word.word}
                        style={prosodyStyle(prosody.get(word), scale, colors, useFlex, uiState.prosodyPitch)}
                    />
                    {index === words.length - 1 ? undefined : <>&nbsp;</>}
                </React.Fragment>
            ))}
        </span>
    );
});

export interface IProsodyBonusTextProps {
    text: string;
    gameFormat: IGameFormat;
    className?: string;
    disabled?: boolean;
    // Shown before the first word, not read (the bonus number)
    prefix?: string;
}
