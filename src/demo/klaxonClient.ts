// Klaxon integration glue for the MODAQ moderator page. This talks to the
// Klaxon server that hosts this bundle: the realtime buzzer over Socket.IO, and
// the MODAQ-artifact REST endpoints (roster, round packets, exported QBJ,
// errata). It is intentionally framework-free so moderator.tsx can wrap it in
// React state.

import { ITiebreakerItem } from "../contexts/TiebreakerContext";

// Socket.IO client is loaded globally by moderator.html (served by Klaxon).
declare const io: (opts?: unknown) => KlaxonSocket;

interface KlaxonSocket {
    on(event: string, cb: (...args: unknown[]) => void): void;
    emit(event: string, ...args: unknown[]): void;
    connected?: boolean;
}

export interface IBuzzQueueEntry {
    playerId: string;
    name: string;
    marginMs: number;
}

export interface IRoomMember {
    id: string;
    name: string;
    role: string;
    team: string | null;
    connected: boolean;
    // The MODAQ player this buzzer is linked to (set from the game's teams, or
    // by the reader), and that player's team. What buzzes are reported as.
    rosterTeam?: string | null;
    rosterPlayer?: string | null;
    displayName?: string;
    // A team the moderator put this buzzer on, the team it counts as being on
    // (roster link > moderator's call > what they typed), and whether they're
    // their team's captain for the pick/ban.
    assignedTeam?: string | null;
    effectiveTeam?: string | null;
    // Here for a later game: their team isn't in the one being read, so their
    // buzzer is off until a New Game brings it in (Klaxon decides).
    waiting?: boolean;
    nextTeam?: string | null;
    // Where they stand in the game being read, in a tournament room: only
    // "playing" (in MODAQ's lineup) has a live buzzer. "joining" is on a
    // playing team and not in the lineup yet (the moderator page puts them in,
    // from tossup `enterFrom`), "out" was sat out by the moderator, "unplaced"
    // has no team in the game. Null where Klaxon doesn't hold buzzers to the
    // lineup (other rooms, before a game, while the next one is set up).
    seat?: "playing" | "joining" | "out" | "unplaced" | null;
    enterFrom?: number | null;
    // How many browsers they are connected on (one player, one buzzer).
    devices?: number;
    // A team the player asked to move to from their page, from the next packet.
    pendingTeam?: string | null;
    isCaptain?: boolean;
    // role "pending": asked to join a tournament room off its roster, waiting
    // for the moderator (see JoinRequests in BuzzPanel). Since when.
    requestedAt?: number | null;
    // Says it is a player who is already here (`id`), on another device. Two people must never share a name, so the
    // moderator (or that player) has to confirm it.
    sameAs?: { id: string; name: string };
}

export interface IRoomSettings {
    // A shootout carries its score from packet to packet (a shootout tournament);
    // otherwise each packet is its own game.
    shootoutCarry?: boolean;
    // Players joining mid-packet are added to the game (default on).
    shootoutAutoAdd?: boolean;
    queueMode?: boolean;
    allowWithdraw?: boolean;
    autoClear?: boolean;
    requireTeam?: boolean;
    playerAlerts?: boolean;
    modaqMode?: boolean;
    modaqLite?: boolean;
    shootout?: boolean;
    typedAnswers?: boolean;
    lockedAnswers?: boolean;
    // Questions a free withdrawal costs before the next is free (0 = always free).
    withdrawCooldown?: number;
    // A practice evening: players see running totals across the room's packets.
    eveningTotals?: boolean;
}

// Tonight's totals across the room's packets, per player (server eveningSummary).
export interface IEveningSummary {
    games: { n: number; live: boolean; teams: { name: string; score: number }[] }[];
    players: {
        name: string;
        teams: string[];
        games: number;
        points: number;
        powers: number;
        tens: number;
        negs: number;
    }[];
}

// One subcategory on a MASSINGER pick/ban board. `indexes` are 0-based tossup
// indexes into the round's packet; a ban removes the LAST remaining index (so
// a two-question subcategory keeps its earlier question until banned again).
// "random": nobody picks; the server draws random bans, with no protects.
export type MassingerControl = "moderator" | "captain" | "anyone" | "random";

export interface IMassingerSubcat {
    label: string;
    indexes: number[];
    protectedBy: number | null; // team index, or null
    banned: number; // how many of `indexes` are banned (from the end)
}

export interface IMassingerState {
    round: string;
    status: "active" | "done";
    teams: [string, string];
    turn: number; // team index currently picking (moderator-controlled)
    timerSec: number;
    target: number; // tossups that must remain (20 in MASSINGER)
    // Who may make a pick: the moderator alone, each team's captain, or anyone
    // the room knows to be on the team.
    control: MassingerControl;
    // Most bans / protects each team may make (absent on older boards: no limit).
    limits?: { ban?: number; protect?: number };
    // The fixed pick order (team index, kind); the pick due is schedule[actions.length].
    schedule?: { team: number; type: "ban" | "protect" }[];
    // The server flipped a coin for who picks first (teams[0] won it).
    coinFlip?: boolean;
    turnStartedAt?: number;
    // Players can't pick before this (server ms): the same team picks again.
    pauseUntil?: number | null;
    deadline: number | null; // server ms; null = no timer / done
    subcats: IMassingerSubcat[];
    // `by` records who made the pick: a player's name, "moderator", or
    // "timeout" when the clock ran out and the server banned at random.
    actions: { type: "protect" | "ban"; label: string; team: number; at: number; by?: string }[];
}

