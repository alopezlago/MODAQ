import * as React from "react";

import * as RoundTiming from "../scorecard/RoundTiming";
import { AppState } from "../state/AppState";
import { Cycle } from "../state/Cycle";
import { IGameFormat } from "../state/IGameFormat";
import { Bonus, Tossup } from "../state/PacketState";
import { ReaderFollowerSession } from "./ReaderFollowerSession";

/** Follows the reader through the tossup on screen, while the setting is on. For an observer component. */
export function useReaderFollower(
    appState: AppState,
    cycle: Cycle | undefined,
    tossup: Tossup | undefined,
    bonusIndex: number
): void {
    // Follow the reader with the microphone, if it's enabled. Listening starts when the feature is turned on and
    // keeps running from tossup to tossup; only the words being followed change.
    const isReaderFollowingEnabled: boolean = appState.uiState.trackReaderWithMicrophone;
    const readerFollowerRestartCount: number = appState.uiState.readerFollowerRestartCount;
    const readerFollowerSessionRef: React.MutableRefObject<ReaderFollowerSession | undefined> = React.useRef();
    React.useEffect(() => {
        if (!isReaderFollowingEnabled) {
            return;
        }

        const session: ReaderFollowerSession = new ReaderFollowerSession(appState);
        readerFollowerSessionRef.current = session;
        return () => {
            readerFollowerSessionRef.current = undefined;
            session.dispose();
        };
    }, [appState, isReaderFollowingEnabled, readerFollowerRestartCount]);

    // Once there's a correct buzz the tossup is over (the reader moves on to the bonus), so stop following it.
    // Wrong buzzes keep the tossup live, so keep following.
    const isTossupOver: boolean = cycle?.correctBuzz != undefined;
    const gameFormat: IGameFormat = appState.activeGame.gameFormat;
    const scorecardOn: boolean = appState.uiState.roundScorecard && RoundTiming.isRoundTimingActive();
    React.useEffect(() => {
        readerFollowerSessionRef.current?.setVoiceTracking(scorecardOn);
    }, [scorecardOn, isReaderFollowingEnabled, readerFollowerRestartCount]);
    // Experimental: with the moderator scorecard on, the bonus that follows is followed too, only to time it
    const timedBonus: Bonus | undefined =
        isTossupOver && scorecardOn ? appState.activeGame.packet.bonuses[bonusIndex] : undefined;
    React.useEffect(() => {
        const session: ReaderFollowerSession | undefined = readerFollowerSessionRef.current;
        if (timedBonus != undefined) {
            session?.setBonus(timedBonus, gameFormat);
        } else {
            session?.setTossup(isTossupOver ? undefined : tossup, gameFormat);
        }
    }, [tossup, gameFormat, isReaderFollowingEnabled, isTossupOver, readerFollowerRestartCount, timedBonus]);
}
