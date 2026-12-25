import { expect } from "chai";

import * as ProtestDialogController from "src/components/dialogs/ProtestDialogController";
import * as GameFormats from "src/state/GameFormats";
import * as TossupProtestDialogController from "src/components/dialogs/TossupProtestDialogController";
import * as TossupQuestionController from "src/components/TossupQuestionController";
import { AppState } from "src/state/AppState";
import { Cycle } from "src/state/Cycle";
import { IBonusProtest, IProtest, ITossupProtest, ProtestAction, ProtestNature } from "src/state/CustomProtest";
import { ITossupProtestEvent } from "src/state/Events";
import { GameState } from "src/state/GameState";
import { IGameFormat } from "src/state/IGameFormat";
import { ModalVisibilityStatus } from "src/state/ModalVisibilityStatus";
import { Bonus, PacketState, Tossup } from "src/state/PacketState";
import { Player } from "src/state/TeamState";
import { IPendingBonusProtestEvent } from "src/state/UIState";
import { IStatus } from "src/IStatus";

type ProtestTarget = ProtestDialogController.ProtestTarget;
type ProtestForm = ProtestDialogController.IProtestForm;
type SubmitFunction = (form: ProtestForm) => Promise<ProtestForm | undefined>;

const alice: Player = new Player("Alice Jade", "Lakeside High School A", /* isStarter */ true);
const bob: Player = new Player("José O'Brien", "Hillcrest B", /* isStarter */ true);

// Words are numbered from 0, not counting the power marker or pronunciation guide. "ends" is the last word (7).
const tossupText = 'One <em>two</em> three ("THREE") four (*) five six seven ends';
const powerPosition = 1;
const negPosition = 5;

function createAppState(format?: Partial<IGameFormat>): AppState {
    const packet: PacketState = new PacketState();
    packet.setTossups([1, 2, 3].map((n) => new Tossup(tossupText, `<b><u>Answer ${n}</u></b>`)));
    packet.setBonuses(
        [1, 2, 3].map(
            (n) =>
                new Bonus(
                    `Leadin ${n}`,
                    ["a", "b", "c"].map((part) => ({ question: `Q${n}${part}`, answer: `A${n}${part}`, value: 10 }))
                )
        )
    );

    const game: GameState = new GameState();
    game.loadPacket(packet);
    game.addNewPlayers([alice, bob]);
    game.setGameFormat({ ...GameFormats.StandardPowersMACFGameFormat, ...format });

    const appState: AppState = new AppState();
    appState.game = game;
    return appState;
}

function addCorrectBuzz(appState: AppState, player: Player, position: number, cycleIndex = 0): void {
    const game: GameState = appState.game;
    game.cycles[cycleIndex].addCorrectBuzz(
        {
            player,
            position,
            points: game.packet.tossups[cycleIndex].getPointsAtPosition(game.gameFormat, position),
            isLastWord: false,
        },
        cycleIndex,
        game.gameFormat,
        cycleIndex,
        3
    );
}

function addWrongBuzz(appState: AppState, player: Player, position: number, cycleIndex = 0): void {
    const game: GameState = appState.game;
    game.cycles[cycleIndex].addWrongBuzz(
        { player, position, points: game.gameFormat.negValue, isLastWord: false },
        cycleIndex,
        game.gameFormat
    );
}

function tossupTarget(appState: AppState, player: Player, position: number, cycleIndex = 0): ProtestTarget {
    return {
        type: "tossup",
        cycle: appState.game.cycles[cycleIndex],
        event: {
            teamName: player.teamName,
            questionIndex: cycleIndex,
            position,
            givenAnswer: "",
            reason: "",
        },
    };
}

function bonusTarget(appState: AppState, partIndex: number): ProtestTarget {
    const cycle: Cycle = appState.game.cycles[0];
    return {
        type: "bonus",
        cycle,
        event: {
            teamName: cycle.bonusAnswer?.receivingTeamName ?? "",
            questionIndex: 0,
            partIndex,
            givenAnswer: "",
            reason: "",
        },
    };
}

