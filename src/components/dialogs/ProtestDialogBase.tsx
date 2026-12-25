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

import * as FormattedTextParser from "../../parser/FormattedTextParser";
import * as ProtestDialogController from "./ProtestDialogController";
import { FormattedText } from "../FormattedText";
import { ModalDialog } from "./ModalDialog";
import { AppState } from "../../state/AppState";
import { ICustomProtest, IProtestSwing, protestNatures, ProtestNature } from "../../state/CustomProtest";
import { GameState } from "../../state/GameState";
import { ModalVisibilityStatus } from "../../state/ModalVisibilityStatus";
import { PendingProtestChange, UIState } from "../../state/UIState";

const natureOptions: IDropdownOption[] = Object.entries(protestNatures).map(([key, text]) => ({ key, text }));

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

const stackTokens = { childrenGap: 10 };

export const ProtestDialogBase = observer(function ProtestDialogBase(props: IProtestDialogBaseProps): JSX.Element {
    const { appState, target } = props;
    const uiState: UIState = appState.uiState;
    const game: GameState = appState.activeGame;
    const customProtest: ICustomProtest | undefined = uiState.customProtest;

    // The dialog is only rendered while there's a pending protest, so this lasts until it's submitted or canceled
    const [form, setForm] = React.useState<ProtestDialogController.IProtestForm>(() =>
        ProtestDialogController.createForm(target)
    );

    const { nature } = target.event;
    const isRequired: boolean = customProtest != undefined;
    const disabled: boolean = form.isSubmitting;
    const suggestedSwing: IProtestSwing | undefined = ProtestDialogController.getSuggestedSwing(game, target);
    const minSwing: string = form.swingText?.min ?? suggestedSwing?.min.toString() ?? "";
    const maxSwing: string = form.swingText?.max ?? suggestedSwing?.max.toString() ?? "";
    const problems: ProtestDialogController.IProtestProblems = form.showProblems
        ? ProtestDialogController.getProblems(appState, target, form)
        : {};

    const enteredText: string = ProtestDialogController.getEnteredText(target);
    const possibleNames: string[] =
        form.nameWarningText === enteredText ? ProtestDialogController.getPossibleNames(game, enteredText) : [];

    const submitHandler = async () => {
        const submittingForm = { ...form, isSubmitting: true, submitError: undefined };
        setForm(submittingForm);
        const nextForm = await ProtestDialogController.submit(appState, target, submittingForm, props.onSubmit);
        if (nextForm != undefined) {
            setForm({ ...nextForm, isSubmitting: false });
        }
    };
    const cancelHandler = () => {
        // The host may already have the protest, so wait until we know if it does
        if (!form.isSubmitting) {
            props.hideDialog();
        }
    };
    const getTextHandler = (field: ProtestTextField) => (
        ev: React.FormEvent<HTMLInputElement | HTMLTextAreaElement>,
        newValue?: string
    ) => {
        const change: PendingProtestChange = { [field]: newValue ?? "" };
        uiState.updatePendingProtest(change);
    };

    return (
        <ModalDialog
            title={target.type === "tossup" ? "Protest tossup" : "Protest bonus"}
            visibilityStatus={props.visibilityStatus}
            onDismiss={cancelHandler}
            modalProps={modalProps}
            maxWidth={640}
            minWidth="min(640px, 95vw)"
        >
            <Stack tokens={stackTokens}>
                {customProtest != undefined ? (
                    <MessageBar messageBarType={MessageBarType.info} isMultiline={true}>
                        Don&apos;t use team or player names. Write &quot;protesting team&quot;, &quot;opposing
                        team&quot;, and &quot;controlling team&quot; instead.
                    </MessageBar>
                ) : undefined}
                <ProtestSummary {...props} disabled={disabled} />
                <TextField
                    inputClassName="protest-given-answer"
                    label="Given answer"
                    value={target.event.givenAnswer}
                    onChange={getTextHandler("givenAnswer")}
                    autoFocus={true}
                    disabled={disabled}
                />
                <Dropdown
                    label="Nature of the protest"
                    required={isRequired}
                    options={natureOptions}
                    selectedKey={nature ?? null}
                    onChange={(ev, option) => {
                        if (option != undefined) {
                            uiState.updatePendingProtest({ nature: option.key as ProtestNature });
                        }
                    }}
                    errorMessage={problems.nature}
                    disabled={disabled}
                />
                {nature === "other" ? (
                    <TextField
                        label="Describe the nature of the protest"
                        required={isRequired}
                        value={target.event.natureOther ?? ""}
                        onChange={getTextHandler("natureOther")}
                        errorMessage={problems.natureOther}
                        disabled={disabled}
                    />
                ) : undefined}
                <TextField
                    inputClassName="protest-reason"
                    label="Protesting team's justification"
                    required={isRequired}
                    multiline={true}
                    autoAdjustHeight={true}
                    value={target.event.reason}
                    onChange={getTextHandler("reason")}
                    errorMessage={problems.reason}
                    disabled={disabled}
                />
                <TextField
                    label="Opposing team's response"
                    multiline={true}
                    autoAdjustHeight={true}
                    value={target.event.opposingResponse ?? ""}
                    onChange={getTextHandler("opposingResponse")}
                    disabled={disabled}
                />
                <div>
                    <Stack horizontal={true} tokens={stackTokens}>
                        <TextField
                            label="Minimum point swing"
                            required={isRequired}
                            inputMode="numeric"
                            value={minSwing}
                            onChange={(ev, value) =>
                                setForm({ ...form, swingText: { min: value ?? "", max: maxSwing } })
                            }
                            disabled={disabled}
                        />
                        <TextField
                            label="Maximum point swing"
                            required={isRequired}
                            inputMode="numeric"
                            value={maxSwing}
                            onChange={(ev, value) =>
                                setForm({ ...form, swingText: { min: minSwing, max: value ?? "" } })
                            }
                            disabled={disabled}
                        />
                    </Stack>
                    <Text variant="small">{getSwingDescription(nature, suggestedSwing)}</Text>
                    <ProblemText text={problems.swing} />
                </div>
                {customProtest != undefined ? (
                    <div>
                        <Checkbox
                            label="I have read all information in this form to both teams, and both teams are satisfied with it. This is the only information the protest committee will receive."
                            checked={form.readBackConfirmed}
                            onChange={(ev, checked) => setForm({ ...form, readBackConfirmed: checked === true })}
                            disabled={disabled}
                        />
                        <ProblemText text={problems.readBackConfirmed} />
                    </div>
                ) : undefined}
                {possibleNames.length > 0 ? (
                    <MessageBar messageBarType={MessageBarType.warning} isMultiline={true}>
                        {possibleNames.map((name) => `"${name}"`).join(", ")}{" "}
                        {possibleNames.length === 1 ? "looks like a name" : "look like names"}. Remove{" "}
                        {possibleNames.length === 1 ? "it" : "them"}, or submit anyway if this isn&apos;t a team or
                        player in this game.
                    </MessageBar>
                ) : undefined}
                {form.submitError != undefined ? (
                    <MessageBar messageBarType={MessageBarType.error} isMultiline={true}>
                        The protest was not sent. {form.submitError}
                    </MessageBar>
                ) : undefined}
            </Stack>
            <DialogFooter>
                <PrimaryButton
                    text={getSubmitText(isRequired, disabled, possibleNames.length > 0)}
                    onClick={submitHandler}
                    disabled={disabled}
                />
                <DefaultButton text="Cancel" onClick={cancelHandler} disabled={disabled} />
            </DialogFooter>
        </ModalDialog>
    );
});

