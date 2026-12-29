import * as React from "react";
import { observer } from "mobx-react-lite";

import { IBonusAnswerPart } from "../../state/Events";
import { AppState } from "../../state/AppState";
import { Cycle } from "../../state/Cycle";
import { IGameFormat } from "../../state/IGameFormat";
import { Bonus, BonusPart } from "../../state/PacketState";
import { IBonusText } from "../RepeatedGuides";
import { useBonusText } from "../useBonusText";
import { PhoneText } from "./PhoneGuides";

// An answer line this long gets the full width under the buttons
const longAnswer = 130;

/** Whether anyone has ruled on a bonus part: MODAQ leaves the team of an unread part blank */
export function isPartMarked(part: IBonusAnswerPart | undefined): boolean {
    return part != undefined && (part.points > 0 || part.teamName !== "");
}

/** The bonus as a packet prints it, each answer under its part, with a cross and a check to rule on it. */
export const PhoneBonus = observer(function PhoneBonus(props: IPhoneBonusProps): JSX.Element {
    const { bonus, cycle } = props;
    const gameFormat: IGameFormat = props.appState.activeGame.gameFormat;
    const bonusText: IBonusText = useBonusText(props.appState, bonus);
    // The part being read: the first with no ruling
    const current: number = bonus.parts.findIndex((_, index) => !isPartMarked(cycle.bonusAnswer?.parts[index]));
    return (
        <>
            {bonus.leadin !== "" && (
                <div className="mq-ph-leadin">
                    <PhoneText text={bonusText.leadin} gameFormat={gameFormat} />
                </div>
            )}
            {bonus.parts.map((part, index) => (
                <PhoneBonusPart
                    key={index}
                    part={part}
                    question={bonusText.parts[index]}
                    index={index}
                    answer={cycle.bonusAnswer?.parts[index]}
                    receivingTeam={cycle.bonusAnswer?.receivingTeamName ?? ""}
                    gameFormat={gameFormat}
                    otherTeams={
                        gameFormat.bonusesBounceBack
                            ? props.appState.activeGame.teamNames.filter(
                                  (name) => name !== cycle.bonusAnswer?.receivingTeamName
                              )
                            : []
                    }
                    folds={props.folds}
                    isCurrent={index === current}
                    onMark={props.onMark}
                />
            ))}
        </>
    );
});

export interface IPhoneBonusProps {
    appState: AppState;
    bonus: Bonus;
    cycle: Cycle;

    /**
     * A bonus too long for the screen: a part folds to its answer once it's ruled on, so the next one moves up, and the
     * parts still to come show the start of their answer lines
     */
    folds: boolean;

    /** The team that gets the part: "" for no ruling yet */
    onMark: (index: number, teamName: string, points: number) => void;
}

