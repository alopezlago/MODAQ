import * as FormattedTextParser from "../parser/FormattedTextParser";
import { Bonus, ITossupWord, Tossup } from "../state/PacketState";
import { IGameFormat } from "../state/IGameFormat";
import {
    buildReadingLayout,
    endsSentence,
    isAnchoredWord,
    nameParticles,
    ReadingUnit,
    smallWords,
    syllablesOf,
    symbolKind,
    wordText,
} from "./ClueLines";

// Packets give a pronunciation guide once, usually in a bonus's lead-in, and not on later mentions. This writes the
// guide into the question's text after every other mention, so each view draws it like one the packet has. Only what's
// on screen changes: the packet, buzz points and exports keep the original text.

/** What a guide covers, or part of a name it covers ("Goethe" out of "Johann Wolfgang von Goethe") */
interface ITerm {
    words: string[];
    /** The guide with its markers, as it's written into the text */
    guide: string;
    isPart: boolean;
    /** The guide says the 's, so it only fits other possessives */
    isPossessive: boolean;
    /** The packet marks which words the guide covers */
    isAnchored: boolean;
    /** Capitalized only because it starts a sentence, perhaps */
    startsSentence: boolean;
    /** Which of the question's texts it's in, and where */
    order: number;
}

interface ITextToken {
    text: string;
    /** Where each character is in the text with its tags */
    offsets: number[];
}