// What the reader doesn't have to fill in
const ProtestSummary = observer(function ProtestSummary(props: IProtestSummaryProps): JSX.Element {
    const { appState, target } = props;
    const game: GameState = appState.activeGame;
    const questionIndex: number = target.event.questionIndex;
    const protestingTeamName: string = ProtestDialogController.getProtestingTeamName(game, target);
    const opposingTeamName: string = ProtestDialogController.getOtherTeamName(game, protestingTeamName);
    const score = ProtestDialogController.getScore(game, target);

    const tossup = target.type === "tossup" ? game.packet.tossups[questionIndex] : undefined;
    const bonusPart =
        target.type === "bonus" ? game.packet.bonuses[questionIndex]?.parts[target.event.partIndex] : undefined;
    const parseText = (text: string | undefined) =>
        FormattedTextParser.parseFormattedText(text ?? "", {
            pronunciationGuideMarkers: game.gameFormat.pronunciationGuideMarkers,
        });

    return (
        <ThemeContext.Consumer>
            {(theme) => (
                <div className={getClassNames(theme).summary}>
                    {(appState.uiState.customProtest?.details ?? []).map((detail) => (
                        <SummaryRow key={`detail_${detail.label}`} label={detail.label}>
                            {detail.value}
                        </SummaryRow>
                    ))}
                    <SummaryRow label="Protesting team">
                        {protestingTeamName}{" "}
                        {ProtestDialogController.canSwitchTeams(game, target) ? (
                            <Link
                                disabled={props.disabled}
                                onClick={() => appState.uiState.setPendingBonusProtestTeam(opposingTeamName)}
                            >
                                Switch teams
                            </Link>
                        ) : undefined}
                    </SummaryRow>
                    <SummaryRow label="Opposing team">{opposingTeamName}</SummaryRow>
                    <SummaryRow label="Score">
                        {score.protesting} (protesting) – {score.opposing} (opposing)
                    </SummaryRow>
                    <SummaryRow label="Question">
                        {target.type === "tossup"
                            ? `Tossup ${questionIndex + 1}`
                            : `Bonus ${questionIndex + 1}, part ${target.event.partIndex + 1}`}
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
                            {ProtestDialogController.getTextToBuzz(game, tossup, target.event.position)} <b>BUZZ</b>
                        </SummaryRow>
                    ) : undefined}
                </div>
            )}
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

function getSwingDescription(nature: ProtestNature | undefined, suggestedSwing: IProtestSwing | undefined): string {
    const meaning = "How far the score margin could move toward the protesting team if the protest is upheld.";
    if (suggestedSwing != undefined) {
        const { min, max } = suggestedSwing;
        return `${meaning} Suggested: ${min === max ? min : `${min}–${max}`} points.`;
    }

    return nature == undefined ? meaning : `${meaning} This can't be calculated for this protest, so enter it.`;
}

function getSubmitText(isSentToHost: boolean, isSubmitting: boolean, hasPossibleNames: boolean): string {
    if (!isSentToHost) {
        return "OK";
    } else if (isSubmitting) {
        return "Submitting...";
    }

    return hasPossibleNames ? "Submit anyway" : "Submit";
}

type ProtestTextField = "givenAnswer" | "natureOther" | "opposingResponse" | "reason";

export interface IProtestDialogBaseProps {
    appState: AppState;
    target: ProtestDialogController.ProtestTarget;
    visibilityStatus: ModalVisibilityStatus;

    hideDialog: () => void;
    onSubmit: () => void;
}

interface IProtestSummaryProps extends IProtestDialogBaseProps {
    disabled: boolean;
}

interface IProtestDialogClassNames {
    summary: string;
}

const getClassNames = memoizeFunction(
    (theme: Theme | undefined): IProtestDialogClassNames =>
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
