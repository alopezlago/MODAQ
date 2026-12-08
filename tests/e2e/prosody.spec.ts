import path from "path";
import fs from "fs";
import os from "os";
import { test, expect, Page } from "@playwright/test";
import { openNewGameDialog, PLAYER_ALICE, PLAYER_BOB, TEAM_ALPHA, TEAM_BETA } from "./game.fixture";

// Experimental prosody view (Kermit-style): words drawn the way they're said
const packetPath = path.join(os.tmpdir(), "modaq-prosody-packet.json");
const screenshotDir: string | undefined = process.env.PROSODY_SCREENSHOTS;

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
            name: "Prosody Packet",
            tossups: [{ question: mondrian, answer: "Piet <b><u>Mondrian</u></b>" }],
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
    await page.setViewportSize({ width: 1400, height: 1000 });
    await page.goto("/");
    await openNewGameDialog(page);
    await page.getByLabel("First team").fill(TEAM_ALPHA);
    await page.getByLabel("Name").nth(0).fill(PLAYER_ALICE);
    await page.getByLabel("Second team").fill(TEAM_BETA);
    await page.getByLabel("Name").nth(4).fill(PLAYER_BOB);
    await page.locator('input[type="file"][accept*="application/json"]').setInputFiles(packetPath);
    await page.getByText('Packet "Prosody Packet" loaded.').waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByText(TEAM_ALPHA).first().waitFor({ state: "visible" });
}

// View > Experimental View Options > Prosody's item (each group has its own "Off", so it's picked by key order)
async function prosody(page: Page, name: "Off" | "Subtle" | "Expressive"): Promise<void> {
    await page.getByRole("menuitem", { name: "View" }).click();
    await page.getByRole("menuitem", { name: "Experimental View Options" }).click();
    const items = page.getByRole("menuitemcheckbox", { name, exact: true });
    // Clue lines' Off, then Prosody's, then Answer line breakdown's
    await (name === "Off" ? items.nth(1) : items.first()).click();
}

async function screenshot(page: Page, name: string): Promise<void> {
    if (screenshotDir) {
        await page.locator(".tossup").first().screenshot({ path: path.join(screenshotDir, name) });
    }
}

// The inline style a word was given
function styleOf(page: Page, text: string): Promise<string> {
    return page
        .locator(".tossup [data-is-focusable='true']")
        .filter({ hasText: new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) })
        .first()
        .evaluate((element) => (element as HTMLElement).style.cssText);
}

