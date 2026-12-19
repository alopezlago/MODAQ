/**
 * The moderator's keyboard shortcuts, which a moderator can remap (Options → Keyboard shortcuts). Keys are matched
 * by their physical position (KeyboardEvent.code), so a layout like "the second team on Q W E R" means the same keys
 * on any keyboard language. A binding is a chord string: "KeyN", "Space", "Shift+KeyE". Number-pad digits count as
 * the digits above the letters.
 *
 * A player's key marks their buzz correct; the same key with Shift marks it wrong. The bonus part keys (1-5 once a
 * tossup is answered) and the arrows/Escape around the player pad stay fixed.
 */

export type ShortcutAction =
    | "buzz"
    | "buzzAtEnd"
    | "errataPad"
    | "next"
    | "previous"
    | "buzzedInCorrect"
    | "buzzedInWrong"
    | "resetBuzzer"
    | "bonusTimer"
    | "focusMode";

export type PlayerKeyLayout = "numbers" | "rows";

export interface IModeratorShortcuts {
    actions: Record<ShortcutAction, string>;

    /** "numbers": 1-8 in the pad's order, both teams together. "rows": each team its own keys, from teamKeys. */
    playerLayout: PlayerKeyLayout;

    /** For "rows": the key for each seat of each team, team by team in the order the teams are shown */
    teamKeys: string[][];
}

export const shortcutActions: { action: ShortcutAction; label: string; description: string }[] = [
    { action: "buzz", label: "Buzz", description: "Mark the buzz point and open the player pad" },
    { action: "buzzAtEnd", label: "Buzz at end", description: "Open the player pad at the end of the tossup" },
    { action: "buzzedInCorrect", label: "Correct (buzzed-in player)", description: "Whoever has Klaxon's buzzer" },
    { action: "buzzedInWrong", label: "Wrong (buzzed-in player)", description: "Whoever has Klaxon's buzzer" },
    { action: "errataPad", label: "Errata", description: "Note an error in the question being read" },
    { action: "next", label: "Next", description: "Next question" },
    { action: "previous", label: "Previous", description: "Previous question" },
    { action: "resetBuzzer", label: "Clear (Klaxon)", description: "Take back the buzz without scoring it" },
    { action: "bonusTimer", label: "Bonus timer (Klaxon)", description: "Start the 5-second bonus timer" },
    { action: "focusMode", label: "Focus mode", description: "Show only the question, full screen, or go back" },
];

export const maximumSeatsPerTeam = 8;

const numberKeys: string[] = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8"];

export const defaultShortcuts: IModeratorShortcuts = {
    actions: {
        buzz: "Space",
        buzzAtEnd: "Shift+KeyE",
        errataPad: "KeyE",
        next: "KeyN",
        previous: "KeyP",
        buzzedInCorrect: "KeyC",
        buzzedInWrong: "KeyW",
        resetBuzzer: "KeyR",
        bonusTimer: "KeyT",
        // G: beside F, which the rows layout gives a player
        focusMode: "KeyG",
    },
    playerLayout: "numbers",
    teamKeys: [],
};

/** The keyboard's rows, four players a team: the first team on 1-4, the second on Q-R, a third on A-F */
export const rowsTeamKeys: string[][] = [
    ["Digit1", "Digit2", "Digit3", "Digit4"],
    ["KeyQ", "KeyW", "KeyE", "KeyR"],
    ["KeyA", "KeyS", "KeyD", "KeyF"],
];

/**
 * Rows by team. W, E and R are players' keys now, so the keys that used them move: wrong-for-the-buzzed-in-player
 * to V (beside C), errata to X (Shift+X at the end of a tossup), and Klaxon's reset buzzer to Z.
 */
export const rowsShortcuts: IModeratorShortcuts = {
    actions: {
        ...defaultShortcuts.actions,
        buzzAtEnd: "Shift+KeyX",
        errataPad: "KeyX",
        buzzedInWrong: "KeyV",
        resetBuzzer: "KeyZ",
    },
    playerLayout: "rows",
    teamKeys: rowsTeamKeys,
};

const punctuation: Record<string, string> = {
    Minus: "-",
    Equal: "=",
    BracketLeft: "[",
    BracketRight: "]",
    Semicolon: ";",
    Quote: "'",
    Comma: ",",
    Period: ".",
    Slash: "/",
    Backslash: "\\",
    Backquote: "`",
};

/** Keys a shortcut may use: letters, digits, the punctuation keys, and Space */
export function isBindableCode(code: string): boolean {
    return /^Key[A-Z]$/.test(code) || /^Digit[0-9]$/.test(code) || code === "Space" || code in punctuation;
}

/** "Numpad3" is "Digit3": the number pad's digits do what the row's do */
export function normalizeCode(code: string): string {
    const numpad: RegExpExecArray | null = /^Numpad([0-9])$/.exec(code);
    return numpad != null ? `Digit${numpad[1]}` : code;
}

/** The chord a key event makes, or undefined for Ctrl/Alt/Cmd chords and keys that can't be shortcuts */
export function chordOf(
    event: Pick<KeyboardEvent, "code" | "shiftKey" | "ctrlKey" | "altKey" | "metaKey">
): string | undefined {
    if (event.ctrlKey || event.altKey || event.metaKey) {
        return undefined;
    }

    const code: string = normalizeCode(event.code);
    if (!isBindableCode(code)) {
        return undefined;
    }

    return event.shiftKey ? `Shift+${code}` : code;
}

