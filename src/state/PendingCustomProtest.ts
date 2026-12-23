import { makeAutoObservable } from "mobx";

import { IProtestSwing, ProtestNature } from "./CustomProtest";

/**
 * What the reader has entered so far in the custom protest form
 */
export class PendingCustomProtest {
    public readonly protestId: string;

    public protestingTeamName: string;

    public opposingTeamName: string;

    public givenAnswer: string;

    public nature: ProtestNature | undefined;

    public natureOther: string;

    public justification: string;

    public opposingResponse: string;

    public readBackConfirmed: boolean;

    // Undefined until the reader edits the swing, so that the suggestion is used
    public swingText: { min: string; max: string } | undefined;

    // True once the reader tried to submit, so problems aren't shown before they've had a chance to fill in the form
    public showProblems: boolean;

    // True if the reader was told the text looks like it has a name in it. Reset whenever the text changes.
    public nameWarningShown: boolean;

    public isSubmitting: boolean;

    public submitError: string | undefined;

    constructor(protestId: string, protestingTeamName: string, opposingTeamName: string) {
        makeAutoObservable(this, { protestId: false });

        this.protestId = protestId;
        this.protestingTeamName = protestingTeamName;
        this.opposingTeamName = opposingTeamName;
        this.givenAnswer = "";
        this.nature = undefined;
        this.natureOther = "";
        this.justification = "";
        this.opposingResponse = "";
        this.readBackConfirmed = false;
        this.swingText = undefined;
        this.showProblems = false;
        this.nameWarningShown = false;
        this.isSubmitting = false;
        this.submitError = undefined;
    }

    public setNature(nature: ProtestNature): void {
        this.nature = nature;
    }

    public setText(field: ProtestTextField, value: string): void {
        this[field] = value;
        this.nameWarningShown = false;
    }

    public setReadBackConfirmed(value: boolean): void {
        this.readBackConfirmed = value;
    }

    public setSwingText(min: string, max: string): void {
        this.swingText = { min, max };
    }

    public setShowProblems(): void {
        this.showProblems = true;
    }

    public setNameWarningShown(): void {
        this.nameWarningShown = true;
    }

    public startSubmitting(): void {
        this.isSubmitting = true;
        this.submitError = undefined;
    }

    public failSubmitting(error: string): void {
        this.isSubmitting = false;
        this.submitError = error;
    }

    public switchTeams(): void {
        const previousProtestingTeamName: string = this.protestingTeamName;
        this.protestingTeamName = this.opposingTeamName;
        this.opposingTeamName = previousProtestingTeamName;
    }

    /**
     * The swing to submit, or undefined if it isn't valid
     */
    public getSwing(suggestedSwing: IProtestSwing | undefined): IProtestSwing | undefined {
        if (this.swingText == undefined) {
            return suggestedSwing;
        }

        const min: number = parseWholeNumber(this.swingText.min);
        const max: number = parseWholeNumber(this.swingText.max);
        return isNaN(min) || isNaN(max) || min > max ? undefined : { min, max };
    }
}

export type ProtestTextField = "givenAnswer" | "natureOther" | "justification" | "opposingResponse";

function parseWholeNumber(text: string): number {
    return /^\d+$/.test(text.trim()) ? parseInt(text, 10) : NaN;
}
