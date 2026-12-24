import * as React from "react";

import { UndoHistory } from "../state/UndoHistory";

/** The game's undo history, which ModaqControl keeps. */
export const UndoContext: React.Context<UndoHistory | undefined> = React.createContext<UndoHistory | undefined>(
    undefined
);
