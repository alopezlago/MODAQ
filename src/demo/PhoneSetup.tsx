import * as React from "react";

import { IHostNewGame } from "../components/ModaqControl";
import { smallScreenQuery } from "../state/PhoneView";
import { PACKET_ACCEPT } from "./packetFile";
import { IPublicRoomState, IRoomMember, KlaxonClient } from "./klaxonClient";
import { ILineupRow, lineupKey, lineupName, normName, rollCall, splitNames, startingTeams } from "./rollCall";

// Setting up a game on a phone: tiles to tap rather than boxes to tick, and the button that goes on always in reach.

/** Whether this is a screen the phone view comes up on */
export function useSmallScreen(): boolean {
    const [isSmall, setIsSmall] = React.useState(() => window.matchMedia(smallScreenQuery).matches);
    React.useEffect(() => {
        const query = window.matchMedia(smallScreenQuery);
        const onChange = (): void => setIsSmall(query.matches);
        onChange();
        query.addEventListener("change", onChange);
        return () => query.removeEventListener("change", onChange);
    }, []);
    return isSmall;
}

/** The way on, fixed to the bottom of the screen, with what's still missing beside it */
export function SetupBar(props: { status: string; label: string; disabled: boolean; onGo: () => void }): JSX.Element {
    return (
        <div className="ps-bar">
            <span role="status">{props.status}</span>
            <button className="primary" disabled={props.disabled} onClick={props.onGo}>
                {props.label}
            </button>
        </div>
    );
}

/** Sends the player link with the phone's own share sheet, or copies it */
export function InviteButton(props: { code: string }): JSX.Element {
    const [copied, setCopied] = React.useState(false);
    const invite = async (): Promise<void> => {
        const url = `${location.origin}/${props.code}`;
        const share = (navigator as { share?: (data: { url: string; title: string }) => Promise<void> }).share;
        if (share != undefined) {
            // Dismissing the sheet rejects, and is no reason to copy
            await share.call(navigator, { url, title: `Klaxon room ${props.code}` }).catch(() => undefined);
            return;
        }
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1400);
        } catch {
            window.prompt("Player link", url);
        }
    };
    return (
        <button className="ps-link" onClick={() => void invite()}>
            {copied ? "Copied" : "Send player link"}
        </button>
    );
}

const rowState = (row: ILineupRow): string =>
    row.online ? (row.playing ? "Playing" : "Sitting out") : row.playing ? "Expected" : "Not here";

/** One team: a tile a player, tapped in and out of the lineup */
export function TeamCard(props: {
    title: React.ReactNode;
    name: string;
    rows: ILineupRow[];
    note?: string;
    empty: string;
    action?: React.ReactNode;
    onToggle: (row: ILineupRow) => void;
    onAdd: (names: string[]) => void;
}): JSX.Element {
    const { name, rows } = props;
    const [isAdding, setIsAdding] = React.useState(false);
    const [draft, setDraft] = React.useState("");
    const count = rows.filter((r) => r.playing).length;
    const add = (): void => {
        const names = splitNames(draft);
        if (names.length > 0) {
            props.onAdd(names);
            setDraft("");
        } else {
            setIsAdding(false);
        }
    };
    return (
        <section className="ps-team" aria-label={name}>
            <div className="ps-team-head">
                {props.title}
                <span className="ps-count">{count} playing</span>
                {props.action}
            </div>
            {props.note && <p className="lobby-team-here">{props.note}</p>}
            {rows.length === 0 && !isAdding && <p className="ps-note">{props.empty}</p>}
            <div className="ps-tiles">
                {rows.map((r) => (
                    <button
                        key={r.name}
                        className={"ps-tile" + (r.playing ? " in" : "")}
                        role="checkbox"
                        aria-checked={r.playing}
                        aria-label={`${r.name} plays`}
                        onClick={() => props.onToggle(r)}
                    >
                        <span className="ps-tick" aria-hidden="true">
                            {r.playing ? "✓" : ""}
                        </span>
                        <span className="ps-who">
                            <b>{r.name}</b>
                            <small>
                                {r.online && <i className="ps-dot" />}
                                {rowState(r)}
                                {r.captain ? ", captain" : ""}
                            </small>
                        </span>
                    </button>
                ))}
                {!isAdding && (
                    <button className="ps-tile ps-new" onClick={() => setIsAdding(true)}>
                        + Add player
                    </button>
                )}
            </div>
            {isAdding && (
                <form
                    className="ps-add"
                    onSubmit={(e) => {
                        e.preventDefault();
                        add();
                    }}
                >
                    <input
                        type="text"
                        autoFocus
                        autoCapitalize="words"
                        autoComplete="off"
                        enterKeyHint="done"
                        placeholder="Name, or several with commas"
                        aria-label={`Add a player to ${name}`}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                    />
                    <button type="submit">{draft.trim() === "" ? "Done" : "Add"}</button>
                </form>
            )}
        </section>
    );
}

