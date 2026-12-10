"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { dialogForgeRoot: forge } = require("./dialogforge");
const { _electron } = require(path.join(forge, "node_modules/playwright"));
const { productLaunchArgs, findMainWindowPage } = require(path.join(forge, "tests/electron/product-launch"));
const { runConsoleCommand } = require(path.join(forge, "tests/support/console-interactions"));

async function main() {
    process.env.DIALOGFORGE_ELECTRON_PRODUCT_PATH = path.resolve(__dirname, "..");
    process.chdir(forge);
    const userData = fs.mkdtempSync(path.join(os.tmpdir(), "analytic-induction-"));
    const app = await _electron.launch({
        executablePath: require(path.join(forge, "node_modules/electron")),
        args: productLaunchArgs(path.join(forge, "dist/scripts/electron-main.js")),
        env: { ...process.env, DIALOGFORGE_TEST_USER_DATA_PATH: userData }
    });
    try {
        const page = await findMainWindowPage(app);
        await page.getByText("To cite package QCA in publications, please use:", { exact: false }).waitFor();
        await runConsoleCommand(page, 'cases <- data.frame(A = c(1,1,0,0), B = c(0,0,1,1), C = c(0,0,1,0), M = c(2,2,0,1), Sparse = c(0,2,3,0), Wide = c(0,100000000,3,0), Fixed = 1, row.names = letters[1:4], Y = c(1,0.9,1,0)); omitRows <- c(2L); writeLines(if ("preview" %in% names(formals(QCA::analyticInduction))) "AI_REVIEW_AVAILABLE" else "AI_REVIEW_UNAVAILABLE")');
        const capability = page.getByText(/^AI_REVIEW_(UN)?AVAILABLE$/);
        await capability.waitFor();
        const supportsReview = (await capability.textContent()).trim() === "AI_REVIEW_AVAILABLE";
        const openDialog = async () => {
            const opened = app.waitForEvent("window");
            await app.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById("QcaAnalyticInduction").click());
            return await opened;
        };
        let dialog = await openDialog();
        const control = name => dialog.locator(`[data-control-name="${name}"]`);
        const conditionRow = (name, value) => control(name).locator(`.container-item[data-value="${value}"]`);
        let valuesCondition = "";
        const deselectCondition = async value => {
            await conditionRow("c_condition", value).click();
            valuesCondition = "";
        };
        const choose = async (name, value) => {
            const row = conditionRow(name, value);
            if (name === "c_condition") {
                if (valuesCondition !== value || !await row.evaluate(node => node.classList.contains("active"))) {
                    await row.click();
                    valuesCondition = value;
                }
                assert.equal((await control("values_label").textContent()).trim(), "Values");
            } else if (!await row.evaluate(node => node.classList.contains("active"))) {
                await row.click();
                if (name === "c_datasets" || value === valuesCondition) {
                    valuesCondition = "";
                }
            }
        };
        const input = name => control(name).locator("textarea");
        const checkCondition = async (value, disabled = false) => {
            const row = conditionRow("c_condition", value);
            await dialog.waitForFunction(({ value, disabled }) => {
                const node = document.querySelector(`[data-control-name="c_condition"] [data-value="${value}"]`);
                return node && node.classList.contains("container-item-disabled") === disabled;
            }, { value, disabled });
            if (disabled) {
                await row.click({ force: true });
                assert.equal(await row.evaluate(node => node.classList.contains("active")), false);
            }
        };
        const toggle = async (name, code) => {
            await choose("c_condition", name);
            await conditionRow("c_values", String(code)).click();
        };
        const listedValues = () => control("c_values").locator(".container-item").evaluateAll(
            rows => rows.map(row => row.dataset.value)
        );
        const fill = async (name, value) => {
            await input(name).fill(value);
            await input(name).press("Tab");
        };
        const syntax = async command => {
            try {
                await page.waitForFunction(expected => {
                    const preview = document.getElementById("command");
                    return expected ? preview?.dataset.consoleSyntaxValue === expected : preview?.textContent === "";
                }, command, { timeout: 5000 });
            } catch (error) {
                console.error("Expected preview:", command, "Actual:", await page.locator("#command").getAttribute("data-console-syntax-value"));
                console.error("Dialog inputs:", await dialog.locator("textarea").evaluateAll(nodes => nodes.map(node => node.value)));
                throw error;
            }
        };

        await choose("c_datasets", "cases");
        await choose("c_outcome", "Y");
        await checkCondition("A");
        const multiValue = await conditionRow("c_condition", "M").getAttribute("aria-disabled") !== "true";
        if (process.env.DIALOGQCA_TEST_MULTIVALUE) {
            assert.equal(multiValue, process.env.DIALOGQCA_TEST_MULTIVALUE === "1");
        }
        await checkCondition("M", !multiValue);
        await checkCondition("Sparse", !multiValue);
        await checkCondition("Wide", !multiValue);
        if (multiValue) {
            await choose("c_condition", "Wide");
            assert.deepEqual(await listedValues(), ["0", "3", "100000000"]);
        }
        assert.equal(await conditionRow("c_outcome", "M").getAttribute("aria-disabled"), "true");
        await checkCondition("Y", true);
        await syntax("");
        await choose("c_condition", "Fixed");
        assert.deepEqual(await listedValues(), ["1"]);
        await toggle("A", 0);
        const single = condition => `analyticInduction(\n  cases,\n  outcome = "Y",\n  conditions = "${condition}"\n)`;
        await syntax(single("A[0]"));
        await toggle("A", 1);
        await syntax(single("A"));
        await toggle("A", 0);
        await syntax(single("A[1]"));
        await toggle("A", 1);
        await syntax("");
        await toggle("A", 1);
        await toggle("B", 0);
        await toggle("C", 1);
        await toggle("C", 0);
        const args = ['  cases', '  outcome = "Y"', '  conditions = "A[1], B[0], C"'];
        await syntax("analyticInduction(\n" + args.join(",\n") + "\n)");
        const active = name => control(name).locator(".container-item.active").evaluateAll(
            rows => rows.map(row => row.dataset.value)
        );
        // C is current. Removing B must clear the displayed values and keep C selected.
        await deselectCondition("B");
        assert.equal((await control("values_label").textContent()).trim(), "Values");
        assert.deepEqual(await listedValues(), []);
        assert.ok((await active("c_condition")).includes("C"));
        assert.ok(!(await active("c_condition")).includes("B"));
        await syntax('analyticInduction(\n  cases,\n  outcome = "Y",\n  conditions = "A[1], C"\n)');
        await choose("c_condition", "B");
        assert.deepEqual(await active("c_values"), ["0"]);
        const restored = await active("c_condition");
        assert.ok(["A", "B", "C"].every(name => restored.includes(name)));
        await syntax('analyticInduction(\n  cases,\n  outcome = "Y",\n  conditions = "A[1], C, B[0]"\n)');
        await choose("c_outcome", "B");
        await checkCondition("B", true);
        await checkCondition("Y");
        await syntax('analyticInduction(\n  cases,\n  outcome = "B",\n  conditions = "A[1], C"\n)');
        await choose("c_outcome", "Y");
        await checkCondition("B");
        await toggle("B", 0);
        await syntax('analyticInduction(\n  cases,\n  outcome = "Y",\n  conditions = "A[1], C, B[0]"\n)');
        if (multiValue) {
            const mixed = codes => 'analyticInduction(\n  cases,\n  outcome = "Y",\n  conditions = "A[1], C, B[0], ' + codes + '"\n)';
            await choose("c_condition", "M");
            assert.deepEqual(await listedValues(), ["0", "1", "2"]);
            assert.deepEqual(await control("c_values").locator(".container-item.active").evaluateAll(
                rows => rows.map(row => row.dataset.value)
            ), []);
            await toggle("M", 2);
            await syntax(mixed("M[2]"));
            await toggle("M", 0);
            await syntax(mixed("M[0,2]"));
            await toggle("M", 1);
            await syntax(mixed("M"));
            await choose("c_condition", "Sparse");
            assert.deepEqual(await listedValues(), ["0", "2", "3"]);
            await toggle("Sparse", 0);
            await toggle("Sparse", 2);
            await syntax(mixed("M, Sparse[0,2]"));
            await toggle("Sparse", 3);
            await syntax(mixed("M, Sparse"));
            await toggle("Sparse", 2);
            await syntax(mixed("M, Sparse[0,3]"));
        }
        await fill("incl_cut", "1.1");
        await control("b_run").click();
        await syntax("");
        await fill("incl_cut", "0.9");
        await fill("n_cut", "1.5");
        await control("b_run").click();
        await syntax("");
        await control("b_reset").click();
        assert.equal(await input("incl_cut").inputValue(), "1");
        assert.equal(await input("n_cut").inputValue(), "1");
        const assign = control("assign").locator('[role="checkbox"]');
        assert.equal(await assign.getAttribute("aria-checked"), "false");
        assert.equal(await input("object_name").isVisible(), false);
        await choose("c_datasets", "cases");
        await checkCondition("Y");
        await choose("c_outcome", "Y");
        await toggle("A", 1);
        await toggle("B", 0);
        await toggle("C", 1);
        await toggle("C", 0);
        const codes = multiValue ? "A[1], B[0], C, M[0,2]" : "A[1], B[0], C";
        if (multiValue) {
            await toggle("M", 0);
            await toggle("M", 2);
        }
        args[2] = '  conditions = "' + codes + '"';
        await fill("incl_cut", "0.9");
        await fill("n_cut", "2");
        args.push("  incl.cut = 0.9", "  n.cut = 2");
        const makeCommand = () => "analyticInduction(\n" + args.join(",\n") + "\n)";
        await syntax(makeCommand());
        const supportsExclude = await input("exclude").evaluate(node =>
            !node.disabled && getComputedStyle(node).pointerEvents !== "none"
        );
        if (process.env.DIALOGQCA_TEST_EXCLUDE) {
            assert.equal(supportsExclude, process.env.DIALOGQCA_TEST_EXCLUDE === "1");
        }
        const reviewButton = control("b_review");
        if (process.env.DIALOGQCA_TEST_REVIEW) {
            assert.equal(supportsReview, process.env.DIALOGQCA_TEST_REVIEW === "1");
        }
        if (!supportsReview) {
            const notice = app.evaluate(({ dialog }) => new Promise(resolve => {
                const original = dialog.showMessageBox;
                dialog.showMessageBox = async (...args) => {
                    dialog.showMessageBox = original;
                    resolve(args.at(-1).detail);
                    return { response: 0 };
                };
            }));
            await reviewButton.click();
            assert.match(await notice, /Update QCA and restart R/);
        }
        const excluded = "omitRows";
        if (supportsReview) {
            await reviewButton.click();
            const review = dialog.getByRole("dialog", { name: "Review configurations" });
            await review.waitFor();
            const rows = review.locator("tbody tr");
            assert.equal(await rows.count(), 2);
            const original = multiValue ? ["0", "1", "1", "0"] : ["0", "1", "1"];
            const interpreted = multiValue ? ["-", "-", "1", "0"] : ["-", "-", "1"];
            assert.deepEqual((await rows.nth(1).locator("td").allTextContents()).slice(1),
                ["2", "1 (Below minimum)", "100.0", ...original, ...interpreted]);
            assert.equal(await rows.nth(0).locator("td").nth(2).textContent(), "2");
            assert.equal(await review.locator("input:not([type=checkbox]), [contenteditable=true]").count(), 0);
            const second = review.getByRole("checkbox").nth(1);
            await second.check();
            await review.getByRole("button", { name: "Cancel" }).click();
            await syntax(makeCommand());
            assert.equal(await input("exclude").inputValue(), "");
        }
        if (supportsExclude) {
            await fill("n_cut", "1");
            args.pop();
            await syntax(makeCommand());
            await fill("exclude", "2,1");
            await syntax("analyticInduction(\n" + [...args, "  exclude = c(2, 1)"].join(",\n") + "\n)");
            await fill("exclude", excluded);
            if (supportsReview) {
                await reviewButton.click();
                const review = dialog.getByRole("dialog", { name: "Review configurations" });
                const boxes = review.getByRole("checkbox");
                assert.equal(await boxes.nth(1).isChecked(), true);
                await review.getByRole("button", { name: "Cancel" }).click();
                assert.equal(await input("exclude").inputValue(), excluded);
                for (const [value, button, message] of [
                    ['"~A*B"', reviewButton, "Enter the exclusion without quotation marks."],
                    ["c(1, 'A*~B')", control("b_run"), "Enter the exclusion without quotation marks."],
                    ["~A*B, 1", control("b_run"), "Enter row numbers separated by commas, one expression, or an object name."]
                ]) {
                    await fill("exclude", value);
                    await syntax("");
                    await button.click();
                    await input("exclude").hover();
                    await dialog.getByText(message, { exact: true }).waitFor();
                }
                await fill("exclude", "~A*B");
                await reviewButton.click();
                assert.equal(await boxes.nth(0).isChecked(), false);
                assert.equal(await boxes.nth(1).isChecked(), true);
                await review.getByRole("button", { name: "Apply" }).click();
                await dialog.waitForFunction(() =>
                    document.querySelector('[data-control-name="exclude"] textarea').value === "2"
                );
                await reviewButton.click();
                await boxes.nth(1).uncheck();
                await review.getByRole("button", { name: "Apply" }).click();
                await syntax(makeCommand());
                await fill("exclude", excluded);
            }
            args.push("  exclude = " + excluded);
            await syntax(makeCommand());
        }
        const showCases = control("show_cases").locator('[role="checkbox"]');
        const supportsCases = await showCases.getAttribute("aria-disabled") !== "true" &&
            !(await control("show_cases").evaluate(node => node.classList.contains("dialog-disabled") ||
                getComputedStyle(node).pointerEvents === "none"));
        if (process.env.DIALOGQCA_TEST_CASE_REPORTING) {
            assert.equal(supportsCases, process.env.DIALOGQCA_TEST_CASE_REPORTING === "1");
        }
        if (supportsCases) {
            await showCases.click();
            args.push("  show.cases = TRUE");
            await syntax(makeCommand());
            await showCases.click();
            await syntax("analyticInduction(\n" + args.slice(0, -1).join(",\n") + "\n)");
            await showCases.click();
        }
        const command = makeCommand();
        await syntax(command);
        await assign.click();
        await input("object_name").waitFor({ state: "visible" });
        await control("b_run").click();
        await input("object_name").hover();
        await dialog.getByText("Object name needed", { exact: true }).waitFor();
        await fill("object_name", "ai");
        await syntax("ai <- " + command);
        await assign.click();
        await input("object_name").waitFor({ state: "hidden" });
        await syntax(command);
        await assign.click();
        await syntax("ai <- " + command);
        await control("b_run").click();
        let checks = supportsCases
            ? ', identical(ai$selected, letters[1:3]), any(grepl("a (1)", capture.output(print(ai)), fixed = TRUE))'
            : '';
        if (supportsExclude) checks += ', identical(unname(ai$retained), c(TRUE, FALSE)), length(ai$selected) == 3L';
        await runConsoleCommand(page, 'expected <- ' + command.replace(/\s*\n\s*/g, '') +
            '; stopifnot(identical(ai, expected)' + checks + '); cat("AI_RESULT_VERIFIED", "\\n")');
        await page.getByText("AI_RESULT_VERIFIED", { exact: true }).waitFor();
        dialog = await openDialog();
        await syntax("ai <- " + command);
        await input("object_name").waitFor({ state: "visible" });
        assert.equal(await input("incl_cut").inputValue(), "0.9");
        assert.equal(await input("n_cut").inputValue(), supportsExclude ? "1" : "2");
        assert.equal((await input("exclude").inputValue()).trim(), supportsExclude ? excluded : "");
        assert.equal(await input("object_name").inputValue(), "ai");
        assert.equal(await input("object_name").isVisible(), true);
        const selectedValues = () => control("c_values").locator(".container-item.active").evaluateAll(
            rows => rows.map(row => row.dataset.value)
        );
        await deselectCondition("B");
        assert.deepEqual(await listedValues(), []);
        await choose("c_condition", "B");
        assert.deepEqual(await selectedValues(), ["0"]);
        await toggle("B", 1);
        const editedCommand = command.replace(codes, codes.replace(", B[0]", "") + ", B");
        await syntax("ai <- " + editedCommand);
        await dialog.close();
        dialog = await openDialog();
        await syntax("ai <- " + editedCommand);
        await control("b_reset").click();
        await syntax("");
        assert.equal(await input("exclude").inputValue(), "");
        assert.equal(await input("object_name").isVisible(), false);
        assert.equal(await input("incl_cut").inputValue(), "1");
        await dialog.close();
        dialog = await openDialog();
        await syntax("");
        await choose("c_datasets", "cases");
        await choose("c_outcome", "Y");
        await choose("c_condition", "B");
        assert.deepEqual(await selectedValues(), []);
        assert.equal(await control("show_cases").locator('[role="checkbox"]').getAttribute("aria-checked"), "false");
        await dialog.close();
        await runConsoleCommand(page, 'counts <- data.frame(AtLimit = rep(101:120, 2), OverLimit = rep_len(0:20, 40), Fuzzy = seq(0, 1, length.out = 40), Y = 1)');
        dialog = await openDialog();
        await choose("c_datasets", "counts");
        await choose("c_outcome", "Y");
        await checkCondition("AtLimit", !multiValue);
        if (multiValue) {
            await choose("c_condition", "AtLimit");
            assert.equal((await listedValues()).length, 20);
        }
        await checkCondition("OverLimit", true);
        await choose("c_condition", "Fuzzy");
        assert.deepEqual(await listedValues(), ["0", "1"]);
        // Run directly with fresh settings and no configuration review.
        await choose("c_datasets", "cases");
        await choose("c_outcome", "Y");
        await toggle("A", 1);
        await fill("incl_cut", "0.9");
        await fill("n_cut", "2");
        await control("assign").locator('[role="checkbox"]').click();
        await fill("object_name", "direct");
        await Promise.all([dialog.waitForEvent("close"), control("b_run").click()]);
        await runConsoleCommand(page, 'stopifnot(identical(direct$solutions, analyticInduction(cases, Y, "A[1]", incl.cut = 0.9, n.cut = 2)$solutions)); cat("AI_DIRECT_VERIFIED", "\\n")');
        await page.getByText("AI_DIRECT_VERIFIED", { exact: true }).waitFor();
        if (supportsReview) {
            await runConsoleCommand(page, 'reviewCases <- expand.grid(Male=0:1, TimeNature=0:1, OtherCauses=0:1, NatureLoss=0:1, LifePurpose=1, LongView=1, fzActivist=1)');
            dialog = await openDialog();
            await choose("c_datasets", "reviewCases");
            await choose("c_outcome", "fzActivist");
            await toggle("Male", 1);
            await toggle("TimeNature", 0);
            await toggle("OtherCauses", 1);
            await deselectCondition("TimeNature");
            assert.deepEqual(await listedValues(), []);
            assert.deepEqual(await active("c_condition"), ["Male", "OtherCauses"]);
            await choose("c_condition", "TimeNature");
            assert.deepEqual(await selectedValues(), ["0"]);
            for (const name of ["NatureLoss", "LifePurpose", "LongView"]) await toggle(name, 1);

            const win = await app.browserWindow(dialog);
            assert.ok(await win.evaluate(w => w.isResizable()));
            await win.evaluate(w => w.setContentSize(760, 350));
            await dialog.waitForFunction(() => innerWidth === 760);
            await control("b_review").click();
            const review = dialog.getByRole("dialog", { name: "Review configurations" });
            const viewport = review.locator("section");
            await viewport.waitFor();
            const size = await viewport.evaluate(el => ({
                width: el.scrollWidth, height: el.scrollHeight,
                clipped: el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight
            }));
            assert.ok(size.clipped);
            const checkbox = review.getByRole("checkbox").first();
            await checkbox.check();
            await win.evaluate((w, size) => w.setContentSize(size.width + 80, size.height + 160), size);
            await dialog.waitForFunction(() => {
                const el = document.querySelector("dialog[open] section");
                return el && el.clientWidth >= el.scrollWidth && el.clientHeight >= el.scrollHeight;
            });
            assert.ok(await checkbox.isChecked());
            await checkbox.uncheck();
            const boxes = review.getByRole("checkbox");
            await boxes.nth(1).check();
            await boxes.nth(3).check();
            await review.getByRole("button", { name: "Apply" }).click();
            await dialog.waitForFunction(() =>
                document.querySelector('[data-control-name="exclude"] textarea').value === "2, 4"
            );
            await page.waitForFunction(() =>
                document.getElementById("command")?.dataset.consoleSyntaxValue?.includes("exclude = c(2, 4)")
            );
            await control("b_review").click();
            await review.waitFor();
            const checked = await boxes.evaluateAll(nodes =>
                nodes.flatMap((node, i) => node.checked ? [i + 1] : [])
            );
            assert.deepEqual(checked, [2, 4]);
            await review.getByRole("button", { name: "Cancel" }).click();
            await dialog.close();
        }
        console.log("PASS analytic induction result, configuration review, direct Run, saved options, Reset, and condition domains.");
    } finally {
        await app.close();
        fs.rmSync(userData, { recursive: true, force: true });
    }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