const tagRegex = /<\/?(?:em|req|b|u|sub|sup|pg)>/gi;
const closingTags = /^(?:<\/(?:em|req|b|u|sub|sup|pg)>)+/i;
// Notes in a guide's markers that aren't about how one word sounds
const instruction = /^(?:(?:read|pause|emphasi[sz]e|spell|pronounced?|slowly|accept|prompt|moderator|reader)(?=[\s:]|$)|(?:note|say) (?:that|to|it|each|this|the)\b|do not\b|don['’]t\b)/i;
// Can come before a name without being part of it, though it's capitalized at the start of a sentence
const beforeName: Set<string> = new Set(
    "when while where after before because since although though until unless if like unlike during both among between against".split(
        " "
    )
);

/** A tossup's words, with its guides repeated on every mention. Buzz points are the same as in tossup.getWords. */
export function getWordsWithRepeatedGuides(tossup: Tossup, format: IGameFormat): ITossupWord[] {
    const words: ITossupWord[] = tossup.getWords(format);
    const question: string = repeatGuides([tossup.question], [], format)[0];
    if (question === tossup.question) {
        return words;
    }

    // Buzz points are word numbers, so the words that count can't change
    const repeated: ITossupWord[] = new Tossup(question, tossup.answer).getWords(format);
    const buzzable = (all: ITossupWord[]): string[] => all.filter((word) => word.canBuzzOn).map(wordText);
    const before: string[] = buzzable(words);
    const after: string[] = buzzable(repeated);
    // A comma or period after a word moves to after its guide
    return after.length === before.length && before.every((text, index) => text.startsWith(after[index]))
        ? repeated
        : words;
}

/** A bonus's lead-in and parts, with its guides repeated on every mention. Guides in answer lines count too. */
export function getBonusTextWithRepeatedGuides(bonus: Bonus, format: IGameFormat): IBonusText {
    const [leadin, ...parts] = repeatGuides(
        [bonus.leadin, ...bonus.parts.map((part) => part.question)],
        bonus.parts.map((part) => part.answer),
        format
    );
    return { leadin, parts };
}

export interface IBonusText {
    leadin: string;
    parts: string[];
}

/** Text that isn't a tossup, as layout units. Each word's textIndex is its place among the text's words. */
export function toReadingUnits(text: string, format: IGameFormat): ReadingUnit[] {
    const words: ITossupWord[] = FormattedTextParser.splitFormattedTextIntoWords(text, {
        pronunciationGuideMarkers: format.pronunciationGuideMarkers,
    })
        .filter((word) => word.some((segment) => segment.text.trim() !== ""))
        .map((word, index) =>
            word[0].pronunciation === true
                ? { word, textIndex: index, nonWordIndex: index, canBuzzOn: false }
                : { word, textIndex: index, wordIndex: index, isLastWord: false, canBuzzOn: true }
        );
    return buildReadingLayout(words, []).units;
}

/**
 * Repeats guides across the texts of one question. Guides in alsoFrom (answer lines) are used, but nothing is added
 * there.
 */
export function repeatGuides(texts: string[], alsoFrom: string[], format: IGameFormat): string[] {
    const units: ReadingUnit[][] = texts.map((text) => toReadingUnits(text, format));
    const terms: ITerm[] = [
        ...units.flatMap((textUnits, index) => termsOf(textUnits, index)),
        // Last, so a guide in the question itself comes first
        ...alsoFrom.flatMap((text, index) => termsOf(toReadingUnits(text, format), texts.length + index)),
    ];
    return terms.length === 0 ? texts : texts.map((text, index) => addGuides(text, units[index], terms, index));
}

// Room for every word of one text between the order of one text and the next
const orderPerText = 100000;

function termsOf(units: ReadingUnit[], textIndex: number): ITerm[] {
    const terms: ITerm[] = [];
    units.forEach((unit, index) => {
        if (unit.kind !== "guided" || !isRepeatable(unit.guide)) {
            return;
        }

        const covered: ITossupWord[] = unit.words.filter((_, i) => unit.anchored[i]);
        const texts: string[] = covered.map(wordText);
        const raw: string = unit.guideWords
            .map((word) =>
                word.word
                    .filter((segment) => segment.pronunciation)
                    .map((segment) => segment.text)
                    .join("")
            )
            .join(" ")
            .trim();
        const guideAt: number = raw.indexOf(unit.guide);
        // Without quotes, anything in parentheses can be read as a guide: "(1943)", "(his wife)"
        if (guideAt < 0 || raw.includes("<") || (!/["“”]/.test(raw) && !/\p{L}-\p{L}|\p{Lu}{2}/u.test(raw))) {
            return;
        }

        const words: string[] = coresOf(texts);
        const isPossessive: boolean = possessive.test(coreOf(texts[texts.length - 1])) && /[sz]$/i.test(unit.guide);
        const base = {
            isPossessive,
            isAnchored: covered.some(isAnchoredWord),
            order: textIndex * orderPerText + covered[0].textIndex,
        };
        const previous: string | undefined = index > 0 ? coreOf(units[index - 1].text) : undefined;
        if (words.length > 1 || (isWorthRepeating(words[0]) && previous !== words[0] && fits(words[0], unit.guide))) {
            terms.push({
                ...base,
                words,
                guide: raw,
                isPart: false,
                startsSentence: index === 0 || endsSentence(units, index - 1),
            });
        }

        // A later mention is often only the last name. The guide has a piece for it when it has one for each word, each
        // about as long as its word.
        const pieces: string[] = unit.guide.split(/\s+/);
        if (
            words.length === 1 ||
            pieces.length !== words.length ||
            pieces.includes("or") ||
            // "Darius I (“the first”)" says nothing about "Darius"
            (pieces[0] === "the" && words[0].toLowerCase() !== "the") ||
            pieces.some((piece, i) => Math.abs(guideSyllableCount(piece) - wordSyllableCount(words[i])) > 1)
        ) {
            return;
        }

        for (let start = 0; start < words.length; start++) {
            for (let end = start + 1; end <= words.length; end++) {
                const part: string[] = words.slice(start, end);
                if (part.length === words.length || !isNamePart(part[0]) || !isNamePart(part[part.length - 1])) {
                    continue;
                }

                terms.push({
                    ...base,
                    isPossessive: isPossessive && end === words.length,
                    words: part,
                    guide:
                        raw.slice(0, guideAt) +
                        pieces.slice(start, end).join(" ") +
                        raw.slice(guideAt + unit.guide.length),
                    isPart: true,
                    startsSentence: false,
                });
            }
        }
    });

    return terms;
}

function addGuides(text: string, units: ReadingUnit[], terms: ITerm[], textIndex: number): string {
    const tokens: ITextToken[] = tokensOf(text);
    const insertions: { at: number; text: string }[] = [];
    for (let k = 0; k < units.length; k++) {
        const match: { term: ITerm; last: number } | undefined = findTerm(units, k, terms, textIndex);
        if (match == undefined) {
            continue;
        }

        const { term, last } = match;
        const first: ITossupWord | undefined = wordAt(units, k);
        const final: ITossupWord | undefined = wordAt(units, last);
        k = last;
        const firstToken: ITextToken | undefined = first && tokens[first.textIndex];
        const finalToken: ITextToken | undefined = final && tokens[final.textIndex];
        // The parser and this count words the same way; if they ever don't, leave the text alone
        if (
            first == undefined ||
            final == undefined ||
            firstToken?.text !== wordText(first) ||
            finalToken?.text !== wordText(final)
        ) {
            continue;
        }

        // After the word and a closing quote, before a comma
        const core: string = coreOf(finalToken.text);
        const coreEnd: number = finalToken.text.indexOf(core) + core.length;
        const closers: number = finalToken.text.slice(coreEnd).match(/^["”’')\]]+/)?.[0].length ?? 0;
        let at: number = finalToken.offsets[coreEnd + closers - 1] + 1;
        const isMarked: boolean = term.isAnchored && !isAnchoredWord(first) && !isAnchoredWord(final);
        if (isMarked) {
            insertions.push({ at: firstToken.offsets[firstToken.text.indexOf(coreOf(firstToken.text))], text: "<pg>" });
            insertions.push({ at, text: "</pg>" });
        }

        at += text.slice(at).match(closingTags)?.[0].length ?? 0;
        insertions.push({ at, text: " " + term.guide });
    }

    let result = "";
    let from = 0;
    for (const insertion of insertions) {
        result += text.slice(from, insertion.at) + insertion.text;
        from = insertion.at;
    }

    return result + text.slice(from);
}

/** The longest term mentioned at this unit, with the guide last seen before it if the question has several for it */
function findTerm(
    units: ReadingUnit[],
    k: number,
    terms: ITerm[],
    textIndex: number
): { term: ITerm; last: number } | undefined {
    const start: ITossupWord | undefined = wordAt(units, k);
    if (start == undefined) {
        return undefined;
    }

    const order: number = textIndex * orderPerText + start.textIndex;
    let best: ITerm | undefined;
    for (const term of terms) {
        if (!isMention(units, k, term)) {
            continue;
        }

        if (
            best == undefined ||
            term.words.length > best.words.length ||
            (term.words.length === best.words.length &&
                ((best.isPart && !term.isPart) || (best.isPart === term.isPart && term.order < order)))
        ) {
            best = term;
        }
    }

    return best && { term: best, last: k + best.words.length - 1 };
}

function isMention(units: ReadingUnit[], k: number, term: ITerm): boolean {
    const last: number = k + term.words.length - 1;
    const texts: string[] = [];
    for (let i = k; i <= last; i++) {
        const word: ITossupWord | undefined = wordAt(units, i);
        if (word == undefined || (i < last && /[,;:!?"”)]$/.test(wordText(word)))) {
            return false;
        }

        texts.push(wordText(word));
    }

    const words: string[] = coresOf(texts);
    if (
        !words.every((word, i) => isSameWord(word, term.words[i], term.startsSentence && i === 0)) ||
        (term.isPossessive && !possessive.test(coreOf(texts[texts.length - 1])))
    ) {
        return false;
    }

    // Something in parentheses already follows it
    const next: ReadingUnit | undefined = units[last + 1];
    if (next?.kind === "other") {
        return false;
    }

    // "Charles" from "Charles Baudelaire" isn't the one in "Charles Dickens"
    if (term.isPart) {
        const previous: ReadingUnit | undefined = units[k - 1];
        const endsHere: boolean = /[^\p{L}\p{N}]$/u.test(texts[texts.length - 1]);
        if (next != undefined && !endsHere && !possessive.test(texts[texts.length - 1]) && isInName(next.text)) {
            return false;
        }

        if (previous != undefined && !/[^\p{L}\p{N}]$/u.test(previous.text) && isInName(previous.text)) {
            return false;
        }
    }

    return true;
}

function isInName(text: string): boolean {
    const core: string = coreOf(text);
    const lower: string = core.toLowerCase();
    return nameParticles.has(lower) || (/^\p{Lu}/u.test(core) && !smallWords.has(lower) && !beforeName.has(lower));
}

function wordAt(units: ReadingUnit[], index: number): ITossupWord | undefined {
    const unit: ReadingUnit | undefined = units[index];
    return unit != undefined && unit.kind === "word" && unit.word.canBuzzOn && !unit.isPower ? unit.word : undefined;
}

// The guide is for the name before these: "Ybor City (“EE-bor”)", "Feigenbaum constant (“FAI-gun-baum”)"
const genericNouns: Set<string> = new Set(
    "people peoples culture family school form cell area group groups law effect equation principle constant method reaction incident war battle caliphate major minor city river lake sea bay island islands mountain mountains street square church cathedral palace castle temple university school museum county province dynasty empire theorem".split(
        " "
    )
);

const possessive = /['’]s$/;

/** A word without the punctuation around it. Symbols keep theirs: "D′′", "f(x)=y" */
function coreOf(text: string): string {
    const core: string = text.replace(/^["“‘'(\[]+/, "").replace(/[,.;:!?"”)\]…—–]+$/, "");
    return symbolKind(core) === "spoken" ? core : core.replace(/['’]$/, "");
}

/** The words to compare: only the last one's 's doesn't matter ("Goethe’s Faust" isn't "Goethe Faust") */
function coresOf(texts: string[]): string[] {
    return texts.map((text, index) => {
        const core: string = coreOf(text).normalize("NFC");
        return (index === texts.length - 1 ? core.replace(possessive, "") : core).replace(/’/g, "'");
    });
}

// Case matters ("Polish", "Job"), except for a capital that only starts a sentence
function isSameWord(word: string, termWord: string, termMayBeLowercase: boolean): boolean {
    const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);
    return word === termWord || lowerFirst(word) === termWord || (termMayBeLowercase && word === lowerFirst(termWord));
}

function isWorthRepeating(word: string): boolean {
    // One letter is a variable, and its guide is often for a whole expression: "n! (“n factorial”)"
    return (
        word.length > 1 &&
        /\p{L}/u.test(word) &&
        !smallWords.has(word.toLowerCase()) &&
        !genericNouns.has(word.toLowerCase()) &&
        !/^[IVXLC]+$/.test(word)
    );
}

/** Whether a guide could be for this word alone. Some are for more than the word they follow: "SU(2) × U(1)" */
function fits(word: string, guide: string): boolean {
    const syllables: number = guide.split(/\s+/).reduce((sum, piece) => sum + guideSyllableCount(piece), 0);
    switch (symbolKind(word)) {
        case "spoken":
            return syllables <= 2 * word.replace(/[^\p{L}\p{N}]/gu, "").length + 1;
        case "capitals":
            return true;
        default: {
            // "Le Passé simple (“luh pah-SAY SAWMP-luh”)": a phrase's guide isn't for an ordinary word that ends it
            if (/^\p{Ll}+$/u.test(word) && /\s/.test(guide.replace(/["“”]?\s+or\s+["“”]?/g, ""))) {
                return false;
            }

            // Alternatives, "“tek-NEE” or “tek-NAY”", are each about the word's length
            const alternatives: number = guide.split(/\bor\b/).length;
            // Vowels in a row can each be a syllable: "Kilauea", "Laocoön"
            const vowels: number =
                withoutAccents(word)
                    .replace(/([aeiou])\1/gi, "$1")
                    .match(/[aeiouy]/gi)?.length ?? 0;
            const expected: number = Math.max(wordSyllableCount(word), vowels);
            return syllables / alternatives < Math.max(2 * expected, expected + 2);
        }
    }
}

function isNamePart(word: string): boolean {
    return word.length > 2 && /^\p{Lu}/u.test(word) && isWorthRepeating(word) && !nameParticles.has(word.toLowerCase());
}

function isRepeatable(guide: string): boolean {
    return /\p{L}/u.test(guide) && !instruction.test(guide);
}

function guideSyllableCount(piece: string): number {
    return piece.split(/[-·‧]+/).filter((syllable) => syllable.length > 0).length;
}

function wordSyllableCount(word: string): number {
    return withoutAccents(word)
        .split(/[-–]/)
        .reduce((sum, part) => sum + syllablesOf(part), 0);
}

function withoutAccents(text: string): string {
    return text.normalize("NFD").replace(/\p{M}/gu, "");
}

/** The text's words, tags left out, with where they are */
function tokensOf(text: string): ITextToken[] {
    const tokens: ITextToken[] = [];
    let current: ITextToken | undefined;
    const add = (from: number, to: number): void => {
        for (let i = from; i < to; i++) {
            if (/\s/.test(text[i])) {
                current = undefined;
                continue;
            }

            if (current == undefined) {
                current = { text: "", offsets: [] };
                tokens.push(current);
            }

            current.text += text[i];
            current.offsets.push(i);
        }
    };

    let from = 0;
    for (const match of text.matchAll(tagRegex)) {
        const at: number = match.index ?? 0;
        add(from, at);
        from = at + match[0].length;
    }

    add(from, text.length);
    return tokens;
}
