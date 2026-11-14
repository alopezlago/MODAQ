import type { IFormattedText } from "./IFormattedText";

// Breaks a quizbowl answer line into labelled groups, one acceptable answer per line:
//
//   tonsuring [or word forms like tonsure; accept Celtic tonsure or Roman tonsure; prompt on shaving or cutting hair]
//
//   ANSWER:     tonsuring
//   or:         word forms like tonsure
//   accept:     Celtic tonsure / Roman tonsure
//   prompt on:  shaving / cutting hair
//
// After the breakdowns on minkowski.space, whose rules this follows: the bracket is split into clauses at ";", each
// clause's first words say what kind it is, and a clause is split into items at "or" (and at the commas of an
// "a, b, or c" list). A clause stays whole when a condition ends it ("until ... is read", "by asking ..."), when it's a
// description ("anything indicating X or Y"), or when it ends "or similar". Nothing inside quotes, parentheses or an
// italic title is ever split.
//
// It works on formatted text, so an item keeps its bold and underlining exactly as the packet has them.

export type AnswerGroupKind = "canonical" | "or" | "accept" | "prompt" | "reject" | "antiPrompt";

export interface IAnswerItem {
    text: IFormattedText[];
    /** "until “X” is read", "by asking “...”", "in place of “X”": when or how the item applies */
    condition?: IFormattedText[];
}

export interface IAnswerGroup {
    kind: AnswerGroupKind;
    items: IAnswerItem[];
}

export interface IAnswerBreakdown {
    groups: IAnswerGroup[];
    /** A trailing editor's note, like "(The first line is from ...)" */
    note?: IFormattedText[];
}

// Longest first, so "prompt on" wins over "prompt"
const keywords: [string, AnswerGroupKind][] = [
    ["do not accept or prompt on", "reject"],
    ["do not accept or prompt", "reject"],
    ["do not accept", "reject"],
    ["don't accept", "reject"],
    ["don’t accept", "reject"],
    ["do not prompt on", "antiPrompt"],
    ["do not prompt", "antiPrompt"],
    ["anti-prompt on", "antiPrompt"],
    ["antiprompt on", "antiPrompt"],
    ["also accept", "accept"],
    ["prompt on", "prompt"],
    ["prompt", "prompt"],
    ["accept", "accept"],
    ["reject", "reject"],
    ["or", "or"],
];

const condition = new RegExp(
    "\\s+(?:" +
        '(?:until|before|after)\\s+(?:“[^”]*”|"[^"]*"|\\S+(?:\\s+\\S+){0,3}?)\\s+(?:is|are)\\s+(?:read|mentioned|said)' +
        "|(?:until|before|after)\\s+(?:it\\s+is\\s+)?read\\b" +
        "|(?:until|before|after)\\s+“" +
        "|by\\s+asking\\b|in\\s+place\\s+of\\b" +
        ")",
    "i"
);

// "anything indicating X or Y", "answers like X or Y": from here on the "or"s belong to one description
const description = new RegExp(
    "^(?:the\\s+)?(?:anything|answers?\\b|any\\b|more\\s+specific|less\\s+specific|specific|synonyms|equivalents|" +
        "descriptions?|word\\s+forms|other\\b|clear[- ]knowledge|similar)" +
        "|\\b(?:or\\s+similar|synonyms|equivalents|such\\s+as|like)\\b",
    "i"
);

// "X, Y, or similar": the last word covers everything before it
const catchAll = /^(?:similar|equivalents|synonyms|the like|etc\.?)$/i;

interface IRange {
    start: number;
    end: number;
}

/** The answer line as plain text, with which characters are italic, so ranges can be cut back out as formatting. */
class Line {
    public readonly text: string;
    private readonly italic: boolean[];
    private readonly segmentStarts: number[];

    constructor(private readonly segments: IFormattedText[]) {
        let text = "";
        this.italic = [];
        this.segmentStarts = [];
        for (const segment of segments) {
            this.segmentStarts.push(text.length);
            text += segment.text;
            for (let i = 0; i < segment.text.length; i++) {
                this.italic.push(segment.emphasized === true);
            }
        }

        this.text = text;
    }

    public isItalic(index: number): boolean {
        return this.italic[index] === true;
    }

    /** The formatted text between two plain-text positions */
    public slice(range: IRange): IFormattedText[] {
        const out: IFormattedText[] = [];
        for (let k = 0; k < this.segments.length; k++) {
            const segmentStart: number = this.segmentStarts[k];
            const segment: IFormattedText = this.segments[k];
            const from: number = Math.max(range.start, segmentStart);
            const to: number = Math.min(range.end, segmentStart + segment.text.length);
            if (from < to) {
                out.push({ ...segment, text: segment.text.substring(from - segmentStart, to - segmentStart) });
            }
        }

        return out;
    }
}

function trim(line: Line, range: IRange, extra = ""): IRange {
    let { start, end } = range;
    const strip = (ch: string) => /\s/.test(ch) || extra.includes(ch);
    while (start < end && strip(line.text[start])) {
        start++;
    }

    while (end > start && strip(line.text[end - 1])) {
        end--;
    }

    return { start, end };
}

function textOf(line: Line, range: IRange): string {
    return line.text.substring(range.start, range.end);
}

