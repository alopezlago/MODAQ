/**
 * Where the buzz menu goes: under the word if it fits there, else over it, and never on it. The question doesn't move
 * for the menu, so everything here is in the coordinates of the scrolled text.
 */
export interface IMenuPlacementInput {
    /** The part of the text on screen */
    viewTop: number;
    viewBottom: number;

    wordTop: number;
    wordBottom: number;
    menuHeight: number;
}

export interface IMenuPlacement {
    top: number;

    /** Set when the menu is taller than the room on either side of the word: it scrolls inside this height */
    maxHeight?: number;

    /** Whether the whole menu fits. If not, a smaller version of it is worth trying. */
    fits: boolean;
}

// Clear of the word's highlight on one side, and of the edge of the text on the other
const wordGap = 10;
const edgeGap = 6;
const smallestMenu = 96;

export function placeMenu(input: IMenuPlacementInput): IMenuPlacement {
    const { viewTop, viewBottom, wordTop, wordBottom, menuHeight } = input;
    const under: number = viewBottom - edgeGap - (wordBottom + wordGap);
    const over: number = wordTop - wordGap - (viewTop + edgeGap);
    if (menuHeight <= under) {
        return { top: wordBottom + wordGap, fits: true };
    }

    if (menuHeight <= over) {
        return { top: wordTop - wordGap - menuHeight, fits: true };
    }

    const isUnder: boolean = under >= over;
    const maxHeight: number = Math.max(smallestMenu, Math.min(menuHeight, isUnder ? under : over));
    return {
        top: isUnder ? wordBottom + wordGap : wordTop - wordGap - maxHeight,
        maxHeight,
        fits: false,
    };
}

/** Whether a menu that's already up, and hasn't been told to move, still leaves the word clear */
export function isClearOfWord(top: number, menuHeight: number, wordTop: number, wordBottom: number): boolean {
    return top >= wordBottom + wordGap || top + menuHeight <= wordTop - wordGap;
}

export interface IBox {
    left: number;
    right: number;
    top: number;
    bottom: number;
}

// A finger is wider than a word: a tap this close to one still means it
const reach = 26;

/** The word nearest the finger, or -1 if none is close */
export function nearestBox(boxes: readonly IBox[], x: number, y: number): number {
    let best = -1;
    let bestDistance: number = reach;
    boxes.forEach((box, index) => {
        const distance: number = Math.hypot(
            Math.max(box.left - x, 0, x - box.right),
            Math.max(box.top - y, 0, y - box.bottom)
        );
        if (distance < bestDistance) {
            bestDistance = distance;
            best = index;
        }
    });
    return best;
}
