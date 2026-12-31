import { expect } from "chai";

import * as GameFormats from "src/state/GameFormats";
import { Cycle } from "src/state/Cycle";
import { IPlayerJoinsEvent } from "src/state/Events";
import { GameState } from "src/state/GameState";
import { PacketState, Tossup } from "src/state/PacketState";
import { Player } from "src/state/TeamState";

const alpha = "Alpha";

function createGame(): { game: GameState; alice: Player; arthur: Player; anna: Player } {
    const packet: PacketState = new PacketState();
    packet.setTossups([1, 2, 3, 4, 5].map((i) => new Tossup(`q${i}`, `a${i}`)));

    const alice: Player = new Player("Alice", alpha, true);
    const arthur: Player = new Player("Arthur", alpha, false);
    const anna: Player = new Player("Anna", alpha, false);

    const game: GameState = new GameState();
    game.loadPacket(packet);
    game.addNewPlayers([alice, arthur, anna, new Player("Bob", "Beta", true)]);
    return { game, alice, arthur, anna };
}

function getJoin(cycle: Cycle, player: Player): IPlayerJoinsEvent {
    const join: IPlayerJoinsEvent | undefined = cycle.playerJoins?.find((event) => event.inPlayer.name === player.name);
    if (join == undefined) {
        expect.fail(`Expected a join for ${player.name}`);
    }

    return join;
}

function buzz(game: GameState, cycleIndex: number, player: Player): void {
    game.cycles[cycleIndex].addWrongBuzz(
        { player, points: 0, position: 1 },
        cycleIndex,
        GameFormats.UndefinedGameFormat
    );
}

function activeNames(game: GameState, cycleIndex: number): string[] {
    return [...game.getActivePlayers(alpha, cycleIndex)].map((player) => player.name);
}

describe("RemovePlayerJoinTests", () => {
    it("keeps the player on the roster as a substitute", () => {
        const { game, anna } = createGame();
        game.addInactivePlayer(anna, 1);

        game.removePlayerJoin(game.cycles[1], getJoin(game.cycles[1], anna));

        expect(game.players).to.include(anna);
        expect(game.cycles[1].playerJoins).to.be.empty;
        for (let i = 0; i < game.cycles.length; i++) {
            expect(activeNames(game, i)).to.deep.equal(["Alice"]);
        }
    });

    it("keeps the player's events from before the join", () => {
        const { game, alice } = createGame();
        buzz(game, 0, alice);
        game.cycles[1].addPlayerLeaves(alice);
        game.addInactivePlayer(alice, 3);

        game.removePlayerJoin(game.cycles[3], getJoin(game.cycles[3], alice));

        expect(game.players).to.include(alice);
        expect(game.cycles[0].wrongBuzzes).to.have.length(1);
        expect(game.cycles[1].playerLeaves).to.have.length(1);
        expect(activeNames(game, 0)).to.deep.equal(["Alice"]);
        expect(activeNames(game, 3)).to.be.empty;
    });

    it("removes the player's buzzes while they were in and the Leave that took them out", () => {
        const { game, anna } = createGame();
        game.addInactivePlayer(anna, 1);
        buzz(game, 2, anna);
        game.cycles[3].addPlayerLeaves(anna);

        game.removePlayerJoin(game.cycles[1], getJoin(game.cycles[1], anna));

        expect(game.cycles[2].wrongBuzzes ?? []).to.be.empty;
        expect(game.cycles[3].playerLeaves ?? []).to.be.empty;
        for (let i = 0; i < game.cycles.length; i++) {
            expect(activeNames(game, i)).to.deep.equal(["Alice"]);
        }
    });

    it("turns a later substitution for the player into a join for the incoming player", () => {
        const { game, arthur, anna } = createGame();
        game.addInactivePlayer(anna, 1);
        game.cycles[3].addSwapSubstitution(arthur, anna);
        buzz(game, 4, arthur);

        game.removePlayerJoin(game.cycles[1], getJoin(game.cycles[1], anna));

        expect(game.cycles[3].subs ?? []).to.be.empty;
        expect(getJoin(game.cycles[3], arthur).isInactive).to.be.false;
        expect(activeNames(game, 2)).to.deep.equal(["Alice"]);
        expect(activeNames(game, 3)).to.deep.equal(["Alice", "Arthur"]);
        expect(game.cycles[4].wrongBuzzes).to.have.length(1);
    });

    it("leaves everything else alone when the player was already in the game", () => {
        const { game, alice } = createGame();
        game.cycles[2].addPlayerJoins(alice, /* isInactive */ false);
        buzz(game, 3, alice);

        game.removePlayerJoin(game.cycles[2], getJoin(game.cycles[2], alice));

        expect(game.cycles[3].wrongBuzzes).to.have.length(1);
        expect(activeNames(game, 4)).to.deep.equal(["Alice"]);
    });
});
