import { AppState } from "../../state/AppState";
import { Cycle } from "../../state/Cycle";
import { ICustomProtest, IProtest, IProtestSwing, ISubmittedProtest } from "../../state/CustomProtest";
import { IBonusAnswerPart, IBonusProtestEvent, ITossupProtestEvent } from "../../state/Events";
import { GameState } from "../../state/GameState";
import { Bonus, Tossup } from "../../state/PacketState";
import { PendingCustomProtest, ProtestTextField } from "../../state/PendingCustomProtest";
import { IStatus } from "../../IStatus";

/** The question being protested, and what the game says about it */
export type ProtestTarget = ITossupProtestTarget | IBonusProtestTarget;

export interface ITossupProtestTarget {
    type: "tossup";
    cycle: Cycle;
    event: ITossupProtestEvent;
}

export interface IBonusProtestTarget {
    type: "bonus";
    cycle: Cycle;
    event: IBonusProtestEvent;
}

export interface IProtestProblems {
    nature?: string;
    natureOther?: string;
    justification?: string;
    readBackConfirmed?: string;
    swing?: string;
}

export function hasTossupProtest(appState: AppState, cycle: Cycle, questionIndex: number, teamName: string): boolean {
    return (
        isTossupProtestSubmitted(appState, questionIndex, teamName) ||
        (cycle.tossupProtests != undefined && cycle.tossupProtests.some((protest) => protest.teamName === teamName))
    );
}

export function hasBonusProtest(appState: AppState, cycle: Cycle, questionIndex: number, partIndex: number): boolean {
    return (
        isBonusProtestSubmitted(appState, questionIndex, partIndex) ||
        (cycle.bonusProtests != undefined && cycle.bonusProtests.some((protest) => protest.partIndex === partIndex))
    );
}

/**
 * If the host already has a protest of this team's answer to the tossup. Those can't be edited or removed.
 */
export function isTossupProtestSubmitted(
    appState: AppState,
    questionIndex: number,
    answeringTeamName: string
): boolean {
    return getSubmittedProtests(appState).some(
        (protest) =>
            protest.type === "tossup" &&
            protest.questionNumber === questionIndex + 1 &&
            protest.answeringTeamName === answeringTeamName
    );
}

/**
 * If the host already has a protest of this bonus part. Those can't be edited or removed.
 */
export function isBonusProtestSubmitted(appState: AppState, questionIndex: number, partIndex: number): boolean {
    return getSubmittedProtests(appState).some(
        (protest) =>
            protest.type === "bonus" &&
            protest.questionNumber === questionIndex + 1 &&
            protest.partNumber === partIndex + 1
    );
}

/**
 * Opens the protest dialog for a tossup buzz, or, if there's already a protest, the dialog to edit or remove it.
 */
export function openTossupProtest(
    appState: AppState,
    cycle: Cycle,
    teamName: string,
    questionIndex: number,
    position: number
): void {
    if (isTossupProtestSubmitted(appState, questionIndex, teamName)) {
        showAlreadySubmittedMessage(appState);
    } else if (
        appState.uiState.customProtest == undefined &&
        hasTossupProtest(appState, cycle, questionIndex, teamName)
    ) {
        appState.uiState.showRemoveTossupProtestDialog(cycle, teamName);
    } else {
        appState.uiState.setPendingTossupProtest(teamName, questionIndex, position);
    }
}

/**
 * Opens the protest dialog for a bonus part, or, if there's already a protest, the dialog to edit or remove it.
 */
export function openBonusProtest(
    appState: AppState,
    cycle: Cycle,
    teamName: string,
    questionIndex: number,
    partIndex: number
): void {
    if (isBonusProtestSubmitted(appState, questionIndex, partIndex)) {
        showAlreadySubmittedMessage(appState);
    } else if (
        appState.uiState.customProtest == undefined &&
        hasBonusProtest(appState, cycle, questionIndex, partIndex)
    ) {
        appState.uiState.showRemoveBonusProtestDialog(cycle, partIndex);
    } else {
        appState.uiState.setPendingBonusProtest(teamName, questionIndex, partIndex);
    }
}

export function createPendingProtest(appState: AppState, target: ProtestTarget): PendingCustomProtest {
    const answeringTeamName: string = getAnsweringTeamName(target);
    const otherTeamName: string = getOtherTeamName(appState.activeGame, answeringTeamName);

    // If the answer was accepted, then it's the other team who's protesting
    return wasAccepted(target)
        ? new PendingCustomProtest(createId(), otherTeamName, answeringTeamName)
        : new PendingCustomProtest(createId(), answeringTeamName, otherTeamName);
}

