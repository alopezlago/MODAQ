// Contextual Menu with this state
// Always show menu with Team Names as section headers, and players underneath
// When we have more information in the cycles and the starting lineup, we can filter the menu to whoever is current
// -If there are no wrong buzzes on this word:
// ---> always show Correct | Wrong for the menu items
// - If there is one wrong buzz on this word:
// ---> show Correct | Wrong on that buzzer, and Correct | Wrong (first buzz) | Wrong (second buzz) for others
// https://developer.microsoft.com/en-us/fluentui#/controls/web/contextualmenu

import * as React from "react";
import { observer } from "mobx-react-lite";
import { ContextualMenu, ContextualMenuItemType, IContextualMenuItem } from "@fluentui/react/lib/ContextualMenu";

import * as GameFormats from "../state/GameFormats";
import * as PlayerUtils from "../state/PlayerUtils";
import * as TossupQuestionController from "./TossupQuestionController";
import { Player } from "../state/TeamState";
import { Cycle } from "../state/Cycle";
import { Tossup } from "../state/PacketState";
import { IBuzzMarker } from "../state/IBuzzMarker";
import { AppState } from "../state/AppState";
import { IContextualMenuStyles, IStyle, Theme, ThemeContext } from "@fluentui/react";

// Team names come from registration files and can be long enough to stretch the menu across the question. The menu
// only has to be wide enough to pick a player, so cap it and crop the names that don't fit.
const maxBuzzMenuWidth = 400;

const croppedItemText: IStyle = {
    selectors: {
        // The text sits in a flex row, which won't shrink below its content unless the items can
        ".ms-ContextualMenu-linkContent": { minWidth: 0 },
        ".ms-ContextualMenu-itemText": {
            display: "block",
            minWidth: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
        },
    },
};

const buzzMenuStyles: Partial<IContextualMenuStyles> = {
    container: { maxWidth: maxBuzzMenuWidth },
    root: { maxWidth: maxBuzzMenuWidth },
    // The team name section headers are what get long, but a long player name shouldn't stretch it either
    header: croppedItemText,
    list: croppedItemText,
    subComponentStyles: {
        // The menu lives in a callout, which is what actually sizes itself to the widest item
        callout: {
            root: { maxWidth: maxBuzzMenuWidth },
            calloutMain: { maxWidth: maxBuzzMenuWidth },
        },
        menuItem: {},
    },
};

