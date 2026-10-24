import * as React from "react";
import { IProtestRequest } from "../components/ModaqControl";

// Klaxon's protest panel (BuzzPanel) asks the MODAQ on the page to open its own
// protest dialog for a protest a team raised. The two aren't parent and child,
// so the ask goes through a window event; the MODAQ wrapper (KlaxonModaq)
// answers with whether the dialog opened.
const ASK = "klaxon-record-protest";
const ANSWER = "klaxon-record-protest-result";

let seq = 0;

// Resolves with an error code, or undefined once MODAQ's dialog is open.
export function requestProtestRecord(request: Omit<IProtestRequest, "key">): Promise<string | undefined> {
    const key = `pr-${Date.now()}-${++seq}`;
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
        // No MODAQ on the page (or no game loaded in it)
        const timer = setTimeout(() => done("no_game"), 2000);
        window.addEventListener(ANSWER, onAnswer);
        window.dispatchEvent(new CustomEvent(ASK, { detail: { ...request, key } }));
    });
}

// For the MODAQ wrapper: the latest request, and how to answer it.
export function useProtestRequest(): [IProtestRequest | undefined, (key: string, error?: string) => void] {
    const [request, setRequest] = React.useState<IProtestRequest | undefined>(undefined);
    React.useEffect(() => {
        const onAsk = (e: Event): void => setRequest((e as CustomEvent<IProtestRequest>).detail);
        window.addEventListener(ASK, onAsk);
        return () => window.removeEventListener(ASK, onAsk);
    }, []);
    const answer = React.useCallback((key: string, error?: string) => {
        window.dispatchEvent(new CustomEvent(ANSWER, { detail: { key, error } }));
    }, []);
    return [request, answer];
}
