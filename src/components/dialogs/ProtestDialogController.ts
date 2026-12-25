import { AppState } from "../../state/AppState";
import { Cycle } from "../../state/Cycle";
import { IProtest, IProtestSwing } from "../../state/CustomProtest";
import { IBonusAnswerPart, IProtestDetails, ITossupProtestEvent } from "../../state/Events";
import { GameState } from "../../state/GameState";
import { Bonus, Tossup } from "../../state/PacketState";
import { IPendingBonusProtestEvent } from "../../state/UIState";
import { IStatus } from "../../IStatus";

/** The question being protested, with what the reader has entered so far */
export type ProtestTarget = ITossupProtestTarget | IBonusProtestTarget;

export interface ITossupProtestTarget {
    type: "tossup";
    cycle: Cycle;
    event: ITossupProtestEvent;
}

export interface IBonusProtestTarget {
    type: "bonus";
    cycle: Cycle;
    event: IPendingBonusProtestEvent;
}

/** The parts of the form that aren't saved with the protest */
export interface IProtestForm {
    // Sent to the host, so that submitting the same form again is still the same protest
    protestId: string;

    // Undefined until the reader edits the swing, so that the suggestion is used
    swingText?: { min: string; max: string };

    readBackConfirmed: boolean;

    // True once the reader tried to submit, so problems aren't shown before they've had a chance to fill in the form
    showProblems: boolean;

    // The text when the reader was warned about names in it. If the text changes, then they should be warned again.
    nameWarningText?: string;

    isSubmitting: boolean;

    submitError?: string;
}

export interface IProtestProblems {
    nature?: string;
    natureOther?: string;
    reason?: string;
    readBackConfirmed?: string;
    swing?: string;
}

export function createForm(target: ProtestTarget): IProtestForm {
    const swing: IProtestSwing | undefined = target.event.swing;
    return {
        protestId: createId(),
        swingText: swing && { min: swing.min.toString(), max: swing.max.toString() },
        readBackConfirmed: false,
        showProblems: false,
        isSubmitting: false,
    };
}

export function getProtestDetails(event: IProtestDetails): IProtestDetails {
    const { nature, natureOther, opposingResponse, swing, protestId } = event;
    return { nature, natureOther: nature === "other" ? natureOther : undefined, opposingResponse, swing, protestId };
}

/**
 * The team that gains if the protest is upheld
 */
export function getProtestingTeamName(game: GameState, target: ProtestTarget): string {
    if (target.type === "bonus") {
        return getProtestingBonusTeamName(game, target.cycle, target.event);
    }

    // If the answer was accepted, then it's the other team who's protesting
    return wasAccepted(target) ? getOtherTeamName(game, target.event.teamName) : target.event.teamName;
}

export function getProtestingBonusTeamName(game: GameState, cycle: Cycle, event: IPendingBonusProtestEvent): string {
    if (event.protestingTeamName != undefined) {
        return event.protestingTeamName;
    } else if (cycle.correctBuzz == undefined || cycle.bonusAnswer == undefined) {
        return "";
    }

    // If the bonus part was wrong, then the team protesting is the one it's assigned to, or the team who got the question
    // right if it isn't assigned to anyone. Otherwise, the team who didn't get the points is protesting.
    // TODO: If we ever support more than two teams, we'll have to get the protesting team from the UI
    const part: IBonusAnswerPart | undefined = cycle.bonusAnswer.parts[event.partIndex];
    if (part == undefined || part.points <= 0) {
        return part?.teamName || cycle.correctBuzz.marker.player.teamName;
    }

    return getOtherTeamName(game, part.teamName);
}

/**
 * If either team could be the one protesting, because both could have given a wrong answer to the bonus part
 */
export function canSwitchTeams(game: GameState, target: ProtestTarget): boolean {
    return target.type === "bonus" && game.gameFormat.bonusesBounceBack && !wasAccepted(target);
}

/**
 * The team whose answer is being protested
 */
