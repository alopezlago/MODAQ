import * as React from "react";

import { IDirectorMessage, KlaxonClient } from "./klaxonClient";

// Messages from the tournament director, shown as a banner above the reader
// until dismissed. Replayed messages (reconnects) are deduped by timestamp.
export function DirectorMessages(props: { client: KlaxonClient }): JSX.Element | null {
    const [messages, setMessages] = React.useState<IDirectorMessage[]>([]);
    React.useEffect(
        () =>
            props.client.onDirectorMessage((m) =>
                setMessages((current) =>
                    current.some((x) => x.at === m.at && x.text === m.text) ? current : [...current, m].slice(-3)
                )
            ),
        [props.client]
    );
    if (messages.length === 0) {
        return null;
    }
    return (
        <div className="mod-director-msg" role="alert">
            <div>
                {messages.map((m) => (
                    <p key={`${m.at}-${m.text}`}>
                        <strong>Director:</strong> {m.text}
                    </p>
                ))}
            </div>
            <button onClick={() => setMessages([])}>Dismiss</button>
        </div>
    );
}