/** Splits a range at any of the separators, but never inside quotes, parentheses, brackets or italics. */
function splitTopLevel(line: Line, range: IRange, separators: string[]): IRange[] {
    const out: IRange[] = [];
    const text: string = line.text;
    let depth = 0;
    let inQuote = false;
    let start: number = range.start;
    let i: number = range.start;
    while (i < range.end) {
        const ch: string = text[i];
        if (ch === "“") {
            inQuote = true;
        } else if (ch === "”") {
            inQuote = false;
        } else if (ch === "(" || ch === "[") {
            depth++;
        } else if (ch === ")" || ch === "]") {
            depth = Math.max(0, depth - 1);
        } else if (depth === 0 && !inQuote && !line.isItalic(i)) {
            const separator: string | undefined = separators.find(
                (candidate) => text.startsWith(candidate, i) && i + candidate.length <= range.end
            );
            if (separator != undefined) {
                out.push({ start, end: i });
                i += separator.length;
                start = i;
                continue;
            }
        }

        i++;
    }

    out.push({ start, end: range.end });
    return out;
}

/** The main answer, the bracketed part and anything after it. Undefined when there's no bracket. */
function findBracket(line: Line, from: number): { main: IRange; bracket: IRange; after: IRange } | undefined {
    const text: string = line.text;
    let depth = 0;
    let open = -1;
    for (let i = from; i < text.length; i++) {
        if (text[i] === "[") {
            if (depth === 0) {
                open = i;
            }

            depth++;
        } else if (text[i] === "]" && depth > 0) {
            depth--;
            if (depth === 0) {
                return {
                    main: { start: from, end: open },
                    bracket: { start: open + 1, end: i },
                    after: { start: i + 1, end: text.length },
                };
            }
        }
    }

    return undefined;
}

function keywordOf(line: Line, clause: IRange): { kind: AnswerGroupKind | undefined; body: IRange } {
    const lower: string = textOf(line, clause).toLowerCase();
    for (const [keyword, kind] of keywords) {
        if (lower === keyword || lower.startsWith(keyword + " ")) {
            return { kind, body: trim(line, { start: clause.start + keyword.length, end: clause.end }) };
        }
    }

    return { kind: undefined, body: clause };
}

function itemsOf(line: Line, body: IRange): IAnswerItem[] {
    const whole = (): IAnswerItem[] => [itemOf(line, body)];

    // A condition applies to everything before it, so the clause is one item
    if (condition.test(textOf(line, body))) {
        return whole();
    }

    const separators: string[] = textOf(line, body).includes(", or ") ? [", or ", ", ", " or "] : [" or "];
    const pieces: IRange[] = splitTopLevel(line, body, separators)
        .map((piece) => trim(line, piece, ","))
        .filter((piece) => piece.end > piece.start);
    if (pieces.length > 1 && catchAll.test(textOf(line, pieces[pieces.length - 1]))) {
        return whole();
    }

    for (let k = 0; k < pieces.length; k++) {
        if (description.test(textOf(line, pieces[k]))) {
            // Alternatives before a description still split; the description keeps the rest
            return pieces
                .slice(0, k)
                .map((piece) => itemOf(line, piece))
                .concat(itemOf(line, { start: pieces[k].start, end: body.end }));
        }
    }

    // "forcing the resignation of a king or monarch": one lowercase word after a longer phrase is an alternative for
    // that phrase's last word, not an answer of its own. ("World War II or WWII" still splits.)
    const merged: IRange[] = [];
    for (const piece of pieces) {
        const previous: IRange | undefined = merged[merged.length - 1];
        const words: string[] = textOf(line, piece).split(/\s+/);
        if (
            previous != undefined &&
            separators.length === 1 &&
            words.length === 1 &&
            /^\p{Ll}/u.test(words[0]) &&
            textOf(line, previous).split(/\s+/).length >= 4
        ) {
            previous.end = piece.end;
        } else {
            merged.push({ ...piece });
        }
    }

    return merged.map((piece) => itemOf(line, piece));
}

function itemOf(line: Line, range: IRange): IAnswerItem {
    const match: RegExpExecArray | null = condition.exec(textOf(line, range));
    if (match == null) {
        return { text: line.slice(range) };
    }

    const at: number = range.start + match.index;
    return {
        text: line.slice(trim(line, { start: range.start, end: at })),
        condition: line.slice(trim(line, { start: at, end: range.end })),
    };
}

/**
 * The answer line broken into groups, or undefined when there's nothing to break down (no bracketed alternatives).
 */
export function parseAnswerLine(segments: IFormattedText[]): IAnswerBreakdown | undefined {
    const line = new Line(segments);
    const prefix: RegExpExecArray | null = /^\s*(?:ANSWER:\s*)?/i.exec(line.text);
    const parts = findBracket(line, prefix?.[0].length ?? 0);
    if (parts == undefined) {
        return undefined;
    }

    const main: IRange = trim(line, parts.main);
    const groups: IAnswerGroup[] = [{ kind: "canonical", items: [{ text: line.slice(main) }] }];
    let kind: AnswerGroupKind = "or";
    for (const rawClause of splitTopLevel(line, parts.bracket, [";"])) {
        const clause: IRange = trim(line, rawClause);
        if (clause.end <= clause.start) {
            continue;
        }

        const keyword = keywordOf(line, clause);
        kind = keyword.kind ?? kind;
        const items: IAnswerItem[] = itemsOf(line, keyword.body);
        if (items.length === 0) {
            continue;
        }

        // Clauses of one kind are pooled, even with another kind between them
        const existing: IAnswerGroup | undefined = groups.find((group) => group.kind === kind);
        if (existing != undefined) {
            existing.items.push(...items);
        } else {
            groups.push({ kind, items });
        }
    }

    if (groups.length < 2) {
        return undefined;
    }

    const after: IRange = trim(line, parts.after);
    return { groups, note: after.end > after.start ? line.slice(after) : undefined };
}
