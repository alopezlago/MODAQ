import { test, expect, Page } from "@playwright/test";
import { startGame, PLAYER_ALICE, PLAYER_BOB } from "./game.fixture";

// Alice is the first team's only player, Bob the second's
const pad = (page: Page) => page.getByRole("dialog", { name: "Record buzz" });
const correctKey = (key: string) => `button[title="Correct (${key})"]`;
const seat = (page: Page, name: string) =>
    pad(page)
        .locator("div", { has: page.getByText(name, { exact: true }) })
        .last();

async function openShortcuts(page: Page): Promise<void> {
    await page.getByRole("menuitem", { name: "Options" }).click();
    await page.getByRole("menuitem", { name: "Keyboard shortcuts..." }).click();
    await expect(page.getByRole("heading", { name: "Keyboard shortcuts" })).toBeVisible();
}

async function openPad(page: Page): Promise<void> {
    await page.locator("body").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press(" ");
    await expect(pad(page)).toBeVisible();
}

test.describe("keyboard shortcuts", () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 1400, height: 900 });
        await startGame(page);
    });

    test("numbers by default", async ({ page }) => {
        await openPad(page);
        await expect(seat(page, PLAYER_ALICE).locator(correctKey("1"))).toBeVisible();
        await expect(seat(page, PLAYER_BOB).locator(correctKey("2"))).toBeVisible();
    });

    test("rows by team puts the second team on Q, and Shift+Q marks them wrong", async ({ page }) => {
        await openShortcuts(page);
        await page.getByRole("button", { name: /Rows by team/ }).click();
        await page.getByRole("button", { name: "Save" }).click();
        await expect(page.getByRole("heading", { name: "Keyboard shortcuts" })).toBeHidden();

        await openPad(page);
        await expect(seat(page, PLAYER_BOB).locator(correctKey("Q"))).toBeVisible();
        await expect(seat(page, PLAYER_ALICE).locator(correctKey("1"))).toBeVisible();

        await page.keyboard.press("Shift+KeyQ");
        await expect(pad(page)).toBeHidden();

        await openPad(page);
        await expect(seat(page, PLAYER_BOB).locator(`button[title^="Remove wrong buzz"]`)).toHaveAttribute(
            "aria-pressed",
            "true"
        );

        // E is Team 2's third seat now, so errata moved to X
        await page.keyboard.press("Escape");
        await page.keyboard.press("KeyX");
        await expect(page.getByRole("dialog", { name: "Note an erratum" })).toBeVisible();
        await expect(
            page.getByRole("button", { name: "Note an erratum for tossup 1 (X for quick notes)" })
        ).toBeVisible();
    });

    test("a remapped Next key moves on, and the old one doesn't", async ({ page }) => {
        await openShortcuts(page);
        await page.getByRole("button", { name: /^Next: N$/ }).click();
        await page.keyboard.press("KeyJ");
        await expect(page.getByRole("button", { name: /^Next: J$/ })).toBeVisible();
        await page.getByRole("button", { name: "Save" }).click();

        const before: string = (await page.locator(".tossup").first().innerText()).slice(0, 80);
        await page.locator("body").click({ position: { x: 5, y: 5 } });
        await page.keyboard.press("KeyN");
        await page.waitForTimeout(300);
        expect((await page.locator(".tossup").first().innerText()).slice(0, 80)).toBe(before);

        await page.keyboard.press("KeyJ");
        await expect
            .poll(async () => (await page.locator(".tossup").first().innerText()).slice(0, 80))
            .not.toBe(before);
    });

    test("a key used twice can't be saved", async ({ page }) => {
        await openShortcuts(page);
        await page.getByRole("button", { name: /Rows by team/ }).click();
        await page.getByRole("button", { name: /^Errata: X$/ }).click();
        await page.keyboard.press("KeyE");
        await expect(page.getByText(/is used for Errata and Team 2 seat 3 correct/)).toBeVisible();
        await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
        if (process.env.SHORTCUTS_SCREENSHOTS) {
            await page.screenshot({ path: `${process.env.SHORTCUTS_SCREENSHOTS}/shortcuts-dialog.png` });
        }
    });

    test("the shortcuts are kept after a reload", async ({ page }) => {
        await openShortcuts(page);
        await page.getByRole("button", { name: /Rows by team/ }).click();
        await page.getByRole("button", { name: "Save" }).click();
        await page.reload();
        await page.getByText("Team Alpha").first().waitFor({ state: "visible" });

        await openPad(page);
        await expect(seat(page, PLAYER_BOB).locator(correctKey("Q"))).toBeVisible();
    });
});
