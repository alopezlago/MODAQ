import * as React from "react";

/**
 * What the host has to offer in the phone view, which covers the host's own page. Klaxon's is the buzz panel: the
 * players, the room's chat, protests raised by the teams.
 */
export interface IPhoneHost {
    /** What the row that opens it is called ("Buzzer, players and chat") */
    label: string;

    /** Something in there is waiting for the moderator: said on the row, and a dot marks the score bar */
    attention?: string;

    /** The host keeps its own score (a Klaxon shootout adds up the packets), so MODAQ's would only disagree with it */
    hideScore?: boolean;

    onOpen: () => void;

    /** The way out: the host's own pages, which the phone view hides the links to */
    links?: { label: string; href: string }[];
}

export const PhoneHostContext: React.Context<IPhoneHost | undefined> = React.createContext<IPhoneHost | undefined>(
    undefined
);
