import React from "react";
import { observer } from "mobx-react-lite";
import {
    ChoiceGroup,
    DefaultButton,
    DialogFooter,
    IChoiceGroupOption,
    MessageBar,
    MessageBarType,
    PrimaryButton,
    Stack,
    Text,
    ThemeContext,
} from "@fluentui/react";

import { AppState } from "../../state/AppState";
import { useAppState } from "../../contexts/StateContext";
import { ModalVisibilityStatus } from "../../state/ModalVisibilityStatus";
import { ModalDialog } from "./ModalDialog";
import {
    chordOf,
    defaultShortcuts,
    findConflicts,
    IModeratorShortcuts,
    IShortcutConflict,
    keyLabel,
    maximumSeatsPerTeam,
    normalizeCode,
    PlayerKeyLayout,
    resolveShortcuts,
    rowsShortcuts,
    shortcutActions,
    ShortcutAction,
} from "../../state/ModeratorShortcuts";

const layoutOptions: IChoiceGroupOption[] = [
    { key: "numbers", text: "Numbers: 1-8 across both teams, in seat order" },
    { key: "rows", text: "A row of the keyboard for each team" },
];

/**
 * Options → Keyboard shortcuts: the moderator's own keys. Kept on this device (and with a signed-in Klaxon account),
 * like the font. Nothing changes until Save, and Save waits until no key is used twice.
 */
export const KeyboardShortcutsDialog = observer(function KeyboardShortcutsDialog(): JSX.Element {
    const appState: AppState = useAppState();
    const isVisible: boolean = appState.uiState.dialogState.visibleDialog === ModalVisibilityStatus.KeyboardShortcuts;
    const [draft, setDraft] = React.useState<IModeratorShortcuts>(() =>
        resolveShortcuts(appState.uiState.moderatorShortcuts)
    );

    // Each opening starts from what is saved
    React.useEffect(() => {
        if (isVisible) {
            setDraft(resolveShortcuts(appState.uiState.moderatorShortcuts));
        }
    }, [isVisible, appState]);

    const close = (): void => appState.uiState.dialogState.hideModalDialog();
    const conflicts: IShortcutConflict[] = findConflicts(draft);
    const save = (): void => {
        if (conflicts.length > 0) {
            return;
        }
        appState.uiState.setModeratorShortcuts(draft);
        close();
    };

    return (
        <ModalDialog
            title="Keyboard shortcuts"
            visibilityStatus={ModalVisibilityStatus.KeyboardShortcuts}
            minWidth="min(640px, 90vw)"
            maxWidth="90vw"
            onDismiss={close}
        >
            {isVisible && (
                <KeyboardShortcutsBody
                    draft={draft}
                    setDraft={setDraft}
                    conflicts={conflicts}
                    teamNames={appState.activeGame.teamNames}
                />
            )}
            <DialogFooter>
                <PrimaryButton text="Save" onClick={save} disabled={conflicts.length > 0} />
                <DefaultButton text="Cancel" onClick={close} />
            </DialogFooter>
        </ModalDialog>
    );
});

