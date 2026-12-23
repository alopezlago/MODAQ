import { expect } from "chai";

import * as CustomProtestDialogController from "src/components/dialogs/CustomProtestDialogController";
import * as GameFormats from "src/state/GameFormats";
import { AppState } from "src/state/AppState";
import { Cycle } from "src/state/Cycle";
import { IBonusProtest, IProtest, ISubmittedProtest, ITossupProtest, ProtestNature } from "src/state/CustomProtest";
import { GameState } from "src/state/GameState";
import { IGameFormat } from "src/state/IGameFormat";
import { ModalVisibilityStatus } from "src/state/ModalVisibilityStatus";
import { Bonus, PacketState, Tossup } from "src/state/PacketState";
import { PendingCustomProtest } from "src/state/PendingCustomProtest";
import { Player } from "src/state/TeamState";
import { IStatus } from "src/IStatus";

type ProtestTarget = CustomProtestDialogController.ProtestTarget;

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
    appState.uiState.setCustomProtest(createCustomProtest());
    return appState;
}

function createCustomProtest(
    submittedProtests: ISubmittedProtest[] = [],
    onSubmit: (protest: IProtest) => Promise<IStatus> = () =>
        Promise.resolve({ isError: false, status: "Protest sent." })
) {
    return { onSubmit, submittedProtests, submittedMessage: "Move on to the next round." };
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

function fillIn(pending: PendingCustomProtest, nature: ProtestNature): PendingCustomProtest {
    pending.setNature(nature);
    pending.setText("givenAnswer", "An answer");
    pending.setText("justification", "It's equivalent");
    pending.setReadBackConfirmed(true);
    return pending;
}

function getSwing(appState: AppState, target: ProtestTarget, nature: ProtestNature) {
    const pending = CustomProtestDialogController.createPendingProtest(appState, target);
    pending.setNature(nature);
    return CustomProtestDialogController.getSuggestedSwing(appState.game, target, pending);
}

describe("CustomProtestDialogControllerTests", () => {
    describe("createPendingProtest", () => {
        it("A team protests its own wrong answer", () => {
            const appState: AppState = createAppState();
            addWrongBuzz(appState, alice, negPosition);

            const pending = CustomProtestDialogController.createPendingProtest(
                appState,
                tossupTarget(appState, alice, negPosition)
            );
            expect(pending.protestingTeamName).to.equal(alice.teamName);
            expect(pending.opposingTeamName).to.equal(bob.teamName);
        });
        it("The other team protests an accepted answer", () => {
            const appState: AppState = createAppState();
            addCorrectBuzz(appState, alice, negPosition);

            const pending = CustomProtestDialogController.createPendingProtest(
                appState,
                tossupTarget(appState, alice, negPosition)
            );
            expect(pending.protestingTeamName).to.equal(bob.teamName);
            expect(pending.opposingTeamName).to.equal(alice.teamName);
        });
        it("Bonus parts depend on if the answer was accepted", () => {
            const appState: AppState = createAppState();
            addCorrectBuzz(appState, alice, negPosition);
            appState.game.cycles[0].setBonusPartAnswer(0, alice.teamName, 10);

            const accepted = CustomProtestDialogController.createPendingProtest(appState, bonusTarget(appState, 0));
            const wrong = CustomProtestDialogController.createPendingProtest(appState, bonusTarget(appState, 1));
            expect(accepted.protestingTeamName).to.equal(bob.teamName);
            expect(wrong.protestingTeamName).to.equal(alice.teamName);
        });
        it("Bounceback that was accepted is protested by the team with the bonus", () => {
            const appState: AppState = createAppState({ bonusesBounceBack: true });
            addCorrectBuzz(appState, alice, negPosition);
            appState.game.cycles[0].setBonusPartAnswer(0, bob.teamName, 10);

            const target: ProtestTarget = bonusTarget(appState, 0);
            const pending = CustomProtestDialogController.createPendingProtest(appState, target);
            expect(CustomProtestDialogController.getAnsweringTeamName(target)).to.equal(bob.teamName);
            expect(pending.protestingTeamName).to.equal(alice.teamName);
        });
        it("Each protest has its own UUID", () => {
            const appState: AppState = createAppState();
            addWrongBuzz(appState, alice, negPosition);
            const target: ProtestTarget = tossupTarget(appState, alice, negPosition);
            const ids: string[] = [1, 2].map(
                () => CustomProtestDialogController.createPendingProtest(appState, target).protestId
            );
            expect(ids[0]).to.match(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
            expect(ids[0]).to.not.equal(ids[1]);
        });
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

            // Switching the teams doesn't match it either
            const pending = CustomProtestDialogController.createPendingProtest(appState, target);
            pending.setNature("shouldHaveBeenAccepted");
            pending.switchTeams();
            expect(CustomProtestDialogController.getSuggestedSwing(appState.game, target, pending)).to.be.undefined;
        });
    });

    describe("getPossibleNames", () => {
        const getNames = (text: string) => CustomProtestDialogController.getPossibleNames(createAppState().game, text);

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
            const pending = fillIn(
                CustomProtestDialogController.createPendingProtest(appState, target),
                "shouldHaveBeenAccepted"
            );
            pending.setSwingText("15", "35");

            const protest = CustomProtestDialogController.createProtest(appState.game, target, pending);
            const { filedAt, ...rest } = protest as ITossupProtest;
            expect(new Date(filedAt).toISOString()).to.equal(filedAt);
            expect(rest).to.deep.equal({
                type: "tossup",
                protestId: pending.protestId,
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
            const pending = fillIn(
                CustomProtestDialogController.createPendingProtest(appState, target),
                "shouldNotHaveBeenAccepted"
            );

            const protest = CustomProtestDialogController.createProtest(appState.game, target, pending);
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
            expect(CustomProtestDialogController.getTextToBuzz(game, game.packet.tossups[0], 8)).to.equal(
                "One two three four five six seven ends"
            );
        });
    });

    describe("submit", () => {
        function startProtest(
            onSubmit: (protest: IProtest) => Promise<IStatus>
        ): { appState: AppState; target: ProtestTarget; pending: PendingCustomProtest } {
            const appState: AppState = createAppState();
            appState.uiState.setCustomProtest(createCustomProtest([], onSubmit));
            addWrongBuzz(appState, alice, negPosition);
            CustomProtestDialogController.openTossupProtest(
                appState,
                appState.game.cycles[0],
                alice.teamName,
                0,
                negPosition
            );

            const target: ProtestTarget = tossupTarget(appState, alice, negPosition);
            const pending = fillIn(
                CustomProtestDialogController.createPendingProtest(appState, target),
                "shouldHaveBeenAccepted"
            );
            return { appState, target, pending };
        }

        it("Success closes the form and adds the protest to the game", async () => {
            const protests: IProtest[] = [];
            const { appState, target, pending } = startProtest((protest) => {
                protests.push(protest);
                return Promise.resolve({ isError: false, status: "Protest sent." });
            });

            await CustomProtestDialogController.submit(appState, target, pending);

            expect(protests.map((protest) => protest.protestId)).to.deep.equal([pending.protestId]);
            expect(appState.uiState.pendingTossupProtestEvent).to.be.undefined;
            expect(appState.uiState.dialogState.visibleDialog).to.equal(ModalVisibilityStatus.Message);
            expect(appState.uiState.dialogState.messageDialog?.message).to.equal(
                "Protest sent. Move on to the next round."
            );
            expect(appState.game.cycles[0].tossupProtests).to.deep.equal([
                {
                    teamName: alice.teamName,
                    questionIndex: 0,
                    position: negPosition,
                    givenAnswer: "An answer",
                    reason: "It's equivalent",
                },
            ]);
        });
        it("Failure and rejection keep the form open, and a retry has the same ID", async () => {
            const ids: string[] = [];
            const results: (() => Promise<IStatus>)[] = [
                () => Promise.resolve({ isError: true, status: "Protests are off." }),
                () => Promise.reject(new Error("Network error")),
                () => Promise.resolve({ isError: false, status: "" }),
            ];
            const { appState, target, pending } = startProtest((protest) => {
                ids.push(protest.protestId);
                return results[ids.length - 1]();
            });

            for (const error of ["Protests are off.", "Network error"]) {
                await CustomProtestDialogController.submit(appState, target, pending);
                expect(pending.submitError).to.equal(error);
                expect(pending.isSubmitting).to.be.false;
                expect(pending.justification).to.equal("It's equivalent");
                expect(appState.uiState.pendingTossupProtestEvent).to.not.be.undefined;
                expect(appState.game.cycles[0].tossupProtests).to.be.undefined;
            }

            await CustomProtestDialogController.submit(appState, target, pending);
            expect(appState.uiState.pendingTossupProtestEvent).to.be.undefined;
            expect(new Set(ids).size).to.equal(1);
            expect(ids.length).to.equal(3);
        });
        it("Can't submit twice at once", async () => {
            let count = 0;
            const { appState, target, pending } = startProtest(() => {
                count++;
                return Promise.resolve({ isError: false, status: "" });
            });

            await Promise.all([
                CustomProtestDialogController.submit(appState, target, pending),
                CustomProtestDialogController.submit(appState, target, pending),
            ]);
            expect(count).to.equal(1);
        });
        it("Doesn't submit an incomplete form", async () => {
            let count = 0;
            const { appState, target, pending } = startProtest(() => {
                count++;
                return Promise.resolve({ isError: false, status: "" });
            });
            pending.setText("justification", " ");
            pending.setReadBackConfirmed(false);
            pending.setSwingText("20", "10");
            pending.setNature("other");

            await CustomProtestDialogController.submit(appState, target, pending);
            expect(count).to.equal(0);
            expect(pending.showProblems).to.be.true;
            expect(
                Object.keys(CustomProtestDialogController.getProblems(appState.game, target, pending))
            ).to.have.members(["natureOther", "justification", "swing", "readBackConfirmed"]);
        });
        it("Possible names are a warning, not an error", async () => {
            let count = 0;
            const { appState, target, pending } = startProtest(() => {
                count++;
                return Promise.resolve({ isError: false, status: "" });
            });
            pending.setText("givenAnswer", "Jade Emperor");

            await CustomProtestDialogController.submit(appState, target, pending);
            expect(count).to.equal(0);
            expect(pending.nameWarningShown).to.be.true;

            // Changing the text checks it again
            pending.setText("justification", "Alice said so");
            await CustomProtestDialogController.submit(appState, target, pending);
            expect(count).to.equal(0);

            await CustomProtestDialogController.submit(appState, target, pending);
            expect(count).to.equal(1);
        });
    });

    describe("submitted protests", () => {
        const submittedTossup: ISubmittedProtest = {
            type: "tossup",
            protestId: "1",
            questionNumber: 1,
            protestingTeamName: alice.teamName,
            answeringTeamName: alice.teamName,
            swing: { min: 15, max: 45 },
        };
        const submittedBonus: ISubmittedProtest = {
            type: "bonus",
            protestId: "2",
            questionNumber: 1,
            partNumber: 2,
            protestingTeamName: alice.teamName,
            answeringTeamName: alice.teamName,
            swing: { min: 10, max: 10 },
        };

        it("Can't be opened again, even if the game has no record of them", () => {
            const appState: AppState = createAppState();
            appState.uiState.setCustomProtest(createCustomProtest([submittedTossup, submittedBonus]));
            const cycle: Cycle = appState.game.cycles[0];

            CustomProtestDialogController.openTossupProtest(appState, cycle, alice.teamName, 0, negPosition);
            CustomProtestDialogController.openBonusProtest(appState, cycle, alice.teamName, 0, 1);

            expect(CustomProtestDialogController.hasTossupProtest(appState, cycle, 0, alice.teamName)).to.be.true;
            expect(CustomProtestDialogController.hasBonusProtest(appState, cycle, 0, 1)).to.be.true;
            expect(appState.uiState.pendingTossupProtestEvent).to.be.undefined;
            expect(appState.uiState.pendingBonusProtestEvent).to.be.undefined;
            expect(appState.uiState.dialogState.visibleDialog).to.equal(ModalVisibilityStatus.Message);
        });
        it("Other answers can still be protested", () => {
            const appState: AppState = createAppState();
            appState.uiState.setCustomProtest(createCustomProtest([submittedTossup, submittedBonus]));
            const cycle: Cycle = appState.game.cycles[0];

            CustomProtestDialogController.openTossupProtest(appState, cycle, bob.teamName, 0, negPosition);
            CustomProtestDialogController.openBonusProtest(appState, cycle, alice.teamName, 0, 0);
            expect(appState.uiState.pendingTossupProtestEvent?.teamName).to.equal(bob.teamName);
            expect(appState.uiState.pendingBonusProtestEvent?.partIndex).to.equal(0);
        });
        it("Without a custom protest, an existing protest can still be edited or removed", () => {
            const appState: AppState = createAppState();
            appState.uiState.setCustomProtest(undefined);
            addWrongBuzz(appState, alice, negPosition);
            const cycle: Cycle = appState.game.cycles[0];
            cycle.addTossupProtest(alice.teamName, 0, negPosition, "Answer", "Reason");

            CustomProtestDialogController.openTossupProtest(appState, cycle, alice.teamName, 0, negPosition);
            expect(appState.uiState.pendingTossupProtestEvent).to.be.undefined;
            expect(appState.uiState.dialogState.messageDialog?.title).to.equal("Remove protest");
        });
    });
});
