// Types for a host application that collects protests itself (see IModaqControlProps.customProtest)
import { IStatus } from "../IStatus";

export interface ICustomProtest {
    /**
     * Called when the reader submits the form. Resolve with isError: false only once the protest is safely stored.
     * On isError: true, or a rejection, the form stays open with everything the reader typed and shows the status.
     */
    onSubmit: (protest: IProtest) => Promise<IStatus>;

    /** Every protest the host already has for this game, including ones still waiting to be sent. */
    submittedProtests: ISubmittedProtest[];

    /** Extra read-only lines at the top of the form, e.g. Room, Reader, Round. */
    details?: { label: string; value: string }[];

    /** Shown after a successful submit, e.g. what the teams should do next. */
    submittedMessage?: string;
}

export type IProtest = ITossupProtest | IBonusProtest;

export interface ITossupProtest extends IBaseProtest {
    type: "tossup";
    /** The tossup as it appears in the packet, with its formatting tags. */
    questionText: string;
    buzz: {
        /** MODAQ's word index, the same number the QBJ reports as the buzz position. */
        position: number;
        /** Plain text up to and including the word buzzed on. */
        textToBuzz: string;
    };
}

export interface IBonusProtest extends IBaseProtest {
    type: "bonus";
    /** 1-based. */
    partNumber: number;
    leadin: string;
    /** The protested part only, with its formatting tags. */
    questionText: string;
}

interface IBaseProtest {
    /** UUID made when the form opens. A retry of the same form reuses it. */
    protestId: string;
    /** ISO 8601, when the reader pressed Submit. */
    filedAt: string;

    /** 1-based position in the loaded packet, not the cycle number. */
    questionNumber: number;
    /** 1-based cycle, i.e. which tossup of the game this was. */
    cycleNumber: number;
    /** With its formatting tags. */
    answerLine: string;

    /** The team that gains if the protest is upheld. */
    protestingTeamName: string;
    opposingTeamName: string;
    /** The team whose answer is being protested; can be either of the two. */
    answeringTeamName: string;

    /** Score at the end of the protested question's cycle, as it stands when the form is submitted. */
    score: { protesting: number; opposing: number };

    givenAnswer: string;
    nature: ProtestNature;
    /** Required when nature is "other", otherwise absent. */
    natureOther?: string;
    justification: string;
    opposingResponse?: string;
    /** Always true: MODAQ doesn't allow submitting without the read-back checkbox. */
    readBackConfirmed: true;

    /** What the reader submitted. */
    swing: IProtestSwing;
    /** What MODAQ suggested before any edits. Absent when it couldn't calculate one. */
    suggestedSwing?: IProtestSwing;
}

/** Points the margin moves toward the protesting team if the protest is upheld. Whole numbers, 0 <= min <= max. */
export interface IProtestSwing {
    min: number;
    max: number;
}

export type ProtestNature =
    | "shouldHaveBeenAccepted" // was prompted or not accepted
    | "shouldHaveBeenPrompted" // was not prompted
    | "shouldNotHaveBeenAccepted" // the other team's answer was accepted
    | "noSingleAnswer"
    | "other";

/** The part of a protest MODAQ needs back: to list it, and to stop it being filed twice. */
export type ISubmittedProtest = Pick<
    IProtest,
    "protestId" | "questionNumber" | "protestingTeamName" | "answeringTeamName" | "swing"
> &
    ({ type: "tossup" } | { type: "bonus"; partNumber: number });