/**
 * The team whose answer is being protested
 */
export function getAnsweringTeamName(target: ProtestTarget): string {
    if (target.type === "tossup") {
        return target.event.teamName;
    }

    const part: IBonusAnswerPart | undefined = target.cycle.bonusAnswer?.parts[target.event.partIndex];
    return part != undefined && part.points > 0
        ? part.teamName
        : target.cycle.bonusAnswer?.receivingTeamName ?? target.event.teamName;
}

export function getTextToBuzz(game: GameState, tossup: Tossup, position: number): string {
    return tossup
        .getWords(game.gameFormat)
        .filter((word) => word.canBuzzOn && !word.isLastWord && word.wordIndex <= position)
        .map((word) =>
            word.word
                .map((segment) => segment.text)
                .join("")
                .trim()
        )
        .join(" ");
}

/**
 * How many points the margin would move towards the protesting team if the protest is upheld. `min` only has points
 * that are already certain; `max` includes points the protesting team would still need to play for.
 * @returns The suggested swing, or undefined if it can't be calculated
 */
export function getSuggestedSwing(
    game: GameState,
    target: ProtestTarget,
    pending: PendingCustomProtest
): IProtestSwing | undefined {
    if (pending.nature == undefined || pending.nature === "noSingleAnswer" || pending.nature === "other") {
        return undefined;
    }

    const accepted: boolean = wasAccepted(target);
    const isOwnAnswer: boolean = getAnsweringTeamName(target) === pending.protestingTeamName;
    if (
        accepted === isOwnAnswer ||
        (pending.nature === "shouldNotHaveBeenAccepted" && !accepted) ||
        (pending.nature === "shouldHaveBeenAccepted" && accepted)
    ) {
        // The nature of the protest doesn't match what happened in the game, so there's nothing to base this on
        return undefined;
    }

    return target.type === "tossup"
        ? getSuggestedTossupSwing(game, target, pending, accepted)
        : getSuggestedBonusSwing(game, target, pending, accepted);
}

/**
 * Words in the text that look like a player's or team's name. The people who rule on a protest might not be supposed to
 * know who is playing. This can have false positives, e.g. a player named Jade and an answer of Jade Emperor.
 */
export function getPossibleNames(game: GameState, text: string): string[] {
    const names: Set<string> = new Set();
    for (const player of game.players) {
        for (const word of getNameWords(player.name)) {
            names.add(word);
        }
    }

    for (const teamName of game.teamNames) {
        for (const word of getNameWords(teamName)) {
            if (!commonTeamWords.has(word)) {
                names.add(word);
            }
        }
    }

    const matches: Map<string, string> = new Map();
    for (const word of getWords(text)) {
        const normalizedWord: string = normalize(word);
        if (names.has(normalizedWord) && !matches.has(normalizedWord)) {
            matches.set(normalizedWord, word);
        }
    }

    return Array.from(matches.values());
}

export function getPossibleNamesInProtest(game: GameState, pending: PendingCustomProtest): string[] {
    const fields: ProtestTextField[] = ["givenAnswer", "justification", "opposingResponse"];
    if (pending.nature === "other") {
        fields.push("natureOther");
    }

    return getPossibleNames(game, fields.map((field) => pending[field]).join("\n"));
}

export function getProblems(game: GameState, target: ProtestTarget, pending: PendingCustomProtest): IProtestProblems {
    const problems: IProtestProblems = {};
    if (pending.nature == undefined) {
        problems.nature = "Choose the nature of the protest";
    } else if (pending.nature === "other" && pending.natureOther.trim() === "") {
        problems.natureOther = "Describe the nature of the protest";
    }

    if (pending.justification.trim() === "") {
        problems.justification = "Enter the protesting team's justification";
    }

    if (pending.getSwing(getSuggestedSwing(game, target, pending)) == undefined) {
        problems.swing = "Enter whole numbers, with the minimum no higher than the maximum";
    }

    if (!pending.readBackConfirmed) {
        problems.readBackConfirmed = "Read the form to both teams before submitting it";
    }

    return problems;
}

/**
 * Sends the protest to the host. The dialog only closes if the host says that it has the protest.
 */
