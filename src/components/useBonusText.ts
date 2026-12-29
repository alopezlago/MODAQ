import * as React from "react";

import { AppState } from "../state/AppState";
import { IGameFormat } from "../state/IGameFormat";
import { Bonus } from "../state/PacketState";
import { getBonusTextWithRepeatedGuides, IBonusText } from "./RepeatedGuides";

/** A bonus's text as the reader wants it shown: with its guides on every mention, or as the packet has it */
export function useBonusText(appState: AppState, bonus: Bonus): IBonusText {
    const isRepeating: boolean = appState.uiState.repeatPronunciationGuides;
    const gameFormat: IGameFormat = appState.activeGame.gameFormat;
    return React.useMemo(
        () =>
            isRepeating
                ? getBonusTextWithRepeatedGuides(bonus, gameFormat)
                : { leadin: bonus.leadin, parts: bonus.parts.map((part) => part.question) },
        [bonus, gameFormat, isRepeating]
    );
}