const PhoneBonusPart = observer(function PhoneBonusPart(props: IPhoneBonusPartProps): JSX.Element {
    const { part, index, answer, receivingTeam } = props;
    const marked: boolean = isPartMarked(answer);
    const isCorrect: boolean = marked && (answer?.points ?? 0) > 0 && answer?.teamName === receivingTeam;
    const isMissed: boolean = marked && !isCorrect;
    const [reopened, setReopened] = React.useState(false);
    const [wholeAnswer, setWholeAnswer] = React.useState(false);

    // Ruling on it again folds it again
    React.useEffect(() => setReopened(false), [marked, isCorrect]);

    // The part being read always has its whole answer line
    const isCut: boolean = props.folds && !marked && !props.isCurrent && !wholeAnswer;

    const answerRef: React.MutableRefObject<HTMLDivElement | null> = React.useRef(null);
    const [isLong, setIsLong] = React.useState(false);
    React.useLayoutEffect(() => {
        const element: HTMLDivElement | null = answerRef.current;
        if (element != null && isCut) {
            setIsLong(element.scrollHeight > element.clientHeight + 2);
        }
    });

    const label = `[${part.value}${part.difficultyModifier ?? ""}] `;
    const answerText: string = part.answer.trimStart();
    const isWide: boolean = !isCut && answerText.replace(/<[^>]*>/g, "").length > longAnswer;
    const marks: JSX.Element = (
        <div className="mq-ph-marks">
            <button
                className={`mq-ph-mark no${isMissed ? " on" : ""}`}
                aria-label={`Part ${index + 1} missed`}
                aria-pressed={isMissed}
                onClick={() => props.onMark(index, isMissed ? "" : receivingTeam, 0)}
            >
                <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
                    <path d="M4 4l14 14M18 4L4 18" fill="none" stroke="currentColor" strokeWidth="3.2" />
                </svg>
            </button>
            <button
                className={`mq-ph-mark yes${isCorrect ? " on" : ""}`}
                aria-label={`Part ${index + 1} correct`}
                aria-pressed={isCorrect}
                onClick={() => props.onMark(index, isCorrect ? "" : receivingTeam, isCorrect ? 0 : part.value)}
            >
                <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
                    <path d="M3 12l5.5 5.5L19 5" fill="none" stroke="currentColor" strokeWidth="3.2" />
                </svg>
            </button>
        </div>
    );
    const bounceback: JSX.Element | undefined =
        isMissed && props.otherTeams.length > 0 ? (
            <div className="mq-ph-bounce">
                <span>Bounceback:</span>
                {props.otherTeams.map((team) => {
                    const got: boolean = answer?.teamName === team && answer.points > 0;
                    return (
                        <button
                            key={team}
                            className={got ? "on" : undefined}
                            aria-pressed={got}
                            onClick={() => props.onMark(index, got ? receivingTeam : team, got ? 0 : part.value)}
                        >
                            {team}
                        </button>
                    );
                })}
            </div>
        ) : undefined;

    if (props.folds && marked && !reopened) {
        // The answer without what else to accept
        const text: string = part.answer.trimStart().replace(/\s*[[(][\s\S]*$/, "");
        return (
            <div className="mq-ph-part" data-part={index}>
                <div className="mq-ph-folded">
                    <button aria-label={`Show part ${index + 1} again`} onClick={() => setReopened(true)}>
                        <b>{label}</b>
                        <PhoneText text={text !== "" ? text : part.answer} gameFormat={props.gameFormat} />
                        <Chevron />
                    </button>
                    {marks}
                </div>
                {bounceback}
            </div>
        );
    }

    return (
        <div className="mq-ph-part" data-part={index}>
            <div>
                <b>{label}</b>
                <PhoneText text={props.question} gameFormat={props.gameFormat} />
            </div>
            <div className={`mq-ph-part-answer${isWide ? " wide" : ""}`}>
                {isWide && marks}
                <div>
                    <div ref={answerRef} className={isCut ? "mq-ph-clamp" : undefined}>
                        <span className="mq-ph-label">ANSWER: </span>
                        <PhoneText text={answerText} gameFormat={props.gameFormat} />
                    </div>
                    {isLong && props.folds && !marked && !props.isCurrent && (
                        <button
                            className="mq-ph-link"
                            style={{ marginLeft: -8 }}
                            onClick={() => setWholeAnswer(!wholeAnswer)}
                        >
                            {wholeAnswer ? "Less" : "More"}
                        </button>
                    )}
                </div>
                {!isWide && marks}
            </div>
            {bounceback}
        </div>
    );
});

interface IPhoneBonusPartProps {
    part: BonusPart;
    /** The part's text as it's shown, which can repeat guides from the rest of the bonus */
    question: string;
    index: number;
    answer: IBonusAnswerPart | undefined;
    receivingTeam: string;
    gameFormat: IGameFormat;
    otherTeams: string[];
    folds: boolean;
    isCurrent: boolean;
    onMark: (index: number, teamName: string, points: number) => void;
}

export function Chevron(): JSX.Element {
    return (
        <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true" style={{ marginLeft: 8 }}>
            <path d="M2 4l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2.5" />
        </svg>
    );
}
