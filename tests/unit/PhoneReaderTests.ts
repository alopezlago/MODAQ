import { assert, expect } from "chai";

import * as CycleChooserController from "src/components/CycleChooserController";
import * as GameFormats from "src/state/GameFormats";
import * as TossupQuestionController from "src/components/TossupQuestionController";
import { nearestBox, placeMenu } from "src/components/phone/PhoneMenuPlacement";
import { getPlayerPoints, signed } from "src/components/phone/PhoneScores";
import { AppState } from "src/state/AppState";
import { Bonus, PacketState, Tossup } from "src/state/PacketState";
import { clampSizeChange } from "src/state/PhoneView";
import { Player } from "src/state/TeamState";
import { UndoHistory } from "src/state/UndoHistory";

const alice: Player = new Player("Alice", "Alpha", true);
const amy: Player = new Player("Amy", "Alpha", true);
const bob: Player = new Player("Bob", "Beta", true);
const bench: Player = new Player("Ben", "Beta", false);

function createAppState(): AppState {
    const appState: AppState = new AppState();
    appState.game.addNewPlayers([alice, amy, bob, bench]);
    appState.game.setGameFormat(GameFormats.StandardPowersMACFGameFormat);
    const packet: PacketState = new PacketState();
    packet.setTossups([
        new Tossup("one two three (*) four five six seven", "First"),
        new Tossup("one two three four five", "Second"),
    ]);
    const bonus = (): Bonus =>
        new Bonus("Leadin", [
            { question: "a", answer: "A", value: 10 },
            { question: "b", answer: "B", value: 10 },
            { question: "c", answer: "C", value: 10 },
        ]);
    packet.setBonuses([bonus(), bonus()]);
    appState.game.loadPacket(packet);
    return appState;
}

