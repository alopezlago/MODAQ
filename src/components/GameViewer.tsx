import React from "react";
import { observer } from "mobx-react-lite";
import { IStackTokens, mergeStyleSets, Stack, StackItem } from "@fluentui/react";

import { QuestionViewerContainer } from "./QuestionViewerContainer";
import { Scoreboard } from "./Scoreboard";
import { EventViewer } from "./EventViewer";
import { GameBar } from "./GameBar";
import { AppState } from "../state/AppState";
import { useAppState } from "../contexts/StateContext";
import { Clock } from "./Clock";
import { ExportStatus } from "./ExportStatus";
import { PacketNameLabel } from "./PacketNameLabel";
import { PhoneReader } from "./phone/PhoneReader";
import { smallScreenQuery } from "../state/PhoneView";

// Kept small: the gap sits between the score and the Previous/Next buttons, where empty space only pushes the question down
const scoreboardAndQuestionViewerTokens: IStackTokens = { childrenGap: 8 };

export const GameViewer = observer(function GameViewer() {
    const appState: AppState = useAppState();
    const gameExists: boolean = appState.activeGame.isLoaded;

    const classes: IGameViewerClassNames = getClassNames(
        gameExists,
        appState.uiState.isEventLogHidden,
        appState.uiState.isClockHidden
    );

    // On a small screen the question gets the whole of it, unless this device was told not to
    const isSmallScreen: boolean = useMediaQuery(smallScreenQuery);
    const choice = appState.uiState.phoneViewChoice;
    const showPhoneView: boolean = gameExists && (choice === "on" || (choice !== "off" && isSmallScreen));
    React.useLayoutEffect(() => {
        appState.uiState.setPhoneView(showPhoneView);
    }, [appState, showPhoneView]);

    // Include an empty div to keep the scoreboard centered
    const showClock: boolean = gameExists && !appState.uiState.isClockHidden;
    const showPacketName: boolean = gameExists && !appState.uiState.isPacketNameHidden;
    const clock = showClock ? <Clock className={classes.clock} /> : undefined;
    const packetName = showPacketName ? <PacketNameLabel /> : undefined;
    const clockSpaceFiller = showClock ? <div></div> : undefined;

    if (showPhoneView) {
        return <PhoneReader />;
    }

    // TODO: See if we should convert the game viewer section into a StackItem. It's using a grid now, so it might
    // not make sense to have it be a stack item. Alternatively, we could make another Stack that's horizontally aligned
    return (
        <Stack>
            {gameExists && isSmallScreen && (
                <button className="mq-to-phone" onClick={() => appState.uiState.setPhoneViewChoice("on")}>
                    Phone view
                </button>
            )}
            <StackItem>
                <GameBar />
            </StackItem>
            <div className={classes.gameViewer}>
                <StackItem className={classes.questionViewerContainer}>
                    <Stack tokens={scoreboardAndQuestionViewerTokens}>
                        <StackItem>
                            <div className={classes.scoreboardContainer}>
                                {/* We need an empty div to center the scoreboard correctly */}
                                {clockSpaceFiller}
                                <Scoreboard />
                                {clock}
                            </div>
                        </StackItem>
                        <StackItem>
                            <QuestionViewerContainer />
                        </StackItem>
                        <StackItem>{packetName}</StackItem>
                        <StackItem>
                            <ExportStatus />
                        </StackItem>
                    </Stack>
                </StackItem>
                <StackItem className={classes.eventViewerContainer}>
                    <EventViewer />
                </StackItem>
            </div>
        </Stack>
    );
});

function useMediaQuery(query: string): boolean {
    const [matches, setMatches] = React.useState(() => window.matchMedia?.(query).matches === true);
    React.useEffect(() => {
        const media: MediaQueryList | undefined = window.matchMedia?.(query);
        if (media == undefined) {
            return undefined;
        }

        const onChange = (): void => setMatches(media.matches);
        onChange();
        media.addEventListener?.("change", onChange);
        return () => media.removeEventListener?.("change", onChange);
    }, [query]);
    return matches;
}

interface IGameViewerClassNames {
    clock: string;
    gameViewer: string;
    eventViewerContainer: string;
    questionViewerContainer: string;
    scoreboardContainer: string;
}

// TODO: play around with flex-grow/flex-shrink to see what will work. Alternatively, have a minimum width for scoreboard
const getClassNames = (gameLoaded: boolean, isEventLogHidden: boolean, isClockHidden: boolean): IGameViewerClassNames =>
    mergeStyleSets({
        clock: {
            justifySelf: "end",
        },
        gameViewer: {
            // Grid should be more resize friendly than flex if we ever do responsive design
            display: "grid",
            gridTemplateColumns: isEventLogHidden ? "1fr" : "3fr 1fr",
        },
        eventViewerContainer: {
            margin: "0 10px",
            overflowY: "auto",
            visibility: gameLoaded ? undefined : "hidden",
        },
        questionViewerContainer: {},
        scoreboardContainer: {
            display: "grid",
            // The clock only needs its own width, so give the rest to the scoreboard -- team names out of a
            // registration file can be long, and a third of the window wraps them over many lines. The two outer
            // tracks stay equal so the scoreboard is still centered.
            gridTemplateColumns: isClockHidden ? "1fr" : "minmax(90px, 1fr) minmax(0, 8fr) minmax(90px, 1fr)",
            alignItems: "center",
        },
    });
