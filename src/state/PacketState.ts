import { makeAutoObservable } from "mobx";
import { format } from "mobx-sync";

import * as FormattedTextParser from "../parser/FormattedTextParser";
import type { IFormattedText } from "../parser/IFormattedText";
import * as GameFormats from "./GameFormats";
import { IGameFormat } from "./IGameFormat";
import type { IReadingOrderEntry } from "./IPacket";

export class PacketState {
    // Anything with methods/computeds not at the top level needs to use @format to deserialize correctly
    @format((deserializedArray: IQuestion[]) => {
        return deserializedArray.map((deserializedTossup) => {
            return new Tossup(deserializedTossup.question, deserializedTossup.answer, deserializedTossup.metadata);
        });
    })
    public tossups: Tossup[];

    public bonuses: Bonus[];

    public name: string | undefined;

    /**
     * YAPP2 1.1 `readingOrder`, when the loaded packet carried a valid one: the order the packet is read in, if it
     * isn't all tossups then all bonuses. Kept so it survives a load/export round trip — MODAQ already plays a packet
     * interlaced (tossup, then its bonus), so this doesn't change how a game runs.
     */
    public readingOrder: IReadingOrderEntry[] | undefined;

    constructor() {
        makeAutoObservable(this);

        this.tossups = [];
        this.bonuses = [];
        this.name = undefined;
        this.readingOrder = undefined;
    }

    public setTossups(tossups: Tossup[]): void {
        this.tossups = tossups;
    }

    public setBonuses(bonuses: Bonus[]): void {
        this.bonuses = bonuses;
    }

    public setName(name: string | undefined): void {
        this.name = name;
    }

    public setReadingOrder(readingOrder: IReadingOrderEntry[] | undefined): void {
        this.readingOrder = readingOrder;
    }
}

export interface IQuestion {
    question: string;
    answer: string;
    metadata?: string;
}

export interface BonusPart {
    question: string;
    answer: string;
    value: number;
    difficultyModifier?: string;
}

export class Tossup implements IQuestion {
    private static readonly noPronunciationGuides: [string | undefined, string | undefined] = [undefined, undefined];

    public question: string;
    public answer: string;
    public metadata: string | undefined;

    constructor(question: string, answer: string, metadata?: string) {
        makeAutoObservable(this);

        this.question = question;
        this.answer = answer;
        this.metadata = metadata;
    }

    public getPointsAtPosition(format: IGameFormat, wordIndex: number, isCorrect = true): number {
        // If there's no powers, it's worth what a get is
        if (format.powers.length === 0 && isCorrect) {
            return GameFormats.getGetValue(format);
        }

        const tossupWords: ITossupWord[] = this.getWords(format);
        const words: string[] = tossupWords.map((questionText) =>
            questionText.word.reduce((result, text) => result + text.text, "").trim()
        );
        // Ignore the last word, which is an end of question marker
        const lastIndex: number = words.length - 1;

        let powerMarkerIndex = 0;
        for (let i = 0; i < format.powers.length; i++) {
            const powerMarker: string = format.powers[i].marker.trim();
            const currentPowerMarkerIndex = words.findIndex(
                (value, index) => index >= powerMarkerIndex && value.startsWith(powerMarker)
            );
            if (currentPowerMarkerIndex === -1) {
                continue;
            }

            powerMarkerIndex = currentPowerMarkerIndex;
            const powerMarkerWord: ITossupWord = tossupWords[powerMarkerIndex];

            // To get the word index, we need to subtract the count of non-words from the text index. We only have the
            // non-word index, so we have to add 1 to that to get the count (TI - (NWI + 1)). If we use < rather than
            // <=, we can remove the -1.
            if (
                isCorrect &&
                powerMarkerIndex !== lastIndex &&
                !powerMarkerWord.canBuzzOn &&
                wordIndex < powerMarkerWord.textIndex - powerMarkerWord.nonWordIndex
            ) {
                return format.powers[i].points;
            }
        }

        if (!isCorrect) {
            // If we're at the end of the question, don't count it as a neg
            // We add an extra word for the end of question marker, so remove that from the list of words, as well as all of
            // the power markers we skipped
            const lastWord: ITossupWord = tossupWords[tossupWords.length - 1];
            if (!lastWord.canBuzzOn) {
                // Something weird is happening, since the last word should always be buzzable (as the end marker).
                throw new Error("Last word not buzzable, but must be buzzable by design");
            }

            return wordIndex >= lastWord.wordIndex ? 0 : format.negValue;
        }

        // Not before a mark: the default value, unless the rest of the question is in power
        return this.getRestOfQuestionPower(format) ?? GameFormats.getGetValue(format);
    }

