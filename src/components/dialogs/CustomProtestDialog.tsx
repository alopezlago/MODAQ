import * as React from "react";
import { observer } from "mobx-react-lite";
import {
    Checkbox,
    ContextualMenu,
    DefaultButton,
    DialogFooter,
    Dropdown,
    IDropdownOption,
    IModalProps,
    Label,
    Link,
    memoizeFunction,
    mergeStyleSets,
    MessageBar,
    MessageBarType,
    PrimaryButton,
    Stack,
    Text,
    TextField,
    Theme,
    ThemeContext,
} from "@fluentui/react";

import * as CustomProtestDialogController from "./CustomProtestDialogController";
import * as FormattedTextParser from "../../parser/FormattedTextParser";
import { FormattedText } from "../FormattedText";
import { ModalDialog } from "./ModalDialog";
import { AppState } from "../../state/AppState";
import { ICustomProtest, IProtestSwing, ISubmittedProtest, ProtestNature } from "../../state/CustomProtest";
import { GameState } from "../../state/GameState";
import { ModalVisibilityStatus } from "../../state/ModalVisibilityStatus";
import { PendingCustomProtest, ProtestTextField } from "../../state/PendingCustomProtest";

const natureOptions: IDropdownOption[] = [
    { key: "shouldHaveBeenAccepted", text: "Answer should have been accepted, but was prompted or not accepted" },
    { key: "shouldHaveBeenPrompted", text: "Answer should have been prompted, but was not" },
    { key: "shouldNotHaveBeenAccepted", text: "Other team's answer was accepted, but should not have been" },
    { key: "noSingleAnswer", text: "Question has no single answer" },
    { key: "other", text: "Other" },
];

// Clicking outside of the form shouldn't throw away what the reader wrote
const modalProps: IModalProps = {
    isBlocking: true,
    dragOptions: {
        moveMenuItemText: "Move",
        closeMenuItemText: "Close",
        menu: ContextualMenu,
    },
    topOffsetFixed: true,
};

const fieldTokens = { childrenGap: 10 };
const swingTokens = { childrenGap: 10 };