export interface IPublicRoomState {
    code: string;
    name: string;
    tournamentCode: string | null;
    // A Klaxon festivus day's room (what's on in it, and the shelf of packets
    // other moderators shared); absent everywhere else.
    festivus?: {
        now: { round: string; kind: string } | null;
        shelf?: { round: string; room: string; roomName?: string; here: boolean }[];
    } | null;
    phase: "open" | "locked";
    cycleNo: number;
    // Which game of the room this is (Next game counts up); 1 when never moved on.
    gameNumber?: number;
    settings: IRoomSettings;
    // Server time of the buzz still waiting on the moderator (null when clear).
    lastBuzzAt?: number | null;
    // MASSINGER pick/ban board (null outside the pick/ban phase).
    massinger?: IMassingerState | null;
    scoresheet?: unknown;
    evening?: IEveningSummary | null;
    // The room's buzzer roster: the teams playing here and their players (set
    // from the MODAQ game's teams), which is what buzzers are linked to.
    roster?: { name?: string; teamNames: string[]; teams: { name: string; players: string[] }[] } | null;
    queue: IBuzzQueueEntry[];
    members: IRoomMember[];
    // Teams that have answered this tossup wrong (lower-cased names), whose players can't buzz on it again
    lockedTeams?: string[];
    // Rationed withdrawals: questions until each waiting player's next free one (only players still waiting).
    withdrawWait?: Record<string, number> | null;
    // The typed-answer window for this cycle, when the room uses one. Nobody's
    // answer is in here — the moderator gets those on their own channel — only
    // whether a window is running and how many people have committed.
    answers?: {
        open?: boolean;
        guaranteed?: boolean;
        closesAt?: number;
        committed?: number;
        activePlayerId?: string | null;
        spoken?: string[];
        // The same answers with who gave them (see SubmittedAnswers).
        said?: { playerId: string | null; text: string; at: number }[];
    } | null;
    // Protests the teams lodged. The whole board is public to the room: under
    // the ACF rules the arguments are made in front of everyone.
    protests?: IProtest[];
    // A Discord shootout: everyone competing for themselves. Null otherwise.
    shootout?: {
        rows: { name: string; banked: number; current: number; total: number }[];
        packets?: number;
        // What the host set up; null until they have.
        session?: IShootoutSession | null;
    } | null;
    // The room's chat, which in a shootout is why half the people are there.
    chat?: IChatMessage[];
    // Whether the room has a chat (its own setting; a shootout always had one).
    chatOn?: boolean;
    // The host put this game on Klaxon's home page for anyone to join.
    listed?: boolean;
    // ...and/or called it over: players sent home, room closed to new ones.
    ended?: { at: number; by: string | null } | null;
    // A tournament director correcting a finished game: what it writes back to.
    correction?: { room: string; round: string; roomName: string } | null;
    // Whether players are shown a tossup's note to players, and the one on their screens now (see PlayerNotePrompt).
    playerNotes?: boolean;
    playerNote?: { question: number; text: string } | null;
    // The same for what a tossup asks for ("This poet"): see IdentifierPrompt.
    playerIdentifiers?: boolean;
    playerIdentifier?: { question: number; text: string } | null;
    // Teams whose phones said "We're in the room" (in-person tournaments).
    teamsHere?: string[];
}

export type WithdrawMode = "free" | "none" | "typed" | "rationed";

// A shootout's plan for the evening, as the host set it up (see the Klaxon
// server's shootout.normalizeSession). Names the packets; their contents are
// stored as the room's packets, under the packet id.
export interface IShootoutSession {
    name: string;
    notes: string;
    withdraw: WithdrawMode;
    // Questions a free withdrawal costs you before the next is free too
    // ("rationed" only).
    withdrawCooldown?: number;
    scoring: { scheme: string; bonuses: boolean };
    // `source`: the tournament round a packet is read from (a shootout
    // tournament); otherwise it is stored under its own id.
    // `scheme`: this packet's own scoring, where packets differ (a Klaxon
    // festivus day); `dayScheme` is Klaxon's bookkeeping, sent back as it came.
    packets: { id: string; name: string; tossups: number; bonuses: number; source?: string; scheme?: string; dayScheme?: string }[];
    current: string | null; // id of the packet being read
    currentIndex: number; // its place in `packets`, -1 before the first
}

// One line of the room's chat. Nothing to do with answering — see the Klaxon
// server's shootout.js.
type ChatListener = (message: IChatMessage) => void;
// Somebody in the room is (or has stopped) typing in the chat. Presence only:
// no text ever travels this way.
export interface IChatTyping {
    playerId: string;
    name: string;
    typing: boolean;
}
type ChatTypingListener = (typing: IChatTyping) => void;

export interface IChatMessage {
    id: string;
    playerId: string;
    name: string;
    staff: boolean;
    text: string;
    at: number;
    // Something the ROOM did rather than something somebody said — at present
    // "answer", an answer the room heard. Drawn as an event, never folded into
    // a run of chat.
    system?: string;
    // Who the message addressed, resolved by the server against the people in
    // the room — never taken from the sender, who could otherwise ping anyone.
    mentions?: { id: string; name: string }[];
}

// A protest raised by one of the teams. See the Klaxon server's protests.js for
// the rules (ACF gameplay H.2, H.3, H.5) these statuses follow.
export interface IProtest {
    id: string;
    cycle: number;
    // The tossup or the bonus on that question (missing on older protests: tossup).
    part?: "tossup" | "bonus";
    round: string | null;
    at: number;
    byTeam: string;
    againstTeam: string | null;
    byName: string;
    reason: string | null;
    reasonLabel: string | null;
    rule: string | null;
    // "lodged" the team said they want to protest; "open" the moderator is
    // taking it and both teams are writing; "filed" it is in MODAQ.
    status: "lodged" | "open" | "filed" | "dismissed";
    questionShown: boolean;
    questionText: string | null;
    statements: { playerId: string; name: string; team: string | null; side: "for" | "against"; text: string; at: number }[];
}