export const BuzzMenu = observer(function BuzzMenu(props: IBuzzMenuProps) {
    const onHideBuzzMenu: () => void = React.useCallback(() => onBuzzMenuDismissed(props), [props]);

    const teamNames: string[] = props.appState.activeGame.teamNames;

    // Dereference the observables we render in the component body. mobx's observer only tracks reads made
    // directly during this function; reads inside the ThemeContext.Consumer callback below happen during the
    // Consumer's render and aren't tracked, so the menu wouldn't update (e.g. when a player is selected with a
    // number key) if we read them there.
    const visible: boolean = props.appState.uiState.buzzMenuState.visible;
    const selectedPlayerIndex: number | undefined = props.appState.uiState.buzzMenuState.selectedPlayerIndex;
    // Same reason: the menu now stays open while the reader judges a queue, so it has to follow the host's buzzer
    // passing from one player to the next. Read inside the Consumer, these never re-rendered and the section went on
    // naming whoever buzzed first.
    const buzzedIn = props.appState.uiState.buzzedInPlayer;
    const hostBuzzer = props.appState.uiState.hostBuzzer;
    const hostQueueCount: number = hostBuzzer?.queueCount ?? 0;
    const onWithdraw: (() => void) | undefined = hostBuzzer?.onWithdraw;
    // The buzzes on this tossup, so a player who has already had it is marked wherever they appear. Read here for
    // the same tracking reason; correctBuzz/wrongBuzzes change as the reader judges.
    const cycleCorrectBuzz = props.cycle.correctBuzz;
    const cycleWrongBuzzes = props.cycle.wrongBuzzes;
    const entryCycle: number = props.appState.uiState.buzzMenuState.entryCycle;
    // Joining the game changes who is listed where
    const gamePlayers: number = props.appState.activeGame.players.length;

    return (
        <ThemeContext.Consumer>
            {(theme) => {
                const menuItems: IContextualMenuItem[] = [];
                // Referenced so the observer tracks them (see the dereference above); the values themselves are
                // read through props.cycle where they are used.
                void cycleCorrectBuzz;
                void cycleWrongBuzzes;
                void entryCycle;
                void gamePlayers;

                // The host's buzzer knows who is answering: offer them first, so the reader doesn't hunt through
                // the roster for a name they already have. The regular per-team listing is untouched below, and
                // the number-key shortcuts still belong to it.
                const waiting: number = Math.max(0, hostQueueCount - 1);
                // Whoever has the buzzer can always be given it. If they aren't in MODAQ's lineup (benched at the
                // start, joined the room late, or not on the roster at all), picking them puts them in the game.
                const buzzedInTeam: string | undefined =
                    buzzedIn != undefined ? matchTeamName(teamNames, buzzedIn.teamName) : undefined;
                if (buzzedIn != undefined && buzzedInTeam != undefined) {
                    const game = props.appState.activeGame;
                    const known: Player | undefined = game.findPlayer(buzzedIn.name, buzzedInTeam);
                    const player: Player | undefined =
                        known != undefined && game.getActivePlayers(buzzedInTeam, props.appState.uiState.cycleIndex).has(known)
                            ? known
                            : undefined;
                    {
                        const items: IContextualMenuItem[] = [
                            player != undefined
                                ? buildPlayerMenuItem(
                                      props,
                                      theme,
                                      player,
                                      buzzedInTeam,
                                      -1,
                                      undefined,
                                      "BuzzedIn_",
                                      /* emphasize */ true
                                  )
                                : buildOutOfGameMenuItem(
                                      props,
                                      theme,
                                      known?.name ?? buzzedIn.name.trim(),
                                      buzzedInTeam,
                                      entryCycle,
                                      "BuzzedIn_",
                                      /* emphasize */ true
                                  ),
                        ];

                        // A withdrawn buzz is not a wrong answer: nothing is scored and the game keeps no record
                        // of it. All it does is pass the buzzer to whoever is next, which is a thing the reader
                        // needs at the moment they are looking at this menu — not in another panel.
                        if (onWithdraw != undefined) {
                            items.push({
                                key: "BuzzedIn_Withdraw",
                                text: waiting > 0 ? "Withdrew — next buzzer →" : "Withdrew — clear the buzzer",
                                title:
                                    "They took the buzz back. Nothing is scored, and the buzzer goes to the next " +
                                    "player in the queue.",
                                data: { props, player: player ?? new Player(buzzedIn.name, buzzedInTeam, false) },
                                onClick: onWithdrawClicked,
                            });
                        }

                        menuItems.push({
                            key: "BuzzedIn_Section",
                            itemType: ContextualMenuItemType.Section,
                            sectionProps: {
                                bottomDivider: true,
                                title:
                                    `▶ Buzzed in: ${buzzedIn.name}` +
                                    (waiting > 0 ? ` (${waiting} more waiting)` : ""),
                                items,
                            },
                        });
                    }
                }

                // Number the players across both teams so number keys can pick them while the menu is open
                let playerOffset = 0;
                for (const teamName of teamNames) {
                    const subMenuItems: IContextualMenuItem[] = getPlayerMenuItems(
                        props,
                        theme,
                        teamName,
                        playerOffset,
                        selectedPlayerIndex
                    );
                    playerOffset += subMenuItems.length;
                    subMenuItems.push(...getBenchMenuItems(props, theme, teamName, entryCycle));
                    menuItems.push({
                        key: `${teamName}_${menuItems.length}_Section`,
                        itemType: ContextualMenuItemType.Section,
                        sectionProps: {
                            bottomDivider: true,
                            title: teamName,
                            items: subMenuItems,
                        },
                    });
                }

                return (
                    <ContextualMenu
                        hidden={!visible}
                        target={props.target}
                        items={menuItems}
                        onDismiss={onHideBuzzMenu}
                        shouldFocusOnMount={true}
                        shouldUpdateWhenHidden={true}
                        styles={buzzMenuStyles}
                        calloutProps={{
                            preventDismissOnEvent: (ev) => scrollLeftWordInPlace(ev, props.target as React.MutableRefObject<HTMLElement | null>),
                        }}
                    />
                );
            }}
        </ThemeContext.Consumer>
    );
});

