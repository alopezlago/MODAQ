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
}

/** Who buzzed? Both teams side by side, or where that doesn't fit, the team first. */
export const PhonePick = observer(function PhonePick(props: IPhonePickProps): JSX.Element {
    const { appState } = props;
    const game: GameState = appState.activeGame;
    const cycle: Cycle | undefined = game.cycles[appState.uiState.cycleIndex];
    const [everyTeam, setEveryTeam] = React.useState(false);

    // Out of game players aren't listed where the host keeps the roster in step (they'd be the whole bench), only the
    // one who buzzed in
    const pickable = (teamName: string): IPickable[] => [
        ...Array.from(game.getActivePlayers(teamName, appState.uiState.cycleIndex).values())
            .filter((player: Player) => player.name.trim() !== "")
            .map((player: Player) => ({ name: player.name, teamName, isOut: false })),
        ...TossupQuestionController.getOutOfGamePlayers(appState)
            .filter((player) => player.teamName === teamName)
            .map((player) => ({ name: player.name, teamName, isOut: true })),
    ];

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

    const nameButton = (player: IPickable): JSX.Element => (
        <button
            key={`${player.teamName}/${player.name}`}
            className={`mq-ph-name${player.isOut ? " out" : ""}`}
            onClick={() => props.onPick(player)}
        >
            {player.name}
        </button>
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
                </div>
            </div>
        );
    }

    if (props.teamFirst) {
        return (
            <div className="mq-ph-pick">
                {head(onWhat)}
                <div className="mq-ph-cols">
                    {teams.map((name) => (
                        <button key={name} className="mq-ph-name team" onClick={() => props.onTeam(name)}>
                            {name}
                        </button>
                    ))}
                    {widen}
                </div>
            </div>
        );
    }

    const all: IPickable[][] = teams.map(pickable);
    return (
        <div className="mq-ph-pick">
            {head(onWhat)}
            <div className="mq-ph-cols">
                {teams.map((name, index) => (
                    <div key={name} className="mq-ph-col">
                        <b>{name}</b>
                        {all[index].map(nameButton)}
                    </div>
                ))}
                {outNote(all.flat())}
                {widen}
            </div>
        </div>
    );
});

export interface IPhonePickProps {
    appState: AppState;
    word: string;

    /** There's no room for every name: ask for the team, then list its players */
    teamFirst: boolean;
    team: string | undefined;
    onTeam: (team: string | undefined) => void;
    onPick: (player: IWho) => void;
    onCancel: () => void;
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
                        {[wordIndex - 1, wordIndex, wordIndex + 1].map((index) => {
                            const text: string | undefined = words[index];
                            const isMark: boolean = index === wordIndex;
                            return (
                                <button
                                    key={index}
                                    className={isMark ? "on" : undefined}
                                    disabled={text == undefined}
                                    aria-label={
                                        text == undefined
                                            ? "No word"
                                            : `${isMark ? "Buzzed on" : "Move the buzz to"} ${text}`
                                    }
                                    onClick={() => (isMark ? undefined : props.onMove(index))}
                                >
                                    {text ?? ""}
                                </button>
                            );
                        })}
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

    /** No room for the neighboring words */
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