/** People who are here and on neither team, each with the teams to put them on */
export function UnplacedPlayers(props: {
    members: IRoomMember[];
    teamNames: string[];
    onPlace: (member: IRoomMember, team: string) => void;
    onRemove: (member: IRoomMember) => void;
}): JSX.Element | null {
    if (props.members.length === 0) {
        return null;
    }
    return (
        <section className="ps-unplaced" aria-label="Without a team">
            <h2>{props.members.length === 1 ? "1 player has no team" : `${props.members.length} players have no team`}</h2>
            {props.members.map((m) => {
                const other = (m.effectiveTeam ?? "").trim();
                return (
                    <div key={m.id} className="ps-place">
                        <div>
                            <b>{lineupName(m)}</b>
                            {other !== "" && <small> on {other}</small>}
                            <button
                                className="ps-link"
                                aria-label={`Remove ${lineupName(m)} from the room`}
                                onClick={() => props.onRemove(m)}
                            >
                                Remove
                            </button>
                        </div>
                        <div className="ps-places">
                            {props.teamNames.map((name) => (
                                <button key={name} onClick={() => props.onPlace(m, name)}>
                                    {name}
                                </button>
                            ))}
                        </div>
                    </div>
                );
            })}
        </section>
    );
}

export function removeFromRoom(client: KlaxonClient, member: IRoomMember): void {
    if (window.confirm(`Remove ${lineupName(member)} from the room?`)) {
        void client.massinger({ action: "remove_player", playerId: member.id });
    }
}

/** A team to pick: the ones that are here or due in this room to tap, and the rest in the phone's own list */
export function TeamPicker(props: {
    label: string;
    teams: string[];
    likely: { name: string; why: string }[];
    onPick: (name: string) => void;
}): JSX.Element {
    const [typed, setTyped] = React.useState("");
    return (
        <section className="ps-team" aria-label={props.label}>
            <div className="ps-team-head">
                <h2>{props.label}</h2>
            </div>
            {props.likely.length > 0 && (
                <div className="ps-likely">
                    {props.likely.map((t) => (
                        <button key={t.name} className="ps-tile" onClick={() => props.onPick(t.name)}>
                            <span className="ps-who">
                                <b>{t.name}</b>
                                <small>{t.why}</small>
                            </span>
                        </button>
                    ))}
                </div>
            )}
            {props.teams.length > 0 ? (
                <select aria-label={props.label} value="" onChange={(e) => e.target.value && props.onPick(e.target.value)}>
                    <option value="">{props.likely.length > 0 ? "Another team…" : "Choose a team…"}</option>
                    {props.teams.map((name) => (
                        <option key={name} value={name}>
                            {name}
                        </option>
                    ))}
                </select>
            ) : (
                <form
                    className="ps-add"
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (typed.trim() !== "") {
                            props.onPick(typed.trim());
                        }
                    }}
                >
                    <input
                        type="text"
                        autoCapitalize="words"
                        autoComplete="off"
                        placeholder="Team name"
                        aria-label={props.label}
                        value={typed}
                        onChange={(e) => setTyped(e.target.value)}
                    />
                    <button type="submit" disabled={typed.trim() === ""}>
                        Set
                    </button>
                </form>
            )}
        </section>
    );
}

