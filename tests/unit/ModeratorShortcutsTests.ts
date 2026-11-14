import { expect } from "chai";

import {
    chordOf,
    defaultShortcuts,
    findConflicts,
    findPlayerKey,
    keyLabel,
    playerKeys,
    resolveShortcuts,
    rowsShortcuts,
} from "src/state/ModeratorShortcuts";

function key(code: string, modifiers: { shift?: boolean; ctrl?: boolean } = {}) {
    return {
        code,
        shiftKey: modifiers.shift === true,
        ctrlKey: modifiers.ctrl === true,
        altKey: false,
        metaKey: false,
    };
}

const twoTeams = [
    { teamName: "A" },
    { teamName: "A" },
    { teamName: "A" },
    { teamName: "A" },
    { teamName: "B" },
    { teamName: "B" },
    { teamName: "B" },
    { teamName: "B" },
];

describe("ModeratorShortcutsTests", () => {
    describe("chordOf", () => {
        it("names the physical key, with Shift", () => {
            expect(chordOf(key("KeyQ"))).to.equal("KeyQ");
            expect(chordOf(key("KeyE", { shift: true }))).to.equal("Shift+KeyE");
            expect(chordOf(key("Space"))).to.equal("Space");
        });

        it("counts the number pad as the digits", () => {
            expect(chordOf(key("Numpad3"))).to.equal("Digit3");
        });

        it("leaves Ctrl chords and other keys alone", () => {
            expect(chordOf(key("KeyZ", { ctrl: true }))).to.be.undefined;
            expect(chordOf(key("ArrowLeft"))).to.be.undefined;
            expect(chordOf(key("Escape"))).to.be.undefined;
        });
    });

    it("labels keys the way they're printed", () => {
        expect(keyLabel("KeyQ")).to.equal("Q");
        expect(keyLabel("Shift+Digit1")).to.equal("Shift+1");
        expect(keyLabel("Semicolon")).to.equal(";");
        expect(keyLabel("Space")).to.equal("Space");
    });

    describe("resolveShortcuts", () => {
        it("gives the defaults for nothing saved", () => {
            expect(resolveShortcuts(undefined)).to.deep.equal(defaultShortcuts);
            expect(resolveShortcuts("junk")).to.deep.equal(defaultShortcuts);
        });

        it("keeps good keys and replaces bad ones", () => {
            const resolved = resolveShortcuts({ actions: { next: "KeyJ", buzz: "ArrowUp" } });
            expect(resolved.actions.next).to.equal("KeyJ");
            expect(resolved.actions.buzz).to.equal("Space");
            expect(resolved.actions.previous).to.equal("KeyP");
        });

        it("fills in the rows when the layout is rows with none saved", () => {
            expect(resolveShortcuts({ playerLayout: "rows" }).teamKeys).to.deep.equal(rowsShortcuts.teamKeys);
        });
    });

    describe("findConflicts", () => {
        it("finds none in either preset", () => {
            expect(findConflicts(defaultShortcuts)).to.be.empty;
            expect(findConflicts(rowsShortcuts)).to.be.empty;
        });

        it("finds a team row that takes the errata key", () => {
            const conflicts = findConflicts({ ...rowsShortcuts, actions: defaultShortcuts.actions });
            const chords: string[] = conflicts.map((conflict) => conflict.chord);
            expect(chords).to.include("KeyE");
            expect(chords).to.include("Shift+KeyE");
            expect(chords).to.include("KeyW");
            // Klaxon's reset buzzer was on R, the second team's fourth player now
            expect(chords).to.include("KeyR");
        });

        it("finds an action on a bonus part key", () => {
            const conflicts = findConflicts({
                ...defaultShortcuts,
                actions: { ...defaultShortcuts.actions, next: "Digit2" },
            });
            expect(conflicts.map((conflict) => conflict.chord)).to.deep.equal(["Digit2"]);
        });

        it("finds two actions on one key", () => {
            const conflicts = findConflicts({
                ...defaultShortcuts,
                actions: { ...defaultShortcuts.actions, next: "KeyP" },
            });
            expect(conflicts).to.have.length(1);
            expect(conflicts[0].uses).to.deep.equal(["Next", "Previous"]);
        });
    });

    describe("playerKeys", () => {
        it("numbers the pad 1-8 by default", () => {
            expect(playerKeys(defaultShortcuts, twoTeams, ["A", "B"], false)).to.deep.equal([
                "Digit1",
                "Digit2",
                "Digit3",
                "Digit4",
                "Digit5",
                "Digit6",
                "Digit7",
                "Digit8",
            ]);
        });

        it("puts the second team on Q W E R", () => {
            expect(playerKeys(rowsShortcuts, twoTeams, ["A", "B"], false)).to.deep.equal([
                "Digit1",
                "Digit2",
                "Digit3",
                "Digit4",
                "KeyQ",
                "KeyW",
                "KeyE",
                "KeyR",
            ]);
        });

        it("keeps the numbers when everyone plays alone", () => {
            const players = [{ teamName: "A" }, { teamName: "B" }, { teamName: "C" }];
            expect(playerKeys(rowsShortcuts, players, ["A", "B", "C"], true)).to.deep.equal([
                "Digit1",
                "Digit2",
                "Digit3",
            ]);
        });

        it("gives no key past the end of a team's row", () => {
            const six = Array.from({ length: 6 }, () => ({ teamName: "A" }));
            const keys = playerKeys(rowsShortcuts, six, ["A", "B"], false);
            expect(keys[3]).to.equal("Digit4");
            expect(keys[4]).to.be.undefined;
        });
    });

    it("reads a player's key as correct and with Shift as wrong", () => {
        const keys = playerKeys(rowsShortcuts, twoTeams, ["A", "B"], false);
        expect(findPlayerKey("KeyW", keys)).to.deep.equal({ index: 5, isCorrect: true });
        expect(findPlayerKey("Shift+KeyW", keys)).to.deep.equal({ index: 5, isCorrect: false });
        expect(findPlayerKey("KeyZ", keys)).to.be.undefined;
    });
});
