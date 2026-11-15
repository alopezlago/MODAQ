import path from "path";
import fs from "fs";
import os from "os";
import { test, expect, Page } from "@playwright/test";
import { openNewGameDialog, PLAYER_ALICE, PLAYER_BOB, TEAM_ALPHA, TEAM_BETA } from "./game.fixture";

// The Mondrian tossup from the Round 14 reader preview (no anchors), then one with a YAPP2 anchor
const packetPath = path.join(os.tmpdir(), "modaq-clue-lines-packet.json");
const screenshotDir: string | undefined = process.env.CLUE_LINES_SCREENSHOTS;

const mondrian =
    "<b>David Shapiro published a history of flower paintings this artist kept secret for 20 years. In the 2010s, " +
    "X-ray photography revealed that an ochre and gray-colored painting by this artist was patterned around the " +
    "golden ratio. Six “shift dresses” created by Yves Saint Laurent </b>(“eev san lo-RON”)<b> were inspired by " +
    "this painter. In 2022, curators discovered that a tattered work by this painter had been hanging (*) </b>upside " +
    "down for 80 years. This painter used canvases tilted 45 degrees to create a set of mostly white “lozenges.” " +
    "After breaking with Theo van Doesburg (“TAY-oh von DOOZ-burk”), this hater of diagonal lines created red, " +
    "yellow, and blue rectangles encased within black grids. For 10 points, what co-founder of De Stijl " +
    "(“duh STYLE”) painted <em>Broadway Boogie Woogie</em>?";

test.beforeAll(() => {
    fs.writeFileSync(
        packetPath,
        JSON.stringify({
            name: "Clue Lines Packet",
            version: "yapp2/1.1",
            tossups: [
                {
                    question: mondrian,
                    answer: "Piet <b><u>Mondrian</u></b>",
                    anchored: {
                        // An anchor that disagrees with the word count: the guide has three words, the anchor one
                        question: mondrian.replace("Yves Saint Laurent", "Yves Saint <pg>Laurent</pg>"),
                    },
                },
            ],
            bonuses: [
                {
                    leadin: "A bonus, for 10 points each.",
                    parts: ["Name this city."],
                    answers: ["Madrid"],
                    values: [10],
                },
            ],
        })
    );
});

async function startGame(page: Page): Promise<void> {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto("/");
    await openNewGameDialog(page);
    await page.getByLabel("First team").fill(TEAM_ALPHA);
    await page.getByLabel("Name").nth(0).fill(PLAYER_ALICE);
    await page.getByLabel("Second team").fill(TEAM_BETA);
    await page.getByLabel("Name").nth(4).fill(PLAYER_BOB);
    await page.locator('input[type="file"][accept*="application/json"]').setInputFiles(packetPath);
    await page.getByText('Packet "Clue Lines Packet" loaded.').waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByText(TEAM_ALPHA).first().waitFor({ state: "visible" });
}

// View > submenu > item
async function viewItem(page: Page, submenu: string, name: string): Promise<void> {
    await page.getByRole("menuitem", { name: "View" }).click();
    await page.getByRole("menuitem", { name: submenu }).click();
    await page.getByRole("menuitemcheckbox", { name, exact: true }).first().click();
}
const CLUE_LINES = ["Experimental View Options", "One clue per line, long sentences split"] as const;
const GUIDES_ABOVE = ["Pronunciation guides", "Above the words"] as const;
const GUIDES_IPA = ["Pronunciation guides", "Above words in IPA (experimental)"] as const;

async function screenshot(page: Page, name: string): Promise<void> {
    if (screenshotDir) {
        await page
            .locator(".tossup")
            .first()
            .screenshot({ path: path.join(screenshotDir, name) });
    }
}

// The text of each clue line, read from the page
const clueLines = (page: Page) =>
    page.evaluate(() => {
        const tossup = document.querySelector(".tossup") as HTMLElement;
        const firstWord = tossup.querySelector("[data-index='0']") as HTMLElement;
        const clueSpan = firstWord.closest("span[class*='clue']")?.parentElement;
        return clueSpan == undefined
            ? []
            : Array.from(clueSpan.children)
                  .filter((child) => /clue/.test(child.className))
                  .map((child) => (child as HTMLElement).innerText.replace(/\s+/g, " ").trim());
    });

