import type { ITossupWord } from "../state/PacketState";
import { endsSentence, IReadingLayout, ReadingUnit } from "./ClueLines";
import { IModelProsody, modelProsody } from "./ProsodyModel";

// Prosody typography, after Microsoft's Kermit typeface for kids: the type shows how to SAY each word. Kermit draws
// duration as width, volume as boldness and pitch as height. Here it's done to the reader's own font (the question font
// is never changed), with the cues a moderator reading aloud needs:
//
// - width (letter-spacing) = slow down: words a pronunciation guide covers, names, acronyms, numbers, titles, and the
//   last word before a pause (speakers lengthen the end of a phrase)
// - weight (a stroke, so it adds to a packet's bold power text instead of looking like it) = louder: what "this ___"
//   the question asks for, and "not"/"never"/"only", which change a clue's meaning when they're dropped
// - height (a baseline shift) = pitch: up before a comma (more is coming), down at the end of a sentence, up at a "?",
//   and a lift on the stressed words
// - a little more room after a comma, more after a sentence: where to breathe
// - expressive mode only: little words (the, of, a...) a touch lighter, so the content words carry the line
//
// Pure rules on the words and their formatting; nothing here touches the DOM, so it runs in unit tests.

export type ProsodyMode = "off" | "subtle" | "expressive";

export interface IWordProsody {
    /** 0..1, how much slower than normal (drawn wider): care, or the lengthening at the end of a phrase */
    stretch: number;
    /** 0..1, how much the word itself needs saying carefully: a name, a guided word, a number (colored as such) */
    care: number;
    /** 0..1, how much louder than normal (drawn heavier) */
    stress: number;
    /** 0..1, how much quieter than normal (drawn lighter; expressive mode only) */
    soft: number;
    /** -1..1, how far the pitch goes down or up (drawn lower or higher) */
    pitch: number;
    /** 0 none, 1 a short pause (comma), 2 a full stop */
    pause: 0 | 1 | 2;
    /** 0..1, how long the pause is when it isn't the usual length for its kind (a break nobody punctuated is short) */
    gap?: number;
    /** Under a pronunciation guide: the guide (and its punctuation) comes after the word, so no pause mark */
    guided?: boolean;
    /** Part of a name or a multi-word term, drawn as one unit in the care color */
    name?: boolean;
}

// Words a speaker says quickly and lightly
const functionWords: Set<string> = new Set(
    (
        "a an the of to in on at by for with from into onto upon as and or but nor so that which who whom whose " +
        "its his her their our your my it he she they we you i is was were be been being are am has have had do does " +
        "did than then there"
    ).split(" ")
);

// Said with weight: dropping one of these turns a clue into its opposite
const contrastWords: Set<string> = new Set("not never no neither nor only".split(" "));

// "this type of reaction", "this kind of animal": the head is after the "of"
const ofNouns: Set<string> = new Set("type kind sort form class group member family genre style".split(" "));

// Endings that mark a word as more likely an adjective than the noun it describes: "this economic theory", "this
// massive structure". Only clear ones: "-ent", "-ary", "-ory" end as many nouns (event, library, theory) as adjectives.
const adjectiveEnding = /(al|ic|ical|ive|ous|ful|less|able|ible|ern)$/;
// ...and the nouns with those endings that come up after "this" (checked first)
const nounsLikeAdjectives: Set<string> = new Set(
    (
        "animal ritual festival journal signal canal metal mineral crystal chemical musical capital official " +
        "general rival principal original arsenal manual cathedral tribunal portal mural sequel vessel " +
        "republic music topic logic comic critic cleric epic mechanic clinic fabric tunic relic " +
        "relative native detective objective collective representative motive executive explosive " +
        "table cable fable bible vegetable variable constable label mosaic material panic plastic graphic arithmetic"
    ).split(" ")
);
// A capital and one of these endings is a nationality or a people's adjective: "this Russian composer", "this
// Japanese novel". In lowercase they're mostly nouns (musician, fish).
const properAdjectiveEnding = /(an|ean|ian|ese|ish|ic|i)$/;
// Common adjectives without a telling ending
const plainAdjectives: Set<string> = new Set(
    (
        "small large big little great long short tall early late old new young ancient modern medieval classical " +
        "first second third last final major minor main same other common rare famous popular sacred holy royal " +
        "free open lost hidden secret dark bright red white black blue green golden silver"
    ).split(" ")
);

