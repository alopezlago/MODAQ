import type { IFormattedText } from "./IFormattedText";

/**
 * Default pronunciation guide markers used if none are passed into `IFormattingOptions`
 */
export const defaultPronunciationGuideMarkers: [string, string] = ["(", ")"];

/**
 * Default reader directives used if none are passed into `IFormattingOptions`
 */
export const defaultReaderDirectives: string[] = [
    "(emphasize)",
    "(emphasise)",
    "(pause)",
    "(read slowly)",
    "[emphasize]",
    "[emphasise]",
    "[pause]",
    "[read slowly]",
];

/**
 * Options for how to parse and format text
 */
export interface IFormattingOptions {
    /**
     * Two-element array where the first string is the tag for the start of a pronunciation guide and the second string
     * is the tag for the end. For example, if the pronuncation guide looks like "(guide)", the array would be
     * [ "(", ")" ]. Pronunciation guides don't count as words and are formatted differently from the rest of the
     * question text.
     * If no value is provided, then `defaultPronunciationGuideMarkers` will be used.
     */
    pronunciationGuideMarkers?: [string, string];

    /**
     * Directives for the reader, like "(read slowly)". These don't count as words and are formatted differently from
     * the rest of the question text.
     * If no value is provided, then `defaultReaderDirectives` will be used.
     */
    readerDirectives?: string[];
}

const formattingTagRegex = /<\/?(?:em|req|b|u|sub|sup)>/gi;

interface IPlainTextRange {
    start: number;
    end: number;
}

/**
 * Takes text with formatting tags and turns it into an array of texts with formatting information included, such as
 * which words are bolded.
 * Note that if the '"' character is used in a pronunciation guide, it will also support '“' and '”', and vice versa.
 * @param text The text to format, such a question or answerline.
 * @param options Formtating options, such as what indicates the start of a pronunciation guide.
 * @returns An array of `IFormattedText` that represents the text with formatting metadata, such as which words are
 * bolded, underlined, etc.
 */
