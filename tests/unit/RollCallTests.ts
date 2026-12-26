import { expect } from "chai";

import { cleanReadingOptions } from "src/state/PhoneView";
import { advance } from "src/components/phone/useAutoScroll";
import { ILine, paginate, toLines } from "src/components/phone/usePages";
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
        const usual = { lineSpacing: 138, answerSize: 0, layout: "fit", pace: 170, repeatLine: false, swipe: true };
        expect(cleanReadingOptions({})).to.deep.equal(usual);
        expect(cleanReadingOptions(null)).to.deep.equal(usual);
        expect(cleanReadingOptions({ lineSpacing: 9999, pace: 1, autoScroll: true })).to.deep.equal({
            // As it was kept before there were pages
            layout: "scroll",
            lineSpacing: 218,
            answerSize: 0,
            pace: 90,
            repeatLine: false,
            swipe: true,
        });
    });
    it("Scrolling keeps the pace, or the reader's voice", () => {
        expect(advance(10, 60000, 170, -1, 500)).to.equal(180);
        expect(advance(10, 60000, 170, 42, 500)).to.equal(42);
        expect(advance(490, 60000, 170, -1, 500)).to.equal(500);
    });
});

describe("PhonePagesTests", () => {
    const lines: ILine[] = Array.from({ length: 10 }, (_, i) => ({ top: i * 30, bottom: i * 30 + 26 }));
    it("Boxes on one line are one line", () => {
        expect(
            toLines([
                { top: 34, bottom: 56 },
                { top: 0, bottom: 28 },
                { top: 4, bottom: 24 },
                { top: 27, bottom: 55 },
            ])
        ).to.deep.equal([
            { top: 0, bottom: 28 },
            { top: 27, bottom: 56 },
        ]);
    });
    it("Pages hold whole lines, and every line is on one", () => {
        const pages: ILine[] = paginate(lines, 120, false);
        expect(pages.map((p) => lines.filter((l) => l.top >= p.top && l.bottom <= p.bottom).length)).to.deep.equal([4, 4, 2]);
    });
    it("A page can start with the last line of the one before", () => {
        const pages: ILine[] = paginate(lines, 120, true);
        expect(pages.map((p) => lines.findIndex((l) => l.top >= p.top))).to.deep.equal([0, 3, 6]);
    });
    it("A block taller than the page still moves on", () => {
        expect(paginate([{ top: 0, bottom: 500 }, { top: 510, bottom: 530 }], 120, true).length).to.equal(2);
        expect(paginate([], 120, true)).to.deep.equal([]);
    });
});