// The Klaxon localStorage scheme (see public/js/util.js) prefixes every key with
// "bz_". These readers mirror it so the moderator page reuses the credentials
// the reader already established when they opened/created the room.
const bz = (key: string): string | null => localStorage.getItem("bz_" + key);

const coReaderTokenKey = (code: string): string => "bz_coReaderToken:" + code;

/** The link that opens this room as a moderator on another device, for a reader who may give one out. */
export function moderatorLink(code: string): string | undefined {
    const own = readCredentials(code);
    const token = localStorage.getItem(coReaderTokenKey(code)) || (own.role === "co-reader" ? own.token : null);
    return token ? `${location.origin}/r/${code}?role=co-reader&token=${encodeURIComponent(token)}` : undefined;
}

export function readCredentials(code: string): { token: string | null; role: string; playerId: string; name: string } {
    const staffRole = bz("staffRole:" + code) || bz("role:" + code) || "reader";
    const role = staffRole === "co-reader" ? "co-reader" : "reader";
    // Its own id, not the player one: a moderator tab must never take over
    // the same browser's player in this room (Klaxon's util.js staffPlayerId).
    // A secret: the id the room sees is the one the join answers with.
    let stored = bz("staffPlayerSecret");
    if (stored == null) {
        stored = Array.from(crypto.getRandomValues(new Uint8Array(24)))
            .map((b) => b.toString(16).padStart(2, "0"))
            .join("");
        localStorage.setItem("bz_staffPlayerSecret", stored);
    }
    return {
        token: bz("staffToken:" + code),
        role,
        playerId: stored,
        name: bz("name") || "Moderator",
    };
}

type StateListener = (state: IPublicRoomState) => void;

// A message from the tournament director to this room's reader(s).
export interface IDirectorMessage {
    text: string;
    at: number;
}
type MessageListener = (message: IDirectorMessage) => void;

// A player in this room reporting that the buzzer was never cleared.
// The shared MODAQ game (see the server's modaq_state): the serialized game
// one moderator's MODAQ persisted, as the others should apply it.
export interface ISharedGame {
    seq: number;
    round: string;
    json: string | null;
    by?: string;
    at?: number;
    // The hash of the game's packet (see compactSharedGame), and whether `json`
    // carries a placeholder in its place that this client fills in.
    packetRef?: string;
    compact?: boolean;
}

// --- sending the packet once --------------------------------------------------
// The packet is ~95% of a serialized game and never changes during it. The
// shared game goes up with a placeholder where game.packet is, and the packet
// itself only when the server doesn't have it; the server puts it back with a
// string replacement, and a page that holds the packet fills in a compact game
// it is sent the same way. FNV-1a, folded twice: it only ever answers "is this
// the same packet as that".
function textHash(text: string): string {
    const fnv = (seed: number): string => {
        let h = seed;
        for (let i = 0; i < text.length; i++) {
            h ^= text.charCodeAt(i);
            h = Math.imul(h, 0x01000193) >>> 0;
        }
        return h.toString(16).padStart(8, "0");
    };
    return fnv(0x811c9dc5) + fnv(0x9e3779b9);
}
const packetMarker = (hash: string): string => `__KLAXON_PACKET_${hash}__`;

// A serialized game's packet, as text and hash, and the game with a
// placeholder in its place. Undefined when there is no packet to take out.
function compactSharedGame(json: string): { json: string; hash: string; packet: string } | undefined {
    try {
        const state = JSON.parse(json);
        const packet = state?.game?.packet;
        if (packet == undefined || typeof packet !== "object") return undefined;
        const text = JSON.stringify(packet);
        const hash = textHash(text);
        state.game.packet = packetMarker(hash);
        return { json: JSON.stringify(state), hash, packet: text };
    } catch {
        return undefined;
    }
}
type SharedGameListener = (s: ISharedGame) => void;

// A previous game of the room (see the server's modaq_archive): summary for
// the list, plus the serialized game when fetched individually.
export interface IArchivedGame {
    id: string;
    round: string;
    at: number;
    teams: string[];
    scores: number[];
    current: number;
    total: number;
    json?: string;
}

export interface IStuckAlert {
    playerId: string;
    name: string;
    team: string | null;
    at: number;
}
type StuckListener = (alert: IStuckAlert) => void;

// One line of the moderator's recent-buzzes list, worded by the server (see
// store.recentActivity). Newest first. `undoId` is set on the one clear that
// can still be undone.
export interface IRecentEvent {
    at: number;
    kind: string;
    text: string;
    question?: number | null;
    note?: string | null;
    undoId?: string | null;
}
type RecentListener = (events: IRecentEvent[]) => void;

// The typed-answer window as staff see it (the Klaxon server's
// answers.forStaff): every box as it stands, keystroke by keystroke, including
// the one belonging to the player with the floor. null when no window is open.
export interface IStaffAnswers {
    activePlayerId: string | null;
    spoken: { playerId: string | null; text: string }[];
    answers: { playerId: string; name: string | null; text: string; at: number }[];
}
type StaffAnswersListener = (answers: IStaffAnswers | null) => void;

