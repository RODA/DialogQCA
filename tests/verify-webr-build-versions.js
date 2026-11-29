"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { checkVersions } = require("../scripts/check-webr-build-versions");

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
        /QCA: WebR 1\.2\.2, GitHub 1\.2\.3[\s\S]*venn: WebR \(missing\), GitHub 1\.2\.3/
    );
});

test("fails when a GitHub version cannot be checked or is invalid", async () => {
    await assert.rejects(
        checkVersions(manifest, async (name) => {
            if (name === "QCA") throw new Error("network unavailable");
            return description(name);
        }),
        /Could not check the GitHub development version of QCA: network unavailable/
    );
    await assert.rejects(
        checkVersions(manifest, async (name) => description(name, "latest")),
        /Invalid GitHub DESCRIPTION/
    );
});
