import { expect } from "chai";

import { cleanReadingOptions } from "src/state/PhoneView";
import { advance } from "src/components/phone/useAutoScroll";
import { IRoomMember } from "src/demo/klaxonClient";
import { IRollCall, lineupKey, normName, rollCall, splitNames, startingTeams } from "src/demo/rollCall";

const member = (name: string, team: string, extra: Partial<IRoomMember> = {}): IRoomMember => ({
    id: name,
    name,
    role: "player",
    team,
    effectiveTeam: team,
    connected: true,
    ...extra,
});
const roster = ["Ann", "Ben", "Cat"].map((name) => ({ name, teamName: "Alpha", isStarter: name !== "Cat" }));
const call = (input: Partial<IRollCall>): Record<string, boolean> =>
    Object.fromEntries(
        rollCall({ team: "Alpha", connected: [], roster, added: [], playing: {}, playingAt: {}, ...input }).map((r) => [
            r.name,
            r.playing,
        ])
    );

describe("RollCallTests", () => {
    it("With nobody here, the roster's starters are expected", () => {
        expect(call({})).to.deep.equal({ Ann: true, Ben: true, Cat: false });
    });
    it("Once someone is here, whoever is connected plays", () => {
        expect(call({ connected: [member("Cat", "alpha"), member("Dee", "Alpha"), member("Eve", "Beta")] })).to.deep.equal({
            Ann: false,
            Ben: false,
            Cat: true,
            Dee: true,
        });
    });
    it("The moderator's call wins, but 'not here' ends when they connect", () => {
        const key = lineupKey("Alpha", "Ann");
        const connected = [member("Ann", "Alpha"), member("Ben", "Alpha")];
        expect(call({ connected, playing: { [key]: false }, playingAt: { [key]: true } }).Ann).to.equal(false);
        expect(call({ connected, playing: { [key]: false }, playingAt: { [key]: false } }).Ann).to.equal(true);
        expect(call({ playing: { [lineupKey("Alpha", "Cat")]: true } }).Cat).to.equal(true);
    });
    it("Added players are in, and nobody is listed twice", () => {
        expect(call({ added: ["Fay", "ann"] })).to.deep.equal({ Ann: true, Ben: true, Cat: false, Fay: true });
    });
    it("Names compare as the server compares them", () => {
        expect(normName("Zoë O'Neil")).to.equal(normName("zoe o neil"));
        expect(normName("Команда")).to.not.equal("");
    });
    it("Splits names typed in one go", () => {
        expect(splitNames(" Ann  Lee, Ben;\nCat ,")).to.deep.equal(["Ann Lee", "Ben", "Cat"]);
    });
    it("A game has two teams to put people on", () => {
        expect(startingTeams([])).to.deep.equal(["Team 1", "Team 2"]);
        expect(startingTeams(["", "team 1", "Team 1"])).to.deep.equal(["team 1", "Team 2"]);
        expect(startingTeams(["A", "B", "C"])).to.deep.equal(["A", "B", "C"]);
    });
});

describe("PhoneReadingOptionsTests", () => {
    it("Bad or missing settings are the usual ones", () => {
        const usual = { lineSpacing: 138, autoScroll: false, pace: 170 };
        expect(cleanReadingOptions({})).to.deep.equal(usual);
        expect(cleanReadingOptions(null)).to.deep.equal(usual);
        expect(cleanReadingOptions({ lineSpacing: 9999, pace: 1, autoScroll: true })).to.deep.equal({
            lineSpacing: 218,
            autoScroll: true,
            pace: 90,
        });
    });
    it("Scrolling keeps the pace, or the reader's voice", () => {
        expect(advance(10, 60000, 170, -1, 500)).to.equal(180);
        expect(advance(10, 60000, 170, 42, 500)).to.equal(42);
        expect(advance(490, 60000, 170, -1, 500)).to.equal(500);
    });
});