export class KlaxonClient {
    public readonly code: string;
    public readonly token: string | null;
    public readonly role: string;
    // What this browser joins with (a secret), and who that makes it in the room.
    private readonly playerId: string;
    private memberId = "";
    private readonly name: string;
    private socket: KlaxonSocket | undefined;
    private readonly listeners: StateListener[] = [];
    private readonly messageListeners: MessageListener[] = [];
    private readonly stuckListeners: StuckListener[] = [];
    private readonly packetsChangedListeners: Array<() => void> = [];
    private readonly tournamentChangedListeners: Array<() => void> = [];
    private readonly chatListeners: ChatListener[] = [];
    private readonly chatTypingListeners: ChatTypingListener[] = [];
    private readonly sharedGameListeners: SharedGameListener[] = [];
    // The packet this page holds (from its own game or one it was sent), to
    // fill in a compact shared game; and the one the server is known to hold.
    private packetCache: { hash: string; text: string } | undefined = undefined;
    private serverPacket: string | undefined = undefined;
    private readonly buzzPendingListeners: ((wave: string) => void)[] = [];
    private readonly recentListeners: RecentListener[] = [];
    public recent: IRecentEvent[] = [];
    private readonly staffAnswersListeners: StaffAnswersListener[] = [];
    public staffAnswers: IStaffAnswers | null = null;
    private joinedOnce = false;
    public lastState: IPublicRoomState | undefined;
    // Server clock minus this one, from the last join: room times (an answer's
    // `at`) are the server's, so "how long ago" is measured against its clock.
    public clockOffset = 0;
    public messages: IDirectorMessage[] = [];

    constructor(code: string) {
        this.code = code.toUpperCase();
        const creds = readCredentials(this.code);
        this.token = creds.token;
        this.role = creds.role;
        this.playerId = creds.playerId;
        this.name = creds.name;
    }

    public connect(): Promise<IPublicRoomState> {
        return new Promise((resolve, reject) => {
            // After a restart or a stall every page reconnects at once, and each one
            // costs the server a join. Spread them: the first try lands anywhere in
            // 0-3 s instead of 0.5-1.5 s, and later tries back off to 15 s.
            const socket = io({
                transports: ["websocket", "polling"], reconnection: true,
                reconnectionDelay: 1500, reconnectionDelayMax: 15000, randomizationFactor: 1,
            });
            this.socket = socket;

            // Answer the server's RTT probes so it stays happy measuring us.
            const ackNow = (...args: unknown[]): void => {
                const ack = args[args.length - 1];
                if (typeof ack === "function") ack();
            };
            socket.on("srv_ping", ackNow);
            socket.on("rtt_echo", ackNow);

            socket.on("state", (...args: unknown[]) => {
                const s = args[0] as IPublicRoomState;
                this.lastState = s;
                for (const l of this.listeners) l(s);
            });

            // The director released (or hid, or reordered) a round or a tiebreaker.
            // A reader assigned to rounds, in a room that has moved on to a
            // round that isn't theirs (or whose access the director changed):
            // no longer staff here. Their list of rounds says where and when.
            socket.on("staff_revoked", (...args: unknown[]) => {
                const info = (args[0] ?? {}) as { tournamentCode?: string | null };
                try {
                    localStorage.removeItem("bz_staffRole:" + this.code);
                } catch {
                    /* ignore */
                }
                window.location.replace(info.tournamentCode ? `/t/${info.tournamentCode}/join` : `/r/${this.code}`);
            });
            socket.on("packets_changed", () => {
                for (const l of this.packetsChangedListeners) l();
            });
            // The director published (or withdrew) a round: the schedule changed.
            socket.on("tournament_changed", () => {
                for (const l of this.tournamentChangedListeners) l();
            });

            socket.on("director_message", (...args: unknown[]) => {
                const m = args[0] as IDirectorMessage;
                if (!m || typeof m.text !== "string") return;
                // Buffer so a banner that mounts later (e.g. on the setup
                // screen) still gets messages that already arrived.
                this.messages = [...this.messages, m].slice(-5);
                for (const l of this.messageListeners) l(m);
            });

            socket.on("chat_message", (...args: unknown[]) => {
                const m = args[0] as IChatMessage;
                if (!m || typeof m.text !== "string") return;
                for (const l of this.chatListeners) l(m);
            });

            socket.on("chat_typing", (...args: unknown[]) => {
                const t = args[0] as IChatTyping;
                if (!t || typeof t.playerId !== "string") return;
                for (const l of this.chatTypingListeners) l(t);
            });

            socket.on("stuck_alert", (...args: unknown[]) => {
                const a = args[0] as IStuckAlert;
                if (!a || typeof a.playerId !== "string") return;
                for (const l of this.stuckListeners) l(a);
            });

            socket.on("buzz_pending", (...args: unknown[]) => {
                const p = args[0] as { cycleNo?: number; wave?: number };
                // A question has one wave per buzz-in, not one in total: the
                // key has to name the wave or every buzz after the first on a
                // question is taken for a repeat and goes unheard.
                for (const l of this.buzzPendingListeners) l(`${p?.cycleNo ?? -1}:${p?.wave ?? 0}`);
            });

            socket.on("answers", (...args: unknown[]) => {
                const a = args[0] as IStaffAnswers | null;
                this.staffAnswers = a != undefined && Array.isArray(a.answers) ? a : null;
                for (const l of this.staffAnswersListeners) l(this.staffAnswers);
            });

            socket.on("recent", (...args: unknown[]) => {
                const r = args[0];
                if (!Array.isArray(r)) return;
                this.recent = r as IRecentEvent[];
                for (const l of this.recentListeners) l(this.recent);
            });

            socket.on("modaq_state", (...args: unknown[]) => {
                const s = this.expandSharedGame(args[0] as ISharedGame);
                if (!s) return;
                for (const l of this.sharedGameListeners) l(s);
            });

            const join = (): void => {
                socket.emit(
                    "join",
                    {
                        roomCode: this.code,
                        playerId: this.playerId,
                        name: this.name,
                        role: this.role,
                        staffToken: this.token,
                        // An approved tournament moderator account authorizes as
                        // reader even without the room's staff token.
                        sessionToken: sessionToken() || undefined,
                        // This client fills in a compact shared game itself.
                        caps: ["packetRef"],
                    },
                    (resp: {
                        ok?: boolean;
                        playerId?: string;
                        state?: IPublicRoomState;
                        staffDenied?: boolean;
                        denyReason?: string;
                        error?: string;
                        modaqState?: { seq: number; round: string; hasGame: boolean } | null;
                        serverTime?: number;
                        coReaderToken?: string;
                    }) => {
                        if (!resp || !resp.ok) {
                            const message =
                                resp?.error === "no_room"
                                    ? "Room not found. Ask for a new link."
                                    : "Couldn't join the room.";
                            reject(new Error(message));
                            return;
                        }
                        if (resp.staffDenied) {
                            const error = new Error(
                                "No moderator access to this room."
                            ) as Error & { denyReason?: string; state?: IPublicRoomState };
                            error.denyReason = resp.denyReason;
                            error.state = resp.state;
                            reject(error);
                            return;
                        }
                        this.memberId = resp.playerId ?? "";
                        // Klaxon's room page keeps the moderator link's token under the same key
                        if (resp.coReaderToken) {
                            localStorage.setItem(coReaderTokenKey(this.code), resp.coReaderToken);
                        }
                        // The server may have restarted since we last sent it the
                        // packet: the next push carries it again.
                        this.serverPacket = undefined;
                        // A rejoin after a dropped connection may have missed the
                        // other moderator's changes: fetch the current shared game
                        // and let the listeners decide whether it's newer.
                        if (this.joinedOnce && resp.modaqState?.hasGame && this.sharedGameListeners.length > 0) {
                            this.refreshSharedGame();
                        }
                        this.joinedOnce = true;
                        if (typeof resp.serverTime === "number") {
                            this.clockOffset = resp.serverTime - Date.now();
                        }
                        if (resp.state) {
                            this.lastState = resp.state;
                            for (const l of this.listeners) l(resp.state);
                            resolve(resp.state);
                        }
                    }
                );
            };

            socket.on("connect", join);
        });
    }

