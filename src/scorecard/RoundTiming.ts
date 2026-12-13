// Experimental: the timings behind a moderator's post-round scorecard. Off unless the moderator turns on the
// scorecard (Options) and the host gives the game a key to file timings under.
//
// Only word numbers and times are kept -- never audio or transcripts -- and only in this browser (localStorage,
// under the host's key), so a reload mid-round doesn't lose what was recorded.
//
// What's recorded, per question (cycle):
//   - when it was first shown;
//   - read-along's position over time on the tossup, and (when the bonus is on screen with it) on the bonus;
//   - where each tossup sentence starts, and each bonus part's words;
//   - when a buzz was recognized (the host's buzzer, Space, or the buzz menu opening), when each ruling was entered
//     and on which word, when a ruling word ("correct", "neg") was heard, and when each bonus part was scored.
// RoundScorecard.ts turns this into the card.

const storagePrefix = "modaq-round-timing:";

// Positions and times kept per question are capped, so a stuck recognizer can't fill localStorage
const maximumTraceEntries = 600;

export type TimedPosition = [at: number, wordIndex: number];

export type VoiceBurst = [start: number, end: number, levelDb?: number];

export type StumbleKind = "repeat" | "correction";

export type TimedStumble = [at: number, wordIndex: number, kind: StumbleKind];

export interface IRoundTimingRuling {
    at: number;
    correct: boolean;
    // The word the buzz was saved on (MODAQ's marker position)
    position: number;
    // Point value of the ruling (e.g. 15, 10, -5, 0), when known
    points?: number;
}

export interface IRoundTimingBonus {
    // [first word, last word] of each part, as indexes into the words followed for the bonus (leadin first)
    parts: [number, number][];
    trace: TimedPosition[];
    // Local VAD speech bursts [startMs, endMs, levelDb] recorded while following this bonus
    voice?: VoiceBurst[];
    // When each part was last marked (right, or set back to wrong), by part
    scored: (number | null)[];
    // Points currently recorded for each part, by part (used to tell converted from missed parts)
    partPoints?: (number | null)[];
}

export interface IRoundTimingQuestion {
    cycle: number;
    // 1-based tossup number in the packet
    tossup: number;
    shownAt: number;
    // First time the moderator advanced past this cycle (so going back later to edit doesn't distort gaps)
    leftAt?: number;
    // Words read-along followed on the tossup (MODAQ's buzzable words, without the end marker)
    words?: string[];
    // First buzzable word index after the power marker (*), if the tossup has one
    powerMark?: number;
    // 0-based buzzable word indexes covered by pronunciation guides on this tossup
    guidedWords?: number[];
    trace: TimedPosition[];
    // Local VAD speech bursts [startMs, endMs, levelDb] recorded while reading this tossup
    voice?: VoiceBurst[];
    // Verbal stumbles (repeated words or self-corrections) detected from finalized transcripts
    stumbles?: TimedStumble[];
    recognized: number[];
    // Recognitions specifically from the host's buzzer (as opposed to Space / opening the buzz menu)
    buzzerRecognized?: number[];
    // Timestamps when a recognized buzz was cleared/cancelled without being ruled (accidental buzz, Escape, etc.)
    cleared?: number[];
    // Timestamps specifically when the host's buzzer cleared without a ruling
    buzzerCleared?: number[];
    rulings: IRoundTimingRuling[];
    heard: number[];
    bonus?: IRoundTimingBonus;
}

export interface IRoundTimingLog {
    v: 1;
    key: string;
    startedAt: number;
    // Whether the game format includes bonuses (undefined in older logs: assume true)
    hasBonuses?: boolean;
    // By cycle index
    questions: Record<number, IRoundTimingQuestion>;
}

let enabled = false;
let currentKey: string | undefined;
let log: IRoundTimingLog | undefined;
let currentCycle: number | undefined;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

// Lets tests run without the clock
let now: () => number = () => Date.now();
export function setRoundTimingClock(clock: () => number): void {
    now = clock;
}

/** Turns recording on or off, filing under `key` (no key: nothing is recorded). */
export function configureRoundTiming(isEnabled: boolean, key: string | undefined): void {
    if (key !== currentKey) {
        flush();
        currentKey = key;
        log = undefined;
        currentCycle = undefined;
    }

    enabled = isEnabled && key != undefined;
}

export function isRoundTimingActive(): boolean {
    return enabled;
}

/** The timings recorded under `key` (this game's, by default), or undefined if there are none. */
export function getRoundTiming(key: string | undefined = currentKey): IRoundTimingLog | undefined {
    if (key == undefined) {
        return undefined;
    }

    if (key === currentKey && log != undefined) {
        return log;
    }

    return load(key);
}

