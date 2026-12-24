import React from "react";
import { observer } from "mobx-react-lite";
import { DefaultButton, IButtonStyles, PrimaryButton } from "@fluentui/react/lib/Button";
import { TextField, ITextFieldStyles } from "@fluentui/react/lib/TextField";
import { useId } from "@fluentui/react-hooks";

import * as CycleChooserController from "./CycleChooserController";
import { UIState } from "../state/UIState";
import { AppState } from "../state/AppState";
import { ILabelStyles, Label, TooltipHost } from "@fluentui/react";
import { useAppState } from "../contexts/StateContext";
import { StatusDisplayType } from "../state/StatusDisplayType";
import { keyLabel, resolveShortcuts } from "../state/ModeratorShortcuts";

const ReturnKeyCode = 13;
const questionNumberTextStyle: Partial<ITextFieldStyles> = {
    root: {
        display: "inline-flex",
        width: 40,
        margin: "0 10px",
    },
    field: {
        textAlign: "center",
    },
};
const previousButtonStyle: Partial<IButtonStyles> = {
    root: {
        marginRight: 10,
    },
};
const questionLableStyle: Partial<ILabelStyles> = {
    root: {
        display: "inline-flex",
    },
};
const nextButtonStyle: Partial<IButtonStyles> = {
    root: {
        marginLeft: 10,
    },
};

export const CycleChooser = observer(function CycleChooser() {
    const appState: AppState = useAppState();
    const onPreviousClickHandler = (): void => onPreviousClick(appState);
    const onNextClickHandler = (): void => onNextClick(appState);
    const onProposedQuestionNumberBlurHandler = React.useCallback((ev) => onProposedQuestionNumberBlur(ev, appState), [
        appState,
    ]);
    const onProposedQuestionNumberKeyDownHandler = (ev: React.KeyboardEvent<HTMLInputElement>): void =>
        onProposedQuestionNumberKeyDown(ev, appState);
    const onQuestionLabelDoubleClickHandler = (): void => onQuestionLabelDoubleClick(appState);

    const uiState: UIState = appState.uiState;

    const previousButtonTooltipId: string = useId();
    const previousButton: JSX.Element = (
        <TooltipHost
            aria-describedby={previousButtonTooltipId}
            content={`Previous (${keyLabel(resolveShortcuts(appState.uiState.moderatorShortcuts).actions.previous)})`}
            id={previousButtonTooltipId}
        >
            <DefaultButton
                className="previous-question"
                key="previousButton"
                onClick={onPreviousClickHandler}
                disabled={!CycleChooserController.canGoPrevious(appState)}
                styles={previousButtonStyle}
            >
                &larr; Previous
            </DefaultButton>
        </TooltipHost>
    );

    let nextButton: JSX.Element;
    let nextButtonTooltip;
    const doesNextButtonExport: boolean = shouldNextButtonExport(appState);
    const hostSave = uiState.hostSettings.hostSavesGames;
    if (doesNextButtonExport) {
        nextButtonTooltip = hostSave ? hostSave.label : "Export";
        nextButton = (
            <PrimaryButton
                className="next-question"
                aria-describedby={nextButtonTooltip}
                key="nextButton"
                onClick={hostSave ? hostSave.onSave : onNextClickHandler}
                styles={nextButtonStyle}
            >
                {hostSave ? hostSave.label : "Export..."}
            </PrimaryButton>
        );
    } else {
        nextButtonTooltip = `Next (${keyLabel(resolveShortcuts(appState.uiState.moderatorShortcuts).actions.next)})`;
        nextButton = (
            <DefaultButton
                className="next-question"
                aria-describedby={nextButtonTooltip}
                key="nextButton"
                onClick={onNextClickHandler}
                styles={nextButtonStyle}
            >
                Next →
            </DefaultButton>
        );
    }

    const nextButtonTooltipId: string = useId();
    const nextButtonWrapper: JSX.Element = (
        <TooltipHost content={nextButtonTooltip} id={nextButtonTooltipId}>
            {nextButton}
        </TooltipHost>
    );

    const questionNumber: number = uiState.cycleIndex + 1;
    let questionNumberViewer: JSX.Element | null = null;
    if (uiState.isEditingCycleIndex) {
        questionNumberViewer = (
            <TextField
                inputClassName="question-number"
                type="text"
                defaultValue={questionNumber.toString()}
                onBlur={onProposedQuestionNumberBlurHandler}
                onKeyDown={onProposedQuestionNumberKeyDownHandler}
                tabIndex={0}
                autoFocus={true}
                styles={questionNumberTextStyle}
            />
        );
    } else {
        // Reading one question at a time, the label says which half of the question is up, since only one of them
        // is on screen
        const questionLabel: string = uiState.oneQuestionAtATime
            ? CycleChooserController.isOnBonus(appState)
                ? "Bonus"
                : "Tossup"
            : "Question";
        questionNumberViewer = (
            <Label
                className="question-number"
                key="questionViewer"
                styles={questionLableStyle}
                onDoubleClick={onQuestionLabelDoubleClickHandler}
            >
                {questionLabel} #{questionNumber}
            </Label>
        );
    }

    return (
        <div>
            {previousButton}
            {questionNumberViewer}
            {nextButtonWrapper}
        </div>
    );
});

function shouldNextButtonExport(appState: AppState): boolean {
    return CycleChooserController.isOnLastStep(appState);
}

function onProposedQuestionNumberBlur(event: React.FocusEvent<HTMLInputElement>, appState: AppState): void {
    commitCycleIndex(appState, event.currentTarget.value);
}

function onProposedQuestionNumberKeyDown(event: React.KeyboardEvent<HTMLInputElement>, appState: AppState): void {
    if (event.which == ReturnKeyCode) {
        commitCycleIndex(appState, event.currentTarget.value);
    }
}

/** Next, or on the last step of the game, the export. */
export function onNextClick(appState: AppState): void {
    if (shouldNextButtonExport(appState)) {
        // If they use Sheets, show the Export Sheets dialog. Otherwise, show the Export JSON dialog
        if (appState.uiState.customExportOptions != undefined) {
            appState.handleCustomExport(StatusDisplayType.MessageDialog, "NextButton");
        } else if (appState.uiState.sheetsState.sheetId != undefined) {
            appState.uiState.createPendingSheet();
        } else {
            appState.uiState.dialogState.showExportToJsonDialog();
        }
    } else {
        CycleChooserController.next(appState);
    }
}

function onPreviousClick(appState: AppState): void {
    CycleChooserController.previous(appState);
}

function onQuestionLabelDoubleClick(appState: AppState): void {
    // The question number is one higher than the cycle index
    appState.uiState.setIsEditingCycleIndex(true);
}

function commitCycleIndex(appState: AppState, value: string): void {
    if (value == undefined) {
        return;
    }

    const propsedCycleIndex: number = parseInt(value, 10);
    if (propsedCycleIndex >= 1 && propsedCycleIndex <= appState.activeGame.packet.tossups.length) {
        appState.uiState.setCycleIndex(propsedCycleIndex - 1);
    }

    appState.uiState.setIsEditingCycleIndex(false);
}
