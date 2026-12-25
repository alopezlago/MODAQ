import * as React from "react";
import * as ReactDOM from "react-dom";
import { initializeIcons } from "@fluentui/react";

import "./moderator.css";
import {
    IGameUpdateMissedPower,
    IGameUpdateProtest,
    IHostNewGame,
    IHostTeam,
    ILiveTeam,
    ITossupBeingRead,
    ModaqControl,
} from "../components/ModaqControl";
import { IdentifierPrompt, PlayerNotePrompt } from "./PlayerNotePrompt";
import { IHostSettings } from "../state/IHostSettings";
import { PACKET_ACCEPT, readPacketFile, packetName as fileStem } from "./packetFile";
import { PacketDrop } from "./PacketDrop";
import { IPacket } from "../state/IPacket";
import { IPlayer } from "../state/TeamState";
import { IErratum } from "../state/IErratum";
import { ITiebreakerItem } from "../contexts/TiebreakerContext";
import { loadDeviceSettings, withDeviceSettings } from "../state/DeviceSettings";
import { IGameFormat } from "../state/IGameFormat";
import * as GameFormats from "../state/GameFormats";
import { IMatch } from "../qbj/QBJ";
import * as QBJ from "../qbj/QBJ";
import { getReadAlongDiagnostics } from "../speech/ReadAlongDiagnostics";
import { setPreferredVoskModelUrl } from "../speech/VoskSpeechEngine";
import { BuzzPanel, JoinRequests, SubmittedAnswers } from "./BuzzPanel";
import { useProtestRequest } from "./protestRecord";
import { SchemePicker } from "./SchemePicker";
import { DEFAULT_SCHEME, powersOf, readScheme, schemeLabel } from "./scoring";
import { useEnterPlayerRequest } from "./enterPlayer";
import { checkMassingerPacket, IMassingerCheck, MASSINGER_TARGET, subcatOf } from "./massingerCheck";
import { pruneOldRoundTimings, useScorecard } from "./Scorecard";
import { DirectorMessages } from "./DirectorMessages";
import { PhoneAlerts, ReadOnPhone, usePhoneHost } from "./PhoneReading";
import {
    InviteButton,
    PhoneGameSetup,
    removeFromRoom,
    SetupBar,
    TeamCard,
    TeamPicker,
    UnplacedPlayers,
    useSmallScreen,
} from "./PhoneSetup";
import { ILineupRow, lineupKey, normName, rollCall } from "./rollCall";
import { MicCheck } from "./MicCheck";
import {
    IMassingerState,
    IRoomMember,
    MassingerControl,
    IPublicRoomState,
    IEveningSummary,
    IRoomSettings,
    IServerErratum,
    ITournamentFormat,
    ITournamentInfo,
    KlaxonApi,
    IArchivedGame,
    IShootoutSession,
    KlaxonClient,
    WithdrawMode,
    readCredentials,
    sessionToken,
} from "./klaxonClient";

// Map a tournament's scoring format to a MODAQ game format.
function gameFormatFor(format: ITournamentFormat | undefined): IGameFormat | undefined {
    if (format == undefined) {
        return undefined;
    }
    const scheme = readScheme(format.tossupScheme);
    return {
        ...GameFormats.ACFGameFormat,
        powers: powersOf(scheme),
        getValue: scheme.correct[scheme.correct.length - 1],
        negValue: scheme.neg,
        bonusesBounceBack: format.hasBonuses && format.bouncebacks === true,
        minimumOvertimeQuestionCount: format.overtimeTossups || 1,
        overtimeIncludesBonuses: format.hasBonuses && format.overtimeBonuses === true,
        regulationTossupCount: format.tossupsPerGame || GameFormats.ACFGameFormat.regulationTossupCount,
        // A tournament without bonuses reads tossups only, so no bonus belongs on screen
        tossupsOnly: !format.hasBonuses,
        displayName: format.tossupScheme + (format.hasBonuses ? "" : " (no bonuses)"),
    };
}

// Filled in by vite (see vite.moderator.config.ts).
declare const __BUILD_VERSION__: string;

initializeIcons();

const code: string = (new URLSearchParams(location.search).get("room") || "").toUpperCase();

export interface IGameTeam {
    name: string;
    // Who starts.
    players: string[];
    // On the team, not starting (can sub in).
    bench?: string[];
    // Of the bench: connected at the roll call and sat out by the moderator.
    // Klaxon keeps their buzzer off; the rest of the bench isn't here, and
    // comes into the game when they connect.
    sitOut?: string[];
}

interface IReadingConfig {
    packet: IPacket;
    // The roster player pool: MODAQ's New Game dialog uses it outside a
    // tournament, and Add Player offers it during a game.
    rosters: IPlayer[];
    // Teams chosen in Klaxon's lobby (every tournament game): the game starts
    // with them at once (see Reading's hostStart); only a team with nobody on
    // it opens the New Game dialog, prefilled. Unset on a resumed game.
    teams?: IGameTeam[];
    board?: IMassingerState;
    onEditPickBan?: () => void;
    round: string;
    // What MODAQ calls the packet, and so the game's QBJ `packets` field: the
    // name of the file it came from, which buzzpoint importers match against
    // the set's packet files. Only when Klaxon doesn't know the file's name is
    // it the round label ("1", "Round 1"), which matches nothing.
    packetName: string;
    errata: IErratum[];
    tiebreakers: ITiebreakerItem[];
    gameFormat: IGameFormat | undefined;
}

// Distinct team names in a roster pool (for the "N teams" hint).
function teamsFromRoster(players: IPlayer[]): string[] {
    const seen: string[] = [];
    for (const player of players) {
        if (player.teamName && seen.indexOf(player.teamName) < 0) {
            seen.push(player.teamName);
        }
    }
    return seen;
}

// --- MASSINGER pick/ban helpers -------------------------------------------

// subcatOf (how a tossup's subcategory is read) lives in massingerCheck.ts,
// next to the packet check that has to read it the same way.

// Group the packet's tossups by subcategory. The board lists them
// alphabetically (everyone's copy follows this order); each subcategory's
// questions stay in packet order.
function deriveSubcats(packet: IPacket): { label: string; indexes: number[] }[] {
    const byLabel = new Map<string, number[]>();
    packet.tossups.forEach((tossup, index) => {
        const label = subcatOf(tossup.metadata);
        const list = byLabel.get(label);
        if (list) {
            list.push(index);
        } else {
            byLabel.set(label, [index]);
        }
    });
    return Array.from(byLabel.entries())
        .map(([label, indexes]) => ({ label, indexes }))
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base", numeric: true }));
}

// True when this game should run the pick/ban phase: the tournament format
// asks for it, the packet is tagged with (multiple) subcategories, and there
// is actually something to ban.
function massingerApplies(format: ITournamentFormat | undefined, packet: IPacket): boolean {
    return format?.massinger === true && packet.tossups.length > MASSINGER_TARGET && deriveSubcats(packet).length >= 2;
}

// Apply a finished (or partial) board to the packet: each subcategory loses
// its LAST `banned` questions from regulation. The banned tossups aren't
// thrown away: they go after the kept ones, in their original packet order,
// so they're the game's tiebreakers (MODAQ reads past the format's 20 only
// when the game is tied). Bonuses are filtered in lockstep only when they
// pair 1:1 with tossups, and the banned ones aren't added back: tiebreakers
// are tossups only. A custom readingOrder can't survive index changes, so it
// is dropped (per the YAPP2 spec, discard the whole field).
function applyMassinger(packet: IPacket, board: IMassingerState): IPacket {
    const removed = new Set<number>();
    for (const subcat of board.subcats) {
        for (let i = 0; i < subcat.banned; i++) {
            removed.add(subcat.indexes[subcat.indexes.length - 1 - i]);
        }
    }
    const filtered: IPacket = {
        ...packet,
        tossups: [
            ...packet.tossups.filter((_, index) => !removed.has(index)),
            ...packet.tossups.filter((_, index) => removed.has(index)),
        ],
    };
    if (packet.bonuses && packet.bonuses.length === packet.tossups.length) {
        filtered.bonuses = packet.bonuses.filter((_, index) => !removed.has(index));
    }
    if (filtered.readingOrder) {
        delete filtered.readingOrder;
    }
    return filtered;
}

const massingerRemaining = (board: IMassingerState): number =>
    board.subcats.reduce((sum, subcat) => sum + (subcat.indexes.length - subcat.banned), 0);

// Picks of one kind a team has left (Infinity on a board saved before the
// server capped them; the server is what enforces it).
function massingerLeft(board: IMassingerState, team: number, type: "ban" | "protect"): number {
    const limit = board.limits?.[type];
    if (limit == undefined || !Number.isFinite(limit)) {
        return Infinity;
    }
    return Math.max(0, limit - board.actions.filter((a) => a.team === team && a.type === type).length);
}

// Pick/ban sounds, synthesized (same voices as the players' room page): soft
// mallet-like notes. A ban falls (two notes down), a protect rises (three up),
// the last seconds tick gently.
let msAudio: AudioContext | undefined;
function msAudioContext(): AudioContext | undefined {
    try {
        msAudio = msAudio ?? new AudioContext();
        if (msAudio.state === "suspended") {
            void msAudio.resume();
        }
        return msAudio.state === "running" ? msAudio : undefined;
    } catch {
        return undefined;
    }
}
function msNote(ctx: AudioContext, t: number, type: OscillatorType, freq: number, dur: number, peak: number): void {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    // A soft attack (no click) and a long, natural fade
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
}
// One mallet note: a sine with a quiet octave above it for warmth.
function msMallet(ctx: AudioContext, t: number, freq: number, dur: number, peak: number): void {
    msNote(ctx, t, "sine", freq, dur, peak);
    msNote(ctx, t, "sine", freq * 2, dur * 0.6, peak * 0.15);
}
// Pick/ban sounds have their own off switch (shared with the players' room
// page through Klaxon's localStorage key), separate from the buzz sounds.
const MS_SOUND_KEY = "bz_massingerSound";
function pickSoundsOn(): boolean {
    try {
        return localStorage.getItem(MS_SOUND_KEY) !== "0";
    } catch {
        return true;
    }
}
function PickSoundToggle(): JSX.Element {
    const [on, setOn] = React.useState(pickSoundsOn);
    return (
        <button
            type="button"
            className="ms-sound-toggle"
            aria-pressed={on}
            title="Pick/ban sounds only. Buzz sounds aren't affected."
            onClick={() => {
                const next = !on;
                try {
                    if (next) {
                        localStorage.removeItem(MS_SOUND_KEY);
                    } else {
                        localStorage.setItem(MS_SOUND_KEY, "0");
                    }
                } catch {
                    // storage blocked: the toggle still works for this page
                }
                msSoundOverride = next;
                setOn(next);
            }}
        >
            {on ? "🔔 Pick sounds on" : "🔕 Pick sounds off"}
        </button>
    );
}
let msSoundOverride: boolean | undefined;
const msSoundsEnabled = (): boolean => msSoundOverride ?? pickSoundsOn();

function playPickSound(type: "ban" | "protect"): void {
    if (!msSoundsEnabled()) {
        return;
    }
    const ctx = msAudioContext();
    if (ctx == undefined) {
        return;
    }
    const t = ctx.currentTime;
    if (type === "ban") {
        // E5 down to A4
        msMallet(ctx, t, 659.3, 0.45, 0.32);
        msMallet(ctx, t + 0.14, 440, 0.7, 0.32);
    } else {
        // C5, E5, G5: a bright little rise
        [523.3, 659.3, 784].forEach((f, i) => msMallet(ctx, t + i * 0.09, f, 0.6, 0.26));
    }
}
function playClockTick(secondsLeft: number): void {
    if (!msSoundsEnabled()) {
        return;
    }
    const ctx = msAudioContext();
    if (ctx != undefined) {
        msNote(ctx, ctx.currentTime, "sine", secondsLeft <= 2 ? 1046.5 : 880, 0.12, 0.14);
    }
}

// The teams (and their players, in order) out of a match QBJ — this is how the
// teams the moderator entered in MODAQ's New Game dialog reach Klaxon, both to
// seed the pick/ban and to link every buzzer to a real player.
function teamsFromMatch(match: IMatch): IGameTeam[] {
    return (match.match_teams ?? []).map((matchTeam) => ({
        name: matchTeam.team?.name ?? "",
        players: (matchTeam.match_players ?? [])
            .map((matchPlayer) => matchPlayer.player?.name ?? "")
            .filter((name) => name !== ""),
    }));
}

const teamsKey = (teams: IGameTeam[]): string => teams.map((t) => `${t.name}:${t.players.join("|")}`).join("/");

// Push the game to Klaxon on every change: the teams (so buzzes are attributed
// to MODAQ players — sent only when they actually change) and the match itself,
// which the server cuts down to the player-safe scoresheet the room shows.
// Called in every mode.
// Where a live update should also be filed as the game's stats: the round (or
// shootout packet id) it is filed under, and whether it is still being played.
interface IExportAs {
    round: string;
    inProgress: boolean;
    atEnd?: boolean;
    regulation?: number;
}

function useGameSync(
    client: KlaxonClient,
    // A shootout reads several packets; this says which one the game on screen
    // is, so the server files its score under that packet rather than under
    // whichever the room has moved to since. Read as each update is sent.
    packetOf?: () => string | null
): (
    match: IMatch,
    inProgress?: boolean,
    currentQuestion?: number,
    hasBonuses?: boolean,
    protests?: IGameUpdateProtest[],
    categories?: string[],
    answers?: string[],
    questions?: string[],
    lastUpdate?: number,
    exportAs?: IExportAs,
    // Tossups in regulation, from the game's own format: the players' "Tossup N of M".
    regulation?: number,
    missedPowers?: IGameUpdateMissedPower[],
    // What the game's tossups are worth, the most first and the neg last.
    tossupValues?: number[]
) => void {
    const lastKey = React.useRef<string>("");
    const hadEvents = React.useRef<boolean>(false);
    // The categories, answers and questions come from the packet, so they are
    // the same on every update of a game. They go up when they change, and
    // otherwise `lists: "same"`: the server keeps them, and says `needLists`
    // if it lost them (a restart), when they are sent again.
    const listsSent = React.useRef<string>("");
    return React.useCallback(
        (
            match: IMatch,
            _inProgress?: boolean,
            currentQuestion?: number,
            hasBonuses?: boolean,
            protests?: IGameUpdateProtest[],
            categories?: string[],
            answers?: string[],
            questions?: string[],
            lastUpdate?: number,
            exportAs?: IExportAs,
            regulation?: number,
            missedPowers?: IGameUpdateMissedPower[],
            tossupValues?: number[]
        ) => {
            const lists = {
                // The whole packet's categories, in packet order. The server
                // alone decides which of them a player may see: it releases a
                // category only once the room has finished that cycle.
                categories: categories ?? [],
                // The packet's answer lines, for a playtest room. Same rule as
                // categories: the server decides who may see one, and only
                // after the room has finished that cycle.
                answers: answers ?? [],
                // The questions themselves. Same rule again: the server decides
                // who sees one, and how far behind the room it runs.
                questions: questions ?? [],
            };
            const listsKey = JSON.stringify(lists);
            const update = {
                action: "modaq_game",
                lastUpdate,
                qbj: match,
                currentQuestion,
                hasBonuses: hasBonuses !== false,
                protests: protests ?? [],
                // For the players' "6 words out of power" and "3 words still in power" (the server drops it unless the room asks for it).
                missedPowers: missedPowers ?? [],
                tossupValues,
                // Which of a shootout's packets this game is (null elsewhere).
                packet: packetOf?.() ?? null,
                regulation,
                // The live stats file rides on this update rather than on a
                // request of its own: it is the same QBJ.
                ...(exportAs ? { export: exportAs } : {}),
            };
            const same = listsKey === listsSent.current;
            listsSent.current = listsKey;
            (client.massinger(same ? { ...update, lists: "same" } : { ...update, ...lists }) as Promise<{
                needLists?: boolean;
            }>)
                .then((r) => {
                    if (r?.needLists) {
                        // Once more with the lists (the stats were already filed).
                        client.massinger({ ...update, ...lists, export: undefined });
                    }
                })
                .catch(() => {
                    listsSent.current = ""; // unsure what arrived: send them next time
                });
            // A game with no events after one that had some is a new game, not
            // an edit of the loaded one: stop overwriting that archive.
            const events = (match.match_questions ?? []).reduce((n, q) => n + (q.buzzes?.length ?? 0), 0);
            if (events === 0 && hadEvents.current) {
                writeGameId(client.code, null);
            }
            hadEvents.current = events > 0;
            const teams = teamsFromMatch(match).filter((t) => t.name !== "" && t.players.length > 0);
            if (teams.length < 2) {
                return;
            }
            const key = teamsKey(teams);
            // Same teams as last sent, unless the room has since let go of them:
            // Next packet clears the room's roster, and a previous game loaded
            // after it has the very teams sent before, so they go up again.
            if (key === lastKey.current && client.lastState?.roster) {
                return;
            }
            lastKey.current = key;
            client.massinger({ action: "set_modaq_teams", teams });
        },
        [client]
    );
}

// The MODAQ player behind the buzz the room is waiting on: the head of the
// latency-fair queue, once it's linked to a player in the game. Undefined until
// the buzz resolves, so nothing is ever shown before the server has decided.
function useBuzzedInPlayer(roomState: IPublicRoomState | undefined): { name: string; teamName: string } | undefined {
    const head = roomState?.queue?.[0];
    const member = head ? (roomState?.members ?? []).find((m) => m.id === head.playerId) : undefined;
    // The roster name when they are linked to one; otherwise the name they joined with and the team they are on.
    // Leaving an unlinked player out here meant the reader had nobody to give the buzz to.
    const name = (member?.rosterPlayer || member?.name || "").trim();
    const teamName = (member?.rosterTeam || member?.effectiveTeam || member?.team || "").trim();
    return React.useMemo(() => (name === "" ? undefined : { name, teamName }), [name, teamName]);
}

// What the buzz menu needs from the room besides the name: the size of the queue, and a way to take the buzz back
// without scoring it. A withdrawn buzz is not a wrong answer — nothing reaches the game — so this is the Klaxon
// side of the menu, and it is only offered in a room that keeps a queue.
function useHostBuzzer(
    client: KlaxonClient,
    roomState: IPublicRoomState | undefined
): { count: number; withdraw: (() => void) | undefined; clear: () => void; restore: (since: number) => void } {
    const count = roomState?.queue?.length ?? 0;
    const queueMode = roomState?.settings?.queueMode === true;
    const withdraw = React.useCallback(() => {
        if (queueMode) {
            client.nextBuzz();
        } else {
            client.resetBuzzer(true);
        }
    }, [client, queueMode]);
    const headId = roomState?.queue?.[0]?.playerId;
    const isShootout = roomState?.shootout != undefined;
    // An accident: the player can buzz again, and anyone queued behind keeps their place
    const clear = React.useCallback(() => {
        if ((queueMode || isShootout) && headId != undefined) {
            client.accidentalBuzz(headId);
        } else {
            client.resetBuzzer();
        }
    }, [client, queueMode, isShootout, headId]);
    // The phone view undid a ruling or a clear: put back the buzz it let go of. The server lists it as one that can be
    // undone a moment after the clear, so look more than once.
    const restore = React.useCallback(
        (since: number) => {
            const from = since + client.clockOffset - 1000;
            const attempt = (tries: number): void => {
                const cleared = client.recent.find((e) => e.undoId != undefined && e.at >= from);
                if (cleared?.undoId != undefined) {
                    void client.restoreBuzzes(cleared.undoId);
                } else if (tries > 0) {
                    setTimeout(() => attempt(tries - 1), 300);
                } else if (queueMode) {
                    // A wrong answer had already handed the buzzer to the next in the queue. Ruling it wrong again
                    // mustn't skip them.
                    alreadyMovedOn.add(client);
                    setTimeout(() => alreadyMovedOn.delete(client), 30000);
                }
            };
            attempt(4);
        },
        [client, queueMode]
    );
    return React.useMemo(() => ({ count, withdraw: count > 0 ? withdraw : undefined, clear, restore }), [
        count,
        withdraw,
        clear,
        restore,
    ]);
}

// Rooms whose queue moved on for a ruling since undone (see useHostBuzzer's restore)
const alreadyMovedOn = new Set<KlaxonClient>();

// Judging a buzz resolves it: clear the Klaxon buzzer, or — a wrong answer in
// queue mode — hand the buzzer to whoever is next in the queue.
function useJudgedHandler(client: KlaxonClient, roomState: IPublicRoomState | undefined): (correct: boolean) => void {
    const queueMode = roomState?.settings?.queueMode === true;
    return React.useCallback(
        (correct: boolean) => {
            if (!correct && queueMode) {
                if (!alreadyMovedOn.delete(client)) {
                    client.nextBuzz();
                }
            } else {
                // Judged: the buzz was scored, so this clear is NOT the
                // moderator declaring an accidental buzz (see resetBuzzer).
                // A wrong one also locks that team out of the tossup.
                client.resetBuzzer(true, !correct);
            }
        },
        [client, queueMode]
    );
}

// --- Shared game -------------------------------------------------------------
// MODAQ persists its whole game to localStorage; Klaxon keeps a copy of that
// snapshot per room. Every moderator screen pushes its snapshot on each change
// and applies the others' as they arrive, so a reload on any device resumes
// at the same question with the same scores, and a co-reader can score the
// same game. Last write wins at whole-game granularity — fine for a reader
// and a scorekeeper who aren't clicking the same thing in the same second.
const sharedSeqKey = (code: string): string => "bz_modaqSeq:" + code;
const readSharedSeq = (code: string): number => Number(localStorage.getItem(sharedSeqKey(code))) || 0;
const writeSharedSeq = (code: string, seq: number): void => {
    try {
        localStorage.setItem(sharedSeqKey(code), String(seq));
    } catch {
        /* ignore */
    }
};

// Before MODAQ mounts: if the server's copy of the game is newer than what
// this device saw last, write it into the localStorage store MODAQ will read.
// Returns the round the shared game is for (undefined when there is none).
async function seedSharedGame(
    client: KlaxonClient,
    storeNameFor: (round: string) => string
): Promise<{ round: string } | undefined> {
    try {
        const { state } = await KlaxonApi.getSharedGame(client.code, client.token);
        if (!state || !state.json) {
            return undefined;
        }
        if (state.seq > readSharedSeq(client.code)) {
            // The game is shared; this screen's settings (microphone tracking, how it shows the game) aren't.
            const store = storeNameFor(state.round);
            localStorage.setItem(store, withDeviceSettings(state.json, localStorage.getItem(store), ["useDarkMode"]));
            writeSharedSeq(client.code, state.seq);
        }
        return { round: state.round };
    } catch {
        return undefined;
    }
}

function useSharedGame(
    client: KlaxonClient,
    round: string,
    // The other moderator moved the room on (Next game): this screen follows,
    // rather than keeping the old game open and pushing it back with its next edit.
    onCleared?: () => void
): {
    remoteState: { json: string; seq: number } | undefined;
    onPersistedState: (json: string) => void;
} {
    const [remoteState, setRemoteState] = React.useState<{ json: string; seq: number } | undefined>(undefined);
    const seqRef = React.useRef<number>(readSharedSeq(client.code));
    const lastJsonRef = React.useRef<string | undefined>(undefined);
    const onClearedRef = React.useRef(onCleared);
    onClearedRef.current = onCleared;

    React.useEffect(
        () =>
            client.onSharedGame((s) => {
                if (s.seq <= seqRef.current) {
                    return; // older than (or the same as) what we have
                }
                seqRef.current = s.seq;
                writeSharedSeq(client.code, s.seq);
                if (s.json == null) {
                    lastJsonRef.current = undefined;
                    onClearedRef.current?.();
                    return;
                }
                if (s.round !== round) {
                    // They moved on to another round: follow them (the boot
                    // path seeds the new game and resumes into it).
                    location.reload();
                    return;
                }
                lastJsonRef.current = s.json;
                setRemoteState({ json: s.json, seq: s.seq });
            }),
        [client, round]
    );

    const onPersistedState = React.useCallback(
        (json: string) => {
            if (json === lastJsonRef.current) {
                return;
            }
            lastJsonRef.current = json;
            client.pushSharedGame(round, json).then((r) => {
                if (typeof r.seq === "number" && r.seq > seqRef.current) {
                    seqRef.current = r.seq;
                    writeSharedSeq(client.code, r.seq);
                }
            });
        },
        [client, round]
    );

    return { remoteState, onPersistedState };
}

// --- Previous games ----------------------------------------------------------
// Outside a tournament there is no director keeping the exports, so the room
// itself remembers the games read in it. Leaving a game (End game, Change
// round, loading another) files the shared snapshot; loading one puts it back
// into MODAQ to fix a score or re-export. The id of a loaded game is kept so
// filing it again overwrites its entry rather than adding a duplicate; a new
// game (no events yet, after one that had some) drops the id.
const gameIdKey = (code: string): string => "bz_modaqGameId:" + code;
const readGameId = (code: string): string | null => localStorage.getItem(gameIdKey(code));
const writeGameId = (code: string, id: string | null): void => {
    try {
        if (id == null) {
            localStorage.removeItem(gameIdKey(code));
        } else {
            localStorage.setItem(gameIdKey(code), id);
        }
    } catch {
        /* ignore */
    }
};

async function archiveCurrentGame(client: KlaxonClient): Promise<void> {
    try {
        await client.archiveGame(readGameId(client.code));
    } catch {
        /* best-effort */
    }
    writeGameId(client.code, null);
}

// Fetch a previous game and stage it for MODAQ: its snapshot goes into the
// localStorage store MODAQ reads on mount, and becomes the room's shared game
// so a co-reader (or a reload) picks it up too.
async function stagePreviousGame(
    client: KlaxonClient,
    id: string,
    storeNameFor: (round: string) => string
): Promise<IArchivedGame & { json: string }> {
    const { game } = await KlaxonApi.getGame(client.code, client.token, id);
    // Its score, not whoever-saved-it's settings (see withDeviceSettings).
    const store = storeNameFor(game.round);
    localStorage.setItem(store, withDeviceSettings(game.json, localStorage.getItem(store), ["useDarkMode"]));
    writeGameId(client.code, game.id);
    const r = await client.pushSharedGame(game.round, game.json);
    if (typeof r.seq === "number") {
        writeSharedSeq(client.code, r.seq);
    }
    return game;
}

function describeGame(g: IArchivedGame): string {
    // However many sides the game had: two reads as "A 120 – B 95", and a
    // three-way or a shootout lists them all rather than giving up.
    const teams =
        g.teams.length > 0 ? g.teams.map((name, i) => `${name} ${g.scores[i] ?? 0}`).join(" – ") : "(teams not set)";
    const progress = g.total > 0 ? ` · Q${Math.min(g.current, g.total)}/${g.total}` : "";
    return `${teams}${progress}`;
}