function KeyboardShortcutsBody(props: IKeyboardShortcutsBodyProps): JSX.Element {
    const { draft, setDraft, conflicts } = props;
    const conflicted: Set<string> = new Set(conflicts.map((conflict) => conflict.chord));

    const setAction = (action: ShortcutAction, chord: string): void =>
        setDraft({ ...draft, actions: { ...draft.actions, [action]: chord } });
    const setLayout = (layout: PlayerKeyLayout): void =>
        setDraft({
            ...draft,
            playerLayout: layout,
            teamKeys: layout === "rows" && draft.teamKeys.length === 0 ? rowsShortcuts.teamKeys : draft.teamKeys,
        });
    const setTeamKey = (teamIndex: number, seatIndex: number, code: string): void => {
        const teamKeys: string[][] = draft.teamKeys.map((row) => [...row]);
        while (teamKeys.length <= teamIndex) {
            teamKeys.push([]);
        }
        const row: string[] = teamKeys[teamIndex];
        while (row.length <= seatIndex) {
            row.push("");
        }
        row[seatIndex] = code;
        setDraft({ ...draft, teamKeys });
    };

    const teamCount: number = Math.max(2, draft.teamKeys.length, props.teamNames.length);

    return (
        <Stack tokens={{ childrenGap: 14 }}>
            <Stack horizontal wrap tokens={{ childrenGap: 8 }} verticalAlign="center">
                <Text>Start from:</Text>
                <DefaultButton text="Default" onClick={() => setDraft(resolveShortcuts(defaultShortcuts))} />
                <DefaultButton
                    text="Rows by team (1-4, Q-R, A-F)"
                    title="The first team on 1 2 3 4, the second on Q W E R. Errata moves to X, wrong-for-the-buzzed-in-player to V and reset buzzer to Z, since W, E and R are players now."
                    onClick={() => setDraft(resolveShortcuts(rowsShortcuts))}
                />
            </Stack>

            <section>
                <Text variant="mediumPlus" block styles={{ root: { fontWeight: 600, marginBottom: 6 } }}>
                    Player pad
                </Text>
                <ChoiceGroup
                    selectedKey={draft.playerLayout}
                    options={layoutOptions}
                    onChange={(_, option) => option && setLayout(option.key as PlayerKeyLayout)}
                />
                {draft.playerLayout === "rows" && (
                    <Stack tokens={{ childrenGap: 6 }} styles={{ root: { marginTop: 10 } }}>
                        {Array.from({ length: teamCount }, (_, teamIndex) => {
                            const row: string[] = draft.teamKeys[teamIndex] ?? [];
                            const seats: number = Math.min(maximumSeatsPerTeam, Math.max(4, row.length));
                            return (
                                <Stack
                                    key={teamIndex}
                                    horizontal
                                    wrap
                                    verticalAlign="center"
                                    tokens={{ childrenGap: 6 }}
                                >
                                    <Text
                                        styles={{
                                            root: {
                                                width: 120,
                                                overflow: "hidden",
                                                textOverflow: "ellipsis",
                                                whiteSpace: "nowrap",
                                            },
                                        }}
                                        title={props.teamNames[teamIndex]}
                                    >
                                        {props.teamNames[teamIndex] ?? `Team ${teamIndex + 1}`}
                                    </Text>
                                    {Array.from({ length: seats }, (_, seatIndex) => (
                                        <KeyCapture
                                            key={seatIndex}
                                            chord={row[seatIndex] ?? ""}
                                            allowShift={false}
                                            allowSpace={false}
                                            allowEmpty={true}
                                            conflicted={
                                                row[seatIndex] != undefined &&
                                                row[seatIndex] !== "" &&
                                                (conflicted.has(row[seatIndex]) ||
                                                    conflicted.has(`Shift+${row[seatIndex]}`))
                                            }
                                            ariaLabel={`Team ${teamIndex + 1}, player ${seatIndex + 1}`}
                                            onChange={(code) => setTeamKey(teamIndex, seatIndex, code)}
                                        />
                                    ))}
                                    {seats < maximumSeatsPerTeam && (
                                        <DefaultButton
                                            text="+"
                                            title="Another player"
                                            styles={{ root: { minWidth: 32, padding: 0 } }}
                                            onClick={() => setTeamKey(teamIndex, seats, "")}
                                        />
                                    )}
                                </Stack>
                            );
                        })}
                        <Text variant="small">
                            Players take their team&apos;s keys left to right, in the order they sit on the pad. A game
                            where everyone plays alone (a shootout) keeps the numbers.
                        </Text>
                    </Stack>
                )}
                <Text variant="small" block styles={{ root: { marginTop: 6 } }}>
                    A player&apos;s key marks them correct; Shift and the same key marks them wrong.
                </Text>
            </section>

            <section>
                <Text variant="mediumPlus" block styles={{ root: { fontWeight: 600, marginBottom: 6 } }}>
                    Reading
                </Text>
                <table style={{ borderCollapse: "collapse" }}>
                    <tbody>
                        {shortcutActions.map(({ action, label, description }) => (
                            <tr key={action}>
                                <td style={{ padding: "3px 12px 3px 0" }} title={description}>
                                    {label}
                                </td>
                                <td style={{ padding: "3px 0" }}>
                                    <KeyCapture
                                        chord={draft.actions[action]}
                                        allowShift={true}
                                        allowSpace={true}
                                        allowEmpty={false}
                                        conflicted={conflicted.has(draft.actions[action])}
                                        ariaLabel={label}
                                        onChange={(chord) => setAction(action, chord)}
                                    />
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <Text variant="small" block styles={{ root: { marginTop: 6 } }}>
                    Fixed: 1-5 score bonus parts, the arrows move the buzz point, Escape closes the pad.
                </Text>
            </section>

            {conflicts.length > 0 && (
                <MessageBar messageBarType={MessageBarType.warning} isMultiline={true}>
                    {conflicts.map((conflict) => (
                        <div key={conflict.chord}>
                            <strong>{keyLabel(conflict.chord)}</strong> is used for {conflict.uses.join(" and ")}.
                        </div>
                    ))}
                </MessageBar>
            )}
        </Stack>
    );
}

/**
 * A key: click it, then press the new key. Escape keeps the old one; Backspace or Delete clears it where a key is
 * optional.
 */
function KeyCapture(props: IKeyCaptureProps): JSX.Element {
    const [listening, setListening] = React.useState<boolean>(false);
    const theme = React.useContext(ThemeContext);

    const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>): void => {
        if (!listening) {
            return;
        }

        event.preventDefault();
        event.stopPropagation();
        const code: string = normalizeCode(event.code);
        if (
            code.startsWith("Shift") ||
            code.startsWith("Control") ||
            code.startsWith("Alt") ||
            code.startsWith("Meta")
        ) {
            // Waiting for the key that goes with it
            return;
        }

        if (code === "Escape") {
            setListening(false);
            return;
        }

        if ((code === "Backspace" || code === "Delete") && props.allowEmpty) {
            props.onChange("");
            setListening(false);
            return;
        }

        const chord: string | undefined = chordOf({
            code,
            shiftKey: props.allowShift && event.shiftKey,
            ctrlKey: event.ctrlKey,
            altKey: event.altKey,
            metaKey: event.metaKey,
        });
        if (chord == undefined || (!props.allowSpace && code === "Space")) {
            return;
        }

        props.onChange(chord);
        setListening(false);
    };

    const warning: string = theme ? theme.palette.red : "rgb(232, 17, 35)";
    return (
        <button
            type="button"
            aria-label={`${props.ariaLabel}: ${props.chord === "" ? "no key" : keyLabel(props.chord)}`}
            title={listening ? "Press a key (Escape keeps the old one)" : "Click, then press a key"}
            onClick={() => setListening(true)}
            onBlur={() => setListening(false)}
            onKeyDown={onKeyDown}
            style={{
                minWidth: 44,
                height: 30,
                padding: "0 8px",
                borderRadius: 6,
                cursor: "pointer",
                fontFamily: "inherit",
                fontSize: 13,
                fontWeight: 600,
                color: theme ? theme.palette.neutralPrimary : "black",
                background: listening
                    ? theme
                        ? theme.palette.themeLighter
                        : "#deecf9"
                    : theme
                    ? theme.palette.white
                    : "white",
                border: `1px solid ${props.conflicted ? warning : theme ? theme.palette.neutralTertiary : "gray"}`,
                boxShadow: props.conflicted ? `0 0 0 1px ${warning}` : undefined,
            }}
        >
            {listening ? "…" : props.chord === "" ? "—" : keyLabel(props.chord)}
        </button>
    );
}

interface IKeyboardShortcutsBodyProps {
    draft: IModeratorShortcuts;
    setDraft: (draft: IModeratorShortcuts) => void;
    conflicts: IShortcutConflict[];
    teamNames: string[];
}

interface IKeyCaptureProps {
    chord: string;
    allowShift: boolean;
    allowSpace: boolean;
    allowEmpty: boolean;
    conflicted: boolean;
    ariaLabel: string;
    onChange: (chord: string) => void;
}