export const CustomProtestDialog = observer(function CustomProtestDialog(
    props: ICustomProtestDialogProps
): JSX.Element {
    const { appState, target } = props;
    const game: GameState = appState.activeGame;

    // The dialog is only rendered while there's a pending protest, so this lasts until it's submitted or canceled
    const [pending] = React.useState<PendingCustomProtest>(() =>
        CustomProtestDialogController.createPendingProtest(appState, target)
    );

    const suggestedSwing: IProtestSwing | undefined = CustomProtestDialogController.getSuggestedSwing(
        game,
        target,
        pending
    );
    const problems: CustomProtestDialogController.IProtestProblems = pending.showProblems
        ? CustomProtestDialogController.getProblems(game, target, pending)
        : {};
    const possibleNames: string[] = pending.nameWarningShown
        ? CustomProtestDialogController.getPossibleNamesInProtest(game, pending)
        : [];

    const submitHandler = () => {
        CustomProtestDialogController.submit(appState, target, pending);
    };
    const cancelHandler = () => {
        // The host may already have the protest, so wait until we know if it does
        if (!pending.isSubmitting) {
            CustomProtestDialogController.cancel(appState);
        }
    };
    const getTextHandler = (field: ProtestTextField) => (
        ev: React.FormEvent<HTMLInputElement | HTMLTextAreaElement>,
        newValue?: string
    ) => pending.setText(field, newValue ?? "");

    const minSwing: string = pending.swingText?.min ?? suggestedSwing?.min.toString() ?? "";
    const maxSwing: string = pending.swingText?.max ?? suggestedSwing?.max.toString() ?? "";

    return (
        <ModalDialog
            title={target.type === "tossup" ? "Protest tossup" : "Protest bonus"}
            visibilityStatus={props.visibilityStatus}
            onDismiss={cancelHandler}
            modalProps={modalProps}
            maxWidth={640}
            minWidth="min(640px, 95vw)"
        >
            <Stack tokens={fieldTokens}>
                <MessageBar messageBarType={MessageBarType.info} isMultiline={true}>
                    Don&apos;t use team or player names. Write &quot;protesting team&quot;, &quot;opposing team&quot;,
                    and &quot;controlling team&quot; instead.
                </MessageBar>
                <ProtestSummary {...props} pending={pending} />
                <TextField
                    label="Given answer"
                    value={pending.givenAnswer}
                    onChange={getTextHandler("givenAnswer")}
                    autoFocus={true}
                    disabled={pending.isSubmitting}
                />
                <Dropdown
                    label="Nature of the protest"
                    required={true}
                    options={natureOptions}
                    selectedKey={pending.nature ?? null}
                    onChange={(ev, option) => {
                        if (option != undefined) {
                            pending.setNature(option.key as ProtestNature);
                        }
                    }}
                    errorMessage={problems.nature}
                    disabled={pending.isSubmitting}
                />
                {pending.nature === "other" ? (
                    <TextField
                        label="Describe the nature of the protest"
                        required={true}
                        value={pending.natureOther}
                        onChange={getTextHandler("natureOther")}
                        errorMessage={problems.natureOther}
                        disabled={pending.isSubmitting}
                    />
                ) : undefined}
                <TextField
                    label="Protesting team's justification"
                    required={true}
                    multiline={true}
                    autoAdjustHeight={true}
                    value={pending.justification}
                    onChange={getTextHandler("justification")}
                    errorMessage={problems.justification}
                    disabled={pending.isSubmitting}
                />
                <TextField
                    label="Opposing team's response (optional)"
                    multiline={true}
                    autoAdjustHeight={true}
                    value={pending.opposingResponse}
                    onChange={getTextHandler("opposingResponse")}
                    disabled={pending.isSubmitting}
                />
                <div>
                    <Stack horizontal={true} tokens={swingTokens}>
                        <TextField
                            label="Minimum point swing"
                            required={true}
                            inputMode="numeric"
                            value={minSwing}
                            onChange={(ev, newValue) => pending.setSwingText(newValue ?? "", maxSwing)}
                            disabled={pending.isSubmitting}
                        />
                        <TextField
                            label="Maximum point swing"
                            required={true}
                            inputMode="numeric"
                            value={maxSwing}
                            onChange={(ev, newValue) => pending.setSwingText(minSwing, newValue ?? "")}
                            disabled={pending.isSubmitting}
                        />
                    </Stack>
                    <Text variant="small">{getSwingDescription(pending, suggestedSwing)}</Text>
                    <ProblemText text={problems.swing} />
                </div>
                <div>
                    <Checkbox
                        label="I have read all information in this form to both teams, and both teams are satisfied with it. This is the only information the protest committee will receive."
                        checked={pending.readBackConfirmed}
                        onChange={(ev, checked) => pending.setReadBackConfirmed(checked === true)}
                        disabled={pending.isSubmitting}
                    />
                    <ProblemText text={problems.readBackConfirmed} />
                </div>
                {possibleNames.length > 0 ? (
                    <MessageBar messageBarType={MessageBarType.warning} isMultiline={true}>
                        {possibleNames.map((name) => `"${name}"`).join(", ")}{" "}
                        {possibleNames.length === 1 ? "looks like a name" : "look like names"}. Remove{" "}
                        {possibleNames.length === 1 ? "it" : "them"}, or submit anyway if this isn&apos;t a team or
                        player in this game.
                    </MessageBar>
                ) : undefined}
                {pending.submitError != undefined ? (
                    <MessageBar messageBarType={MessageBarType.error} isMultiline={true}>
                        The protest was not sent. {pending.submitError}
                    </MessageBar>
                ) : undefined}
            </Stack>
            <DialogFooter>
                <PrimaryButton
                    text={getSubmitText(pending, possibleNames)}
                    onClick={submitHandler}
                    disabled={pending.isSubmitting}
                />
                <DefaultButton text="Cancel" onClick={cancelHandler} disabled={pending.isSubmitting} />
            </DialogFooter>
        </ModalDialog>
    );
});

