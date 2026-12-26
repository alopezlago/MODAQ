import * as React from "react";
import { observer } from "mobx-react-lite";

import * as TossupQuestionController from "../TossupQuestionController";
import { AppState } from "../../state/AppState";
import { Cycle } from "../../state/Cycle";
import { GameState } from "../../state/GameState";
import { Tossup } from "../../state/PacketState";
import { Player } from "../../state/TeamState";
import { Chevron } from "./PhoneBonus";
import { signed } from "./PhoneScores";

export interface IWho {
    name: string;
    teamName: string;
}

interface IPickable extends IWho {
    /** Not in the game at this tossup: ruling on them puts them in */
    isOut: boolean;
    hasBuzzer?: boolean;
}

/** Who buzzed? Both teams side by side, or where that doesn't fit, the team first. */
export const PhonePick = observer(function PhonePick(props: IPhonePickProps): JSX.Element {
    const { appState } = props;
    const game: GameState = appState.activeGame;
    const cycle: Cycle | undefined = game.cycles[appState.uiState.cycleIndex];
    const [everyTeam, setEveryTeam] = React.useState(false);

    // The bench would crowd out the players in the game, so it's a tap away. Someone on it who buzzed in is listed.
    const everyone = (teamName: string): IPickable[] => [
        ...Array.from(game.getActivePlayers(teamName, appState.uiState.cycleIndex).values())
            .filter((player: Player) => player.name.trim() !== "")
            .map((player: Player) => ({ name: player.name, teamName, isOut: false })),
        ...TossupQuestionController.getOutOfGamePlayers(appState)
            .filter((player) => player.teamName === teamName)
            .map((player) => ({ name: player.name, teamName, isOut: true, hasBuzzer: player.hasBuzzer })),
    ];
    const pickable = (teamName: string): IPickable[] => {
        const all: IPickable[] = everyone(teamName);
        const playing: IPickable[] = all.filter((player) => !player.isOut || player.hasBuzzer);
        return props.withBench || playing.length === 0 ? all : playing;
    };

    // A team that has had its answer can't buzz again
    const tossupIndex: number = game.getTossupIndex(appState.uiState.cycleIndex);
    const done: Set<string> = new Set(
        (cycle?.wrongBuzzes ?? [])
            .filter((buzz) => buzz.tossupIndex === tossupIndex)
            .map((buzz) => buzz.marker.player.teamName)
    );
    const left: string[] = game.teamNames.filter((name) => !done.has(name));
    const canWiden: boolean = left.length > 0 && left.length < game.teamNames.length;
    const teams: string[] = left.length === 0 || everyTeam ? game.teamNames : left;

    // Ruled on right here; the name opens the full ruling, to move the buzz to another word first
    const nameButton = (player: IPickable): JSX.Element => (
        <div key={`${player.teamName}/${player.name}`} className={`mq-ph-cell${player.isOut ? " out" : ""}`}>
            <button className="mq-ph-name" style={nameStyle(player.name)} onClick={() => props.onPick(player)}>
                {player.name}
            </button>
            <button className="no" aria-label={`${player.name} wrong`} onClick={() => props.onRule(player, false)}>
                <Cross />
            </button>
            <button className="yes" aria-label={`${player.name} correct`} onClick={() => props.onRule(player, true)}>
                <Check />
            </button>
        </div>
    );

    const head = (title: string, onTeams?: () => void): JSX.Element => (
        <div className="mq-ph-pick-head">
            <div>{title}</div>
            {onTeams != undefined && (
                <button className="mq-ph-link" onClick={onTeams}>
                    Teams
                </button>
            )}
            <button className="mq-ph-link" onClick={props.onCancel}>
                Cancel
            </button>
        </div>
    );
    const onWhat: string = props.word === "" ? "Who buzzed at the end?" : `Who buzzed on “${props.word}”?`;
    const widen: JSX.Element | undefined =
        canWiden && !everyTeam ? (
            <button className="mq-ph-link mq-ph-note" onClick={() => setEveryTeam(true)}>
                {game.isIndividualGame ? "Everyone" : "Every team"}
            </button>
        ) : undefined;
    const bench = (of: string[]): JSX.Element | undefined =>
        of.some((name) => pickable(name).length < everyone(name).length) ? (
            <button className="mq-ph-link mq-ph-note" onClick={props.onBench}>
                Someone on the bench
            </button>
        ) : undefined;
    const outNote = (players: IPickable[]): JSX.Element | undefined =>
        players.some((player) => player.isOut) ? (
            <div className="mq-ph-note">Dashed: not in the game. A ruling puts them in from tossup 1.</div>
        ) : undefined;

    if (game.isIndividualGame) {
        const players: IPickable[] = teams.flatMap(pickable);
        return (
            <div className="mq-ph-pick">
                {head(onWhat)}
                <div className="mq-ph-cols">
                    {players.map(nameButton)}
                    {outNote(players)}
                    {widen}
                    {bench(teams)}
                </div>
            </div>
        );
    }

    const team: string | undefined = teams.length === 1 ? teams[0] : props.team;
    if (team != undefined) {
        const players: IPickable[] = pickable(team);
        return (
            <div className="mq-ph-pick">
                {head(`Who from ${team}?`, teams.length > 1 ? () => props.onTeam(undefined) : undefined)}
                <div className="mq-ph-cols">
                    {players.map(nameButton)}
                    {outNote(players)}
                    {widen}
                    {bench([team])}
                </div>
            </div>
        );
    }

    if (props.teamFirst) {
        return (
            <div className="mq-ph-pick">
                {head(onWhat)}
                <div className="mq-ph-cols teams">
                    {teams.map((name) => (
                        <button key={name} className="mq-ph-team" onClick={() => props.onTeam(name)}>
                            {name}
                        </button>
                    ))}
                    {widen}
                </div>
            </div>
        );
    }

    // Both teams share their rows, so a name that takes two lines doesn't push one side out of step with the other
    const all: IPickable[][] = teams.map(pickable);
    const rows: number = 1 + Math.max(...all.map((players) => players.length));
    return (
        <div className={`mq-ph-pick${props.tight ? " tight" : ""}`}>
            {props.tight ? (
                <button className="mq-ph-link mq-ph-x" aria-label="Cancel" onClick={props.onCancel}>
                    <Cross />
                </button>
            ) : (
                head(onWhat)
            )}
            <div className="mq-ph-cols">
                {teams.map((name, index) => (
                    <div key={name} className="mq-ph-col" style={{ gridRow: `span ${rows}` }}>
                        <b>{name}</b>
                        {all[index].map(nameButton)}
                    </div>
                ))}
                {outNote(all.flat())}
                {widen}
                {bench(teams)}
            </div>
        </div>
    );
});

