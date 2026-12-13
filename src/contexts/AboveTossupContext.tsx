import React from "react";

// Something the host wants shown right above the words of the tossup being read. Klaxon asks there whether to show the
// players the tossup's note to players. Nothing is shown when the host gives nothing.
export const AboveTossupContext = React.createContext<React.ReactNode>(undefined);