test.describe("Prosody", () => {
    test("Off by default: words have no prosody style", async ({ page }) => {
        await startGame(page);
        await screenshot(page, "prosody-off.png");
        expect(await styleOf(page, "artist")).toBe("");
        expect(await styleOf(page, "Laurent")).toBe("");
    });

    test("Expressive: stretched, raised and lowered words", async ({ page }) => {
        await startGame(page);
        await prosody(page, "Expressive");
        await screenshot(page, "prosody-expressive.png");
        // A name is drawn alike all through
        expect(await styleOf(page, "David")).toContain("font-stretch");
        expect(await styleOf(page, "Shapiro")).toContain("font-stretch");
        // A guided name: slower
        expect(await styleOf(page, "Saint")).toContain("font-stretch: 125%");
        // End of a sentence: lower, then room before the next
        const years: string = await styleOf(page, "years.");
        expect(years).toContain("top: 0.14em");
        expect(years).toContain("margin-right");
        // No pause marks: a pause is the space after the word
        expect(await page.locator(".tossup span[aria-hidden='true']").count()).toBe(0);
        // A little word: drawn like any other
        expect(await styleOf(page, "of")).toBe("");
    });

    test("Heavy words are the ones that could trip the moderator up", async ({ page }) => {
        await startGame(page);
        await prosody(page, "Expressive");
        await screenshot(page, "prosody-watch.png");
        // A name is heavy and blue all through: "David Shapiro", "Yves Saint Laurent" (guided)
        for (const word of ["Shapiro", "Doesburg"]) {
            expect(await styleOf(page, word)).toContain("color: rgb(11, 127, 134)");
            expect(await styleOf(page, word)).toContain("font-weight");
        }
        // "this artist" isn't, here
        expect(await styleOf(page, "artist")).not.toContain("color: rgb(11, 127, 134)");
        // Not much of the question: the risky words, not every one
        const styles: string[] = await page
            .locator(".tossup [data-is-focusable='true']")
            .evaluateAll((elements) => elements.map((element) => (element as HTMLElement).style.cssText));
        const blue: number = styles.filter((style) => style.includes("color: rgb(11, 127, 134)")).length;
        expect(blue).toBeGreaterThan(3);
        expect(blue).toBeLessThan(styles.length / 4);
    });

    test("Bonuses are drawn the same way, and left alone when the view is off", async ({ page }) => {
        await startGame(page);
        // Off: the bonus is plain text, not word by word
        const plain: number = await page.locator(".bonus [data-is-focusable='true']").count();
        await prosody(page, "Expressive");
        const words = page.locator(".bonus [data-is-focusable='true']");
        expect(await words.count()).toBeGreaterThan(plain + 5);
        // "A bonus," ends at a comma: room after it. "For 10 points each" is left plain.
        const styles: string[] = await words.evaluateAll((elements) =>
            elements.map((element) => (element as HTMLElement).style.cssText)
        );
        expect(styles.some((style) => style.includes("margin-right"))).toBe(true);
        // The words are separated by non-breaking spaces, as the tossup's are
        expect(((await page.locator(".bonus").first().textContent()) ?? "").replace(/ /g, " ")).toContain("Name this city.");
        await page.locator(".bonus").first().screenshot({ path: path.join(os.tmpdir(), "modaq-bonus-prosody.png") });
        await prosody(page, "Off");
        expect(await page.locator(".bonus [data-is-focusable='true']").count()).toBe(plain);
    });

    test("Color can be turned off", async ({ page }) => {
        await startGame(page);
        await prosody(page, "Expressive");
        await page.getByRole("menuitem", { name: "View" }).click();
        await page.getByRole("menuitem", { name: "Experimental View Options" }).click();
        await page.getByRole("menuitemcheckbox", { name: "Color", exact: true }).click();
        await screenshot(page, "prosody-expressive-no-color.png");
        expect(await styleOf(page, "Shapiro")).not.toContain("color: rgb");
        expect(await styleOf(page, "of")).toBe("");
        expect(await styleOf(page, "years.")).toContain("margin-right: 0.8em");
    });

    test("Subtle, with clue lines and guides above, and Off again", async ({ page }) => {
        await startGame(page);
        await prosody(page, "Subtle");
        await page.getByRole("menuitem", { name: "View" }).click();
        await page.getByRole("menuitem", { name: "Experimental View Options" }).click();
        await page.getByRole("menuitemcheckbox", { name: "One clue per line", exact: true }).click();
        await page.getByRole("menuitem", { name: "View" }).click();
        await page.getByRole("menuitem", { name: "Pronunciation guides" }).click();
        await page.getByRole("menuitemcheckbox", { name: "Above the words", exact: true }).click();
        await screenshot(page, "prosody-subtle-clue-lines.png");
        expect(await styleOf(page, "Saint")).toContain("font-stretch: 112%");
        expect(await styleOf(page, "of")).not.toContain("opacity");

        await prosody(page, "Off");
        expect(await styleOf(page, "Laurent")).toBe("");
    });

    test("Words with prosody still take a buzz", async ({ page }) => {
        await startGame(page);
        await prosody(page, "Expressive");
        await page.locator(".tossup [data-is-focusable='true']").filter({ hasText: /^artist$/ }).first().click();
        // The player pad (or buzz menu) opens on the clicked word
        await expect(page.locator(".tossup .word-9")).toHaveCSS("font-weight", "700");
    });
});
