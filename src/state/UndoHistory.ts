import { makeAutoObservable, reaction } from "mobx";

import { AppState } from "./AppState";
import { Cycle } from "./Cycle";
import { PacketState } from "./PacketState";

type ICycleSnapshot = ConstructorParameters<typeof Cycle>[0];

// How far back undo goes.
const maximumUndoSteps = 100;

/**
 * Undoes the last change to the game's events: a buzz ruled, a bonus scored, a protest, a sub, a thrown-out question.
 * Every one of those changes the cycles, so a snapshot of the cycles is kept before each change and the last one is
 * put back. A new game or the other reader's change starts it afresh. Ctrl+Z and the phone view's Undo both use it.
 */
export class UndoHistory {
    /** How many changes can be undone. */
    public depth = 0;

    /** Goes up whenever the history is dropped, so anything that described its steps can be dropped with it. */
    public resets = 0;

    private stack: string[] = [];

    private current: string | undefined = undefined;

    private packet: PacketState | undefined = undefined;

    private restoring = false;

    constructor(private readonly appState: AppState) {
        makeAutoObservable<UndoHistory, "stack" | "current" | "packet" | "restoring" | "appState">(this, {
            stack: false,
            current: false,
            packet: false,
            restoring: false,
            appState: false,
        });
    }

    /** Starts recording. Returns the function that stops it. */
    public watch(): () => void {
        return reaction(
            () => ({ json: JSON.stringify(this.appState.game.cycles), packet: this.appState.game.packet }),
            ({ json, packet }) => this.record(json, packet),
            { fireImmediately: true }
        );
    }

    /** Forgets everything: what is on screen now isn't this reader's to undo. */
    public reset(): void {
        this.stack = [];
        this.current = JSON.stringify(this.appState.game.cycles);
        this.packet = this.appState.game.packet;
        this.restoring = false;
        this.depth = 0;
        this.resets++;
    }

    /** Puts the last change back. Returns whether there was one. */
    public undo(): boolean {
        const previous: string | undefined = this.stack.pop();
        if (previous == undefined) {
            return false;
        }

        const game = this.appState.game;
        const cycles: Cycle[] = (JSON.parse(previous) as ICycleSnapshot[]).map((c) => new Cycle(c));
        for (const cycle of cycles) {
            cycle.setUpdateHandler(() => game.markUpdateNeeded());
        }

        this.depth = this.stack.length;
        this.restoring = true;
        game.setCycles(cycles);
        game.markUpdateNeeded();
        return true;
    }

    private record(json: string, packet: PacketState): void {
        if (packet !== this.packet) {
            this.reset();
            return;
        }

        if (!this.restoring && this.current != undefined && json !== this.current) {
            this.stack.push(this.current);
            if (this.stack.length > maximumUndoSteps) {
                this.stack.shift();
            }
        }

        this.current = json;
        this.restoring = false;
        this.depth = this.stack.length;
    }
}
