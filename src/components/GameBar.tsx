import * as React from "react";
import { observer } from "mobx-react-lite";
import {
    ContextualMenuItemType,
    IContextualMenuItem,
    IButtonProps,
    ICommandBarItemProps,
    CommandBar,
} from "@fluentui/react";

import * as BonusQuestionController from "./BonusQuestionController";
import * as ReorderTeamsDialogController from "./dialogs/ReorderTeamsDialogController";
import * as TossupQuestionController from "./TossupQuestionController";
import { GameState } from "../state/GameState";
import { AnswerBreakdownMode, UIState } from "../state/UIState";
import type { ProsodyMode } from "./Prosody";
import { Cycle } from "../state/Cycle";
import { Bonus, Tossup } from "../state/PacketState";
import { Player } from "../state/TeamState";
import { AppState } from "../state/AppState";
import { keyLabel, resolveShortcuts } from "../state/ModeratorShortcuts";
import { IBonusProtestEvent, ITossupAnswerEvent, ITossupProtestEvent } from "../state/Events";
import { useAppState } from "../contexts/StateContext";
import { StatusDisplayType } from "../state/StatusDisplayType";
import { ReaderFollower } from "../speech/ReaderFollower";
import { useTiebreakers } from "../contexts/TiebreakerContext";
import { HostNewGameContext } from "../contexts/HostNewGameContext";

const overflowProps: IButtonProps = { ariaLabel: "More" };

export const GameBar = observer(function GameBar(): JSX.Element {
    const items: ICommandBarItemProps[] = useGameMenuItems();
    return <CommandBar className="game-bar" items={items} overflowButtonProps={overflowProps} />;
});

/** Every menu of the game bar. The phone view lists the same ones in its game menu. For an observer component. */
export function useGameMenuItems(): ICommandBarItemProps[] {
    const appState: AppState = useAppState();
    const uiState: UIState = appState.uiState;
    const game: GameState = appState.activeGame;
    const tiebreakers = useTiebreakers();
    const { onNewGameRequested } = React.useContext(HostNewGameContext);
    const newGameHandler = React.useCallback(() => {
        // A host that starts games its own way takes it from here, including whatever it wants to do about a game
        // that hasn't been exported.
        if (onNewGameRequested != undefined) {
            onNewGameRequested();
            return;
        }

        if (appState.game.hasUpdates) {
            // Prompt the user
            uiState.dialogState.showYesNoCancelMessageDialog({
                title: "Export Game?",
                message:
                    "The game has changes that haven't been exported. Would you like to export the game before starting a new one?",
                onYes: () => {
                    // Open the export dialog, depending on if they have sheets. We should ideally abstract this logic
                    // to another method
                    if (appState.uiState.customExportOptions != undefined) {
                        appState.handleCustomExport(StatusDisplayType.MessageDialog, "NewGame");
                    } else if (appState.uiState.sheetsState.sheetId != undefined) {
                        exportToSheets(appState);
                    } else {
                        // Manual export
                        appState.uiState.dialogState.showExportToJsonDialog();
                    }
                },
                onNo: () => {
                    // User doesn't want any updates, so clear them
                    appState.game.markUpdateComplete();
                    uiState.createPendingNewGame();
                    uiState.dialogState.showNewGameDialog();
                },
            });
        } else {
            uiState.createPendingNewGame();
            uiState.dialogState.showNewGameDialog();
        }
    }, [appState, uiState, onNewGameRequested]);
    const importGameHandler = React.useCallback(() => {
        uiState.createPendingNewGame();
        uiState.dialogState.showImportGameDialog();
    }, [uiState]);
    const importFromQBJHandler = React.useCallback(() => {
        uiState.dialogState.showImportFromQBJDialog();
    }, [uiState]);

    const addPlayerHandler = React.useCallback(() => {
        uiState.dialogState.showAddPlayerDialog(game.teamNames[0]);
    }, [uiState, game]);

    const addQuestionsHandler = React.useCallback(() => {
        uiState.dialogState.showAddQuestionsDialog();
    }, [uiState]);

    const openHelpHandler = (): void => appState.uiState.dialogState.showHelpDialog();

    const reorderPlayersHandler = React.useCallback(() => {
        uiState.dialogState.showReorderPlayersDialog(game.players);
    }, [uiState, game]);

    const reorderTeamsHandler = React.useCallback(() => {
        // Swapping is the whole story with two teams; more need putting in order.
        if (game.teamNames.length > 2) {
            uiState.dialogState.showReorderTeamsDialog(game.teamNames);
            return;
        }
        uiState.dialogState.showOKCancelMessageDialog({
            title: "Reorder teams",
            message: "Swap the order of teams?",
            onOK: () => ReorderTeamsDialogController.submit(appState),
        });
    }, [appState, uiState, game]);

    const renameTeamHandler = React.useCallback(() => {
        if (game.players.length === 0) {
            return;
        }

        uiState.dialogState.showRenameTeamDialog(game.players[0].teamName);
    }, [uiState, game]);

    const items: ICommandBarItemProps[] = appState.uiState.hideNewGame
        ? []
        : uiState.hostSettings.hostManagesGames
        ? [
              {
                  key: "newGame",
                  text: uiState.hostSettings.nextGameLabel ?? "Next game",
                  iconProps: { iconName: "Add" },
                  onClick: newGameHandler,
              },
          ]
        : [
            {
                key: "newGame",
                text: "New game",
                iconProps: { iconName: "Add" },
                split: true,
                subMenuProps: {
                    items: [
                        {
                            key: "newGameSubMenuItem",
                            text: "New game...",
                            iconProps: { iconName: "Add" },
                            onClick: newGameHandler,
                        },
                        {
                            key: "importQBJ",
                            text: "Import from QBJ...",
                            iconProps: { iconName: "Download" },
                            onClick: importFromQBJHandler,
                        },
                        {
                            key: "importGame",
                            text: "Import raw game...",
                            iconProps: { iconName: "Download" },
                            onClick: importGameHandler,
                        },
                    ],
                },
                onClick: newGameHandler,
            },
        ];

    const optionsSubMenuItems: ICommandBarItemProps[] = getOptionsSubMenuItems(appState);
    if (optionsSubMenuItems.length > 0) {
        items.push({
            key: "options",
            text: "Options",
            subMenuProps: {
                items: optionsSubMenuItems,
            },
        });
    }

    const viewSubMenuItems: ICommandBarItemProps[] = getViewSubMenuItems(appState);
    items.push({
        key: "view",
        text: "View",
        subMenuProps: {
            items: viewSubMenuItems,
        },
    });

    // TODO: Look into memoizing; React.useMemo with just props doesn't seem to recognize when the cycle changes.
    const actionSubMenuItems: ICommandBarItemProps[] = getActionSubMenuItems(
        appState,
        addPlayerHandler,
        reorderPlayersHandler,
        reorderTeamsHandler,
        renameTeamHandler,
        addQuestionsHandler,
        tiebreakers ? () => void tiebreakers.subInIfNeeded() : undefined
    );
    items.push({
        key: "actions",
        text: "Actions",
        subMenuProps: {
            items: actionSubMenuItems,
        },
    });

    // In TMS-managed mode, only show a button for exporting a backup, gated behind a confirmation dialog.
    // Otherwise show the custom export button (if given) or the standard export submenu.
    if (uiState.hostSettings.hostSavesGames != undefined) {
        // The host's own save (its Next game) is the only way out of a game.
    } else if (uiState.hostSettings.promptBeforeExport) {
        items.push({
            key: "exportBackup",
            text: "Export Backup",
            disabled: appState.game.cycles.length === 0,
            onClick: () => {
                uiState.dialogState.showOKCancelMessageDialog({
                    title: "Export Backup",
                    message: `This function is intended for downloading a backup file for an emergency migration to MODAQ outside of ${uiState.hostSettings.productName ?? "the host application"}. Are you sure you want to proceed?`,
                    onOK: () => uiState.dialogState.showExportToJsonDialog(),
                    okLabel: "Yes, Export Backup",
                });
            },
        });
    } else if (appState.uiState.customExportOptions == undefined) {
        const exportSubMenuItems: ICommandBarItemProps[] = getExportSubMenuItems(appState);
        items.push({
            key: "export",
            text: "Export",
            subMenuProps: {
                items: exportSubMenuItems,
            },
        });
    } else {
        // This should be a split button, with custom as the default item
        const handleCustomExport: () => void = () => {
            appState.handleCustomExport(StatusDisplayType.MessageDialog, "Menu");
        };

        items.push({
            key: "export",
            text: appState.uiState.customExportOptions.label,
            disabled: appState.game.cycles.length === 0,
            split: true,
            onClick: handleCustomExport,
            subMenuProps: {
                items: [
                    {
                        key: "exportSubMenuItem",
                        text: appState.uiState.customExportOptions.label,
                        disabled: appState.game.cycles.length === 0,
                        onClick: handleCustomExport,
                    },
                    {
                        key: "downloadJson",
                        text: "Backup to JSON...",
                        disabled: appState.game.cycles.length === 0,
                        onClick: () => {
                            appState.uiState.dialogState.showExportToJsonDialog();
                        },
                    },
                ],
            },
        });
    }

    items.push({
        key: "help",
        text: "MODAQ Help...",
        onClick: openHelpHandler,
    });

    return items;
}

