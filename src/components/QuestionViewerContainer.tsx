import React from "react";
import { observer } from "mobx-react-lite";
import { mergeStyleSets } from "@fluentui/react";

import { DefaultButton } from "@fluentui/react/lib/Button";

import { CycleChooser } from "./CycleChooser";
import { QuestionViewer } from "./QuestionViewer";
import { AppState } from "../state/AppState";
import { keyLabel, resolveShortcuts } from "../state/ModeratorShortcuts";
import { useAppState } from "../contexts/StateContext";

export const QuestionViewerContainer = observer(function QuestionViewerContainer() {
    const appState: AppState = useAppState();
    const classes: IQuestionViewerContainerClassNames = getClassNames();
    const focus: boolean = appState.uiState.focusMode && appState.activeGame.isLoaded;

    // Fit the tossup and its answer to the window: shrink the text until they fit, grow it back (to the chosen size)
    // when there's room. The text wraps, so height goes roughly with the square of the size; a few steps settle it.
    const bodyRef: React.MutableRefObject<HTMLDivElement | null> = React.useRef(null);
    const [windowHeight, setWindowHeight] = React.useState(window.innerHeight);
    const steps: React.MutableRefObject<number> = React.useRef(0);
    const questionKey = `${appState.uiState.cycleIndex}|${appState.uiState.prosody}|${appState.uiState.focusScale}|${windowHeight}|${window.innerWidth}|${appState.uiState.questionFontSize}`;
    const lastKey: React.MutableRefObject<string> = React.useRef("");
    React.useEffect(() => {
        if (!focus) {
            return undefined;
        }
        const onResize = (): void => setWindowHeight(window.innerHeight);
        window.addEventListener("resize", onResize);
        return () => window.removeEventListener("resize", onResize);
    }, [focus]);
    React.useLayoutEffect(() => {
        const uiState = appState.uiState;
        if (!focus) {
            uiState.setFocusFit(undefined);
            return;
        }

        // A new question or window size gets a fresh set of steps
        if (lastKey.current !== questionKey) {
            lastKey.current = questionKey;
            steps.current = 0;
        }

        const tossup: Element | null | undefined = bodyRef.current?.querySelector(".tossup");
        const body: HTMLDivElement | null = bodyRef.current;
        if (tossup == undefined || body == undefined || steps.current >= 8) {
            return;
        }

        const available: number = window.innerHeight - body.getBoundingClientRect().top - 24;
        const needed: number = tossup.getBoundingClientRect().height;
        const current: number = Math.min(uiState.focusScale, uiState.focusFit ?? uiState.focusScale);
        if (needed > available && current > 1) {
            steps.current++;
            uiState.setFocusFit(Math.max(1, current * Math.sqrt(available / needed) * 0.97));
        } else if (needed < available * 0.85 && current < uiState.focusScale) {
            steps.current++;
            uiState.setFocusFit(Math.min(uiState.focusScale, current * Math.sqrt(available / needed) * 0.97));
        }
    });

    // The host page can restyle itself around focus mode (Klaxon keeps only its buzz card on screen)
    React.useEffect(() => {
        if (!focus) {
            return undefined;
        }

        document.body.classList.add("modaq-focus");
        // Escape leaves, unless it already did something: closing the buzz menu, the errata pad or a dialog
        const onKeyDown = (event: KeyboardEvent): void => {
            const uiState = appState.uiState;
            if (
                event.key === "Escape" &&
                !event.defaultPrevented &&
                !uiState.buzzMenuState.visible &&
                uiState.buzzPointPlacement == undefined &&
                document.querySelector(".ms-Modal, .ms-Dialog, .ms-Callout") == undefined
            ) {
                uiState.setFocusMode(false);
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => {
            document.body.classList.remove("modaq-focus");
            window.removeEventListener("keydown", onKeyDown);
        };
    }, [focus, appState]);

    if (!appState.activeGame.isLoaded) {
        return null;
    }

    if (focus) {
        const uiState = appState.uiState;
        // The size on screen: the chosen size, or smaller where that wouldn't fit
        const shownScale: number = Math.min(uiState.focusScale, uiState.focusFit ?? uiState.focusScale);
        const focusKey: string = keyLabel(resolveShortcuts(uiState.moderatorShortcuts).actions.focusMode);
        return (
            <div className={`${classes.focusOverlay} modaq-focus-overlay`} data-focus-mode="true">
                <div className={classes.focusBar}>
                    <CycleChooser />
                    <span className={classes.focusSpacer} />
                    <DefaultButton
                        text="A−"
                        title="Smaller"
                        disabled={shownScale <= 1}
                        onClick={() => uiState.setFocusScale(shownScale - 0.2)}
                    />
                    <DefaultButton
                        text="A+"
                        title="Larger"
                        disabled={uiState.focusScale >= 4}
                        onClick={() => uiState.setFocusScale(Math.max(uiState.focusScale, shownScale) + 0.2)}
                    />
                    <DefaultButton
                        text={focusKey !== "" ? `Exit (Esc or ${focusKey})` : "Exit (Esc)"}
                        title="Back to the full page"
                        onClick={() => uiState.setFocusMode(false)}
                    />
                </div>
                <div className={classes.focusBody} ref={bodyRef}>
                    <QuestionViewer />
                </div>
            </div>
        );
    }

    return (
        <div className="question-viewer-container">
            <div className={classes.cycleChooserContainer}>
                <CycleChooser />
            </div>
            <QuestionViewer />
        </div>
    );
});

interface IQuestionViewerContainerClassNames {
    cycleChooserContainer: string;
    focusOverlay: string;
    focusBar: string;
    focusSpacer: string;
    focusBody: string;
}

const getClassNames = (): IQuestionViewerContainerClassNames =>
    mergeStyleSets({
        // Over the whole window, under the menus and dialogs (Fluent layers sit far above this)
        focusOverlay: {
            position: "fixed",
            inset: 0,
            zIndex: 2000,
            display: "flex",
            flexDirection: "column",
            background: "var(--m-bg, Canvas)",
            color: "CanvasText",
            overflowY: "auto",
        },
        focusBar: {
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 16px",
            flex: "none",
            opacity: 0.85,
        },
        focusSpacer: { flex: 1 },
        focusBody: {
            width: "min(1200px, 94vw)",
            margin: "0 auto",
            padding: "0 0 80px",
        },
        cycleChooserContainer: {
            display: "flex",
            justifyContent: "center",
            height: "5vh",
            margin: "0 10px 10px",
        },
    });
