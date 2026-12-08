import path from "path";
import fs from "fs";
import os from "os";
import { test, expect, Page } from "@playwright/test";
import { openNewGameDialog, PLAYER_ALICE, PLAYER_BOB, TEAM_ALPHA, TEAM_BETA } from "./game.fixture";

// Experimental focus mode: the question alone, full screen and large
const packetPath = path.join(os.tmpdir(), "modaq-focus-packet.json");
const screenshotDir: string | undefined = process.env.FOCUS_SCREENSHOTS;

test.beforeAll(() => {
    fs.writeFileSync(
        packetPath,
        JSON.stringify({
            name: "Focus Packet",
            tossups: [
                {
                    question:
                        "<b>Three volumes of photos of this author were published by Takashi Okamura as part of a rights deal with Nippon TV. James Beck opposed the removal of carbon black from this author during a project that began with the “Ancestors” lunettes. A painting by this author depicts a dangling green cloth that has been compared to an umbilical cord. Daniele da Volterra got the nickname </b>(*)" +
                        " “breeches-maker” for censoring figures by this author in a chapel. A fresco by this author depicts the creation of a man by a bearded figure whose finger nearly touches his. For 10 points, name this author of <em>East of Eden</em> and also of <em>A Russian Journal</em>, who described fighting the Sea-Cow motor and discovering fifty species in his log with Ed Ricketts.",
                    answer: "John <b><u>Steinbeck</u></b>",
                },
            ],
            bonuses: [
                { leadin: "A bonus, for 10 points each.", parts: ["Name this city."], answers: ["Madrid"], values: [10] },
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
    await page.getByText('Packet "Focus Packet" loaded.').waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByText(TEAM_ALPHA).first().waitFor({ state: "visible" });
}

async function toggleFocus(page: Page): Promise<void> {
    await page.getByRole("menuitem", { name: "View" }).click();
    await page.getByRole("menuitem", { name: "Experimental View Options" }).click();
    // The item's name carries its key ("Full-screen question G")
    await page.getByRole("menuitemcheckbox", { name: /^Full-screen question/ }).click();
}

const wordSize = async (page: Page): Promise<number> =>
    page
        .locator(".tossup [data-is-focusable='true']")
        .filter({ hasText: /^author$/ })
        .first()
        .evaluate((element) => parseFloat(getComputedStyle(element).fontSize));

test.describe("Focus mode", () => {
    test("The question alone, large, and Escape brings the page back", async ({ page }) => {
        await startGame(page);
        const before: number = await wordSize(page);
        await toggleFocus(page);
        const overlay = page.locator("[data-focus-mode='true']");
        await expect(overlay).toBeVisible();
        expect(await page.evaluate(() => document.body.classList.contains("modaq-focus"))).toBe(true);
        expect(await wordSize(page)).toBeGreaterThan(before * 1.5);
        if (screenshotDir) {
            fs.mkdirSync(screenshotDir, { recursive: true });
            await page.screenshot({ path: path.join(screenshotDir, "focus.png") });
        }
        // The tossup and its answer fit the window without scrolling, however long the question
        const tossupBottom: number = await page.locator(".tossup").first().evaluate((e) => e.getBoundingClientRect().bottom);
        expect(tossupBottom).toBeLessThanOrEqual(1000);
        // Only the question: the scoreboard behind it can't be clicked through
        const box = await overlay.boundingBox();
        expect(box!.width).toBeGreaterThan(1300);
        expect(box!.height).toBeGreaterThan(900);

        // A long question is already as large as fits, so A+ can't enlarge it; A− makes it smaller
        const large: number = await wordSize(page);
        await page.getByRole("button", { name: "A−" }).click();
        expect(await wordSize(page)).toBeLessThan(large);

        await page.keyboard.press("Escape");
        await expect(overlay).toHaveCount(0);
        expect(await page.evaluate(() => document.body.classList.contains("modaq-focus"))).toBe(false);
        expect(await wordSize(page)).toBe(before);
    });

    test("A buzz is scored from the player pad over the question, and the Exit button leaves", async ({ page }) => {
        await startGame(page);
        await toggleFocus(page);
        const author = page.locator(".tossup [data-is-focusable='true']").filter({ hasText: /^author$/ }).first();
        await author.click();
        // The pad sits in the overlay: a click on a player's check scores the buzz
        const correct = page.getByRole("button", { name: /✓\s*1/ });
        await expect(correct).toBeVisible();
        if (screenshotDir) {
            await page.screenshot({ path: path.join(screenshotDir, "focus-pad.png") });
        }
        await correct.click();
        await expect(page.locator("[data-focus-mode='true']")).toBeVisible();
        // Back on the page, the score shows the buzz
        await page.getByRole("button", { name: "Exit (Esc or G)" }).click();
        await expect(page.locator("[data-focus-mode='true']")).toHaveCount(0);
        await expect(page.getByText(/Team Alpha: 15|Team Alpha: 10|Team Alpha: 20/).first()).toBeVisible();
    });

    test("G goes into focus mode and back out", async ({ page }) => {
        await startGame(page);
        const overlay = page.locator("[data-focus-mode='true']");
        await page.keyboard.press("g");
        await expect(overlay).toBeVisible();
        await page.keyboard.press("g");
        await expect(overlay).toHaveCount(0);
        // The View menu shows the key beside the option
        await page.getByRole("menuitem", { name: "View" }).click();
        await page.getByRole("menuitem", { name: "Experimental View Options" }).click();
        await expect(page.getByRole("menuitemcheckbox", { name: /Full-screen question/ })).toContainText("G");
    });
});
