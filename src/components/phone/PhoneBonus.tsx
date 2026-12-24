import * as React from "react";
import { observer } from "mobx-react-lite";

import * as PacketState from "../../state/PacketState";
import { IBonusAnswerPart } from "../../state/Events";
import { AppState } from "../../state/AppState";
import { Cycle } from "../../state/Cycle";
import { IGameFormat } from "../../state/IGameFormat";
import { Bonus, BonusPart } from "../../state/PacketState";
import { FormattedText } from "../FormattedText";

/** Whether anyone has ruled on a bonus part: MODAQ leaves the team of an unread part blank */
export function isPartMarked(part: IBonusAnswerPart | undefined): boolean {
    return part != undefined && (part.points > 0 || part.teamName !== "");
}

/** The bonus as a packet prints it, each answer under its part, with a cross and a check to rule on it. */
export const PhoneBonus = observer(function PhoneBonus(props: IPhoneBonusProps): JSX.Element {
    const { bonus, cycle } = props;
    const gameFormat: IGameFormat = props.appState.activeGame.gameFormat;
    return (
        <>
            {bonus.leadin !== "" && (
                <div className="mq-ph-leadin">
                    <FormattedText segments={PacketState.getBonusWords(bonus.leadin, gameFormat)} />
                </div>
            )}
            {bonus.parts.map((part, index) => (
                <PhoneBonusPart
                    key={index}
                    part={part}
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

    /** A long bonus: a part folds to its answer once it's ruled on, so the next one moves up */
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

    const answerRef: React.MutableRefObject<HTMLDivElement | null> = React.useRef(null);
    const [isLong, setIsLong] = React.useState(false);
    React.useLayoutEffect(() => {
        const element: HTMLDivElement | null = answerRef.current;
        if (element != null && !wholeAnswer) {
            setIsLong(element.scrollHeight > element.clientHeight + 2);
        }
    });

    const label = `[${part.value}${part.difficultyModifier ?? ""}] `;
    const answerText = PacketState.getBonusWords(part.answer.trimStart(), props.gameFormat);
    const marks: JSX.Element = (
        <>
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
        </>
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
                        <FormattedText
                            segments={PacketState.getBonusWords(text !== "" ? text : part.answer, props.gameFormat)}
                        />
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
                <FormattedText segments={PacketState.getBonusWords(part.question, props.gameFormat)} />
            </div>
            <div className="mq-ph-part-answer">
                <div>
                    <div ref={answerRef} className={wholeAnswer ? undefined : "mq-ph-clamp"}>
                        <span className="mq-ph-label">ANSWER: </span>
                        <FormattedText segments={answerText} />
                    </div>
                    {isLong && (
                        <button
                            className="mq-ph-link"
                            style={{ marginLeft: -8 }}
                            onClick={() => setWholeAnswer(!wholeAnswer)}
                        >
                            {wholeAnswer ? "Less" : "More"}
                        </button>
                    )}
                </div>
                {marks}
            </div>
            {bounceback}
        </div>
    );
});

interface IPhoneBonusPartProps {
    part: BonusPart;
    index: number;
    answer: IBonusAnswerPart | undefined;
    receivingTeam: string;
    gameFormat: IGameFormat;
    otherTeams: string[];
    folds: boolean;
    onMark: (index: number, teamName: string, points: number) => void;
}

export function Chevron(): JSX.Element {
    return (
        <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true" style={{ marginLeft: 8 }}>
            <path d="M2 4l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2.5" />
        </svg>
    );
}
