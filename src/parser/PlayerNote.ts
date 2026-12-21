import he from "he";

// Finds the note to players at the start of a tossup ("Description acceptable.", "Note to players: two answers
// required."), for a host that shows it to the players while the tossup is read. The wording rules started as QEMS's
// (_DIRECTIVE_CORE in qsub/utils.py) and were widened against the hsquizbowl.org packet archive.
//
// Showing players something that wasn't meant for them is far worse than missing a note, so whenever the text is
// unclear nothing is returned. In particular, a question with a note to the moderator anywhere in it has no note for
// players, even if one is written beside it: where one ends and the other starts isn't reliable.

// Where italics start and end, kept while the rest of the markup goes: a note in italics ends where they do.
const italicsStart = "\u0001";
const italicsEnd = "\u0002";
const marks = /[\u0001\u0002]/g;

// Longer than this and it's more likely the question itself than a note.
const maximumNoteLength = 240;
const maximumPlainNoteLength = 100;

const readerWords = "moderators?|mods?|readers?|quiz ?masters?|hosts?|emcees?|proctors?|staff(?:ers?)?|officials?|editors?";

// "moderator" on its own is enough. It costs a note now and then (a tossup on neutron moderators).
const moderatorNotes: RegExp[] = [
    /\bmoderators?\b/i,
    new RegExp(`\\bnotes?\\s*(?:to|for)\\b[^.:]{0,60}\\b(?:${readerWords})\\b`, "i"),
    new RegExp(`\\b(?:${readerWords})(?:['’]s?)?\\s+(?:notes?|instructions?)\\b`, "i"),
    /\b(?:not|never|don['’]t)\s+(?:to\s+)?(?:be\s+)?read\b/i,
];

// Instructions for whoever is reading, in or right after the notes at the start, whoever they say they're for
const readingInstruction =
    /\b(?:read|check|see|consult)\b[^.]{0,40}\b(?:answer ?lines?|answers?|slowly|carefully|notes?|question|tossup|first line)\b|\bpronounc|\bpronunciation/i;

const playerAddress =
    /^notes?\s*(?:to|for)\s+(?:all\s+|the\s+|both\s+)*(?:players?|teams?|contestants?|competitors?|students?)\b\s*(?:\((?:to be )?read (?:aloud|out loud)\)|,?\s*to be read (?:aloud|out loud))?\s*[:,.\-–—]*\s*/i;
const bareAddress = /^(?:(?:players?\s+)?notes?|warning)\s*[:\-–—]\s*/i;

const requirement = "(?:(?:un)?acceptable|accepted|required|needed|allowed|sufficient)";
// What a note with nobody named in it looks like. Each is tested against one whole sentence.
const plainNotes: RegExp[] = [
    new RegExp(
        `^(?:(?!the\\b)[\\w-]+ ){0,6}(?:descriptions?|answers?)\\s+(?:is |are |will be )?(?:also |not )?${requirement}` +
            "(?=$|[,;(]| (?:but|if|for|unless|until|in|and|with|as)\\b)",
        "i"
    ),
    // Any other words ("Composer and genre required."), so only the two verbs that notes nearly always use
    /^(?:(?!the\b)[\w-]+,? ){1,9}(?:(?:un)?acceptable|required|needed)(?: until read)?$/i,
    /^you (?:will )?have (?:\d+|ten|fifteen|twenty|thirty|sixty) seconds\b/i,
];
// A sentence of the question that happens to end in "required"
const clueWords = /\b(?:this|these|that|those|it|its|he|his|she|her|they|their|one of|was|were|no)\b/i;

const sentenceStart = "[\\s\"“‘'(\\[]*[\\p{Lu}\\p{N}]";
const sentenceEnd = new RegExp(`[.!?]+["”’]*(?=$|${sentenceStart})`, "gu");
const abbreviation = /\b(?:i\.e|e\.g|vs|etc|st|dr|mr|mrs|ms|no|vol|[A-Z])\.$/;
// "Two answers required A ruler of...": the full stop was left out
const missingFullStop = new RegExp(`\\b${requirement}\\b\\s*[:;,\\-–—]?(?=\\s+["“]?\\p{Lu})`, "iu");
const missingFullStopCaseSensitive = /^\s+["“]?\p{Lu}/u;
// ...which only a note's own words can show: "Congress required Catholics to..." is a clue
const noteWords = /\b(?:answers?|descriptions?|names?|terms?|titles?|phrases?)\b/i;

function toText(html: string): string {
    const text: string = html
        .replace(/\\N/g, " ")
        .replace(/<(?:em|i)(?:\s[^>]*)?>/gi, italicsStart)
        .replace(/<\/(?:em|i)\s*>/gi, italicsEnd)
        .replace(/<(?:br|p|\/p|div|\/div)\b[^>]*>/gi, " ")
        .replace(/<[^>]*>/g, "");
    return he
        .decode(text)
        .replace(/\s+/g, " ")
        .trim();
}

function plain(text: string): string {
    return text.replace(marks, "").replace(/\s+/g, " ").trim();
}

// The index just past the bracket closing the one at the start, or -1
function closingIndex(text: string): number {
    const open: string = text.charAt(0);
    const close: string = open === "(" ? ")" : "]";
    let depth = 0;
    for (let i = 0; i < text.length; i++) {
        const c: string = text.charAt(i);
        depth += c === open ? 1 : c === close ? -1 : 0;
        if (depth === 0) {
            return i + 1;
        }
    }
    return -1;
}

// The length of the sentence at the start of the text (with its punctuation). In italics, it ends where they do at the
// latest.
function sentenceLength(text: string, inItalics: boolean, isAddressed: boolean): number {
    let length: number = text.length;
    const unmarked: string = text.replace(marks, " "); // same length, so the indexes hold

    sentenceEnd.lastIndex = 0;
    for (let m = sentenceEnd.exec(unmarked); m != undefined; m = sentenceEnd.exec(unmarked)) {
        const end: number = m.index + m[0].length;
        if (!abbreviation.test(unmarked.substring(0, end))) {
            length = end;
            break;
        }
    }

    const missing: RegExpExecArray | null = missingFullStop.exec(unmarked.substring(0, length));
    if (missing != undefined && (isAddressed || noteWords.test(unmarked.substring(0, missing.index)))) {
        const end: number = missing.index + missing[0].length;
        // The pattern ignores case for "REQUIRED", so the capital after it is checked again here
        if (missingFullStopCaseSensitive.test(unmarked.substring(end))) {
            // In a note all in capitals the next word says nothing
            const isShouted: boolean = /REQUIRED|ACCEPTABLE|ACCEPTED|NEEDED|ALLOWED|SUFFICIENT/.test(missing[0]);
            if (!isShouted || !/^\s+["“]?\p{Lu}{2}/u.test(unmarked.substring(end))) {
                length = end;
            }
        }
    }

    if (inItalics) {
        const end: number = text.indexOf(italicsEnd);
        if (end > 0 && plain(text.substring(0, end)) !== "") {
            length = Math.min(length, end);
        }
    }

    return length;
}

function isPlainNote(sentence: string): boolean {
    const text: string = sentence.replace(/[\s.!?:;,]+$/, "");
    return (
        text.length <= maximumPlainNoteLength &&
        !clueWords.test(text) &&
        plainNotes.some((pattern) => pattern.test(text))
    );
}

function tidy(note: string): string {
    const text: string = plain(note).replace(/^[\s:,\-–—]+|[\s:;,\-–—]+$/g, "");
    if (text === "") {
        return "";
    }
    const capitalized: string = text.charAt(0).toUpperCase() + text.substring(1);
    return /[.!?]["”’)]*$/.test(capitalized) ? capitalized : capitalized + ".";
}

/** Whether the question has a note to the moderator (or whoever is reading) anywhere in it. */
export function hasModeratorNote(question: string): boolean {
    const text: string = plain(toText(question));
    return moderatorNotes.some((pattern) => pattern.test(text));
}

/**
 * The notes to players at the start of a tossup, as plain text without the "Note to players:", or undefined if there
 * are none or it isn't certain that they're for the players.
 */
export function getPlayerNote(question: string): string | undefined {
    if (hasModeratorNote(question)) {
        return undefined;
    }
    const read: { notes: string[]; rest: string } | undefined = readNotes(question);
    const joined: string = read == undefined ? "" : read.notes.join(" ");
    return joined === "" || joined.length > maximumNoteLength ? undefined : joined;
}

/**
 * The tossup's text after any notes to players at its start, as plain text (no markup), or undefined when it isn't
 * clear where the notes end. Notes in brackets that aren't for players are left in.
 */
export function getQuestionAfterNotes(question: string): string | undefined {
    const read: { notes: string[]; rest: string } | undefined = readNotes(question);
    return read == undefined ? undefined : plain(read.rest);
}

// The notes at the start of a tossup, and the text after them (from where the question itself starts), or undefined
// when it isn't clear where the notes end
function readNotes(question: string): { notes: string[]; rest: string } | undefined {
    // A question number, or the ~ and * some packets mark notes with, can come first
    let rest: string = toText(question).replace(/^([\u0001\u0002\s]*)\d{1,2}[.)]\s+/, "$1");
    const notes: string[] = [];

    while (notes.length < 4) {
        const lead: string = (/^[\s~*_.\u0001\u0002]*/.exec(rest) as RegExpExecArray)[0];
        let inItalics: boolean = lead.lastIndexOf(italicsStart) > lead.lastIndexOf(italicsEnd);
        rest = rest.substring(lead.length);

        let body: string;
        let next: string;
        const inBrackets: boolean = /^[([]/.test(rest);
        if (inBrackets) {
            const end: number = closingIndex(rest);
            if (end < 0) {
                break;
            }
            body = rest.substring(1, end - 1).trim();
            next = rest.substring(end);
            inItalics = false;
        } else {
            body = rest;
            next = "";
        }

        const words: string = plain(body);
        // Matched with the marks left out, then found again in the marked text by how many characters it covers
        const address: RegExpExecArray | null = playerAddress.exec(words) ?? bareAddress.exec(words);
        const isForPlayers: boolean = playerAddress.test(words);
        if (address != undefined) {
            const before: string = skip(body, address[0].replace(/\s+/g, "").length);
            const skipped: string = body.substring(0, body.length - before.length);
            if (skipped.lastIndexOf(italicsEnd) > skipped.lastIndexOf(italicsStart)) {
                inItalics = false; // only the "Note to players:" was in italics
            } else if (skipped.includes(italicsStart)) {
                inItalics = true;
            }
            body = before;
        }

        // Italics that open the note itself, or that closed right after the address
        const opening: RegExpExecArray | null = /^[\s\u0001\u0002]+/.exec(body);
        if (opening != undefined) {
            const opened: number = opening[0].lastIndexOf(italicsStart);
            const closed: number = opening[0].lastIndexOf(italicsEnd);
            inItalics = opened > closed ? !inBrackets : closed >= 0 ? false : inItalics;
            body = body.substring(opening[0].length);
        }

        if (!inBrackets) {
            const length: number = sentenceLength(body, inItalics, address != undefined);
            next = body.substring(length);
            body = body.substring(0, length);
        }

        const note: string = plain(body);
        if (readingInstruction.test(note)) {
            // Only at the start of the question, where it's an instruction to whoever is reading rather than a clue
            if (address != undefined || inBrackets || /^(?:please )?(?:read|check|see|consult)\b/i.test(note)) {
                return undefined;
            }
            break;
        }

        if (!isForPlayers && !isPlainNote(note)) {
            if (address != undefined) {
                return undefined; // "Note: ..." with nothing to say who it's for
            }
            break;
        }

        if (note.length > maximumNoteLength) {
            return undefined;
        }

        const tidied: string = tidy(note);
        if (tidied === "") {
            return undefined;
        }
        notes.push(tidied);
        rest = next;
    }

    return { notes, rest };
}

// The text after its first `count` characters, not counting spaces and the italics marks
function skip(text: string, count: number): string {
    let i = 0;
    for (let seen = 0; i < text.length && seen < count; i++) {
        if (!/[\s\u0001\u0002]/.test(text.charAt(i))) {
            seen++;
        }
    }
    return text.substring(i);
}