/** A team's name as a box to type over. The change counts once the box is left. */
function NameBox(props: { value: string; label: string; onChange: (name: string) => void }): JSX.Element {
    const [text, setText] = React.useState(props.value);
    React.useEffect(() => setText(props.value), [props.value]);
    const commit = (): void => {
        const name = text.trim();
        if (name === "") {
            setText(props.value);
        } else if (name !== props.value) {
            props.onChange(name);
        }
    };
    return (
        <input
            className="ps-name"
            type="text"
            autoCapitalize="words"
            autoComplete="off"
            enterKeyHint="done"
            aria-label={props.label}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onFocus={(e) => e.target.select()}
            onBlur={commit}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
    );
}

/**
 * A game in a room outside a tournament, set up on one screen: the packet, and the teams as the room already has them.
 * It starts without MODAQ's New Game dialog, which is there for anything else (another format, rosters from a sheet).
 */
export function PhoneGameSetup(props: {
    client: KlaxonClient;
    code: string;
    gameNumber: number;
    roomState: IPublicRoomState | undefined;
    // The teams a new game starts from: the last game's, or the ones players gave
    knownTeams: string[];
    status: string;
    error: string;
    readPacket: (file: File) => Promise<Pick<IHostNewGame, "packet" | "packetName"> | undefined>;
    onStart: (game: IHostNewGame) => void;
}): JSX.Element {
    const { client, roomState } = props;
    const [packet, setPacket] = React.useState<Pick<IHostNewGame, "packet" | "packetName"> | undefined>(undefined);
    // Until the moderator changes a team, the teams follow the room as people join
    const [chosen, setChosen] = React.useState<string[] | undefined>(undefined);
    const [added, setAdded] = React.useState<Record<string, string[]>>({});
    const [playing, setPlaying] = React.useState<Record<string, boolean>>({});
    const [playingAt, setPlayingAt] = React.useState<Record<string, boolean>>({});

    const connected = (roomState?.members ?? []).filter((m) => m.role === "player" && m.connected);
    const teamOf = (m: IRoomMember): string => m.effectiveTeam ?? m.team ?? "";
    const names =
        chosen ?? startingTeams(props.knownTeams.length >= 2 ? props.knownTeams : [...props.knownTeams, ...connected.map(teamOf)]);
    const known = (roomState?.roster?.teams ?? []).flatMap((t) =>
        t.players.map((name) => ({ name, teamName: t.name, isStarter: true }))
    );
    const lineups = names.map((name) => ({
        name,
        rows: rollCall({ team: name, connected, roster: known, added: added[normName(name)] ?? [], playing, playingAt }),
    }));
    const unplaced = connected.filter((m) => !names.some((name) => normName(name) === normName(teamOf(m))));

    const place = (m: IRoomMember, team: string): void => {
        setChosen(names);
        void client.massinger({ action: "set_member_team", playerId: m.id, team });
    };
    const rename = (index: number, name: string): void => {
        const before = names[index];
        if (names.some((other, i) => i !== index && normName(other) === normName(name))) {
            return;
        }
        setChosen(names.map((other, i) => (i === index ? name : other)));
        // Everyone on it goes along, those not connected too
        const rows = lineups[index].rows;
        setAdded({ ...added, [normName(name)]: rows.map((r) => r.name) });
        const moved = { ...playing };
        for (const r of rows) {
            moved[lineupKey(name, r.name)] = r.playing;
        }
        setPlaying(moved);
        for (const m of connected) {
            if (normName(teamOf(m)) === normName(before)) {
                void client.massinger({ action: "set_member_team", playerId: m.id, team: name });
            }
        }
    };
    const choosePacket = async (file: File | undefined): Promise<void> => {
        if (file != undefined) {
            setPacket(await props.readPacket(file));
        }
    };
    const start = (confirm: boolean): void => {
        if (packet == undefined) {
            return;
        }
        props.onStart({
            ...packet,
            teams: lineups.map((l) => ({
                name: l.name,
                players: l.rows.filter((r) => r.playing).map((r) => r.name),
                bench: l.rows.filter((r) => !r.playing).map((r) => r.name),
            })),
            confirm,
        });
    };

    const nobody = lineups.filter((l) => l.rows.length > 0 && !l.rows.some((r) => r.playing)).map((l) => l.name);
    const status =
        props.status !== ""
            ? props.status
            : packet == undefined
            ? "Choose a packet."
            : nobody.length > 0
            ? `Tap someone in for ${nobody.join(" and ")}.`
            : lineups.map((l) => l.rows.filter((r) => r.playing).length).join(" v ") + " players";
    return (
        <div className="ps">
            <div className="ps-top">
                <h1>Packet {props.gameNumber}</h1>
                <InviteButton code={props.code} />
            </div>
            <label className={"ps-file" + (packet != undefined ? " set" : "")}>
                <span>{packet != undefined ? packet.packetName ?? "Packet ready" : "Choose a packet"}</span>
                <small>{packet != undefined ? "Change" : "PDF, Word or JSON"}</small>
                <input
                    type="file"
                    accept={PACKET_ACCEPT}
                    onChange={(e) => {
                        void choosePacket(e.target.files?.[0]);
                        e.target.value = "";
                    }}
                />
            </label>
            {props.error !== "" && <p className="ps-error">{props.error}</p>}
            <UnplacedPlayers
                members={unplaced}
                teamNames={names}
                onPlace={place}
                onRemove={(m) => removeFromRoom(client, m)}
            />
            {lineups.map((l, index) => (
                <TeamCard
                    key={index}
                    name={l.name}
                    title={<NameBox value={l.name} label={`Name of team ${index + 1}`} onChange={(n) => rename(index, n)} />}
                    rows={l.rows}
                    empty="Nobody yet. With no names, its buzzes go to the team."
                    onToggle={(r) => {
                        const k = lineupKey(l.name, r.name);
                        setPlaying({ ...playing, [k]: !r.playing });
                        setPlayingAt({ ...playingAt, [k]: r.online });
                    }}
                    onAdd={(more) => {
                        const key = normName(l.name);
                        setChosen(names);
                        setAdded({ ...added, [key]: [...(added[key] ?? []), ...more] });
                        const next = { ...playing };
                        for (const name of more) {
                            next[lineupKey(l.name, name)] = true;
                        }
                        setPlaying(next);
                    }}
                    action={
                        names.length > 2 && l.rows.every((r) => !r.online) ? (
                            <button
                                className="ps-link"
                                aria-label={`Take ${l.name} out`}
                                onClick={() => setChosen(names.filter((_, i) => i !== index))}
                            >
                                Remove
                            </button>
                        ) : undefined
                    }
                />
            ))}
            <div className="ps-more">
                <button
                    className="ps-link"
                    onClick={() => {
                        let n = names.length + 1;
                        while (names.some((name) => normName(name) === `team ${n}`)) {
                            n++;
                        }
                        setChosen([...names, `Team ${n}`]);
                    }}
                >
                    Add a team
                </button>
                <button className="ps-link" disabled={packet == undefined} onClick={() => start(true)}>
                    Format and other options
                </button>
            </div>
            <SetupBar
                status={status}
                label="Start"
                disabled={packet == undefined || nobody.length > 0 || props.status !== ""}
                onGo={() => start(false)}
            />
        </div>
    );
}