function PreviousGames(props: {
    client: KlaxonClient;
    showRound: boolean;
    showWhenEmpty?: boolean;
    onLoad: (game: IArchivedGame) => Promise<void>;
}): JSX.Element | null {
    const { client, showRound, showWhenEmpty, onLoad } = props;
    const [games, setGames] = React.useState<IArchivedGame[]>([]);
    const [loaded, setLoaded] = React.useState(false);
    const [busy, setBusy] = React.useState<string | null>(null);
    const [msg, setMsg] = React.useState("");
    React.useEffect(() => {
        KlaxonApi.listGames(client.code, client.token)
            .then((r) => setGames(r.games))
            .catch(() => setGames([]))
            .finally(() => setLoaded(true));
    }, [client]);
    if (games.length === 0) {
        // On the setup screen an empty list is just noise; when the moderator
        // asked for the panel it has to answer them.
        if (!showWhenEmpty) {
            return null;
        }
        return (
            <div className="mod-prev">
                <h3>Previous games in this room</h3>
                <p className="hint">{loaded ? "No finished games yet." : "Loading…"}</p>
            </div>
        );
    }
    return (
        <div className="mod-prev">
            <h3>Previous games in this room</h3>
            <ul>
                {games.map((g) => (
                    <li key={g.id}>
                        <span className="mod-prev-label">
                            {showRound && g.round !== "lite" ? `Round ${g.round} · ` : ""}
                            {describeGame(g)}
                            <span className="mod-prev-when"> · {new Date(g.at).toLocaleString()}</span>
                        </span>
                        <button
                            disabled={busy != null}
                            onClick={async () => {
                                setBusy(g.id);
                                setMsg("");
                                try {
                                    await onLoad(g);
                                } catch (error) {
                                    setMsg((error as Error).message);
                                } finally {
                                    setBusy(null);
                                }
                            }}
                        >
                            {busy === g.id ? "Loading…" : "Load"}
                        </button>
                    </li>
                ))}
            </ul>
            <p className="hint">Load a game to fix or re-export it.</p>
            {msg && <p className="msg">{msg}</p>}
        </div>
    );
}

// Exporting a game also hands the moderator the room's full buzz log
// (*_full_buzz.json: every buzz attempt, late ones included, with question
// numbers) alongside the match JSON, for buzz-point tracking.
function downloadFullBuzz(client: KlaxonClient): void {
    try {
        const a = document.createElement("a");
        a.href = KlaxonApi.fullBuzzUrl(client.code, client.token);
        a.download = `klaxon_${client.code}_full_buzz.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
    } catch {
        /* best-effort */
    }
}

// What a game's files on the moderator's computer are called. In a tournament
// the round and the teams come first, so a folder of them can be told apart
// at a glance ("klaxon_Round-3_Alpha_vs_Beta_ABCD"); elsewhere the room and
// the round.
// A team's name is cut to 20 characters (some run to a sentence), and a game
// with more than three sides is named by how many there were.
const FILE_TEAM_MAX = 20;
const fileWord = (s: string, max = 40): string =>
    s
        .trim()
        .replace(/[^A-Za-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, max)
        .replace(/-+$/, "");
export function gameFileStem(code: string, round: string, qbj: IMatch | undefined, tournament: boolean): string {
    const label = fileWord(round);
    if (!tournament) {
        return `klaxon_${code}_round-${label}`;
    }
    const teams = (qbj?.match_teams ?? [])
        .map((t) => fileWord(t.team?.name ?? "", FILE_TEAM_MAX))
        .filter((n) => n !== "");
    const teamsPart = teams.length > 3 ? `${teams.length}-teams` : teams.join("_vs_");
    const roundPart = /^\d+$/.test(label) ? `Round-${label}` : label || "Round";
    return ["klaxon", roundPart, teamsPart, code].filter((x) => x !== "").join("_");
}

// The game as a QBJ on this computer, whenever the moderator wants one: the
// file stats programs read, whatever becomes of Klaxon's copy.
function downloadGameQbj(client: KlaxonClient, round: string, qbj: IMatch): void {
    try {
        const blob = new Blob([JSON.stringify(qbj, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${gameFileStem(client.code, round, qbj, !!client.lastState?.tournamentCode)}.qbj`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch {
        /* best-effort */
    }
}

// A local copy of a game saved to Klaxon, in case the server's is ever lost:
// the game (QBJ, as filed) and every buzz in the room, including the ones that
// lost the race (the full buzzpoints), in one file. A MASSINGER game also
// carries its pick/ban (`massinger` on the game, as Klaxon's exports have it).
async function downloadGameBackup(client: KlaxonClient, round: string, qbj: IMatch): Promise<void> {
    let buzzpoints: unknown = null;
    try {
        const res = await fetch(KlaxonApi.fullBuzzUrl(client.code, client.token));
        if (res.ok) buzzpoints = await res.json();
    } catch {
        /* the game alone is still worth keeping */
    }
    let game: IMatch & { massinger?: unknown } = qbj;
    try {
        const { record } = await KlaxonApi.getMassinger(client.code, client.token, round);
        if (record) game = { ...qbj, massinger: record };
    } catch {
        /* no pick/ban, or unreachable: the game as it is */
    }
    try {
        const backup = {
            format: "klaxon-game-backup-1",
            room: client.code,
            tournament: client.lastState?.tournamentCode ?? null,
            round,
            teams: (qbj.match_teams ?? []).map((t) => t.team?.name ?? ""),
            savedAt: new Date().toISOString(),
            game,
            buzzpoints,
        };
        const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${gameFileStem(client.code, round, qbj, !!client.lastState?.tournamentCode)}_backup.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch {
        /* best-effort */
    }
}

// A game counts as played once a question has been read in it: an untouched
// game has no stats worth handing over.
function hasPlayed(qbj: IMatch | undefined): qbj is IMatch {
    return (qbj?.match_questions?.length ?? 0) > 0;
}

// Starting the next game hands the reader the stats of the one just read, as
// the QBJ MODAQ would export: outside a tournament nobody else keeps them.
function downloadGameStats(code: string, qbj: IMatch, gameNumber: number): void {
    try {
        const blob = new Blob([JSON.stringify(qbj, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `klaxon_${code}_game${gameNumber}.qbj`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch {
        /* best-effort */
    }
}

// MODAQ's New Game dialog only shows its packet file picker when a parse
// service is configured (JSON packets are parsed in the browser; only .docx
// files go to the service). This is Klaxon's own route, which proxies to the
// YAPP instance Klaxon deploys (see /api/yapp/parse in server/index.js) — so a
// moderator loading a .docx stays on one origin and gets our parser, not a
// third party's. Relative on purpose: it follows whatever host serves this page.
const YAPP_SERVICE_URL = "/api/yapp/parse?modaq=true";

// Shown under MODAQ's packet picker in LITE mode only. A lite reader brings
// their own packet file, so the converter is worth pointing at right where
// they go looking for one; in tournament mode the packet comes from the
// director instead, and the link would just be noise. Module-level so its
// identity is stable across renders (ModaqControl diffs the prop by reference).
const PACKET_PARSER_LINK = {
    text: "Word packet? Convert it with the packet parser",
    url: "/yapp",
};

function serverErratumToErratum(e: IServerErratum): IErratum {
    return {
        questionNumber: e.questionNumber,
        questionType: e.questionType,
        thrownOut: e.thrownOut,
        text: e.text,
        at: e.at,
    };
}

// --- theme -----------------------------------------------------------------------
// Klaxon's theme (dark or light) lives in /js/theme.js, shared by every Klaxon
// page: it stamps html[data-theme] and announces changes with a `klaxon-theme`
// event, including a change made in another tab. This page follows it, and so
// does MODAQ — turning on MODAQ's own Dark mode option sets Klaxon's theme, so
// the two never disagree.
interface IKlaxonThemeApi {
    get(): "dark" | "light";
    set(pref: "dark" | "light" | "system"): void;
}
const klaxonTheme = (): IKlaxonThemeApi | undefined =>
    ((window as unknown) as { klaxonTheme?: IKlaxonThemeApi }).klaxonTheme;
const currentTheme = (): "dark" | "light" =>
    klaxonTheme()?.get() ?? (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

function useKlaxonDark(): [boolean, (dark: boolean) => void] {
    const [dark, setDark] = React.useState(() => currentTheme() === "dark");
    React.useEffect(() => {
        const follow = (): void => setDark(currentTheme() === "dark");
        document.addEventListener("klaxon-theme", follow);
        follow();
        return () => document.removeEventListener("klaxon-theme", follow);
    }, []);
    const choose = React.useCallback((next: boolean) => {
        const api = klaxonTheme();
        if (api) {
            api.set(next ? "dark" : "light");
        } else {
            setDark(next);
        }
    }, []);
    return [dark, choose];
}

// MODAQ, in the page's theme. Never asks whether to abandon an old game: here
// a game is only ever old because someone reopened it on purpose (from their
// games page, the room's previous games, or an old room).
function KlaxonModaq(
    allProps: React.ComponentProps<typeof ModaqControl> & {
        room: { client: KlaxonClient; state: IPublicRoomState | undefined };
    }
): JSX.Element {
    const { room, ...props } = allProps;
    const [tossup, setTossup] = React.useState<ITossupBeingRead | undefined>(undefined);
    const [dark, setDark] = useKlaxonDark();
    const [deviceSettings, onDeviceSettingsChange] = useAccountModaqSettings();
    // Klaxon's protest panel asking MODAQ to record a protest (protestRecord.ts)
    const [protestRequest, onProtestRequestResult] = useProtestRequest();
    // Klaxon's buzz panel putting a player the moderator just added in the game (enterPlayer.ts)
    const [enterPlayerRequest, onEnterPlayerRequestResult] = useEnterPlayerRequest();
    const hostBuzzer = useHostBuzzer(room.client, room.state);
    const [phoneHost, closePhonePanel] = usePhoneHost(room.client, room.state);
    return (
        <>
        {closePhonePanel}
        <ModaqControl
            {...props}
            onTossupChange={setTossup}
            onClearBuzz={hostBuzzer.clear}
            onRestoreBuzz={hostBuzzer.restore}
            phoneHost={phoneHost}
            aboveTossup={
                <>
                    <PhoneAlerts client={room.client} state={room.state} />
                    <IdentifierPrompt client={room.client} state={room.state} tossup={tossup} />
                    <PlayerNotePrompt client={room.client} state={room.state} tossup={tossup} />
                </>
            }
            belowTossup={<SubmittedAnswers state={room.state} client={room.client} question={tossup?.questionNumber} />}
            protestRequest={protestRequest}
            onProtestRequestResult={onProtestRequestResult}
            enterPlayerRequest={enterPlayerRequest}
            onEnterPlayerRequestResult={onEnterPlayerRequestResult}
            promptIfOld={false}
            darkMode={dark}
            onDarkModeChange={setDark}
            deviceSettings={deviceSettings}
            onDeviceSettingsChange={onDeviceSettingsChange}
        />
        </>
    );
}

// A signed-in moderator's MODAQ settings (the Font dialog, read-along, how the
// screen shows the game) follow their account, so another device opens the way
// the last one was left. Fetched once per page; every change is saved back, a
// moment after the last one. An account with none yet starts with this
// device's. Signed out, MODAQ keeps them in this browser as before.
let accountSettingsLoad: Promise<Record<string, unknown> | undefined> | undefined;
let accountSettingsTimer: ReturnType<typeof setTimeout> | undefined;
function loadAccountModaqSettings(): Promise<Record<string, unknown> | undefined> {
    if (!sessionToken()) {
        return Promise.resolve(undefined);
    }
    accountSettingsLoad ??= KlaxonApi.me()
        .then(({ account }) => {
            const saved = account?.modaqSettings;
            if (saved && Object.keys(saved).length > 0) {
                return saved;
            }
            const local = loadDeviceSettings();
            if (local && Object.keys(local).length > 0) {
                KlaxonApi.saveModaqSettings(local).catch(() => undefined);
            }
            return undefined;
        })
        .catch(() => undefined);
    return accountSettingsLoad;
}
function useAccountModaqSettings(): [
    Record<string, unknown> | undefined,
    ((settings: Record<string, unknown>) => void) | undefined
] {
    const [settings, setSettings] = React.useState<Record<string, unknown> | undefined>(undefined);
    React.useEffect(() => {
        let live = true;
        loadAccountModaqSettings().then((s) => {
            if (live && s) {
                setSettings(s);
            }
        });
        return () => {
            live = false;
        };
    }, []);
    const save = React.useCallback((next: Record<string, unknown>) => {
        if (!sessionToken()) {
            return;
        }
        // Later screens on this page open with what was just chosen.
        accountSettingsLoad = Promise.resolve(next);
        clearTimeout(accountSettingsTimer);
        accountSettingsTimer = setTimeout(() => {
            KlaxonApi.saveModaqSettings(next).catch(() => undefined);
        }, 800);
    }, []);
    return [settings, save];
}

function ThemeToggle(): JSX.Element {
    const [dark, setDark] = useKlaxonDark();
    const label = dark ? "Switch to light mode" : "Switch to dark mode";
    return (
        <button className="kx-theme" onClick={() => setDark(!dark)} aria-label={label} title={label}>
            {dark ? "☀" : "☾"}
        </button>
    );
}

// Read-along diagnostics for the bug report form (/feedback), which opens in
// another tab and so can't see this page's memory. It asks every open reader
// tab over a BroadcastChannel; a copy saved whenever this page is hidden covers
// a reader who closed the tab before reporting. Same keys as public/js/feedback.js.
const DIAGNOSTICS_CHANNEL = "klaxon-diagnostics";

// Klaxon serves the local speech model itself (fetched into the image at build
// time, see klaxon/Dockerfile), for read-along in browsers whose own speech
// recognition can't be used — Brave, Firefox. It's ~40 MB and only for the
// room's moderators: the server hands this page a short-lived cookie for
// /models once it shows a staff credential, and refuses the file without one.
setPreferredVoskModelUrl(`${location.origin}/models/vosk-model-small-en-us-0.15.tar.gz`, async () => {
    await fetch("/api/model-access", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code, token: readCredentials(code).token, sessionToken: sessionToken() }),
    });
});
const DIAGNOSTICS_KEY = "klaxonReadAlongDiagnostics";

function saveReadAlongDiagnostics(): void {
    try {
        localStorage.setItem(
            DIAGNOSTICS_KEY,
            JSON.stringify({ at: Date.now(), room: code, text: getReadAlongDiagnostics() })
        );
    } catch {
        /* storage full or blocked; the live channel still works */
    }
}

if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(DIAGNOSTICS_CHANNEL);
    channel.onmessage = (event: MessageEvent) => {
        if (event.data?.type === "request-read-along") {
            channel.postMessage({ type: "read-along", room: code, text: getReadAlongDiagnostics() });
        }
    };
}
document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
        saveReadAlongDiagnostics();
    }
});

// Keep the screen on while reading from a tablet or phone: a long tossup with
// no taps would otherwise dim and lock it mid-question (and stop read-along's
// microphone with it). The browser drops the lock whenever the page is hidden,
// so it's asked for again on the way back, and on a tap for browsers that only
// grant it then. Unsupported or refused: the screen sleeps as before.
interface IWakeLockSentinel {
    release(): Promise<void>;
    addEventListener(type: "release", listener: () => void): void;
}
let screenLock: IWakeLockSentinel | undefined;
let screenLockPending = false;
async function keepScreenOn(): Promise<void> {
    const wakeLock = ((navigator as unknown) as { wakeLock?: { request(type: "screen"): Promise<IWakeLockSentinel> } })
        .wakeLock;
    if (
        wakeLock == undefined ||
        screenLock != undefined ||
        screenLockPending ||
        document.visibilityState !== "visible"
    ) {
        return;
    }
    screenLockPending = true;
    try {
        const lock: IWakeLockSentinel = await wakeLock.request("screen");
        lock.addEventListener("release", () => {
            if (screenLock === lock) {
                screenLock = undefined;
            }
        });
        screenLock = lock;
    } catch {
        /* not allowed right now; asked again on the next visit or tap */
    }
    screenLockPending = false;
}
document.addEventListener("visibilitychange", () => void keepScreenOn());
document.addEventListener("pointerdown", () => void keepScreenOn(), { passive: true });
void keepScreenOn();

// The round the schedule has this room playing next: the one after the round
// it last finished, else the one it is on; with nothing played yet, the first
// scheduled (or, for Swiss, where rounds appear as they are paired, the newest).
async function scheduledRound(info: ITournamentInfo, code: string): Promise<string | undefined> {
    const rows = info.schedule.filter((r) => r.room === code);
    if (!rows.length) {
        return undefined;
    }
    let st: { state?: string; round?: string } | undefined;
    try {
        st = (await KlaxonApi.getRoomStatus(info.code)).rooms[code];
    } catch {
        st = undefined;
    }
    const at = st?.round != null ? rows.findIndex((r) => r.round === String(st?.round)) : -1;
    if (at >= 0) {
        return (st?.state === "finished" && rows[at + 1] ? rows[at + 1] : rows[at]).round;
    }
    return (info.format?.swiss ? rows[rows.length - 1] : rows[0]).round;
}

// The Klaxon bar every page carries, so the moderator knows where they are and
// can get back to the room or start another game.
function KlaxonHeader(props: { code: string }): JSX.Element {
    const creds = readCredentials(props.code);
    const [copied, setCopied] = React.useState(false);
    const [micCheck, setMicCheck] = React.useState(false);
    const [phone, setPhone] = React.useState(false);
    // On a phone the actions are folded away
    const [open, setOpen] = React.useState(false);
    // In a tournament room the crumbs name the tournament (its rooms and
    // standings) and the room, as the players' room page does.
    const [where, setWhere] = React.useState<{ roomName?: string; tcode?: string; tname?: string }>({});
    React.useEffect(() => {
        let gone = false;
        void (async () => {
            try {
                const room = await KlaxonApi.getRoomInfo(props.code);
                if (gone) return;
                setWhere({ roomName: room.name || undefined, tcode: room.tournamentCode || undefined });
                if (room.tournamentCode) {
                    const t = await KlaxonApi.getTournament(room.tournamentCode);
                    if (!gone) setWhere({ roomName: room.name || undefined, tcode: room.tournamentCode, tname: t.name });
                }
            } catch {
                /* the crumbs stay generic */
            }
        })();
        return () => {
            gone = true;
        };
    }, [props.code]);
    const copyLink = async (): Promise<void> => {
        try {
            await navigator.clipboard.writeText(`${location.origin}/${props.code}`);
        } catch {
            /* clipboard may be blocked; ignore */
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 1200);
    };
    return (
        <header className={"kx-bar" + (open ? " open" : "")}>
            <button className="kx-more" aria-expanded={open} onClick={() => setOpen(!open)}>
                {open ? "Close" : "Menu"}
            </button>
            <nav className="kx-crumbs" aria-label="Breadcrumb">
                <a className="kx-crumb kx-mark" href="/">
                    Klaxon
                </a>
                <span className="kx-sep">›</span>
                {where.tcode ? (
                    <a
                        className="kx-crumb kx-crumb-tournament"
                        href={`/tp/${where.tcode}?room=${props.code}`}
                        title="The tournament's rooms and standings"
                    >
                        {where.tname || where.tcode}
                    </a>
                ) : (
                    <a className="kx-crumb" href="/" title="Create or join another room">
                        New room
                    </a>
                )}
                <span className="kx-sep">›</span>
                <span className="kx-code">{props.code}</span>
                {where.roomName && where.roomName !== props.code && <span className="kx-crumb kx-room-name">{where.roomName}</span>}
                <span className="kx-sep">›</span>
                <span className="kx-crumb" aria-current="page">
                    MODAQ reader
                </span>
            </nav>
            <div className="kx-right">
                <button className="kx-action" onClick={copyLink}>
                    {copied ? "Copied!" : "Copy player link"}
                </button>
                <button
                    className="kx-action kx-to-phone"
                    onClick={() => setPhone(true)}
                    title="A code that opens this game on your phone"
                >
                    Read from your phone
                </button>
                {phone && <ReadOnPhone code={props.code} onClose={() => setPhone(false)} />}
                {/* The room's settings on a page of their own (not the plain
                    buzzer view, whose game controls only muddied which page
                    runs the game), beside this one so the game stays put. */}
                <a
                    className="kx-action"
                    href={`/r/${props.code}/options`}
                    target="_blank"
                    rel="opener"
                    title="Buzzer, answers, chat and invite links"
                >
                    Room options ↗
                </a>
                <button className="kx-action" onClick={() => setMicCheck(true)} title="Record yourself and hear it back">
                    How do I sound?
                </button>
                {micCheck && <MicCheck onClose={() => setMicCheck(false)} />}
                {/* The form offers to attach the read-along diagnostics, so a
                    report about the microphone carries what it heard. */}
                <a
                    className="kx-action"
                    href={`/feedback?from=${encodeURIComponent(location.href)}`}
                    target="_blank"
                    rel="noopener"
                    onClick={saveReadAlongDiagnostics}
                    title="Sends what read-along heard too"
                >
                    Report a problem ↗
                </a>
                <span className="kx-pill">{creds.role === "co-reader" ? "co-reader" : "reader"}</span>
                <ThemeToggle />
            </div>
        </header>
    );
}

function Moderator(): JSX.Element {
    return (
        <>
            <KlaxonHeader code={code} />
            <ModeratorBody />
        </>
    );
}

