import type { IFormattedText } from "../parser/IFormattedText";
import { defaultReaderDirectives } from "../parser/FormattedTextParser";
import type { ITossupWord } from "../state/PacketState";
import { gapKind, GapKind, ISplitCandidate, minimumClueWords, shouldSplit, splitProbability } from "./ClueSplitModel";

// Reading layouts for a tossup: pronunciation guides drawn above the words they cover, and "clue lines", where every
// clue starts a new line and lines break only between phrases. The rules come from the Round 14 reader preview
// ("Split by: Rules"). Nothing here touches the DOM, so it runs in unit tests.

/**
 * One piece of a tossup for layout:
 * - `word`: a buzzable word, or something non-buzzable that reads like one (a power marker)
 * - `guided`: word(s) with a pronunciation guide after them. `words` runs from the first anchored word to the guide;
 *   `anchored` says which of them the guide covers (all of them when the packet has no anchors)
 * - `other`: non-buzzable text kept as it is: a reader directive, or a guide with no word to sit over
 */
export type ReadingUnit = IWordUnit | IGuidedUnit | IOtherUnit;

interface IUnitBase {
    /** Plain text, used to find sentence ends and phrase breaks */
    text: string;
}

export interface IWordUnit extends IUnitBase {
    kind: "word";
    word: ITossupWord;
    isPower: boolean;
}

export interface IGuidedUnit extends IUnitBase {
    kind: "guided";
    words: ITossupWord[];
    anchored: boolean[];
    guideWords: ITossupWord[];
    guide: string;
    /** Text after the guide's closing marker in the same word, like the comma in `(“DOOZ-burk”),` */
    tail: IFormattedText[];
}

export interface IOtherUnit extends IUnitBase {
    kind: "other";
    words: ITossupWord[];
}

export interface IPhrase {
    units: ReadingUnit[];
    /** Fallback breaks inside the phrase, used only when it is wider than the line */
    subs: ReadingUnit[][];
    /** This phrase starts a clue */
    clueStart: boolean;
    /** This phrase starts a clue inside a sentence, so its line carries on the sentence before it */
    midSentence?: boolean;
    end: string;
    n: number;
}

export interface IReadingLayout {
    units: ReadingUnit[];
    /** The end-of-question marker, kept out of the phrases */
    end: ITossupWord | undefined;
}

function wordText(word: ITossupWord): string {
    return word.word.map((segment) => segment.text).join("");
}

function isGuideWord(word: ITossupWord): boolean {
    return !word.canBuzzOn && word.word.length > 0 && word.word[0].pronunciation === true;
}

function isAnchoredWord(word: ITossupWord): boolean {
    return word.word.some((segment) => segment.pronunciationTarget === true && !segment.pronunciation);
}

const directives: Set<string> = new Set(defaultReaderDirectives.map((directive) => directive.toLowerCase()));