export interface IPhonePickProps {
    appState: AppState;
    word: string;

    /** Little room: closer rows, and no title */
    tight: boolean;

    withBench: boolean;
    onBench: () => void;

    /** There's no room for every name: ask for the team, then list its players */
    teamFirst: boolean;
    team: string | undefined;
    onTeam: (team: string | undefined) => void;
    onPick: (player: IWho) => void;
    onRule: (player: IWho, isCorrect: boolean) => void;
    onCancel: () => void;
}

// Small enough that the longest word of the name isn't broken between the two buttons
function nameStyle(name: string): React.CSSProperties {
    const longest: number = Math.max(1, ...name.split(/[\s-]+/).map((word) => word.length));
    return { fontSize: `clamp(11px, calc((min(100vw, 584px) - var(--name-room, 250px)) / ${(longest * 1.26).toFixed(1)}), 17px)` };
}

function Cross(): JSX.Element {
    return (
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path d="M3 3l12 12M15 3L3 15" fill="none" stroke="currentColor" strokeWidth="3" />
        </svg>
    );
}

function Check(): JSX.Element {
    return (
        <svg width="20" height="18" viewBox="0 0 20 18" aria-hidden="true">
            <path d="M2 9l6 6L18 3" fill="none" stroke="currentColor" strokeWidth="3" />
        </svg>
    );
}