test.describe("clue lines and guides above", () => {
    test("both are off by default", async ({ page }) => {
        await startGame(page);
        expect(await clueLines(page)).toEqual([]);
        await expect(page.getByText("(“eev")).toBeVisible();
        await screenshot(page, "0-default.png");
    });

    test("clue lines start every clue on its own line", async ({ page }) => {
        await startGame(page);
        await viewItem(page, ...CLUE_LINES);

        const lines: string[] = await clueLines(page);
        expect(lines).toHaveLength(7);
        expect(lines[0]).toMatch(/^1\. David Shapiro/);
        expect(lines[2]).toMatch(/^Six “shift dresses”/);
        expect(lines[6]).toMatch(/^For 10 points, what co-founder/);
        // Guides stay inline unless they're turned on too
        await expect(page.getByText("(“eev")).toBeVisible();

        await screenshot(page, "1-clue-lines.png");

        // The hanging indent: every clue starts at the same left edge, and its wrapped lines start further in.
        // Narrow the window so some clues wrap.
        await page.setViewportSize({ width: 900, height: 1000 });
        const indents = await page.evaluate(() => {
            const tossup = document.querySelector(".tossup") as HTMLElement;
            const clues = Array.from(tossup.querySelectorAll("span[class*='clue']")) as HTMLElement[];
            return clues.slice(1).map((clue) => {
                const words = (Array.from(clue.querySelectorAll("[data-index]")) as HTMLElement[]).map((word) =>
                    word.getBoundingClientRect()
                );
                const wrapped = words.filter((rect) => rect.top > words[0].top + 5);
                return {
                    start: Math.round(words[0].left),
                    wrapped: wrapped.length > 0 ? Math.round(Math.min(...wrapped.map((rect) => rect.left))) : undefined,
                };
            });
        });
        const start: number = indents[0].start;
        for (const indent of indents) {
            expect(Math.abs(indent.start - start)).toBeLessThanOrEqual(1);
            if (indent.wrapped != undefined) {
                expect(indent.wrapped).toBeGreaterThan(start + 10);
            }
        }
        expect(indents.some((indent) => indent.wrapped != undefined)).toBe(true);
        await screenshot(page, "1b-clue-lines-narrow.png");
    });

    test("guides above sit over their words and anchors win over the word count", async ({ page }) => {
        await startGame(page);
        await viewItem(page, ...GUIDES_ABOVE);

        // The parenthesized guide is gone from the line...
        await expect(page.getByText("(“eev")).toHaveCount(0);
        // ...and drawn above the anchored word only: the packet anchors "Laurent", not all three names
        const placement = await page.evaluate(() => {
            // The visible guide is the box's first child; a hidden copy after it only sets the box's width
            const guides = Array.from(document.querySelectorAll("[aria-hidden='true']")).filter(
                (element) =>
                    /lo·RON|DOOZ|STYLE/.test(element.textContent ?? "") &&
                    element === element.parentElement?.firstElementChild
            ) as HTMLElement[];
            const center = (rect: DOMRect) => rect.left + rect.width / 2;
            return guides.map((guide) => {
                const box = guide.parentElement as HTMLElement;
                const anchor = box.querySelector("span[title]") as HTMLElement;
                const range = document.createRange();
                range.selectNodeContents(guide);
                const text: DOMRect = range.getBoundingClientRect();
                const boxRect: DOMRect = box.getBoundingClientRect();
                return {
                    guide: guide.textContent,
                    words: anchor.innerText.replace(/\s+/g, " ").trim(),
                    above: text.bottom <= anchor.getBoundingClientRect().top + 4,
                    // A wide guide widens the box (and its underline) to fit; guide and words are centered in it
                    fits: boxRect.width >= text.width - 1,
                    centered:
                        Math.abs(center(text) - center(boxRect)) < 2 &&
                        Math.abs(center(anchor.getBoundingClientRect()) - center(boxRect)) < 2,
                };
            });
        });
        expect(placement).toEqual([
            { guide: "eev san lo·RON", words: "Laurent", above: true, fits: true, centered: true },
            { guide: "TAY·oh von DOOZ·burk", words: "Theo van Doesburg", above: true, fits: true, centered: true },
            { guide: "duh STYLE", words: "De Stijl", above: true, fits: true, centered: true },
        ]);
        // The comma after the guide stays right after the words
        await expect(page.locator(".tossup").first()).toContainText("Doesburg,");
        await screenshot(page, "2-guides-above.png");

        await viewItem(page, ...CLUE_LINES);
        expect(await clueLines(page)).toHaveLength(7);
        await screenshot(page, "3-clue-lines-guides-above.png");
    });

    test("guides above can be made bigger", async ({ page }) => {
        await startGame(page);
        await viewItem(page, ...GUIDES_ABOVE);
        await viewItem(page, "Pronunciation guides", "120%");

        const sizes = await page.evaluate(() => {
            const guide = Array.from(document.querySelectorAll("[aria-hidden='true']")).find((element) =>
                /DOOZ/.test(element.textContent ?? "")
            ) as HTMLElement;
            const anchor = (guide.parentElement as HTMLElement).querySelector("span[title]") as HTMLElement;
            const word = anchor.querySelector("[data-index]") as HTMLElement;
            const range = document.createRange();
            range.selectNodeContents(guide);
            return {
                ratio: parseFloat(getComputedStyle(guide).fontSize) / parseFloat(getComputedStyle(word).fontSize),
                above: range.getBoundingClientRect().bottom <= anchor.getBoundingClientRect().top + 4,
            };
        });
        expect(sizes.ratio).toBeCloseTo(1.2, 1);
        expect(sizes.above).toBe(true);
        await screenshot(page, "4-guides-120.png");

        await viewItem(page, ...CLUE_LINES);
        await screenshot(page, "5-clue-lines-guides-120.png");
    });

    test("words under a guide can still be buzzed on", async ({ page }) => {
        await startGame(page);
        await viewItem(page, ...CLUE_LINES);
        await viewItem(page, ...GUIDES_ABOVE);
        await page.getByRole("menuitem", { name: "Options" }).click();
        await page.getByRole("menuitemcheckbox", { name: "Use buzz menu instead of player pad" }).click();

        await page.getByText("Doesburg", { exact: true }).first().click();
        await expect(page.getByRole("menuitem", { name: /Alice/ })).toBeVisible();
    });

    test("guides above can be shown in IPA, off by default", async ({ page }) => {
        await startGame(page);
        const ipa: string[] = ["iːv sæn loʊˈrɒn", "ˈteɪ.oʊ vɒn ˈduːz.bərk", "də ˈstaɪl"];
        const guideTexts = () =>
            page.evaluate(() =>
                Array.from(document.querySelectorAll(".tossup [aria-hidden='true']"))
                    .filter((element) => element === element.parentElement?.firstElementChild)
                    .map((element) => element.textContent ?? "")
                    // Letters only: icons elsewhere on the page are aria-hidden too
                    .filter((text) => /\p{L}/u.test(text))
            );

        // Only offered once the guides are above the words
        await page.getByRole("menuitem", { name: "View" }).click();
        await page.getByRole("menuitem", { name: "Pronunciation guides" }).click();
        await expect(page.getByRole("menuitemcheckbox", { name: GUIDES_IPA[1] })).toBeDisabled();
        await page.keyboard.press("Escape");
        await page.keyboard.press("Escape");

        await viewItem(page, ...GUIDES_ABOVE);
        expect(await guideTexts()).toEqual(["eev san lo·RON", "TAY·oh von DOOZ·burk", "duh STYLE"]);

        await viewItem(page, ...GUIDES_IPA);
        expect(await guideTexts()).toEqual(ipa);
        // The guide as written stays on the words' tooltip
        await expect(page.locator(".tossup span[title='TAY-oh von DOOZ-burk']")).toHaveCount(1);
        await screenshot(page, "5-guides-ipa.png");

        // Kept after a reload, like the other view options
        await page.reload();
        await page.getByText(TEAM_ALPHA).first().waitFor({ state: "visible" });
        expect(await guideTexts()).toEqual(ipa);
    });
});