    public onState(listener: StateListener): void {
        this.listeners.push(listener);
        if (this.lastState) listener(this.lastState);
    }

    // Returns a disposer so a React effect can unsubscribe cleanly. Messages
    // that arrived before subscribing are replayed (listeners dedupe).
    public onDirectorMessage(listener: MessageListener): () => void {
        this.messageListeners.push(listener);
        for (const m of this.messages) listener(m);
        return () => {
            const i = this.messageListeners.indexOf(listener);
            if (i >= 0) this.messageListeners.splice(i, 1);
        };
    }

    // The tournament's schedule changed (a Swiss round published). A listener re-reads.
    public onTournamentChanged(listener: () => void): () => void {
        this.tournamentChangedListeners.push(listener);
        return () => {
            const i = this.tournamentChangedListeners.indexOf(listener);
            if (i >= 0) this.tournamentChangedListeners.splice(i, 1);
        };
    }

    // What the director has released changed. Transient: a listener re-reads.
    public onPacketsChanged(listener: () => void): () => void {
        this.packetsChangedListeners.push(listener);
        return () => {
            const i = this.packetsChangedListeners.indexOf(listener);
            if (i >= 0) this.packetsChangedListeners.splice(i, 1);
        };
    }

    // "The buzzer isn't clear" pings from players. Transient (no replay): the
    // moderator only cares about a complaint that is still outstanding.
    public onStuckAlert(listener: StuckListener): () => void {
        this.stuckListeners.push(listener);
        return () => {
            const i = this.stuckListeners.indexOf(listener);
            if (i >= 0) this.stuckListeners.splice(i, 1);
        };
    }

    // A buzz just landed (before the reconcile window resolves who won it). The
    // listener is given a key for the WAVE it belongs to — see the handler.
    public onBuzzPending(listener: (wave: string) => void): () => void {
        this.buzzPendingListeners.push(listener);
        return () => {
            const i = this.buzzPendingListeners.indexOf(listener);
            if (i >= 0) this.buzzPendingListeners.splice(i, 1);
        };
    }

    // Changes to the shared MODAQ game made on another moderator's screen.
    public onSharedGame(listener: SharedGameListener): () => void {
        this.sharedGameListeners.push(listener);
        return () => {
            const i = this.sharedGameListeners.indexOf(listener);
            if (i >= 0) this.sharedGameListeners.splice(i, 1);
        };
    }

    // Push this screen's serialized game (null = we left the game). Resolves
    // with the sequence number the server minted for it.
    public async pushSharedGame(
        round: string,
        json: string | null
    ): Promise<{ ok?: boolean; seq?: number; error?: string }> {
        type Ack = { ok?: boolean; seq?: number; error?: string };
        const c = json == null ? undefined : compactSharedGame(json);
        if (c == undefined) {
            return (await this.massinger({ action: "modaq_state", round, json })) as Ack;
        }
        this.packetCache = { hash: c.hash, text: c.packet };
        const send = (withPacket: boolean): Promise<Ack> =>
            this.massinger({
                action: "modaq_state",
                round,
                json: c.json,
                packetRef: c.hash,
                ...(withPacket ? { packet: c.packet } : {}),
            }) as Promise<Ack>;
        let r = await send(this.serverPacket !== c.hash);
        if (r?.error === "need_packet") {
            r = await send(true);
        }
        if (r?.ok) {
            this.serverPacket = c.hash;
        }
        return r;
    }