async function exportToSheets(appState: AppState): Promise<void> {
    appState.uiState.createPendingSheet();
    return;
}

function getActionSubMenuItems(
    appState: AppState,
    addPlayerHandler: () => void,
    reorderPlayersHandler: () => void,
    reorderTeamsHandler: () => void,
    renameTeamHandler: () => void,
    addQuestionsHandler: () => void,
    onTossupThrownOut?: () => void
): ICommandBarItemProps[] {
    const items: ICommandBarItemProps[] = [];
    const uiState: UIState = appState.uiState;
    const game: GameState = appState.activeGame;

    const playerManagementSection: ICommandBarItemProps = getPlayerManagementSubMenuItems(
        appState,
        game,
        uiState,
        addPlayerHandler,
        reorderPlayersHandler,
        reorderTeamsHandler,
        renameTeamHandler
    );
    items.push(playerManagementSection);

    const protestsSection: ICommandBarItemProps = getProtestSubMenuItems(appState, game, uiState);
    items.push(protestsSection);

    const cycleIndex: number = uiState.cycleIndex;
    items.push({
        key: "scoringSection",
        itemType: ContextualMenuItemType.Section,
        sectionProps: {
            bottomDivider: true,
            title: "Scoring",
            items: [
                {
                    key: "fixPoints",
                    text: "Fix points...",
                    onClick: () => uiState.dialogState.showFixPointsDialog(cycleIndex),
                    disabled: (game.cycles[cycleIndex]?.orderedBuzzes.length ?? 0) === 0,
                },
            ],
        },
    });

    const removeQuestionSection: ICommandBarItemProps = {
        key: "removeQuestionSection",
        itemType: ContextualMenuItemType.Section,
        sectionProps: {
            bottomDivider: true,
            title: "Remove Question",
            items: [
                {
                    key: "removeTossup",
                    text: "Throw out tossup",
                    onClick: () =>
                        TossupQuestionController.throwOutTossup(
                            appState,
                            appState.activeGame.cycles[appState.uiState.cycleIndex],
                            appState.activeGame.getTossupIndex(appState.uiState.cycleIndex) + 1,
                            onTossupThrownOut
                        ),
                    disabled: appState.activeGame.cycles.length === 0,
                },
                {
                    key: "removeBonus",
                    text: "Throw out bonus",
                    onClick: () =>
                        BonusQuestionController.throwOutBonus(
                            appState,
                            appState.activeGame.cycles[appState.uiState.cycleIndex],
                            appState.activeGame.getBonusIndex(appState.uiState.cycleIndex)
                        ),
                    disabled: appState.activeGame.cycles.length === 0,
                },
            ],
        },
    };
    items.push(removeQuestionSection);

    const packetSection: ICommandBarItemProps = {
        key: "packetSection",
        itemType: ContextualMenuItemType.Section,
        sectionProps: {
            bottomDivider: true,
            title: "Packet",
            items: [
                {
                    key: "addMoreQuestions",
                    text: "Add questions...",
                    onClick: addQuestionsHandler,
                    disabled: appState.activeGame.cycles.length === 0,
                },
            ],
        },
    };
    items.push(packetSection);

    return items;
}

function getExportSubMenuItems(appState: AppState): ICommandBarItemProps[] {
    const items: ICommandBarItemProps[] = [];
    const disabled: boolean = appState.game.cycles.length === 0;

    items.push({
        key: "exportSheets",
        text: "Export to Sheets...",
        onClick: () => {
            exportToSheets(appState);
        },
        disabled: disabled || appState.uiState.sheetsState.clientId == undefined,
    });

    items.push({
        key: "downloadJson",
        text: "Export to JSON...",
        disabled,
        onClick: () => {
            appState.uiState.dialogState.showExportToJsonDialog();
        },
    });

    return items;
}

// Experimental, and only where the host offers it. Under Options, or under View when the host manages the format
// and Options is hidden.
function getRoundScorecardMenuItems(appState: AppState): ICommandBarItemProps[] {
    if (!appState.uiState.hostSettings.offerRoundScorecard) {
        return [];
    }

    return [
        {
            key: "roundScorecard",
            text: "Moderator scorecard (experimental)",
            title:
                "Time this round on this screen -- gaps between questions, time given to answer, and with the microphone, reading pace -- and show it to you afterwards. Only you see it.",
            canCheck: true,
            checked: appState.uiState.roundScorecard,
            onClick: () => appState.uiState.toggleRoundScorecard(),
        },
    ];
}

