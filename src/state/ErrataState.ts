import { makeAutoObservable } from "mobx";

import {
    ErratumCategory,
    erratumCategories,
    hasErratumDetails,
    IErratum,
    IErratumHighlight,
    QuestionType,
} from "./IErratum";

// Moderator-reported errata for the loaded packet. These describe the *packet*, not the match events, so they're
// kept out of GameState (and out of the QBJ/game exports that stats programs like YellowFruit read). They get their
// own export instead; see ErrataExport.
export class ErrataState {
    public errata: IErratum[];

    constructor() {
        makeAutoObservable(this);

        this.errata = [];
    }

    public getErratum(questionNumber: number, questionType: QuestionType): IErratum | undefined {
        return this.errata.find(
            (erratum) => erratum.questionNumber === questionNumber && erratum.questionType === questionType
        );
    }

    /**
     * Errata ordered the way the questions are read (each tossup, then its bonus), so exports and the review are
     * stable.
     */
    public getSortedErrata(): IErratum[] {
        return this.errata
            .slice()
            .sort(
                (left, right) =>
                    left.questionNumber - right.questionNumber ||
                    getReadingOrder(left.questionType) - getReadingOrder(right.questionType)
            );
    }

    /**
     * Adds or replaces the erratum for a question (keyed by number + type). The text may be blank: during the round
     * moderators only mark the question, and add the details when they review the errata at the end of the round.
     */
    public setErratum(erratum: IErratum): void {
        const text: string = erratum.text.trim();
        this.errata = this.errata
            .filter(
                (existing) =>
                    !(
                        existing.questionNumber === erratum.questionNumber &&
                        existing.questionType === erratum.questionType
                    )
            )
            .concat([{ ...erratum, text, at: erratum.at ?? Date.now() }]);
    }

    /**
     * Marks a question as having an erratum, without details. Toggling a question that's only marked unmarks it, so
     * an accidental mark is easy to undo; a question whose erratum already has details stays marked, so those details
     * can't be lost to a stray key press. Returns whether the question is marked afterwards.
     */
    public toggleMark(questionNumber: number, questionType: QuestionType): boolean {
        const existing: IErratum | undefined = this.getErratum(questionNumber, questionType);
        if (existing == undefined) {
            this.setErratum({ questionNumber, questionType, thrownOut: false, text: "" });
            return true;
        }

        if (!hasErratumDetails(existing)) {
            this.removeErratum(questionNumber, questionType);
            return false;
        }

        return true;
    }

    /**
     * Updates the details of an erratum that's already marked. The text isn't trimmed, since this is called as the
     * moderator types; the export trims it.
     */
    public setText(questionNumber: number, questionType: QuestionType, text: string): void {
        this.updateErratum(questionNumber, questionType, (existing) => ({ ...existing, text }));
    }

    /**
     * Picks a category for an erratum that's already marked, or unpicks it if it's already picked. Categories are kept
     * in the order they're offered, so exports are stable.
     */
    public toggleCategory(questionNumber: number, questionType: QuestionType, category: ErratumCategory): void {
        this.updateErratum(questionNumber, questionType, (existing) => {
            const categories: ErratumCategory[] = existing.categories ?? [];
            return {
                ...existing,
                categories: categories.includes(category)
                    ? categories.filter((existingCategory) => existingCategory !== category)
                    : sortCategories(categories.concat([category])),
            };
        });
    }

    /**
     * Highlights a passage of an erratum that's already marked. Highlighting the same words twice does nothing.
     */
    public addHighlight(questionNumber: number, questionType: QuestionType, highlight: IErratumHighlight): void {
        this.updateErratum(questionNumber, questionType, (existing) => {
            const highlights: IErratumHighlight[] = existing.highlights ?? [];
            const isDuplicate: boolean = highlights.some(
                (existingHighlight) =>
                    existingHighlight.section === highlight.section &&
                    existingHighlight.startWord === highlight.startWord &&
                    existingHighlight.endWord === highlight.endWord
            );
            return isDuplicate ? existing : { ...existing, highlights: highlights.concat([{ ...highlight }]) };
        });
    }

    public removeHighlight(questionNumber: number, questionType: QuestionType, highlightIndex: number): void {
        this.updateErratum(questionNumber, questionType, (existing) => ({
            ...existing,
            highlights: (existing.highlights ?? []).filter((highlight, index) => index !== highlightIndex),
        }));
    }

    public removeErratum(questionNumber: number, questionType: QuestionType): void {
        this.errata = this.errata.filter(
            (existing) => !(existing.questionNumber === questionNumber && existing.questionType === questionType)
        );
    }

    /**
     * Replaces every erratum, e.g. with ones a host loaded from its own storage.
     */
    public setErrata(errata: IErratum[]): void {
        // Copy the lists too, so later changes to the host's objects can't reach into this state
        this.errata = errata.map((erratum) => {
            const copy: IErratum = { ...erratum };
            if (erratum.categories != undefined) {
                copy.categories = erratum.categories.slice();
            }

            if (erratum.highlights != undefined) {
                copy.highlights = erratum.highlights.map((highlight) => ({ ...highlight }));
            }

            return copy;
        });
    }

    public clear(): void {
        this.errata = [];
    }

    // Errata are replaced rather than changed in place, so the host's onErrataChange reaction sees every change
    private updateErratum(
        questionNumber: number,
        questionType: QuestionType,
        update: (existing: IErratum) => IErratum
    ): void {
        this.errata = this.errata.map((existing) =>
            existing.questionNumber === questionNumber && existing.questionType === questionType
                ? update(existing)
                : existing
        );
    }
}

function getReadingOrder(questionType: QuestionType): number {
    return questionType === "tossup" ? 0 : 1;
}

function sortCategories(categories: ErratumCategory[]): ErratumCategory[] {
    const order: ErratumCategory[] = erratumCategories.map((entry) => entry.key);
    return categories.slice().sort((left, right) => order.indexOf(left) - order.indexOf(right));
}