    // A shared game as it arrived, made whole: a compact one gets this page's
    // copy of its packet back (or, without one, the whole game is fetched); a
    // whole one teaches this page its packet for the compact ones to come.
    private expandSharedGame(s: ISharedGame | undefined): ISharedGame | undefined {
        if (!s || typeof s.seq !== "number") return undefined;
        if (s.compact && typeof s.json === "string" && s.packetRef) {
            if (this.packetCache?.hash !== s.packetRef) {
                this.refreshSharedGame();
                return undefined;
            }
            const text = this.packetCache.text;
            return { ...s, compact: false, json: s.json.replace(JSON.stringify(packetMarker(s.packetRef)), () => text) };
        }
        if (typeof s.json === "string" && s.packetRef && this.packetCache?.hash !== s.packetRef) {
            const c = compactSharedGame(s.json);
            if (c && c.hash === s.packetRef) this.packetCache = { hash: c.hash, text: c.packet };
        }
        return s;
    }

    // File the room's current shared game under previous games. Passing the id
    // of a game loaded from that list overwrites its entry instead of adding one.
    public archiveGame(id: string | null): Promise<{ ok?: boolean; id?: string; error?: string }> {
        return this.massinger({ action: "modaq_archive", id: id ?? undefined }) as Promise<{
            ok?: boolean;
            id?: string;
            error?: string;
        }>;
    }

    private refreshSharedGame(): void {
        KlaxonApi.getSharedGame(this.code, this.token)
            .then(({ state }) => {
                const s = this.expandSharedGame(state ?? undefined);
                if (s) for (const l of this.sharedGameListeners) l(s);
            })
            .catch(() => {
                /* best-effort; the next change will bring us up to date */
            });
    }

    /**
     * Clear the buzzer. `judged` says the clear is the tail of a ruling — the
     * moderator scored the buzz in MODAQ. Without it the server records the
     * buzz as ACCIDENTAL: the moderator cleared without anyone answering, which
     * is a knocked buzzer, not a wrong answer. The two are indistinguishable
     * after the reset, so the difference has to travel with the clear.
     */
    public resetBuzzer(judged = false, wrong = false): void {
        // `wrong`: the ruling was a wrong answer, so the server locks that player's team out of the tossup at once
        this.socket?.emit("reader_action", { action: "reset_buzzer", judged, wrong });
    }

    // The moderator clears one buzz without scoring it: Klaxon takes it out of the queue
    // with nothing charged, and the player may buzz again.
    public accidentalBuzz(playerId: string): void {
        this.socket?.emit("reader_action", { action: "accidental_buzz", playerId });
    }

    public nextBuzz(): void {
        this.socket?.emit("reader_action", { action: "next_buzz" });
    }

    // Staff only: what everyone in the answer window has typed so far, live.
    public onStaffAnswers(listener: StaffAnswersListener): () => void {
        this.staffAnswersListeners.push(listener);
        listener(this.staffAnswers);
        return () => {
            const i = this.staffAnswersListeners.indexOf(listener);
            if (i >= 0) this.staffAnswersListeners.splice(i, 1);
        };
    }

    // Staff only: the recent-buzzes list, replayed on subscribe.
    public onRecent(listener: RecentListener): () => void {
        this.recentListeners.push(listener);
        listener(this.recent);
        return () => {
            const i = this.recentListeners.indexOf(listener);
            if (i >= 0) this.recentListeners.splice(i, 1);
        };
    }

    // Undo a clear: the buzzes it dropped go back in the queue.
    public restoreBuzzes(id: string): Promise<{ ok?: boolean; error?: string }> {
        return this.massinger({ action: "restore_buzzes", id });
    }

    // Say something in the room's chat. Resolves with the server's ack so the
    // box can put a refused message back rather than swallowing it.
    // Who this page is in the room, for telling which chat lines name it.
    public get myId(): string {
        return this.memberId;
    }

    public chatSay(text: string): Promise<{ ok?: boolean; error?: string }> {
        return new Promise((resolve) => {
            if (this.socket == undefined) {
                resolve({ error: "not_connected" });
                return;
            }
            this.socket.emit("chat_say", { text }, (res: { ok?: boolean; error?: string }) => resolve(res ?? {}));
        });
    }

    // Chat arrives on its own event so a line doesn't wait for the next state
    // broadcast, and doesn't cause one.
    public onChatMessage(listener: ChatListener): () => void {
        this.chatListeners.push(listener);
        return () => {
            const i = this.chatListeners.indexOf(listener);
            if (i >= 0) this.chatListeners.splice(i, 1);
        };
    }

    public onChatTyping(listener: ChatTypingListener): () => void {
        this.chatTypingListeners.push(listener);
        return () => {
            const i = this.chatTypingListeners.indexOf(listener);
            if (i >= 0) this.chatTypingListeners.splice(i, 1);
        };
    }

    public chatTyping(typing: boolean): void {
        this.socket?.emit("chat_typing", { typing });
    }

    // --- protests -----------------------------------------------------------
    // The moderator's side of a team's protest: take it (both teams may then
    // write), confirm it is filed in MODAQ, drop it, or show the room the
    // question it was about.
    public protest(action: string, id: string, extra: Record<string, unknown> = {}): Promise<{ ok?: boolean; error?: string }> {
        return new Promise((resolve) => {
            if (this.socket == undefined) {
                resolve({ error: "not_connected" });
                return;
            }
            this.socket.emit("reader_action", { action, id, ...extra }, (res: { ok?: boolean; error?: string }) =>
                resolve(res ?? {})
            );
        });
    }

