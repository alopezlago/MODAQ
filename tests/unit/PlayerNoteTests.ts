import { expect } from "chai";

import { getPlayerNote, hasModeratorNote } from "src/parser/PlayerNote";

const clue = "One of these works is discussed in Hamlet. For 10 points, name this thing.";

describe("PlayerNoteTests", () => {
    describe("notes to players", () => {
        const cases: [string, string][] = [
            [`Description acceptable. ${clue}`, "Description acceptable."],
            [`DESCRIPTION ACCEPTABLE. ${clue}`, "DESCRIPTION ACCEPTABLE."],
            [`<em>Description acceptable.</em> ${clue}`, "Description acceptable."],
            [`<em>Description acceptable</em> ${clue}`, "Description acceptable."],
            [`<b><i>Description acceptable.</i> One of</b> these (*) things`, "Description acceptable."],
            [`[Description acceptable] ${clue}`, "Description acceptable."],
            [`<b>[Two answers required.]</b> ${clue}`, "Two answers required."],
            [`(Note to Players: Description Acceptable) ${clue}`, "Description Acceptable."],
            [`[<em>Note to players: description acceptable.</em>] ${clue}`, "Description acceptable."],
            [`[NOTE TO PLAYERS (to be read aloud): description acceptable.] ${clue}`, "Description acceptable."],
            [`[NOTE TO PLAYER (to be read aloud) two answers required.] ${clue}`, "Two answers required."],
            [`[Note: specific answer required] ${clue}`, "Specific answer required."],
            [`Note: two answers required: ${clue}`, "Two answers required."],
            [`Note to players: two answers required. ${clue}`, "Two answers required."],
            [`<em>Note to players:</em> two answers required. ${clue}`, "Two answers required."],
            [`<em>Note to players: exact key required</em> ${clue}`, "Exact key required."],
            [`Two answers required A ruler of one of these`, "Two answers required."],
            [`Two answers required.A horse named Tauris`, "Two answers required."],
            [`NOTE TO PLAYERS: TWO ANSWERS REQUIRED One of these`, "TWO ANSWERS REQUIRED."],
            [`Specific answer required. ${clue}`, "Specific answer required."],
            [`Historical name required. ${clue}`, "Historical name required."],
            [`Composer and genre required. ${clue}`, "Composer and genre required."],
            [`Descriptive answers acceptable. ${clue}`, "Descriptive answers acceptable."],
            [`WARNING: TWO ANSWERS REQUIRED. ${clue}`, "TWO ANSWERS REQUIRED."],
            [`DESCRIPTION UNACCEPTABLE. ${clue}`, "DESCRIPTION UNACCEPTABLE."],
            [`Original language term not required. ${clue}`, "Original language term not required."],
            [`Two answers required, in the correct order. ${clue}`, "Two answers required, in the correct order."],
            [`16. Description acceptable. ${clue}`, "Description acceptable."],
            [`\\NDescription acceptable.\\N ${clue}`, "Description acceptable."],
            [`Two answers required. Description acceptable. ${clue}`, "Two answers required. Description acceptable."],
            [
                `Note to players: position and team required, i.e. wide receiver for the Lions. ${clue}`,
                "Position and team required, i.e. wide receiver for the Lions.",
            ],
            [
                `Note to players: The answer is a person, but the names of places referenced are also acceptable. ${clue}`,
                "The answer is a person, but the names of places referenced are also acceptable.",
            ],
            [`Note to players: name of the &quot;work&quot; required. ${clue}`, 'Name of the "work" required.'],
        ];
        for (const [question, note] of cases) {
            it(question.substring(0, 70), () => {
                expect(getPlayerNote(question)).to.equal(note);
            });
        }
    });

    describe("nothing at all when there is a note to the moderator", () => {
        const cases: string[] = [
            `Note to moderator: Read the answerline carefully. ${clue}`,
            `Note to moderator: Read the answerline carefully. Note to players: Description acceptable. ${clue}`,
            `Note to players: Description acceptable. Note to moderator: the answer is Hamlet. ${clue}`,
            `Description acceptable. ${clue} [Note to moderator: do not accept Hamlet]`,
            `Note to moderators: read answerline carefully. Description acceptable. ${clue}`,
            `[Mod note: check the answerline before starting to read] Description acceptable. ${clue}`,
            `<em>Note to <b>mod</b>erator:</em> be careful. Description acceptable. ${clue}`,
            `<b>Note</b> <em>to&nbsp;moderator</em>: be careful. Description acceptable. ${clue}`,
            `MODERATOR NOTE: accept Hamlet. Description acceptable. ${clue}`,
            `Moderator's note: accept Hamlet. Description acceptable. ${clue}`,
            `Note to players and moderators: Description acceptable. ${clue}`,
            `Note to reader: Both the object and the owner are required. ${clue}`,
            `Note to the reader: accept Hamlet. Description acceptable. ${clue}`,
            `Description acceptable. (Note for readers: accept Hamlet.) ${clue}`,
            `[Not to be read aloud: accept Hamlet] Description acceptable. ${clue}`,
            `Description acceptable. Read the answerline carefully. ${clue}`,
            `Read the answerline carefully. Description acceptable. ${clue}`,
            `Note: the answer is Hamlet, so be generous. ${clue}`,
            `Description acceptable. Note: the answer is Hamlet. ${clue}`,
        ];
        for (const question of cases) {
            it(question.substring(0, 80), () => {
                expect(getPlayerNote(question)).to.equal(undefined);
            });
        }

        it("hasModeratorNote", () => {
            expect(hasModeratorNote("[Note to <i>moderator</i>: slowly] A clue.")).to.equal(true);
            expect(hasModeratorNote("Note to players: description acceptable. A clue.")).to.equal(false);
        });
    });

    describe("questions without a note", () => {
        const cases: string[] = [
            clue,
            "",
            "Critics found the description acceptable in most reviews. Another clue.",
            "A factor required for this process is targeted by an antibody. Another clue.",
            "John MacDonald allowed Ottawa to grow. Another clue.",
            "Congress required Catholics to pay. Another clue.",
            "No license was required. Another clue.",
            "(*) This thing is in power. Another clue.",
            "[emphasize] This thing. Another clue.",
            "These two men were required. Another clue.",
            "Notes to this author's edition were written by Coleridge. Another clue.",
        ];
        for (const question of cases) {
            it(question.substring(0, 70) || "(empty)", () => {
                expect(getPlayerNote(question)).to.equal(undefined);
            });
        }
    });

    it("never runs on into the question", () => {
        const note: string | undefined = getPlayerNote(`Note to players: two answers required ${clue}`);
        expect(note).to.equal("Two answers required.");
    });
});