export async function submit(appState: AppState, target: ProtestTarget, pending: PendingCustomProtest): Promise<void> {
    const customProtest: ICustomProtest | undefined = appState.uiState.customProtest;
    if (customProtest == undefined || pending.isSubmitting) {
        return;
    }

    const game: GameState = appState.activeGame;
    if (Object.keys(getProblems(game, target, pending)).length > 0) {
        pending.setShowProblems();
        return;
    }

    if (!pending.nameWarningShown && getPossibleNamesInProtest(game, pending).length > 0) {
        pending.setNameWarningShown();
        return;
    }

    const protest: IProtest | undefined = createProtest(game, target, pending);
    if (protest == undefined) {
        pending.failSubmitting("This question isn't in the packet anymore.");
        return;
    }

    pending.startSubmitting();

    let status: IStatus;
    try {
        status = await customProtest.onSubmit(protest);
    } catch (e) {
        status = { isError: true, status: e instanceof Error ? e.message : String(e) };
    }

    if (status.isError) {
        pending.failSubmitting(status.status);
        return;
    }

    // Track it in the game too, so that it shows up in the event log and in whether protests matter
    if (target.type === "tossup") {
        target.cycle.removeTossupProtest(target.event.teamName);
        target.cycle.addTossupProtest(
            target.event.teamName,
            target.event.questionIndex,
            target.event.position,
            protest.givenAnswer,
            protest.justification
        );
    } else {
        target.cycle.removeBonusProtest(target.event.partIndex);
        target.cycle.addBonusProtest(
            target.event.questionIndex,
            target.event.partIndex,
            protest.givenAnswer,
            protest.justification,
            protest.protestingTeamName
        );
    }

    cancel(appState);
    appState.uiState.dialogState.showOKMessageDialog({
        title: "Protest submitted",
        message: [status.status, customProtest.submittedMessage].filter((text) => text).join(" "),
    });
}

export function cancel(appState: AppState): void {
    appState.uiState.resetPendingTossupProtest();
    appState.uiState.resetPendingBonusProtest();
}

export function createProtest(
    game: GameState,
    target: ProtestTarget,
    pending: PendingCustomProtest
): IProtest | undefined {
    const suggestedSwing: IProtestSwing | undefined = getSuggestedSwing(game, target, pending);
    const swing: IProtestSwing | undefined = pending.getSwing(suggestedSwing);
    if (pending.nature == undefined || swing == undefined) {
        return undefined;
    }

    const cycleIndex: number = game.cycles.indexOf(target.cycle);
    const baseProtest = {
        protestId: pending.protestId,
        filedAt: new Date().toISOString(),
        questionNumber: target.event.questionIndex + 1,
        cycleNumber: cycleIndex + 1,
        protestingTeamName: pending.protestingTeamName,
        opposingTeamName: pending.opposingTeamName,
        answeringTeamName: getAnsweringTeamName(target),
        score: getScore(game, target, pending),
        givenAnswer: pending.givenAnswer,
        nature: pending.nature,
        natureOther: pending.nature === "other" ? pending.natureOther : undefined,
        justification: pending.justification,
        opposingResponse: pending.opposingResponse.trim() === "" ? undefined : pending.opposingResponse,
        readBackConfirmed: true as const,
        swing,
        suggestedSwing,
    };

    if (target.type === "tossup") {
        const tossup: Tossup | undefined = game.packet.tossups[target.event.questionIndex];
        return tossup == undefined
            ? undefined
            : {
                  ...baseProtest,
                  type: "tossup",
                  questionText: tossup.question,
                  answerLine: tossup.answer,
                  buzz: {
                      position: target.event.position,
                      textToBuzz: getTextToBuzz(game, tossup, target.event.position),
                  },
              };
    }

    const bonus: Bonus | undefined = game.packet.bonuses[target.event.questionIndex];
    const part = bonus?.parts[target.event.partIndex];
    return part == undefined
        ? undefined
        : {
              ...baseProtest,
              type: "bonus",
              partNumber: target.event.partIndex + 1,
              leadin: bonus.leadin,
              questionText: part.question,
              answerLine: part.answer,
          };
}

/**
 * The score at the end of the protested question's cycle
 */
export function getScore(
    game: GameState,
    target: ProtestTarget,
    pending: PendingCustomProtest
): { protesting: number; opposing: number } {
    const score: number[] = game.scores[game.cycles.indexOf(target.cycle)] ?? [];
    return {
        protesting: score[game.teamNames.indexOf(pending.protestingTeamName)] ?? 0,
        opposing: score[game.teamNames.indexOf(pending.opposingTeamName)] ?? 0,
    };
}