    // Files the game with Klaxon. Over this page's live connection first: the
    // server accepted this moderator when they joined, so nothing has to be
    // proved again. The REST call is the fallback for a dropped connection.
    // Throws with the reason only when both fail.
    public async saveGame(round: string, qbj: unknown, inProgress = false, currentQuestion?: number): Promise<void> {
        const viaSocket = await new Promise<{ ok?: boolean; error?: string }>((resolve) => {
            const s = this.socket;
            if (s == undefined || s.connected === false) {
                resolve({ error: "not_connected" });
                return;
            }
            const timer = setTimeout(() => resolve({ error: "timed_out" }), 15000);
            s.emit(
                "reader_action",
                { action: "save_game", round, qbj, inProgress, currentQuestion },
                (res: { ok?: boolean; error?: string } | undefined) => {
                    clearTimeout(timer);
                    resolve(res ?? {});
                }
            );
        });
        if (viaSocket.ok) {
            return;
        }
        // A refusal on the merits (not this moderator's round) won't change over REST.
        if (viaSocket.error === "not_your_round" || viaSocket.error === "missing_qbj") {
            throw new Error(viaSocket.error);
        }
        await KlaxonApi.saveExport(this.code, this.token, round, qbj, inProgress, currentQuestion);
    }

    // MASSINGER pick/ban actions ride the staff-gated reader_action channel.
    // Resolves with the server's ack so the UI can surface rule violations.
    public massinger(payload: Record<string, unknown>): Promise<{ ok?: boolean; error?: string }> {
        return new Promise((resolve) => {
            if (this.socket == undefined) {
                resolve({ error: "not_connected" });
                return;
            }
            this.socket.emit("reader_action", payload, (resp: { ok?: boolean; error?: string } | undefined) =>
                resolve(resp ?? {})
            );
        });
    }
}

// --- REST helpers ----------------------------------------------------------