/** What a key is called on screen: "KeyQ" → "Q", "Shift+Digit1" → "Shift+1" */
export function keyLabel(chord: string | undefined): string {
    if (chord == undefined || chord === "") {
        return "";
    }

    const shift: boolean = chord.startsWith("Shift+");
    const code: string = shift ? chord.substring("Shift+".length) : chord;
    let name: string;
    if (/^Key[A-Z]$/.test(code)) {
        name = code.substring(3);
    } else if (/^Digit[0-9]$/.test(code)) {
        name = code.substring(5);
    } else {
        name = punctuation[code] ?? code;
    }

    return shift ? `Shift+${name}` : name;
}

/** A stored value made whole: anything missing or malformed takes the default, so a bad save can't strand keys */
export function resolveShortcuts(value: unknown): IModeratorShortcuts {
    const stored: Partial<IModeratorShortcuts> =
        value != undefined && typeof value === "object" ? (value as Partial<IModeratorShortcuts>) : {};
    const actions: Record<ShortcutAction, string> = { ...defaultShortcuts.actions };
    if (stored.actions != undefined && typeof stored.actions === "object") {
        for (const { action } of shortcutActions) {
            const chord: unknown = (stored.actions as Record<string, unknown>)[action];
            if (typeof chord === "string" && isBindableChord(chord)) {
                actions[action] = chord;
            }
        }
    }

    const playerLayout: PlayerKeyLayout = stored.playerLayout === "rows" ? "rows" : "numbers";
    const teamKeys: string[][] = Array.isArray(stored.teamKeys)
        ? stored.teamKeys
              .filter((row) => Array.isArray(row))
              .map((row) =>
                  row
                      .slice(0, maximumSeatsPerTeam)
                      .map((code) => (typeof code === "string" && isBindableCode(code) && code !== "Space" ? code : ""))
              )
        : [];

    return {
        actions,
        playerLayout,
        teamKeys: playerLayout === "rows" && teamKeys.length === 0 ? rowsTeamKeys : teamKeys,
    };
}

function isBindableChord(chord: string): boolean {
    return isBindableCode(chord.startsWith("Shift+") ? chord.substring("Shift+".length) : chord);
}

export interface IShortcutConflict {
    chord: string;
    uses: string[];
}

/**
 * Keys bound twice. A player's key also takes Shift+ the same key (wrong). Actions may not use the digits 1-5,
 * which pick bonus parts. Each conflict names everything that wants the key.
 */
export function findConflicts(shortcuts: IModeratorShortcuts): IShortcutConflict[] {
    const uses: Map<string, string[]> = new Map();
    const add = (chord: string, use: string): void => {
        if (chord === "") {
            return;
        }
        uses.set(chord, [...(uses.get(chord) ?? []), use]);
    };

    for (const { action, label } of shortcutActions) {
        const chord: string = shortcuts.actions[action];
        add(chord, label);
        if (/^(Shift\+)?Digit[1-5]$/.test(chord)) {
            add(chord, "Bonus parts");
        }
    }

    forEachPlayerKey(shortcuts, (code, label) => {
        add(code, `${label} correct`);
        add(`Shift+${code}`, `${label} wrong`);
    });

    const conflicts: IShortcutConflict[] = [];
    for (const [chord, chordUses] of uses) {
        if (chordUses.length > 1) {
            conflicts.push({ chord, uses: chordUses });
        }
    }

    return conflicts;
}

function forEachPlayerKey(shortcuts: IModeratorShortcuts, callback: (code: string, label: string) => void): void {
    if (shortcuts.playerLayout === "numbers") {
        numberKeys.forEach((code, index) => callback(code, `Player ${index + 1}`));
        return;
    }

    shortcuts.teamKeys.forEach((row, teamIndex) =>
        row.forEach((code, seatIndex) => callback(code, `Team ${teamIndex + 1} seat ${seatIndex + 1}`))
    );
}

export interface IPadSeat {
    teamName: string;
}

/**
 * Each pad position's key (undefined: none), given the players in the pad's order. Rows by team needs teams: a
 * game where everyone is their own team (a shootout) keeps the numbers.
 */
export function playerKeys(
    shortcuts: IModeratorShortcuts,
    players: readonly IPadSeat[],
    teamNames: readonly string[],
    isIndividualGame: boolean
): (string | undefined)[] {
    if (shortcuts.playerLayout === "numbers" || isIndividualGame) {
        return players.map((_, index) => numberKeys[index]);
    }

    const seatsSoFar: Map<string, number> = new Map();
    return players.map((player) => {
        const seat: number = seatsSoFar.get(player.teamName) ?? 0;
        seatsSoFar.set(player.teamName, seat + 1);
        const code: string | undefined = shortcuts.teamKeys[teamNames.indexOf(player.teamName)]?.[seat];
        return code != undefined && code !== "" ? code : undefined;
    });
}

/** The pad position a chord marks and whether it marks it correct, or undefined when it isn't a player's key */
export function findPlayerKey(
    chord: string,
    keys: readonly (string | undefined)[]
): { index: number; isCorrect: boolean } | undefined {
    const isWrong: boolean = chord.startsWith("Shift+");
    const code: string = isWrong ? chord.substring("Shift+".length) : chord;
    const index: number = keys.indexOf(code);
    return index >= 0 ? { index, isCorrect: !isWrong } : undefined;
}