// Fluent closes a menu on ANY scroll in the window, wherever it happens. A host page with a live chat beside the
// reader scrolls that chat to its newest line every time somebody says something or an answer comes in — and each one
// closed the menu the reader had just opened on a word to say who buzzed. A scroll only matters to this menu if it
// moved the word it is pinned to, i.e. if the thing that scrolled contains that word (the page, or the question pane).
function scrollLeftWordInPlace(ev: { type: string; target: EventTarget | null }, target: React.MutableRefObject<HTMLElement | null>): boolean {
    if (ev.type !== "scroll") {
        return false;
    }
    const word: HTMLElement | null = target.current;
    const scrolled: EventTarget | null = ev.target;
    if (word == null || !(scrolled instanceof Element) || scrolled === document.documentElement) {
        return false;
    }
    return !scrolled.contains(word);
}

// What this player has already done on THIS tossup, wherever in it they did it. The Correct/Wrong ticks below only
// describe the word the menu is open on, so a player who negged forty words ago looked untouched at the next buzz —
// which is exactly when a reader is about to hand them the floor again.
function earlierBuzz(props: IBuzzMenuProps, player: Player): string | undefined {
    const correct = props.cycle.correctBuzz;
    if (correct != undefined && PlayerUtils.playersEqual(correct.marker.player, player)) {
        return correct.marker.position === props.wordIndex ? undefined : `✓ word ${correct.marker.position + 1}`;
    }

    const wrong = (props.cycle.wrongBuzzes ?? []).find(
        (buzz) => PlayerUtils.playersEqual(buzz.marker.player, player) && buzz.marker.position !== props.wordIndex
    );
    return wrong != undefined ? `✗ word ${wrong.marker.position + 1}` : undefined;
}

function getPlayerMenuItems(
    props: IBuzzMenuProps,
    theme: Theme | undefined,
    teamName: string,
    playerOffset: number,
    selectedPlayerIndex: number | undefined
): IContextualMenuItem[] {
    // TODO: Need to support Wrong (1st buzz) and Wrong (2nd buzz)
    // TODO: Add some highlighting/indicator on the player to show that they have a buzz in a different word

    const players: Set<Player> = props.appState.activeGame.getActivePlayers(teamName, props.appState.uiState.cycleIndex);
    const menuItems: IContextualMenuItem[] = [];

    let index = 0;
    for (const player of players.values()) {
        menuItems.push(buildPlayerMenuItem(props, theme, player, teamName, playerOffset + index, selectedPlayerIndex));
        index++;
    }

    return menuItems;
}

// Everyone on the team who isn't in the game at this tossup. They are listed (unnumbered, so the number keys still
// mean the lineup) because a reader can't always tell who should be in the game, and giving one of them the buzz is
// how they get put in.
function getBenchMenuItems(
    props: IBuzzMenuProps,
    theme: Theme | undefined,
    teamName: string,
    entryCycle: number
): IContextualMenuItem[] {
    const game = props.appState.activeGame;
    const active: Set<Player> = game.getActivePlayers(teamName, props.appState.uiState.cycleIndex);
    return game
        .getPlayers(teamName)
        .filter((p) => !active.has(p) && p.name.trim() !== "")
        .map((p) => buildOutOfGameMenuItem(props, theme, p.name, teamName, entryCycle, "Bench_"));
}

function matchTeamName(teamNames: string[], teamName: string): string | undefined {
    const norm = (s: string): string => s.trim().replace(/\s+/g, " ").toLowerCase();
    return teamNames.find((t) => t === teamName) ?? teamNames.find((t) => norm(t) === norm(teamName));
}