async function rest<T>(method: string, url: string, body?: unknown): Promise<T> {
    const res = await fetch(url, {
        method,
        headers: body ? { "content-type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
        let message = res.statusText;
        try {
            const j = await res.json();
            message = j.error || message;
        } catch {
            /* ignore */
        }
        throw new Error(message);
    }
    const text = await res.text();
    try {
        return JSON.parse(text) as T;
    } catch {
        // Some endpoints return raw JSON text (packets/exports); hand it back as-is.
        return text as unknown as T;
    }
}

// The reader's optional account session, stored locally.
export const sessionToken = (): string | null =>
    typeof localStorage !== "undefined" ? localStorage.getItem("bz_sessionToken") : null;
const setSessionToken = (t: string): void => localStorage.setItem("bz_sessionToken", t);

// Gated reads carry both the room staff token and (when required) the account
// session, so a tournament that requires approved readers can enforce it.
const q = (token: string | null): string =>
    `token=${encodeURIComponent(token || "")}&sessionToken=${encodeURIComponent(sessionToken() || "")}`;

export const KlaxonApi = {
    getRoster(code: string, token: string | null): Promise<{ roster: string | null }> {
        return rest("GET", `/api/rooms/${code}/roster?${q(token)}`);
    },
    // Download URL for the room's full buzz log (every buzz attempt, ordered).
    fullBuzzUrl(code: string, token: string | null): string {
        return `/api/rooms/${code}/fullbuzz?${q(token)}`;
    },
    // A shootout's packets and games, laid out for quizbowlbuzzpoints.com.
    shootoutExportUrl(code: string, token: string | null): string {
        return `/api/rooms/${code}/shootout/export.zip?${q(token)}`;
    },
    // The room's chat as plain text, for the moderator to keep.
    chatExportUrl(code: string, token: string | null): string {
        return `/api/rooms/${code}/chat?${q(token)}`;
    },
    // Everything the room did, timestamped: buzzes, clears, withdrawals, chat.
    activityLogUrl(code: string, token: string | null): string {
        return `/api/rooms/${code}/log?${q(token)}`;
    },
    listGames(code: string, token: string | null): Promise<{ games: IArchivedGame[] }> {
        return rest("GET", `/api/rooms/${code}/games?${q(token)}`);
    },
    getGame(code: string, token: string | null, id: string): Promise<{ game: IArchivedGame & { json: string } }> {
        return rest("GET", `/api/rooms/${code}/games/${encodeURIComponent(id)}?${q(token)}`);
    },
    // The room's shared MODAQ game (null when no moderator has one open).
    getSharedGame(code: string, token: string | null): Promise<{ state: ISharedGame | null }> {
        return rest("GET", `/api/rooms/${code}/modaq-state?${q(token)}`);
    },
    // `sources`: each round's packet file name, where Klaxon knows it (rounds
    // uploaded before it kept them have none; an older server sends none).
    listPackets(code: string, token: string | null): Promise<{ packets: string[]; sources?: Record<string, string> }> {
        return rest("GET", `/api/rooms/${code}/packets?${q(token)}`);
    },
    // The endpoint returns the packet JSON; rest() parses it, so this resolves to
    // the packet object (not a string).
    getPacket<T>(code: string, token: string | null, round: string): Promise<T> {
        return rest("GET", `/api/rooms/${code}/packets/${encodeURIComponent(round)}?${q(token)}`);
    },
    // --- accounts ---
    register(username: string, password: string): Promise<{ sessionToken: string; account: { id: string; username: string } }> {
        return rest<{ sessionToken: string; account: { id: string; username: string } }>(
            "POST", "/api/accounts/register", { username, password }
        ).then((r) => { if (r.sessionToken) setSessionToken(r.sessionToken); return r; });
    },
    login(username: string, password: string): Promise<{ sessionToken: string; account: { id: string; username: string } }> {
        return rest<{ sessionToken: string; account: { id: string; username: string } }>(
            "POST", "/api/accounts/login", { username, password }
        ).then((r) => { if (r.sessionToken) setSessionToken(r.sessionToken); return r; });
    },
    me(): Promise<{ account: { id: string; username: string; modaqSettings?: Record<string, unknown> } }> {
        return rest("GET", `/api/accounts/me?sessionToken=${encodeURIComponent(sessionToken() || "")}`);
    },
    /** Keep this moderator's MODAQ settings (font, read-along, layout) on their account. */
    saveModaqSettings(settings: Record<string, unknown>): Promise<unknown> {
        return rest("PATCH", "/api/accounts/me", { sessionToken: sessionToken(), modaqSettings: settings });
    },
    getAccess(tcode: string): Promise<{ required: boolean; status: string | null; memberStatus?: string | null }> {
        return rest("GET", `/api/tournaments/${tcode}/access?sessionToken=${encodeURIComponent(sessionToken() || "")}`);
    },
    requestAccess(tcode: string): Promise<{ status: string }> {
        return rest("POST", `/api/tournaments/${tcode}/access`, { sessionToken: sessionToken() });
    },
    // A festivus day's shelf: share a packet this room has (or stop), or take
    // one another room shared onto this room's list.
    festivusShare(code: string, token: string | null, round: string, on: boolean): Promise<{ ok?: boolean; error?: string }> {
        return rest("POST", `/api/rooms/${code}/festivus/share`, { token, sessionToken: sessionToken(), round, on });
    },
    festivusTake(code: string, token: string | null, round: string): Promise<{ ok?: boolean; id?: string; error?: string }> {
        return rest("POST", `/api/rooms/${code}/festivus/take`, { token, sessionToken: sessionToken(), round });
    },
    // `festivusRound`: in a festivus room, the day's name for the packet (the
    // stored `round` can be a file-safe copy of it).
    savePacket(code: string, token: string | null, round: string, packet: unknown, source?: string): Promise<{ round: string; festivusRound?: string }> {
        return rest("POST", `/api/rooms/${code}/packets`, { token, sessionToken: sessionToken(), round, packet, source });
    },
    saveExport(
        code: string,
        token: string | null,
        round: string,
        qbj: unknown,
        inProgress = false,
        currentQuestion?: number
    ): Promise<{ filename: string }> {
        return rest("POST", `/api/rooms/${code}/export`, { token, sessionToken: sessionToken(), round, qbj, inProgress, currentQuestion });
    },
    getTiebreakers(code: string, token: string | null): Promise<{ tiebreakers: ITiebreakerItem[] }> {
        return rest("GET", `/api/rooms/${code}/tiebreakers?${q(token)}`);
    },
    tiebreakerUsed(
        code: string,
        token: string | null,
        body: { tbRound: string; questionNumber: number; gameRound: string; teams: string[] }
    ): Promise<{ ok: boolean }> {
        return rest("POST", `/api/rooms/${code}/tiebreaker-used`, { token, sessionToken: sessionToken(), ...body });
    },
    getErrata(code: string, token: string | null): Promise<{ errata: IServerErratum[] }> {
        return rest("GET", `/api/rooms/${code}/errata?${q(token)}`);
    },
    putErrata(
        code: string,
        token: string | null,
        round: string,
        entries: IServerErratum[]
    ): Promise<{ errata: IServerErratum[] }> {
        return rest("PUT", `/api/rooms/${code}/errata`, { token, sessionToken: sessionToken(), round, entries });
    },
    // The room as its join page sees it: its name, and its tournament if any.
    getRoomInfo(code: string): Promise<{ code: string; name?: string; tournamentCode?: string | null }> {
        return rest("GET", `/api/rooms/${code}`);
    },
    // Each room's state in the tournament (what round, finished or not).
    getRoomStatus(tcode: string): Promise<{ rooms: Record<string, { state?: string; round?: string }> }> {
        return rest("GET", `/api/tournaments/${tcode}/room-status`);
    },
    getTournament(tcode: string): Promise<ITournamentInfo> {
        return rest("GET", `/api/tournaments/${tcode}`);
    },
    // The persisted pick/ban board for a round (massinger: null when none), and
    // `record`, the finished pick/ban the way Klaxon's exports carry it.
    getMassinger(
        code: string,
        token: string | null,
        round: string
    ): Promise<{ massinger: IMassingerState | null; record?: unknown }> {
        return rest("GET", `/api/rooms/${code}/massinger/${encodeURIComponent(round)}?${q(token)}`);
    },
};

export interface IServerErratum {
    room?: string;
    round?: string;
    questionNumber: number;
    questionType: "tossup" | "bonus";
    thrownOut: boolean;
    text: string;
    at?: number;
}

export interface ITournamentFormat {
    /** Swiss pairing: rounds are scheduled one at a time as the director publishes them. */
    swiss?: boolean;
    // "shootout": a Discord shootout tournament, whose rooms read the
    // director's packets with the director's settings.
    kind?: "teams" | "shootout";
    // A shootout tournament's notes for the players.
    notes?: string;
    hasBonuses: boolean;
    tossupScheme: string; // "20/15/10/0": see scoring.ts
    bouncebacks?: boolean;
    // Overtime: tossups before the score is checked again (1 when not given), and whether they have bonuses.
    overtimeTossups?: number;
    overtimeBonuses?: boolean;
    // Tossups in regulation; 20 when not given.
    tossupsPerGame?: number;
    // MASSINGER pick/ban before each game (subcategory protect/ban to 20).
    massinger?: boolean;
    massingerTimerSec?: number;
    massingerControl?: MassingerControl;
}

export interface ITournamentInfo {
    code: string;
    name: string;
    schedule: { round: string; room: string; teams: string[] }[];
    rooms: string[];
    format?: ITournamentFormat;
}
