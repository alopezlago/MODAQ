export type QuestionType = "tossup" | "bonus";

// A moderator-reported correction for a packet question. Errata are kept
// independent of the game/scoring state (they describe the *packet*, not the
// match events), so they never end up in the game/QBJ exports that stats
// programs import. They're exported to their own file instead, and are
// surfaced to the host app via ModaqControl's onErrataChange callback so they
// can be saved with the tournament.
export interface IErratum {
    /**
     * 1-based number of the question in the packet.
     */
    questionNumber: number;

    /**
     * Whether the erratum applies to the tossup or the bonus at that number.
     */
    questionType: QuestionType;

    /**
     * If true, the question should be thrown out / not counted.
     */
    thrownOut: boolean;

    /**
     * A free-text description of the error and/or correction.
     */
    text: string;

    /**
     * The kinds of problem the moderator picked, if any. Optional, so errata saved before categories existed still
     * load.
     */
    categories?: ErratumCategory[];

    /**
     * Passages of the question the moderator highlighted, if any. Optional, like categories.
     */
    highlights?: IErratumHighlight[];

    /**
     * When the erratum was recorded (epoch ms). Optional; set by the host.
     */
    at?: number;
}

/**
 * A run of words in one section of a question (see ErratumSections).
 */
export interface IErratumHighlight {
    /**
     * Which part of the question the words are in, e.g. "question", "answer", "leadin", "part2", or "part2Answer".
     */
    section: string;

    /**
     * 0-based index of the first highlighted word in the section.
     */
    startWord: number;

    /**
     * 0-based index of the last highlighted word in the section (inclusive).
     */
    endWord: number;

    /**
     * The highlighted words as plain text, so the highlight can be read without the packet.
     */
    text: string;
}

export type ErratumCategory =
    | "incompleteAnswerLine"
    | "factualError"
    | "grammar"
    | "misplacedClue"
    | "fengShui"
    | "other";

/**
 * The categories, in the order they're offered, with their labels.
 */
export const erratumCategories: ReadonlyArray<{ key: ErratumCategory; label: string }> = [
    { key: "incompleteAnswerLine", label: "Incomplete answer line" },
    { key: "factualError", label: "Factual error" },
    { key: "grammar", label: "Grammar" },
    { key: "misplacedClue", label: "Misplaced clue" },
    { key: "fengShui", label: "Feng shui" },
    { key: "other", label: "Other" },
];

export function getErratumCategoryLabel(category: ErratumCategory): string {
    return erratumCategories.find((entry) => entry.key === category)?.label ?? category;
}

/**
 * Whether the moderator has said anything about the erratum yet, rather than only marking it.
 */
export function hasErratumDetails(erratum: IErratum): boolean {
    return (
        erratum.text.trim().length > 0 || (erratum.categories?.length ?? 0) > 0 || (erratum.highlights?.length ?? 0) > 0
    );
}
