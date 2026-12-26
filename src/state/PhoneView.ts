/**
 * What this device remembers about the phone view. It has its own key because the other display settings follow a
 * signed-in moderator from one device to the next, and this one shouldn't: a phone's choice is no use on a laptop.
 */
export type PhoneViewChoice = "on" | "off";

const choiceKey = "modaq-phone-view";
const sizeKey = "modaq-phone-size";
const usedKey = "modaq-phone-used";
const readingKey = "modaq-phone-reading";

/** Where the phone view comes up by itself: a narrow window, or a phone on its side */
export const smallScreenQuery = "(max-width: 600px), (max-height: 480px) and (pointer: coarse)";

export const smallestSizeChange = -4;
export const largestSizeChange = 12;

// The question's line height, in hundredths
export const usualLineSpacing = 138;
export const smallestLineSpacing = 118;
export const largestLineSpacing = 218;
export const lineSpacingStep = 20;

// Pixels more or less than the usual answer line
export const smallestAnswerSize = -4;
export const largestAnswerSize = 12;
export const answerSizeStep = 2;

// Words a minute
export const usualPace = 170;
export const slowestPace = 90;
export const fastestPace = 300;
export const paceStep = 10;

/**
 * What to do with a question that's long for the screen: make the letters smaller until it fits, or keep them large and
 * scroll it or turn pages
 */
export type ReadingLayout = "fit" | "scroll" | "pages";

/** How the question is laid out and moves, as the reader set it on this device */
export interface IReadingOptions {
    lineSpacing: number;

    /** How much larger or smaller than usual the answer line is, in pixels */
    answerSize: number;

    layout: ReadingLayout;

    /** Scrolling: Start moves a tossup along at this pace (or with the reader's voice, if it's followed) */
    pace: number;

    /** Pages: a page starts with the last line of the one before */
    repeatLine: boolean;

    /** Pages: a swipe turns them, as well as the button */
    swipe: boolean;
}

export function loadReadingOptions(): IReadingOptions {
    try {
        return cleanReadingOptions(JSON.parse(read(readingKey) ?? "{}"));
    } catch {
        return cleanReadingOptions({});
    }
}

export function saveReadingOptions(options: IReadingOptions): void {
    write(readingKey, JSON.stringify(options));
}

export function cleanReadingOptions(
    // autoScroll is how "scroll" was kept before there were pages
    options: (Partial<IReadingOptions> & { autoScroll?: boolean }) | null
): IReadingOptions {
    const within = (value: unknown, least: number, most: number, usual: number): number =>
        typeof value === "number" && Number.isFinite(value) ? Math.max(least, Math.min(most, Math.round(value))) : usual;
    return {
        lineSpacing: within(options?.lineSpacing, smallestLineSpacing, largestLineSpacing, usualLineSpacing),
        answerSize: within(options?.answerSize, smallestAnswerSize, largestAnswerSize, 0),
        layout:
            options?.layout === "fit" || options?.layout === "scroll" || options?.layout === "pages"
                ? options.layout
                : options?.autoScroll === true
                ? "scroll"
                : "fit",
        pace: within(options?.pace, slowestPace, fastestPace, usualPace),
        repeatLine: options?.repeatLine === true,
        swipe: options?.swipe !== false,
    };
}

export function loadPhoneViewChoice(): PhoneViewChoice | undefined {
    const value: string | undefined = read(choiceKey);
    return value === "on" || value === "off" ? value : undefined;
}

export function savePhoneViewChoice(choice: PhoneViewChoice): void {
    write(choiceKey, choice);
}

/** How much larger or smaller than the size that fits the reader wants the question, in pixels */
export function loadSizeChange(): number {
    return clampSizeChange(Number(read(sizeKey) ?? 0));
}

export function saveSizeChange(change: number): void {
    write(sizeKey, String(change));
}

export function clampSizeChange(change: number): number {
    return Number.isFinite(change) ? Math.max(smallestSizeChange, Math.min(largestSizeChange, Math.round(change))) : 0;
}

/** Whether a buzz has been ruled on in the phone view on this device: until then it says how it works */
export function hasUsedPhoneView(): boolean {
    return read(usedKey) === "1";
}

export function markPhoneViewUsed(): void {
    write(usedKey, "1");
}

function read(key: string): string | undefined {
    try {
        return typeof localStorage === "undefined" ? undefined : localStorage.getItem(key) ?? undefined;
    } catch {
        return undefined;
    }
}

function write(key: string, value: string): void {
    try {
        localStorage.setItem(key, value);
    } catch {
        // Storage is full or off: the choice lasts until the page closes
    }
}
