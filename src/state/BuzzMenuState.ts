export interface BuzzMenuState {
    clearSelectedWordOnClose: boolean;
    visible: boolean;

    // The player chosen with a number key while the menu is open, as an index into the players in menu order
    // (first team's active players, then the second team's)
    selectedPlayerIndex: number | undefined;

    // When a buzz goes to someone who isn't in the game yet, the tossup (cycle index) they are put in from. Nearly
    // always they were playing all along, so it starts at 0 (tossup 1) each time the menu opens.
    entryCycle: number;
}
