"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { checkVersions, fetchDescription } = require("../scripts/check-webr-build-versions");

const names = ["admisc", "declared", "DDIwR", "QCA", "statistics", "venn"];
const manifest = {
    packages: Object.fromEntries(names.map((name) => [name, { version: "1.2.3" }]))
};
const description = (name, version = "1.2.3") => (
    `Package: ${name}\nVersion: ${version}\n`
);

test("accepts matching versions of all six product packages", async () => {
    await checkVersions(manifest, async (name) => description(name));
});

test("reports mismatched and missing WebR packages together", async () => {
    const incomplete = {
        packages: { ...manifest.packages, QCA: { version: "1.2.2" } }
    };
    delete incomplete.packages.venn;
    await assert.rejects(
        checkVersions(incomplete, async (name) => description(name)),
        /QCA: WebR 1\.2\.2, development 1\.2\.3[\s\S]*venn: WebR \(missing\), development 1\.2\.3/
    );
});

test("fails when a GitHub version cannot be checked or is invalid", async () => {
    await assert.rejects(
        checkVersions(manifest, async (name) => {
            if (name === "QCA") throw new Error("network unavailable");
            return description(name);
        }),
        /Could not check the development version of QCA: network unavailable/
    );
    await assert.rejects(
        checkVersions(manifest, async (name) => description(name, "latest")),
        /Invalid development DESCRIPTION/
    );
});

test("prefers a local development DESCRIPTION over GitHub", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dialogqca-local-source-"));
    const previous = process.env.DIALOGQCA_R_SOURCE_ROOT;
    try {
        fs.mkdirSync(path.join(root, "QCA"));
        fs.writeFileSync(path.join(root, "QCA", "DESCRIPTION"), description("QCA", "9.8.7"));
        process.env.DIALOGQCA_R_SOURCE_ROOT = root;
        assert.equal(await fetchDescription("QCA"), description("QCA", "9.8.7"));
    } finally {
        if (previous === undefined) delete process.env.DIALOGQCA_R_SOURCE_ROOT;
        else process.env.DIALOGQCA_R_SOURCE_ROOT = previous;
        fs.rmSync(root, { recursive: true, force: true });
    }
});
