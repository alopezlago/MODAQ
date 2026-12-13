import * as React from "react";

import { ITossupBeingRead } from "../components/ModaqControl";
import { getPlayerNote } from "../parser/PlayerNote";
import { IPublicRoomState, KlaxonClient } from "./klaxonClient";

// How long to wait for the room to show a note before offering it again: the server shows it once MODAQ's (debounced)
// game update says the room is on this question.
const SHOW_TIMEOUT_MS = 3000;

// A tossup's note to players ("Two answers required."), above the question when the room shows those to its players
// (the playerNotes setting). Players see nothing until the moderator presses Show to players, on each tossup. A
// question with a note to the moderator in it is never offered (see getPlayerNote).
export function PlayerNotePrompt(props: {
    client: KlaxonClient;
    state: IPublicRoomState | undefined;
    tossup: ITossupBeingRead | undefined;
}): JSX.Element | null {
    const { client, state, tossup } = props;
    const isOn: boolean = state?.playerNotes === true;
    const question: string | undefined = tossup?.question;
    const note: string | undefined = React.useMemo(
        () => (isOn && question != undefined ? getPlayerNote(question) : undefined),
        [isOn, question]
    );
    const questionNumber: number | undefined = tossup?.questionNumber;
    const key = `${questionNumber}|${question}`;

    const [pendingKey, setPendingKey] = React.useState<string | undefined>(undefined);
    const [skippedKey, setSkippedKey] = React.useState<string | undefined>(undefined);
    const [error, setError] = React.useState("");

    const shown = state?.playerNote ?? undefined;
    const isShownHere: boolean = shown != undefined && shown.question === questionNumber;
    const isShown: boolean = isShownHere && shown?.text === note;

    // The tossup was thrown out and replaced, so the note on the players' screens is for a question that's gone
    const isStale: boolean = tossup != undefined && isShownHere && !isShown;
    React.useEffect(() => {
        if (isStale) {
            client.massinger({ action: "player_note", show: false });
        }
    }, [client, isStale]);

    React.useEffect(() => {
        setPendingKey(undefined);
        setError("");
    }, [key]);
    React.useEffect(() => {
        if (pendingKey == undefined) {
            return undefined;
        }
        if (isShown) {
            setPendingKey(undefined);
            return undefined;
        }
        const timer = setTimeout(() => {
            setPendingKey(undefined);
            setError("Players don't have it yet. Try again.");
        }, SHOW_TIMEOUT_MS);
        return () => clearTimeout(timer);
    }, [pendingKey, isShown]);

    if (note == undefined || tossup == undefined || tossup.isOver) {
        return null;
    }

    // The button keeps focus otherwise, and the reader's next key would press it again
    const act = (event: React.MouseEvent<HTMLButtonElement>, action: () => void): void => {
        event.currentTarget.blur();
        setError("");
        action();
    };
    const show = (): void => {
        setSkippedKey(undefined);
        setPendingKey(key);
        void client
            .massinger({ action: "player_note", show: true, question: questionNumber, text: note })
            .then((res) => {
                if (res?.error != undefined) {
                    setPendingKey(undefined);
                    setError("Couldn't show the note.");
                }
            });
    };
    const hide = (): void => {
        setPendingKey(undefined);
        setSkippedKey(key);
        void client.massinger({ action: "player_note", show: false });
    };

    const isPending: boolean = pendingKey === key && !isShown;
    const isSkipped: boolean = skippedKey === key && !isShown;
    return (
        <div className={"kx-pnote" + (isShown ? " kx-pnote-on" : isSkipped ? " kx-pnote-off" : "")} role="status">
            <span className="kx-pnote-label">
                {isShown ? "Players see" : isSkipped ? "Not shown to players" : "Show players this note?"}
            </span>
            <span className="kx-pnote-text">{note}</span>
            {error !== "" && <span className="kx-pnote-error">{error}</span>}
            <span className="kx-pnote-buttons">
                {isShown ? (
                    <button onClick={(e) => act(e, hide)}>Hide</button>
                ) : (
                    <>
                        <button className="kx-pnote-show" disabled={isPending} onClick={(e) => act(e, show)}>
                            {isPending ? "Showing…" : "Show to players"}
                        </button>
                        {!isSkipped && (
                            <button disabled={isPending} onClick={(e) => act(e, () => setSkippedKey(key))}>
                                Don&apos;t show
                            </button>
                        )}
                    </>
                )}
            </span>
        </div>
    );
}