function describesNext(word: IReadingWord): boolean {
    if (nounsLikeAdjectives.has(word.lower)) {
        return false;
    }

    return (
        plainAdjectives.has(word.lower) ||
        hasDigit(word.core) ||
        adjectiveEnding.test(word.lower) ||
        (startsUpper(word.core) && properAdjectiveEnding.test(word.lower))
    );
}

// Never the head of "this ___": an adverb or a past-tense verb ("this event supposedly...", "this event began")
function cannotBeHead(word: IReadingWord): boolean {
    return /ly$/.test(word.lower) || (/ed$/.test(word.lower) && !startsUpper(word.core));
}

// A pronoun that stands for the answer: "this man", "these particles"
const answerPointers: Set<string> = new Set(["this", "these"]);

export type ReadingBoundary = "none" | "clause" | "sentence" | "question";

/** A word that is read aloud, as the rules and the model see it */
export interface IReadingInput {
    /** The word with its punctuation */
    text: string;
    /** Covered by a pronunciation guide */
    guided: boolean;
    /** In italics: a title or a foreign phrase */
    italic: boolean;
    /** Where it ends a clause or a sentence */
    boundary: ReadingBoundary;
}

interface IReadingWord extends IReadingInput {
    core: string;
    lower: string;
}

const leadingPunctuation = /^[^\p{L}\p{N}]+/u;
const trailingPunctuation = /[^\p{L}\p{N}]+$/u;

export function textOf(word: ITossupWord): string {
    return word.word.map((segment) => segment.text).join("").trim();
}