function getOptionsSubMenuItems(appState: AppState): ICommandBarItemProps[] {
    const items: ICommandBarItemProps[] = [];

    // Changing the game format isn't applicable when the host sets the format (TMS, a Klaxon tournament); every
    // other option stays where it always is, so the menu reads the same in every game.
    if (appState.uiState.hostSettings.disableChangeFormat !== true) {
        items.push({
            key: "changeFormat",
            text: "Change Format...",
            onClick: () => {
                appState.uiState.dialogState.showCustomizeGameFormatDialog(appState.game.gameFormat);
            },
        });
    }

    items.push(
        {
            key: "font",
            text: "Font...",
            onClick: () => {
                appState.uiState.showFontDialog();
            },
        },
        {
            key: "keyboardShortcuts",
            text: "Keyboard shortcuts...",
            title: "Change the keys for buzzing, the player pad, errata and moving between questions",
            onClick: () => {
                appState.uiState.dialogState.showKeyboardShortcutsDialog();
            },
        },
        {
            // How buzzes get recorded, so it sits with the keys rather than under View
            key: "useBuzzMenu",
            text: "Use buzz menu instead of player pad",
            title: "Record buzzes with the dropdown menu on the word instead of the floating player pad",
            canCheck: true,
            checked: appState.uiState.useBuzzMenu,
            onClick: () => appState.uiState.toggleUseBuzzMenu(),
        },
        {
            key: "trackReader",
            text: "Follow reading with microphone",
            title: "Listen to the microphone and move the buzz point to where the reader is in the tossup",
            canCheck: true,
            checked: appState.uiState.trackReaderWithMicrophone,
            onClick: () => {
                if (!appState.uiState.trackReaderWithMicrophone && !ReaderFollower.isSupported()) {
                    appState.uiState.dialogState.showOKMessageDialog({
                        title: "Microphone Tracking Unavailable",
                        message:
                            "Neither speech recognition nor microphone capture is supported in this browser. Try a recent version of Chrome, Edge, or Firefox.",
                    });
                    return;
                }

                appState.uiState.setTrackReaderWithMicrophone(!appState.uiState.trackReaderWithMicrophone);
            },
        },
        {
            key: "showReaderPosition",
            text: "Show reader position while reading",
            title: "In microphone mode, highlight where the reader is as they read. Otherwise it's only shown when you press Space.",
            canCheck: true,
            checked: appState.uiState.showReaderPositionWhileReading,
            disabled: !appState.uiState.trackReaderWithMicrophone,
            onClick: () => appState.uiState.toggleShowReaderPositionWhileReading(),
        },
        {
            key: "instantReaderHighlight",
            text: "Move highlight instantly (no delay)",
            title: "When showing the reader position while reading, move it immediately instead of waiting for a pause",
            canCheck: true,
            checked: appState.uiState.instantReaderHighlight,
            disabled:
                !appState.uiState.trackReaderWithMicrophone || !appState.uiState.showReaderPositionWhileReading,
            onClick: () => appState.uiState.toggleInstantReaderHighlight(),
        },
        ...(ReaderFollower.mayOfferFasterModel()
            ? [
                  {
                      key: "installSpeechModel",
                      text: "Download on-device speech model (lower latency)",
                      title: "Recognize speech on this computer instead of an online service, which responds faster",
                      onClick: () => {
                          void ReaderFollower.installFasterModel().then((result) => {
                              if (result === "installed") {
                                  appState.uiState.restartReaderFollower();
                              }

                              appState.uiState.dialogState.showOKMessageDialog({
                                  title: "On-device Speech Model",
                                  message:
                                      result === "installed"
                                          ? "The on-device speech model is installed and will be used for microphone tracking. The debug info shows \"Listening (on-device)\" when it's in use."
                                          : result === "unsupported"
                                          ? "This browser doesn't offer an on-device speech model, so microphone tracking uses its online speech service. Chrome 139 or later offers one on some platforms."
                                          : "The browser couldn't install an on-device speech model for this language. Microphone tracking will keep using the online speech service.",
                              });
                          });
                      },
                  },
              ]
            : []),
        {
            key: "buzzPointOffset",
            text: "Buzz point offset (Space)",
            title: "When you press Space, offset the buzz point this many words from where the reader is detected",
            disabled: !appState.uiState.trackReaderWithMicrophone,
            subMenuProps: {
                items: [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((offset) => ({
                    key: `buzzPointOffset_${offset}`,
                    text: offset === 0 ? "No offset" : `${offset > 0 ? "+" : ""}${offset} words`,
                    canCheck: true,
                    checked: appState.uiState.buzzPointWordOffset === offset,
                    onClick: () => appState.uiState.setBuzzPointWordOffset(offset),
                })),
            },
        },
        {
            key: "trackReaderDebug",
            text: "Microphone debug info",
            title: "Show diagnostics for microphone tracking under the tossup",
            canCheck: true,
            checked: appState.uiState.showReaderFollowerDebug,
            disabled: !appState.uiState.trackReaderWithMicrophone,
            onClick: () => appState.uiState.toggleReaderFollowerDebug(),
        }
    );

    items.push(...getRoundScorecardMenuItems(appState));

    return items;
}

// The View menu: reading options grouped into submenus, so the top level stays short. Choices that only mean
// something with another setting (guide size with guides above words) sit next to it, greyed until it's on.
function getViewSubMenuItems(appState: AppState): ICommandBarItemProps[] {
    const uiState: UIState = appState.uiState;
    const divider = (key: string): IContextualMenuItem => ({ key, itemType: ContextualMenuItemType.Divider });
    const header = (key: string, text: string): IContextualMenuItem => ({
        key,
        text,
        itemType: ContextualMenuItemType.Header,
    });

    const oneAtATime: boolean = uiState.oneQuestionAtATime;
    const tossupAndBonusItems: IContextualMenuItem[] = [
        {
            key: "tossupAndBonusTogether",
            text: "Tossup and bonus together",
            title: "Show the tossup with its bonus below it",
            canCheck: true,
            checked: !oneAtATime,
            onClick: () => {
                if (oneAtATime) {
                    uiState.toggleOneQuestionAtATime();
                }
            },
        },
        {
            key: "oneQuestionAtATime",
            text: "One question at a time",
            title: "Show only the tossup, then only its bonus if the tossup was converted. Previous and Next follow that reading order.",
            canCheck: true,
            checked: oneAtATime,
            onClick: () => {
                if (!oneAtATime) {
                    uiState.toggleOneQuestionAtATime();
                }
            },
        },
        divider("tossupAndBonusDivider"),
        {
            key: "showBonusAlways",
            text: "Always show bonus",
            title: "Show the bonus even when the tossup went dead",
            canCheck: true,
            checked: !uiState.hideBonusOnDeadTossup,
            // One question at a time already decides when the bonus is on screen
            disabled: oneAtATime,
            onClick: () => uiState.toggleHideBonusOnDeadTossup(),
        },
        {
            key: "scrollToBonusOnCorrect",
            text: "Scroll to the bonus after a correct buzz",
            title: "When a tossup is marked correct, scroll the bonus to the top of the screen",
            canCheck: true,
            checked: uiState.scrollToBonusOnCorrect,
            // One question at a time shows the bonus on its own, after Next
            disabled: oneAtATime,
            onClick: () => uiState.toggleScrollToBonusOnCorrect(),
        },
    ];

    const above: boolean = uiState.pronunciationGuidesAbove;
    const pronunciationItems: IContextualMenuItem[] = [
        {
            key: "showPronunciationAnchors",
            text: "Color the words a guide covers",
            title: "Color the words a pronunciation guide is coming for maroon. Turn this off to read those words like any other word.",
            canCheck: true,
            checked: !uiState.hidePronunciationAnchors,
            onClick: () => uiState.togglePronunciationAnchors(),
        },
        {
            key: "repeatPronunciationGuides",
            text: "Repeat guides on every mention",
            title: "When a question gives a pronunciation guide once, show it wherever the question says that word or name again, like the parts of a bonus whose lead-in has the guide.",
            canCheck: true,
            checked: uiState.repeatPronunciationGuides,
            onClick: () => uiState.toggleRepeatPronunciationGuides(),
        },
        divider("pronunciationDivider1"),
        header("pronunciationPlacementHeader", "Show guides"),
        {
            key: "pronunciationGuidesAfter",
            text: "After the words",
            canCheck: true,
            checked: !above,
            onClick: () => {
                if (above) {
                    uiState.togglePronunciationGuidesAbove();
                }
            },
        },
        {
            key: "pronunciationGuidesAbove",
            text: "Above the words",
            title: "Draw each tossup pronunciation guide small above the word(s) it covers, instead of after them. Uses the packet's anchors when it has them; otherwise the guide covers as many words before it as it has.",
            canCheck: true,
            checked: above,
            onClick: () => {
                if (!above) {
                    uiState.togglePronunciationGuidesAbove();
                }
            },
        },
        divider("pronunciationDivider2"),
        header("pronunciationSizeHeader", "Size above words"),
        ...[0.75, 0.9, 1, 1.2].map(
            (size): IContextualMenuItem => ({
                key: `pronunciationGuideAboveSize_${size}`,
                text: `${Math.round(size * 100)}%` + (size === 0.75 ? " (default)" : ""),
                title: "How big the guides above words are, compared to the question text",
                canCheck: true,
                checked: uiState.pronunciationGuideAboveSize === size,
                disabled: !above,
                onClick: () => uiState.setPronunciationGuideAboveSize(size),
            })
        ),
        divider("pronunciationDivider3"),
        {
            key: "pronunciationGuidesIpa",
            text: "Above words in IPA (experimental)",
            title: "Show the guides above words in the International Phonetic Alphabet, converted from the packet's respelling (MON-dree-ahn becomes ˈmɒn.driː.ɑːn). Hover a guide to see it as written. Guides that aren't plain respellings stay as written.",
            canCheck: true,
            checked: uiState.pronunciationGuidesIpa,
            disabled: !above,
            onClick: () => uiState.togglePronunciationGuidesIpa(),
        },
    ];

    // Clue lines is one choice of three here; underneath it's still two settings (on, and split long sentences),
    // so "Off" leaves the split preference where it was for next time.
    const setClueLines = (on: boolean, split: boolean): void => {
        if (uiState.clueLines !== on) {
            uiState.toggleClueLines();
        }
        if (on && uiState.clueLinesSplitSentences !== split) {
            uiState.toggleClueLinesSplitSentences();
        }
    };
    const experimentalItems: IContextualMenuItem[] = [
        header("clueLinesHeader", "Clue lines"),
        {
            key: "clueLinesOff",
            text: "Off",
            canCheck: true,
            checked: !uiState.clueLines,
            onClick: () => setClueLines(false, uiState.clueLinesSplitSentences),
        },
        {
            key: "clueLines",
            text: "One clue per line",
            title: "Start every clue of a tossup on its own line, with a hanging indent",
            canCheck: true,
            checked: uiState.clueLines && !uiState.clueLinesSplitSentences,
            onClick: () => setClueLines(true, false),
        },
        {
            key: "clueLinesSplitSentences",
            text: "One clue per line, long sentences split",
            title: "Also start a new line inside a sentence where a new clue or clause begins, such as after a semicolon or before \", which\". Decided by a small model that runs on this device; both lines keep at least six words.",
            canCheck: true,
            checked: uiState.clueLines && uiState.clueLinesSplitSentences,
            onClick: () => setClueLines(true, true),
        },
        divider("experimentalDivider"),
        header("prosodyHeader", "Prosody (how to say it)"),
        ...[
            { mode: "off", text: "Off" },
            { mode: "subtle", text: "Subtle" },
            { mode: "expressive", text: "Expressive" },
        ].map(
            (option): IContextualMenuItem => ({
                key: `prosody_${option.mode}`,
                text: option.text,
                title:
                    "Draw tossup words the way they're said, after the Kermit typeface: wider = slower (names, guided words, numbers, the end of a phrase), heavier = the words most likely to trip you up (names, foreign and technical words, numbers), higher or lower = pitch (up before a comma, down at the end of a sentence), with more room where to pause. The font stays the same.",
                canCheck: true,
                checked: uiState.prosody === option.mode,
                onClick: () => uiState.setProsody(option.mode as ProsodyMode),
            })
        ),
        {
            key: "prosodyColor",
            text: "Color",
            title: "Color the heavy words (the ones that could trip you up) teal",
            canCheck: true,
            checked: uiState.prosodyColor,
            disabled: uiState.prosody === "off",
            onClick: () => uiState.toggleProsodyColor(),
        },
        {
            key: "prosodyPitch",
            text: "Raise and lower words (pitch)",
            title: "Lift words before a comma and drop them at a full stop. Turn off to keep every word on the line.",
            canCheck: true,
            checked: uiState.prosodyPitch,
            disabled: uiState.prosody === "off",
            onClick: () => uiState.toggleProsodyPitch(),
        },
        {
            key: "prosodyFont",
            text: "Variable font (Roboto Flex)",
            title: "Draw slower words wider and louder words heavier with a font built for it, instead of spacing the letters and outlining them",
            canCheck: true,
            checked: uiState.prosodyFont,
            disabled: uiState.prosody === "off",
            onClick: () => uiState.toggleProsodyFont(),
        },
        divider("prosodyDivider"),
        header("focusHeader", "Focus mode"),
        {
            key: "focusMode",
            text: "Full-screen question",
            secondaryText: keyLabel(resolveShortcuts(uiState.moderatorShortcuts).actions.focusMode),
            title: "Show only the question, large. A buzz still comes up over it; the same key, Escape or Exit brings the rest of the page back.",
            canCheck: true,
            checked: uiState.focusMode,
            onClick: () => uiState.setFocusMode(!uiState.focusMode),
        },
        divider("focusDivider"),
        header("answerBreakdownHeader", "Answer line breakdown"),
        ...[
            { mode: "off", text: "Off" },
            { mode: "collapsed", text: "Behind an arrow (click ▸ to open)" },
            { mode: "expanded", text: "Always open" },
        ].map(
            (option): IContextualMenuItem => ({
                key: `answerBreakdown_${option.mode}`,
                text: option.text,
                title: "Show each answer line as a list: the answer, then what to accept, prompt on and reject, one per line",
                canCheck: true,
                checked: uiState.answerBreakdown === option.mode,
                onClick: () => uiState.setAnswerBreakdown(option.mode as AnswerBreakdownMode),
            })
        ),
    ];

    // Set once per screen, so they live a level down
    const layoutItems: IContextualMenuItem[] = [
        {
            key: "showClock",
            text: "Clock",
            canCheck: true,
            checked: !uiState.isClockHidden,
            onClick: () => uiState.toggleClockVisibility(),
        },
        {
            key: "showEventLog",
            text: "Event Log",
            canCheck: true,
            checked: !uiState.isEventLogHidden,
            onClick: () => uiState.toggleEventLogVisibility(),
        },
        {
            key: "showPacketName",
            text: "Packet Name",
            canCheck: true,
            checked: !uiState.isPacketNameHidden,
            onClick: () => uiState.togglePacketNameVisibility(),
        },
    ];
    if (uiState.customExportOptions?.customExportInterval != undefined) {
        layoutItems.push({
            key: "showExportStatus",
            text: "Export Status",
            canCheck: true,
            checked: !uiState.isCustomExportStatusHidden,
            onClick: () => uiState.toggleCustomExportStatusVisibility(),
        });
    }
    layoutItems.push(
        divider("layoutDivider"),
        {
            key: "showVerticalScore",
            text: "Vertical Score",
            canCheck: true,
            checked: uiState.isScoreVertical,
            onClick: () => uiState.toggleScoreVerticality(),
        },
        {
            key: "highlightBonus",
            text: "Highlight Bonus",
            title: "Highlight the background of answered bonuses",
            canCheck: true,
            checked: !uiState.noBonusHighlight,
            onClick: () => uiState.toggleBonusHighlight(),
        }
    );

    return [
        { key: "tossupAndBonus", text: "Tossup and bonus", subMenuProps: { items: tossupAndBonusItems } },
        { key: "pronunciationGuides", text: "Pronunciation guides", subMenuProps: { items: pronunciationItems } },
        {
            key: "experimentalViewOptions",
            text: "Experimental View Options",
            subMenuProps: { items: experimentalItems },
        },
        divider("viewDivider1"),
        { key: "layout", text: "Layout", subMenuProps: { items: layoutItems } },
        {
            key: "darkMode",
            text: "Dark Mode",
            canCheck: true,
            checked: uiState.useDarkMode,
            onClick: () => uiState.toggleDarkMode(),
        },
        {
            key: "phoneView",
            text: "Phone view",
            title: "The question alone, laid out for a phone: tap a word, pick the player, rule. Comes up by itself on a small screen.",
            canCheck: true,
            checked: uiState.phoneView,
            onClick: () => uiState.setPhoneViewChoice(uiState.phoneView ? "off" : "on"),
        },
        divider("viewDivider2"),
        {
            key: "scoresheet",
            text: "Scoresheet...",
            disabled: appState.activeGame.cycles.length === 0,
            onClick: () => {
                uiState.dialogState.showScoresheetDialog();
            },
        },
    ];
}

function getPlayerManagementSubMenuItems(
    appState: AppState,
    game: GameState,
    uiState: UIState,
    addPlayerHandler: () => void,
    reorderPlayersHandler: () => void,
    reorderTeamsHandler: () => void,
    renameTeamHandler: () => void
): ICommandBarItemProps {
    const teamNames: string[] = game.teamNames;
    const playerActionsMenus: ICommandBarItemProps[] = [];
    for (const teamName of teamNames) {
        const players: Player[] = game.getPlayers(teamName);
        const activePlayers: Set<Player> = game.getActivePlayers(teamName, uiState.cycleIndex);
        const subs: Player[] = players.filter((player) => !activePlayers.has(player));

        const activePlayerMenuItems: ICommandBarItemProps[] = [];
        for (const player of players) {
            const subMenuItems: ICommandBarItemProps[] = subs.map((p) => {
                const subItemData: ISubMenuItemData = {
                    appState,
                    activePlayer: player,
                    player: p,
                };
                return {
                    key: `sub_${teamName}_${p.name}`,
                    text: p.name,
                    data: subItemData,
                    onClick: onSwapPlayerClick,
                };
            });

            const subMenuSectionItem: ICommandBarItemProps = {
                key: `subs_${teamName}`,
                itemType: ContextualMenuItemType.Section,
                sectionProps: {
                    bottomDivider: true,
                    title: "Substitute",
                    items: subMenuItems,
                },
            };

            const changeActivityItemData: ISubMenuItemData = {
                appState,
                activePlayer: player,
            };

            // For active players, remove. For inactive players, join
            const isActivePlayer: boolean = activePlayers.has(player);
            let changeActivityItem: ICommandBarItemProps;
            const sinceItem: ICommandBarItemProps | undefined = isActivePlayer
                ? getPlayingSinceItem(appState, player)
                : undefined;
            if (isActivePlayer) {
                changeActivityItem = {
                    key: `leave_${teamName}_${player.name}`,
                    text: "Leave",
                    data: changeActivityItemData,
                    onClick: onPlayerLeaveClick,
                    // TODO: should this be styled in a different color?
                };
            } else {
                changeActivityItem = getEnterItem(appState, player) ?? {
                    key: `enter_${teamName}_${player.name}`,
                    text: "Enter",
                    data: changeActivityItemData,
                    onClick: onPlayerEnterClick,
                    // TODO: should this be styled in a different color?
                };
            }

            const renameItem: ICommandBarItemProps = {
                key: `rename_${teamName}_${player.name}`,
                text: "Rename",
                data: changeActivityItemData,
                onClick: onRenamePlayerClick,
                // TODO: should this be styled in a different color?
            };

            // Renaming players isn't applicable in TMS-managed mode, where players are managed in TMS.
            const items: ICommandBarItemProps[] = uiState.hostSettings.restrictRosterChanges
                ? isActivePlayer
                    ? [subMenuSectionItem, changeActivityItem]
                    : [changeActivityItem]
                : isActivePlayer
                    ? [subMenuSectionItem, changeActivityItem, renameItem]
                    : [changeActivityItem, renameItem];
            if (sinceItem != undefined) {
                items.push(sinceItem);
            }

            activePlayerMenuItems.push({
                key: `active_${teamName}_${player.name}`,
                text: player.name,
                subMenuProps: {
                    items,
                },
            });
        }

        playerActionsMenus.push({
            key: `active_${teamName}`,
            itemType: ContextualMenuItemType.Section,
            sectionProps: {
                bottomDivider: true,
                title: teamName,
                items: activePlayerMenuItems,
            },
        });
    }

    // TODO: This should be under a section for player management (add player, subs)
    const playerActionsItem: ICommandBarItemProps = {
        key: "player",
        text: "Player",
        subMenuProps: {
            items: playerActionsMenus,
        },
        disabled: playerActionsMenus.length === 0,
        // This needs its own submenu, with all the starters, then all the possible subs
        // We should disable this if there are no subs available
    };

    // Couple possible approaches
    // - Submenu for Add Player, where it's Add New Player and then all the subs
    // - Add all players to the sub/remove submenu, but the subs action item is just "join"/"rename"
    //     - You can get some weird behavior with joins/subs in the same event. May need to disable it if they have an
    //       existing action (sub vs join)
    //     - Should there be a color code for active players?

    const gameMenuItemsDisabled: boolean = appState.activeGame.cycles.length === 0;

    const addPlayerItem: ICommandBarItemProps = {
        key: "addNewPlayer",
        text: "Add player...",
        onClick: addPlayerHandler,
        disabled: gameMenuItemsDisabled,
    };

    const reorderPlayersItem: ICommandBarItemProps = {
        key: "reorderPlayers",
        text: "Reorder players...",
        onClick: reorderPlayersHandler,
        disabled: gameMenuItemsDisabled,
    };

    const reorderTeamsItem: ICommandBarItemProps = {
        key: "reorderTeams",
        text: "Reorder teams...",
        onClick: reorderTeamsHandler,
        disabled: gameMenuItemsDisabled,
    };

    const renameTeamItem: ICommandBarItemProps = {
        key: "renameTeam",
        text: "Rename team...",
        onClick: renameTeamHandler,
        disabled: gameMenuItemsDisabled,
    };

    // When every competitor is their own team there are no teams to rename or
    // reorder, and no one to reorder within one; renaming a competitor is the
    // player's own Rename, under "Player". Add Player and Rename Team aren't
    // applicable in TMS-managed mode, where rosters/teams are managed in TMS.
    const items: ICommandBarItemProps[] = game.isIndividualGame
        ? uiState.hostSettings.restrictRosterChanges
            ? [playerActionsItem]
            : [playerActionsItem, addPlayerItem]
        : uiState.hostSettings.restrictRosterChanges
        ? [playerActionsItem, reorderPlayersItem, reorderTeamsItem]
        : [playerActionsItem, addPlayerItem, reorderPlayersItem, reorderTeamsItem, renameTeamItem];

    return {
        key: "teamManagement",
        itemType: ContextualMenuItemType.Section,
        sectionProps: {
            bottomDivider: true,
            title: "Team Management",
            items,
        },
    };
}

function getProtestSubMenuItems(appState: AppState, game: GameState, uiState: UIState): ICommandBarItemProps {
    const cycle: Cycle | undefined =
        uiState.cycleIndex < game.cycles.length ? game.cycles[uiState.cycleIndex] : undefined;

    let protestTossupItems: ICommandBarItemProps | undefined = undefined;
    let protestBonusItem: ICommandBarItemProps | undefined = undefined;

    if (cycle?.orderedBuzzes != undefined) {
        const tossupIndex: number = game.getTossupIndex(uiState.cycleIndex);
        if (tossupIndex !== -1) {
            const tossupProtestSubMenuItems: ICommandBarItemProps[] = [];
            for (const buzz of cycle.orderedBuzzes) {
                const { name, teamName } = buzz.marker.player;
                const tossupProtestItemData: ITossupProtestMenuItemData = {
                    appState,
                    buzz,
                };

                const tossupProtestExists: boolean =
                    cycle.tossupProtests != undefined &&
                    cycle.tossupProtests.findIndex((protest) => protest.teamName === teamName) >= 0;

                const protestSubMenuItem: ICommandBarItemProps = {
                    key: `protest${teamName}_${name}`,
                    text: `${name} (${teamName})`,
                    canCheck: true,
                    checked: tossupProtestExists,
                    data: tossupProtestItemData,
                    onClick: onProtestTossupClick,
                };

                const tossupProtestSection: ICommandBarItemProps = {
                    key: `protestSection${teamName}_${name}`,
                    itemType: ContextualMenuItemType.Section,
                    sectionProps: {
                        bottomDivider: true,
                        title: teamName,
                        items: [protestSubMenuItem],
                    },
                };

                tossupProtestSubMenuItems.push(tossupProtestSection);
            }

            protestTossupItems = {
                key: "protestTossup",
                text: "Protest tossup...",
                subMenuProps: {
                    items: tossupProtestSubMenuItems,
                },
                disabled: tossupProtestSubMenuItems.length === 0,
            };
        }
    }

    if (cycle?.bonusAnswer != undefined) {
        const bonusIndex: number = game.getBonusIndex(uiState.cycleIndex);
        if (bonusIndex !== -1) {
            const bonus: Bonus = game.packet.bonuses[bonusIndex];
            const protestableParts: number[] = cycle.getProtestableBonusPartIndexes(bonus.parts.length);
            if (bonus && bonus.parts.length > 0) {
                const bonusProtestSubMenuItems: ICommandBarItemProps[] = [];
                for (let i = 0; i < bonus.parts.length; i++) {
                    // This is potentially quadratic, but bonus parts should be few in number
                    const bonusProtestExists = !protestableParts.includes(i);

                    const protestBonusPartHandler = () => {
                        // Somehow a bonus disappeared or the bonus answer did when handled. It should never happen
                        if (bonus == undefined || cycle.bonusAnswer == undefined) {
                            throw new Error(
                                `Impossible to add bonus protest for bonus question ${bonusIndex}, part ${i + 1}`
                            );
                        }

                        if (bonusProtestExists) {
                            appState.uiState.showRemoveBonusProtestDialog(cycle, i);
                            return;
                        }

                        uiState.setPendingBonusProtest(cycle.bonusAnswer.receivingTeamName, bonusIndex, i);
                    };

                    const bonusProtestItem: ICommandBarItemProps = {
                        key: `protestBonusPart_${i}`,
                        text: `${i + 1}`,
                        canCheck: true,
                        checked: bonusProtestExists,
                        data: {
                            appState,
                            bonus: bonus,
                            partIndex: i,
                        },
                        onClick: protestBonusPartHandler,
                    };
                    bonusProtestSubMenuItems.push(bonusProtestItem);
                }

                const bonusProtestSection: ICommandBarItemProps = {
                    key: "bonusProtestSection",
                    itemType: ContextualMenuItemType.Section,
                    sectionProps: {
                        bottomDivider: true,
                        title: "Parts",
                        items: bonusProtestSubMenuItems,
                    },
                };

                protestBonusItem = {
                    key: "protestBonus",
                    text: "Protest bonus...",
                    subMenuProps: {
                        items: [bonusProtestSection],
                    },
                };
            }
        }
    }

    const copyProtestInfoSubItems: ICommandBarItemProps[] = [];
    if (cycle?.tossupProtests != undefined) {
        for (const protest of cycle.tossupProtests) {
            copyProtestInfoSubItems.push({
                key: `copyTossupProtest_${protest.teamName}`,
                text: `${protest.teamName}'s buzz`,
                onClick: () => {
                    const protestInfo: string = buildCopyTossupProtestInfoText(appState, cycle, protest);
                    copyProtestInfo(uiState, protestInfo);
                },
            });
        }
    }

    if (cycle?.bonusProtests != undefined) {
        for (const protest of cycle.bonusProtests) {
            copyProtestInfoSubItems.push({
                key: `copyBonusProtest_${protest.teamName}_${protest.partIndex}`,
                text: `Bonus part ${protest.partIndex + 1}`,
                onClick: () => {
                    const protestInfo: string = buildCopyBonusProtestInfoText(appState, cycle, protest);
                    copyProtestInfo(uiState, protestInfo);
                },
            });
        }
    }

    const copyProtestInfoItem: ICommandBarItemProps = {
        key: "copyProtestInfo",
        text: "Copy protest info",
        subMenuProps: {
            items: copyProtestInfoSubItems,
        },
        disabled: copyProtestInfoSubItems.length === 0,
    };

    if (protestTossupItems == undefined) {
        protestTossupItems = {
            key: "protestTossup",
            text: "Protest tossup...",
            disabled: true,
        };
    }

    if (protestBonusItem == undefined) {
        protestBonusItem = {
            key: "protestBonus",
            text: "Protest bonus...",
            disabled: true,
        };
    }

    return {
        key: "protestSection",
        itemType: ContextualMenuItemType.Section,
        sectionProps: {
            bottomDivider: true,
            title: "Protests",
            items: [protestTossupItems, protestBonusItem, copyProtestInfoItem],
        },
    };
}

// The tossups a player can be said to have come in at: 1 through the one on screen, but not after a tossup they
// buzzed on (that buzz would belong to nobody).
function entryChoices(appState: AppState, player: Player): number[] {
    const game = appState.activeGame;
    const last: number = Math.min(appState.uiState.cycleIndex, game.cycles.length - 1);
    const firstBuzz: number | undefined = game.getFirstBuzzCycle(player);
    const choices: number[] = [];
    for (let i = 0; i <= last && (firstBuzz == undefined || i <= firstBuzz); i++) {
        choices.push(i);
    }

    return choices;
}

// Enter, for someone not in the game: from this tossup, as before, or from the start — which is what it usually
// is, when a player who was there all along was left out of the lineup.
function getEnterItem(appState: AppState, player: Player): ICommandBarItemProps | undefined {
    const game = appState.activeGame;
    const current: number = appState.uiState.cycleIndex;
    if (current >= game.cycles.length || hasSubstitutionHistory(appState, player)) {
        return undefined;
    }

    const enter = (cycleIndex: number): void => {
        game.enterPlayerFrom(player.name, player.teamName, cycleIndex);
    };
    const choices: number[] = entryChoices(appState, player);
    const items: ICommandBarItemProps[] = [
        {
            key: `enterStart_${player.teamName}_${player.name}`,
            text: "From tossup 1 (the whole game)",
            onClick: () => enter(0),
        },
    ];
    const earlier: ICommandBarItemProps[] = choices
        .filter((i) => i > 0 && i < current)
        .map((i) => ({ key: `enterAt_${player.teamName}_${player.name}_${i}`, text: `Tossup ${i + 1}`, onClick: () => enter(i) }));
    if (earlier.length > 0) {
        items.push({
            key: `enterEarlier_${player.teamName}_${player.name}`,
            text: "From an earlier tossup",
            subMenuProps: { items: earlier },
        });
    }
    if (current > 0) {
        items.push({
            key: `enterNow_${player.teamName}_${player.name}`,
            text: `From this tossup (${current + 1})`,
            onClick: () => enter(current),
        });
    }

    return {
        key: `enter_${player.teamName}_${player.name}`,
        text: "Enter",
        subMenuProps: { items },
    };
}

// For someone in the game with a simple history (started, or came in once): change when that was
function getPlayingSinceItem(appState: AppState, player: Player): ICommandBarItemProps | undefined {
    const game = appState.activeGame;
    const since: number | undefined = game.getEntryCycle(player);
    if (since == undefined) {
        return undefined;
    }

    const items: ICommandBarItemProps[] = entryChoices(appState, player).map((i) => ({
        key: `since_${player.teamName}_${player.name}_${i}`,
        text: i === 0 ? "Tossup 1 (the whole game)" : `Tossup ${i + 1}`,
        canCheck: true,
        checked: i === since,
        onClick: () => {
            game.enterPlayerFrom(player.name, player.teamName, i);
        },
    }));

    return {
        key: `since_${player.teamName}_${player.name}`,
        text: `In the game since tossup ${since + 1}`,
        subMenuProps: { items },
    };
}

function hasSubstitutionHistory(appState: AppState, player: Player): boolean {
    return appState.activeGame.cycles.some(
        (cycle) =>
            (cycle.subs ?? []).some((e) => playersEqual(e.inPlayer, player) || playersEqual(e.outPlayer, player)) ||
            (cycle.playerLeaves ?? []).some((e) => playersEqual(e.outPlayer, player))
    );
}

function playersEqual(a: { name: string; teamName: string }, b: { name: string; teamName: string }): boolean {
    return a.name === b.name && a.teamName === b.teamName;
}

function onPlayerEnterClick(
    ev?: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>,
    item?: IContextualMenuItem
): void {
    if (item == undefined) {
        return;
    } else if (!isSubMenuItemData(item.data)) {
        return;
    }

    const appState: AppState = item.data.appState;
    appState.activeGame.addInactivePlayer(item.data.activePlayer, appState.uiState.cycleIndex);
}

function onProtestTossupClick(
    ev?: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>,
    item?: IContextualMenuItem
): void {
    if (item == undefined) {
        return;
    } else if (!isTossupProtestMenuItemData(item.data)) {
        return;
    }

    const { activeGame: game, uiState } = item.data.appState;

    const cycle: Cycle = game.cycles[uiState.cycleIndex];
    if (cycle?.orderedBuzzes == undefined) {
        return;
    }

    const teamName: string = item.data.buzz.marker.player.teamName;

    // If this item is checked, then clear the protest
    if (item.checked === true) {
        uiState.showRemoveTossupProtestDialog(cycle, teamName);
        return;
    }

    const tossupIndex: number = game.getTossupIndex(uiState.cycleIndex);
    const tossup: Tossup | undefined = game.packet.tossups[tossupIndex];
    if (tossup == undefined) {
        // Something is wrong... the tossup is undefined, but this handler can be accessed?
        throw new Error(`Impossible to add tossup protest for tossup question ${tossupIndex}`);
    }

    uiState.setPendingTossupProtest(teamName, tossupIndex, item.data.buzz.marker.position);
}

function buildCopyTossupProtestInfoText(appState: AppState, cycle: Cycle, protest: ITossupProtestEvent): string {
    const game: GameState = appState.activeGame;
    const uiState: UIState = appState.uiState;
    const packetName: string = uiState.packetFilename != undefined ? `"${uiState.packetFilename}"` : "";

    const tossup: Tossup = game.packet.tossups[protest.questionIndex];
    return `* Packet ${packetName}
* **Cycle**: #${uiState.cycleIndex + 1}
* **Tossup**: #${protest.questionIndex + 1}
* **Metadata**: ${tossup.metadata}
* **Packet Answerline**: ${tossup.answer}
* **Player Answer**: ${protest.givenAnswer}
* **Buzzpoint**: Word #${protest.position} (${tossup
            .getWords(game.gameFormat)
            .filter((w) => w.canBuzzOn)
        [protest.position].word.map((w) => w.text)
            .join(" ")})
* **Moderator Judgment**: ${cycle.correctBuzz == undefined || cycle.correctBuzz.marker.player.teamName !== protest.teamName
            ? "Incorrect"
            : "Correct"
        }
* **Justification**: ${protest.reason}`;
}

function buildCopyBonusProtestInfoText(appState: AppState, cycle: Cycle, protest: IBonusProtestEvent): string {
    const game: GameState = appState.activeGame;
    const uiState: UIState = appState.uiState;
    const packetName: string = uiState.packetFilename != undefined ? `"${uiState.packetFilename}"` : "";
    const bonus: Bonus = game.packet.bonuses[protest.questionIndex];

    return `* Packet ${packetName}
* **Cycle**: #${uiState.cycleIndex + 1}
* **Bonus**: #${protest.questionIndex + 1}, Part #${protest.partIndex + 1}
* **Metadata**: ${bonus.metadata}
* **Packet Answerline**: ${bonus.parts[protest.partIndex].answer}
* **Player Answer**: ${protest.givenAnswer}
* **Moderator Judgment**: ${cycle.bonusAnswer === undefined || cycle.bonusAnswer.parts[protest.partIndex].points <= 0
            ? "Incorrect"
            : "Correct"
        }
* **Justification**: ${protest.reason}`;
}

function copyProtestInfo(uiState: UIState, protestInfo: string): void {
    try {
        navigator.clipboard
            .writeText(protestInfo)
            .then(() => onCopyProtestInfoSuccess(uiState))
            .catch(() => onCopyProtestInfoFailure(uiState));
    } catch {
        onCopyProtestInfoFailure(uiState);
    }
}

function onCopyProtestInfoSuccess(uiState: UIState): void {
    uiState.dialogState.showOKMessageDialog({
        title: "Copied",
        message: "Protest info has been copied to clipboard.",
    });
}

function onCopyProtestInfoFailure(uiState: UIState): void {
    uiState.dialogState.showOKMessageDialog({
        title: "Error",
        message: "Unable to copy protest info to clipboard. Please allow MODAQ access to the clipboard.",
    });
}

function onPlayerLeaveClick(
    ev?: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>,
    item?: IContextualMenuItem
): void {
    if (item == undefined) {
        return;
    } else if (!isSubMenuItemData(item.data)) {
        return;
    }

    const appState: AppState = item.data.appState;

    appState.uiState.dialogState.showOKCancelMessageDialog({
        title: "Let Player Leave",
        message: `Are you sure you want to let the player "${item.data.activePlayer.name}" from team "${
            item.data.activePlayer.teamName
        }" leave the game before question #${appState.uiState.cycleIndex + 1}?`,
        onOK: () => appState.activeGame.cycles[appState.uiState.cycleIndex].addPlayerLeaves(item.data.activePlayer),
    });
}

function onRenamePlayerClick(
    ev?: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>,
    item?: IContextualMenuItem
): void {
    if (item == undefined) {
        return;
    } else if (!isSubMenuItemData(item.data)) {
        return;
    }

    const appState: AppState = item.data.appState;
    appState.uiState.dialogState.showRenamePlayerDialog(item.data.activePlayer);
}

function onSwapPlayerClick(
    ev?: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>,
    item?: IContextualMenuItem
): void {
    if (item == undefined) {
        return;
    } else if (!isSubMenuItemData(item.data) || item.data.player == undefined) {
        return;
    }

    const { uiState, activeGame: game } = item.data.appState;
    const cycleIndex: number = uiState.cycleIndex;
    const halftimeIndex: number = Math.floor(game.gameFormat.regulationTossupCount / 2);

    // If a substitution doesn't happen in the beginning, after halftime, or during OT, ask the reader if a substitution
    // was intended. Otherwise just do the substitution as normal
    if (cycleIndex === 0 || cycleIndex === halftimeIndex || cycleIndex >= game.gameFormat.regulationTossupCount) {
        game.cycles[uiState.cycleIndex].addSwapSubstitution(item.data.player, item.data.activePlayer);
        return;
    }

    const additionalHint: string =
        Math.abs(cycleIndex - halftimeIndex) <= 1
            ? ` If you want to substitute a player at halftime, do it on question ${Math.floor(halftimeIndex + 1)}.`
            : "";
    item.data.appState.uiState.dialogState.showOKCancelMessageDialog({
        title: "Substitute Player",
        message:
            `You are substituting players outside of a normal time (beginning of the game, after halftime, overtime). Are you sure you want to substitute before question #${cycleIndex + 1
            }?` + additionalHint,
        onOK: () => game.cycles[uiState.cycleIndex].addSwapSubstitution(item.data.player, item.data.activePlayer),
    });
}

function isSubMenuItemData(data: ISubMenuItemData | undefined): data is ISubMenuItemData {
    return data?.appState !== undefined && data.activePlayer !== undefined;
}

function isTossupProtestMenuItemData(data: ITossupProtestMenuItemData | undefined): data is ITossupProtestMenuItemData {
    return data?.appState !== undefined && data.buzz !== undefined;
}

interface ISubMenuItemData {
    appState: AppState;
    activePlayer: Player;
    player?: Player;
}

interface ITossupProtestMenuItemData {
    appState: AppState;
    buzz: ITossupAnswerEvent;
}
