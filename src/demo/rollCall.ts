import { IPlayer } from "../state/TeamState";
import { IRoomMember } from "./klaxonClient";

// Who plays, before a game starts: the tournament lobby's roll call, and the phone's game setup in any other room.

export interface ILineupRow {
    name: string;
    online: boolean;
    devices: number;
    captain: boolean;
    playing: boolean;
}

// Names compared the way the server compares them (normTeam in store.js)
export const normName = (v: string | null | undefined): string => {
    const plain = (v ?? "")
        .normalize("NFKD")
        .replace(/[\u{300}-\u{36f}]/gu, "")
        .toLowerCase();
    return plain.replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim() || plain.trim();
};

// Which of a team's players the moderator ticked or unticked
export const lineupKey = (team: string, player: string): string => `${normName(team)}|${normName(player)}`;

export const lineupName = (m: IRoomMember): string => m.rosterPlayer || m.name;

export interface IRollCall {
    team: string;
    // Everyone connected as a player, on any team
    connected: IRoomMember[];
    roster: IPlayer[];
    // Typed in by the moderator
    added: string[];
    // The moderator's ticks and unticks, by lineupKey, over the defaults
    playing: Record<string, boolean>;
    // Whether the player was connected when each was made: "not here" said of someone who then connects isn't a
    // decision to sit them out
    playingAt: Record<string, boolean>;
}

/**
 * A team's lineup: its roster players, then anyone on the team here who isn't on the roster. Whoever is connected plays
 * unless the moderator sits them out; whoever isn't is not here (and comes into the game when they connect) unless the
 * moderator expects them. With nobody on the team here yet, the roster's starters are expected.
 */
export function rollCall(input: IRollCall): ILineupRow[] {
    const { team, playing, playingAt } = input;
    const here = input.connected.filter((m) => normName(m.effectiveTeam) === normName(team));
    const rows: ILineupRow[] = [];
    const seen = new Set<string>();
    const add = (name: string, rosterStarter: boolean): void => {
        const key = normName(name);
        if (!key || seen.has(key)) return;
        seen.add(key);
        const member = here.find((m) => normName(lineupName(m)) === key);
        const online = member != undefined;
        const byDefault = here.length > 0 ? online : rosterStarter;
        const k = lineupKey(team, name);
        const said = playing[k];
        const holds = said === true || (said === false && (playingAt[k] == undefined || playingAt[k] === online));
        rows.push({
            name: name.trim(),
            online,
            devices: member?.devices ?? (online ? 1 : 0),
            captain: member?.isCaptain === true,
            playing: holds ? (said as boolean) : byDefault,
        });
    };
    for (const p of input.roster) {
        if (normName(p.teamName) === normName(team)) add(p.name, p.isStarter !== false);
    }
    for (const m of here) add(lineupName(m), true);
    for (const name of input.added) add(name, true);
    return rows;
}

/** Names typed into one box: one, or several with commas between them */
export const splitNames = (text: string): string[] =>
    text
        .split(/[,;\n]/)
        .map((name) => name.replace(/\s+/g, " ").trim())
        .filter((name) => name !== "");

/**
 * The two teams (or more) a game outside a tournament starts from: the ones the room knows, then plain names to put
 * people on.
 */
export function startingTeams(known: string[]): string[] {
    const names: string[] = [];
    for (const name of known) {
        if (normName(name) !== "" && !names.some((other) => normName(other) === normName(name))) names.push(name.trim());
    }
    for (let n = 1; names.length < 2; n++) {
        const name = `Team ${n}`;
        if (!names.some((other) => normName(other) === normName(name))) names.push(name);
    }
    return names;
}
