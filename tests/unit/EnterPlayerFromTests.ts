import { expect } from "chai";

import { GameState } from "src/state/GameState";
import { PacketState, Tossup } from "src/state/PacketState";
import { Player } from "src/state/TeamState";
import * as GameFormats from "src/state/GameFormats";

function newGame(): GameState {
    const packet: PacketState = new PacketState();
    packet.setTossups([1, 2, 3, 4, 5].map((n) => new Tossup(`q${n} words here`, `a${n}`)));
    const game: GameState = new GameState();
    game.setGameFormat(GameFormats.ACFGameFormat);
    game.loadPacket(packet);
    game.addNewPlayers([
        new Player("Alice", "Alpha", true),
        new Player("Arthur", "Alpha", false),
        new Player("Bob", "Beta", true),
    ]);
    return game;
}

function activeNames(game: GameState, team: string, cycle: number): string[] {
    return [...game.getActivePlayers(team, cycle)].map((p) => p.name);
}

describe("EnterPlayerFromTests", () => {
    it("a bench player put in from tossup 1 plays every tossup", () => {
        const game = newGame();
        game.enterPlayerFrom("Arthur", "Alpha", 0);
        for (let i = 0; i < game.cycles.length; i++) {
            expect(activeNames(game, "Alpha", i)).to.include("Arthur");
        }
        expect(game.getEntryCycle(game.findPlayer("Arthur", "Alpha") as Player)).to.equal(0);
    });

    it("someone MODAQ never heard of is added to the team", () => {
        const game = newGame();
        const player = game.enterPlayerFrom("  Zed ", "Alpha", 0);
        expect(player.name).to.equal("Zed");
        expect(game.getPlayers("Alpha").map((p) => p.name)).to.include("Zed");
        expect(activeNames(game, "Alpha", 0)).to.include("Zed");
    });

    it("names match whatever the case and spacing", () => {
        const game = newGame();
        const player = game.enterPlayerFrom("arthur", "alpha", 0);
        expect(player.name).to.equal("Arthur");
        expect(game.getPlayers("Alpha").length).to.equal(2);
    });

    it("entering from a later tossup, then moving the start to tossup 1", () => {
        const game = newGame();
        game.enterPlayerFrom("Arthur", "Alpha", 2);
        expect(activeNames(game, "Alpha", 1)).to.not.include("Arthur");
        expect(activeNames(game, "Alpha", 2)).to.include("Arthur");
        const arthur = game.findPlayer("Arthur", "Alpha") as Player;
        expect(game.getEntryCycle(arthur)).to.equal(2);

        game.enterPlayerFrom("Arthur", "Alpha", 0);
        expect(activeNames(game, "Alpha", 0)).to.include("Arthur");
        expect(game.getEntryCycle(arthur)).to.equal(0);
        expect(game.cycles.every((c) => (c.playerJoins ?? []).length === 0)).to.be.true;
    });

    it("a starter can be moved to a later start", () => {
        const game = newGame();
        game.enterPlayerFrom("Alice", "Alpha", 3);
        expect(activeNames(game, "Alpha", 2)).to.not.include("Alice");
        expect(activeNames(game, "Alpha", 3)).to.include("Alice");
    });

    it("the start can't move past a tossup the player buzzed on", () => {
        const game = newGame();
        const arthur = game.enterPlayerFrom("Arthur", "Alpha", 0);
        game.cycles[1].addWrongBuzz({ player: arthur, position: 0, points: -5, isLastWord: false }, 1, game.gameFormat);
        game.enterPlayerFrom("Arthur", "Alpha", 3);
        expect(game.getEntryCycle(arthur)).to.equal(1);
        expect(activeNames(game, "Alpha", 1)).to.include("Arthur");
    });

    it("a player with substitutions keeps their history and is added from the tossup", () => {
        const game = newGame();
        const alice = game.findPlayer("Alice", "Alpha") as Player;
        const arthur = game.findPlayer("Arthur", "Alpha") as Player;
        game.cycles[1].addSwapSubstitution(arthur, alice);
        expect(game.getEntryCycle(alice)).to.equal(undefined);
        game.enterPlayerFrom("Alice", "Alpha", 3);
        expect(activeNames(game, "Alpha", 2)).to.not.include("Alice");
        expect(activeNames(game, "Alpha", 3)).to.include("Alice");
    });
});
