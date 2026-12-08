import { test, expect, Page } from "@playwright/test";
import { openNewGameDialog, SAMPLE_PACKET_PATH, TEAM_ALPHA, TEAM_BETA } from "./game.fixture";

// A player left out of the lineup can still be given a buzz: from the player pad or the buzz menu, which puts them
// in the game (from tossup 1 unless the reader picks another tossup).
async function startWithBench(page: Page): Promise<void> {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto("/");
    await openNewGameDialog(page);
    await page.getByLabel("First team").fill(TEAM_ALPHA);
    await page.getByLabel("Name").nth(0).fill("Alice");
    await page.getByLabel("Name").nth(1).fill("Anna");
    await page.getByLabel("Second team").fill(TEAM_BETA);
    await page.getByLabel("Name").nth(4).fill("Bob");
    // Anna is on the team but not starting
    const annaStarter = page.getByRole("checkbox", { name: "Starter" }).nth(1);
    if (await annaStarter.isChecked()) {
        await annaStarter.click({ force: true });
    }
    await page.locator('input[type="file"][accept*="application/json"]').setInputFiles(SAMPLE_PACKET_PATH);
    await page.getByText('Packet "Test Packet" loaded.').waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByText(TEAM_ALPHA).first().waitFor({ state: "visible" });
}

async function nextTossup(page: Page): Promise<void> {
    await page.getByRole("button", { name: /^Next/ }).first().click();
}

async function playingSince(page: Page, player: string): Promise<string> {
    await page.getByRole("menuitem", { name: "Actions" }).click();
    await page.getByRole("menuitem", { name: "Player", exact: true }).click();
    await page.getByRole("menuitem", { name: player, exact: true }).click();
    const item = page.getByRole("menuitem", { name: /In the game since tossup/ });
    const text: string = (await item.textContent()) ?? "";
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    return text;
}

test.describe("buzz from a player not in the game", () => {
    test("player pad: the bench is offered, and a buzz puts them in from tossup 1", async ({ page }) => {
        await startWithBench(page);
        await nextTossup(page);

        await page.locator(".tossup [data-index='3']").first().click();
        const pad = page.getByRole("dialog", { name: "Record buzz" });
        await expect(pad.getByText(/Not in the game/)).toBeVisible();
        await expect(pad.getByLabel("Put them in the game from", { exact: true })).toHaveValue("0");
        await pad.getByRole("button", { name: "Anna: correct, and put them in the game from tossup 1" }).click();

        expect(await playingSince(page, "Anna")).toContain("tossup 1");
        // Anna is in the lineup on every tossup now: back on tossup 1, the pad has her as a player
        await page.getByRole("button", { name: /Previous/ }).first().click();
        await page.locator(".tossup [data-index='2']").first().click();
        await expect(pad.getByTitle("Anna", { exact: true })).toBeVisible();
        await expect(pad.getByText(/Not in the game/)).toHaveCount(0);
        await page.screenshot({ path: "test-results/bench-pad-after.png" });
    });

    test("player pad: a later start can be chosen", async ({ page }) => {
        await startWithBench(page);
        await nextTossup(page);

        await page.locator(".tossup [data-index='3']").first().click();
        const pad = page.getByRole("dialog", { name: "Record buzz" });
        await pad.getByLabel("Put them in the game from", { exact: true }).selectOption("1");
        await page.screenshot({ path: "test-results/bench-pad.png" });
        await pad.getByRole("button", { name: "Anna: wrong, and put them in the game from tossup 2" }).click();
        expect(await playingSince(page, "Anna")).toContain("tossup 2");
    });

    test("buzz menu: bench player listed, Correct puts them in; start can be changed later", async ({ page }) => {
        await startWithBench(page);
        await page.getByRole("menuitem", { name: "Options" }).click();
        await page.getByRole("menuitemcheckbox", { name: "Use buzz menu instead of player pad" }).click();
        await nextTossup(page);

        await page.locator(".tossup [data-index='3']").first().click();
        await page.getByRole("menuitem", { name: /^Anna/ }).click();
        await page.screenshot({ path: "test-results/bench-menu.png" });
        await page.getByRole("menuitem", { name: /^Correct/ }).click();
        expect(await playingSince(page, "Anna")).toContain("tossup 1");

        // Player > Anna > In the game since > Tossup 2
        await page.getByRole("menuitem", { name: "Actions" }).click();
    await page.getByRole("menuitem", { name: "Player", exact: true }).click();
        await page.getByRole("menuitem", { name: "Anna", exact: true }).click();
        await page.getByRole("menuitem", { name: /In the game since tossup/ }).click();
        await page.getByRole("menuitemcheckbox", { name: "Tossup 2" }).click();
        expect(await playingSince(page, "Anna")).toContain("tossup 2");
    });
});