export function parseFormattedText(text: string, options?: IFormattingOptions): IFormattedText[] {
    if (text == undefined) {
        return [];
    }

    options = options ?? {};
    const pronunciationGuideMarkers: [string, string][] = [
        options.pronunciationGuideMarkers ?? defaultPronunciationGuideMarkers,
    ];

    // Normalize quotes in pronunciation guides
    if (pronunciationGuideMarkers[0][0].includes('"') || pronunciationGuideMarkers[0][1].includes('"')) {
        pronunciationGuideMarkers.push([
            pronunciationGuideMarkers[0][0].replace(/"/g, "“"),
            pronunciationGuideMarkers[0][1].replace(/"/g, "”"),
        ]);
    }

    if (pronunciationGuideMarkers[0][0].includes("“") || pronunciationGuideMarkers[0][1].includes("”")) {
        pronunciationGuideMarkers.push([
            pronunciationGuideMarkers[0][0].replace(/“/g, '"'),
            pronunciationGuideMarkers[0][1].replace(/”/g, '"'),
        ]);
    }

    const readerDirectives: string[] = options.readerDirectives ?? defaultReaderDirectives;
    const segments: IFormattedText[] = parseFormattingTags(text);
    if (segments.length === 0) {
        return [];
    }

    const plainText: string = segments.map((segment) => segment.text).join("");
    const pronunciationRanges: IPlainTextRange[] = findPronunciationRanges(
        plainText,
        pronunciationGuideMarkers,
        readerDirectives
    );

    return applyPronunciationRanges(segments, pronunciationRanges);
}

function parseFormattingTags(text: string): IFormattedText[] {
    const result: IFormattedText[] = [];

    let bolded = false;
    let emphasized = false;
    let underlined = false;
    let subscripted = false;
    let superscripted = false;
    let startIndex = 0;

    // If we need to support older browsers, use RegExp, exec, and a while loop. See
    // https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/matchAll
    const matchIterator: IterableIterator<RegExpMatchArray> = text.matchAll(formattingTagRegex);

    for (const match of matchIterator) {
        const tag: string = match[0];
        const matchIndex: number = match.index ?? 0;

        if (matchIndex > startIndex) {
            result.push({
                text: text.substring(startIndex, matchIndex),
                bolded,
                emphasized,
                underlined,
                subscripted,
                superscripted,
                pronunciation: false,
            });
        }

        switch (tag.toLowerCase()) {
            case "<em>":
                emphasized = true;
                break;
            case "</em>":
                emphasized = false;
                break;
            case "<req>":
                bolded = true;
                underlined = true;
                break;
            case "</req>":
                bolded = false;
                underlined = false;
                break;
            case "<b>":
                bolded = true;
                break;
            case "</b>":
                bolded = false;
                break;
            case "<u>":
                underlined = true;
                break;
            case "</u>":
                underlined = false;
                break;
            case "<sub>":
                subscripted = true;
                break;
            case "</sub>":
                subscripted = false;
                break;
            case "<sup>":
                superscripted = true;
                break;
            case "</sup>":
                superscripted = false;
                break;
            default:
                throw `Unknown match: ${tag}`;
        }

        startIndex = matchIndex + tag.length;
    }

    if (startIndex < text.length) {
        result.push({
            text: text.substring(startIndex),
            bolded,
            emphasized,
            underlined,
            subscripted,
            superscripted,
            pronunciation: false,
        });
    }

    return result;
}

function findPronunciationRanges(
    plainText: string,
    pronunciationGuideMarkers: [string, string][],
    readerDirectives: string[]
): IPlainTextRange[] {
    const activeMarkers: [string, string][] = pronunciationGuideMarkers.filter(
        (marker) => marker[0].length > 0 && marker[1].length > 0
    );
    const markerPatterns: string[] = [];
    for (const marker of activeMarkers) {
        markerPatterns.push(escapeRegExp(marker[0]), escapeRegExp(marker[1]));
    }

    for (const directive of readerDirectives) {
        if (directive.length > 0) {
            markerPatterns.push(escapeRegExp(directive));
        }
    }

    if (markerPatterns.length === 0) {
        return [];
    }

    const ranges: IPlainTextRange[] = [];
    let pronunciationStart: number | undefined = undefined;
    const matchIterator: IterableIterator<RegExpMatchArray> = plainText.matchAll(
        new RegExp(markerPatterns.join("|"), "gi")
    );

    for (const match of matchIterator) {
        const tag: string = match[0];
        const normalizedTag: string = tag.toLowerCase();
        const matchIndex: number = match.index ?? 0;

        let isStartMarker = false;
        let isEndMarker = false;
        for (const marker of activeMarkers) {
            if (normalizedTag === marker[0].toLowerCase()) {
                isStartMarker = true;
            }
            if (normalizedTag === marker[1].toLowerCase()) {
                isEndMarker = true;
            }
        }

        if (pronunciationStart === undefined) {
            if (isStartMarker) {
                pronunciationStart = matchIndex;
            } else if (
                !isEndMarker &&
                readerDirectives.some((directive) => directive.trim().toLowerCase() === normalizedTag)
            ) {
                // Treat it like a pronunciation guide for this one specific word
                ranges.push({ start: matchIndex, end: matchIndex + tag.length });
            }
        } else if (isEndMarker) {
            ranges.push({ start: pronunciationStart, end: matchIndex + tag.length });
            pronunciationStart = undefined;
        }
    }

    if (pronunciationStart !== undefined && pronunciationStart < plainText.length) {
        ranges.push({ start: pronunciationStart, end: plainText.length });
    }

    return ranges;
}

function applyPronunciationRanges(segments: IFormattedText[], ranges: IPlainTextRange[]): IFormattedText[] {
    if (ranges.length === 0) {
        return segments;
    }

    const result: IFormattedText[] = [];
    let segmentOffset = 0;
    let rangeIndex = 0;

    for (const segment of segments) {
        const segmentStart: number = segmentOffset;
        const segmentEnd: number = segmentOffset + segment.text.length;
        let cursor: number = segmentStart;

        while (rangeIndex < ranges.length && ranges[rangeIndex].end <= segmentStart) {
            rangeIndex++;
        }

        while (rangeIndex < ranges.length && ranges[rangeIndex].start < segmentEnd) {
            const range: IPlainTextRange = ranges[rangeIndex];
            if (range.start > cursor) {
                result.push({
                    ...segment,
                    text: segment.text.substring(cursor - segmentStart, range.start - segmentStart),
                    pronunciation: false,
                });
                cursor = range.start;
            }

            const overlapEnd: number = Math.min(range.end, segmentEnd);
            if (overlapEnd > cursor) {
                result.push({
                    ...segment,
                    text: segment.text.substring(cursor - segmentStart, overlapEnd - segmentStart),
                    pronunciation: true,
                });
                cursor = overlapEnd;
            }

            if (range.end <= segmentEnd) {
                rangeIndex++;
            } else {
                break;
            }
        }

        if (cursor < segmentEnd) {
            result.push({
                ...segment,
                text: segment.text.substring(cursor - segmentStart),
                pronunciation: false,
            });
        }

        segmentOffset = segmentEnd;
    }

    return result;
}

// TODO: Look into removing the dependency with parseFormattedText, so that we only do one pass over the string instead
// of two passes.
/**
 * Takes text with formatting tags and splits it into an array of words with formatting information for each word.
 * @param text The text to format, such a question or answerline.
 * @param options Formtating options, such as what indicates the start of a pronunciation guide.
 * @returns An array of words represented as an `IFormattedText[]` representing all the formatting in that word.
 */
export function splitFormattedTextIntoWords(text: string, options?: IFormattingOptions): IFormattedText[][] {
    // We need to take the list of formatted text and split them up into individual words.
    // Algorithm: For each piece of formatted text, go through and split the text by the spaces in it.
    // If there are no spaces, then add it to a variable tracking the last word.
    // If there are spaces, add the last word to the list, and then add each non-empty segment (i.e. non-space) to the
    // list, except for the last one. If the last segment isn't empty, set that as the "last word", and continue going
    // through the list of formatted texts.
    const formattedText: IFormattedText[] = parseFormattedText(text, options);

    const splitFormattedText: IFormattedText[][] = [];

    let previousWord: IFormattedText[] = [];
    for (const value of formattedText) {
        // If we need to worry about mulitiline, we can use /\s/mg instead
        const words: string[] = value.text.split(/\s+/g);
        if (words.length === 1) {
            // No spaces in this span. This value to last.
            previousWord.push(value);
            continue;
        }

        // There's a space in this formatted text, so find it, and combine the segments before it into the previous word
        // and place the previous word into the list.
        const firstWord = words[0];
        if (firstWord.length === 0) {
            splitFormattedText.push(previousWord);
        } else {
            previousWord.push({
                text: firstWord,
                bolded: value.bolded,
                emphasized: value.emphasized,
                underlined: value.underlined,
                subscripted: value.subscripted,
                superscripted: value.superscripted,
                pronunciation: value.pronunciation,
            });
            splitFormattedText.push(previousWord);
        }

        previousWord = [];

        const lastSegmentIndex: number = words.length - 1;
        for (let i = 1; i < lastSegmentIndex; i++) {
            const word = words[i];
            // Skip spaces. We'll add a space back in later.
            if (word.length > 0) {
                const formattedWord: IFormattedText = {
                    text: word,
                    bolded: value.bolded,
                    emphasized: value.emphasized,
                    underlined: value.underlined,
                    subscripted: value.subscripted,
                    superscripted: value.superscripted,
                    pronunciation: value.pronunciation,
                };
                splitFormattedText.push([formattedWord]);
            }
        }

        const lastSegment: string = words[lastSegmentIndex];
        if (lastSegment.length > 0) {
            previousWord.push({
                text: lastSegment,
                bolded: value.bolded,
                emphasized: value.emphasized,
                underlined: value.underlined,
                subscripted: value.subscripted,
                superscripted: value.superscripted,
                pronunciation: value.pronunciation,
            });
        }
    }

    // There are no more segments, so this is the last word.
    if (previousWord.length > 0) {
        splitFormattedText.push(previousWord);
    }

    return splitFormattedText;
}

// Taken from https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_Expressions#escaping
function escapeRegExp(text: string) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); // $& means the whole matched string
}
