import { expect } from "chai";

import * as GameFormats from "src/state/GameFormats";
import * as QBJ from "src/qbj/QBJ";
import { ITossupAnswerEvent } from "src/state/Events";
import { GameState } from "src/state/GameState";
import { IGameFormat } from "src/state/IGameFormat";
import { Bonus, PacketState, Tossup } from "src/state/PacketState";
import { Player } from "src/state/TeamState";

const alice: Player = new Player("Alice", "A", true);
const bob: Player = new Player("Bob", "B", true);
const format: IGameFormat = GameFormats.StandardPowersMACFGameFormat;

function createGame(gameFormat: IGameFormat = format): GameState {
    const packet: PacketState = new PacketState();
    packet.setTossups([new Tossup("one two three four five", "A"), new Tossup("one two (*) three four", "B")]);
    packet.setBonuses([new Bonus("L", [{ question: "q", answer: "a", value: 10 }])]);
    const game: GameState = new GameState();
    game.addNewPlayers([alice, bob]);
    game.loadPacket(packet);
    game.setGameFormat(gameFormat);
    return game;
}

describe("FixPointsTests", () => {
    it("A correct buzz is worth what the moderator says", () => {
        const game: GameState = createGame();
        const cycle = game.cycles[0];
        cycle.addCorrectBuzz({ player: alice, points: 10, position: 1, isLastWord: false }, 0, format, 0, 1);
        expect(game.scores[0]).to.deep.equal([10, 0]);
        game.markUpdateComplete();

        cycle.setBuzzPoints(cycle.correctBuzz as ITossupAnswerEvent, 15);
        expect(game.scores[0]).to.deep.equal([15, 0]);
        const match = QBJ.toQBJ(game, "P");
        expect(match.match_questions[0].buzzes[0].result.value).to.equal(15);
        expect(match.match_teams[0].match_players[0].answer_counts).to.deep.equal([
            { answer: { value: 15 }, number: 1 },
        ]);

        cycle.setBuzzPoints(cycle.correctBuzz as ITossupAnswerEvent, undefined);
        expect(game.scores[0]).to.deep.equal([10, 0]);
    });

    it("Wrong buzzes can lose or gain their neg", () => {
        const game: GameState = createGame();
        const cycle = game.cycles[0];
        cycle.addWrongBuzz({ player: alice, points: -5, position: 1, isLastWord: false }, 0, format);
        cycle.addWrongBuzz({ player: bob, points: 0, position: 2, isLastWord: false }, 0, format);
        expect(game.scores[0]).to.deep.equal([-5, 0]);

        const [first, second] = cycle.orderedBuzzes;
        cycle.setBuzzPoints(first, 0);
        cycle.setBuzzPoints(second, -5);
        expect(game.scores[0]).to.deep.equal([0, -5]);
        expect(QBJ.toQBJ(game, "P").match_questions[0].buzzes.map((b) => b.result.value)).to.deep.equal([0, -5]);
    });

    it("A new buzz starts over", () => {
        const game: GameState = createGame();
        const cycle = game.cycles[0];
        cycle.addCorrectBuzz({ player: alice, points: 10, position: 1, isLastWord: false }, 0, format, 0, 1);
        cycle.setBuzzPoints(cycle.correctBuzz as ITossupAnswerEvent, 15);
        cycle.addCorrectBuzz({ player: alice, points: 10, position: 3, isLastWord: false }, 0, format, 0, 1);
        expect(game.scores[0]).to.deep.equal([10, 0]);
    });

    const inPower = (question: string, index: number, gameFormat: IGameFormat = format): number =>
        new Tossup(question, "X").getPointsAtPosition(gameFormat, index);

    for (const question of [
        "one two(*) three four",
        "one two (*)three four",
        "one two(*)three four",
        "one two ( * ) three four",
        "one two [*] three four",
        "one two[*] three four",
        "one two [(*)] three four",
        "one two[(*)]three four",
        "<b>one two(*)</b> three four",
        "<b>one two</b>(*) three four",
        "<b>one two (*)</b>three four",
        "one two <b>(*)</b> three four",
        'one two ("TOO")(*) three four',
        'one two ["TOO"] (*) three four',
        "one two [emphasize] (*) three four",
        "[read slowly] one two (*) three four",
    ]) {
        it(`Power mark in ${question}`, () => {
            const extra: number = question.includes('["TOO"]') ? 1 : 0;
            expect(inPower(question, 1 + extra)).to.equal(15);
            expect(inPower(question, 2 + extra)).to.equal(10);
            const words = new Tossup(question, "X").getWords(format);
            expect(words.every((word) => word.word.length > 0)).to.be.true;
            expect(words.filter((word) => word.canBuzzOn).length).to.equal(5 + extra);
        });
    }

    it("Superpower typed against a word", () => {
        const both: IGameFormat = {
            ...format,
            powers: [
                { marker: "(+)", points: 20 },
                { marker: "(*)", points: 15 },
            ],
        };
        expect([0, 1, 2].map((i) => inPower("one(+) two(*) three", i, both))).to.deep.equal([20, 15, 10]);
    });
});