// A player who isn't in the game at this tossup. Correct / Wrong put them in first, from the tossup chosen under
// "In the game since" (tossup 1 unless the reader picks another), so their buzz has someone to belong to and their
// tossups heard are right.
function buildOutOfGameMenuItem(
    props: IBuzzMenuProps,
    theme: Theme | undefined,
    name: string,
    teamName: string,
    entryCycle: number,
    keyPrefix: string,
    emphasize = false
): IContextualMenuItem {
    const topLevelKey = `${keyPrefix}Out_${teamName}_${name}`;
    const current: number = props.appState.uiState.cycleIndex;
    const since: number = Math.min(entryCycle, current);
    const data: IOutOfGameItemData = { props, name, teamName };

    const sinceItem = (cycleIndex: number, text: string): IContextualMenuItem => ({
        key: `${topLevelKey}_since_${cycleIndex}`,
        text,
        canCheck: true,
        checked: since === cycleIndex,
        data: { props, cycleIndex },
        onClick: onEntryCycleClicked,
    });

    const sinceItems: IContextualMenuItem[] = [sinceItem(0, "Tossup 1 (the whole game)")];
    if (current > 1) {
        const earlier: IContextualMenuItem[] = [];
        for (let i = 1; i < current; i++) {
            earlier.push(sinceItem(i, `Tossup ${i + 1}`));
        }
        sinceItems.push({
            key: `${topLevelKey}_since_earlier`,
            text: since > 0 && since < current ? `Tossup ${since + 1}` : "An earlier tossup",
            canCheck: true,
            checked: since > 0 && since < current,
            subMenuProps: { items: earlier },
        });
    }
    if (current > 0) {
        sinceItems.push(sinceItem(current, `This tossup (${current + 1})`));
    }

    const sinceText: string = since === 0 ? "tossup 1" : `tossup ${since + 1}`;
    const subMenuItems: IContextualMenuItem[] = [
        {
            key: `${topLevelKey}_correct`,
            text: "Correct ✓",
            secondaryText: `in from ${sinceText}`,
            data,
            onClick: onOutOfGameCorrectClicked,
        },
        {
            key: `${topLevelKey}_wrong`,
            text: "Wrong ✗",
            secondaryText: `in from ${sinceText}`,
            data,
            onClick: onOutOfGameWrongClicked,
        },
        {
            key: `${topLevelKey}_since`,
            itemType: ContextualMenuItemType.Section,
            sectionProps: {
                topDivider: true,
                title: `${name} has been in the game since`,
                items: sinceItems,
            },
        },
    ];

    return {
        key: topLevelKey,
        text: name,
        secondaryText: emphasize ? "buzzed in · not in game" : "not in game",
        title:
            `${name} isn't in the game at this tossup. Giving them the buzz puts them in from ${sinceText}` +
            (since === 0 ? ", as if they had started." : "."),
        style: {
            background: emphasize ? (theme ? theme.palette.themeLight : "rgb(192, 192, 192)") : undefined,
            fontWeight: emphasize ? 700 : undefined,
            fontStyle: emphasize ? undefined : "italic",
        },
        subMenuProps: { items: subMenuItems },
    };
}

// One player's entry (with its Correct / Wrong / Protest submenu). `globalIndex` is the player's position across both
// teams, used for the number-key shortcut and the element id; pass -1 for an extra listing (the buzzed-in shortcut at
// the top of the menu) so it is neither numbered nor a duplicate id.
function buildPlayerMenuItem(
    props: IBuzzMenuProps,
    theme: Theme | undefined,
    player: Player,
    teamName: string,
    globalIndex: number,
    selectedPlayerIndex: number | undefined,
    keyPrefix = "",
    emphasize = false
): IContextualMenuItem {
    const numbered = globalIndex >= 0;
    {
        const index = numbered ? globalIndex : 0;
        const topLevelKey = `${keyPrefix}Team_${teamName}_Player_${index}`;
        const isCorrectChecked: boolean =
            props.cycle.correctBuzz != undefined &&
            PlayerUtils.playersEqual(props.cycle.correctBuzz.marker.player, player) &&
            props.cycle.correctBuzz.marker.position === props.wordIndex;
        const isWrongChecked: boolean =
            props.cycle.wrongBuzzes != undefined &&
            props.cycle.wrongBuzzes.findIndex(
                (buzz) =>
                    PlayerUtils.playersEqual(buzz.marker.player, player) && buzz.marker.position === props.wordIndex
            ) >= 0;
        const isProtestChecked: boolean =
            (isCorrectChecked || isWrongChecked) &&
            props.cycle.tossupProtests != undefined &&
            props.cycle.tossupProtests.findIndex((protest) => protest.teamName === player.teamName) >= 0;

        const buzzMenuItemData: IBuzzMenuItemData = { props, player };

        const subMenuItems: IContextualMenuItem[] = [
            {
                key: `${topLevelKey}_correct`,
                text: "Correct ✓",
                // Shown right-aligned; documents the C shortcut for the number-key-selected player
                secondaryText: "C",
                data: buzzMenuItemData,
                canCheck: true,
                checked: isCorrectChecked,
                onClick: onCorrectClicked,
            },
            {
                key: `${topLevelKey}_wrong`,
                text: "Wrong ✗",
                // Shown right-aligned; documents the W shortcut for the number-key-selected player
                secondaryText: "W",
                data: buzzMenuItemData,
                canCheck: true,
                checked: isWrongChecked,
                onClick: onWrongClicked,
            },
            {
                key: `${topLevelKey}_Divider`,
                itemType: ContextualMenuItemType.Divider,
            },
            {
                key: `${topLevelKey}_protest`,
                text: "Protest",
                data: buzzMenuItemData,
                disabled: !(isWrongChecked || isCorrectChecked),
                canCheck: true,
                checked: isProtestChecked,
                onClick: onProtestClicked,
            },
        ];

        // TODO: See if we can improve the style, since the background doesn't change on hover. We can look into
        // tagging this with a class name and using react-jss, or using a style on the parent component (much harder to
        // do without folding this back into the render method)
        // The first nine players across both teams can be picked with number keys; show the number, and
        // highlight the player picked that way (C marks them correct, W marks them wrong)
        const isKeyboardSelected: boolean = numbered && selectedPlayerIndex === globalIndex;
        const alreadyBuzzed: string | undefined = earlierBuzz(props, player);

        return {
            key: topLevelKey,
            id: numbered ? TossupQuestionController.getBuzzMenuPlayerElementId(globalIndex) : undefined,
            text: numbered && globalIndex < 9 ? `${globalIndex + 1}. ${player.name}` : player.name,
            // Right-aligned, so the name still reads straight down the menu: the player who has the buzzer, or one
            // who has already answered this tossup and cannot have it again.
            secondaryText: emphasize ? "buzzed in" : alreadyBuzzed,
            title: alreadyBuzzed != undefined ? `${player.name} already buzzed on this tossup (${alreadyBuzzed})` : undefined,
            style: {
                // + "20" makes the background translucent by 32/255 ~15%
                background: emphasize
                    ? theme
                        ? theme.palette.themeLight
                        : "rgb(192, 192, 192)"
                    : isKeyboardSelected
                    ? theme
                        ? theme.palette.themeLight
                        : "rgb(192, 192, 192)"
                    : isCorrectChecked
                    ? theme
                        ? theme.palette.teal + "20"
                        : "rgb(0, 128, 128)"
                    : isWrongChecked || alreadyBuzzed != undefined
                    ? theme
                        ? theme.palette.red + "20"
                        : "rgb(128, 0, 0)"
                    : undefined,
                fontWeight: emphasize ? 700 : undefined,
            },
            subMenuProps: {
                items: subMenuItems,
            },
        };
    }
}