// What the reader enters in the form
function fillIn(target: ProtestTarget, nature: ProtestNature): ProtestForm {
    Object.assign(target.event, { nature, givenAnswer: "An answer", reason: "It's equivalent" });
    return { ...ProtestDialogController.createForm(target), readBackConfirmed: true };
}

function getSwing(appState: AppState, target: ProtestTarget, nature: ProtestNature) {
    target.event.nature = nature;
    return ProtestDialogController.getSuggestedSwing(appState.game, target);
}

describe("ProtestDialogControllerTests", () => {
    describe("Teams", () => {
        function verifyTeams(appState: AppState, target: ProtestTarget, protesting: Player, answering: Player): void {
            const game: GameState = appState.game;
            expect(ProtestDialogController.getProtestingTeamName(game, target)).to.equal(protesting.teamName);
            expect(ProtestDialogController.getAnsweringTeamName(game, target)).to.equal(answering.teamName);
        }

        it("A team protests its own wrong answer", () => {
            const appState: AppState = createAppState();
            addWrongBuzz(appState, alice, negPosition);
            verifyTeams(appState, tossupTarget(appState, alice, negPosition), alice, alice);
        });
        it("The other team protests an accepted answer", () => {
            const appState: AppState = createAppState();
            addCorrectBuzz(appState, alice, negPosition);
            verifyTeams(appState, tossupTarget(appState, alice, negPosition), bob, alice);
        });
        it("Bonus parts depend on if the answer was accepted", () => {
            const appState: AppState = createAppState();
            addCorrectBuzz(appState, alice, negPosition);
            appState.game.cycles[0].setBonusPartAnswer(0, alice.teamName, 10);
            verifyTeams(appState, bonusTarget(appState, 0), bob, alice);
            verifyTeams(appState, bonusTarget(appState, 1), alice, alice);
        });
        it("Bounceback that was accepted is protested by the team with the bonus", () => {
            const appState: AppState = createAppState({ bonusesBounceBack: true });
            addCorrectBuzz(appState, alice, negPosition);
            appState.game.cycles[0].setBonusPartAnswer(0, bob.teamName, 10);
            verifyTeams(appState, bonusTarget(appState, 0), alice, bob);
        });
        it("Either team can protest a part they both missed", () => {
            const appState: AppState = createAppState({ bonusesBounceBack: true });
            addCorrectBuzz(appState, alice, negPosition);
            appState.game.cycles[0].setBonusPartAnswer(0, alice.teamName, 10);
            const target: ProtestTarget = bonusTarget(appState, 1);
            expect(ProtestDialogController.canSwitchTeams(appState.game, target)).to.be.true;
            expect(ProtestDialogController.canSwitchTeams(appState.game, bonusTarget(appState, 0))).to.be.false;

            (target.event as IPendingBonusProtestEvent).protestingTeamName = bob.teamName;
            verifyTeams(appState, target, bob, bob);
            expect(getSwing(appState, target, "shouldHaveBeenAccepted")).to.deep.equal({ min: 10, max: 10 });
        });
    });

    it("Each form has its own UUID", () => {
        const appState: AppState = createAppState();
        const target: ProtestTarget = tossupTarget(appState, alice, negPosition);
        const ids: string[] = [1, 2].map(() => ProtestDialogController.createForm(target).protestId);
        expect(ids[0]).to.match(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
        expect(ids[0]).to.not.equal(ids[1]);
    });

    describe("getSuggestedSwing", () => {
        it("Neg, nobody else answered", () => {
            const appState: AppState = createAppState();
            addWrongBuzz(appState, alice, negPosition);
            const target: ProtestTarget = tossupTarget(appState, alice, negPosition);

            // 5 for the neg, 10 for the tossup, 30 for the bonus
            expect(getSwing(appState, target, "shouldHaveBeenAccepted")).to.deep.equal({ min: 15, max: 45 });
            expect(getSwing(appState, target, "shouldHaveBeenPrompted")).to.deep.equal({ min: 15, max: 45 });
        });
        it("Neg in power", () => {
            const appState: AppState = createAppState();
            addWrongBuzz(appState, alice, powerPosition);
            expect(
                getSwing(appState, tossupTarget(appState, alice, powerPosition), "shouldHaveBeenAccepted")
            ).to.deep.equal({ min: 20, max: 50 });
        });
        it("Neg, then the other team got the tossup and part of the bonus", () => {
            const appState: AppState = createAppState();
            addWrongBuzz(appState, alice, negPosition);
            addCorrectBuzz(appState, bob, negPosition + 1);
            appState.game.cycles[0].setBonusPartAnswer(0, bob.teamName, 10);

            // The other team loses 20 too
            expect(
                getSwing(appState, tossupTarget(appState, alice, negPosition), "shouldHaveBeenAccepted")
            ).to.deep.equal({ min: 35, max: 65 });
        });
        it("Second team to miss had no neg to get back", () => {
            const appState: AppState = createAppState();
            addWrongBuzz(appState, bob, negPosition);
            addWrongBuzz(appState, alice, negPosition + 1);
            expect(
                getSwing(appState, tossupTarget(appState, alice, negPosition + 1), "shouldHaveBeenAccepted")
            ).to.deep.equal({ min: 10, max: 40 });
        });
        it("Accepted answer, protesting team hadn't answered", () => {
            const appState: AppState = createAppState();
            addCorrectBuzz(appState, alice, negPosition);
            appState.game.cycles[0].setBonusPartAnswer(0, alice.teamName, 10);

            // Certain: the 20 points from the question. Possible: a neg, and the tossup and bonus for the other team
            expect(
                getSwing(appState, tossupTarget(appState, alice, negPosition), "shouldNotHaveBeenAccepted")
            ).to.deep.equal({ min: 20, max: 65 });
        });
        it("Accepted answer, protesting team already missed it", () => {
            const appState: AppState = createAppState();
            addWrongBuzz(appState, bob, powerPosition);
            addCorrectBuzz(appState, alice, negPosition);
            expect(
                getSwing(appState, tossupTarget(appState, alice, negPosition), "shouldNotHaveBeenAccepted")
            ).to.deep.equal({ min: 10, max: 10 });
        });
        it("No bonus in overtime", () => {
            const appState: AppState = createAppState({ regulationTossupCount: 1, overtimeIncludesBonuses: false });
            addWrongBuzz(appState, alice, negPosition, 1);
            expect(
                getSwing(appState, tossupTarget(appState, alice, negPosition, 1), "shouldHaveBeenAccepted")
            ).to.deep.equal({ min: 15, max: 15 });
        });
        it("Bonus part", () => {
            const appState: AppState = createAppState();
            addCorrectBuzz(appState, alice, negPosition);
            appState.game.cycles[0].setBonusPartAnswer(0, alice.teamName, 10);
            expect(getSwing(appState, bonusTarget(appState, 0), "shouldNotHaveBeenAccepted")).to.deep.equal({
                min: 10,
                max: 10,
            });
            expect(getSwing(appState, bonusTarget(appState, 1), "shouldHaveBeenAccepted")).to.deep.equal({
                min: 10,
                max: 10,
            });
        });
        it("Nothing to suggest", () => {
            const appState: AppState = createAppState();
            addWrongBuzz(appState, alice, negPosition);
            const target: ProtestTarget = tossupTarget(appState, alice, negPosition);
            expect(getSwing(appState, target, "noSingleAnswer")).to.be.undefined;
            expect(getSwing(appState, target, "other")).to.be.undefined;

            // The answer wasn't accepted, so this doesn't match the game
            expect(getSwing(appState, target, "shouldNotHaveBeenAccepted")).to.be.undefined;
        });
    });

    describe("getPossibleNames", () => {
        const getNames = (text: string) => ProtestDialogController.getPossibleNames(createAppState().game, text);

        it("Finds player and team names", () => {
            expect(getNames("alice's answer")).to.deep.equal(["alice"]);
            expect(getNames("Lakeside said JADE, Jade")).to.deep.equal(["Lakeside", "JADE"]);
        });
        it("Ignores accents", () => {
            expect(getNames("Jose")).to.deep.equal(["Jose"]);
        });
        it("Only matches whole words", () => {
            expect(getNames("jaded bobsled")).to.be.empty;
        });
        it("Skips short words and words in many team names", () => {
            expect(getNames("A high school B team, O")).to.be.empty;
        });
    });

    describe("createProtest", () => {
        it("Tossup", () => {
            const appState: AppState = createAppState();
            addWrongBuzz(appState, alice, negPosition);
            const target: ProtestTarget = tossupTarget(appState, alice, negPosition);
            const form: ProtestForm = {
                ...fillIn(target, "shouldHaveBeenAccepted"),
                swingText: { min: "15", max: "35" },
            };

            const protest = ProtestDialogController.createProtest(appState.game, target, form);
            const { filedAt, ...rest } = protest as ITossupProtest;
            expect(new Date(filedAt).toISOString()).to.equal(filedAt);
            expect(rest).to.deep.equal({
                type: "tossup",
                protestId: form.protestId,
                questionNumber: 1,
                cycleNumber: 1,
                questionText: tossupText,
                answerLine: "<b><u>Answer 1</u></b>",
                buzz: { position: negPosition, textToBuzz: "One two three four five six" },
                protestingTeamName: alice.teamName,
                opposingTeamName: bob.teamName,
                answeringTeamName: alice.teamName,
                score: { protesting: -5, opposing: 0 },
                givenAnswer: "An answer",
                nature: "shouldHaveBeenAccepted",
                natureOther: undefined,
                justification: "It's equivalent",
                opposingResponse: undefined,
                readBackConfirmed: true,
                swing: { min: 15, max: 35 },
                suggestedSwing: { min: 15, max: 45 },
            });
        });
        it("Bonus", () => {
            const appState: AppState = createAppState();
            addCorrectBuzz(appState, alice, negPosition);
            appState.game.cycles[0].setBonusPartAnswer(1, alice.teamName, 10);
            const target: ProtestTarget = bonusTarget(appState, 1);
            const form: ProtestForm = fillIn(target, "shouldNotHaveBeenAccepted");

            const protest = ProtestDialogController.createProtest(appState.game, target, form);
            const bonusProtest = protest as IBonusProtest;
            expect(bonusProtest.type).to.equal("bonus");
            expect(bonusProtest.partNumber).to.equal(2);
            expect(bonusProtest.leadin).to.equal("Leadin 1");
            expect(bonusProtest.questionText).to.equal("Q1b");
            expect(bonusProtest.answerLine).to.equal("A1b");
            expect(bonusProtest.answeringTeamName).to.equal(alice.teamName);
            expect(bonusProtest.score).to.deep.equal({ protesting: 0, opposing: 20 });
        });
        it("Buzz at the end has the whole question", () => {
            const game: GameState = createAppState().game;
            expect(ProtestDialogController.getTextToBuzz(game, game.packet.tossups[0], 8)).to.equal(
                "One two three four five six seven ends"
            );
        });
    });

    // Opens the form for a neg, with everything filled in
    function startProtest(
        onProtest?: (action: ProtestAction) => Promise<IStatus>
    ): { appState: AppState; cycle: Cycle; target: ProtestTarget; form: ProtestForm; submit: SubmitFunction } {
        const appState: AppState = createAppState();
        if (onProtest != undefined) {
            appState.uiState.setCustomProtest({ onProtest });
        }

        const cycle: Cycle = appState.game.cycles[0];
        addWrongBuzz(appState, alice, negPosition);
        appState.uiState.setPendingTossupProtest(alice.teamName, 0, negPosition);
        const event = appState.uiState.pendingTossupProtestEvent as ITossupProtestEvent;
        const target: ProtestTarget = { type: "tossup", cycle, event };
        const submit: SubmitFunction = (form) =>
            ProtestDialogController.submit(appState, target, form, () =>
                TossupProtestDialogController.commit(appState, cycle)
            );
        return { appState, cycle, target, form: fillIn(target, "shouldHaveBeenAccepted"), submit };
    }

    const succeed = (): Promise<IStatus> => Promise.resolve({ isError: false, status: "Protest sent." });

    describe("submit without a host", () => {
        it("Everything is optional", async () => {
            const { appState, cycle, target, form, submit } = startProtest();
            Object.assign(target.event, { nature: undefined, givenAnswer: "", reason: "" });

            expect(await submit({ ...form, readBackConfirmed: false })).to.be.undefined;
            expect(cycle.tossupProtests?.length).to.equal(1);
            expect(cycle.tossupProtests?.[0].swing).to.be.undefined;
            expect(appState.uiState.pendingTossupProtestEvent).to.be.undefined;
        });
        it("The new fields are saved, and can be edited", async () => {
            const { appState, cycle, target, form, submit } = startProtest();
            target.event.opposingResponse = "It isn't, Jade";

            expect(await submit(form)).to.be.undefined;
            const protest = cycle.tossupProtests?.[0] as ITossupProtestEvent;
            expect(protest.nature).to.equal("shouldHaveBeenAccepted");
            expect(protest.opposingResponse).to.equal("It isn't, Jade");
            expect(protest.swing).to.deep.equal({ min: 15, max: 45 });
            expect(protest.protestId).to.be.undefined;

            appState.uiState.showRemoveTossupProtestDialog(cycle, alice.teamName);
            appState.uiState.dialogState.messageDialog?.onNo?.();
            const pending = appState.uiState.pendingTossupProtestEvent as ITossupProtestEvent;
            expect(pending.nature).to.equal("shouldHaveBeenAccepted");
            expect(pending.opposingResponse).to.equal("It isn't, Jade");

            // Fields can be cleared too
            const editForm = ProtestDialogController.createForm({ type: "tossup", cycle, event: pending });
            expect(editForm.swingText).to.deep.equal({ min: "15", max: "45" });
            await ProtestDialogController.submit(
                appState,
                { type: "tossup", cycle, event: pending },
                { ...editForm, swingText: { min: "", max: "" } },
                () => TossupProtestDialogController.commit(appState, cycle)
            );
            expect(cycle.tossupProtests?.length).to.equal(1);
            expect(cycle.tossupProtests?.[0].swing).to.be.undefined;
        });
        it("An invalid swing is a problem", async () => {
            const { cycle, form, submit } = startProtest();
            const next = await submit({ ...form, swingText: { min: "20", max: "10" } });
            expect(next?.showProblems).to.be.true;
            expect(cycle.tossupProtests).to.be.undefined;
        });
    });

    describe("submit to a host", () => {
        it("Success adds the protest to the game with its ID", async () => {
            const actions: ProtestAction[] = [];
            const { appState, cycle, form, submit } = startProtest((action) => {
                actions.push(action);
                return succeed();
            });

            expect(await submit(form)).to.be.undefined;
            expect(actions.length).to.equal(1);
            expect((actions[0] as { protest: IProtest }).protest.protestId).to.equal(form.protestId);
            expect(cycle.tossupProtests?.[0].protestId).to.equal(form.protestId);
            expect(appState.uiState.pendingTossupProtestEvent).to.be.undefined;
            expect(appState.uiState.dialogState.visibleDialog).to.equal(ModalVisibilityStatus.Message);
            expect(appState.uiState.dialogState.messageDialog?.message).to.equal("Protest sent.");
        });
        it("Failure and rejection keep the form open, and a retry has the same ID", async () => {
            const ids: string[] = [];
            const results: (() => Promise<IStatus>)[] = [
                () => Promise.resolve({ isError: true, status: "Protests are off." }),
                () => Promise.reject(new Error("Network error")),
                succeed,
            ];
            const { appState, cycle, form, submit } = startProtest((action) => {
                ids.push((action as { protest: IProtest }).protest.protestId);
                return results[ids.length - 1]();
            });

            let next: ProtestForm | undefined = form;
            for (const error of ["Protests are off.", "Network error"]) {
                next = await submit(next as ProtestForm);
                expect(next?.submitError).to.equal(error);
                expect(appState.uiState.pendingTossupProtestEvent?.reason).to.equal("It's equivalent");
                expect(cycle.tossupProtests).to.be.undefined;
            }

            expect(await submit(next as ProtestForm)).to.be.undefined;
            expect(new Set(ids).size).to.equal(1);
            expect(ids.length).to.equal(3);
        });
        it("Doesn't submit an incomplete form", async () => {
            let count = 0;
            const { appState, target, form, submit } = startProtest(() => {
                count++;
                return succeed();
            });
            Object.assign(target.event, { nature: "other", reason: " " });
            const badForm: ProtestForm = { ...form, readBackConfirmed: false, swingText: { min: "20", max: "10" } };

            const next = await submit(badForm);
            expect(count).to.equal(0);
            expect(next?.showProblems).to.be.true;
            expect(Object.keys(ProtestDialogController.getProblems(appState, target, badForm))).to.have.members([
                "natureOther",
                "reason",
                "swing",
                "readBackConfirmed",
            ]);
        });
        it("Possible names are a warning, not an error", async () => {
            let count = 0;
            const { target, form, submit } = startProtest(() => {
                count++;
                return succeed();
            });
            target.event.givenAnswer = "Jade Emperor";

            const first = (await submit(form)) as ProtestForm;
            expect(count).to.equal(0);
            expect(first.nameWarningText).to.not.be.undefined;

            // Changing the text checks it again
            target.event.reason = "Alice said so";
            const second = (await submit(first)) as ProtestForm;
            expect(count).to.equal(0);

            expect(await submit(second)).to.be.undefined;
            expect(count).to.equal(1);
        });
    });

    describe("withdraw", () => {
        // A submitted protest of a neg. isError is what the host says when it's withdrawn
        async function submitProtest(
            isError = false
        ): Promise<{ appState: AppState; cycle: Cycle; protestId: string; withdrawnIds: string[] }> {
            const withdrawnIds: string[] = [];
            const { appState, cycle, form, submit } = startProtest((action) => {
                if (action.action === "submit") {
                    return succeed();
                }

                withdrawnIds.push(action.protestId);
                return Promise.resolve({ isError, status: isError ? "No connection." : "" });
            });
            await submit(form);
            appState.uiState.dialogState.hideMessageDialog();
            return { appState, cycle, protestId: form.protestId, withdrawnIds };
        }

        async function confirm(appState: AppState): Promise<void> {
            const messageDialog = appState.uiState.dialogState.messageDialog;
            expect(messageDialog?.title).to.equal("Withdraw protest");
            appState.uiState.dialogState.hideMessageDialog();
            messageDialog?.onOK?.();
            await new Promise((resolve) => setTimeout(resolve, 0));
        }

        it("Submitted protests can be withdrawn, but not edited", async () => {
            const { appState, cycle, protestId, withdrawnIds } = await submitProtest();
            appState.uiState.showRemoveTossupProtestDialog(cycle, alice.teamName);
            expect(appState.uiState.dialogState.messageDialog?.onNo).to.be.undefined;
            expect(withdrawnIds).to.be.empty;
            expect(cycle.tossupProtests?.length).to.equal(1);

            await confirm(appState);
            expect(withdrawnIds).to.deep.equal([protestId]);
            expect(cycle.tossupProtests).to.be.undefined;
            expect(cycle.wrongBuzzes?.length).to.equal(1);
        });
        it("The protest stays if the host couldn't withdraw it", async () => {
            const { appState, cycle } = await submitProtest(/* isError */ true);
            TossupQuestionController.changeBuzz(appState, cycle, (c) =>
                c.removeWrongBuzz(alice, appState.game.gameFormat)
            );
            await confirm(appState);

            expect(cycle.tossupProtests?.length).to.equal(1);
            expect(cycle.wrongBuzzes?.length).to.equal(1);
            expect(appState.uiState.dialogState.messageDialog?.message).to.contain("No connection.");
        });
        it("Removing the buzz withdraws the protest first", async () => {
            const { appState, cycle, protestId, withdrawnIds } = await submitProtest();
            TossupQuestionController.changeBuzz(appState, cycle, (c) =>
                c.removeWrongBuzz(alice, appState.game.gameFormat)
            );
            expect(cycle.wrongBuzzes?.length).to.equal(1);

            await confirm(appState);
            expect(withdrawnIds).to.deep.equal([protestId]);
            expect(cycle.wrongBuzzes).to.be.empty;
            expect(cycle.tossupProtests).to.be.undefined;
        });
        it("Moving the buzz, or changing it to correct, withdraws the protest", async () => {
            const format: IGameFormat = createAppState().game.gameFormat;
            const changes: ((cycle: Cycle) => void)[] = [
                (c) => c.addWrongBuzz({ player: alice, position: 2, points: -5 }, 0, format),
                (c) => c.addCorrectBuzz({ player: alice, position: negPosition, points: 10 }, 0, format, 0, 3),
            ];
            for (const change of changes) {
                const { appState, cycle, withdrawnIds } = await submitProtest();
                TossupQuestionController.changeBuzz(appState, cycle, change);
                await confirm(appState);
                expect(withdrawnIds.length).to.equal(1);
                expect(cycle.tossupProtests).to.be.undefined;
            }
        });
        it("Other buzzes can change without withdrawing it", async () => {
            const { appState, cycle, withdrawnIds } = await submitProtest();
            const add = (c: Cycle) =>
                c.addCorrectBuzz(
                    { player: bob, position: negPosition + 1, points: 10 },
                    0,
                    appState.game.gameFormat,
                    0,
                    3
                );
            TossupQuestionController.changeBuzz(appState, cycle, add);
            expect(cycle.correctBuzz?.marker.player.teamName).to.equal(bob.teamName);

            TossupQuestionController.changeBuzz(appState, cycle, (c) => c.removeCorrectBuzz());
            expect(cycle.correctBuzz).to.be.undefined;
            expect(appState.uiState.dialogState.messageDialog).to.be.undefined;
            expect(cycle.tossupProtests?.length).to.equal(1);
            expect(withdrawnIds).to.be.empty;
        });
        it("Undoing a correct buzz withdraws its tossup and bonus protests", async () => {
            const withdrawnIds: string[] = [];
            const appState: AppState = createAppState();
            appState.uiState.setCustomProtest({
                onProtest: (action) => {
                    withdrawnIds.push((action as { protestId: string }).protestId);
                    return succeed();
                },
            });
            addCorrectBuzz(appState, alice, negPosition);
            const cycle: Cycle = appState.game.cycles[0];
            cycle.addTossupProtest(alice.teamName, 0, negPosition, "", "", { protestId: "tossup" });
            cycle.addBonusProtest(0, 1, "", "", alice.teamName, { protestId: "bonus" });

            TossupQuestionController.changeBuzz(appState, cycle, (c) => c.removeCorrectBuzz());
            await confirm(appState);
            expect(withdrawnIds).to.deep.equal(["tossup", "bonus"]);
            expect(cycle.correctBuzz).to.be.undefined;
            expect(cycle.tossupProtests).to.be.undefined;
            expect(cycle.bonusProtests).to.be.undefined;
        });
        it("Other events don't drop a submitted protest, but still drop the rest", () => {
            for (const protestId of [undefined, "id"]) {
                const appState: AppState = createAppState();
                addCorrectBuzz(appState, alice, negPosition);
                const cycle: Cycle = appState.game.cycles[0];
                cycle.addBonusProtest(0, 1, "", "", alice.teamName, { protestId });
                cycle.addThrownOutTossup(0);
                expect(cycle.bonusProtests?.length ?? 0).to.equal(protestId ? 1 : 0);

                addWrongBuzz(appState, bob, negPosition);
                cycle.addTossupProtest(bob.teamName, 0, negPosition, "", "", { protestId });
                cycle.addPlayerLeaves(bob);
                expect(cycle.tossupProtests?.length ?? 0).to.equal(protestId ? 1 : 0);
            }
        });
    });
});