export function clearRoundTiming(key: string): void {
    if (key === currentKey) {
        log = undefined;
        currentCycle = undefined;
    }

    try {
        localStorage.removeItem(storagePrefix + key);
    } catch {
        // Nothing to clear
    }
}

/** Records whether this game's format includes bonuses. */
export function recordGameFormat(hasBonuses: boolean): void {
    const active: IRoundTimingLog | undefined = activeLog();
    if (active == undefined || active.hasBonuses === hasBonuses) {
        return;
    }

    active.hasBonuses = hasBonuses;
    save();
}

/** The moderator is on this question (called whenever the cycle on screen changes). */
export function recordQuestionShown(cycle: number, tossupNumber: number): void {
    const active: IRoundTimingLog | undefined = activeLog();
    if (active == undefined) {
        return;
    }

    currentCycle = cycle;
    if (active.questions[cycle] == undefined) {
        active.questions[cycle] = {
            cycle,
            tossup: tossupNumber,
            shownAt: now(),
            trace: [],
            recognized: [],
            rulings: [],
            heard: [],
        };
        save();
    }
}

/** The moderator moved forward past this cycle for the first time. */
export function recordQuestionLeft(cycle: number): void {
    const active: IRoundTimingLog | undefined = activeLog();
    const question: IRoundTimingQuestion | undefined = active?.questions[cycle];
    if (question == undefined || question.leftAt != undefined) {
        return;
    }

    question.leftAt = now();
    save();
}

/** Read-along is following these tossup words on the question on screen. */
export function recordTossupWords(words: string[], powerMark?: number, guidedWords?: number[]): void {
    const question: IRoundTimingQuestion | undefined = currentQuestion();
    if (question == undefined) {
        return;
    }

    question.words = words;
    if (powerMark != undefined) {
        question.powerMark = powerMark;
    }
    if (guidedWords != undefined && guidedWords.length > 0) {
        question.guidedWords = guidedWords;
    }
    save();
}

/** Read-along is following this bonus: the leadin and each part's words, in order. */
export function recordBonusWords(leadinWordCount: number, partWordCounts: number[]): void {
    const question: IRoundTimingQuestion | undefined = currentQuestion();
    if (question == undefined) {
        return;
    }

    if (question.bonus != undefined && question.bonus.parts.length > 0) {
        return;
    }

    const parts: [number, number][] = [];
    let start: number = leadinWordCount;
    for (const count of partWordCounts) {
        parts.push([start, start + Math.max(0, count - 1)]);
        start += count;
    }

    if (question.bonus == undefined) {
        question.bonus = {
            parts,
            trace: [],
            scored: partWordCounts.map(() => null),
            partPoints: partWordCounts.map(() => null),
        };
    } else {
        question.bonus.parts = parts;
        while (question.bonus.scored.length < partWordCounts.length) {
            question.bonus.scored.push(null);
        }
        question.bonus.partPoints = question.bonus.partPoints ?? partWordCounts.map(() => null);
        while (question.bonus.partPoints.length < partWordCounts.length) {
            question.bonus.partPoints.push(null);
        }
    }
    save();
}

/** Read-along's position moved (on the tossup, or on the bonus when it's following one). */
export function recordReaderPosition(kind: "tossup" | "bonus", wordIndex: number): void {
    const question: IRoundTimingQuestion | undefined = currentQuestion();
    if (question == undefined || wordIndex < 0) {
        return;
    }

    const trace: TimedPosition[] | undefined = kind === "tossup" ? question.trace : question.bonus?.trace;
    if (trace == undefined || trace.length >= maximumTraceEntries) {
        return;
    }

    const last: TimedPosition | undefined = trace[trace.length - 1];
    if (last != undefined && last[1] === wordIndex) {
        return;
    }

    trace.push([now(), wordIndex]);
    save();
}

/** A local VAD speech burst ended while following a tossup or bonus. */
export function recordVoiceBurst(kind: "tossup" | "bonus", burst: VoiceBurst): void {
    const question: IRoundTimingQuestion | undefined = currentQuestion();
    if (question == undefined || burst[1] < burst[0]) {
        return;
    }

    if (kind === "tossup") {
        question.voice = question.voice ?? [];
        if (question.voice.length >= maximumTraceEntries) {
            return;
        }
        question.voice.push(burst);
    } else {
        if (question.bonus == undefined) {
            return;
        }
        question.bonus.voice = question.bonus.voice ?? [];
        if (question.bonus.voice.length >= maximumTraceEntries) {
            return;
        }
        question.bonus.voice.push(burst);
    }
    save();
}