function getSuggestedTossupSwing(
    game: GameState,
    target: ITossupProtestTarget,
    pending: PendingCustomProtest,
    accepted: boolean
): IProtestSwing | undefined {
    const { cycle, event } = target;
    const tossup: Tossup | undefined = game.packet.tossups[event.questionIndex];
    if (tossup == undefined) {
        return undefined;
    }

    // What the opposing team would lose: their tossup points, and what they gained from the bonus
    let opposingPoints = 0;
    if (cycle.correctBuzz?.marker.player.teamName === pending.opposingTeamName) {
        opposingPoints = tossup.getPointsAtPosition(game.gameFormat, cycle.correctBuzz.marker.position);
        for (const part of cycle.bonusAnswer?.parts ?? []) {
            opposingPoints += part.teamName === pending.protestingTeamName ? -part.points : part.points;
        }
    }

    const correctValue: number = tossup.getPointsAtPosition(game.gameFormat, event.position);
    const wrongValue: number = tossup.getPointsAtPosition(game.gameFormat, event.position, /* isCorrect */ false);
    const cycleIndex: number = game.cycles.indexOf(cycle);
    const hasBonus: boolean =
        cycleIndex < game.gameFormat.regulationTossupCount || game.gameFormat.overtimeIncludesBonuses;
    const bonusValue: number = hasBonus
        ? (game.getBonus(cycleIndex)?.parts ?? []).reduce((total, part) => total + part.value, 0)
        : 0;

    if (!accepted) {
        const negValue: number =
            cycle.firstWrongBuzz?.marker.player.teamName === pending.protestingTeamName ? wrongValue : 0;
        const min: number = opposingPoints + correctValue - negValue;
        return { min, max: min + bonusValue };
    }

    // The opposing team's answer would be wrong. They could get a neg if they were the first to miss it, and the
    // protesting team could still get the tossup and bonus if they hadn't already missed it.
    const isFirstMiss: boolean = cycle.wrongBuzzes == undefined || cycle.wrongBuzzes.length === 0;
    const canProtestingTeamAnswer = !(cycle.wrongBuzzes ?? []).some(
        (buzz) => buzz.marker.player.teamName === pending.protestingTeamName
    );
    return {
        min: opposingPoints,
        max:
            opposingPoints +
            (isFirstMiss ? -wrongValue : 0) +
            (canProtestingTeamAnswer ? correctValue + bonusValue : 0),
    };
}

function getSuggestedBonusSwing(
    game: GameState,
    target: IBonusProtestTarget,
    pending: PendingCustomProtest,
    accepted: boolean
): IProtestSwing | undefined {
    const value: number | undefined =
        game.packet.bonuses[target.event.questionIndex]?.parts[target.event.partIndex]?.value;
    if (value == undefined) {
        return undefined;
    }

    // If the opposing team's answer to their own bonus is overturned, a bounceback could give the part to this team
    const canBounceBack: boolean =
        accepted &&
        game.gameFormat.bonusesBounceBack &&
        target.cycle.bonusAnswer?.receivingTeamName === pending.opposingTeamName;
    return { min: value, max: canBounceBack ? value * 2 : value };
}

function wasAccepted(target: ProtestTarget): boolean {
    if (target.type === "bonus") {
        const part: IBonusAnswerPart | undefined = target.cycle.bonusAnswer?.parts[target.event.partIndex];
        return part != undefined && part.points > 0;
    }

    return target.cycle.correctBuzz?.marker.player.teamName === target.event.teamName;
}

function getOtherTeamName(game: GameState, teamName: string): string {
    return game.teamNames.find((name) => name !== teamName) ?? "";
}

function getSubmittedProtests(appState: AppState): ISubmittedProtest[] {
    return appState.uiState.customProtest?.submittedProtests ?? [];
}

function showAlreadySubmittedMessage(appState: AppState): void {
    appState.uiState.dialogState.showOKMessageDialog({
        title: "Protest",
        message: "This protest was already submitted. It can't be edited or removed.",
    });
}

// Words that are in many team names, so finding them in a protest doesn't say who's playing
const commonTeamWords: Set<string> = new Set([
    "academy",
    "and",
    "college",
    "community",
    "for",
    "high",
    "institute",
    "junior",
    "middle",
    "prep",
    "preparatory",
    "public",
    "school",
    "senior",
    "team",
    "the",
    "university",
]);

function getWords(text: string): string[] {
    return text.match(/[\p{L}\p{M}]+/gu) ?? [];
}

// Short words, like initials and the letter at the end of team names, would match too much
function getNameWords(name: string): string[] {
    return getWords(name)
        .map((word) => normalize(word))
        .filter((word) => word.length >= 3);
}

function normalize(word: string): string {
    return word.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

// crypto.randomUUID isn't available on pages served without HTTPS
function createId(): string {
    const bytes: Uint8Array = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex: string = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
