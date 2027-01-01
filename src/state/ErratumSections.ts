import * as FormattedTextParser from "../parser/FormattedTextParser";
import type { IFormattedText } from "../parser/IFormattedText";
import { IGameFormat } from "./IGameFormat";
import { QuestionType } from "./IErratum";
import { Bonus, PacketState, Tossup } from "./PacketState";

// The errata review shows the whole question, split into sections (a tossup's question and answer; a bonus's leadin,
// and each part's question and answer) so the moderator can highlight the words an issue is about. Highlights refer
// to words by their index within a section, so they're stable however the text wraps.
export interface IErratumSection {
    /**
     * Stored in highlights, e.g. "question", "answer", "leadin", "part2", or "part2Answer".
     */
    id: string;

    isAnswer: boolean;

    /**
     * A bonus part's value, shown before its question.
     */
    value?: number;

    words: IFormattedText[][];
}

/**
 * The sections of a question in the packet, or an empty list if the packet doesn't have it.
 */
export function getErratumSections(
    packet: PacketState,
    format: IGameFormat,
    questionNumber: number,
    questionType: QuestionType
): IErratumSection[] {
    const index: number = questionNumber - 1;
    const split = (text: string): IFormattedText[][] =>
        FormattedTextParser.splitFormattedTextIntoWords(text.trim(), {
            pronunciationGuideMarkers: format.pronunciationGuideMarkers,
        });

    if (questionType === "tossup") {
        const tossup: Tossup | undefined = packet.tossups[index];
        if (tossup == undefined) {
            return [];
        }

        return [
            { id: "question", isAnswer: false, words: split(tossup.question) },
            { id: "answer", isAnswer: true, words: split(tossup.answer) },
        ];
    }

    const bonus: Bonus | undefined = packet.bonuses[index];
    if (bonus == undefined) {
        return [];
    }

    const sections: IErratumSection[] = [{ id: "leadin", isAnswer: false, words: split(bonus.leadin) }];
    bonus.parts.forEach((part, partIndex) => {
        const partNumber: number = partIndex + 1;
        sections.push(
            {
                id: `part${partNumber}`,
                isAnswer: false,
                value: part.value,
                words: split(part.question),
            },
            {
                id: `part${partNumber}Answer`,
                isAnswer: true,
                words: split(part.answer),
            }
        );
    });

    return sections;
}

/**
 * A word as plain text, without its formatting.
 */
export function getWordText(word: IFormattedText[]): string {
    return word.map((segment) => segment.text).join("");
}

/**
 * The plain text of words start through end (inclusive) of a section.
 */
export function getHighlightedText(section: IErratumSection, startWord: number, endWord: number): string {
    return section.words
        .slice(Math.min(startWord, endWord), Math.max(startWord, endWord) + 1)
        .map(getWordText)
        .join(" ");
}

/**
 * The label for a section id, shown in exports, e.g. "Part 2 answer" for "part2Answer".
 */
export function getSectionLabel(sectionId: string): string {
    switch (sectionId) {
        case "question":
            return "Question";
        case "answer":
            return "Answer";
        case "leadin":
            return "Leadin";
        default:
            break;
    }

    const match: RegExpMatchArray | null = /^part(\d+)(Answer)?$/.exec(sectionId);
    if (match == null) {
        return sectionId;
    }

    return match[2] ? `Part ${match[1]} answer` : `Part ${match[1]}`;
}
