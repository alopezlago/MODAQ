import { expect } from "chai";
import { AsyncTrunk } from "mobx-sync";
import * as GameFormats from "src/state/GameFormats";
import { AppState } from "src/state/AppState";
import { Cycle } from "src/state/Cycle";
import { GameState } from "src/state/GameState";
import { PacketState, Tossup } from "src/state/PacketState";
import { Player } from "src/state/TeamState";

const storeName = "testGame";
const player: Player = new Player("Alice", "Alpha", true);

function createPacket(): PacketState {
    const packet: PacketState = new PacketState();
    const tossups: Tossup[] = [];
    for (let i = 0; i < GameFormats.ACFGameFormat.regulationTossupCount; i++) {
        tossups.push(new Tossup(`question ${i}`, `answer ${i}`));
    }

    packet.setTossups(tossups);
    return packet;
}

function createAppState(): AppState {
    const appState: AppState = new AppState();
    appState.game.setGameFormat(GameFormats.ACFGameFormat);
    appState.game.loadPacket(createPacket());
    appState.game.addNewPlayers([player, new Player("Bob", "Beta", true)]);
    appState.game.markUpdateComplete();
    return appState;
}

function addCorrectBuzz(game: GameState, cycleIndex: number): void {
    game.cycles[cycleIndex].addCorrectBuzz(
        { player, position: 1, points: 10 },
        cycleIndex,
        game.gameFormat,
        cycleIndex,
        3
    );
}

function createStorage(): { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void } & {
    removeItem: (key: string) => void;
} {
    const items: Map<string, string> = new Map<string, string>();
    return {
        getItem: (key) => items.get(key) ?? null,
        setItem: (key, value) => {
            items.set(key, value);
        },
        removeItem: (key) => {
            items.delete(key);
        },
    };
}

async function restoreGame(appState: AppState, savedState: AppState): Promise<void> {
    const storage = createStorage();
    storage.setItem(storeName, JSON.stringify(savedState));

    // Same steps as initializeControl in ModaqControl
    const trunk = new AsyncTrunk(appState, { storage, storageKey: storeName, delay: 200 });
    await trunk.init(appState);
    trunk.disposer();
}

describe("GameStateUpdateTests", () => {
    it("Changing a cycle marks a new game as updated", () => {
        const { game } = createAppState();
        expect(game.hasUpdates).to.be.false;

        addCorrectBuzz(game, 0);
        expect(game.hasUpdates).to.be.true;
    });

    it("Changing a cycle marks a game restored after its packet loaded as updated", async () => {
        const savedState: AppState = createAppState();
        addCorrectBuzz(savedState.game, 0);
        savedState.game.markUpdateComplete();

        // When the host passes in the packet, it's loaded before the saved game is restored
        const appState: AppState = createAppState();
        await restoreGame(appState, savedState);

        const { game } = appState;
        expect(game.cycles[0].correctBuzz?.marker.player.name).to.equal(player.name);
        expect(game.hasUpdates).to.be.false;

        addCorrectBuzz(game, 1);
        expect(game.hasUpdates).to.be.true;

        // It should keep working after an export
        game.markUpdateComplete();
        game.cycles[0].removeCorrectBuzz();
        expect(game.hasUpdates).to.be.true;
    });

    it("Changing a cycle marks a game restored without a packet as updated", async () => {
        const appState: AppState = new AppState();
        await restoreGame(appState, createAppState());

        expect(appState.game.hasUpdates).to.be.false;
        addCorrectBuzz(appState.game, 0);
        expect(appState.game.hasUpdates).to.be.true;
    });

    it("Changing a cycle from setCycles marks the game as updated", () => {
        const { game } = createAppState();
        game.setCycles(game.cycles.map(() => new Cycle()));
        expect(game.hasUpdates).to.be.false;

        addCorrectBuzz(game, 0);
        expect(game.hasUpdates).to.be.true;
    });
});
