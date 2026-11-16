import path from "path";
import fs from "fs";
import os from "os";
import { test, expect, Page } from "@playwright/test";
import { openNewGameDialog, PLAYER_ALICE, PLAYER_BOB, TEAM_ALPHA, TEAM_BETA } from "./game.fixture";

// One tossup whose first sentence holds two clues, joined by a semicolon
const packetPath = path.join(os.tmpdir(), "modaq-clue-split-packet.json");
const screenshotDir: string | undefined = process.env.CLUE_LINES_SCREENSHOTS;

test.beforeAll(() => {
    fs.writeFileSync(
        packetPath,
        JSON.stringify({
            name: "Clue Split Packet",
            tossups: [
                {
                    question:
                        "This composer's second symphony was premiered in Vienna by a young orchestra; his opera " +
                        "about a doomed sailor was booed off the stage in Paris. This philosopher quoted the jurist " +
                        "William Barclay, who argued against the Monarchomachs, in a chapter about the dissolution of " +
                        "government. For 10 points, name this composer.",
                    answer: "Richard <b><u>Wagner</u></b>",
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
    await page.getByText('Packet "Clue Split Packet" loaded.').waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByText(TEAM_ALPHA).first().waitFor({ state: "visible" });
}

// Clue lines is a choice of three under View > Experimental View Options
async function chooseClueLines(page: Page, name: string): Promise<void> {
    await page.getByRole("menuitem", { name: "View" }).click();
    await page.getByRole("menuitem", { name: "Experimental View Options" }).click();
    await page.getByRole("menuitemcheckbox", { name, exact: true }).first().click();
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

// Where each clue line's first word starts, from the left edge of the first line's first word
const lineStarts = (page: Page) =>
    page.evaluate(() => {
        const tossup = document.querySelector(".tossup") as HTMLElement;
        const firstWord = tossup.querySelector("[data-index='0']") as HTMLElement;
        const clueSpan = firstWord.closest("span[class*='clue']")?.parentElement;
        const left0: number = firstWord.getBoundingClientRect().left;
        return clueSpan == undefined
            ? []
            : Array.from(clueSpan.children)
                  .filter((child) => /clue/.test(child.className))
                  .map((child) => {
                      const word = child.querySelector("[data-index]") as HTMLElement;
                      return Math.round(word.getBoundingClientRect().left - left0);
                  });
    });

test.describe("clue lines split inside sentences", () => {
    test("splits long sentences, or keeps one line per sentence", async ({ page }) => {
        await startGame(page);

        await chooseClueLines(page, "One clue per line, long sentences split");
        const split: string[] = await clueLines(page);
        expect(split).toHaveLength(5);
        expect(split[0]).toMatch(/^1\. This composer's second symphony .* young orchestra;$/);
        expect(split[1]).toMatch(/^his opera about a doomed sailor/);
        expect(split[2]).toBe("This philosopher quoted the jurist William Barclay,");
        expect(split[3]).toMatch(/^who argued against the Monarchomachs/);

        // Only a sentence starts at the margin; a line that carries a sentence on sits at the indent
        // (the first line's first word follows the tossup number, so line 3 is the margin)
        const starts: number[] = await lineStarts(page);
        const margin: number = starts[2];
        expect(starts[4]).toBe(margin);
        expect(starts[1]).toBeGreaterThan(margin + 5);
        expect(starts[3]).toBe(starts[1]);
        if (screenshotDir) {
            await page
                .locator(".tossup")
                .first()
                .screenshot({ path: path.join(screenshotDir, "6-clue-split.png") });
        }

        await chooseClueLines(page, "One clue per line");
        expect(await clueLines(page)).toHaveLength(3);

        await chooseClueLines(page, "Off");
        expect(await clueLines(page)).toHaveLength(0);
    });
});