    /**
     * Some sets keep a hard question in power to its end: it has the superpower mark but no power mark, and asks
     * "For 15 points, name...". What a correct buzz after the last mark is worth then, or undefined for any other
     * question (a superpower mark alone, with "For 10 points", still drops to 10).
     */
    private getRestOfQuestionPower(format: IGameFormat): number | undefined {
        const question: string = separatePowerMarkers(this.question, format);
        const isMarked = (index: number): boolean => question.includes(format.powers[index].marker.trim());
        for (let i = 1; i < format.powers.length; i++) {
            if (isMarked(i)) {
                continue;
            }

            const points: number = format.powers[i].points;
            const spelled: string = points === 15 ? "|fifteen" : points === 20 ? "|twenty" : "";
            const text: string = this.question.replace(/<[^>]*>/g, "");
            return isMarked(i - 1) && new RegExp(`\\bfor (?:${points}${spelled}) points\\b`, "i").test(text)
                ? points
                : undefined;
        }

        return undefined;
    }

    /**
     * The power a correct buzz at this word just missed, and by how many words: the first word after the mark is 1. With
     * superpowers, a buzz after both marks is measured from the nearer one (power). Undefined when the buzz earned the
     * most this tossup had to give, or the tossup or the format has no powers.
     */
    public getMissedPower(format: IGameFormat, wordIndex: number): IMissedPower | undefined {
        const { marks, wordCount } = this.getPowerMarks(format);
        // Nearest mark passed: the last one
        return marks
            .map((mark) => ({ tier: mark.tier, words: Math.min(wordIndex + 1, wordCount) - mark.wordsBefore }))
            .filter((missed) => missed.words > 0)
            .pop();
    }

    // How many words were still to come before the next mark: 0 on the last word before it
    public getPowerLeft(format: IGameFormat, wordIndex: number): IMissedPower | undefined {
        const { marks, wordCount } = this.getPowerMarks(format);
        return marks
            .map((mark) => ({ tier: mark.tier, words: mark.wordsBefore - Math.min(wordIndex + 1, wordCount) }))
            .find((left) => left.words >= 0);
    }

    private getPowerMarks(format: IGameFormat): {
        marks: { tier: "power" | "superpower"; wordsBefore: number }[];
        wordCount: number;
    } {
        const words: ITossupWord[] = this.getWords(format);
        const texts: string[] = words.map((word) => word.word.reduce((result, text) => result + text.text, "").trim());
        // The end of question marker can be buzzed on, but it isn't a word anyone heard
        const wordCount: number = words.filter((word) => word.canBuzzOn).length - 1;

        const marks: { tier: "power" | "superpower"; wordsBefore: number }[] = [];
        let markerIndex = 0;
        for (let i = 0; i < format.powers.length; i++) {
            const marker: string = format.powers[i].marker.trim();
            const index: number = texts.findIndex((text, j) => j >= markerIndex && text.startsWith(marker));
            if (index === -1) {
                continue;
            }

            markerIndex = index;
            marks.push({
                tier: i < format.powers.length - 1 ? "superpower" : "power",
                wordsBefore: words.slice(0, index).filter((word) => word.canBuzzOn).length,
            });
        }

        return { marks, wordCount };
    }