describe("PhoneReaderTests", () => {
    describe("placeMenu", () => {
        const view = { viewTop: 100, viewBottom: 600, menuHeight: 200 };
        it("Goes under the word when it fits", () => {
            const placement = placeMenu({ ...view, wordTop: 150, wordBottom: 180 });
            expect(placement).to.deep.equal({ top: 190, fits: true });
        });
        it("Goes over the word when it doesn't fit under", () => {
            const placement = placeMenu({ ...view, wordTop: 500, wordBottom: 530 });
            expect(placement).to.deep.equal({ top: 290, fits: true });
        });
        it("Never covers the word, whatever the size", () => {
            for (let menuHeight = 60; menuHeight < 900; menuHeight += 40) {
                for (let wordTop = 106; wordTop < 560; wordTop += 13) {
                    const wordBottom: number = wordTop + 30;
                    const placement = placeMenu({ ...view, menuHeight, wordTop, wordBottom });
                    const height: number = placement.maxHeight ?? menuHeight;
                    expect(placement.top >= wordBottom || placement.top + height <= wordTop, `${menuHeight} ${wordTop}`).to
                        .be.true;
                }
            }
        });
    });

    describe("nearestBox", () => {
        const boxes = [
            { left: 0, right: 40, top: 0, bottom: 20 },
            { left: 50, right: 90, top: 0, bottom: 20 },
        ];
        it("Takes the closest word to a tap between two", () => expect(nearestBox(boxes, 47, 10)).to.equal(1));
        it("Ignores a tap far from any", () => expect(nearestBox(boxes, 20, 80)).to.equal(-1));
    });

    describe("recordRuling", () => {
        it("Rules correct in power and starts the bonus unmarked", () => {
            const appState: AppState = createAppState();
            TossupQuestionController.recordRuling(appState, alice, 1, true);
            const cycle = appState.game.cycles[0];
            expect(cycle.correctBuzz?.marker.points).to.equal(15);
            expect(cycle.bonusAnswer?.parts.map((part) => part.teamName)).to.deep.equal(["", "", ""]);
        });
        it("Moving a correct buzz keeps its bonus", () => {
            const appState: AppState = createAppState();
            TossupQuestionController.recordRuling(appState, alice, 1, true);
            appState.game.cycles[0].setBonusPartAnswer(0, "Alpha", 10);
            TossupQuestionController.recordRuling(appState, alice, 4, true, alice);
            const cycle = appState.game.cycles[0];
            expect(cycle.correctBuzz?.marker.position).to.equal(4);
            expect(cycle.correctBuzz?.marker.points).to.equal(10);
            expect(cycle.bonusAnswer?.parts[0].points).to.equal(10);
        });
        it("The same ruling twice doesn't take it away", () => {
            const appState: AppState = createAppState();
            TossupQuestionController.recordRuling(appState, bob, 2, false);
            TossupQuestionController.recordRuling(appState, bob, 3, false, bob);
            expect(appState.game.cycles[0].wrongBuzzes?.map((buzz) => buzz.marker.position)).to.deep.equal([3]);
            expect(appState.game.finalScore).to.deep.equal([0, -5]);
        });
        it("Changing the player moves the ruling to them", () => {
            const appState: AppState = createAppState();
            TossupQuestionController.recordRuling(appState, bob, 2, false);
            TossupQuestionController.recordRuling(appState, alice, 2, false, bob);
            expect(appState.game.cycles[0].wrongBuzzes?.map((buzz) => buzz.marker.player.name)).to.deep.equal(["Alice"]);
        });
        it("Changing wrong to correct leaves one buzz", () => {
            const appState: AppState = createAppState();
            TossupQuestionController.recordRuling(appState, alice, 2, false);
            TossupQuestionController.recordRuling(appState, alice, 2, true, alice);
            expect(appState.game.cycles[0].wrongBuzzes ?? []).to.have.length(0);
            expect(appState.game.finalScore).to.deep.equal([15, 0]);
        });
        it("Puts someone on the bench in the game", () => {
            const appState: AppState = createAppState();
            TossupQuestionController.recordRuling(appState, bench, 5, true);
            expect(appState.game.cycles[0].correctBuzz?.marker.player.name).to.equal("Ben");
            expect(Array.from(appState.game.getActivePlayers("Beta", 0)).map((player) => player.name)).to.include("Ben");
        });
        it("Refuses a word that isn't there", () => {
            const appState: AppState = createAppState();
            expect(TossupQuestionController.recordRuling(appState, bob, 99, true)).to.be.undefined;
        });
    });

    describe("UndoHistory", () => {
        it("Undoes one ruling at a time, however many events it took", () => {
            const appState: AppState = createAppState();
            const history: UndoHistory = new UndoHistory(appState);
            const stop = history.watch();
            TossupQuestionController.recordRuling(appState, bob, 2, false);
            expect(history.depth).to.equal(1);
            TossupQuestionController.recordRuling(appState, alice, 2, false, bob);
            expect(history.depth).to.equal(2);
            expect(history.undo()).to.be.true;
            expect(appState.game.cycles[0].wrongBuzzes?.map((buzz) => buzz.marker.player.name)).to.deep.equal(["Bob"]);
            expect(history.undo()).to.be.true;
            expect(appState.game.cycles[0].wrongBuzzes ?? []).to.have.length(0);
            expect(history.undo()).to.be.false;
            stop();
        });
        it("Keeps recording after an undo, and forgets on a new packet", () => {
            const appState: AppState = createAppState();
            const history: UndoHistory = new UndoHistory(appState);
            const stop = history.watch();
            TossupQuestionController.recordRuling(appState, bob, 2, false);
            history.undo();
            TossupQuestionController.recordRuling(appState, alice, 2, true);
            expect(history.depth).to.equal(1);
            const resets: number = history.resets;
            const packet: PacketState = new PacketState();
            packet.setTossups([new Tossup("another one", "Third")]);
            appState.game.loadPacket(packet);
            expect(history.depth).to.equal(0);
            expect(history.resets).to.be.greaterThan(resets);
            stop();
        });
    });

    describe("Steps", () => {
        it("The phone view reads the tossup, then its bonus", () => {
            const appState: AppState = createAppState();
            appState.uiState.setPhoneView(true);
            expect(CycleChooserController.nextStepIsBonus(appState)).to.be.false;
            TossupQuestionController.recordRuling(appState, alice, 5, true);
            expect(CycleChooserController.nextStepIsBonus(appState)).to.be.true;
            CycleChooserController.next(appState);
            expect(CycleChooserController.isOnBonus(appState)).to.be.true;
            CycleChooserController.next(appState);
            expect(appState.uiState.cycleIndex).to.equal(1);
            expect(CycleChooserController.isOnBonus(appState)).to.be.false;
        });
        it("The desktop page still shows both together", () => {
            const appState: AppState = createAppState();
            TossupQuestionController.recordRuling(appState, alice, 5, true);
            expect(CycleChooserController.nextStepIsBonus(appState)).to.be.false;
        });
    });

    it("A missed part scores nothing", () => {
        const appState: AppState = createAppState();
        TossupQuestionController.recordRuling(appState, alice, 5, true);
        appState.game.cycles[0].setBonusPartAnswer(0, "Alpha", 0);
        appState.game.cycles[0].setBonusPartAnswer(1, "Alpha", 10);
        assert.deepEqual(appState.game.finalScore, [20, 0]);
        expect(getPlayerPoints(appState.game)(alice)).to.equal(10);
    });
    it("Points as said on a ruling", () => {
        expect([15, -5, 0].map(signed)).to.deep.equal(["+15", "−5", "0"]);
        expect(clampSizeChange(NaN)).to.equal(0);
        expect(clampSizeChange(40)).to.equal(12);
    });
});
