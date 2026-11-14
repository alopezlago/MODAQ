import * as React from "react";
import { observer } from "mobx-react-lite";
import { memoizeFunction, mergeStyleSets } from "@fluentui/react";

import * as FormattedTextParser from "../parser/FormattedTextParser";
import type { IFormattedText } from "../parser/IFormattedText";
import { AnswerGroupKind, IAnswerBreakdown, parseAnswerLine } from "../parser/AnswerLineParser";
import { FormattedText } from "./FormattedText";
import { useAppState } from "../contexts/StateContext";
import { AppState } from "../state/AppState";
import { AnswerBreakdownMode } from "../state/UIState";

export const Answer = observer(function Answer(props: IAnswerProps): JSX.Element {
    const appState: AppState = useAppState();
    const pronunciationGuideMarkers: [string, string] | undefined =
        appState.activeGame.gameFormat.pronunciationGuideMarkers;
    const formattedText: IFormattedText[] = React.useMemo(
        () => FormattedTextParser.parseFormattedText(props.text.trimLeft(), { pronunciationGuideMarkers }),
        [props.text, pronunciationGuideMarkers]
    );

    // Optional: the answer line as a list, one acceptable answer per line under its label
    const mode: AnswerBreakdownMode = appState.uiState.answerBreakdown;
    const breakdown: IAnswerBreakdown | undefined = React.useMemo(
        () => (mode === "off" ? undefined : parseAnswerLine(formattedText)),
        [mode, formattedText]
    );

    // Each new answer starts the way the setting says
    const [open, setOpen] = React.useState<boolean>(mode === "expanded");
    React.useEffect(() => setOpen(mode === "expanded"), [mode, props.text]);
    const toggle = React.useCallback(() => setOpen((value) => !value), []);

    const classes: IAnswerClassNames = getClassNames(appState.uiState.useDarkMode);
    const showBreakdown: boolean = breakdown != undefined && open;
    return (
        <div>
            <div className={showBreakdown ? classes.dimmedLine : undefined}>
                {breakdown != undefined && (
                    <button
                        type="button"
                        className={classes.toggle}
                        aria-expanded={open}
                        title={open ? "Hide the answer line breakdown" : "Show the answer line as a list"}
                        onClick={toggle}
                    >
                        {open ? "▾" : "▸"}
                    </button>
                )}
                <span className={props.className}>ANSWER: </span>
                <FormattedText segments={formattedText} className={props.className} disabled={props.disabled} />
            </div>
            {showBreakdown && breakdown != undefined && (
                <AnswerBreakdown
                    breakdown={breakdown}
                    classes={classes}
                    className={props.className}
                    disabled={props.disabled}
                />
            )}
        </div>
    );
});

const labels: Record<AnswerGroupKind, string> = {
    canonical: "ANSWER:",
    or: "or:",
    accept: "accept:",
    prompt: "prompt on:",
    reject: "reject:",
    antiPrompt: "do not prompt on:",
};

function AnswerBreakdown(props: {
    breakdown: IAnswerBreakdown;
    classes: IAnswerClassNames;
    // The answer line's own class (a bonus part not yet in play greys its answer out), so the list matches it
    className?: string;
    disabled?: boolean;
}): JSX.Element {
    const classes: IAnswerClassNames = props.classes;
    const kindClass = (kind: AnswerGroupKind): string =>
        kind === "prompt" ? classes.prompt : kind === "reject" || kind === "antiPrompt" ? classes.reject : "";

    return (
        <div className={`${classes.breakdown} ${props.className ?? ""}`} data-answer-breakdown="true">
            {props.breakdown.groups.map((group, groupIndex) => (
                <React.Fragment key={groupIndex}>
                    <div
                        className={`${classes.label} ${group.kind === "canonical" ? classes.mainLabel : ""} ${kindClass(
                            group.kind
                        )}`}
                    >
                        {labels[group.kind]}
                    </div>
                    <div className={kindClass(group.kind)}>
                        {group.items.map((item, itemIndex) => (
                            <div key={itemIndex}>
                                <FormattedText segments={item.text} disabled={props.disabled} />
                                {item.condition != undefined && (
                                    <>
                                        {" "}
                                        <FormattedText
                                            segments={item.condition}
                                            className={classes.condition}
                                            disabled={props.disabled}
                                        />
                                    </>
                                )}
                            </div>
                        ))}
                    </div>
                </React.Fragment>
            ))}
            {props.breakdown.note != undefined && (
                <div className={classes.note}>
                    <FormattedText segments={props.breakdown.note} disabled={props.disabled} />
                </div>
            )}
        </div>
    );
}

export interface IAnswerProps {
    text: string;
    className?: string;
    disabled?: boolean;
}

interface IAnswerClassNames {
    toggle: string;
    dimmedLine: string;
    breakdown: string;
    label: string;
    mainLabel: string;
    prompt: string;
    reject: string;
    condition: string;
    note: string;
}

const getClassNames = memoizeFunction(
    (darkMode: boolean): IAnswerClassNames =>
        mergeStyleSets({
            toggle: {
                border: "none",
                background: "transparent",
                padding: "0 0.3em 0 0",
                cursor: "pointer",
                font: "inherit",
                fontSize: "0.85em",
                color: darkMode ? "#aaaaaa" : "#777777",
            },
            // With the breakdown open, the original line stays for reference but steps back
            dimmedLine: {
                opacity: 0.55,
            },
            breakdown: {
                display: "grid",
                gridTemplateColumns: "max-content minmax(0, 1fr)",
                columnGap: "1.2em",
                rowGap: "0.35em",
                margin: "0.4em 0 0.2em 1em",
                padding: "0.5em 0.8em",
                border: `1px solid ${darkMode ? "#444444" : "#dddddd"}`,
                borderRadius: 4,
            },
            label: {
                fontSize: "0.85em",
                paddingLeft: "0.8em",
                paddingTop: "0.1em",
                whiteSpace: "nowrap",
            },
            mainLabel: {
                paddingLeft: 0,
                fontWeight: 600,
            },
            prompt: {
                color: darkMode ? "#9fb0ff" : "#2b3a8c",
            },
            reject: {
                color: darkMode ? "#f08a74" : "#a3341f",
            },
            condition: {
                fontStyle: "italic",
                color: darkMode ? "#aaaaaa" : "#666666",
            },
            note: {
                gridColumn: "1 / -1",
                fontSize: "0.9em",
                color: darkMode ? "#aaaaaa" : "#666666",
            },
        })
);