function onBuzzMenuDismissed(props: IBuzzMenuProps): void {
    props.appState.uiState.hideBuzzMenu();

    if (props.appState.uiState.buzzMenuState.clearSelectedWordOnClose) {
        props.appState.uiState.setSelectedWordIndex(-1);
    } else {
        const selectedWord = (props.target as React.MutableRefObject<HTMLElement | null>)?.current;
        selectedWord?.focus();
    }
}

function onCorrectClicked(
    ev?: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>,
    item?: IContextualMenuItem
) {
    if (item?.data == undefined || !isBuzzMenuItemData(item.data)) {
        // We need access to the player and props
        return;
    }

    const { props, player } = { ...item.data };

    if (item.checked) {
        props.cycle.removeCorrectBuzz();
    } else if (item?.checked === false) {
        recordCorrectBuzz(props, player);
    }
}

function recordCorrectBuzz(props: IBuzzMenuProps, player: Player): void {
    {
        // Don't include a bonus index if there should be no bonus for this correct buzz
        // TODO: This is an example of logic that should be moved out of the view layer
        const bonusIndex: number | undefined =
            GameFormats.hasBonuses(props.appState.activeGame.gameFormat) &&
            (props.appState.activeGame.gameFormat.overtimeIncludesBonuses ||
                props.appState.uiState.cycleIndex < props.appState.activeGame.gameFormat.regulationTossupCount)
                ? props.bonusIndex
                : undefined;

        // If we don't know the number of parts, assume it's 3, which is standard
        const partsCount: number | undefined =
            bonusIndex != undefined && props.appState.activeGame.packet.bonuses[bonusIndex] != undefined
                ? props.appState.activeGame.packet.bonuses[bonusIndex].parts.length
                : 3;

        props.cycle.addCorrectBuzz(
            {
                player,
                position: props.wordIndex,
                points: props.tossup.getPointsAtPosition(props.appState.activeGame.gameFormat, props.wordIndex),
            },
            props.tossupNumber - 1,
            props.appState.activeGame.gameFormat,
            bonusIndex,
            partsCount
        );
    }
}

function onOutOfGameCorrectClicked(
    ev?: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>,
    item?: IContextualMenuItem
) {
    const data = item?.data as IOutOfGameItemData | undefined;
    if (data?.props == undefined) {
        return;
    }

    recordCorrectBuzz(data.props, enterOutOfGamePlayer(data));
}

