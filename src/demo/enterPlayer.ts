import * as React from "react";
import { IEnterPlayerRequest } from "../components/ModaqControl";

// Klaxon's buzz panel asks the MODAQ on the page to put a player in the game:
// someone the moderator just added to the roster (they asked to join off it).
// Like protestRecord.ts, the two aren't parent and child, so the ask goes
// through a window event and the MODAQ wrapper (KlaxonModaq) answers.
const ASK = "klaxon-enter-player";
const ANSWER = "klaxon-enter-player-result";

let seq = 0;

// Resolves with an error code (no_game, not_in_game, already_in), or undefined
// once the player is in the game.
export function requestEnterPlayer(request: Omit<IEnterPlayerRequest, "key">): Promise<string | undefined> {
    const key = `ep-${Date.now()}-${++seq}`;
    return new Promise((resolve) => {
        const done = (error: string | undefined): void => {
            window.removeEventListener(ANSWER, onAnswer);
            clearTimeout(timer);
            resolve(error);
        };
        const onAnswer = (e: Event): void => {
            const detail = (e as CustomEvent<{ key: string; error?: string }>).detail;
            if (detail?.key === key) {
                done(detail.error);
            }
        };
        // No MODAQ on the page (the lobby, before a game)
        const timer = setTimeout(() => done("no_game"), 2000);
        window.addEventListener(ANSWER, onAnswer);
        window.dispatchEvent(new CustomEvent(ASK, { detail: { ...request, key } }));
    });
}

// For the MODAQ wrapper: the latest request, and how to answer it.
export function useEnterPlayerRequest(): [IEnterPlayerRequest | undefined, (key: string, error?: string) => void] {
    const [request, setRequest] = React.useState<IEnterPlayerRequest | undefined>(undefined);
    React.useEffect(() => {
        const onAsk = (e: Event): void => setRequest((e as CustomEvent<IEnterPlayerRequest>).detail);
        window.addEventListener(ASK, onAsk);
        return () => window.removeEventListener(ASK, onAsk);
    }, []);
    const answer = React.useCallback((key: string, error?: string) => {
        window.dispatchEvent(new CustomEvent(ANSWER, { detail: { key, error } }));
    }, []);
    return [request, answer];
}