// What the reader doesn't have to fill in
const ProtestSummary = observer(function ProtestSummary(props: IProtestSummaryProps): JSX.Element {
    const { appState, customProtest, pending, target } = props;
    const game: GameState = appState.activeGame;
    const questionNumber: number = target.event.questionIndex + 1;
    const score = CustomProtestDialogController.getScore(game, target, pending);

    const tossup = target.type === "tossup" ? game.packet.tossups[target.event.questionIndex] : undefined;
    const bonusPart =
        target.type === "bonus"
            ? game.packet.bonuses[target.event.questionIndex]?.parts[target.event.partIndex]
            : undefined;
    const parseText = (text: string | undefined) =>
        FormattedTextParser.parseFormattedText(text ?? "", {
            pronunciationGuideMarkers: game.gameFormat.pronunciationGuideMarkers,
        });

    return (
        <ThemeContext.Consumer>
            {(theme) => {
                const classes: ICustomProtestDialogClassNames = getClassNames(theme);
                return (
                    <div className={classes.summary}>
                        {(customProtest.details ?? []).map((detail) => (
                            <SummaryRow key={`detail_${detail.label}`} label={detail.label}>
                                {detail.value}
                            </SummaryRow>
                        ))}
                        <SummaryRow label="Protesting team">
                            {pending.protestingTeamName}{" "}
                            <Link disabled={pending.isSubmitting} onClick={() => pending.switchTeams()}>
                                Switch teams
                            </Link>
                        </SummaryRow>
                        <SummaryRow label="Opposing team">{pending.opposingTeamName}</SummaryRow>
                        <SummaryRow label="Score">
                            {score.protesting} (protesting) – {score.opposing} (opposing)
                        </SummaryRow>
                        <SummaryRow label="Question">
                            {target.type === "tossup"
                                ? `Tossup ${questionNumber}`
                                : `Bonus ${questionNumber}, part ${target.event.partIndex + 1}`}
                        </SummaryRow>
                        {bonusPart != undefined ? (
                            <SummaryRow label="Bonus part">
                                <FormattedText segments={parseText(bonusPart.question)} />
                            </SummaryRow>
                        ) : undefined}
                        <SummaryRow label="Answer line">
                            <FormattedText segments={parseText((tossup ?? bonusPart)?.answer)} />
                        </SummaryRow>
                        {target.type === "tossup" && tossup != undefined ? (
                            <SummaryRow label="Buzz point">
                                {CustomProtestDialogController.getTextToBuzz(game, tossup, target.event.position)}{" "}
                                <b>BUZZ</b>
                            </SummaryRow>
                        ) : undefined}
                        {customProtest.submittedProtests.length > 0 ? (
                            <SummaryRow label="Other protests">
                                {customProtest.submittedProtests.map((protest) => (
                                    <div key={protest.protestId}>{getSubmittedProtestText(protest)}</div>
                                ))}
                            </SummaryRow>
                        ) : undefined}
                    </div>
                );
            }}
        </ThemeContext.Consumer>
    );
});

function SummaryRow(props: React.PropsWithChildren<{ label: string }>): JSX.Element {
    return (
        <>
            <Label style={{ padding: 0 }}>{props.label}</Label>
            <Text block={true} as="div">
                {props.children}
            </Text>
        </>
    );
}

function ProblemText(props: { text: string | undefined }): JSX.Element | null {
    return props.text == undefined ? null : (
        <ThemeContext.Consumer>
            {(theme) => (
                <Text
                    block={true}
                    role="alert"
                    variant="small"
                    style={{ color: theme?.semanticColors.errorText ?? "rgb(164, 38, 44)" }}
                >
                    {props.text}
                </Text>
            )}
        </ThemeContext.Consumer>
    );
}

function getSwingDescription(pending: PendingCustomProtest, suggestedSwing: IProtestSwing | undefined): string {
    const meaning = "How far the score margin could move toward the protesting team if the protest is upheld.";
    if (suggestedSwing != undefined) {
        return `${meaning} Suggested: ${getSwingText(suggestedSwing)}.`;
    }

    return pending.nature == undefined ? meaning : `${meaning} This can't be calculated for this protest, so enter it.`;
}

function getSwingText(swing: IProtestSwing): string {
    return swing.min === swing.max ? `${swing.min} points` : `${swing.min}–${swing.max} points`;
}

function getSubmitText(pending: PendingCustomProtest, possibleNames: string[]): string {
    if (pending.isSubmitting) {
        return "Submitting...";
    }

    return possibleNames.length > 0 ? "Submit anyway" : "Submit";
}

function getSubmittedProtestText(protest: ISubmittedProtest): string {
    const question: string =
        protest.type === "tossup"
            ? `Tossup ${protest.questionNumber}`
            : `Bonus ${protest.questionNumber}, part ${protest.partNumber}`;
    return `${question}, by ${protest.protestingTeamName} (${getSwingText(protest.swing)})`;
}

export interface ICustomProtestDialogProps {
    appState: AppState;
    customProtest: ICustomProtest;
    target: CustomProtestDialogController.ProtestTarget;
    visibilityStatus: ModalVisibilityStatus;
}

interface IProtestSummaryProps extends ICustomProtestDialogProps {
    pending: PendingCustomProtest;
}

interface ICustomProtestDialogClassNames {
    summary: string;
}

const getClassNames = memoizeFunction(
    (theme: Theme | undefined): ICustomProtestDialogClassNames =>
        mergeStyleSets({
            summary: {
                display: "grid",
                gridTemplateColumns: "max-content 1fr",
                gap: "4px 16px",
                padding: 10,
                background: theme ? theme.palette.neutralLighter : "rgb(243, 242, 241)",
            },
        })
);