function ModeratorBody(): JSX.Element {
    const clientRef = React.useRef<KlaxonClient | undefined>(undefined);
    const [phase, setPhase] = React.useState<
        | "connecting"
        | "error"
        | "setup"
        | "lobby"
        | "pickban"
        | "reading"
        | "lite"
        | "account"
        | "shootout-setup"
        | "shootout"
    >("connecting");
    const [fatal, setFatal] = React.useState<string>("");
    // When the fix for an error is signing in, the error view offers the link.
    const [signInUrl, setSignInUrl] = React.useState<string | null>(null);
    // The account phase gates on actual tournament MEMBERSHIP (not just packet
    // access) when the socket join itself was denied for a missing approval.
    const [needsMembership, setNeedsMembership] = React.useState(false);
    const [roomState, setRoomState] = React.useState<IPublicRoomState | undefined>(undefined);

    // Setup inputs
    const [rosterPlayers, setRosterPlayers] = React.useState<IPlayer[]>([]);
    const [centralRoster, setCentralRoster] = React.useState(false); // roster came from the tournament
    const [serverPackets, setServerPackets] = React.useState<string[]>([]);
    // The rounds the director has released change during the day: the setup
    // screen re-reads them whenever it is shown (Change round / teams comes
    // back here) and whenever Klaxon says the releases changed.
    React.useEffect(() => {
        const client = clientRef.current;
        if (phase !== "setup" || !client) {
            return;
        }
        const refresh = (): void => {
            KlaxonApi.listPackets(client.code, client.token)
                .then(({ packets }) => setServerPackets(packets))
                .catch(() => {
                    /* keep the list we have */
                });
        };
        refresh();
        return client.onPacketsChanged(refresh);
    }, [phase]);
    const [tournament, setTournament] = React.useState<ITournamentInfo | undefined>(undefined);
    const [tournamentFormat, setTournamentFormat] = React.useState<ITournamentFormat | undefined>(undefined);
    const [round, setRound] = React.useState<string>("1");
    // A Swiss round published while this screen is up: the schedule (and the
    // round this room plays next) comes again.
    React.useEffect(() => {
        const client = clientRef.current;
        const tcode = client?.lastState?.tournamentCode;
        if (phase !== "setup" || !client || !tcode) {
            return;
        }
        return client.onTournamentChanged(() => {
            KlaxonApi.getTournament(tcode)
                .then(async (info) => {
                    setTournament(info);
                    const next = await scheduledRound(info, client.code);
                    if (next) {
                        setRound(next);
                    }
                })
                .catch(() => {
                    /* keep what we have */
                });
        });
    }, [phase]);
    // Whether the moderator chose the packet on this visit to the setup screen.
    // Nothing is picked for them: the round label is pre-filled (the schedule,
    // the round just played), but reading the wrong packet is worse than one
    // more click.
    const [packetPicked, setPacketPicked] = React.useState<boolean>(false);
    const [packetFile, setPacketFile] = React.useState<File | undefined>(undefined);
    React.useEffect(() => {
        if (phase === "setup") {
            setPacketPicked(false);
            // The file chosen for the last game too: the file box comes back
            // empty, and a file still held here was read again (under the last
            // round's label) by a moderator who only pressed Start.
            setPacketFile(undefined);
        }
    }, [phase]);
    const [setupMsg, setSetupMsg] = React.useState<string>("");
    const [starting, setStarting] = React.useState<boolean>(false);

    const [config, setConfig] = React.useState<IReadingConfig | undefined>(undefined);

    // A tournament game being set up in Klaxon's lobby: the loaded (not yet
    // pick/ban-filtered) packet, and the teams chosen there. `pickBan` when the
    // round runs a MASSINGER pick/ban between the lobby and the game.
    const [pickban, setPickban] = React.useState<
        | {
              round: string;
              packet: IPacket;
              rosters: IPlayer[];
              teams?: IGameTeam[];
              pickBan: boolean;
              // A MASSINGER tournament's check of this packet: why there's no
              // pick/ban, or what's off about its subcategories.
              packetCheck?: IMassingerCheck;
              // The pick/ban options chosen on the setup screen: the board starts
              // with them as soon as the pick/ban screen opens.
              options?: IPickBanOptions;
          }
        | undefined
    >(undefined);

    // Connect + bootstrap once.
    React.useEffect(() => {
        if (!code) {
            setFatal("No room given. Open your reader link.");
            setPhase("error");
            return;
        }
        const client = new KlaxonClient(code);
        clientRef.current = client;
        // Two ways in: the room's reader link (staff token), or a logged-in
        // account the director approved for this tournament. Without either,
        // this address is just the room's: a moderator who copies it out of
        // the address bar has sent a player link, so that's what it opens. A
        // moderator on a new device signs in from the player page's gate, or
        // uses the reader invite link.
        if (!client.token && !sessionToken()) {
            window.location.replace(`/r/${code}`);
            return;
        }

        client.onState((state) => setRoomState(state));
        client
            .connect()
            .then(async (state) => {
                setRoomState(state);
                // Lite MODAQ mode skips all tournament infrastructure: no roster,
                // round packets, server export, or errata. The moderator just
                // gets MODAQ (with its own New Game / packet loader / export) next
                // to the Klaxon buzzer.
                if (state.settings?.modaqLite) {
                    await seedSharedGame(client, () => `klaxon-lite-${code}`);
                    // A shootout starts with the host's setup (packets, notes,
                    // withdraw rule) and goes straight back to reading after it.
                    if (state.settings?.shootout) {
                        setPhase((state.shootout?.session?.packets.length ?? 0) > 0 ? "shootout" : "shootout-setup");
                        return;
                    }
                    setPhase("lite");
                    return;
                }
                // Gate on account approval BEFORE fetching centralized artifacts,
                // so an unapproved reader doesn't trigger 403s.
                if ((await decideStartPhase(state.tournamentCode)) === "account") {
                    setPhase("account");
                    return;
                }
                const boot = await bootstrap(client, state);
                // A reload mid-game goes straight back into the round being
                // read — no re-picking the round, roster, or packet.
                if (await tryResume(client, boot)) {
                    return;
                }
                setPhase("setup");
            })
            .catch((error: Error & { denyReason?: string; state?: IPublicRoomState }) => {
                // Signed in to an account that can't moderate this room, with no
                // reader link: a player who was sent the moderator's address.
                // Send them to the room. (With a token that doesn't match, keep
                // the explanation: that is a moderator with a stale link.)
                if (error.denyReason != undefined && !client.token) {
                    window.location.replace(`/r/${code}`);
                    return;
                }
                if (error.denyReason === "not_logged_in") {
                    setFatal("Sign in with your reader account to moderate this room.");
                    setSignInUrl(`/account?return=${encodeURIComponent(`/modaq?room=${code}`)}`);
                } else if (error.denyReason === "not_approved" && error.state?.tournamentCode) {
                    // Known account, not approved yet: offer the request-access
                    // flow; approval needs a fresh join, so reload afterwards.
                    setRoomState(error.state);
                    setNeedsMembership(true);
                    setPhase("account");
                    return;
                } else if (error.denyReason === "not_approved") {
                    setFatal("Your account isn't approved for this tournament. Ask the director to add you.");
                } else {
                    setFatal(error.message);
                }
                setPhase("error");
            });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    interface IBootstrapData {
        rosterList: IPlayer[];
        format: ITournamentFormat | undefined;
    }

    async function bootstrap(client: KlaxonClient, state: IPublicRoomState): Promise<IBootstrapData> {
        // Roster (default teams/players for this tournament).
        let rosterList: IPlayer[] = [];
        try {
            const { roster } = await KlaxonApi.getRoster(code, client.token);
            if (roster) {
                const parsed = QBJ.parseRegistration(roster);
                if (parsed.success) {
                    rosterList = parsed.value.map((p) => ({
                        name: p.name,
                        teamName: p.teamName,
                        isStarter: p.isStarter,
                    }));
                    setRosterPlayers(rosterList);
                    setCentralRoster(true);
                }
            }
        } catch {
            /* no roster is fine */
        }

        // Round packets already uploaded for this bucket.
        try {
            const { packets } = await KlaxonApi.listPackets(code, client.token);
            setServerPackets(packets);
        } catch {
            /* ignore */
        }

        // Tournament schedule, to prefill the round for this room. Teams are
        // chosen later in MODAQ's own New Game dialog.
        let format: ITournamentFormat | undefined = undefined;
        if (state.tournamentCode) {
            try {
                const info = await KlaxonApi.getTournament(state.tournamentCode);
                setTournament(info);
                setTournamentFormat(info.format);
                format = info.format;
                const next = await scheduledRound(info, code);
                if (next) {
                    setRound(next);
                }
            } catch {
                /* ignore */
            }
        }
        return { rosterList, format };
    }

    // The Reading view keeps this marker pointing at the round while its live
    // sync says the game is still in progress (cleared once the game is final).
    // If it's set when the page loads, jump straight back into that round:
    // fetch its packet/errata/tiebreakers from the server and let MODAQ's
    // persisted state restore the game at the exact question.
    async function tryResume(client: KlaxonClient, boot: IBootstrapData): Promise<boolean> {
        // The shared game (another device, or the other moderator) wins over
        // this device's own marker: it's the game the room is actually playing.
        const shared = await seedSharedGame(client, (r) => `klaxon-${code}-${r}`);
        if (shared) {
            try {
                localStorage.setItem("bz_modaqLive:" + code, shared.round);
            } catch {
                /* ignore */
            }
        }
        const liveRound = shared?.round || localStorage.getItem("bz_modaqLive:" + code);
        if (!liveRound) {
            return false;
        }
        try {
            let packet = await KlaxonApi.getPacket<IPacket>(code, client.token, liveRound);
            if (!Array.isArray(packet.tossups)) {
                return false;
            }
            // A MASSINGER game reads the pick/ban-filtered packet, so re-apply
            // the round's persisted board when there is one.
            let board: IMassingerState | undefined;
            try {
                const { massinger } = await KlaxonApi.getMassinger(code, client.token, liveRound);
                if (massinger && massinger.status === "done") {
                    packet = applyMassinger(packet, massinger);
                    board = massinger;
                }
            } catch {
                /* no board (or fetch hiccup): read the full packet */
            }
            // The board comes along only to show what was banned; with no teams
            // given, MODAQ's saved game is what resumes.
            await enterReading(
                client,
                liveRound,
                packet,
                boot.rosterList,
                boot.format,
                board ? { teams: [], board } : undefined
            );
            return true;
        } catch {
            // Packet unavailable (or any other hiccup): fall back to setup.
            return false;
        }
    }

    // If the tournament requires approved reader accounts, gate on that before
    // the setup screen.
    async function decideStartPhase(tcode: string | null): Promise<"account" | "setup"> {
        if (!tcode) return "setup";
        try {
            const access = await KlaxonApi.getAccess(tcode);
            if (access.required && access.status !== "approved") return "account";
        } catch {
            /* if the check fails, fall through to setup; the server still gates reads */
        }
        return "setup";
    }

    const teams = teamsFromRoster(rosterPlayers);
    const isSmall = useSmallScreen();

    // Let the moderator bring their own roster (registration QBJ) — parsed
    // locally to feed MODAQ's New Game player pool, without touching the
    // tournament's director-managed roster.
    async function onRosterFile(file: File | undefined): Promise<void> {
        if (!file) return;
        try {
            const text = await file.text();
            const parsed = QBJ.parseRegistration(text);
            if (!parsed.success) {
                setSetupMsg("Roster: " + parsed.message);
                return;
            }
            setRosterPlayers(parsed.value.map((p) => ({ name: p.name, teamName: p.teamName, isStarter: p.isStarter })));
            setSetupMsg("");
        } catch (error) {
            setSetupMsg("Couldn't read roster: " + (error as Error).message);
        }
    }

    async function loadPacketForStart(client: KlaxonClient, roundLabel: string): Promise<IPacket> {
        // A freshly chosen file wins; upload it so other moderators/the TD get it too.
        if (packetFile) {
            const { packet: parsed } = await readPacketFile(packetFile, setSetupMsg);
            setSetupMsg("");
            await KlaxonApi.savePacket(code, client.token, roundLabel, parsed, packetFile.name);
            return parsed;
        }
        // Otherwise use the packet already stored for this round.
        if (serverPackets.indexOf(roundLabel) >= 0) {
            const stored = await KlaxonApi.getPacket<IPacket>(code, client.token, roundLabel);
            if (!Array.isArray(stored.tossups)) {
                throw new Error("Stored packet for this round is invalid.");
            }
            return stored;
        }
        throw new Error("Choose a packet file or a round that has one.");
    }

    // Fetch the round's errata + tiebreakers and enter the reading view. Shared
    // by the setup screen's Start button and the auto-resume path on reload.
    async function enterReading(
        client: KlaxonClient,
        roundLabel: string,
        packet: IPacket,
        rosters: IPlayer[],
        format: ITournamentFormat | undefined,
        massinger?: { teams: IGameTeam[]; board?: IMassingerState; onEdit?: () => void }
    ): Promise<void> {
        let errata: IErratum[] = [];
        try {
            const { errata: serverErrata } = await KlaxonApi.getErrata(code, client.token);
            errata = serverErrata.filter((e) => (e.round ?? "") === roundLabel).map(serverErratumToErratum);
        } catch {
            /* ignore */
        }

        let tiebreakers: ITiebreakerItem[] = [];
        try {
            const res = await KlaxonApi.getTiebreakers(code, client.token);
            tiebreakers = res.tiebreakers || [];
        } catch {
            /* none is fine */
        }

        // The round's packet file name, which Klaxon keeps for every upload
        // (the moderator's own file included: loadPacketForStart saved it
        // first). Asked for here, not taken from the setup screen's list, so
        // every way into a game (start, resume, lobby, pick/ban) gets it.
        let packetName = roundLabel;
        try {
            const { sources } = await KlaxonApi.listPackets(code, client.token);
            packetName = sources?.[roundLabel] || roundLabel;
        } catch {
            /* the round label it is */
        }

        // The director may have changed the format since this page loaded.
        if (tournament) {
            try {
                format = (await KlaxonApi.getTournament(tournament.code)).format ?? format;
            } catch {
                /* the one this page has */
            }
        }

        // Teams come from Klaxon's lobby in a tournament; otherwise MODAQ's New
        // Game dialog sets them, with the roster as its player pool.
        setRound(roundLabel);
        setConfig({
            packet,
            rosters,
            teams: massinger?.teams,
            board: massinger?.board,
            onEditPickBan: massinger?.onEdit,
            round: roundLabel,
            packetName,
            errata,
            tiebreakers,
            gameFormat: gameFormatFor(format),
        });
        setPhase("reading");
    }

    // Players a moderator adds mid-game flow back into the shared roster, so
    // re-fetch it when starting a round instead of trusting the page-load copy.
    // A roster the moderator uploaded themselves (BYO) is never clobbered.
    async function refreshCentralRoster(client: KlaxonClient): Promise<IPlayer[] | undefined> {
        if (!centralRoster) return undefined;
        try {
            const { roster } = await KlaxonApi.getRoster(code, client.token);
            if (!roster) return undefined;
            const parsed = QBJ.parseRegistration(roster);
            if (!parsed.success) return undefined;
            const list = parsed.value.map((p) => ({ name: p.name, teamName: p.teamName, isStarter: p.isStarter }));
            setRosterPlayers(list);
            return list;
        } catch {
            return undefined;
        }
    }

    async function onStart(): Promise<void> {
        const client = clientRef.current;
        if (!client) return;
        const roundLabel = round.trim();
        if (roundLabel === "") {
            setSetupMsg("Name the round.");
            return;
        }
        // The label is pre-filled with the round just played: a second game
        // under it is nearly always the next round, mislabeled.
        if (client.lastState?.tournamentCode) {
            try {
                const { games } = await KlaxonApi.listGames(client.code, client.token);
                const before = games.find((g) => g.round === roundLabel && g.current > 0);
                if (
                    before &&
                    !window.confirm(
                        `This room already played round "${roundLabel}" (${describeGame(before)}). Start another game as round "${roundLabel}"?`
                    )
                ) {
                    return;
                }
            } catch {
                /* can't tell: start */
            }
        }
        setStarting(true);
        setSetupMsg("");
        try {
            const packet = await loadPacketForStart(client, roundLabel);
            const freshRoster = await refreshCentralRoster(client);
            const rosters = freshRoster ?? rosterPlayers;
            // The director may have changed the format (the pick/ban timer, who
            // picks) since this page opened: read it again for each game.
            let format = tournamentFormat;
            if (roomState?.tournamentCode) {
                try {
                    format = (await KlaxonApi.getTournament(roomState.tournamentCode)).format ?? format;
                    setTournamentFormat(format);
                } catch {
                    /* keep the one loaded with the page */
                }
            }
            // Every tournament game is set up in Klaxon's lobby: the two teams,
            // who is playing, and which buzzer is whose. A MASSINGER round runs
            // its pick/ban after that. Rooms outside a tournament keep MODAQ's
            // own New Game dialog.
            const pickBan = massingerApplies(format, packet);
            if (pickBan || roomState?.tournamentCode) {
                const packetCheck = format?.massinger === true ? checkMassingerPacket(packet) : undefined;
                setPickban({ round: roundLabel, packet, rosters, pickBan, packetCheck });
                setPhase("lobby");
                return;
            }
            await enterReading(client, roundLabel, packet, rosters, format);
        } catch (error) {
            setSetupMsg((error as Error).message);
        } finally {
            setStarting(false);
        }
    }

    if (phase === "connecting") {
        return (
            <div className="mod-center">
                <p>Connecting to room {code}…</p>
            </div>
        );
    }

    if (phase === "lite") {
        return <LiteReading code={code} client={clientRef.current!} roomState={roomState} />;
    }

    if (phase === "shootout-setup") {
        const hasSession = (roomState?.shootout?.session?.packets.length ?? 0) > 0;
        return roomState?.tournamentCode ? (
            <TournamentShootoutSetup
                code={code}
                tcode={roomState.tournamentCode}
                client={clientRef.current!}
                roomState={roomState}
                onDone={() => setPhase("shootout")}
                onCancel={hasSession ? () => setPhase("shootout") : undefined}
            />
        ) : (
            <ShootoutSetup
                code={code}
                client={clientRef.current!}
                roomState={roomState}
                onDone={() => setPhase("shootout")}
                onCancel={hasSession ? () => setPhase("shootout") : undefined}
            />
        );
    }

    if (phase === "shootout") {
        return (
            <ShootoutReading
                code={code}
                client={clientRef.current!}
                roomState={roomState}
                onEditSession={() => setPhase("shootout-setup")}
            />
        );
    }

    if (phase === "account") {
        return (
            <AccountGate
                strict={needsMembership}
                tcode={roomState?.tournamentCode || ""}
                onApproved={async () => {
                    // Now approved: fetch the centralized artifacts and go to setup
                    // (or straight back into a game that was being read). If the
                    // original socket join was denied (account-based access), a
                    // fresh join is needed — reload to redo the whole handshake.
                    const client = clientRef.current;
                    if (client && client.lastState) {
                        const boot = await bootstrap(client, client.lastState);
                        if (await tryResume(client, boot)) {
                            return;
                        }
                        setPhase("setup");
                        return;
                    }
                    location.reload();
                }}
            />
        );
    }

    if (phase === "error") {
        return (
            <div className="mod-center">
                <h1>Can&apos;t open the moderator view</h1>
                <p className="msg">{fatal}</p>
                {signInUrl ? (
                    <p>
                        <a href={signInUrl}>Sign in with your reader account →</a>
                    </p>
                ) : undefined}
                <p>
                    <a href={`/r/${code}`}>Back to the room</a>
                </p>
            </div>
        );
    }

    if (phase === "setup") {
        const scheduledRounds = (tournament?.schedule || []).filter((r) => r.room === code).map((r) => r.round);
        const trimmed = round.trim();
        const releasedForRound = packetPicked && serverPackets.indexOf(trimmed) >= 0;
        // A file the moderator picked themselves wins over the tournament's
        // packet for this round, so say plainly which one will actually be read.
        const packetReady = !!packetFile || releasedForRound;
        const canStart = !starting && packetReady;

        const chooseRound = (r: string): void => {
            setRound(r);
            setPacketPicked(true);
            setPacketFile(undefined); // going back to the tournament packet
            setSetupMsg("");
        };

        const previousGames =
            clientRef.current && !roomState?.tournamentCode && (
            <PreviousGames
                client={clientRef.current}
                showRound={true}
                onLoad={async (g) => {
                    const client = clientRef.current!;
                    const game = await stagePreviousGame(client, g.id, (r) => `klaxon-${code}-${r}`);
                    try {
                        localStorage.setItem("bz_modaqLive:" + code, game.round);
                    } catch {
                        /* ignore */
                    }
                    // The snapshot carries its own packet; the server's copy
                    // (if the round's file is still there) is only a fallback.
                    let packet: IPacket = ({ tossups: [], bonuses: [] } as unknown) as IPacket;
                    try {
                        packet = await KlaxonApi.getPacket<IPacket>(code, client.token, game.round);
                    } catch {
                        /* fine */
                    }
                    setRound(game.round);
                    await enterReading(client, game.round, packet, rosterPlayers, tournamentFormat);
                }}
            />
        );

        if (isSmall) {
            const label = (r: string): string => (/^\d/.test(r) ? `Round ${r}` : r);
            const own = (
                <>
                    <label className={"ps-file" + (packetFile != undefined ? " set" : "")}>
                        <span>{packetFile?.name ?? "Choose a packet file"}</span>
                        <small>{packetFile != undefined ? "Change" : "PDF, Word or JSON"}</small>
                        <input
                            type="file"
                            accept={PACKET_ACCEPT}
                            onChange={(e) => {
                                setPacketFile(e.target.files?.[0]);
                                setSetupMsg("");
                            }}
                        />
                    </label>
                    <label className="ps-field">
                        <span>Round name</span>
                        <input
                            type="text"
                            value={round}
                            onChange={(e) => {
                                setRound(e.target.value);
                                setPacketPicked(true);
                            }}
                        />
                    </label>
                    {!centralRoster && (
                        <label className={"ps-file" + (teams.length > 0 ? " set" : "")}>
                            <span>{teams.length > 0 ? `Roster: ${teams.length} teams` : "Roster file (optional)"}</span>
                            <small>{teams.length > 0 ? "Change" : ".qbj or .json"}</small>
                            <input
                                type="file"
                                accept=".qbj,.json,application/json"
                                onChange={(e) => onRosterFile(e.target.files?.[0])}
                            />
                        </label>
                    )}
                </>
            );
            return (
                <div className="ps">
                    <div className="ps-top">
                        <h1>{serverPackets.length > 0 ? "Pick a packet" : "New game"}</h1>
                        <InviteButton code={code} />
                    </div>
                    {clientRef.current ? <DirectorMessages client={clientRef.current} /> : undefined}
                    {clientRef.current ? <JoinRequests client={clientRef.current} state={roomState} /> : undefined}
                    {serverPackets.length > 0 ? (
                        <>
                            <div className="ps-tiles" role="radiogroup" aria-label="Released tournament packets">
                                {serverPackets.map((r) => {
                                    const active = packetPicked && !packetFile && trimmed === r;
                                    const row = tournament?.schedule?.find((s) => s.room === code && String(s.round) === r);
                                    return (
                                        <button
                                            key={r}
                                            type="button"
                                            role="radio"
                                            className={"ps-tile" + (active ? " in" : "")}
                                            aria-checked={active}
                                            onClick={() => chooseRound(r)}
                                        >
                                            <span className="ps-tick" aria-hidden="true">
                                                {active ? "✓" : ""}
                                            </span>
                                            <span className="ps-who">
                                                <b>{label(r)}</b>
                                                {row != undefined && (
                                                    <small>{(row.teams ?? []).filter(Boolean).join(" v ") || "In this room"}</small>
                                                )}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                            <details className="ps-fold">
                                <summary>Read your own packet</summary>
                                {own}
                            </details>
                        </>
                    ) : (
                        <>
                            {roomState?.tournamentCode && <p className="ps-note">No packet released to this room yet.</p>}
                            {own}
                        </>
                    )}
                    {previousGames}
                    <SetupBar
                        status={
                            setupMsg !== ""
                                ? setupMsg
                                : packetReady
                                ? packetFile != undefined
                                    ? `Your packet, as ${label(trimmed)}`
                                    : label(trimmed)
                                : packetPicked && serverPackets.length > 0
                                ? `No packet for ${label(trimmed)}.`
                                : "Choose a packet."
                        }
                        label={starting ? "Loading…" : "Next: teams"}
                        disabled={!canStart}
                        onGo={() => void onStart()}
                    />
                </div>
            );
        }

        return (
            <div className="mod-center mod-setup">
                <h1>MODAQ moderator · room {code}</h1>
                {clientRef.current ? <DirectorMessages client={clientRef.current} /> : undefined}
                {/* Players asking to join off the roster don't wait for the packet to be chosen */}
                {clientRef.current ? <JoinRequests client={clientRef.current} state={roomState} /> : undefined}

                {scheduledRounds.length > 0 && (
                    <>
                        <label>This room&apos;s scheduled rounds</label>
                        <div className="schedule-rounds">
                            {scheduledRounds.map((r) => (
                                <button
                                    key={r}
                                    className={trimmed === r ? "chip selected" : "chip"}
                                    aria-pressed={packetPicked && trimmed === r}
                                    onClick={() => chooseRound(r)}
                                >
                                    Round {r}
                                </button>
                            ))}
                        </div>
                    </>
                )}

                <label>Packet</label>
                {serverPackets.length > 0 ? (
                    <div className="packet-choices" role="radiogroup" aria-label="Released tournament packets">
                        {serverPackets.map((r) => {
                            const active = packetPicked && !packetFile && trimmed === r;
                            return (
                                <button
                                    key={r}
                                    type="button"
                                    role="radio"
                                    className={active ? "packet-choice selected" : "packet-choice"}
                                    aria-checked={active}
                                    onClick={() => chooseRound(r)}
                                >
                                    <span className="packet-choice-radio" aria-hidden="true" />
                                    <span className="packet-choice-name">{/^\d/.test(r) ? `Round ${r}` : r}</span>
                                    <span className="packet-choice-check" aria-hidden="true">
                                        {active ? "✓ Selected" : "Use this packet"}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                ) : (
                    <p className="hint">No packet released to this room yet. Choose your own file below.</p>
                )}

                <label htmlFor="packet">
                    {serverPackets.length > 0
                        ? "…or read your own packet (PDF, Word, or JSON)"
                        : "Packet file (PDF, Word, or JSON)"}
                </label>
                <input
                    id="packet"
                    type="file"
                    accept={PACKET_ACCEPT}
                    onChange={(e) => {
                        setPacketFile(e.target.files?.[0]);
                        setSetupMsg("");
                    }}
                />

                <label htmlFor="round">Round label</label>
                <input
                    id="round"
                    type="text"
                    value={round}
                    onChange={(e) => {
                        setRound(e.target.value);
                        setPacketPicked(true); // typing a round's name chooses its packet
                    }}
                />

                <p className={packetReady ? "packet-status ready hint" : "packet-status"}>
                    {packetFile
                        ? `Reading “${packetFile.name}” as round “${trimmed}”.`
                        : releasedForRound
                        ? `Reading the tournament packet for round “${trimmed}”.`
                        : serverPackets.length > 0 && !packetPicked
                        ? "Pick a packet to start."
                        : serverPackets.length > 0
                        ? `No packet for round “${trimmed}”. Pick a round above or choose a file.`
                        : "Choose a packet file to start."}
                </p>

                {centralRoster ? (
                    <p className="hint">Using the tournament roster ({teams.length} teams).</p>
                ) : (
                    <>
                        <label htmlFor="roster">Roster (optional, .qbj / .json)</label>
                        <input
                            id="roster"
                            type="file"
                            accept=".qbj,.json,application/json"
                            onChange={(e) => onRosterFile(e.target.files?.[0])}
                        />
                        <p className="hint">
                            {teams.length > 0
                                ? `Roster loaded (${teams.length} teams).`
                                : roomState?.tournamentCode
                                ? "Or type team names on the next screen."
                                : "Or set teams in MODAQ's New Game dialog."}
                        </p>
                    </>
                )}

                <div>
                    <button className="primary" disabled={!canStart} onClick={onStart}>
                        {starting ? "Starting…" : "Start reading"}
                    </button>
                </div>
                <p className="msg">{setupMsg}</p>
                {previousGames}
            </div>
        );
    }

    if (phase === "lobby" && pickban) {
        return (
            <TeamLobby
                code={code}
                client={clientRef.current!}
                round={pickban.round}
                roomState={roomState}
                pickBan={pickban.pickBan}
                scheduledTeams={
                    tournament?.schedule?.find((r) => r.room === code && String(r.round) === pickban.round)?.teams
                }
                packetCheck={pickban.packetCheck}
                tossupCount={pickban.packet.tossups.length}
                timerSecDefault={pickban.options?.timerSec ?? tournamentFormat?.massingerTimerSec ?? 30}
                controlDefault={pickban.options?.control ?? tournamentFormat?.massingerControl ?? "anyone"}
                firstDefault={pickban.options?.firstIndex ?? -1}
                initialTeams={pickban.teams}
                rosterPlayers={pickban.rosters}
                onCancel={() => {
                    setPickban(undefined);
                    setPhase("setup");
                }}
                onReady={async (teams, options) => {
                    // The teams the room now agrees on: push them so buzzes are
                    // attributed (bench too: a sub's buzzer is theirs). A game
                    // set up before anyone joins has nobody to attribute yet.
                    if (teams.every((team) => team.players.length > 0)) {
                        clientRef.current?.massinger({
                            action: "set_modaq_teams",
                            rollCall: true,
                            teams: teams.map((t) => ({
                                name: t.name,
                                players: [...t.players, ...(t.bench ?? [])],
                                sitOut: t.sitOut ?? [],
                            })),
                        });
                    }
                    setPickban({ ...pickban, teams, options });
                    if (pickban.pickBan) {
                        setPhase("pickban");
                        return;
                    }
                    const client = clientRef.current;
                    if (client) {
                        await enterReading(client, pickban.round, pickban.packet, pickban.rosters, tournamentFormat, {
                            teams,
                        });
                    }
                }}
            />
        );
    }

    if (phase === "pickban" && pickban) {
        return (
            <PickBan
                code={code}
                client={clientRef.current!}
                round={pickban.round}
                packet={pickban.packet}
                gameTeams={pickban.teams ?? []}
                timerSecDefault={tournamentFormat?.massingerTimerSec ?? 30}
                controlDefault={tournamentFormat?.massingerControl ?? "anyone"}
                autoStart={pickban.options}
                roomState={roomState}
                onCancel={() => {
                    clientRef.current?.massinger({ action: "massinger_cancel", round: pickban.round });
                    setPickban(undefined);
                    setPhase("setup");
                }}
                onBackToTeams={() => setPhase("lobby")}
                onReady={async (board) => {
                    const client = clientRef.current;
                    if (!client) return;
                    await enterReading(
                        client,
                        pickban.round,
                        applyMassinger(pickban.packet, board),
                        pickban.rosters,
                        tournamentFormat,
                        { teams: pickban.teams ?? [], board, onEdit: () => setPhase("pickban") }
                    );
                }}
            />
        );
    }

    // phase === "reading"
    return (
        <Reading
            code={code}
            client={clientRef.current!}
            config={config!}
            roomState={roomState}
            onChange={() => {
                // A deliberate exit: a later reload should offer setup, not
                // auto-resume into the game that was just left.
                try {
                    localStorage.removeItem("bz_modaqLive:" + code);
                } catch {
                    /* ignore */
                }
                // The players' scoresheet belongs to the game being left, and
                // so does the shared copy other moderators would resume into;
                // the game itself is filed under previous games first.
                const c = clientRef.current;
                if (c) {
                    archiveCurrentGame(c).then(() => {
                        c.massinger({ action: "modaq_game", qbj: null });
                        c.pushSharedGame(round, null);
                    });
                }
                // ...and so does this device's saved copy. Left behind, choosing
                // the same round again restored it, MODAQ saw a game already
                // loaded and never opened New Game: the teams couldn't change.
                // The game is in previous games (archived above) to bring back.
                try {
                    localStorage.removeItem(`klaxon-${code}-${config?.round ?? round}`);
                } catch {
                    /* ignore */
                }
                setPhase("setup");
            }}
            onLeft={() => {
                // The other moderator already filed the game and cleared what
                // the room shows; this screen only lets go of its copy.
                try {
                    localStorage.removeItem("bz_modaqLive:" + code);
                    localStorage.removeItem(`klaxon-${code}-${config?.round ?? round}`);
                } catch {
                    /* ignore */
                }
                setPhase("setup");
            }}
        />
    );
}

// Who is connected to the room, and which MODAQ player each buzzer is linked
// to. Shown beside the pick/ban so the moderator can see that both teams are
// actually here (and able to make their own picks) before the phase runs.
function ConnectedPlayers(props: {
    roomState: IPublicRoomState | undefined;
    client?: KlaxonClient;
    // The two teams to offer, when they're known (after team entry).
    teamNames?: string[];
    // The team on the clock, highlighted during the pick/ban.
    picking?: string;
    // Captains only matter when the board is captain-controlled.
    showCaptains?: boolean;
    // Offer to remove someone from the room (a wrong room, a spectator who
    // joined as a player, a stale tab holding a name the real player needs).
    allowRemove?: boolean;
    // Before the teams exist there is nothing to link to, so the "not linked"
    // warning would just be noise.
    preTeams?: boolean;
}): JSX.Element {
    const { roomState, client, teamNames, picking, showCaptains, preTeams, allowRemove } = props;
    const members = (roomState?.members ?? []).filter((m) => m.role === "player");
    const teams = teamNames ?? [];
    const normTeam = (v: string | null | undefined): string =>
        (v ?? "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, " ")
            .trim();
    const unplaced = preTeams
        ? 0
        : teams.length >= 2
        ? members.filter((m) => !teams.some((name) => normTeam(name) === normTeam(m.effectiveTeam))).length
        : members.filter((m) => !m.rosterPlayer && !m.assignedTeam).length;

    const setTeam = (playerId: string, team: string): void => {
        client?.massinger({ action: "set_member_team", playerId, team });
    };
    const setCaptain = (playerId: string, captain: boolean): void => {
        client?.massinger({ action: "set_captain", playerId, captain });
    };
    // At once, no dialog: they can rejoin from the player link.
    const remove = (playerId: string): void => {
        client?.massinger({ action: "remove_player", playerId });
    };

    const same = (a: string | null | undefined, b: string | null | undefined): boolean => {
        const norm = (v: string | null | undefined): string =>
            (v ?? "")
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, " ")
                .trim();
        return norm(a) !== "" && norm(a) === norm(b);
    };

    return (
        <div className="ms-players">
            <h3>
                Connected players ({members.length})
                {unplaced > 0 && <span className="ms-unlinked"> · {unplaced} without a team</span>}
            </h3>
            {members.length === 0 ? (
                <p className="hint">Nobody has joined yet.</p>
            ) : (
                <ul>
                    {members.map((member) => {
                        const team = member.effectiveTeam || member.team || "";
                        const onClock = picking != undefined && same(team, picking);
                        return (
                            <li key={member.id} className={member.connected ? "" : "gone"}>
                                <div className="ms-player-row">
                                    <span className="ms-player-name">
                                        {member.rosterPlayer || member.name}
                                        {member.rosterPlayer && member.rosterPlayer !== member.name && (
                                            <span className="ms-alias"> (joined as {member.name})</span>
                                        )}
                                        {!member.connected && <span className="ms-player-team"> · offline</span>}
                                    </span>
                                    {teams.length >= 2 && client ? (
                                        <select
                                            className={onClock ? "ms-team-select picking" : "ms-team-select"}
                                            aria-label={`Team for ${member.rosterPlayer || member.name}`}
                                            value={teams.find((t) => same(t, team)) ?? ""}
                                            onChange={(e) => setTeam(member.id, e.target.value)}
                                        >
                                            <option value="">no team</option>
                                            {teams.map((name) => (
                                                <option key={name} value={name}>
                                                    {name}
                                                </option>
                                            ))}
                                        </select>
                                    ) : (
                                        <span className={onClock ? "ms-player-team picking" : "ms-player-team"}>
                                            {team || "no team"}
                                        </span>
                                    )}
                                </div>
                                {((showCaptains && team !== "") || allowRemove) && client && (
                                    <div className="ms-player-actions">
                                        {showCaptains && team !== "" && (
                                            <button
                                                className={member.isCaptain ? "ms-captain is-captain" : "ms-captain"}
                                                aria-pressed={member.isCaptain === true}
                                                onClick={() => setCaptain(member.id, !member.isCaptain)}
                                            >
                                                {member.isCaptain ? "★ captain" : "make captain"}
                                            </button>
                                        )}
                                        {allowRemove && (
                                            <button
                                                className="ms-remove"
                                                title="Remove from the room"
                                                onClick={() => remove(member.id)}
                                            >
                                                Remove
                                            </button>
                                        )}
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
            {unplaced > 0 && (
                <p className="hint">Players with no team can buzz but can&apos;t pick. Put them on a team above.</p>
            )}
        </div>
    );
}

// Where every tournament game is set up: the two teams, who plays for each,
// and which connected buzzer is on which team. That is what ties the web
// players to the teams MODAQ will score. A MASSINGER round runs its pick/ban
// next; any other game starts straight from here, with no New Game dialog.
function TeamLobby(props: {
    code: string;
    client: KlaxonClient;
    round: string;
    roomState: IPublicRoomState | undefined;
    // A MASSINGER pick/ban follows (and the players make its picks). Its
    // options are set here too, so the pick/ban starts straight from this page.
    pickBan: boolean;
    packetCheck?: IMassingerCheck;
    tossupCount: number;
    timerSecDefault: number;
    controlDefault: MassingerControl;
    firstDefault: number;
    initialTeams?: IGameTeam[];
    // The two teams the schedule has in this room this round, if it has any.
    scheduledTeams?: string[];
    // The roster the game will be set up from: the tournament's, or a file the
    // moderator chose on the setup screen.
    rosterPlayers?: IPlayer[];
    onCancel: () => void;
    onReady: (teams: IGameTeam[], options?: IPickBanOptions) => void;
}): JSX.Element {
    const {
        code,
        client,
        round,
        roomState,
        pickBan,
        packetCheck,
        tossupCount,
        timerSecDefault,
        controlDefault,
        firstDefault,
        initialTeams,
        scheduledTeams,
        rosterPlayers,
        onCancel,
        onReady,
    } = props;

    // Team names come from the roster when there is one (the tournament's, or
    // a file the moderator chose), so they match what the director registered
    // and what players picked when they joined. Not from the room's own list:
    // that's just the last game's teams, and would rule out any new one.
    const rosterTeams = React.useMemo(() => {
        const names: string[] = [];
        for (const name of (rosterPlayers ?? []).map((p) => p.teamName)) {
            const trimmed = (name ?? "").trim();
            if (trimmed && !names.includes(trimmed)) names.push(trimmed);
        }
        // Alphabetical, so a moderator finds a team in a long list by name.
        return names.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }));
    }, [rosterPlayers]);
    // Filled in for the moderator: the teams on the schedule, or the only two there are.
    const scheduled = React.useMemo(() => {
        const found = (scheduledTeams ?? [])
            .map((name) => rosterTeams.find((team) => normName(team) === normName(name)))
            .filter((name): name is string => name != undefined);
        return found.length === 2 && found[0] !== found[1] ? found : [];
    }, [scheduledTeams, rosterTeams]);
    const expected = scheduled.length === 2 ? scheduled : rosterTeams.length === 2 ? rosterTeams : ["", ""];
    const [teamA, setTeamA] = React.useState(
        initialTeams?.[0]?.name ?? expected[0]
    );
    const [teamB, setTeamB] = React.useState(
        initialTeams?.[1]?.name ?? expected[1]
    );
    const [copied, setCopied] = React.useState(false);
    // Pick/ban options. -1 for who picks first is a coin flip, made by the server.
    const [timerSec, setTimerSec] = React.useState(timerSecDefault);
    const [control, setControl] = React.useState<MassingerControl>(controlDefault);
    const [firstIndex, setFirstIndex] = React.useState(firstDefault);
    const captainsWanted = pickBan && control === "captain";
    // The moderator's ticks and unticks in the lineup, over the defaults.
    const [playing, setPlaying] = React.useState<Record<string, boolean>>(() => {
        const saved: Record<string, boolean> = {};
        for (const team of initialTeams ?? []) {
            for (const name of team.players) saved[lineupKey(team.name, name)] = true;
            for (const name of team.bench ?? []) saved[lineupKey(team.name, name)] = false;
        }
        return saved;
    });
    // Players the moderator typed in (no roster, or someone missing from it).
    const [added, setAdded] = React.useState<Record<string, string[]>>(() => {
        const out: Record<string, string[]> = {};
        for (const team of initialTeams ?? []) out[normName(team.name)] = [...team.players, ...(team.bench ?? [])];
        return out;
    });
    // Whether the player was connected at each (see rollCall).
    const [playingAt, setPlayingAt] = React.useState<Record<string, boolean>>({});
    const [draft, setDraft] = React.useState<Record<string, string>>({});
    const addPlayers = (team: string, names: string[]): void => {
        const key = normName(team);
        setAdded({ ...added, [key]: [...(added[key] ?? []), ...names] });
        const next = { ...playing };
        for (const name of names) next[lineupKey(team, name)] = true;
        setPlaying(next);
    };
    const addPlayer = (team: string): void => {
        const name = (draft[normName(team)] ?? "").trim();
        if (!name) return;
        addPlayers(team, [name]);
        setDraft({ ...draft, [normName(team)]: "" });
    };
    const setPlays = (team: string, row: ILineupRow, plays: boolean): void => {
        const k = lineupKey(team, row.name);
        setPlaying({ ...playing, [k]: plays });
        setPlayingAt({ ...playingAt, [k]: row.online });
    };

    const isSmall = useSmallScreen();
    // Tell the room this step is happening, so players see that a game (and,
    // in MASSINGER, a pick/ban) is coming and which team they're on, instead
    // of a plain buzzer.
    React.useEffect(() => {
        client.massinger({ action: "massinger_lobby", open: true, round, pickban: pickBan }).catch(() => undefined);
        return () => {
            client.massinger({ action: "massinger_lobby", open: false, round }).catch(() => undefined);
        };
    }, [client, round, pickBan]);
    // And which two teams are picked, as they're picked: players joining now
    // see them as the teams playing (not the last game's).
    React.useEffect(() => {
        const teams = [teamA.trim(), teamB.trim()].filter((n) => n !== "");
        client
            .massinger({ action: "massinger_lobby", open: true, round, pickban: pickBan, teams })
            .catch(() => undefined);
    }, [client, round, pickBan, teamA, teamB]);

    const players = (roomState?.members ?? []).filter((m) => m.role === "player");
    const connected = players.filter((m) => m.connected);
    // In-person tournaments: the teams whose phones said "We're in the room".
    const teamsHere = new Set((roomState?.teamsHere ?? []).map(normName));

    const teamNames = [teamA.trim(), teamB.trim()].filter((n) => n !== "");
    const namesReady = teamNames.length === 2 && normName(teamA) !== normName(teamB);

    const onTeam = (name: string): IRoomMember[] =>
        connected.filter((m) => normName(m.effectiveTeam) === normName(name));
    const unassigned = connected.filter((m) => !teamNames.some((name) => normName(name) === normName(m.effectiveTeam)));

    const lineup = (team: string): ILineupRow[] =>
        rollCall({
            team,
            connected,
            roster: rosterPlayers ?? [],
            added: added[normName(team)] ?? [],
            playing,
            playingAt,
        });
    const lineups = namesReady ? teamNames.map((name) => ({ name, rows: lineup(name) })) : [];

    const missingCaptains = captainsWanted ? teamNames.filter((name) => !onTeam(name).some((m) => m.isCaptain)) : [];
    const emptyTeams = namesReady ? teamNames.filter((name) => onTeam(name).length === 0) : [];
    // Every team needs someone playing before the game starts: a team nobody
    // is listed for gets a name typed in its "Add a player" box. (MODAQ's own
    // New Game dialog never opens in a room Klaxon runs: it can change things
    // the rest of the tournament relies on.)
    const nobodyPlaying = lineups.filter((l) => l.rows.length > 0 && !l.rows.some((r) => r.playing)).map((l) => l.name);
    const nobodyListed = lineups.filter((l) => l.rows.length === 0).map((l) => l.name);
    // The pick/ban is made by the players, so everyone here has to be on a
    // team first; a regular game can start with someone still unplaced.
    const canStart =
        namesReady &&
        nobodyPlaying.length === 0 &&
        nobodyListed.length === 0 &&
        (!pickBan || (unassigned.length === 0 && (connected.length === 0 || emptyTeams.length === 0)));

    const link = `${location.origin}/${code}`;
    const copyLink = async (): Promise<void> => {
        try {
            await navigator.clipboard.writeText(link);
        } catch {
            /* clipboard may be blocked */
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 1400);
    };

    const teamField = (value: string, set: (v: string) => void, id: string, label: string): JSX.Element => (
        <>
            <label htmlFor={id}>{label}</label>
            {rosterTeams.length > 0 ? (
                <select id={id} value={rosterTeams.includes(value) ? value : ""} onChange={(e) => set(e.target.value)}>
                    <option value="">Choose a team…</option>
                    {rosterTeams.map((name) => (
                        <option key={name} value={name}>
                            {name}
                        </option>
                    ))}
                </select>
            ) : (
                <input id={id} type="text" value={value} onChange={(e) => set(e.target.value)} />
            )}
        </>
    );

    const start = (): void => {
        // Commit what the lobby shows: a player who merely typed the right
        // team name is only vouched for once the moderator's assignment says
        // so (that's what lets them pick, and links their buzzer).
        for (const name of teamNames) {
            for (const member of onTeam(name)) {
                if (member.assignedTeam !== name) {
                    client.massinger({ action: "set_member_team", playerId: member.id, team: name });
                }
            }
        }
        onReady(
            lineups.map((l) => ({
                name: l.name,
                players: l.rows.filter((r) => r.playing).map((r) => r.name),
                bench: l.rows.filter((r) => !r.playing).map((r) => r.name),
                sitOut: l.rows.filter((r) => !r.playing && r.online).map((r) => r.name),
            })),
            pickBan ? { firstIndex, control, timerSec } : undefined
        );
    };

    const pickBanSection = (
        <>
            {!pickBan && packetCheck != undefined && (
                <div className="lobby-pickban">
                    <h2>Pick/ban</h2>
                    <div className="ms-packet-check bad" role="alert">
                        <strong>No pick/ban for this round.</strong> This game reads the whole packet.
                        <ul>
                            {packetCheck.issues.map((issue) => (
                                <li key={issue.kind}>{issue.text}</li>
                            ))}
                        </ul>
                        If that&apos;s wrong, ask the director to fix the packet and Replace it. Then restart
                        the round.
                    </div>
                </div>
            )}
            {pickBan && (
                <div className="lobby-pickban">
                    <h2>Pick/ban</h2>
                    <p className="hint">{pickBanSummary(tossupCount, control)}</p>
                    {packetCheck != undefined && packetCheck.issues.length > 0 && (
                        <div className="ms-packet-check warn" role="note">
                            <strong>Check this packet&apos;s subcategories.</strong>
                            <ul>
                                {packetCheck.issues.map((issue) => (
                                    <li key={issue.kind + issue.text}>{issue.text}</li>
                                ))}
                            </ul>
                            The pick/ban works, but the board may look off. The director can fix the packet and
                            Replace it.
                        </div>
                    )}
                    {control !== "random" && (
                        <>
                            <label htmlFor="ms-first">Which team picks first?</label>
                            <select
                                id="ms-first"
                                value={firstIndex}
                                onChange={(e) => setFirstIndex(Number(e.target.value))}
                            >
                                <option value={-1}>Random (coin flip)</option>
                                {namesReady &&
                                    teamNames.map((name, index) => (
                                        <option key={name} value={index}>
                                            {name}
                                        </option>
                                    ))}
                            </select>
                        </>
                    )}
                    <label htmlFor="ms-control">Who makes the picks?</label>
                    <select
                        id="ms-control"
                        value={control}
                        onChange={(e) => setControl(e.target.value as MassingerControl)}
                    >
                        {CONTROL_LABELS.map((option) => (
                            <option key={option.value} value={option.value}>
                                {option.label}
                            </option>
                        ))}
                    </select>
                    {control !== "random" && (
                        <>
                            <label htmlFor="ms-timer">Seconds per pick (0 = no timer)</label>
                            <input
                                id="ms-timer"
                                type="number"
                                min={0}
                                max={300}
                                value={timerSec}
                                onChange={(e) => setTimerSec(Number(e.target.value))}
                            />
                            <p className="hint">Out of time: a random pick is made.</p>
                        </>
                    )}
                </div>
            )}
        </>
    );

    if (isSmall) {
        const here = (name: string): number => onTeam(name).length;
        const likely = (rosterTeams.length > 0
            ? rosterTeams
            : Array.from(new Set(connected.map((m) => (m.effectiveTeam ?? "").trim()).filter((n) => n !== "")))
        )
            .filter((name) => scheduled.includes(name) || here(name) > 0 || teamsHere.has(normName(name)))
            .filter((name) => !teamNames.some((other) => normName(other) === normName(name)))
            .sort((a, b) => here(b) - here(a))
            .slice(0, 6)
            .map((name) => ({
                name,
                why: here(name) > 0 ? `${here(name)} here` : scheduled.includes(name) ? "Scheduled" : "In the room",
            }));
        const other = (value: string): string[] => rosterTeams.filter((name) => normName(name) !== normName(value));
        const cards = [
            { value: teamA, set: setTeamA, against: teamB, label: "First team" },
            { value: teamB, set: setTeamB, against: teamA, label: "Second team" },
        ];
        // The roster knows which team they're on, so they're most likely here for another game
        const elsewhere = pickBan
            ? []
            : unassigned.filter((m) => rosterTeams.some((name) => normName(name) === normName(m.effectiveTeam)));
        const homeless = unassigned.filter((m) => !elsewhere.includes(m));
        const status = !namesReady
            ? teamNames.length < 2
                ? "Pick both teams."
                : "Pick two different teams."
            : nobodyListed.length > 0
            ? `Add a player for ${nobodyListed.join(" and ")}.`
            : nobodyPlaying.length > 0
            ? `Tap someone in for ${nobodyPlaying.join(" and ")}.`
            : pickBan && unassigned.length > 0
            ? "Put everyone on a team first."
            : pickBan && connected.length > 0 && emptyTeams.length > 0
            ? `Nobody is here for ${emptyTeams.join(" or ")}.`
            : lineups.map((l) => l.rows.filter((r) => r.playing).length).join(" v ") + " players";
        return (
            <div className="mod-shell">
                <div className="mod-main ps">
                    <div className="ps-top">
                        <button className="ps-link" onClick={onCancel}>
                            ‹ Packets
                        </button>
                        <h1>{/^\d/.test(round) ? `Round ${round}` : round}</h1>
                        <InviteButton code={code} />
                    </div>
                    <JoinRequests client={client} state={roomState} />
                    {namesReady && (
                        <UnplacedPlayers
                            members={homeless}
                            teamNames={teamNames}
                            onPlace={(m, team) =>
                                client.massinger({ action: "set_member_team", playerId: m.id, team })
                            }
                            onRemove={(m) => removeFromRoom(client, m)}
                        />
                    )}
                    {cards.map((c, index) =>
                        c.value.trim() === "" ? (
                            // One at a time: a team tapped here fills this one, and the next comes up
                            index === 0 || teamA.trim() !== "" ? (
                                <TeamPicker
                                    key={c.label}
                                    label={c.label}
                                    teams={other(c.against)}
                                    likely={likely}
                                    onPick={c.set}
                                />
                            ) : undefined
                        ) : (
                            <TeamCard
                                key={c.label}
                                name={c.value}
                                title={<h2>{c.value}</h2>}
                                rows={lineup(c.value)}
                                note={teamsHere.has(normName(c.value)) ? "Team phone: in the room" : undefined}
                                empty="Nobody listed yet."
                                onToggle={(r) => setPlays(c.value, r, !r.playing)}
                                onAdd={(names) => addPlayers(c.value, names)}
                                action={
                                    <button
                                        className="ps-link"
                                        aria-label={`Change ${c.value}`}
                                        onClick={() => c.set("")}
                                    >
                                        Change
                                    </button>
                                }
                            />
                        )
                    )}
                    {pickBanSection}
                    {namesReady && missingCaptains.length > 0 && (
                        <div className="ms-warn">
                            No captain for {missingCaptains.join(" or ")}. Mark one below or make their picks yourself.
                        </div>
                    )}
                    {connected.length > 0 && (
                        <details className="ps-fold" open={captainsWanted && missingCaptains.length > 0}>
                            <summary>
                                {connected.length} connected
                                {elsewhere.length > 0 ? `, ${elsewhere.length} from other teams` : ""}
                            </summary>
                            <ConnectedPlayers
                                roomState={roomState}
                                client={client}
                                teamNames={namesReady ? teamNames : undefined}
                                showCaptains={captainsWanted && namesReady}
                                allowRemove={true}
                            />
                        </details>
                    )}
                    <details className="ps-fold ps-buzzer">
                        <summary>Buzzer</summary>
                        <BuzzPanel client={client} state={roomState} hidePlayers />
                    </details>
                    <SetupBar status={status} label={!pickBan ? "Start the game" : control === "random" ? "Draw the bans" : "Begin pick/ban"} disabled={!canStart} onGo={start} />
                </div>
            </div>
        );
    }

    return (
        <div className="mod-shell">
            <div className="mod-main">
                <div className="mod-center mod-setup">
                    <h1>Set up the game · room {code}</h1>
                    <p className="hint">Round {round}</p>

                    <div className="lobby-link">
                        <code>{link}</code>
                        <button onClick={copyLink}>{copied ? "Copied!" : "Copy player link"}</button>
                    </div>

                    {teamField(teamA, setTeamA, "lobby-team-a", "First team")}
                    {teamField(teamB, setTeamB, "lobby-team-b", "Second team")}
                    {!namesReady && (
                        <p className="hint">
                            {teamNames.length < 2 ? "Choose both teams." : "The two teams have to be different."}
                        </p>
                    )}

                    <div className="lobby-count">
                        <span className="lobby-number">{connected.length}</span>
                        <span>{connected.length === 1 ? "player connected" : "players connected"}</span>
                    </div>

                    {namesReady && (
                        <div className="lobby-teams">
                            {lineups.map((l) => {
                                const count = l.rows.filter((r) => r.playing).length;
                                return (
                                    <div key={l.name} className="lobby-team">
                                        <h3>
                                            {l.name} <span className="muted-count">({count} playing)</span>
                                        </h3>
                                        {teamsHere.has(normName(l.name)) && (
                                            <p className="lobby-team-here">Team phone: in the room</p>
                                        )}
                                        {l.rows.length === 0 ? (
                                            <p className="hint">Nobody on this team yet.</p>
                                        ) : (
                                            <ul className="lobby-lineup">
                                                {l.rows.map((r) => (
                                                    <li key={r.name} className={r.playing ? "" : "benched"}>
                                                        <label>
                                                            <input
                                                                type="checkbox"
                                                                checked={r.playing}
                                                                aria-label={`${r.name} plays`}
                                                                onChange={(e) => setPlays(l.name, r, e.target.checked)}
                                                            />{" "}
                                                            {r.name}
                                                        </label>
                                                        {r.captain && <span className="lobby-cap"> ★ captain</span>}
                                                        <span className={r.online ? "lobby-here" : "lobby-away"}>
                                                            {r.online
                                                                ? r.devices > 1
                                                                    ? `here · ${r.devices} devices`
                                                                    : "here"
                                                                : "not connected"}
                                                        </span>
                                                        <span
                                                            className={"lobby-seat" + (r.playing ? " in" : "")}
                                                            title={
                                                                r.online
                                                                    ? r.playing
                                                                        ? undefined
                                                                        : "Buzzer off until you put them in."
                                                                    : r.playing
                                                                      ? "In from tossup 1."
                                                                      : "Comes in on the tossup they connect on."
                                                            }
                                                        >
                                                            {r.online
                                                                ? r.playing
                                                                    ? "Playing"
                                                                    : "Sitting out"
                                                                : r.playing
                                                                  ? "Expected"
                                                                  : "Not here"}
                                                        </span>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                        <form
                                            className="lobby-add"
                                            onSubmit={(e) => {
                                                e.preventDefault();
                                                addPlayer(l.name);
                                            }}
                                        >
                                            <input
                                                type="text"
                                                placeholder="Add a player"
                                                aria-label={`Add a player to ${l.name}`}
                                                value={draft[normName(l.name)] ?? ""}
                                                onChange={(e) =>
                                                    setDraft({ ...draft, [normName(l.name)]: e.target.value })
                                                }
                                            />
                                            <button type="submit" disabled={!(draft[normName(l.name)] ?? "").trim()}>
                                                Add
                                            </button>
                                        </form>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                    {namesReady && (
                        <p className="hint">
                            Unticked players who are here sit out with their buzzer off. Those not here come in on the tossup
                            they connect on.
                        </p>
                    )}

                    {nobodyPlaying.length > 0 && (
                        <div className="ms-warn">Tick at least one player for {nobodyPlaying.join(" and ")}.</div>
                    )}
                    {nobodyListed.length > 0 && (
                        <div className="ms-warn">
                            Add a player for {nobodyListed.join(" and ")}: type a name in its &ldquo;Add a player&rdquo; box.
                        </div>
                    )}
                    {namesReady && unassigned.length > 0 && (
                        <div className="ms-warn">
                            {unassigned.length} connected player{unassigned.length === 1 ? "" : "s"} still need
                            {unassigned.length === 1 ? "s" : ""} a team. Set teams on the right or remove them.
                            {pickBan ? "" : " Their buzzer is off until then."}
                        </div>
                    )}
                    {pickBan &&
                        namesReady &&
                        connected.length > 0 &&
                        unassigned.length === 0 &&
                        emptyTeams.length > 0 && (
                            <div className="ms-warn">Nobody is on {emptyTeams.join(" or ")} yet.</div>
                        )}
                    {canStart && missingCaptains.length > 0 && (
                        <div className="ms-warn">
                            No captain for {missingCaptains.join(" or ")}. Mark one on the right or make their picks
                            yourself.
                        </div>
                    )}
                    {connected.length === 0 && (
                        <p className="hint">
                            Nobody has joined yet. Send them the link above.
                            {pickBan ? " Without them, you make every pick." : ""}
                        </p>
                    )}

                    {pickBanSection}

                    <div>
                        <button className="primary" disabled={!canStart} onClick={start}>
                            {!pickBan
                                ? "Start the game →"
                                : control === "random"
                                ? "Draw the bans →"
                                : "Begin pick/ban →"}
                        </button>
                        <button className="secondary" onClick={onCancel}>
                            Back to setup
                        </button>
                    </div>
                </div>
            </div>
            <div className="mod-side">
                <ConnectedPlayers
                    roomState={roomState}
                    client={client}
                    teamNames={namesReady ? teamNames : undefined}
                    showCaptains={captainsWanted && namesReady}
                    allowRemove={true}
                />
                <BuzzPanel client={client} state={roomState} hidePlayers />
            </div>
        </div>
    );
}

const CONTROL_LABELS: { value: MassingerControl; label: string; hint: string }[] = [
    {
        value: "captain",
        label: "Each team's captain",
        hint: "Only the captain picks.",
    },
    {
        value: "anyone",
        label: "Anyone on the team",
        hint: "Any player on the team picks.",
    },
    {
        value: "moderator",
        label: "Moderator only",
        hint: "You make every pick.",
    },
    {
        value: "random",
        label: "Nobody: random bans",
        hint: "6 random bans. No protects.",
    },
];

// What the teams do, for the pick/ban option screens.
const pickBanSummary = (tossups: number, control: MassingerControl): string =>
    control === "random"
        ? `${tossups} tossups. 6 random bans, no protects, no picks.`
        : `${tossups} tossups. Each team gets 3 bans and 2 protects.`;

// --- MASSINGER pick/ban screen ---------------------------------------------
// The moderator drives the whole phase: which team is on the clock, applying
// each spoken protect/ban, and enforcing the pick timer. The board itself is
// server-authoritative (broadcast to players through room state), persisted
// per room+round so a reload resumes it.
// The pick/ban options set on the game's setup screen. firstIndex: which of
// the two teams picks first (-1: a coin flip, made by the server).
interface IPickBanOptions {
    firstIndex: number;
    control: MassingerControl;
    timerSec: number;
}

function PickBan(props: {
    code: string;
    client: KlaxonClient;
    round: string;
    packet: IPacket;
    gameTeams: IGameTeam[];
    timerSecDefault: number;
    controlDefault: MassingerControl;
    // Options already chosen on the setup screen: start the board with them
    // right away (unless a saved board for the round resumes instead).
    autoStart?: IPickBanOptions;
    roomState: IPublicRoomState | undefined;
    onCancel: () => void;
    onBackToTeams: () => void;
    onReady: (board: IMassingerState) => void;
}): JSX.Element {
    const {
        code,
        client,
        round,
        packet,
        gameTeams,
        timerSecDefault,
        controlDefault,
        autoStart,
        roomState,
        onCancel,
        onBackToTeams,
        onReady,
    } = props;
    const board: IMassingerState | undefined =
        roomState?.massinger && roomState.massinger.round === round ? roomState.massinger : undefined;

    const [timerSec, setTimerSec] = React.useState(autoStart?.timerSec ?? timerSecDefault);
    const [control, setControl] = React.useState<MassingerControl>(autoStart?.control ?? controlDefault);
    // Which of the two teams picks first, chosen from a list of the actual team
    // names — never typed, so a pick/ban can't run against a misspelled team
    // that matches nobody's buzzer. -1 (the default) is a coin flip, made by
    // the server.
    const [firstIndex, setFirstIndex] = React.useState(autoStart?.firstIndex ?? -1);
    const captainOf = (team: string): IRoomMember | undefined =>
        (roomState?.members ?? []).find(
            (m) =>
                m.isCaptain === true &&
                (m.effectiveTeam ?? "")
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, " ")
                    .trim() ===
                    team
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, " ")
                        .trim()
        );

    const teamOptions: string[] =
        gameTeams.length >= 2 ? gameTeams.map((team) => team.name) : roomState?.roster?.teamNames?.slice(0, 2) ?? [];
    const [msg, setMsg] = React.useState("");
    const [probed, setProbed] = React.useState(false);
    const [starting, setStarting] = React.useState(false);
    const [editing, setEditing] = React.useState(false);

    const missingCaptains = teamOptions.filter((name) => captainOf(name) == undefined);

    // Auto-resume a board persisted for this round (reload / server restart).
    React.useEffect(() => {
        client.massinger({ action: "massinger_start", round, resumeOnly: true }).then(() => setProbed(true));
    }, [client, round]);

    // Tick while a deadline is live so the countdown moves. The server is what
    // actually enforces it — this is only the display.
    const [, forceTick] = React.useReducer((n: number) => n + 1, 0);
    React.useEffect(() => {
        if (board?.status !== "active" || board.deadline == null) {
            return;
        }
        const timer = setInterval(forceTick, 250);
        return () => clearInterval(timer);
    }, [board?.status, board?.deadline]);

    // A new pick lands: a big card over the screen and a sound. Picks already
    // on the board when it first appears (a reload) stay quiet.
    const [flash, setFlash] = React.useState<(IMassingerState["actions"][number] & { shownAt: number }) | undefined>();
    const seen = React.useRef<{ round: string; n: number }>();
    React.useEffect(() => {
        if (board == undefined) {
            seen.current = undefined;
            return;
        }
        const n = board.actions.length;
        if (seen.current == undefined || seen.current.round !== board.round) {
            seen.current = { round: board.round, n };
            return;
        }
        if (n > seen.current.n) {
            const action = board.actions[n - 1];
            setFlash({ ...action, shownAt: Date.now() });
            playPickSound(action.type);
        }
        seen.current.n = n;
    }, [board]);
    React.useEffect(() => {
        if (flash == undefined) {
            return;
        }
        const timer = setTimeout(() => setFlash(undefined), 2400);
        return () => clearTimeout(timer);
    }, [flash]);

    // The last five seconds tick.
    const secondsLeftNow =
        board?.status === "active" && board.deadline != null
            ? Math.max(0, Math.ceil((board.deadline - Date.now()) / 1000))
            : null;
    React.useEffect(() => {
        if (secondsLeftNow != null && secondsLeftNow > 0 && secondsLeftNow <= 5) {
            playClockTick(secondsLeftNow);
        }
    }, [secondsLeftNow, board?.deadline]);

    const send = async (payload: Record<string, unknown>): Promise<void> => {
        setMsg("");
        const resp = await client.massinger(payload);
        if (resp.error) {
            setMsg("Server refused that: " + resp.error);
        }
    };

    const begin = async (fresh: boolean): Promise<void> => {
        setStarting(true);
        setMsg("");
        try {
            const resp = await client.massinger({
                action: "massinger_start",
                fresh,
                round,
                subcats: deriveSubcats(packet),
                teams:
                    firstIndex < 0
                        ? [teamOptions[0], teamOptions[1]]
                        : [teamOptions[firstIndex], teamOptions[1 - firstIndex]],
                randomFirst: firstIndex < 0,
                timerSec,
                control,
                target: MASSINGER_TARGET,
            });
            if (resp.error) {
                setMsg("Couldn't start the pick/ban: " + resp.error);
            }
        } finally {
            setStarting(false);
        }
    };

    // Options chosen on the setup screen: start as soon as we know there's no
    // saved board to resume. Once only; if the server refuses, the form below
    // shows why and lets the moderator try again.
    const autoStarted = React.useRef(false);
    React.useEffect(() => {
        if (autoStart && probed && !board && !autoStarted.current && teamOptions.length >= 2) {
            autoStarted.current = true;
            void begin(false);
        }
    });

    // --- start form (no board yet) ---
    if (!board && autoStart && !msg && (!probed || !autoStarted.current || starting)) {
        return (
            <div className="mod-center">
                <p>Starting the pick/ban…</p>
            </div>
        );
    }
    if (!board) {
        return (
            <div className="mod-shell">
                <div className="mod-main">
                    <div className="mod-center mod-setup">
                        <h1>MASSINGER pick/ban · Round {round}</h1>
                        <p className="hint">{pickBanSummary(packet.tossups.length, control)}</p>
                        {control !== "random" && (
                            <>
                                <label htmlFor="ms-first">Which team picks first?</label>
                                <select
                                    id="ms-first"
                                    value={firstIndex}
                                    onChange={(e) => setFirstIndex(Number(e.target.value))}
                                >
                                    <option value={-1}>Random (coin flip)</option>
                                    {teamOptions.map((name, index) => (
                                        <option key={name} value={index}>
                                            {name}
                                        </option>
                                    ))}
                                </select>
                            </>
                        )}
                        <label htmlFor="ms-control">Who makes the picks?</label>
                        <select
                            id="ms-control"
                            value={control}
                            onChange={(e) => setControl(e.target.value as MassingerControl)}
                        >
                            {CONTROL_LABELS.map((option) => (
                                <option key={option.value} value={option.value}>
                                    {option.label}
                                </option>
                            ))}
                        </select>
                        {control === "captain" && missingCaptains.length > 0 && (
                            <p className="ms-warn">
                                No captain for {missingCaptains.join(" or ")}. Mark one on the right or make their picks
                                yourself.
                            </p>
                        )}

                        {control !== "random" && (
                            <>
                                <label htmlFor="ms-timer">Seconds per pick (0 = no timer)</label>
                                <input
                                    id="ms-timer"
                                    type="number"
                                    min={0}
                                    max={300}
                                    value={timerSec}
                                    onChange={(e) => setTimerSec(Number(e.target.value))}
                                />
                                <p className="hint">Out of time: a random pick is made.</p>
                            </>
                        )}
                        <div>
                            <button
                                className="primary"
                                disabled={!probed || starting || teamOptions.length < 2}
                                onClick={() => begin(false)}
                            >
                                {teamOptions.length < 2
                                    ? "Set the teams first"
                                    : !probed
                                    ? "Checking for a saved board…"
                                    : control === "random"
                                    ? "Draw the bans"
                                    : "Begin pick/ban"}
                            </button>{" "}
                            <button className="secondary" onClick={onBackToTeams}>
                                Back to teams &amp; players
                            </button>
                            <button className="secondary" onClick={onCancel}>
                                Back to setup
                            </button>
                        </div>
                        <p className="msg">{msg}</p>
                    </div>
                </div>
                <div className="mod-side">
                    <ConnectedPlayers
                        roomState={roomState}
                        client={client}
                        teamNames={teamOptions}
                        showCaptains={control === "captain"}
                        allowRemove={true}
                    />
                </div>
            </div>
        );
    }

    // --- live board ---
    const remaining = massingerRemaining(board);
    const bansLeft = remaining - board.target;
    const active = board.status === "active";
    // After a team's ban the server holds its protect back a moment and starts
    // the clock after that, so the deadline can be a little past the turn's
    // time; the clock holds at full until then.
    const secondsLeft =
        board.deadline != null
            ? Math.min(board.timerSec || Infinity, Math.max(0, Math.ceil((board.deadline - Date.now()) / 1000)))
            : null;
    const expired = active && secondsLeft === 0;
    const lastAction = board.actions[board.actions.length - 1];
    const clockFraction =
        board.deadline != null && board.timerSec > 0
            ? Math.min(1, Math.max(0, (board.deadline - Date.now()) / (board.timerSec * 1000)))
            : 0;
    const clockClass =
        "ms-bigclock" +
        (expired
            ? " expired"
            : secondsLeft != null && secondsLeft <= 5
            ? " urgent"
            : secondsLeft != null && secondsLeft <= 10
            ? " warn"
            : "");
    const limited = board.limits != undefined;
    const randomBans = board.control === "random";
    // A fixed order says which kind is due; older boards allow either.
    const due = board.schedule ? board.schedule[board.actions.length] : undefined;
    const canBan = due ? due.type === "ban" : massingerLeft(board, board.turn, "ban") > 0;
    const canProtect = due ? due.type === "protect" : massingerLeft(board, board.turn, "protect") > 0;
    const upNext = board.schedule
        ? board.schedule
              .slice(board.actions.length + 1, board.actions.length + 3)
              .map((step) => `${board.teams[step.team]} ${step.type}`)
              .join(", then ")
        : undefined;
    const coinFlipLine =
        board.coinFlip === true && board.actions.length === 0 && active
            ? `${board.teams[0]} won the coin flip and picks first.`
            : undefined;

    // The kind of pick due now: one kind on a scheduled board, either on an older one.
    const kind: "ban" | "protect" | "pick" = canBan && canProtect ? "pick" : canBan ? "ban" : "protect";
    const timerState =
        expired ? " expired" : secondsLeft != null && secondsLeft <= 5 ? " urgent" : secondsLeft != null && secondsLeft <= 10 ? " warn" : "";
    const banIcon = (
        <svg className="ms-ico" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
        </svg>
    );
    const shieldIcon = (
        <svg className="ms-ico" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
    );
    // Who banned a subcategory: the last ban on it.
    const bannedBy = (label: string): string | undefined => {
        for (let i = board.actions.length - 1; i >= 0; i--) {
            const action = board.actions[i];
            if (action.type === "ban" && action.label === label) {
                return randomBans ? "random" : board.teams[action.team];
            }
        }
        return undefined;
    };
    const lastBy = lastAction
        ? randomBans
            ? " · random bans"
            : lastAction.by === "timeout"
            ? " · time ran out, random pick"
            : lastAction.by === "random"
            ? " · random pick"
            : lastAction.by && lastAction.by !== "moderator"
            ? ` · ${lastAction.by}`
            : " · by you"
        : "";
    // The whole order, for the column beside the board (scheduled boards only).
    const orderSteps =
        board.schedule && !randomBans
            ? board.schedule.map((step, i) => ({
                  n: i + 1,
                  team: board.teams[step.team],
                  type: step.type,
                  picked: board.actions[i]?.label,
                  state: i < board.actions.length ? "done" : i === board.actions.length && active ? "now" : "later",
              }))
            : undefined;
    const renderOrder = (): JSX.Element => (
        <ol className="ms-order-list">
            {orderSteps?.map((step) => (
                <li key={step.n} className={"ms-step " + step.state}>
                    <span className="ms-step-n">{step.n}</span>
                    <span className="ms-step-text">
                        <b>{step.team}</b> {step.type}
                        {step.state === "done" && step.picked && <span className="ms-step-what">{step.picked}</span>}
                        {step.state === "now" && <span className="ms-step-now">now</span>}
                    </span>
                </li>
            ))}
        </ol>
    );
    const pick = (type: "ban" | "protect", label: string): void => {
        void send({ action: "massinger_pick", type, label });
    };

    return (
        <div className="mod-shell">
            <div className="mod-main">
                <div className="mod-center mod-setup ms-screen ms-live">
                    {/* One pinned bar: whose turn, what kind, the clock, both teams. */}
                    <div className={"ms-bar" + (active ? " " + kind : " done")}>
                        <div className="ms-bar-top">
                            <h1 className="ms-eyebrow">MASSINGER pick/ban · Round {round}</h1>
                            <span className="ms-bar-right">
                                <span className="ms-left">
                                    <b>{remaining} left</b> · playing to {board.target}
                                </span>
                                <PickSoundToggle />
                            </span>
                        </div>
                        {active ? (
                            <>
                                <div className={"ms-turnline" + (expired ? " expired" : "")}>
                                    <span className={"ms-kind " + kind}>{kind.toUpperCase()}</span>
                                    <span className="ms-turnline-team">{board.teams[board.turn]}</span>
                                    {secondsLeft != null && (
                                        <span className={"ms-timer" + timerState} aria-label="Time left for this pick">
                                            <span className="ms-timer-num">{expired ? "TIME’S UP" : `${secondsLeft}s`}</span>
                                            <span className="ms-timer-bar">
                                                <span style={{ width: `${(clockFraction * 100).toFixed(1)}%` }} />
                                            </span>
                                        </span>
                                    )}
                                </div>
                                {coinFlipLine && <p className="ms-coinflip">{coinFlipLine}</p>}
                                <div className="ms-teamcards">
                                    {[0, 1].map((team) => {
                                        const name = board.teams[team];
                                        const on = team === board.turn;
                                        const members = (roomState?.members ?? []).filter(
                                            (m) =>
                                                m.role === "player" &&
                                                m.connected &&
                                                normName(m.effectiveTeam) === normName(name)
                                        );
                                        return (
                                            <div key={team} className={"ms-teamcard" + (on ? " on" : "")}>
                                                <div className="ms-teamcard-main">
                                                    <strong className="ms-teamcard-name">{name}</strong>
                                                    <span className="ms-teamcard-who">
                                                        {members.length === 0
                                                            ? "No players connected"
                                                            : members
                                                                  .map((m) => `${m.isCaptain ? "★ " : ""}${m.rosterPlayer || m.name}`)
                                                                  .join(", ")}
                                                        {on && <b className="ms-teamcard-now"> · picking now</b>}
                                                    </span>
                                                </div>
                                                {limited && (
                                                    <span className="ms-teamcard-left">
                                                        <span>
                                                            <b>{massingerLeft(board, team, "ban")}</b>{" "}
                                                            {massingerLeft(board, team, "ban") === 1 ? "ban" : "bans"} left
                                                        </span>
                                                        <span>
                                                            <b>{massingerLeft(board, team, "protect")}</b>{" "}
                                                            {massingerLeft(board, team, "protect") === 1 ? "protect" : "protects"} left
                                                        </span>
                                                    </span>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </>
                        ) : (
                            <p className="ms-doneline">
                                {randomBans ? "Random bans drawn" : "Pick/ban complete"}. {remaining} questions left.
                                {remaining > board.target ? " All bans used." : ""}
                            </p>
                        )}
                    </div>

                    {/* The board, right under the bar, with the order beside it on a wide screen. */}
                    <div className={"ms-body" + (orderSteps ? " has-order" : "")}>
                        <ul className="ms-list ms-tiles">
                            {board.subcats.map((subcat) => {
                                const left = subcat.indexes.length - subcat.banned;
                                const isProtected = subcat.protectedBy != null;
                                const gone = left === 0;
                                // A protect covers one question: with two, the other can still be banned.
                                const banOk = left - (isProtected ? 1 : 0) > 0;
                                const protectOk = !gone && !isProtected;
                                const touched = isProtected || subcat.banned > 0;
                                const justHit =
                                    flash?.label === subcat.label
                                        ? flash.type === "ban"
                                            ? " just-banned"
                                            : " just-protected"
                                        : "";
                                const mark = gone ? (
                                    <span className="ms-tag ban">
                                        {banIcon}
                                        {bannedBy(subcat.label) ?? "banned"}
                                    </span>
                                ) : isProtected ? (
                                    <span className="ms-tag protect">
                                        {shieldIcon}
                                        {board.teams[subcat.protectedBy!]}
                                        {subcat.indexes.length > 1
                                            ? banOk
                                                ? ` · 1 of ${subcat.indexes.length}`
                                                : subcat.banned > 0
                                                  ? " · 1 banned"
                                                  : ""
                                            : ""}
                                    </span>
                                ) : subcat.banned > 0 ? (
                                    <span className="ms-tag part">
                                        {subcat.banned} of {subcat.indexes.length} banned
                                    </span>
                                ) : subcat.indexes.length > 1 ? (
                                    <span className="ms-tile-count">×{subcat.indexes.length}</span>
                                ) : null;
                                const open = active && (banOk || protectOk) && !editing;
                                // A scheduled board knows the kind: the whole tile is the pick.
                                const oneClickType: "ban" | "protect" = canBan ? "ban" : "protect";
                                const oneClick =
                                    open && !(canBan && canProtect) && (oneClickType === "ban" ? banOk : protectOk);
                                const cls =
                                    "ms-tile" +
                                    (gone
                                        ? " banned"
                                        : isProtected && !banOk
                                          ? " protected"
                                          : isProtected || subcat.banned > 0
                                            ? " part"
                                            : "") +
                                    (oneClick ? " pickable " + oneClickType : "") +
                                    justHit;
                                return (
                                    <li key={subcat.label} className={cls}>
                                        {oneClick ? (
                                            <button
                                                type="button"
                                                className="ms-tile-btn"
                                                aria-label={`${oneClickType === "ban" ? "Ban" : "Protect"} ${subcat.label} for ${board.teams[board.turn]}`}
                                                onClick={() => pick(oneClickType, subcat.label)}
                                            >
                                                <span className="ms-label">{subcat.label}</span>
                                                {mark}
                                            </button>
                                        ) : (
                                            <div className="ms-tile-body">
                                                <span className="ms-label">{subcat.label}</span>
                                                {mark}
                                            </div>
                                        )}
                                        {editing && touched ? (
                                            <span className="ms-actions">
                                                <button
                                                    onClick={() =>
                                                        send({ action: "massinger_reset_subcat", label: subcat.label })
                                                    }
                                                >
                                                    Clear
                                                </button>
                                            </span>
                                        ) : (
                                            open &&
                                            !oneClick && (
                                                <span className="ms-actions">
                                                    {canProtect && protectOk && (
                                                        <button onClick={() => pick("protect", subcat.label)}>Protect</button>
                                                    )}
                                                    {canBan && banOk && (
                                                        <button onClick={() => pick("ban", subcat.label)}>Ban</button>
                                                    )}
                                                </span>
                                            )
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                        {orderSteps && (
                            <>
                                <div className="ms-order-rail">
                                    <h2 className="ms-order-head">Order</h2>
                                    {renderOrder()}
                                </div>
                                <details className="ms-order-fold">
                                    <summary>
                                        Order ({Math.min(board.actions.length, orderSteps.length)} of {orderSteps.length})
                                    </summary>
                                    {renderOrder()}
                                </details>
                            </>
                        )}
                    </div>

                    {/* One line: the last pick (flashes as it lands) and what comes next. */}
                    {(lastAction || (active && upNext != undefined)) && (
                        <p className="ms-foot">
                            {lastAction && (
                                <span
                                    key={board.actions.length}
                                    className={"ms-lastpick " + lastAction.type + (flash ? " fresh" : "")}
                                    aria-live="polite"
                                >
                                    <span className="ms-foot-label">Last:</span>{" "}
                                    <b>{randomBans ? "Random bans" : board.teams[lastAction.team]}</b>{" "}
                                    {lastAction.type === "ban" ? "banned" : "protected"} <b>{lastAction.label}</b>
                                    <span className="ms-lastpick-by">{lastBy}</span>
                                </span>
                            )}
                            {active && upNext != undefined && (
                                <span className="ms-next">
                                    {lastAction ? " · " : ""}
                                    {upNext ? `Next: ${upNext}` : "Last pick"}
                                </span>
                            )}
                        </p>
                    )}

                    {active && (
                        <div className="ms-turnrow">
                            <span className="hint">Picks made by:</span>
                            <select
                                className="ms-control-live"
                                aria-label="Who makes the picks"
                                value={board.control}
                                onChange={(e) => send({ action: "massinger_set_control", control: e.target.value })}
                            >
                                {CONTROL_LABELS.filter((option) => option.value !== "random").map((option) => (
                                    <option key={option.value} value={option.value}>
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                            {board.control === "captain" &&
                                (captainOf(board.teams[board.turn]) ? (
                                    <span className="ms-captain-name">
                                        ★{" "}
                                        {captainOf(board.teams[board.turn])?.rosterPlayer ||
                                            captainOf(board.teams[board.turn])?.name}
                                    </span>
                                ) : (
                                    <span className="ms-warn-inline">no captain for {board.teams[board.turn]}</span>
                                ))}
                            <span className="hint ms-bansleft">
                                {bansLeft} more ban{bansLeft === 1 ? "" : "s"} to reach {board.target}.
                            </span>
                        </div>
                    )}
                    {active && !board.schedule && (
                        <div className="ms-turnrow">
                            <span className="hint">Team on the clock:</span>
                            {[0, 1].map((team) => (
                                <button
                                    key={team}
                                    className={board.turn === team ? "ms-turn active" : "ms-turn"}
                                    onClick={() => send({ action: "massinger_set_turn", team })}
                                >
                                    {board.teams[team]}
                                </button>
                            ))}
                        </div>
                    )}

                    <div className="ms-controls">
                        {board.status === "done" ? (
                            <button className="primary" onClick={() => onReady(board)}>
                                Continue to the game ({remaining} questions)
                            </button>
                        ) : (
                            <button
                                className={expired ? "primary" : ""}
                                onClick={() => send({ action: "massinger_random_ban" })}
                            >
                                Random {canBan ? "ban" : "protect"}
                                {expired ? " (time expired)" : ""}
                            </button>
                        )}
                        {!randomBans && (
                            <>
                                <button
                                    disabled={board.actions.length === 0}
                                    onClick={() => send({ action: "massinger_undo" })}
                                >
                                    Undo last
                                </button>
                                <button
                                    className={editing ? "ms-turn active" : ""}
                                    onClick={() => setEditing(!editing)}
                                >
                                    {editing ? "Done editing" : "Edit picks"}
                                </button>
                            </>
                        )}
                        <button
                            onClick={() => {
                                if (
                                    window.confirm(
                                        randomBans
                                            ? "Draw the random bans again? These bans are lost."
                                            : "Restart the pick/ban? All picks are lost."
                                    )
                                ) {
                                    begin(true);
                                }
                            }}
                        >
                            {randomBans ? "Redraw" : "Restart"}
                        </button>
                        <button onClick={onCancel}>Back to setup</button>
                    </div>
                    {editing && (
                        <p className="hint">“Clear” undoes a subcategory&apos;s protect and bans. Later picks stay.</p>
                    )}
                    <p className="msg">{msg}</p>
                </div>
            </div>
            <div className="mod-side">
                <ConnectedPlayers
                    roomState={roomState}
                    client={client}
                    teamNames={board.teams}
                    picking={active ? board.teams[board.turn] : undefined}
                    showCaptains={board.control === "captain"}
                    allowRemove={true}
                />
            </div>
        </div>
    );
}

// Shared bar shown above the MODAQ reader: what is being read, and whatever
// buttons that view needs. The player link and the buzzer options used to live
// here too; they belong to the room rather than to the view, so they sit in the
// Klaxon bar at the top of the page (see KlaxonHeader).
function RoomToolbar(props: { code: string; label: string; children?: React.ReactNode }): JSX.Element {
    return (
        <div className="mod-changebar">
            <span>{props.label}</span>
            <span className="mod-toolbar-actions">{props.children}</span>
        </div>
    );
}

function Reading(props: {
    code: string;
    client: KlaxonClient;
    config: IReadingConfig;
    roomState: IPublicRoomState | undefined;
    // Leave this game for setup, filing it.
    onChange: () => void;
    // The other moderator left it: follow them to setup.
    onLeft: () => void;
}): JSX.Element {
    const { code, client, config, roomState, onChange, onLeft } = props;
    const token = client.token;
    const round = config.round;

    // The tiebreaker pool, kept current while reading: the director releases
    // a tiebreaker when a room needs one, usually after the game has started.
    // Re-read when the server says the releases changed, when the page comes
    // back into view, and once a minute in case a push was missed.
    const [tiebreakers, setTiebreakers] = React.useState<ITiebreakerItem[]>(config.tiebreakers);
    React.useEffect(() => setTiebreakers(config.tiebreakers), [config.tiebreakers]);
    React.useEffect(() => {
        let cancelled = false;
        let last = JSON.stringify(config.tiebreakers);
        const refresh = (): void => {
            KlaxonApi.getTiebreakers(code, token)
                .then((res) => {
                    const next = res.tiebreakers || [];
                    const key = JSON.stringify(next);
                    if (!cancelled && key !== last) {
                        last = key;
                        setTiebreakers(next);
                    }
                })
                .catch(() => {
                    /* keep what we have */
                });
        };
        const offPush = client.onPacketsChanged(refresh);
        const onVisible = (): void => {
            if (document.visibilityState === "visible") refresh();
        };
        document.addEventListener("visibilitychange", onVisible);
        const timer = setInterval(refresh, 60000);
        return () => {
            cancelled = true;
            offPush();
            document.removeEventListener("visibilitychange", onVisible);
            clearInterval(timer);
        };
    }, [code, token, client, config.tiebreakers]);

    // Live sync: push the QBJ to the server on every game change so the TD sees
    // current stats without the moderator exporting. Overwrites one file/match.
    // inProgress keeps a half-played game out of the W/L standings. The resume
    // marker (a reload of this page jumps straight back into this round instead
    // of the setup screen) stays set for the whole game — inProgress flips false
    // as soon as the reader REACHES the last question, so removing it here would
    // lose resume while that question is still being read. Only a deliberate
    // exit clears it: the explicit export or "Change round / teams".
    // Every mode links MODAQ's players to the connected buzzers: the teams from
    // the loaded game become the room's roster, so a buzz reports the player
    // MODAQ is scoring rather than whatever name they typed to join.
    const syncGame = useGameSync(client);
    const shared = useSharedGame(client, round, onLeft);

    // The next game is always Klaxon's: back to setup for the round and teams,
    // with this one filed. MODAQ's own New game would start a blank game under
    // this round's name and overwrite its stats.
    // The one way out of a game: Next game (top right or in MODAQ's bar) and the
    // last question's button all land here. It files the game with Klaxon as
    // final, downloads a backup copy (the game and every buzz), and moves on.
    const lastQbjRef = React.useRef<IMatch | undefined>(undefined);
    const savingRef = React.useRef(false);
    // The game last downloaded as a backup, so a retried save doesn't download it twice.
    const backedUpRef = React.useRef<IMatch | undefined>(undefined);
    const [saving, setSaving] = React.useState(false);
    const nextGame = React.useCallback(async () => {
        if (savingRef.current) return;
        const qbj = lastQbjRef.current;
        const played = hasPlayed(qbj);
        if (
            !window.confirm(
                played
                    ? "Save this game and set up the next one? A backup copy downloads to this computer."
                    : "Set up the next game? Nothing has been read in this one."
            )
        ) {
            return;
        }
        savingRef.current = true;
        setSaving(true);
        try {
            if (played && qbj) {
                // The copy on this computer comes first and never depends on
                // Klaxon: whatever happens to the save, the game is kept.
                if (backedUpRef.current !== qbj) {
                    await downloadGameBackup(client, round, qbj);
                    backedUpRef.current = qbj;
                }
                try {
                    await client.saveGame(round, qbj, false);
                } catch (error) {
                    const goOn = window.confirm(
                        `Couldn't save the game to Klaxon (${
                            (error as Error).message
                        }). A copy is saved on this computer.\n\nOK: go on to the next game anyway.\nCancel: stay on this game and try again.`
                    );
                    if (!goOn) {
                        return;
                    }
                }
            }
            try {
                localStorage.removeItem("bz_modaqLive:" + code);
            } catch {
                /* ignore */
            }
            onChange();
        } finally {
            savingRef.current = false;
            setSaving(false);
        }
    }, [code, token, round, client, onChange]);
    const nextGameRef = React.useRef(nextGame);
    nextGameRef.current = nextGame;
    const hostSettings: IHostSettings = React.useMemo(
        () => ({
            hostManagesGames: true,
            hostSavesGames: { label: "Save & next game", onSave: () => void nextGameRef.current() },
            // The tournament's roster and format are the director's.
            restrictRosterChanges: config.rosters.length > 0,
            disableChangeFormat: config.gameFormat != undefined,
            productName: "Klaxon",
            offerRoundScorecard: true,
        }),
        [config.rosters, config.gameFormat]
    );

    // Read through a ref so the update callback below never changes with it.
    const gameFormatRef = React.useRef(config.gameFormat);
    gameFormatRef.current = config.gameFormat;
    const onGameUpdate = React.useCallback(
        (
            qbj: IMatch,
            inProgress?: boolean,
            currentQuestion?: number,
            hasBonuses?: boolean,
            protests?: IGameUpdateProtest[],
            categories?: string[],
            answers?: string[],
            questions?: string[],
            lastUpdate?: number,
            regulationTossups?: number,
            missedPowers?: IGameUpdateMissedPower[],
            tossupValues?: number[]
        ) => {
            lastQbjRef.current = qbj; // what Save & next game files
            gameSeenRef.current = true; // there is a game here (see onNoGameLoaded)
            try {
                localStorage.setItem("bz_modaqLive:" + code, round);
            } catch {
                /* storage may be unavailable; resume is best-effort */
            }
            // The stats file goes up with the update (see useGameSync).
            syncGame(
                qbj,
                inProgress,
                currentQuestion,
                hasBonuses,
                protests,
                categories,
                answers,
                questions,
                lastUpdate,
                {
                    round,
                    // Live: always in progress. Only the moderator's save finalizes.
                    inProgress: true,
                    // MODAQ's view: the last question it will read (regulation over, no tie).
                    atEnd: inProgress === false,
                    regulation: regulationTossups ?? gameFormatRef.current?.regulationTossupCount,
                },
                regulationTossups ?? gameFormatRef.current?.regulationTossupCount,
                missedPowers,
                tossupValues
            );
        },
        [code, token, round, syncGame]
    );

    const onTiebreakerUsed = React.useCallback(
        (info: ITiebreakerItem & { teams: string[] }) => {
            KlaxonApi.tiebreakerUsed(code, token, {
                tbRound: info.round,
                questionNumber: info.questionNumber,
                gameRound: round,
                teams: info.teams,
            }).catch(() => {
                /* best-effort */
            });
        },
        [code, token, round]
    );

    // Judging a buzz in MODAQ resolves it: clear the Klaxon buzzer (or pass to
    // the next queued buzzer when a queue-mode answer was wrong).
    const onBuzzJudged = useJudgedHandler(client, roomState);
    const buzzedInPlayer = useBuzzedInPlayer(roomState);
    const hostBuzzer = useHostBuzzer(client, roomState);

    const onErrataChange = React.useCallback(
        (errata: IErratum[]) => {
            const entries: IServerErratum[] = errata.map((e) => ({
                questionNumber: e.questionNumber,
                questionType: e.questionType,
                thrownOut: e.thrownOut,
                text: e.text,
                at: e.at,
            }));
            KlaxonApi.putErrata(code, token, round, entries).catch(() => {
                /* best-effort; the moderator can retry by editing again */
            });
        },
        [code, token, round]
    );

    const scorecard = useScorecard(code, token, `r${round}`, round);

    // Straight out of Klaxon's lobby (and the pick/ban, in MASSINGER): the
    // teams and who plays are settled, so the game starts with them (no New
    // Game dialog). Only when a team has nobody listed does the dialog open,
    // prefilled, to name them. Never on a resumed game (config.teams is only
    // set by the lobby), since a new object here starts a new game.
    const inTournament = !!roomState?.tournamentCode;
    const hostStart = React.useMemo((): IHostNewGame | undefined => {
        const teams = config.teams ?? [];
        if (teams.length < 2) return undefined;
        return {
            packet: config.packet,
            packetName: config.packetName,
            teams,
            gameFormat: config.gameFormat,
            // The lobby makes sure every team has a player; in a tournament
            // room MODAQ's dialog never opens, even if one somehow doesn't.
            confirm: !inTournament && teams.some((t) => t.players.filter((p) => p.trim() !== "").length === 0),
        };
    }, [config, round, inTournament]);
    // A tournament room reopened with no game to restore (another device, a
    // cleared browser) goes back to Klaxon's setup rather than MODAQ's New
    // Game dialog, once the shared game has had a moment to arrive.
    const gameSeenRef = React.useRef(false);
    const onNoGameLoaded = React.useCallback(() => {
        if (!gameSeenRef.current) onLeft();
    }, [onLeft]);
    const editPickBan = React.useCallback(() => {
        if (window.confirm("Go back to the pick/ban? The game restarts from question 1.")) {
            config.onEditPickBan?.();
        }
    }, [config]);

    return (
        <div className="mod-shell">
            <div className="mod-main">
                <RoomToolbar code={code} label={`Room ${code} · Round ${round}`}>
                    {scorecard.button}
                    <button
                        onClick={() => {
                            const qbj = lastQbjRef.current;
                            if (qbj) downloadGameQbj(client, round, qbj);
                        }}
                        title="The game so far, as a QBJ file on this computer"
                    >
                        Download QBJ
                    </button>
                    <button
                        onClick={() => void nextGame()}
                        disabled={saving}
                        title="Saves to Klaxon, downloads a backup, sets up the next game"
                    >
                        {saving ? "Saving…" : "Save & next game"}
                    </button>
                </RoomToolbar>
                {scorecard.panel}
                <DirectorMessages client={client} />
                {config.board && !hostStart?.confirm && (
                    <details className="ms-reading-summary">
                        <summary>MASSINGER pick/ban · {massingerRemaining(config.board)} questions</summary>
                        {/* After a reload there's no going back: the pick/ban screen isn't loaded. */}
                        <PickBanSummary board={config.board} onEdit={config.onEditPickBan ? editPickBan : undefined} />
                    </details>
                )}
                <KlaxonModaq
                    room={{ client, state: roomState }}
                    applyStylingToRoot={false}
                    buildVersion={__BUILD_VERSION__}
                    yappServiceUrl={YAPP_SERVICE_URL}
                    hostNewGame={hostStart}
                    onNoGameLoaded={inTournament ? onNoGameLoaded : undefined}
                    newGameOnLoad={
                        hostStart || inTournament
                            ? undefined
                            : {
                                  packet: config.packet,
                                  packetName: config.packetName,
                                  rosters: config.rosters,
                                  teams: config.teams,
                              }
                    }
                    newGameNotice={
                        config.board ? <PickBanSummary board={config.board} onEdit={config.onEditPickBan} /> : undefined
                    }
                    gameFormat={config.gameFormat}
                    persistState={true}
                    storeName={`klaxon-${code}-${round}`}
                    errata={config.errata}
                    onErrataChange={onErrataChange}
                    onGameUpdate={onGameUpdate}
                    onBuzzJudged={onBuzzJudged}
                    buzzedInPlayer={buzzedInPlayer}
                    buzzQueueCount={hostBuzzer.count}
                    onWithdrawBuzz={hostBuzzer.withdraw}
                    onPersistedState={shared.onPersistedState}
                    remoteState={shared.remoteState}
                    tiebreakers={tiebreakers}
                    onTiebreakerUsed={onTiebreakerUsed}
                    hostSettings={hostSettings}
                    onNewGameRequested={() => void nextGame()}
                    roundTimingKey={scorecard.key}
                    onRoundScorecardChange={scorecard.onChange}
                />
            </div>
            <div className="mod-side">
                <BuzzPanel client={client} state={roomState} />
            </div>
        </div>
    );
}

// The pick/ban result, shown inside MODAQ's New Game dialog so the moderator
// confirms what will actually be read before starting — and can go back and
// fix the board if something is wrong.
function PickBanSummary(props: { board: IMassingerState; onEdit?: () => void }): JSX.Element {
    const { board, onEdit } = props;
    const banned = board.subcats.filter((s) => s.banned > 0);
    const guarded = board.subcats.filter((s) => s.protectedBy != null);
    return (
        <div className="ms-summary">
            <div className="ms-summary-head">
                <strong>MASSINGER pick/ban · {massingerRemaining(board)} questions</strong>
                {onEdit && (
                    <button className="ms-summary-edit" onClick={onEdit}>
                        Back to pick/ban
                    </button>
                )}
            </div>
            <div className="ms-summary-cols">
                <div>
                    <h4>Banned</h4>
                    {banned.length === 0 ? (
                        <p>Nothing banned.</p>
                    ) : (
                        <ul>
                            {banned.map((s) => (
                                <li key={s.label}>
                                    {s.label}
                                    {s.banned < s.indexes.length ? ` (1 of ${s.indexes.length} banned)` : ""}
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
                <div>
                    <h4>Protected</h4>
                    {guarded.length === 0 ? (
                        <p>Nothing protected.</p>
                    ) : (
                        <ul>
                            {guarded.map((s) => (
                                <li key={s.label}>
                                    {s.label} <span className="ms-summary-by">— {board.teams[s.protectedBy!]}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>
        </div>
    );
}

// Lightweight MODAQ view: just the native MODAQ reader (its own New Game, packet
// loader, and export) beside the Klaxon buzz panel. No server roster/packets/
// exports/errata — nothing tournament-related.
function LiteReading(props: {
    code: string;
    client: KlaxonClient;
    roomState: IPublicRoomState | undefined;
}): JSX.Element {
    const { code, client, roomState } = props;
    const onBuzzJudged = useJudgedHandler(client, roomState);
    const buzzedInPlayer = useBuzzedInPlayer(roomState);
    const hostBuzzer = useHostBuzzer(client, roomState);
    // Lite mode has no tournament roster, but the teams entered in MODAQ's own
    // New Game dialog still link the buzzers to real players, and the room
    // still gets the live scoresheet.
    const syncGame = useGameSync(client);
    const [showPrev, setShowPrev] = React.useState(false);
    // How many games are filed in this room: no button until there is one.
    // Re-counted when the room moves on to its next game.
    const [prevCount, setPrevCount] = React.useState(0);
    React.useEffect(() => {
        KlaxonApi.listGames(code, client.token)
            .then((r) => setPrevCount(r.games.length))
            .catch(() => setPrevCount(0));
    }, [code, client, roomState?.gameNumber]);
    // Loading a previous game remounts MODAQ so it reads the staged snapshot,
    // and takes it off screen while that is staged (see MODAQ_PERSIST_SETTLE_MS).
    const [gameKey, setGameKey] = React.useState(0);
    const [staging, setStaging] = React.useState(false);

    // Starting a game is one step: drop the packet (PDF, Word, or JSON) and
    // MODAQ's New Game dialog opens with it loaded and the teams filled in from
    // the room, so all that's left is Start. Shown whenever there's no game.
    const [gameLoaded, setGameLoaded] = React.useState<boolean | undefined>(undefined);
    const [hostGame, setHostGame] = React.useState<IHostNewGame | undefined>(undefined);
    const [status, setStatus] = React.useState("");
    const [error, setError] = React.useState("");
    const teams = teamsFromRoom(roomState);

    // The game as MODAQ last reported it, for the stats handed over at Next game.
    const lastQbjRef = React.useRef<IMatch | undefined>(undefined);
    const onGameUpdate = React.useCallback(
        (...args: Parameters<NonNullable<React.ComponentProps<typeof ModaqControl>["onGameUpdate"]>>) => {
            lastQbjRef.current = args[0];
            const [qbj, inProgress, question, hasBonuses, protests, categories, answers, questions, lastUpdate, regulation, missedPowers, tossupValues] = args;
            syncGame(qbj, inProgress, question, hasBonuses, protests, categories, answers, questions, lastUpdate, undefined, regulation, missedPowers, tossupValues);
        },
        [syncGame]
    );

    // Let go of the game on screen: MODAQ off screen first (or its last save
    // lands after the reset), then its saved copy is dropped and it comes back
    // empty, so the next packet starts a new game.
    const clearLocalGame = React.useCallback(async () => {
        setStaging(true);
        await wait(MODAQ_PERSIST_SETTLE_MS);
        try {
            localStorage.removeItem(`klaxon-lite-${code}`);
        } catch {
            /* ignore */
        }
        lastQbjRef.current = undefined;
        setHostGame(undefined);
        setShowPrev(false);
        setGameKey((k) => k + 1);
        setStaging(false);
    }, [code]);
    const shared = useSharedGame(client, "lite", clearLocalGame);

    // The next packet starts clean: this game's stats go to the reader and into
    // Previous games. Who stays is the reader's call (see NextPacketPanel):
    // the same players by default, or a cleared room for a new group.
    const [moving, setMoving] = React.useState(false);
    const [askingNext, setAskingNext] = React.useState(false);
    const nextGame = React.useCallback(() => {
        if (roomState?.correction || moving) {
            return;
        }
        setShowPrev(false);
        setAskingNext(true);
    }, [roomState?.correction, moving]);
    const goNextPacket = React.useCallback(
        async (keepPlayers: boolean, evening: boolean) => {
            const qbj = lastQbjRef.current;
            const played = hasPlayed(qbj);
            setMoving(true);
            try {
                if (evening !== (roomState?.settings.eveningTotals === true)) {
                    await client.massinger({ action: "set_options", options: { eveningTotals: evening } });
                }
                if (played && qbj) {
                    downloadGameStats(code, qbj, roomState?.gameNumber ?? 1);
                }
                setStaging(true);
                await wait(MODAQ_PERSIST_SETTLE_MS);
                if (played) {
                    await archiveCurrentGame(client);
                }
                client.massinger({ action: "modaq_game", qbj: null });
                await client.pushSharedGame("lite", null);
                await client.massinger({ action: "next_game", keepPlayers });
                await clearLocalGame();
                setAskingNext(false);
            } finally {
                setMoving(false);
            }
        },
        [client, code, roomState?.gameNumber, roomState?.settings.eveningTotals, clearLocalGame]
    );
    const [showEvening, setShowEvening] = React.useState(false);
    const evening = roomState?.evening ?? null;

    const onFiles = async (files: File[]): Promise<void> => {
        setError("");
        try {
            const { packet, name } = await readPacketFile(files[0], setStatus);
            setHostGame({ packet, packetName: name, teams, confirm: true });
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setStatus("");
        }
    };

    const showStart = gameLoaded === false;
    const isSmall = useSmallScreen();
    const scorecard = useScorecard(code, client.token, `g${roomState?.gameNumber ?? 1}`, null);
    return (
        <div className="mod-shell">
            <div className="mod-main">
                {roomState?.correction && (
                    <div className="mod-correction" role="status">
                        <strong>Correcting a tournament game.</strong>{" "}
                        {roomState.correction.roomName || `Room ${roomState.correction.room}`}, round{" "}
                        {roomState.correction.round}. Click an event to fix it, or press Ctrl+Z. Changes save to the
                        tournament&apos;s stats.
                    </div>
                )}
                <RoomToolbar code={code} label={`Room ${code} · Packet ${roomState?.gameNumber ?? 1}`}>
                    {scorecard.button}
                    {!roomState?.correction && prevCount > 0 && (
                        <button onClick={() => setShowPrev((v) => !v)}>
                            {showPrev ? "Hide previous games" : "Previous games"}
                        </button>
                    )}
                    {evening && (
                        <button onClick={() => setShowEvening((v) => !v)}>
                            {showEvening ? "Hide tonight" : "Tonight's totals"}
                        </button>
                    )}
                    {gameLoaded && !roomState?.correction && (
                        <button
                            className="mod-endgame"
                            onClick={nextGame}
                            disabled={moving || askingNext}
                            title="Save this game's stats and start the next packet"
                        >
                            Next packet →
                        </button>
                    )}
                </RoomToolbar>
                {askingNext && (
                    <NextPacketPanel
                        played={hasPlayed(lastQbjRef.current)}
                        offerEvening={true}
                        eveningOn={roomState?.settings.eveningTotals === true}
                        busy={moving}
                        onCancel={() => setAskingNext(false)}
                        onGo={(keep, eve) => void goNextPacket(keep, eve)}
                    />
                )}
                {scorecard.panel}
                {showEvening && evening && (
                    <EveningTotals
                        evening={evening}
                        onReset={() => void client.massinger({ action: "reset_evening" })}
                    />
                )}
                <DirectorMessages client={client} />
                {showPrev && (
                    <PreviousGames
                        client={client}
                        showRound={false}
                        showWhenEmpty={true}
                        onLoad={async (g) => {
                            // The game on screen is filed first, so nothing is lost.
                            if (client.lastState?.scoresheet) {
                                await archiveCurrentGame(client);
                            }
                            // Off screen before staging, or its own save lands on top of what we stage.
                            setStaging(true);
                            await wait(MODAQ_PERSIST_SETTLE_MS);
                            await stagePreviousGame(client, g.id, () => `klaxon-lite-${code}`);
                            setShowPrev(false);
                            // A remounted MODAQ must not start the last dropped packet again.
                            setHostGame(undefined);
                            setGameKey((k) => k + 1);
                            setStaging(false);
                        }}
                    />
                )}
                {showStart && isSmall && !staging && (
                    <PhoneGameSetup
                        client={client}
                        code={code}
                        gameNumber={roomState?.gameNumber ?? 1}
                        roomState={roomState}
                        knownTeams={teams.map((t) => t.name)}
                        status={status}
                        error={error}
                        readPacket={async (file) => {
                            setError("");
                            try {
                                const { packet, name } = await readPacketFile(file, setStatus);
                                return { packet, packetName: name };
                            } catch (e) {
                                setError((e as Error).message);
                                return undefined;
                            } finally {
                                setStatus("");
                            }
                        }}
                        onStart={(game) =>
                            setHostGame({ gameFormat: GameFormats.StandardPowersMACFGameFormat, ...game })
                        }
                    />
                )}
                {showStart && !isSmall && (
                    <div className="pk-start">
                        <div className="pk-start-head">
                            <h2>Start packet {roomState?.gameNumber ?? 1}</h2>
                        </div>
                        <PacketDrop
                            pageWide
                            disabled={status !== ""}
                            onFiles={onFiles}
                            title={status || "Drop the packet anywhere"}
                            hint="PDF, Word (.docx) or packet JSON"
                        />
                        {error && <p className="pk-error">{error}</p>}
                        <p className="hint">
                            {teams.length >= 2
                                ? `Teams: ${teams
                                      .map((t) => `${t.name} (${t.players.join(", ")})`)
                                      .join(" vs. ")}. Check them and press Start.`
                                : "Name the teams and press Start."}
                        </p>
                    </div>
                )}
                <div className={showStart && !gameLoaded ? "mod-modaq-idle" : undefined}>
                    {!staging && (
                        <KlaxonModaq
                            room={{ client, state: roomState }}
                            key={gameKey}
                            applyStylingToRoot={false}
                            buildVersion={__BUILD_VERSION__}
                            yappServiceUrl={YAPP_SERVICE_URL}
                            packetParserLink={PACKET_PARSER_LINK}
                            persistState={true}
                            storeName={`klaxon-lite-${code}`}
                            onGameUpdate={onGameUpdate}
                            onBuzzJudged={onBuzzJudged}
                            buzzedInPlayer={buzzedInPlayer}
                            buzzQueueCount={hostBuzzer.count}
                            onWithdrawBuzz={hostBuzzer.withdraw}
                            onExported={() => downloadFullBuzz(client)}
                            onPersistedState={shared.onPersistedState}
                            remoteState={shared.remoteState}
                            hostNewGame={hostGame}
                            hostSettings={LITE_HOST_SETTINGS}
                            onNewGameRequested={nextGame}
                            onGameLoadedChange={setGameLoaded}
                            roundTimingKey={scorecard.key}
                            onRoundScorecardChange={scorecard.onChange}
                        />
                    )}
                </div>
            </div>
            <div className="mod-side">
                <BuzzPanel client={client} state={roomState} />
            </div>
        </div>
    );
}

// Moving a room on to its next packet. A practice evening is the same people
// reading packet after packet, so keeping them is the default: they stay on
// the team they ended on (each can switch from their own page) and the next
// packet's teams fill themselves in. Clearing the room is for a new group.
function NextPacketPanel(props: {
    played: boolean;
    // Offer the evening's running totals (team rooms; a shootout has its own carry).
    offerEvening: boolean;
    eveningOn: boolean;
    busy: boolean;
    onCancel: () => void;
    onGo: (keepPlayers: boolean, evening: boolean) => void;
}): JSX.Element {
    const [keep, setKeep] = React.useState(true);
    const [evening, setEvening] = React.useState(props.eveningOn);
    return (
        <div className="mod-prev mod-nextpacket" role="dialog" aria-label="Next packet">
            <h3>Next packet</h3>
            {props.played && <p className="hint">A copy also goes in Previous games.</p>}
            <label className="mod-np-choice">
                <input type="radio" name="np-keep" checked={keep} onChange={() => setKeep(true)} />
                <span>
                    <strong>Keep everyone in the room.</strong> Same teams. Players can switch on their page.
                </span>
            </label>
            <label className="mod-np-choice">
                <input type="radio" name="np-keep" checked={!keep} onChange={() => setKeep(false)} />
                <span>
                    <strong>Clear the room.</strong> Everyone rejoins with the same link.
                </span>
            </label>
            {props.offerEvening && (
                <label className="mod-np-choice mod-np-evening">
                    <input type="checkbox" checked={evening} onChange={(e) => setEvening(e.target.checked)} />
                    <span>
                        <strong>Keep a running total for the evening.</strong> Each player&apos;s points across packets.
                    </span>
                </label>
            )}
            <div className="mod-np-actions">
                <button className="mod-endgame" disabled={props.busy} onClick={() => props.onGo(keep, evening)}>
                    {props.played ? "Download stats and start next packet →" : "Start next packet →"}
                </button>
                <button onClick={props.onCancel} disabled={props.busy}>
                    Cancel
                </button>
            </div>
        </div>
    );
}

// Tonight's totals for the reader: every player across the room's packets.
function EveningTotals(props: { evening: IEveningSummary; onReset: () => void }): JSX.Element {
    const { evening } = props;
    return (
        <div className="mod-prev mod-evening">
            <h3>Tonight</h3>
            {evening.games.length > 0 && (
                <p className="hint">
                    {evening.games
                        .map(
                            (g) =>
                                `Packet ${g.n}${g.live ? " (now)" : ""}: ` +
                                g.teams.map((t) => `${t.name} ${t.score}`).join(" – ")
                        )
                        .join(" · ")}
                </p>
            )}
            {evening.players.length === 0 ? (
                <p className="hint">Nothing scored yet tonight.</p>
            ) : (
                <table className="mod-evening-table">
                    <thead>
                        <tr>
                            <th>Player</th>
                            <th>Team</th>
                            <th title="Packets played">GP</th>
                            <th title="Powers">P</th>
                            <th title="Tens">10</th>
                            <th title="Negs">N</th>
                            <th>Pts</th>
                        </tr>
                    </thead>
                    <tbody>
                        {evening.players.map((p) => (
                            <tr key={p.name}>
                                <td>{p.name}</td>
                                <td>{p.teams.join(", ")}</td>
                                <td>{p.games}</td>
                                <td>{p.powers}</td>
                                <td>{p.tens}</td>
                                <td>{p.negs}</td>
                                <td>
                                    <strong>{p.points}</strong>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            <button
                onClick={() => {
                    if (window.confirm("Reset tonight's totals to zero? Previous games stay.")) {
                        props.onReset();
                    }
                }}
            >
                Start the totals over
            </button>
        </div>
    );
}

// Games in a room start from Klaxon's Next game, never MODAQ's own New game or
// imports (a loaded game comes in through Previous games, filed and named).
const LITE_HOST_SETTINGS: IHostSettings = {
    hostManagesGames: true,
    nextGameLabel: "Next packet",
    productName: "Klaxon",
    // Experimental, and off until the moderator turns it on (see Scorecard.tsx)
    offerRoundScorecard: true,
};

// The teams a room already knows about, for a game started from a dropped
// packet: the room's roster if it has one (a previous game's teams, or a
// roster the reader loaded), otherwise the teams players gave when they
// joined. Fewer than two is no teams at all — the reader names them.
function teamsFromRoom(state: IPublicRoomState | undefined): IHostTeam[] {
    const roster = (state?.roster?.teams ?? []).filter((t) => t.name && t.players.length > 0);
    if (roster.length >= 2) {
        return roster.map((t) => ({ name: t.name, players: [...t.players] }));
    }
    const byTeam = new Map<string, string[]>();
    for (const m of state?.members ?? []) {
        if (m.role !== "player" || !m.connected) continue;
        const team = (m.effectiveTeam ?? m.team ?? "").trim();
        if (!team) continue;
        const players = byTeam.get(team) ?? [];
        players.push(m.rosterPlayer || m.displayName || m.name);
        byTeam.set(team, players);
    }
    const teams = Array.from(byTeam.entries()).map(([name, players]) => ({ name, players }));
    return teams.length >= 2 ? teams : [];
}

// --- Discord shootout ----------------------------------------------------------
// Everyone plays for themselves, and whoever is in the room is playing: the host
// never enters a roster. They set the evening up once — what's being played,
// notes for the room, how a withdrawn buzz is handled, the packets — send the
// link, and read. MODAQ keeps its game in step with the room: a player who joins
// is in the game from the question being read, one who leaves (or drops off for
// longer than a moment) stops hearing tossups from the next question.

// A dropped connection isn't leaving. Laptops sleep, Wi-Fi blips and pages
// reload; any of those comes back within seconds, and counting it as a
// departure would pepper the game with leave/join pairs.
const PRESENCE_GRACE_MS = 20000;

const competitorName = (m: IRoomMember): string =>
    (m.displayName || m.name || "").replace(/\s+/g, " ").trim().slice(0, 40);

// The room's players as MODAQ's competitors, each marked present or not. Names
// are the ones the server builds the shootout roster from (see the Klaxon
// server's shootout.roster), so a buzz links to the right MODAQ player.
function useShootoutPresence(roomState: IPublicRoomState | undefined): ILiveTeam[] {
    const goneSince = React.useRef(new Map<string, number>());
    const [tick, setTick] = React.useState(0);
    const now = Date.now();
    const byName = new Map<string, { name: string; present: boolean }>();
    let wakeIn = Infinity;
    for (const m of roomState?.members ?? []) {
        if (m.role !== "player") continue;
        const name = competitorName(m);
        if (!name) continue;
        let present = m.connected;
        if (m.connected) {
            goneSince.current.delete(m.id);
        } else {
            const since = goneSince.current.get(m.id) ?? now;
            goneSince.current.set(m.id, since);
            if (now - since < PRESENCE_GRACE_MS) {
                present = true;
                wakeIn = Math.min(wakeIn, since + PRESENCE_GRACE_MS - now);
            }
        }
        // Two members under one name are one competitor (the server's roster
        // merges them the same way); here if either is.
        const key = name.toLowerCase();
        const seen = byName.get(key);
        byName.set(key, { name: seen?.name ?? name, present: (seen?.present ?? false) || present });
    }
    const list: ILiveTeam[] = Array.from(byName.values()).map((c) => ({
        name: c.name,
        players: [c.name],
        present: c.present,
    }));
    const key = JSON.stringify(list);
    // Look again when the first grace period runs out.
    React.useEffect(() => {
        if (wakeIn === Infinity) return;
        const timer = setTimeout(() => setTick((t) => t + 1), wakeIn + 50);
        return () => clearTimeout(timer);
    }, [key, tick, wakeIn]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return React.useMemo(() => list, [key]);
}

// A packet that marks superpowers puts a second marker ahead of the usual one:
// "(+)" for the 20, "(*)" for the 15. If the format only knows about "(*)" then
// every superpower in the packet is read as an ordinary power and quietly scored
// 15 — no error, no warning, just a tournament scored wrong. So: look.
const SUPERPOWER_MARKER = "(+)";

function hasSuperpowers(packet: { tossups?: { question?: string }[] } | undefined): boolean {
    return (packet?.tossups ?? []).some((t) => (t.question ?? "").includes(SUPERPOWER_MARKER));
}

// Whether the scoring in force actually has a tier for them.
const schemeHasSuperpowers = (scheme: string | undefined): boolean => readScheme(scheme).correct.length > 2;

function shootoutGameFormat(
    scoring: { scheme: string; bonuses: boolean } | undefined,
    // How many questions the packet being read actually has. A packet is
    // whatever the host dropped in — 23 as easily as 20 — and the format has to
    // agree with it: `regulationTossupCount` is where MODAQ stops, so a game
    // told 20 while holding 23 simply would not read the last three. (It also
    // left the question being read past the end of the NEXT packet's cycles,
    // which is what crashed the reader's page.)
    tossupCount?: number
): IGameFormat | undefined {
    const format = gameFormatFor({
        tossupScheme: scoring?.scheme ?? "15/10/-5",
        hasBonuses: scoring?.bonuses === true,
    });
    if (format == undefined) {
        return undefined;
    }
    const regulationTossupCount = Math.max(1, Math.floor(tossupCount ?? 0) || format.regulationTossupCount);
    // EVERY wrong buzz is a neg here, which is how individual play works
    // (NAQT's IPNCT says so outright) and not how a team game does.
    //
    // Under the team rule only the first neg on a question counts: a second
    // side buzzing in wrong after it scores nothing, because in a two-team
    // match that side has already lost its shot at the tossup. A shootout has
    // no sides — everybody is their own team — so that rule handed a free
    // guess to everyone after the first person to get it wrong, which is the
    // opposite of what a buzz is supposed to cost.
    return { ...format, negsForEveryWrongBuzz: true, regulationTossupCount };
}

const WITHDRAW_CHOICES: { value: WithdrawMode; label: string; detail: string }[] = [
    {
        value: "free",
        label: "Free withdraws",
        detail: "A player can take back a buzz at no cost.",
    },
    {
        value: "none",
        label: "No withdraws",
        detail: "A buzz stands once it's in.",
    },
    {
        value: "typed",
        label: "Type your answer first",
        detail: "Everyone in the queue types an answer first. Withdrawing is free until you commit to one.",
    },
    {
        value: "rationed",
        label: "One free withdraw, then a wait",
        detail: "Free, but not twice in a row.",
    },
];

const DEFAULT_WITHDRAW_COOLDOWN = 5;

// Which of those a room's settings amount to (the reverse of the server's
// shootout.withdrawSettings).
function withdrawModeOf(settings: IRoomSettings | undefined): WithdrawMode {
    if (settings == undefined) return "free";
    if (settings.lockedAnswers) return "typed";
    if (settings.allowWithdraw === false) return "none";
    if ((settings.withdrawCooldown ?? 0) > 0) return "rationed";
    return "free";
}

interface ISetupRow {
    key: string;
    id?: string; // set once it's stored on the server
    name: string;
    tossups: number;
    bonuses: number;
    status: "reading" | "saved" | "error";
    message?: string;
}

const newPacketId = (): string => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

// MODAQ saves its game to localStorage on a short delay, which is the same
// place a game being put back has to be written. So it is taken off screen
// first, and its last save allowed to land, before anything is staged for it —
// otherwise the game on screen overwrites the one being restored, and which
// won was a matter of milliseconds.
const MODAQ_PERSIST_SETTLE_MS = 400;

function ShootoutSetup(props: {
    code: string;
    client: KlaxonClient;
    roomState: IPublicRoomState | undefined;
    onDone: () => void;
    onCancel?: () => void;
}): JSX.Element {
    const { code, client, roomState, onDone, onCancel } = props;
    // Taken once: the form is the host's until they save it.
    const [initial] = React.useState<IShootoutSession | null>(() => roomState?.shootout?.session ?? null);
    const [notes, setNotes] = React.useState(initial?.notes ?? "");
    // The room's name, withdraw rule and listing were all chosen on Create room
    // (and change on Room options): the session takes them from the room rather
    // than asking again.
    const [scheme, setScheme] = React.useState(initial?.scoring.scheme ?? "15/10/-5");
    const [bonuses, setBonuses] = React.useState(initial?.scoring.bonuses ?? false);
    const [rows, setRows] = React.useState<ISetupRow[]>(() =>
        (initial?.packets ?? []).map((p) => ({
            key: p.id,
            id: p.id,
            name: p.name,
            tossups: p.tossups,
            bonuses: p.bonuses,
            status: "saved",
        }))
    );
    const [saving, setSaving] = React.useState(false);
    const [msg, setMsg] = React.useState("");
    const [copied, setCopied] = React.useState(false);

    const update = (key: string, change: Partial<ISetupRow>): void =>
        setRows((list) => list.map((r) => (r.key === key ? { ...r, ...change } : r)));

    // Read the files one after another (the parser is shared, and a set of
    // twelve packets shouldn't arrive as twelve simultaneous uploads), and
    // store each on the server as soon as it's read.
    const queue = React.useRef<Promise<void>>(Promise.resolve());
    // A room reads one packet: a new one replaces it.
    const onFiles = (dropped: File[]): void => {
        const files: File[] = dropped.slice(0, 1);
        setMsg(dropped.length > 1 ? "One packet per room. Using the first." : "");
        setRows([]);
        const added: ISetupRow[] = files.map((file) => ({
            key: newPacketId(),
            name: fileStem(file),
            tossups: 0,
            bonuses: 0,
            status: "reading",
            message: "Waiting…",
        }));
        setRows(added);
        files.forEach((file, i) => {
            const row = added[i];
            queue.current = queue.current.then(async () => {
                try {
                    update(row.key, { message: "Reading…" });
                    const { packet } = await readPacketFile(file, (text) => update(row.key, { message: text }));
                    update(row.key, { message: "Saving…" });
                    const id = row.key;
                    await KlaxonApi.savePacket(code, client.token, id, packet);
                    update(row.key, {
                        id,
                        status: "saved",
                        message: undefined,
                        tossups: packet.tossups.length,
                        bonuses: packet.bonuses?.length ?? 0,
                    });
                } catch (e) {
                    update(row.key, { status: "error", message: (e as Error).message });
                }
            });
        });
    };

    const isSmall = useSmallScreen();
    const playerCount = (roomState?.members ?? []).filter((p) => p.role === "player" && p.connected).length;
    const saved = rows.filter((r) => r.status === "saved" && r.id);
    const reading = rows.some((r) => r.status === "reading");
    const canSave = !saving && !reading && saved.length > 0;
    const link = `${location.origin}/${code}`;

    const save = async (): Promise<void> => {
        setSaving(true);
        setMsg("");
        try {
            const settings = roomState?.settings;
            const r = await client.massinger({
                action: "shootout_session",
                session: {
                    name: initial?.name || roomState?.name || "",
                    notes,
                    withdraw: withdrawModeOf(settings),
                    withdrawCooldown: settings?.withdrawCooldown || DEFAULT_WITHDRAW_COOLDOWN,
                    scoring: { scheme, bonuses },
                    packets: saved.map((p) => ({
                        id: p.id,
                        name: p.name.trim(),
                        tossups: p.tossups,
                        bonuses: p.bonuses,
                    })),
                },
            });
            if (r.error) throw new Error(r.error);
            onDone();
        } catch (e) {
            setMsg("Couldn't save: " + (e as Error).message);
        } finally {
            setSaving(false);
        }
    };

    if (isSmall) {
        const row: ISetupRow | undefined = rows[0];
        return (
            <div className="mod-shell">
                <div className="mod-main ps">
                    <div className="ps-top">
                        <h1>{initial ? "Edit the shootout" : "Set up the shootout"}</h1>
                        <InviteButton code={code} />
                    </div>
                    <label className={"ps-file" + (row?.status === "saved" ? " set" : "")}>
                        <span>{row?.name ?? "Choose a packet"}</span>
                        <small>
                            {row == undefined
                                ? "PDF, Word or JSON"
                                : row.status === "saved"
                                ? `${row.tossups} tossups. Change`
                                : row.status === "error"
                                ? "Try another"
                                : row.message}
                        </small>
                        <input
                            type="file"
                            accept={PACKET_ACCEPT}
                            disabled={reading}
                            onChange={(e) => {
                                const files = Array.from(e.target.files ?? []);
                                e.target.value = "";
                                if (files.length > 0) onFiles(files);
                            }}
                        />
                    </label>
                    {row?.status === "error" && (
                        <p className="ps-error" role="alert">
                            {row.message}
                        </p>
                    )}
                    <div className="ps-field">
                        <label htmlFor="so-scheme">Scoring</label>
                        <SchemePicker id="so-scheme" value={scheme} onChange={setScheme} />
                    </div>
                    <label className="ps-check">
                        <input type="checkbox" checked={bonuses} onChange={(e) => setBonuses(e.target.checked)} />
                        Read bonuses too
                    </label>
                    <label className="ps-field">
                        <span>Notes for the players</span>
                        <textarea
                            rows={3}
                            maxLength={2000}
                            placeholder="Question types, what you're playtesting, anything else."
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                        />
                    </label>
                    {onCancel && (
                        <button className="ps-link" onClick={onCancel}>
                            Cancel
                        </button>
                    )}
                    <SetupBar
                        status={
                            msg ||
                            (reading ? "Reading the packet…" : saved.length === 0 ? "Choose a packet." : `${playerCount} here`)
                        }
                        label={saving ? "Saving…" : initial ? "Save changes" : "Open the room"}
                        disabled={!canSave}
                        onGo={() => void save()}
                    />
                </div>
                <div className="mod-side">
                    <BuzzPanel client={client} state={roomState} />
                </div>
            </div>
        );
    }

    // The buzz panel sits beside the form: people turn up (and start talking)
    // while the host is still setting up, and the host should see them.
    return (
        <div className="mod-shell">
            <div className="mod-main">
                <div className="mod-center mod-setup so-setup">
                    <h1>{initial ? "Edit the shootout" : "Set up the shootout"}</h1>
                    <p className="hint">Everyone plays for themselves. No roster needed.</p>

                    <label htmlFor="so-notes">Notes for the players</label>
                    <textarea
                        id="so-notes"
                        rows={4}
                        maxLength={2000}
                        placeholder="Question types, what you're playtesting, anything else."
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                    />
                    <p className="hint">Every player sees this.</p>

                    <label>Packet</label>
                    <PacketDrop
                        pageWide
                        onFiles={onFiles}
                        title={rows.length ? "Drop a packet to replace it" : "Drop the packet here"}
                        hint="PDF, Word (.docx) or packet JSON"
                    />
                    {rows.length > 0 && (
                        <ol className="so-packets">
                            {rows.map((r, i) => (
                                <li key={r.key} className={`so-packet ${r.status}`}>
                                    <span className="so-packet-num">{i + 1}.</span>
                                    <input
                                        type="text"
                                        aria-label={`Name of packet ${i + 1}`}
                                        maxLength={80}
                                        value={r.name}
                                        onChange={(e) => update(r.key, { name: e.target.value })}
                                    />
                                    <span className="so-packet-info">
                                        {r.status === "saved"
                                            ? `${r.tossups} tossups${r.bonuses ? ` · ${r.bonuses} bonuses` : ""}`
                                            : r.message}
                                    </span>
                                    <span className="so-packet-actions">
                                        <button
                                            onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))}
                                            disabled={r.status === "reading"}
                                            aria-label="Remove"
                                            title="Remove"
                                        >
                                            ✕
                                        </button>
                                    </span>
                                </li>
                            ))}
                        </ol>
                    )}

                    <div className="so-scoring">
                        <label htmlFor="so-scheme">Scoring</label>
                        <SchemePicker id="so-scheme" value={scheme} onChange={setScheme} />
                        <label className="so-check">
                            <input type="checkbox" checked={bonuses} onChange={(e) => setBonuses(e.target.checked)} />{" "}
                            Read bonuses too
                        </label>
                    </div>

                    <label>Invite link</label>
                    <div className="so-link">
                        <code>{link}</code>
                        <button
                            onClick={async () => {
                                try {
                                    await navigator.clipboard.writeText(link);
                                } catch {
                                    /* clipboard may be blocked */
                                }
                                setCopied(true);
                                setTimeout(() => setCopied(false), 1200);
                            }}
                        >
                            {copied ? "Copied!" : "Copy"}
                        </button>
                    </div>

                    <div className="so-actions">
                        <button className="primary" disabled={!canSave} onClick={save}>
                            {saving ? "Saving…" : initial ? "Save changes" : "Open the room →"}
                        </button>
                        {onCancel && <button onClick={onCancel}>Cancel</button>}
                    </div>
                    <p className="msg">
                        {msg ||
                            (reading ? "Reading the packet…" : saved.length === 0 ? "Add the packet to start." : "")}
                    </p>
                </div>
            </div>
            <div className="mod-side">
                <BuzzPanel client={client} state={roomState} />
            </div>
        </div>
    );
}

// A packet's id in a shootout tournament's session, from its round: the same
// round always gets the same id, so setting up again (after the director
// releases more) keeps the games already filed against the packets read.
function packetIdForRound(round: string): string {
    let h = 0x811c9dc5;
    for (let i = 0; i < round.length; i++) {
        h ^= round.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return "pt" + h.toString(36);
}

// A room of a shootout tournament: what is read, how it is scored and how a
// withdrawal works are the director's, so the room only confirms them. The
// packets are the tournament's released rounds, in round order.
function TournamentShootoutSetup(props: {
    code: string;
    tcode: string;
    client: KlaxonClient;
    roomState: IPublicRoomState | undefined;
    onDone: () => void;
    onCancel?: () => void;
}): JSX.Element {
    const { code, tcode, client, roomState, onDone, onCancel } = props;
    const [tournament, setTournament] = React.useState<ITournamentInfo | null>(null);
    const [packets, setPackets] = React.useState<IShootoutSession["packets"] | null>(null);
    const [msg, setMsg] = React.useState("");
    const [saving, setSaving] = React.useState(false);
    const [copied, setCopied] = React.useState(false);
    const settings = roomState?.settings;
    const withdraw = withdrawModeOf(settings);
    const cooldown = settings?.withdrawCooldown || DEFAULT_WITHDRAW_COOLDOWN;
    const scheme = tournament?.format?.tossupScheme ?? "15/10/-5";
    const bonuses = tournament?.format?.hasBonuses === true;

    const load = React.useCallback(async (): Promise<void> => {
        setMsg("");
        try {
            const [t, list] = await Promise.all([
                KlaxonApi.getTournament(tcode),
                KlaxonApi.listPackets(code, client.token),
            ]);
            setTournament(t);
            const out: IShootoutSession["packets"] = [];
            for (const round of list.packets) {
                // A packet a room dropped in for itself, not one of the director's rounds.
                if (/^p[0-9a-z]{1,16}$/.test(round)) continue;
                const packet = await KlaxonApi.getPacket<IPacket>(code, client.token, round);
                out.push({
                    id: packetIdForRound(round),
                    name: round,
                    tossups: packet.tossups?.length ?? 0,
                    bonuses: packet.bonuses?.length ?? 0,
                    source: round,
                });
            }
            setPackets(out);
        } catch (e) {
            setMsg("Couldn't load the tournament's packets: " + (e as Error).message);
            setPackets([]);
        }
    }, [code, tcode, client]);
    React.useEffect(() => {
        void load();
    }, [load]);

    const save = async (): Promise<void> => {
        if (!packets || packets.length === 0) return;
        setSaving(true);
        setMsg("");
        try {
            const r = await client.massinger({
                action: "shootout_session",
                session: {
                    name: tournament?.name ?? "Shootout",
                    notes: tournament?.format?.notes ?? "",
                    withdraw,
                    withdrawCooldown: cooldown,
                    scoring: { scheme, bonuses },
                    packets,
                },
            });
            if (r.error) throw new Error(r.error);
            onDone();
        } catch (e) {
            setMsg("Couldn't open the room: " + (e as Error).message);
        } finally {
            setSaving(false);
        }
    };

    // A festivus room is set up by the day: what's here is nothing with a
    // file yet. The moderator brings their own, or reads one another room shared.
    if (roomState?.festivus) {
        const now = roomState.festivus.now;
        const sessionPackets = roomState.shootout?.session?.packets ?? [];
        return (
            <div className="mod-shell">
                <div className="mod-main">
                    <div className="mod-center mod-setup so-setup">
                        <h1>{tournament?.name ?? roomState.name ?? "Festivus"}</h1>
                        <p className="hint">
                            {now?.kind === "text"
                                ? `${now.round} is on now here. Its file isn't in yet: add it below.`
                                : "Nothing to read here yet. Add your packet, or read one another room shared."}
                        </p>
                        <FestivusPackets
                            code={code}
                            client={client}
                            roomState={roomState}
                            packets={sessionPackets}
                            currentId={null}
                            played={new Set()}
                            busy={saving}
                            onRead={(id) => {
                                setSaving(true);
                                void client
                                    .massinger({ action: "shootout_current", packet: id })
                                    .then(() => onDone())
                                    .finally(() => setSaving(false));
                            }}
                        />
                    </div>
                </div>
                <div className="mod-side">
                    <BuzzPanel client={client} state={roomState} />
                </div>
            </div>
        );
    }

    const link = `${location.origin}/${code}`;
    const withdrawLabel = WITHDRAW_CHOICES.find((c) => c.value === withdraw)?.label ?? withdraw;
    return (
        <div className="mod-shell">
            <div className="mod-main">
                <div className="mod-center mod-setup so-setup">
                    <h1>{tournament?.name ?? "Shootout"}</h1>
                    <p className="hint">Packets and rules come from the tournament.</p>
                    <dl className="so-fixed">
                        <dt>Scoring</dt>
                        <dd>
                            {schemeLabel(scheme)}
                            {bonuses ? " · with bonuses" : ""}
                        </dd>
                        <dt>Withdrawing a buzz</dt>
                        <dd>
                            {withdrawLabel}
                            {withdraw === "rationed" ? ` (wait ${cooldown} questions)` : ""}
                        </dd>
                        <dt>Score</dt>
                        <dd>{settings?.shootoutCarry ? "Carries across packets" : "Starts again each packet"}</dd>
                        {tournament?.format?.notes && (
                            <>
                                <dt>Notes for the players</dt>
                                <dd className="so-notes">{tournament.format.notes}</dd>
                            </>
                        )}
                    </dl>

                    <label>Packets</label>
                    {packets == null ? (
                        <p className="hint">Loading the tournament&apos;s packets…</p>
                    ) : packets.length === 0 ? (
                        <p className="hint">
                            No packets yet. Upload and release them on the director&apos;s Packets tab, then refresh.
                        </p>
                    ) : (
                        <ol className="so-packets">
                            {packets.map((p, i) => (
                                <li key={p.id} className="so-packet saved">
                                    <span className="so-packet-num">{i + 1}.</span>
                                    <span className="so-packet-name">{p.name}</span>
                                    <span className="so-packet-info">
                                        {`${p.tossups} tossups${p.bonuses ? ` · ${p.bonuses} bonuses` : ""}`}
                                    </span>
                                </li>
                            ))}
                        </ol>
                    )}

                    <label>Invite link</label>
                    <div className="so-link">
                        <code>{link}</code>
                        <button
                            onClick={async () => {
                                try {
                                    await navigator.clipboard.writeText(link);
                                } catch {
                                    /* clipboard may be blocked */
                                }
                                setCopied(true);
                                setTimeout(() => setCopied(false), 1200);
                            }}
                        >
                            {copied ? "Copied!" : "Copy"}
                        </button>
                    </div>

                    <div className="so-actions">
                        <button
                            className="primary"
                            disabled={saving || !packets || packets.length === 0}
                            onClick={() => void save()}
                        >
                            {saving ? "Opening…" : onCancel ? "Use these packets" : "Open the room →"}
                        </button>
                        <button onClick={() => void load()} disabled={saving}>
                            Refresh packets
                        </button>
                        {onCancel && <button onClick={onCancel}>Cancel</button>}
                    </div>
                    {msg && <p className="msg">{msg}</p>}
                </div>
            </div>
            <div className="mod-side">
                <BuzzPanel client={client} state={roomState} />
            </div>
        </div>
    );
}

// A festivus day's packets, for one room's moderator: the room's own (read
// any of them), its own file brought in (the author is often the one reading),
// and the shelf, where moderators share a packet for any other room to read.
function FestivusPackets(props: {
    code: string;
    client: KlaxonClient;
    roomState: IPublicRoomState | undefined;
    packets: IShootoutSession["packets"];
    currentId: string | null;
    played: Set<string>;
    busy: boolean;
    onRead: (id: string) => void;
    onClose?: () => void;
}): JSX.Element {
    const { code, client, roomState, packets, currentId, played, busy, onRead, onClose } = props;
    const shelf = roomState?.festivus?.shelf ?? [];
    const sharedHere = (round: string): boolean => shelf.some((x) => x.round === round && x.room === code);
    const others = shelf.filter((x) => !x.here);
    // The packet on now here, when the day names it but its file hasn't come:
    // a file brought in takes that name, so every room scheduled for it gets it.
    const now = roomState?.festivus?.now;
    const waiting = now && now.kind === "text" && !packets.some((p) => p.name === now.round) ? now.round : "";
    const [name, setName] = React.useState("");
    const [share, setShare] = React.useState(true);
    const [msg, setMsg] = React.useState("");
    const [working, setWorking] = React.useState("");
    // The packet to open once the room's list has it (the server adds it).
    const [pending, setPending] = React.useState<string | null>(null);
    React.useEffect(() => {
        if (pending && packets.some((p) => p.id === pending)) {
            setPending(null);
            onRead(pending);
            onClose?.();
        }
    }, [pending, packets, onRead, onClose]);

    const toggleShare = async (round: string, on: boolean): Promise<void> => {
        setMsg("");
        const r = await KlaxonApi.festivusShare(code, client.token, round, on).catch((e: Error) => ({ error: e.message }));
        if (r.error) setMsg(`Couldn't change it: ${r.error}`);
    };
    const take = async (round: string): Promise<void> => {
        setWorking(round);
        setMsg("");
        try {
            const r = await KlaxonApi.festivusTake(code, client.token, round);
            if (r.error || !r.id) throw new Error(r.error || "not shared");
            setPending(r.id);
        } catch (e) {
            setMsg(`Couldn't get ${round}: ${(e as Error).message}`);
        } finally {
            setWorking("");
        }
    };
    const onFiles = async (files: File[]): Promise<void> => {
        const file = files[0];
        if (!file) return;
        const round = (name.trim() || waiting || fileStem(file)).replace(/\s+/g, " ").slice(0, 60);
        setWorking("file");
        setMsg("Reading…");
        try {
            const { packet } = await readPacketFile(file, (text) => setMsg(text));
            setMsg("Saving…");
            const saved = await KlaxonApi.savePacket(code, client.token, round, packet, file.name);
            const named = saved.festivusRound ?? saved.round;
            if (share) {
                const r = await KlaxonApi.festivusShare(code, client.token, named, true).catch((e: Error) => ({ error: e.message }));
                if (r.error) throw new Error(`Saved, but not shared: ${r.error}`);
            }
            setMsg("");
            setPending(packetIdForRound(named));
        } catch (e) {
            setMsg((e as Error).message);
        } finally {
            setWorking("");
        }
    };

    return (
        <div className="mod-prev fv-packets" role="dialog" aria-label="Packets">
            <h3>This room&apos;s packets</h3>
            {packets.length === 0 ? (
                <p className="hint">None with a file yet.</p>
            ) : (
                <ul>
                    {packets.map((p) => (
                        <li key={p.id}>
                            <span className="mod-prev-label">
                                {p.name}
                                {p.id === currentId ? " · reading now" : played.has(p.id) ? " · read" : ""}
                            </span>
                            <span className="mod-prev-when">{`${p.tossups} tossups`}</span>
                            <button
                                onClick={() => void toggleShare(p.name, !sharedHere(p.name))}
                                title={sharedHere(p.name) ? "Take it off the shelf" : "Let other rooms read it"}
                            >
                                {sharedHere(p.name) ? "Stop sharing" : "Share"}
                            </button>
                            {p.id !== currentId && (
                                <button
                                    disabled={busy}
                                    onClick={() => {
                                        onRead(p.id);
                                        onClose?.();
                                    }}
                                >
                                    Read
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}

            <h3>Shared by other rooms</h3>
            {others.length === 0 ? (
                <p className="hint">Nothing yet.</p>
            ) : (
                <ul>
                    {others.map((x) => (
                        <li key={x.round}>
                            <span className="mod-prev-label">{x.round}</span>
                            <span className="mod-prev-when">{`from ${x.roomName || x.room}`}</span>
                            <button disabled={busy || working !== ""} onClick={() => void take(x.round)}>
                                {working === x.round ? "Getting it…" : "Read here"}
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            <h3>Your own packet</h3>
            <label className="fv-own-name">
                Name{" "}
                <input
                    type="text"
                    maxLength={60}
                    value={name}
                    placeholder={waiting || "From the file name"}
                    onChange={(e) => setName(e.target.value)}
                />
            </label>
            <label className="fv-own-share">
                <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} /> Share it with
                the other rooms
            </label>
            <PacketDrop
                onFiles={(f) => void onFiles(f)}
                disabled={working !== ""}
                title={working === "file" ? "Reading…" : "Drop your packet here"}
                hint="PDF, Word (.docx) or packet JSON"
            />
            {msg && <p className="pk-error so-status">{msg}</p>}
            {onClose && (
                <div className="mod-np-actions">
                    <button onClick={onClose}>Close</button>
                </div>
            )}
        </div>
    );
}

function ShootoutReading(props: {
    code: string;
    client: KlaxonClient;
    roomState: IPublicRoomState | undefined;
    onEditSession: () => void;
}): JSX.Element {
    const { code, client, roomState, onEditSession } = props;
    const session = roomState?.shootout?.session ?? null;
    // A shootout tournament's evening carries the score from packet to packet;
    // a shootout in a room is one game per packet, and the room starts fresh
    // for each (see Next game).
    const carry = roomState?.settings.shootoutCarry === true;
    const clearRoom = !carry && !roomState?.tournamentCode;
    const autoAdd = roomState?.settings.shootoutAutoAdd !== false;
    const onBuzzJudged = useJudgedHandler(client, roomState);
    const buzzedInPlayer = useBuzzedInPlayer(roomState);
    const hostBuzzer = useHostBuzzer(client, roomState);
    // Which packet the game on screen is. Every score the server files is filed
    // under this, so moving between packets can't put one packet's score on
    // another (nor lose it).
    const gamePacket = React.useRef<string | null>(session?.current ?? null);
    const syncGame = useGameSync(client, () => gamePacket.current);
    const shared = useSharedGame(client, "lite");
    const competitors = useShootoutPresence(roomState);

    const [gameLoaded, setGameLoaded] = React.useState<boolean | undefined>(undefined);
    const [hostGame, setHostGame] = React.useState<IHostNewGame | undefined>(undefined);
    const [busy, setBusy] = React.useState("");
    const [msg, setMsg] = React.useState("");
    // Loading a packet that was already read remounts MODAQ, so it picks up the
    // game filed for it rather than starting a new one; while that is staged it
    // comes off screen (see MODAQ_PERSIST_SETTLE_MS).
    const [gameKey, setGameKey] = React.useState(0);
    const [staging, setStaging] = React.useState(false);
    // Whether the packet on screen marks superpowers (see hasSuperpowers).
    const [superPacket, setSuperPacket] = React.useState(false);
    // The packets that have a game filed against them, so the picker can say
    // which have been read.
    const [played, setPlayed] = React.useState<Set<string>>(new Set());
    // How far the game on screen has got.
    const lastGame = React.useRef<
        | {
              args: Parameters<ReturnType<typeof useGameSync>>;
              inProgress: boolean;
              question?: number;
          }
        | undefined
    >(undefined);
    const [progress, setProgress] = React.useState<{ question: number; inProgress: boolean } | undefined>(undefined);

    const refreshPlayed = React.useCallback(async (): Promise<void> => {
        try {
            const { games } = await KlaxonApi.listGames(code, client.token);
            setPlayed(new Set(games.map((g) => g.id)));
        } catch {
            /* the picker just won't mark them */
        }
    }, [code, client]);
    React.useEffect(() => {
        refreshPlayed();
    }, [refreshPlayed]);

    const index = session?.currentIndex ?? -1;
    const packets = session?.packets ?? [];
    const next = packets[index + 1];
    // A packet can have its own scoring (a festivus day, where packets differ).
    const scheme = packets[index]?.scheme ?? session?.scoring.scheme ?? "15/10/-5";
    const withBonuses = session?.scoring.bonuses === true;
    const festivus = roomState?.festivus != undefined;
    // The format follows the packet on screen, so a 23-question round is read as
    // 23 questions.
    const currentTossups = packets[index]?.tossups ?? 0;
    const format = React.useMemo(() => shootoutGameFormat({ scheme, bonuses: withBonuses }, currentTossups), [
        scheme,
        withBonuses,
        currentTossups,
    ]);

    // Go to a packet: the one that was on screen is filed under its own packet
    // (so the leaderboard keeps its score and it can be reopened), and then
    // either the game already read for this packet comes back — to fix a score,
    // or read the rest of it — or a new game starts on it.
    const startPacket = React.useCallback(
        // `force` is the page opening with no game at all: the session may
        // already name this packet, and it still has to be loaded.
        async (i: number, force = false): Promise<void> => {
            const p = packets[i];
            if (!p || (p.id === gamePacket.current && !force)) return;
            setBusy(`Loading ${p.name}…`);
            setMsg("");
            try {
                const leaving = gamePacket.current;
                if (gameLoaded && leaving) {
                    // The server banks what this packet finished with when it
                    // hears the room has moved on, so make sure it has the last
                    // scoring change first.
                    if (lastGame.current) {
                        syncGame(...lastGame.current.args);
                    }
                    await saveLast(true);
                    // Filed under the packet's own id, so reopening it finds it.
                    await client.archiveGame(leaving);
                }
                const done = await KlaxonApi.getGame(code, client.token, p.id).catch(() => null);
                await client.massinger({ action: "shootout_current", packet: p.id });
                gamePacket.current = p.id;
                lastGame.current = undefined;
                setProgress(undefined);
                // Does this packet mark superpowers? Asked on its own and never
                // fatal: a packet that won't load here (a game being put back
                // doesn't need one) means no warning, not a failure to read.
                void KlaxonApi.getPacket<IPacket>(code, client.token, p.source ?? p.id)
                    .then((pk) => setSuperPacket(hasSuperpowers(pk)))
                    .catch(() => setSuperPacket(false));
                if (done?.game?.json) {
                    // Read before: put that game back, rather than wiping it.
                    setStaging(true);
                    await wait(MODAQ_PERSIST_SETTLE_MS);
                    await stagePreviousGame(client, p.id, () => `klaxon-lite-${code}`);
                    setHostGame(undefined);
                    setGameKey((k) => k + 1);
                    setStaging(false);
                } else {
                    const packet = await KlaxonApi.getPacket<IPacket>(code, client.token, p.source ?? p.id);
                    // Whoever is here now; anyone who arrives later is added as they do.
                    setHostGame({
                        packet,
                        packetName: p.name,
                        teams: competitors.filter((c) => c.present),
                        gameFormat: format,
                    });
                }
                refreshPlayed();
            } catch (e) {
                setMsg(`Couldn't load ${p.name}: ${(e as Error).message}`);
            } finally {
                setBusy("");
            }
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [packets, code, client, gameLoaded, competitors, format, syncGame, refreshPlayed]
    );

    // A fresh room: the first packet (or the one the session says is next)
    // goes straight in. The reader just reads.
    const autoStarted = React.useRef(false);
    React.useEffect(() => {
        if (gameLoaded === false && !autoStarted.current && packets.length > 0) {
            autoStarted.current = true;
            startPacket(Math.max(index, 0), /* force */ true);
        }
    }, [gameLoaded, packets.length, index, startPacket]);

    // The latest state of the game, kept as the packet's game on the server:
    // that's what the export at the end is built from.
    // `final`: the moderator is leaving this game (next packet, another packet),
    // which is what files it as finished; otherwise it goes up still in progress.
    async function saveLast(final = false): Promise<void> {
        const g = lastGame.current;
        const id = gamePacket.current;
        if (!g || !id) return;
        try {
            await client.saveGame(id, g.args[0], !final, g.question);
        } catch {
            /* the live sync has saved all but the last change */
        }
    }

    // Read through a ref: the session is a new object on every room broadcast,
    // and a callback that changed with it would have MODAQ re-subscribe — and
    // drop its pending (debounced) update — every time anyone so much as buzzed.
    const packetsRef = React.useRef(packets);
    packetsRef.current = packets;
    const formatRef = React.useRef(format);
    formatRef.current = format;
    const onGameUpdate = React.useCallback(
        (
            qbj: IMatch,
            inProgress?: boolean,
            currentQuestion?: number,
            hasBonuses?: boolean,
            protests?: IGameUpdateProtest[],
            categories?: string[],
            answers?: string[],
            questions?: string[],
            lastUpdate?: number,
            regulationTossups?: number,
            missedPowers?: IGameUpdateMissedPower[],
            tossupValues?: number[]
        ) => {
            const id = gamePacket.current;
            const p = packetsRef.current.find((x) => x.id === id);
            // A late (debounced) update from the packet just left mustn't land on
            // this one — not on the room's scoresheet either, which is what the
            // leaderboard and the banked score are read from.
            if (!id || (p && qbj.packets && qbj.packets !== p.name)) return;
            syncGame(
                qbj,
                inProgress,
                currentQuestion,
                hasBonuses,
                protests,
                categories,
                answers,
                questions,
                lastUpdate,
                {
                    round: id,
                    // Live: always in progress. Only the moderator's save finalizes.
                    inProgress: true,
                    // MODAQ's view: the last question it will read (regulation over, no tie).
                    atEnd: inProgress === false,
                    regulation: regulationTossups ?? formatRef.current?.regulationTossupCount,
                },
                regulationTossups ?? formatRef.current?.regulationTossupCount,
                missedPowers,
                tossupValues
            );
            lastGame.current = {
                args: [qbj, inProgress, currentQuestion, hasBonuses, protests, categories, answers, questions],
                inProgress: inProgress === true,
                question: currentQuestion,
            };
            setProgress({ question: currentQuestion ?? 0, inProgress: inProgress === true });
        },
        [syncGame, code, client]
    );

    // Set while the reader is choosing who stays for the next game (a room shootout).
    const [askKeep, setAskKeep] = React.useState<((answer: boolean | null) => void) | null>(null);
    // A festivus room's packets panel (its own, the shelf, a file of its own).
    const [showPackets, setShowPackets] = React.useState(false);
    const readPacketId = React.useCallback(
        (id: string) => {
            const at = packetsRef.current.findIndex((p) => p.id === id);
            if (at >= 0) void startPacket(at);
        },
        [startPacket]
    );
    const closePackets = React.useCallback(() => setShowPackets(false), []);
    const goNext = async (): Promise<void> => {
        if (!next) {
            if (festivus) setShowPackets(true);
            else onEditSession();
            return;
        }
        const current = packets[index];
        if (carry) {
            if (
                current &&
                progress?.inProgress &&
                !window.confirm(
                    `${current.name} isn't finished (question ${progress.question} of ${current.tossups}). Start ${next.name} anyway?`
                )
            ) {
                return;
            }
            startPacket(index + 1);
            return;
        }
        // Each packet is its own game: its stats go to the reader, the scores
        // start again, and (in a room) everyone is taken out to rejoin.
        const qbj = lastGame.current?.args[0];
        const playedNow = hasPlayed(qbj);
        // In a room the reader also says who stays (see NextPacketPanel).
        let keepPlayers = false;
        if (clearRoom) {
            const keep = await new Promise<boolean | null>((resolve) =>
                setAskKeep(() => (answer: boolean | null) => {
                    setAskKeep(null);
                    resolve(answer);
                })
            );
            if (keep === null) {
                return;
            }
            keepPlayers = keep;
        } else if (
            !window.confirm(
                `Start the next game on ${next.name}?\n\n` +
                    (playedNow ? "This game's stats are saved. " : "") +
                    "Scores reset to zero."
            )
        ) {
            return;
        }
        setBusy("Starting the next game…");
        try {
            if (playedNow && qbj) {
                downloadGameStats(code, qbj, roomState?.gameNumber ?? index + 1);
            }
            if (lastGame.current) {
                syncGame(...lastGame.current.args);
            }
            await saveLast(true);
            const leaving = gamePacket.current;
            if (leaving) {
                await client.archiveGame(leaving);
            }
            // Nothing more from the game just left reaches the room.
            gamePacket.current = null;
            lastGame.current = undefined;
            if (clearRoom) {
                await client.massinger({ action: "next_game", keepPlayers });
                await startPacket(index + 1, true);
            } else {
                await startPacket(index + 1, true);
                await client.massinger({ action: "shootout_reset" });
            }
        } finally {
            setBusy("");
        }
    };
    // MODAQ's New game command does the same, through a callback that never changes.
    const goNextRef = React.useRef(goNext);
    goNextRef.current = goNext;
    const onNewGameRequested = React.useCallback(() => void goNextRef.current(), []);

    const exportAll = async (): Promise<void> => {
        setBusy("Preparing the export…");
        await saveLast();
        setBusy("");
        const a = document.createElement("a");
        a.href = KlaxonApi.shootoutExportUrl(code, client.token);
        a.download = "";
        document.body.appendChild(a);
        a.click();
        a.remove();
    };

    const current = packets[index];
    const previous = index > 0 ? packets[index - 1] : undefined;
    const superMismatch = superPacket && !schemeHasSuperpowers(scheme);
    const withSuperpower = `20/15/10/${readScheme(scheme).neg}`;

    // Change the scoring without stopping the game. A format is a property of
    // the game, not of the packet load, so MODAQ takes the new one and the
    // questions are re-read against it from here on — which is the whole point
    // of being able to fix it in the middle of a match.
    const setScheme = async (next: string): Promise<void> => {
        if (!session) return;
        setBusy("scheme");
        try {
            // A festivus day scores packet by packet: the change is the packet on screen's.
            const changed =
                festivus && index >= 0
                    ? { ...session, packets: session.packets.map((p, i) => (i === index ? { ...p, scheme: next } : p)) }
                    : { ...session, scoring: { ...session.scoring, scheme: next } };
            await client.massinger({ action: "shootout_session", session: changed });
        } finally {
            setBusy("");
        }
    };
    const label = session
        ? `${session.name}${current ? ` · Packet ${index + 1} of ${packets.length}: ${current.name}` : ""}`
        : `Room ${code}`;
    const here = competitors.filter((c) => c.present).length;
    const scorecard = useScorecard(code, client.token, `s${roomState?.gameNumber ?? 1}-p${index}`, null);

    return (
        <div className="mod-shell">
            <div className="mod-main">
                <RoomToolbar code={code} label={label}>
                    {scorecard.button}
                    {carry && previous && (
                        <button
                            onClick={() => startPacket(index - 1)}
                            disabled={busy !== "" || gameLoaded === undefined}
                            title={`Back to ${previous.name} and its game`}
                        >
                            ← {previous.name}
                        </button>
                    )}
                    {carry && packets.length > 1 && (
                        <select
                            className="so-jump"
                            aria-label="Go to a packet"
                            title="Read packets come back as they were."
                            value={session?.current ?? ""}
                            disabled={busy !== "" || gameLoaded === undefined}
                            onChange={(e) => {
                                const at = packets.findIndex((p) => p.id === e.target.value);
                                if (at >= 0) startPacket(at);
                            }}
                        >
                            {packets.map((p, i) => (
                                <option key={p.id} value={p.id}>
                                    {`${i + 1}. ${p.name}${played.has(p.id) ? " ✓ read" : ""}`}
                                </option>
                            ))}
                        </select>
                    )}
                    <button
                        className="primary"
                        onClick={() => void goNext()}
                        disabled={busy !== "" || gameLoaded === undefined || askKeep !== null}
                    >
                        {next
                            ? carry
                                ? `Next packet: ${next.name} →`
                                : `Next game: ${next.name} →`
                            : "Add more packets"}
                    </button>
                    <button
                        onClick={exportAll}
                        disabled={busy !== "" || index < 0}
                        title="Every packet and game this session, for quizbowlbuzzpoints.com"
                    >
                        Export all rounds for buzzpoints ⤓
                    </button>
                    {(!roomState?.tournamentCode || festivus) && (
                        <SchemePicker
                            className="so-jump"
                            title={festivus ? "This packet's points. Changes apply to the game on screen." : "Changes apply to the game on screen."}
                            value={scheme ?? DEFAULT_SCHEME}
                            disabled={busy !== "" || session == undefined}
                            onChange={(next) => void setScheme(next)}
                        />
                    )}
                    <button
                        onClick={festivus ? () => setShowPackets((v) => !v) : onEditSession}
                        disabled={busy !== ""}
                        title={festivus ? "This room's packets, packets other rooms shared, or your own" : undefined}
                    >
                        {roomState?.tournamentCode ? "Packets" : "Edit session"}
                    </button>
                    {/* The end of the evening, next to the export because that
                        is the order it happens in: save the games, then send
                        the room home. */}
                    {!roomState?.tournamentCode && (
                        <button
                            onClick={() => {
                                if (
                                    window.confirm(
                                        "End the game for everyone? Players are sent home and the room closes. The scoresheet, chat and log stay. You can reopen it from the buzzer panel."
                                    )
                                ) {
                                    client.massinger({ action: "end_game", end: true });
                                }
                            }}
                            disabled={busy !== "" || roomState?.ended != undefined}
                            title="Send the players home and close the room"
                        >
                            {roomState?.ended != undefined ? "Game ended" : "End the game"}
                        </button>
                    )}
                </RoomToolbar>
                {scorecard.panel}
                {festivus && showPackets && (
                    <FestivusPackets
                        code={code}
                        client={client}
                        roomState={roomState}
                        packets={packets}
                        currentId={session?.current ?? null}
                        played={played}
                        busy={busy !== ""}
                        onRead={readPacketId}
                        onClose={closePackets}
                    />
                )}
                {askKeep && (
                    <NextPacketPanel
                        played={hasPlayed(lastGame.current?.args[0])}
                        offerEvening={false}
                        eveningOn={false}
                        busy={busy !== ""}
                        onCancel={() => askKeep(null)}
                        onGo={(keep) => askKeep(keep)}
                    />
                )}
                {superMismatch && (
                    <div className="mod-warn" role="alert">
                        <strong>This packet has superpowers {SUPERPOWER_MARKER}.</strong> {scheme} scores them as
                        powers.
                        <button onClick={() => void setScheme(withSuperpower)} disabled={busy !== ""}>
                            Use {schemeLabel(withSuperpower).replace(/ \(.*/, "")}
                        </button>
                    </div>
                )}
                <DirectorMessages client={client} />
                {(busy || msg) && <p className={msg ? "pk-error so-status" : "so-status"}>{msg || busy}</p>}
                {/* Not once the game is over: everyone was sent home, so an
                    empty room is the point, not a link to go and send. */}
                {gameLoaded && here === 0 && roomState?.ended == undefined && (
                    <p className="so-status">Nobody has joined yet. Send the player link.</p>
                )}
                {!staging && (
                    <KlaxonModaq
                        room={{ client, state: roomState }}
                        key={gameKey}
                        applyStylingToRoot={false}
                        buildVersion={__BUILD_VERSION__}
                        persistState={true}
                        storeName={`klaxon-lite-${code}`}
                        onGameUpdate={onGameUpdate}
                        onBuzzJudged={onBuzzJudged}
                        buzzedInPlayer={buzzedInPlayer}
                        buzzQueueCount={hostBuzzer.count}
                        onWithdrawBuzz={hostBuzzer.withdraw}
                        // Passed as well as being set at game start, so changing
                        // the scoring mid-match reaches the game on screen
                        // rather than only the next packet.
                        gameFormat={format}
                        onPersistedState={shared.onPersistedState}
                        remoteState={shared.remoteState}
                        hostNewGame={hostGame}
                        onNewGameRequested={onNewGameRequested}
                        hostSettings={LITE_HOST_SETTINGS}
                        onGameLoadedChange={setGameLoaded}
                        // Off, the game keeps the competitors it started the packet with.
                        liveTeams={autoAdd ? competitors : undefined}
                        roundTimingKey={scorecard.key}
                        onRoundScorecardChange={scorecard.onChange}
                    />
                )}
            </div>
            <div className="mod-side">
                <BuzzPanel client={client} state={roomState} />
            </div>
        </div>
    );
}

// Login / register + request-access gate. Default mode gates packet reads for
// tournaments that require approved reader accounts (auto-passes when the
// tournament doesn't). `strict` gates account-based MODERATION — joining a
// room without its reader link — which always needs an actual approved
// membership, regardless of the tournament's reader-account setting.
function AccountGate(props: { tcode: string; onApproved: () => void; strict?: boolean }): JSX.Element {
    const { tcode, onApproved, strict } = props;
    const [checking, setChecking] = React.useState(true);
    const [loggedIn, setLoggedIn] = React.useState(false);
    const [status, setStatus] = React.useState<string | null>(null);
    const [mode, setMode] = React.useState<"login" | "register">("login");
    const [username, setUsername] = React.useState("");
    const [password, setPassword] = React.useState("");
    const [msg, setMsg] = React.useState("");

    const refresh = React.useCallback(async () => {
        setChecking(true);
        let isIn = false;
        if (sessionToken()) {
            try {
                await KlaxonApi.me();
                isIn = true;
            } catch (e) {
                // Only a session the server says is gone; not a network blip
                // (a deploy restarts the server).
                if ((e as Error).message === "not_logged_in") {
                    localStorage.removeItem("bz_sessionToken");
                }
            }
        }
        setLoggedIn(isIn);
        if (isIn) {
            try {
                const a = await KlaxonApi.getAccess(tcode);
                const effective = strict ? a.memberStatus ?? null : a.status;
                setStatus(effective);
                if (effective === "approved") {
                    onApproved();
                    return;
                }
            } catch {
                /* ignore */
            }
        }
        setChecking(false);
    }, [tcode, onApproved, strict]);

    React.useEffect(() => {
        refresh();
    }, [refresh]);

    const submit = async (): Promise<void> => {
        setMsg("");
        try {
            if (mode === "register") await KlaxonApi.register(username.trim(), password);
            else await KlaxonApi.login(username.trim(), password);
            setPassword("");
            await refresh();
        } catch (e) {
            setMsg(
                (e as Error).message === "username_taken"
                    ? "That username is taken."
                    : (e as Error).message === "bad_credentials"
                    ? "Wrong username or password."
                    : (e as Error).message === "bad_password"
                    ? "Password must be at least 6 characters."
                    : (e as Error).message === "bad_username"
                    ? "Username must be 3–30 letters/numbers."
                    : (e as Error).message === "too_many_attempts"
                    ? "Too many wrong passwords. Try again in 15 minutes."
                    : (e as Error).message === "too_many_accounts"
                    ? "Too many new accounts from here. Try again in an hour."
                    : "Could not sign in: " + (e as Error).message
            );
        }
    };

    const request = async (): Promise<void> => {
        setMsg("");
        try {
            const r = await KlaxonApi.requestAccess(tcode);
            setStatus(r.status);
        } catch (e) {
            setMsg("Could not request access: " + (e as Error).message);
        }
    };

    const logout = (): void => {
        localStorage.removeItem("bz_sessionToken");
        setLoggedIn(false);
        setStatus(null);
    };

    if (checking) {
        return (
            <div className="mod-center">
                <p>Checking access…</p>
            </div>
        );
    }

    if (!loggedIn) {
        return (
            <div className="mod-center mod-setup">
                <h1>Reader sign-in</h1>
                <p className="hint">This tournament needs an approved reader account.</p>
                <div className="acct-mode" role="group" aria-label="Sign in or create an account">
                    <button onClick={() => setMode("login")} aria-pressed={mode === "login"}>
                        Log in
                    </button>
                    <button onClick={() => setMode("register")} aria-pressed={mode === "register"}>
                        Create account
                    </button>
                </div>
                <label htmlFor="acct-user">Username</label>
                <input id="acct-user" type="text" value={username} onChange={(e) => setUsername(e.target.value)} />
                <label htmlFor="acct-pass">Password</label>
                <input
                    id="acct-pass"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === "Enter") submit();
                    }}
                />
                <div>
                    <button className="primary" onClick={submit}>
                        {mode === "register" ? "Create account" : "Log in"}
                    </button>
                </div>
                <p className="msg">{msg}</p>
            </div>
        );
    }

    return (
        <div className="mod-center mod-setup">
            <h1>Reader access</h1>
            {status === "pending" && (
                <>
                    <p>
                        Your request is <strong>pending</strong> the director&apos;s approval.
                    </p>
                    <div>
                        <button className="primary" onClick={refresh}>
                            Check again
                        </button>
                    </div>
                </>
            )}
            {status === "denied" && <p className="msg">The director denied your request.</p>}
            {status == null && (
                <>
                    <p>Request access to read this tournament&apos;s packets.</p>
                    <div>
                        <button className="primary" onClick={request}>
                            Request access
                        </button>
                    </div>
                </>
            )}
            <p className="msg">{msg}</p>
            <p className="hint">
                <a
                    href="#"
                    onClick={(e) => {
                        e.preventDefault();
                        logout();
                    }}
                >
                    Sign out
                </a>
            </p>
        </div>
    );
}

function renderApp(): void {
    pruneOldRoundTimings();
    const element = document.getElementById("root");
    if (element) {
        ReactDOM.render(<Moderator />, element);
    }
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", renderApp, { once: true });
} else {
    renderApp();
}
