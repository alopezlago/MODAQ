import * as React from "react";

import { ITossupBeingRead } from "../components/ModaqControl";
import { getPlayerNote } from "../parser/PlayerNote";
import { getTossupIdentifier } from "../parser/TossupIdentifier";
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
    return (
        <ShowToPlayers
            client={client}
            tossup={tossup}
            text={note}
            shown={state?.playerNote}
            action="player_note"
            ask="Show players this note?"
            failed="Couldn't show the note."
        />
    );
}

// What the tossup asks for ("This poet"), above the question when the room shows it to its players (the
// playerIdentifiers setting). Only the first one in the question, and nothing when that isn't certain (see
// getTossupIdentifier). Players see nothing until the moderator presses Show to players, on each tossup.
export function IdentifierPrompt(props: {
    client: KlaxonClient;
    state: IPublicRoomState | undefined;
    tossup: ITossupBeingRead | undefined;
}): JSX.Element | null {
    const { client, state, tossup } = props;
    const isOn: boolean = state?.playerIdentifiers === true;
    const question: string | undefined = tossup?.question;
    const identifier: string | undefined = React.useMemo(
        () => (isOn && question != undefined ? getTossupIdentifier(question) : undefined),
        [isOn, question]
    );
    return (
        <ShowToPlayers
            client={client}
            tossup={tossup}
            text={identifier}
            shown={state?.playerIdentifier}
            action="player_identifier"
            ask="Show players what this asks for?"
            failed="Couldn't show it."
        />
    );
}

// Offers one line to the players for this tossup, and shows or hides it when the moderator says
function ShowToPlayers(props: {
    client: KlaxonClient;
    tossup: ITossupBeingRead | undefined;
    text: string | undefined;
    shown: { question: number; text: string } | null | undefined;
    action: "player_note" | "player_identifier";
    ask: string;
    failed: string;
}): JSX.Element | null {
    const { client, tossup, action } = props;
    const note: string | undefined = props.text;
    const question: string | undefined = tossup?.question;
    const questionNumber: number | undefined = tossup?.questionNumber;
    const key = `${questionNumber}|${question}`;

    const [pendingKey, setPendingKey] = React.useState<string | undefined>(undefined);
    const [skippedKey, setSkippedKey] = React.useState<string | undefined>(undefined);
    const [error, setError] = React.useState("");

    const shown = props.shown ?? undefined;
    const isShownHere: boolean = shown != undefined && shown.question === questionNumber;
    const isShown: boolean = isShownHere && shown?.text === note;

    // The tossup was thrown out and replaced, so the note on the players' screens is for a question that's gone
    const isStale: boolean = tossup != undefined && isShownHere && !isShown;
    React.useEffect(() => {
        if (isStale) {
            client.massinger({ action, show: false });
        }
    }, [client, isStale, action]);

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
            .massinger({ action, show: true, question: questionNumber, text: note })
            .then((res) => {
                if (res?.error != undefined) {
                    setPendingKey(undefined);
                    setError(props.failed);
                }
            });
    };
    const hide = (): void => {
        setPendingKey(undefined);
        setSkippedKey(key);
        void client.massinger({ action, show: false });
    };

    const isPending: boolean = pendingKey === key && !isShown;
    const isSkipped: boolean = skippedKey === key && !isShown;
    return (
        <div className={"kx-pnote" + (isShown ? " kx-pnote-on" : isSkipped ? " kx-pnote-off" : "")} role="status">
            <span className="kx-pnote-label">
                {isShown ? "Players see" : isSkipped ? "Not shown to players" : props.ask}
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