function onOutOfGameWrongClicked(
    ev?: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>,
    item?: IContextualMenuItem
) {
    const data = item?.data as IOutOfGameItemData | undefined;
    if (data?.props == undefined) {
        return;
    }

    recordWrongBuzz(data.props, enterOutOfGamePlayer(data), ev);
}

function enterOutOfGamePlayer(data: IOutOfGameItemData): Player {
    const { props, name, teamName } = data;
    const uiState = props.appState.uiState;
    const since: number = Math.min(uiState.buzzMenuState.entryCycle, uiState.cycleIndex);
    return props.appState.activeGame.enterPlayerFrom(name, teamName, since);
}

// Choosing when they came in doesn't give anyone the buzz, so the menu stays open for Correct / Wrong
function onEntryCycleClicked(
    ev?: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>,
    item?: IContextualMenuItem
) {
    const data = item?.data as { props: IBuzzMenuProps; cycleIndex: number } | undefined;
    if (data?.props == undefined) {
        return;
    }

    ev?.preventDefault();
    data.props.appState.uiState.setBuzzMenuEntryCycle(data.cycleIndex);
}

function onWrongClicked(
    ev?: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>,
    item?: IContextualMenuItem
) {
    if (item?.data == undefined || !isBuzzMenuItemData(item.data)) {
        // We need access to the player and props
        return;
    }

    const { props, player } = { ...item.data };

    if (item.checked) {
        props.cycle.removeWrongBuzz(player, props.appState.activeGame.gameFormat);
    } else if (item.checked === false) {
        recordWrongBuzz(props, player, ev);
    }
}

function recordWrongBuzz(
    props: IBuzzMenuProps,
    player: Player,
    ev?: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>
): void {
    {
        const marker: IBuzzMarker = {
            isLastWord: props.isLastWord,
            player,
            position: props.wordIndex,
            points: TossupQuestionController.getWrongBuzzPoints(
                props.cycle,
                props.appState.game.gameFormat,
                props.tossup,
                props.wordIndex,
                player
            ),
        };

        props.cycle.addWrongBuzz(marker, props.tossupNumber - 1, props.appState.activeGame.gameFormat);

        // Marking a buzz wrong hands the host's buzzer to the next player in the queue (see the moderator page's
        // judged handler), and that player is usually judged at this same word. Leaving the menu open where it is
        // saves clicking back into the exact word for every buzz on a crowded tossup.
        keepOpenIfQueued(props, ev);
    }
}

// Fluent dismisses the menu after a click unless the handler has called preventDefault (and returns falsy).
function keepOpenIfQueued(
    props: IBuzzMenuProps,
    ev?: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>
): void {
    if ((props.appState.uiState.hostBuzzer?.queueCount ?? 0) > 1) {
        ev?.preventDefault();
    }
}

function onWithdrawClicked(
    ev?: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>,
    item?: IContextualMenuItem
) {
    if (item?.data == undefined || !isBuzzMenuItemData(item.data)) {
        return;
    }

    const { props } = { ...item.data };
    keepOpenIfQueued(props, ev);
    props.appState.uiState.hostBuzzer?.onWithdraw?.();
}

function onProtestClicked(
    ev?: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>,
    item?: IContextualMenuItem
) {
    if (item?.data == undefined || !isBuzzMenuItemData(item.data)) {
        // We need access to the player and props
        return;
    }

    const { props, player } = { ...item.data };

    if (item.checked) {
        props.appState.uiState.showRemoveTossupProtestDialog(props.cycle, player.teamName);
    } else if (item.checked === false) {
        props.appState.uiState.setPendingTossupProtest(player.teamName, props.tossupNumber - 1, props.wordIndex);
    }
}

function isBuzzMenuItemData(data: IBuzzMenuItemData | undefined): data is IBuzzMenuItemData {
    return data?.props !== undefined && data.player !== undefined;
}

export interface IBuzzMenuProps {
    appState: AppState;
    bonusIndex: number;
    cycle: Cycle;
    isLastWord: boolean;
    wordIndex: number;
    target: React.MutableRefObject<null>;
    tossup: Tossup;
    tossupNumber: number;
}

interface IBuzzMenuItemData {
    props: IBuzzMenuProps;
    player: Player;
}

interface IOutOfGameItemData {
    props: IBuzzMenuProps;
    name: string;
    teamName: string;
}