    public getWords(format: IGameFormat): ITossupWord[] {
        const formattedTexts: IFormattedText[][] = this.formattedQuestionText(format);
        const words: ITossupWord[] = [];
        let wordIndex = 0;
        let nonwordIndex = 0;
        for (let i = 0; i < formattedTexts.length; i++) {
            const word: IFormattedText[] = formattedTexts[i];
            const fullText = word.reduce((result, text) => result + text.text, "");
            const isLastWord: boolean = i === formattedTexts.length - 1;
            const inPronunciationGuide: boolean = word.length > 0 && word[0].pronunciation === true;

            // We need to skip over power markers and not count them when we calculate buzz points
            let canBuzzOn = true;
            let index: number = wordIndex;
            const trimmedText: string = fullText.trim();
            const powerMarkerIndex: number = format.powers.findIndex((power) => trimmedText.startsWith(power.marker));
            if (isLastWord) {
                // Last word should always be the terminal character, which can't be a power or in a pronunciation guide
                wordIndex++;
            } else if (powerMarkerIndex >= 0) {
                // Power markers have priority over pronunciation guides, and shouldn't be treated as such
                for (const segment of word) {
                    segment.pronunciation = false;
                }

                canBuzzOn = false;
                index = nonwordIndex;
                nonwordIndex++;
            } else if (inPronunciationGuide) {
                canBuzzOn = false;
                index = nonwordIndex;
                nonwordIndex++;
            } else {
                wordIndex++;
            }

            if (canBuzzOn) {
                words.push({
                    wordIndex: index,
                    textIndex: i,
                    word,
                    isLastWord,
                    canBuzzOn,
                });
            } else {
                words.push({
                    nonWordIndex: index,
                    textIndex: i,
                    word,
                    canBuzzOn,
                });
            }
        }

        return words;
    }

    private formattedQuestionText(format: IGameFormat): IFormattedText[][] {
        const words: IFormattedText[][] = FormattedTextParser.splitFormattedTextIntoWords(separatePowerMarkers(this.question, format), {
            pronunciationGuideMarkers: format.pronunciationGuideMarkers,
        });

        // Power is read in bold, so a question in power to its end is bold to its end
        if (this.getRestOfQuestionPower(format) != undefined) {
            for (const segment of words.flat()) {
                segment.bolded = true;
            }
        }

        // Include the ■ to give an end of question marker
        return words.concat([[{ text: "■END■", bolded: true, emphasized: false, required: false, pronunciation: false }]]);
    }
}

/**
 * The question with each power mark as a word of its own. A mark only counts as one when it starts a word, so packets
 * with "word(*)", "( * )", "[*]" or "[(*)]" had no power at all on that question.
 */
function separatePowerMarkers(question: string, format: IGameFormat): string {
    const textOf = (html: string): string => html.replace(/<[^>]*>/g, "");
    for (const power of format.powers) {
        const marker: string = power.marker.trim();
        if (marker === "") {
            continue;
        }

        const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const inParentheses: RegExpMatchArray | null = marker.match(/^\((.+)\)$/);
        const pattern: string =
            inParentheses == undefined ? escaped(marker) : `[([]+\\s*${escaped(inParentheses[1].trim())}\\s*[)\\]]+`;
        question = question.replace(new RegExp(pattern, "g"), (match: string, offset: number, whole: string) => {
            const before: string = textOf(whole.slice(0, offset));
            const after: string = textOf(whole.slice(offset + match.length));
            const isGluedBefore: boolean = before !== "" && !/\s$/.test(before);
            return `${isGluedBefore ? " " : ""}${marker}${/^[\w"“‘]/.test(after) ? " " : ""}`;
        });
    }

    return question;
}

export class Bonus {
    public leadin: string;

    public parts: BonusPart[];

    public metadata: string | undefined;

    constructor(leadin: string, parts: BonusPart[], metadata?: string) {
        // We don't use makeAutoObservable because leadin doesn't need to be observable (never changes)
        makeAutoObservable(this);

        this.leadin = leadin.trim();
        this.parts = parts;
        this.metadata = metadata;
    }
}

export function getBonusWords(text: string, format: IGameFormat): IFormattedText[] {
    return FormattedTextParser.parseFormattedText(text, {
        pronunciationGuideMarkers: format.pronunciationGuideMarkers,
    });
}

export interface IMissedPower {
    tier: "power" | "superpower";
    words: number;
}

export type ITossupWord = IBuzzableTossupWord | INonbuzzableTossupWord;

export interface IBuzzableTossupWord extends IBaseTossupWord {
    wordIndex: number;
    isLastWord: boolean;
    canBuzzOn: true;
}

export interface INonbuzzableTossupWord extends IBaseTossupWord {
    nonWordIndex: number;
    canBuzzOn: false;
}

interface IBaseTossupWord {
    word: IFormattedText[];
    textIndex: number;
}