export function coreOf(text: string): string {
    // Keep a possessive with its word ("man's" is still "man")
    return text.replace(leadingPunctuation, "").replace(trailingPunctuation, "").replace(/['’]s$/, "");
}

function clauseEnd(text: string): boolean {
    return /([,;:]|--|—|–)["”’)\]]*$/.test(text);
}

const lettersOnly = (text: string): string => text.toLowerCase().replace(/[^\p{L}]+/gu, "");

/**
 * A note to players ("Note to players: ...", in brackets or not) is for the people answering, not part of what's said
 * about the answer, so it's drawn as it is: no weight, no color. Returns the indexes of the units it covers: from
 * "Note to players" to the closing bracket, or else to the end of its sentence.
 */
function noteUnitIndexes(units: ReadingUnit[]): Set<number> {
    const covered: Set<number> = new Set();
    const textAt = (k: number): string => {
        const unit: ReadingUnit | undefined = units[k];
        if (unit == undefined) {
            return "";
        }
        return unit.kind === "word" ? textOf(unit.word) : unit.kind === "guided" ? unit.words.map(textOf).join(" ") : "";
    };

    for (let k = 0; k < units.length; k++) {
        const first: string = lettersOnly(textAt(k));
        const second: string = lettersOnly(textAt(k + 1));
        const third: string = lettersOnly(textAt(k + 2));
        const isNote: boolean = first === "note" && second === "to" && (third === "players" || third === "the");
        if (!isNote) {
            continue;
        }

        const opening: string = textAt(k).replace(/^[^([]*/, "").charAt(0);
        const closing: string = opening === "(" ? ")" : opening === "[" ? "]" : "";
        // A note in italics ends where they do, even in the middle of a word ("</em><b>Nehemia" with no space)
        const unit: ReadingUnit = units[k];
        const italicNote: boolean =
            closing === "" && unit.kind === "word" && unit.word.word.every((segment) => segment.emphasized);
        const leavesItalics = (j: number): boolean => {
            const at: ReadingUnit = units[j];
            return at.kind === "word" && at.word.word.some((segment) => !segment.emphasized && segment.text.trim().length > 0);
        };
        let end: number = k;
        for (let j = k; j < units.length && j < k + 120; j++) {
            if (italicNote && j > k && leavesItalics(j)) {
                break;
            }

            end = j;
            const text: string = textAt(j);
            if (closing !== "" ? text.replace(/["”’.!?]+$/, "").endsWith(closing) : endsSentence(units, j)) {
                break;
            }
        }

        for (let j = k; j <= end; j++) {
            covered.add(j);
        }
        k = end;
    }

    return covered;
}

/** The words that are read aloud, in order, with where each one ends a clause or a sentence. */
export function readingWords(units: ReadingUnit[]): (IReadingInput & { word: ITossupWord })[] {
    const out: (IReadingInput & { word: ITossupWord })[] = [];
    const notes: Set<number> = noteUnitIndexes(units);
    units.forEach((unit, k) => {
        if (notes.has(k)) {
            return;
        }

        let words: ITossupWord[];
        let guided: boolean[];
        if (unit.kind === "word") {
            // A power marker is not read aloud
            if (unit.isPower || !unit.word.canBuzzOn) {
                return;
            }

            words = [unit.word];
            guided = [false];
        } else if (unit.kind === "guided") {
            words = unit.words;
            guided = unit.anchored;
        } else {
            // A reader directive, or a guide with nothing to sit over
            return;
        }

        const unitEnd: ReadingBoundary = endsSentence(units, k)
            ? /\?["”’)\]]*$/.test(unit.text)
                ? "question"
                : "sentence"
            : clauseEnd(unit.text)
            ? "clause"
            : "none";

        words.forEach((word, index) => {
            const text: string = textOf(word);
            const isLast: boolean = index === words.length - 1;
            out.push({
                word,
                text,
                guided: guided[index] === true,
                italic: word.word.some((segment) => segment.emphasized && segment.text.trim().length > 0),
                boundary: isLast ? unitEnd : clauseEnd(text) ? "clause" : "none",
            });
        });
    });

    return out;
}

function isAcronym(core: string): boolean {
    return /^(\p{Lu}){2,}s?$/u.test(core) || /^(\p{Lu}\.){2,}$/u.test(core);
}

function hasDigit(core: string): boolean {
    return /\p{N}/u.test(core);
}

function startsUpper(core: string): boolean {
    return /^\p{Lu}/u.test(core);
}

/**
 * How to say each word of a tossup, keyed by the word itself. Words that aren't read aloud (power markers, guides,
 * reader directives, the end marker) are left out and drawn as they are.
 */
export function prosodyOf(layout: IReadingLayout): Map<ITossupWord, IWordProsody> {
    const words = readingWords(layout.units);
    const values: IWordProsody[] = trainedProsody(words);
    return new Map(words.map((word, index) => [word.word, values[index]]));
}

const clamp = (value: number): number => Math.max(0, Math.min(1, value));

/**
 * How to say each word, in order: the trained model (ProsodyModel.ts) for what's stressed, what's said lightly, what's
 * said carefully and where a reader breaks without punctuation; the rules for what punctuation and the packet settle
 * (pauses at punctuation, pitch up before a comma and down at a full stop, guided words said with care and kept on
 * the line). On held-out tossups the model beat the rules at every cue it decides here (REPORT.md).
 */
export function trainedProsody(inputs: IReadingInput[]): IWordProsody[] {
    const rules: IWordProsody[] = rulesProsody(inputs);
    const model: IModelProsody[] = modelProsody(inputs);
    const words: IWordProsody[] = inputs.map((input, i) => {
        const m: IModelProsody = model[i];
        const r: IWordProsody = rules[i];

        // What's heavy is what could trip the moderator up (names, foreign and technical words, numbers), not what a
        // reader leans on: the model's guesses at stress read as random
        const careScore: number = Math.max(m.care2, 0.6 * m.care1);
        const stress: number = input.guided ? 1 : clamp((careScore - 0.45) / 0.35);
        const soft: number = stress === 0 ? clamp((0.4 - m.prom1) / 0.3) : 0;
        const care: number = input.guided ? 1 : clamp((careScore - 0.2) / 0.5);

        // Punctuation decides most pauses; the model adds the breaks readers make without it ("...the man / who...")
        let pause: 0 | 1 | 2 = r.pause;
        let gap: number | undefined;
        if (pause === 0 && m.brk1 >= 0.6) {
            pause = 1;
            gap = 0.25;
        }

        const stretch: number = Math.max(care, pause > 0 ? 0.35 : 0);
        let pitch: number = r.pitch;
        if (!input.guided && input.boundary === "none") {
            // A break without punctuation rises like one before a comma, less far; a strongly stressed word lifts
            pitch = pause > 0 ? 0.6 : stress >= 0.8 ? 0.5 : 0;
        }

        return {
            stretch,
            care,
            stress,
            soft,
            pitch,
            pause,
            ...(gap != undefined ? { gap } : {}),
            ...(input.guided ? { guided: true } : {}),
        };
    });

    // Every risky word counts, however many share a phrase, and a name's words are drawn alike without being set apart
    // as names
    markNames(inputs, words, true);
    for (const word of words) {
        delete word.name;
    }
    leaveFormulaPlain(inputs, words);
    return words;
}

// Particles inside a name ("Leonardo da Vinci", "Pierre de Marivaux"), and capitalized words that never start one
const nameParticles: Set<string> = new Set("van von de da di du del della der den la le al ibn bin y of".split(" "));

function isNameWord(inputs: IReadingInput[], i: number): boolean {
    const input: IReadingInput = inputs[i];
    if (input.guided || input.italic) {
        return true;
    }

    const core: string = coreOf(input.text);
    const lower: string = core.toLowerCase();
    if (!startsUpper(core) || functionWords.has(lower) || answerPointers.has(lower) || core === "I") {
        return false;
    }

    // A capital at the start of a sentence is only a name if the next word has one too ("Clive Bell's...")
    const previous: IReadingInput | undefined = inputs[i - 1];
    const sentenceStart: boolean =
        previous == undefined || previous.boundary === "sentence" || previous.boundary === "question";
    return !sentenceStart || (inputs[i + 1] != undefined && startsUpper(coreOf(inputs[i + 1].text)));
}

/**
 * Names and multi-word terms ("Clive Bell's", "Lucius Opimius", "senatus consultum ultimum", "Critique of
 * Judgment") are said as one unit: the same care, the same weight, one color. Without this the model's stress on the
 * surname turned half a name blue and half teal. A run is consecutive name words (capitalized, italic or guided, with
 * particles like "de" between them) and no pause inside; it's drawn as a unit when it has two or more words or its one
 * word needs care anyway.
 */
function markNames(inputs: IReadingInput[], words: IWordProsody[], fullStress = false): void {
    let i = 0;
    while (i < inputs.length) {
        if (!isNameWord(inputs, i)) {
            i++;
            continue;
        }

        let end: number = i;
        while (end + 1 < inputs.length && inputs[end].boundary === "none" && words[end].pause === 0) {
            const next: number = end + 1;
            if (isNameWord(inputs, next)) {
                end = next;
                continue;
            }

            // A particle joins the run only when a name word follows it
            const particle: boolean = nameParticles.has(coreOf(inputs[next].text).toLowerCase());
            if (particle && next + 1 < inputs.length && inputs[next].boundary === "none" && isNameWord(inputs, next + 1)) {
                end = next + 1;
                continue;
            }

            break;
        }

        const run: IWordProsody[] = words.slice(i, end + 1);
        const care: number = Math.max(...run.map((word) => word.care));
        if (run.length >= 2 || care >= 0.5) {
            const unitCare: number = Math.max(care, 0.6);
            const unitStress: number = (fullStress ? 1 : 0.5) * Math.max(...run.map((word) => word.stress));
            for (const word of run) {
                word.care = word.guided ? 1 : unitCare;
                word.stretch = Math.max(word.care, word.pause > 0 ? 0.35 : 0);
                word.stress = unitStress;
                word.soft = 0;
                word.name = true;
                if (!word.guided && word.pitch === 0.5) {
                    word.pitch = 0;
                }
            }
        }

        i = end + 1;
    }
}

/**
 * "For 10 points" and "For 10 points each" are a standard part of every question, not something to lean on or take
 * care over: no color, weight, width or pitch. The room after it, where its comma is, stays.
 */
function leaveFormulaPlain(inputs: IReadingInput[], words: IWordProsody[]): void {
    const core = (i: number): string => coreOf(inputs[i].text).toLowerCase();
    for (let i = 0; i + 2 < inputs.length; i++) {
        if (core(i) !== "for" || (core(i + 1) !== "10" && core(i + 1) !== "ten") || core(i + 2) !== "points") {
            continue;
        }

        const end: number = i + 3 < inputs.length && core(i + 3) === "each" ? i + 3 : i + 2;
        for (let j = i; j <= end; j++) {
            const word: IWordProsody = words[j];
            word.stress = 0;
            word.soft = 0;
            word.care = 0;
            word.stretch = 0;
            word.pitch = 0;
            delete word.name;
        }
    }
}

/** The hand-written rules: how to say each word, in order */
export function rulesProsody(inputs: IReadingInput[]): IWordProsody[] {
    const words: IReadingWord[] = inputs.map((input) => {
        const core: string = coreOf(input.text);
        return { ...input, core, lower: core.toLowerCase() };
    });
    const result: IWordProsody[] = [];
    const stress: number[] = words.map(() => 0);

    // What the question asks for: "this" and the noun after it ("this author", "this man's", "these particles"),
    // through one adjective ("this Russian composer") or a "type of" ("this type of reaction")
    for (let i = 0; i < words.length; i++) {
        if (!answerPointers.has(words[i].lower) || words[i].boundary !== "none") {
            continue;
        }

        stress[i] = Math.max(stress[i], 0.6);
        let j: number = i + 1;
        let taken = 0;
        while (j < words.length && taken < 4) {
            const next: IReadingWord = words[j];
            if (functionWords.has(next.lower) || next.core.length === 0 || (taken > 0 && cannotBeHead(next))) {
                break;
            }

            stress[j] = 1;
            taken++;
            if (next.boundary !== "none" || /['’]s$/.test(next.text.replace(trailingPunctuation, ""))) {
                break;
            }

            // "type of X": carry on past the "of" to X
            if (ofNouns.has(next.lower) && words[j + 1]?.lower === "of" && words[j + 1].boundary === "none") {
                j += 2;
                continue;
            }

            // Past an adjective (or a year, or a name used as one: "this 1942 Orson Welles film") to its noun; a noun
            // ends it
            if (!describesNext(next)) {
                break;
            }

            j++;
        }
    }

    for (let i = 0; i < words.length; i++) {
        const w: IReadingWord = words[i];
        if (contrastWords.has(w.lower) || /n['’]t$/.test(w.lower)) {
            stress[i] = Math.max(stress[i], 0.8);
        }
    }

    for (let i = 0; i < words.length; i++) {
        const w: IReadingWord = words[i];
        const sentenceStart: boolean = i === 0 || words[i - 1].boundary === "sentence" || words[i - 1].boundary === "question";

        // Slower: the words that are hard to say or easy to mishear
        let stretch = 0;
        if (w.guided) {
            stretch = 1;
        } else if (isAcronym(w.core)) {
            stretch = 0.8;
        } else if (hasDigit(w.core)) {
            stretch = 0.7;
        } else if (w.italic) {
            stretch = 0.35;
        } else if (startsUpper(w.core) && !sentenceStart && w.core !== "I") {
            stretch = 0.5;
        } else if (sentenceStart && startsUpper(w.core) && !functionWords.has(w.lower) && !answerPointers.has(w.lower)) {
            // A capital at the start of a sentence is only a name if the next word has one too: "Charlotte Perriand
            // helped...", not "Writings about..."
            const next: IReadingWord | undefined = words[i + 1];
            if (w.boundary === "none" && next != undefined && startsUpper(next.core) && !functionWords.has(next.lower)) {
                stretch = 0.5;
            }
        }

        const care: number = stretch;

        // Phrase-final lengthening
        if (w.boundary !== "none") {
            stretch = Math.max(stretch, 0.35);
        }

        // Pitch: up before a comma, down at a period, up at a question mark; a lift on a stressed word. A fall all the
        // way down reads like a subscript, so it goes less far. Words under a guide stay put: moved, they'd leave the
        // guide and its underline behind.
        let pitch = 0;
        if (w.guided) {
            pitch = 0;
        } else if (w.boundary === "clause" || w.boundary === "question") {
            pitch = 1;
        } else if (w.boundary === "sentence") {
            pitch = -0.7;
        } else if (stress[i] >= 1) {
            pitch = 0.5;
        }

        const soft: number = stress[i] === 0 && stretch === 0 && functionWords.has(w.lower) ? 1 : 0;
        const pause: 0 | 1 | 2 = w.boundary === "clause" ? 1 : w.boundary === "none" ? 0 : 2;
        result.push({ stretch, care, stress: stress[i], soft, pitch, pause });
    }

    return result;
}

/** How far each cue goes, by mode, in em of the question text */
export interface IProsodyScale {
    letterSpacing: number;
    stroke: number;
    pitch: number;
    shortPause: number;
    longPause: number;
    // With the variable font: how many percentage points of width a full stretch adds, and how many weight units
    // (400 is regular, 700 bold) a full stress adds
    width: number;
    weight: number;
}

export function prosodyScale(mode: ProsodyMode): IProsodyScale | undefined {
    switch (mode) {
        case "subtle":
            return { letterSpacing: 0.05, stroke: 0.025, pitch: 0.1, shortPause: 0.2, longPause: 0.45, width: 12, weight: 300 };
        case "expressive":
            return { letterSpacing: 0.1, stroke: 0.045, pitch: 0.2, shortPause: 0.35, longPause: 0.8, width: 25, weight: 400 };
        default:
            return undefined;
    }
}

const round = (value: number): number => Math.round(value * 1000) / 1000;

/**
 * Colors for the cues, when they're on: one hue per kind of word, so the reader sees at a glance what to lean on
 * (emphasis) and what to say lightly (quiet). Pauses aren't marked; they're the space after the word.
 * reader's script. Picked to stay clear of the maroon pronunciation anchors and the brown guides.
 */
export interface IProsodyColors {
    emphasis: string;
}

export function prosodyColors(darkMode: boolean): IProsodyColors {
    return darkMode
        ? { emphasis: "#4fd6d2" }
        : { emphasis: "#0b7f86" };
}

/** The inline style that draws a word's prosody. Empty when there's nothing to draw. */
export function prosodyStyle(
    prosody: IWordProsody | undefined,
    scale: IProsodyScale | undefined,
    colors?: IProsodyColors,
    variableFont = false,
    showPitch = true
): IProsodyStyle {
    const style: IProsodyStyle = {};
    if (prosody == undefined || scale == undefined) {
        return style;
    }

    if (colors != undefined) {
        // One hue: teal for the heavy words. Nothing is grayed or faded: little words like "of" are read as much as any
        // other, so they're drawn like any other.
        if (!prosody.name && prosody.stress >= 0.5) {
            style.color = colors.emphasis;
        }
    }

    if (variableFont) {
        // Roboto Flex: duration is the font's own width, volume is its weight. Bold means loud here, so the packet's
        // power bold is not drawn (the score animation shows where the power ends).
        if (prosody.stretch > 0) {
            style.fontStretch = `${round(100 + prosody.stretch * scale.width)}%`;
        }
        // Heavy or not, with nothing in between: a word at a quarter strength looked like a slightly odd regular one.
        // The weakest heavy word is still well bold (the font's weight tops out at 800).
        if (prosody.stress >= 0.5) {
            style.fontWeight = Math.round(400 + (0.6 + 0.4 * prosody.stress) * scale.weight);
        }
    } else {
        if (prosody.stretch > 0) {
            style.letterSpacing = `${round(prosody.stretch * scale.letterSpacing)}em`;
        }

        if (prosody.stress >= 0.5) {
            style.WebkitTextStroke = `${round(prosody.stress * scale.stroke)}em currentColor`;
        }
    }

    if (showPitch && prosody.pitch !== 0) {
        // Relative position moves the word without moving the line it's on
        style.position = "relative";
        style.top = `${round(-prosody.pitch * scale.pitch)}em`;
    }

    // A pause is room after the word, as long as the pause: short at a comma, longer at a stop, shortest where
    // a reader breaks with no punctuation. A guided word's guide follows it, so the room goes after the guide.
    let room = 0;
    if (prosody.pause > 0 && !prosody.guided) {
        const usual: number = prosody.pause === 1 ? scale.shortPause / scale.longPause : 1;
        room = round((prosody.gap ?? usual) * scale.longPause);
    }

    if (room !== 0) {
        style.marginRight = `${round(room)}em`;
    }

    return style;
}

export interface IProsodyStyle {
    color?: string;
    letterSpacing?: string;
    fontStretch?: string;
    fontWeight?: number;
    WebkitTextStroke?: string;
    position?: "relative";
    top?: string;
    marginRight?: string;
}