/** A verbal stumble (repeated word or self-correction) was heard while reading a tossup. */
export function recordStumble(wordIndex: number, kind: StumbleKind): void {
    const question: IRoundTimingQuestion | undefined = currentQuestion();
    if (question == undefined || wordIndex < 0) {
        return;
    }

    question.stumbles = question.stumbles ?? [];
    if (question.stumbles.length >= maximumTraceEntries) {
        return;
    }

    question.stumbles.push([now(), wordIndex, kind]);
    save();
}

/** A buzz was recognized: the host's buzzer has someone in, Space was pressed, or the buzz menu opened. */
export function recordBuzzRecognized(source?: "buzzer" | "manual"): void {
    const question: IRoundTimingQuestion | undefined = currentQuestion();
    if (question == undefined) {
        return;
    }

    const at: number = now();
    if (question.recognized.length < maximumTraceEntries) {
        question.recognized.push(at);
    }
    if (source === "buzzer") {
        question.buzzerRecognized = question.buzzerRecognized ?? [];
        if (question.buzzerRecognized.length < maximumTraceEntries) {
            question.buzzerRecognized.push(at);
        }
    }
    save();
}

/** A recognized buzz was cleared or cancelled without a ruling (accidental buzz, withdrawal, Escape). */
export function recordBuzzCleared(source: "buzzer" | "manual" = "buzzer"): void {
    const question: IRoundTimingQuestion | undefined = currentQuestion();
    if (question == undefined) {
        return;
    }

    const at: number = now();
    question.cleared = question.cleared ?? [];
    if (question.cleared.length < maximumTraceEntries) {
        question.cleared.push(at);
    }
    if (source === "buzzer") {
        question.buzzerCleared = question.buzzerCleared ?? [];
        if (question.buzzerCleared.length < maximumTraceEntries) {
            question.buzzerCleared.push(at);
        }
    }
    save();
}

/** A ruling word ("correct", "neg", "power") was heard on the microphone. */
export function recordRulingHeard(): void {
    pushTime((question) => question.heard);
}

export function recordRuling(correct: boolean, position: number, points?: number): void {
    const question: IRoundTimingQuestion | undefined = currentQuestion();
    if (question == undefined || question.rulings.length >= maximumTraceEntries) {
        return;
    }

    const ruling: IRoundTimingRuling = points != undefined ? { at: now(), correct, position, points } : { at: now(), correct, position };
    question.rulings.push(ruling);
    save();
}

export function recordBonusPartScored(partIndex: number, points?: number): void {
    const question: IRoundTimingQuestion | undefined = currentQuestion();
    if (question == undefined) {
        return;
    }

    if (question.bonus == undefined) {
        // Scored without read-along following the bonus: still worth knowing when
        question.bonus = { parts: [], trace: [], scored: [], partPoints: [] };
    }

    question.bonus.scored[partIndex] = now();
    if (points != undefined) {
        question.bonus.partPoints = question.bonus.partPoints ?? [];
        question.bonus.partPoints[partIndex] = points;
    }
    save();
}

function pushTime(list: (question: IRoundTimingQuestion) => number[]): void {
    const question: IRoundTimingQuestion | undefined = currentQuestion();
    if (question == undefined) {
        return;
    }

    const times: number[] = list(question);
    if (times.length < maximumTraceEntries) {
        times.push(now());
        save();
    }
}

function currentQuestion(): IRoundTimingQuestion | undefined {
    const active: IRoundTimingLog | undefined = activeLog();
    return active == undefined || currentCycle == undefined ? undefined : active.questions[currentCycle];
}

function activeLog(): IRoundTimingLog | undefined {
    if (!enabled || currentKey == undefined) {
        return undefined;
    }

    if (log == undefined) {
        log = load(currentKey) ?? { v: 1, key: currentKey, startedAt: now(), questions: {} };
    }

    return log;
}

function load(key: string): IRoundTimingLog | undefined {
    try {
        const raw: string | null = localStorage.getItem(storagePrefix + key);
        const parsed = raw == null ? undefined : (JSON.parse(raw) as IRoundTimingLog);
        return parsed?.v === 1 && parsed.questions != undefined ? parsed : undefined;
    } catch {
        return undefined;
    }
}

function save(): void {
    if (saveTimer == undefined) {
        saveTimer = setTimeout(flush, 2000);
    }
}

function flush(): void {
    if (saveTimer != undefined) {
        clearTimeout(saveTimer);
        saveTimer = undefined;
    }

    if (log == undefined) {
        return;
    }

    try {
        localStorage.setItem(storagePrefix + log.key, JSON.stringify(log));
    } catch {
        // Full or blocked: the card works from memory until the page closes
    }
}

if (typeof window !== "undefined") {
    window.addEventListener("pagehide", flush);
}