/** Wrong or correct, and on which word */
export const PhoneRule = observer(function PhoneRule(props: IPhoneRuleProps): JSX.Element {
    const { appState, player, wordIndex, words, tossup } = props;
    const game: GameState = appState.activeGame;
    const cycle: Cycle | undefined = game.cycles[appState.uiState.cycleIndex];
    const right: number = tossup.getPointsAtPosition(game.gameFormat, wordIndex);
    const wrong: number =
        cycle == undefined
            ? 0
            : TossupQuestionController.getWrongBuzzPoints(cycle, game.gameFormat, tossup, wordIndex, player as Player);
    return (
        <>
            <div className="mq-ph-who">
                <button className="mq-ph-who-name" aria-label={`${player.name}, change the player`} onClick={props.onChange}>
                    <b>
                        {player.name}
                        <Chevron />
                    </b>
                    {props.detail !== "" && <span>{props.detail}</span>}
                </button>
                <button className="mq-ph-who-clear" onClick={props.onClear}>
                    {props.clearLabel}
                </button>
                {props.ruled != undefined && (
                    <button className="mq-ph-who-clear" onClick={props.onClose}>
                        Close
                    </button>
                )}
            </div>
            <div className="mq-ph-rule">
                {!props.compact && (
                    <div className="mq-ph-near">
                        <Step by={-1} wordIndex={wordIndex} count={words.length} onMove={props.onMove} />
                        <span role="status" aria-label={`Buzzed on ${words[wordIndex] ?? ""}`}>
                            {words[wordIndex] ?? ""}
                        </span>
                        <Step by={1} wordIndex={wordIndex} count={words.length} onMove={props.onMove} />
                    </div>
                )}
                <div className="mq-ph-verdict">
                    <button className={props.ruled === "wrong" ? "no now" : "no"} onClick={() => props.onRule(false)}>
                        Wrong {signed(wrong)}
                    </button>
                    <button className={props.ruled === "right" ? "yes now" : "yes"} onClick={() => props.onRule(true)}>
                        Correct {signed(right)}
                    </button>
                </div>
            </div>
        </>
    );
});

export interface IPhoneRuleProps {
    appState: AppState;
    tossup: Tossup;
    player: IWho;
    detail: string;
    wordIndex: number;

    /** Every buzzable word, the end marker included */
    words: string[];

    /** No room for moving a word at a time */
    compact: boolean;

    /** What they were ruled already, when it's being changed */
    ruled: "right" | "wrong" | undefined;
    clearLabel: string;
    onChange: () => void;
    onClear: () => void;
    onClose: () => void;
    onMove: (wordIndex: number) => void;
    onRule: (isCorrect: boolean) => void;
}

// Held this long, it keeps going
const repeatAfterInMs = 400;
const repeatEveryInMs = 130;

/** Moves the buzz a word back or on, and keeps moving while it's held */
function Step(props: {
    by: 1 | -1;
    wordIndex: number;
    count: number;
    onMove: (wordIndex: number) => void;
}): JSX.Element {
    const { by, count } = props;
    const latest = React.useRef(props);
    latest.current = props;
    const timer: React.MutableRefObject<number | undefined> = React.useRef(undefined);
    // The click at the end of a hold isn't one more
    const hasRepeated: React.MutableRefObject<boolean> = React.useRef(false);
    const stop = (): void => window.clearTimeout(timer.current);
    const step = (): void => {
        const to: number = latest.current.wordIndex + latest.current.by;
        if (to >= 0 && to < latest.current.count) {
            latest.current.onMove(to);
        }
    };
    const repeat = (): void => {
        hasRepeated.current = true;
        step();
        timer.current = window.setTimeout(repeat, repeatEveryInMs);
    };
    React.useEffect(() => stop, []);
    const to: number = props.wordIndex + by;
    return (
        <button
            aria-label={by < 0 ? "Back a word" : "On a word"}
            // Not disabled, which would lose a finger that's holding it
            aria-disabled={to < 0 || to >= count}
            onPointerDown={(event) => {
                hasRepeated.current = false;
                stop();
                if (event.button > 0) {
                    return;
                }

                // The menu may move out from under the finger
                event.currentTarget.setPointerCapture?.(event.pointerId);
                timer.current = window.setTimeout(repeat, repeatAfterInMs);
            }}
            onPointerUp={stop}
            onPointerCancel={stop}
            onContextMenu={(event) => event.preventDefault()}
            onClick={() => {
                if (!hasRepeated.current) {
                    step();
                }

                hasRepeated.current = false;
            }}
        >
            <svg width="12" height="20" viewBox="0 0 12 20" aria-hidden="true">
                <path
                    d={by < 0 ? "M10 2L2 10l8 8" : "M2 2l8 8-8 8"}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                />
            </svg>
        </button>
    );
}