/** The guide's own text, without its markers: `(“eev san lo-RON”)` -> `eev san lo-RON` */
export function guideTextOf(raw: string): string {
    return raw
        .trim()
        .replace(/^[([]\s*["“”]?\s*/, "")
        .replace(/\s*["“”]?\s*[)\]]$/, "")
        .trim();
}

/**
 * Groups a tossup's words into layout units. A guide claims the words before it: the packet's anchored words if it
 * has any (YAPP2 `<pg>`), else as many words as the guide has, stopping at punctuation. "Yves Saint Laurent
 * (“eev san lo-RON”)" covers all three names; "this painter, Mondrian (“MON-dree-ahn”)" covers only "Mondrian".
 */
export function buildReadingLayout(words: ITossupWord[], powerMarkers: string[]): IReadingLayout {
    const units: ReadingUnit[] = [];
    let end: ITossupWord | undefined;
    const isPower = (text: string): boolean => {
        const trimmed: string = text.trim();
        return powerMarkers.some((marker) => marker.trim().length > 0 && trimmed.startsWith(marker.trim()));
    };

    for (let i = 0; i < words.length; i++) {
        const word: ITossupWord = words[i];
        if (word.canBuzzOn && word.isLastWord) {
            end = word;
            continue;
        }

        if (!isGuideWord(word)) {
            // "(*)" ends a phrase even in a format without powers, where it's an ordinary word
            const text: string = wordText(word);
            units.push({
                kind: "word",
                word,
                text,
                isPower: (!word.canBuzzOn && isPower(text)) || /^\(\*\)/.test(text.trim()),
            });
            continue;
        }

        // Collect the guide: consecutive guide words. The last one may end with text after the closing marker.
        const guideWords: ITossupWord[] = [word];
        while (i + 1 < words.length && isGuideWord(words[i + 1])) {
            i++;
            guideWords.push(words[i]);
        }

        const last: ITossupWord = guideWords[guideWords.length - 1];
        const tailStart: number = last.word.findIndex((segment) => !segment.pronunciation);
        const tail: IFormattedText[] = tailStart >= 0 ? last.word.slice(tailStart) : [];
        const tailText: string = tail.map((segment) => segment.text).join("");
        const raw: string = guideWords
            .map((guideWord) =>
                guideWord.word
                    .filter((segment) => segment.pronunciation)
                    .map((segment) => segment.text)
                    .join("")
            )
            .join(" ");

        const guide: string = guideTextOf(raw);
        if (directives.has(raw.trim().toLowerCase()) || guide.length === 0) {
            units.push({ kind: "other", words: guideWords, text: tailText });
            continue;
        }

        const claimed = claimWords(units, guide);
        if (claimed == undefined) {
            units.push({ kind: "other", words: guideWords, text: tailText });
            continue;
        }

        units.push({
            kind: "guided",
            words: claimed.words,
            anchored: claimed.anchored,
            guideWords,
            guide,
            tail,
            text: claimed.words.map(wordText).join(" ") + tailText,
        });
    }

    return { units, end };
}

/** Takes the words a guide covers off the end of `units`. */
function claimWords(units: ReadingUnit[], guide: string): { words: ITossupWord[]; anchored: boolean[] } | undefined {
    // Anchored words: the last run of them since the previous guide. Words between the run and the guide go with it,
    // so the text stays in order, but only the run is marked.
    let lastAnchored = -1;
    for (let k = units.length - 1; k >= 0; k--) {
        const unit: ReadingUnit = units[k];
        if (unit.kind !== "word") {
            break;
        }

        if (unit.word.canBuzzOn && isAnchoredWord(unit.word)) {
            lastAnchored = k;
            break;
        }
    }

    if (lastAnchored >= 0) {
        let first: number = lastAnchored;
        while (first - 1 >= 0) {
            const previous: ReadingUnit = units[first - 1];
            if (previous.kind !== "word" || !previous.word.canBuzzOn || !isAnchoredWord(previous.word)) {
                break;
            }

            first--;
        }

        const taken = units.splice(first) as IWordUnit[];
        return {
            words: taken.map((unit) => unit.word),
            anchored: taken.map((unit, index) => first + index <= lastAnchored),
        };
    }

    // No anchor: as many words as the guide has, not reaching back past punctuation
    const want: number = Math.max(1, guide.split(/\s+/).length);
    const taken: IWordUnit[] = [];
    while (taken.length < want && units.length > 0) {
        const previous: ReadingUnit = units[units.length - 1];
        if (previous.kind !== "word" || !previous.word.canBuzzOn) {
            break;
        }

        if (taken.length > 0 && /[,.;:!?]["”’)\]]*$/.test(previous.text)) {
            break;
        }

        taken.unshift(units.pop() as IWordUnit);
    }

    return taken.length === 0 ? undefined : { words: taken.map((unit) => unit.word), anchored: taken.map(() => true) };
}

// ---- Phrases (the preview's rule-based splitter) ----

const breakBefore: Set<string> = new Set(
    (
        "that which who whom whose where when while after before because since although though until unless whereas " +
        "to in on at with from by during into through under over without within upon against between among"
    ).split(" ")
);
// Words a phrase shouldn't end on, including the first halves of fixed pairs ("according to", "due to", "such as")
const noEnd: Set<string> = new Set(
    (
        "the a an of to in on at by for with from and or this that these those his her its their as is was were be " +
        "according due owing prior next close thanks such rather"
    ).split(" ")
);
const abbreviation = /^(St|Mr|Mrs|Ms|Dr|Jr|Sr|vs|v|Mt|Ft|Gen|Lt|Col|Capt|Sgt|Rev|ca|c|no|op|vol|etc)\.$/i;
const subBreakBefore: Set<string> = new Set([...breakBefore, "and", "but", "yet"]);

function wc(unit: ReadingUnit): number {
    return unit.kind === "guided" ? Math.max(1, unit.words.length) : 1;
}

function low(text: string): string {
    return text
        .replace(/^[^\p{L}\p{N}*]+/u, "")
        .replace(/[^\p{L}\p{N}]+$/u, "")
        .toLowerCase();
}

function startsUpper(text: string): boolean {
    return /^[^\p{L}\p{N}]*[\p{Lu}\p{N}]/u.test(text);
}

function isPowerUnit(unit: ReadingUnit | undefined): boolean {
    return unit != undefined && unit.kind === "word" && unit.isPower;
}

function endsSentence(units: ReadingUnit[], k: number): boolean {
    const text: string = units[k].text;
    if (!/[.?!]["”’)\]]*$/.test(text)) {
        return false;
    }

    const core: string = text.replace(/["”’)\]]+$/, "");
    if (abbreviation.test(core) || /^(\p{L}\.){2,}$/u.test(core) || isInitial(units, k, core)) {
        return false;
    }

    const next: ReadingUnit | undefined = units[k + 1];
    return next == undefined || startsUpper(next.text) || isPowerUnit(next);
}

// "John F. Kennedy", "W. E. B. Du Bois": a single capital and a period is an initial when it follows a capitalized
// word or another initial, or comes before one. After a lowercase word it ends the sentence: "reflectivity factor Z.
// Before it was used..."
function isInitial(units: ReadingUnit[], k: number, core: string): boolean {
    if (!/^\p{Lu}\.$/u.test(core)) {
        return false;
    }

    const initial = /^\p{Lu}\.$/u;
    const previous: string | undefined = units[k - 1]?.text;
    const next: string | undefined = units[k + 1]?.text;
    return (
        (previous != undefined && (startsUpper(previous) || initial.test(previous))) ||
        (next != undefined && initial.test(next))
    );
}

function endsComma(text: string): boolean {
    return /[,;:]["”’)]*$/.test(text);
}

// Words since the last comma (or the phrase start)
function segmentLength(current: ReadingUnit[]): number {
    let n = 0;
    for (let j = current.length - 1; j >= 0; j--) {
        if (j < current.length - 1 && endsComma(current[j].text)) {
            break;
        }

        n += wc(current[j]);
    }

    return n;
}

function isList(units: ReadingUnit[], k: number, current: ReadingUnit[] | undefined): boolean {
    const next1: ReadingUnit | undefined = units[k + 1];
    const next2: ReadingUnit | undefined = units[k + 2];
    // ", and" ends a list only when the item before it is short ("red, yellow, and blue")
    if (next1 && /^(and|or)$/i.test(low(next1.text))) {
        return current == undefined || segmentLength(current) <= 3;
    }

    if (next1 && endsComma(next1.text)) {
        return true;
    }

    return next2 != undefined && endsComma(next2.text) && !endsSentence(units, k + 1);
}

function wordsToPause(units: ReadingUnit[], k: number): number {
    let n = 0;
    for (let j = k; j < units.length; j++) {
        n += wc(units[j]);
        if (/[,.;:?!]["”’)]*$/.test(units[j].text)) {
            break;
        }
    }

    return n;
}

function lastLow(current: ReadingUnit[]): string {
    return low(current[current.length - 1].text);
}

function isForTenPoints(units: ReadingUnit[], k: number): boolean {
    return (
        units[k].kind === "word" &&
        units[k].text === "For" &&
        units[k + 1] != undefined &&
        /^(10|ten|fifteen|15|20|twenty)$/i.test(units[k + 1].text) &&
        units[k + 2] != undefined &&
        /^points?\b/i.test(units[k + 2].text)
    );
}

/**
 * Splits a tossup into phrases, marking the ones that start a clue: a clue starts after a sentence ends and at "For 10
 * points". Phrases break before joining words and prepositions, after commas that don't sit inside a list, and after
 * the power marker. Short phrases are merged into their neighbours.
 */
export function phrasesOf(units: ReadingUnit[], clueStartsAt?: ReadonlySet<ReadingUnit>): IPhrase[] {
    const out: IPhrase[] = [];
    let current: ReadingUnit[] = [];
    let n = 0;
    let inQuote = false;
    let quoteLength = 0;
    let pendingClueStart = true;
    let clueStart = false;
    let pendingMidSentence = false;
    let midSentence = false;
    const push = (end: string) => {
        if (current.length > 0) {
            out.push({ units: current, subs: [], clueStart, midSentence, end, n });
        }

        current = [];
        n = 0;
    };
    const capStart = (text: string) => /^[^\p{L}]*\p{Lu}/u.test(text);

    for (let k = 0; k < units.length; k++) {
        const unit: ReadingUnit = units[k];
        const isPower: boolean = isPowerUnit(unit);

        // A lone power marker after a sentence end joins the phrase before it
        if (isPower && current.length === 0 && out.length > 0) {
            const previous: IPhrase = out[out.length - 1];
            previous.units.push(unit);
            previous.end = "power";
            continue;
        }

        if (isForTenPoints(units, k)) {
            push("ftp");
            pendingClueStart = true;
            pendingMidSentence = false;
        } else if (clueStartsAt?.has(unit)) {
            // A clue that starts inside a sentence (see clueStartsInsideSentences). The rules may already have
            // ended the phrase here (after a semicolon, say); either way the next phrase starts a clue.
            push("clue");
            pendingClueStart = true;
            pendingMidSentence = true;
        } else if (
            current.length > 0 &&
            unit.kind === "word" &&
            breakBefore.has(low(unit.text)) &&
            n >= 5 &&
            !(inQuote && n < 12) &&
            wordsToPause(units, k) >= 3 &&
            !noEnd.has(lastLow(current))
        ) {
            push("bw");
        } else if (
            current.length > 0 &&
            n >= 22 &&
            !noEnd.has(lastLow(current)) &&
            !(capStart(current[current.length - 1].text) && capStart(unit.text))
        ) {
            push("max");
        }

        if (current.length === 0) {
            clueStart = pendingClueStart;
            midSentence = pendingClueStart && pendingMidSentence;
            pendingClueStart = false;
            pendingMidSentence = false;
        }

        current.push(unit);
        n += wc(unit);
        for (const ch of unit.text) {
            if (ch === "“") {
                inQuote = true;
                quoteLength = 0;
            } else if (ch === "”") {
                inQuote = false;
            } else if (ch === '"') {
                inQuote = !inQuote;
                quoteLength = 0;
            }
        }

        // An unbalanced quote: give up on it
        if (inQuote && ++quoteLength > 25) {
            inQuote = false;
        }

        // The power marker is read like a word: it doesn't end a phrase, so it never leaves a short line behind it
        if (isPower) {
            continue;
        }

        if (!inQuote && endsSentence(units, k)) {
            push("sent");
            pendingClueStart = true;
            pendingMidSentence = false;
            continue;
        }

        if (endsComma(unit.text) && n >= 4 && !inQuote && !isList(units, k, current)) {
            push("comma");
        }
    }

    push("end");

    // Merge short phrases into the one before them...
    const merged: IPhrase[] = [];
    for (const phrase of out) {
        const previous: IPhrase | undefined = merged[merged.length - 1];
        if (phrase.n <= 2 && previous && !phrase.clueStart && previous.end !== "power" && previous.n + phrase.n <= 16) {
            previous.units.push(...phrase.units);
            previous.n += phrase.n;
            previous.end = phrase.end;
            continue;
        }

        merged.push(phrase);
    }

    // ...or, when that can't be done, into the one after
    for (let i = 0; i < merged.length - 1; i++) {
        const phrase: IPhrase = merged[i];
        if (phrase.n <= 2 && phrase.end !== "sent" && phrase.end !== "power" && !merged[i + 1].clueStart) {
            merged[i + 1].units.unshift(...phrase.units);
            merged[i + 1].n += phrase.n;
            merged[i + 1].clueStart = phrase.clueStart;
            merged[i + 1].midSentence = phrase.midSentence;
            merged.splice(i, 1);
            i--;
        }
    }

    for (const phrase of merged) {
        phrase.subs = subsOf(phrase.units);
    }

    return merged;
}

// Fallback break points inside a phrase, used only when the phrase is wider than the line: after any comma, or
// before a joining word, with at least 3 words on each side.
function subsOf(units: ReadingUnit[]): ReadingUnit[][] {
    const total: number = units.reduce((sum, unit) => sum + wc(unit), 0);
    if (total < 7) {
        return [units];
    }

    const out: ReadingUnit[][] = [];
    let current: ReadingUnit[] = [];
    let n = 0;
    let seen = 0;
    for (let k = 0; k < units.length; k++) {
        const unit: ReadingUnit = units[k];
        const rest: number = total - seen;
        const previousIsList: boolean = k >= 1 && endsComma(units[k - 1].text) && isList(units, k - 1, current);
        if (
            current.length > 0 &&
            n >= 3 &&
            rest >= 3 &&
            unit.kind === "word" &&
            subBreakBefore.has(low(unit.text)) &&
            !previousIsList &&
            !noEnd.has(lastLow(current)) &&
            !endsComma(current[current.length - 1].text)
        ) {
            out.push(current);
            current = [];
            n = 0;
        }

        current.push(unit);
        n += wc(unit);
        seen += wc(unit);
        if (endsComma(unit.text) && n >= 3 && total - seen >= 3 && !isList(units, k, current)) {
            out.push(current);
            current = [];
            n = 0;
        }
    }

    if (current.length > 0) {
        out.push(current);
    }

    return out;
}

/**
 * Where a new clue starts inside a sentence, by the clue-split model (ClueSplitModel) run over the rules: at each gap
 * after a comma, semicolon or colon that could start a clause (and before a joining word, relative pronoun or
 * preposition), it asks whether a new clue or self-contained clause starts there. Every line keeps at least six words.
 */
export function clueStartsInsideSentences(units: ReadingUnit[]): Set<ReadingUnit> {
    const starts: Set<ReadingUnit> = new Set();

    // What the rules alone would do: the model reads their breaks as features
    const phraseStarts: Set<ReadingUnit> = new Set();
    const subStarts: Set<ReadingUnit> = new Set();
    for (const [index, phrase] of phrasesOf(units).entries()) {
        if (index > 0) {
            phraseStarts.add(phrase.units[0]);
        }
        for (const sub of phrase.subs.slice(1)) {
            subStarts.add(sub[0]);
        }
    }

    // Each unit's words; a guide's own text isn't read as words, and directives have none
    const tokensOf = (unit: ReadingUnit): string[] => unit.text.split(/\s+/).filter((token) => token.length > 0);

    let sentenceStart = 0;
    for (let k = 0; k < units.length; k++) {
        const endsHere: boolean = endsSentence(units, k) || (k + 1 < units.length && isForTenPoints(units, k + 1));
        if (!endsHere && k < units.length - 1) {
            continue;
        }

        const sentence: ReadingUnit[] = units.slice(sentenceStart, k + 1);
        sentenceStart = k + 1;
        if (sentence.length === 0 || isForTenPoints(units, units.indexOf(sentence[0]))) {
            continue;
        }

        const words: string[][] = sentence.map(tokensOf);
        const total: number = words.reduce((sum, unitWords) => sum + unitWords.length, 0);
        const splits: { unit: ReadingUnit; at: number; p: number }[] = [];
        let at = 0;
        for (let i = 0; i < sentence.length; i++) {
            const gapAt: number = at;
            at += words[i].length;
            if (i === 0 || words[i].length === 0 || isPowerUnit(sentence[i]) || isPowerUnit(sentence[i - 1])) {
                continue;
            }

            const left: string[] = words.slice(0, i).flat();
            const right: string[] = words.slice(i).flat();
            const previous: string | undefined = left[left.length - 1];
            // Never after a word a phrase can't end on: "the last of | which", "a play by this author in | which"
            if (previous == undefined || noEnd.has(low(previous))) {
                continue;
            }

            // Only where the writer paused: a comma, semicolon or colon. A clue line that ends mid-run and a next one
            // starting "when this minority element undergoes..." reads as a sentence broken in two, even where the
            // model is fairly sure a new clause starts (on the hand-labelled gaps: precision 0.93 -> 0.94, recall
            // 0.85 -> 0.78).
            if (!/[,;:]["”’)]*$/.test(previous)) {
                continue;
            }

            const kind: GapKind | undefined = gapKind(previous, right[0]);
            if (kind == undefined) {
                continue;
            }

            const candidate: ISplitCandidate = {
                left,
                right,
                kind,
                rulesPhrase: phraseStarts.has(sentence[i]),
                rulesSub: subStarts.has(sentence[i]),
            };
            if (shouldSplit(candidate)) {
                splits.push({ unit: sentence[i], at: gapAt, p: splitProbability(candidate) });
            }
        }

        // Each gap was judged on its own, so two can sit a word apart ("in | which"). Keep the surest first, and only
        // splits that leave every line of the sentence at least minimumClueWords long.
        const kept: number[] = [0, total];
        for (const split of splits.sort((a, b) => b.p - a.p)) {
            if (kept.every((position) => Math.abs(split.at - position) >= minimumClueWords)) {
                kept.push(split.at);
                starts.add(split.unit);
            }
        }
    }

    return starts;
}

/**
 * The clue lines for a tossup: a clue starts at each sentence and at "For 10 points", and, with
 * `splitInsideSentences`, wherever the clue-split model finds one inside a sentence.
 */
export function clueLinesOf(units: ReadingUnit[], splitInsideSentences: boolean): IPhrase[][] {
    return cluesOf(phrasesOf(units, splitInsideSentences ? clueStartsInsideSentences(units) : undefined));
}

/** Groups phrases into clues, one per line. */
export function cluesOf(phrases: IPhrase[]): IPhrase[][] {
    const clues: IPhrase[][] = [];
    for (const phrase of phrases) {
        if (phrase.clueStart || clues.length === 0) {
            clues.push([]);
        }

        clues[clues.length - 1].push(phrase);
    }

    return clues;
}

/** A guide split into syllables, with the stressed ones (all capitals, 2+ letters) marked. Hyphens become "·". */
export function guideSyllables(guide: string): { text: string; stressed: boolean }[] {
    return guide
        .split(/([- ])/)
        .filter((part) => part.length > 0)
        .map((part) => {
            if (part === "-") {
                return { text: "·", stressed: false };
            }

            return {
                text: part,
                stressed: part.length >= 2 && /\p{Lu}/u.test(part) && part === part.toUpperCase(),
            };
        });
}
