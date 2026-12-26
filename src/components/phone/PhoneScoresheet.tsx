import * as React from "react";
import { observer } from "mobx-react-lite";

import * as GameFormats from "../../state/GameFormats";
import * as PlayerUtils from "../../state/PlayerUtils";
import { AppState } from "../../state/AppState";
import { Cycle } from "../../state/Cycle";
import { GameState } from "../../state/GameState";
import { Player } from "../../state/TeamState";
import { isPartMarked } from "./PhoneBonus";
import { getPlayerPoints, plain, signed } from "./PhoneScores";

/** The scoresheet for a narrow screen: a column a team, a row a question, then each player's line */
export const PhoneScoresheet = observer(function PhoneScoresheet(props: IPhoneScoresheetProps): JSX.Element {
    const { appState } = props;
    const game: GameState = appState.activeGame;
    const cycles: Cycle[] = game.playableCycles;
    const scores: number[][] = game.scores;
    const current: number = appState.uiState.cycleIndex;
    const teams: string[] = game.teamNames;

    // Up to the last question anyone has got to
    const last: number = cycles.reduce(
        (most, cycle, index) => (cycle.orderedBuzzes.length > 0 || cycle.bonusAnswer != undefined ? index : most),
        current
    );
    const finalScore: number[] = game.finalScore ?? [];
    return (
        <>
            <div className={`mq-ph-ss${teams.length > 2 ? " wide" : ""}`}>
                <table>
                    <thead>
                        <tr>
                            <th aria-label="Question" />
                            {teams.map((name, index) => (
                                <th key={name} scope="col">
                                    <div>
                                        <span>{name}</span>
                                        <b className="mq-ph-num">{plain(finalScore[index] ?? 0)}</b>
                                    </div>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {cycles.slice(0, last + 1).map((cycle, index) => (
                            <tr key={index} className={index === current ? "on" : undefined}>
                                <th scope="row">
                                    <button
                                        className="mq-ph-num"
                                        aria-label={`Go to question ${index + 1}`}
                                        aria-current={index === current ? "true" : undefined}
                                        onClick={() => props.onGoTo(index)}
                                    >
                                        {index + 1}
                                    </button>
                                </th>
                                {teams.map((name, team) => {
                                    const total: number = scores[index]?.[team] ?? 0;
                                    const before: number = index === 0 ? 0 : scores[index - 1]?.[team] ?? 0;
                                    return (
                                        <td key={name}>
                                            <div>
                                                <span>{renderCell(game, cycle, name)}</span>
                                                <span className={`mq-ph-num${total === before ? " same" : ""}`}>
                                                    {plain(total)}
                                                </span>
                                            </div>
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {(game.isIndividualGame ? [undefined] : teams).map((name: string | undefined) => (
                <PlayerLines key={name ?? ""} game={game} teamName={name} last={last} />
            ))}
        </>
    );
});

export interface IPhoneScoresheetProps {
    appState: AppState;
    onGoTo: (cycleIndex: number) => void;
}

function renderCell(game: GameState, cycle: Cycle, teamName: string): JSX.Element[] {
    const lines: JSX.Element[] = cycle.orderedBuzzes
        .filter((buzz) => buzz.marker.player.teamName === teamName)
        .map((buzz, index) => {
            const points: number = game.getBuzzScore(cycle, buzz);
            return (
                <div key={`buzz${index}`} className={points < 0 ? "neg" : undefined}>
                    <b>{signed(points)}</b>
                    {game.isIndividualGame ? "" : ` ${buzz.marker.player.name}`}
                </div>
            );
        });
    const bonus = cycle.bonusAnswer;
    if (bonus == undefined) {
        return lines;
    }

    const points: number = bonus.parts.reduce((sum, part) => sum + (part.teamName === teamName ? part.points : 0), 0);
    if (bonus.receivingTeamName !== teamName) {
        return points === 0
            ? lines
            : [
                  ...lines,
                  <div key="bounce">
                      <b>{signed(points)}</b> bounceback
                  </div>,
              ];
    }

    if (!bonus.parts.some(isPartMarked)) {
        return lines;
    }

    const got: boolean[] = bonus.parts.map((part) => part.teamName === teamName && part.points > 0);
    return [
        ...lines,
        <div key="bonus">
            <b>{signed(points)}</b>{" "}
            <span
                role="img"
                aria-label={`Bonus: ${got.map((right, i) => (!isPartMarked(bonus.parts[i]) ? "not read" : right ? "right" : "missed")).join(", ")}`}
            >
                {got.map((right, index) => (
                    <i key={index} className={!isPartMarked(bonus.parts[index]) ? undefined : right ? "yes" : "no"}>
                        {!isPartMarked(bonus.parts[index]) ? "·" : right ? "✓" : "✗"}
                    </i>
                ))}
            </span>
        </div>,
    ];
}

/** How many of each kind of buzz, and the points, for a team's players (or for everyone, when each plays alone) */
const PlayerLines = observer(function PlayerLines(props: {
    game: GameState;
    teamName: string | undefined;
    last: number;
}): JSX.Element {
    const { game, teamName } = props;
    const pointsOf = getPlayerPoints(game);
    const values: number[] = [
        ...(game.gameFormat.powers ?? []).map((power) => power.points),
        GameFormats.getGetValue(game.gameFormat),
        ...(game.gameFormat.negValue < 0 ? [game.gameFormat.negValue] : []),
    ];
    const buzzes = game.playableCycles.flatMap((cycle) =>
        cycle.orderedBuzzes.map((buzz) => ({ player: buzz.marker.player, points: game.getBuzzScore(cycle, buzz) }))
    );
    // Whoever has played: not a bench nobody has called on
    const played: Set<Player> = new Set();
    for (let i = 0; i <= props.last; i++) {
        for (const name of teamName == undefined ? game.teamNames : [teamName]) {
            game.getActivePlayers(name, i).forEach((player) => played.add(player));
        }
    }

    const players: Player[] = (teamName == undefined ? game.players : game.getPlayers(teamName)).filter(
        (player) => played.has(player) || buzzes.some((buzz) => PlayerUtils.playersEqual(buzz.player, player))
    );

    let heard = 0;
    let bonusPoints = 0;
    for (const { bonusAnswer } of game.playableCycles) {
        if (bonusAnswer?.receivingTeamName === teamName && bonusAnswer?.parts.some(isPartMarked)) {
            heard++;
            bonusPoints += bonusAnswer.parts.reduce(
                (sum, part) => sum + (part.teamName === teamName ? part.points : 0),
                0
            );
        }
    }

    return (
        <div className="mq-ph-lines">
            <table>
                <thead>
                    <tr>
                        <th scope="col">{teamName ?? "Player"}</th>
                        {values.map((value, index) => (
                            <th key={index} scope="col">
                                {plain(value)}
                            </th>
                        ))}
                        <th scope="col">Points</th>
                    </tr>
                </thead>
                <tbody>
                    {players.map((player) => (
                        <tr key={`${player.teamName}/${player.name}`}>
                            <th scope="row">{player.name}</th>
                            {values.map((value, index) => (
                                <td key={index} className="mq-ph-num">
                                    {
                                        buzzes.filter(
                                            (buzz) =>
                                                buzz.points === value && PlayerUtils.playersEqual(buzz.player, player)
                                        ).length
                                    }
                                </td>
                            ))}
                            <td className="mq-ph-num">
                                <b>{plain(pointsOf(player))}</b>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
            {teamName != undefined && heard > 0 && (
                <div className="mq-ph-label">
                    {`Bonuses: ${heard} heard, ${(bonusPoints / heard).toFixed(1)} points each`}
                </div>
            )}
        </div>
    );
});