export function getAnsweringTeamName(game: GameState, target: ProtestTarget): string {
    const protestingTeamName: string = getProtestingTeamName(game, target);
    return wasAccepted(target) ? getOtherTeamName(game, protestingTeamName) : protestingTeamName;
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
export function getSuggestedSwing(game: GameState, target: ProtestTarget): IProtestSwing | undefined {
    // Nothing to base this on if the nature of the protest doesn't match what happened in the game
    const accepted: boolean = wasAccepted(target);
    const { nature } = target.event;
    if (accepted ? nature !== "shouldNotHaveBeenAccepted" : !isMissedAnswer(nature)) {
        return undefined;
    }

    return target.type === "tossup"
        ? getSuggestedTossupSwing(game, target, accepted)
        : getSuggestedBonusSwing(game, target, accepted);
}

/**
 * The swing in the form, or undefined if it's empty or isn't valid
 */
export function getSwing(game: GameState, target: ProtestTarget, form: IProtestForm): IProtestSwing | undefined {
    if (form.swingText == undefined) {
        return getSuggestedSwing(game, target);
    }

    const min: number = parseWholeNumber(form.swingText.min);
    const max: number = parseWholeNumber(form.swingText.max);
    return isNaN(min) || isNaN(max) || min > max ? undefined : { min, max };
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

/**
 * Everything the reader wrote, which shouldn't have names in it
 */
export function getEnteredText(target: ProtestTarget): string {
    const { givenAnswer, nature, natureOther, opposingResponse, reason } = target.event;
    return [givenAnswer, nature === "other" ? natureOther : undefined, reason, opposingResponse]
        .map((text) => text ?? "")
        .join("\n");
}

/**
 * What the reader has to fix before submitting. Everything's optional unless the host is collecting protests.
 */
export function getProblems(appState: AppState, target: ProtestTarget, form: IProtestForm): IProtestProblems {
    const { nature, natureOther, reason } = target.event;
    const isRequired: boolean = appState.uiState.customProtest != undefined;
    const isSwingEmpty: boolean =
        form.swingText == undefined || (form.swingText.min.trim() === "" && form.swingText.max.trim() === "");
    const problems: IProtestProblems = {};

    if (getSwing(appState.activeGame, target, form) == undefined && (isRequired || !isSwingEmpty)) {
        problems.swing = "Enter whole numbers, with the minimum no higher than the maximum";
    }

    if (!isRequired) {
        return problems;
    }

    if (nature == undefined) {
        problems.nature = "Choose the nature of the protest";
    } else if (nature === "other" && isBlank(natureOther)) {
        problems.natureOther = "Describe the nature of the protest";
    }

    if (isBlank(reason)) {
        problems.reason = "Enter the protesting team's justification";
    }

    if (!form.readBackConfirmed) {
        problems.readBackConfirmed = "Read the form to both teams before submitting it";
    }

    return problems;
}

/**
 * Calls onSubmit to add the protest to the game. If the host is collecting protests, that only happens once it says that it has it.
 * @returns What the form should show next, or undefined if the protest was added
 */
export async function submit(
    appState: AppState,
    target: ProtestTarget,
    form: IProtestForm,
    onSubmit: () => void
): Promise<IProtestForm | undefined> {
    const game: GameState = appState.activeGame;
    if (Object.keys(getProblems(appState, target, form)).length > 0) {
        return { ...form, showProblems: true };
    }

    const swing: IProtestSwing | undefined = getSwing(game, target, form);
    if (appState.uiState.customProtest == undefined) {
        appState.uiState.updatePendingProtest({ swing });
        onSubmit();
        return undefined;
    }

    const text: string = getEnteredText(target);
    if (form.nameWarningText !== text && getPossibleNames(game, text).length > 0) {
        return { ...form, nameWarningText: text };
    }

    const protest: IProtest | undefined = createProtest(game, target, form);
    const status: IStatus =
        protest == undefined
            ? { isError: true, status: "This question isn't in the packet anymore." }
            : await appState.uiState.sendToHost({ action: "submit", protest });
    if (status.isError) {
        return { ...form, submitError: status.status };
    }

    appState.uiState.updatePendingProtest({ swing, protestId: form.protestId });
    onSubmit();
    appState.uiState.dialogState.showOKMessageDialog({ title: "Protest submitted", message: status.status });
    return undefined;
}

export function createProtest(game: GameState, target: ProtestTarget, form: IProtestForm): IProtest | undefined {
    const { givenAnswer, nature, natureOther, opposingResponse, questionIndex, reason } = target.event;
    const swing: IProtestSwing | undefined = getSwing(game, target, form);
    if (nature == undefined || swing == undefined) {
        return undefined;
    }

    const protestingTeamName: string = getProtestingTeamName(game, target);

    const baseProtest = {
        protestId: form.protestId,
        filedAt: new Date().toISOString(),
        questionNumber: questionIndex + 1,
        cycleNumber: game.cycles.indexOf(target.cycle) + 1,
        protestingTeamName,
        opposingTeamName: getOtherTeamName(game, protestingTeamName),
        answeringTeamName: getAnsweringTeamName(game, target),
        score: getScore(game, target),
        givenAnswer: givenAnswer ?? "",
        nature,
        natureOther: nature === "other" ? natureOther : undefined,
        justification: reason,
        opposingResponse: isBlank(opposingResponse) ? undefined : opposingResponse,
        readBackConfirmed: true as const,
        swing,
        suggestedSwing: getSuggestedSwing(game, target),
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
export function getScore(game: GameState, target: ProtestTarget): { protesting: number; opposing: number } {
    const score: number[] = game.scores[game.cycles.indexOf(target.cycle)] ?? [];
    const protestingTeamName: string = getProtestingTeamName(game, target);
    return {
        protesting: score[game.teamNames.indexOf(protestingTeamName)] ?? 0,
        opposing: score[game.teamNames.indexOf(getOtherTeamName(game, protestingTeamName))] ?? 0,
    };
}

function getSuggestedTossupSwing(
    game: GameState,
    target: ITossupProtestTarget,
    accepted: boolean
): IProtestSwing | undefined {
    const { cycle, event } = target;
    const tossup: Tossup | undefined = game.packet.tossups[event.questionIndex];
    if (tossup == undefined) {
        return undefined;
    }

    const protestingTeamName: string = getProtestingTeamName(game, target);
    const opposingTeamName: string = getOtherTeamName(game, protestingTeamName);

    // What the opposing team would lose: their tossup points, and what they gained from the bonus
    let opposingPoints = 0;
    if (cycle.correctBuzz?.marker.player.teamName === opposingTeamName) {
        opposingPoints = tossup.getPointsAtPosition(game.gameFormat, cycle.correctBuzz.marker.position);
        for (const part of cycle.bonusAnswer?.parts ?? []) {
            opposingPoints += part.teamName === protestingTeamName ? -part.points : part.points;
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
        const negValue: number = cycle.firstWrongBuzz?.marker.player.teamName === protestingTeamName ? wrongValue : 0;
        const min: number = opposingPoints + correctValue - negValue;
        return { min, max: min + bonusValue };
    }

    // The opposing team's answer would be wrong. They could get a neg if they were the first to miss it, and the
    // protesting team could still get the tossup and bonus if they hadn't already missed it.
    const isFirstMiss: boolean = cycle.wrongBuzzes == undefined || cycle.wrongBuzzes.length === 0;
    const canProtestingTeamAnswer = !(cycle.wrongBuzzes ?? []).some(
        (buzz) => buzz.marker.player.teamName === protestingTeamName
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
        target.cycle.bonusAnswer?.receivingTeamName !== getProtestingTeamName(game, target);
    return { min: value, max: canBounceBack ? value * 2 : value };
}

function wasAccepted(target: ProtestTarget): boolean {
    if (target.type === "bonus") {
        const part: IBonusAnswerPart | undefined = target.cycle.bonusAnswer?.parts[target.event.partIndex];
        return part != undefined && part.points > 0;
    }

    return target.cycle.correctBuzz?.marker.player.teamName === target.event.teamName;
}

export function getOtherTeamName(game: GameState, teamName: string): string {
    return game.teamNames.find((name) => name !== teamName) ?? "";
}

// If it was protested because the answer should've gotten points
function isMissedAnswer(nature: string | undefined): boolean {
    return nature === "shouldHaveBeenAccepted" || nature === "shouldHaveBeenPrompted";
}

function isBlank(text: string | undefined): boolean {
    return text == undefined || text.trim() === "";
}

function parseWholeNumber(text: string): number {
    return /^\d+$/.test(text.trim()) ? parseInt(text, 10) : NaN;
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
