import type {
    ProfileCustomJSContext
} from "dialogforge/shared/dialog-runtime/renderer/modules/profileCustomJSApi";
import type {
    DialogQcaRuntimeApi
} from "./runtimeApi";
import {
    asPayloadRecord,
    asString,
    firstSelected
} from "./runtimeApi";


interface TruthTableAccessOptions {
    api: DialogQcaRuntimeApi;
    context: ProfileCustomJSContext;
    invoke: (
        channel: string,
        payload?: Record<string, unknown>
    ) => Promise<unknown>;
}


const normalizeTruthTableNames = function(value: unknown): string[] {
    if (!Array.isArray(value)) {
        return [];
    }

    const names: string[] = [];
    const seen = new Set<string>();

    value.forEach((item) => {
        const source = asPayloadRecord(item);
        const name = Object.keys(source).length
            ? asString(source.name ?? source.value ?? source.text)
            : asString(item);

        if (!name || seen.has(name)) {
            return;
        }

        seen.add(name);
        names.push(name);
    });

    return names;
};


export const createTruthTableAccess = function(options: TruthTableAccessOptions) {
    let cache: unknown[] | null = null;

    const load = async function(refresh = false): Promise<unknown[]> {
        if (cache && !refresh) {
            return cache;
        }

        try {
            const result = await options.invoke("qca.listTruthTables");

            cache = Array.isArray(result) ? result : [];
        } catch (error) {
            console.error("Unable to list QCA truth tables", error);
            cache = [];
        }

        return cache;
    };

    const listAvailableNames = async function(): Promise<string[]> {
        cache = null;

        const backendNames = normalizeTruthTableNames(await load());
        const workspaceNames = normalizeTruthTableNames(
            options.api.listObjects?.("truthtables")
        );
        const names: string[] = [];
        const seen = new Set<string>();

        [...backendNames, ...workspaceNames].forEach((name) => {
            if (!name || seen.has(name)) {
                return;
            }

            seen.add(name);
            names.push(name);
        });

        return names;
    };

    // Minimize shares its source control between datasets and truth tables.
    // Incoherent configurations always binds that control to truth tables.
    let boundTables: unknown[] = [];
    const bindSource = function(control: string, truthTableRadio?: string) {
        const api = options.api;
        let generation = 0;
        const refresh = async function(): Promise<void> {
            const request = ++generation;
            if (truthTableRadio && !api.isChecked?.(truthTableRadio)) {
                const previous = firstSelected(api.getSelected?.(control));
                const datasets = api.listObjects?.("datasets") || [];
                api.setValue?.(control, datasets);
                if (datasets.includes(previous)) api.setSelected?.(control, [previous]);
            } else {
                const tables = await load(true);
                if (request !== generation) return;
                boundTables = tables;
                const names = normalizeTruthTableNames(tables);
                const previous = firstSelected(api.getSelected?.(control));
                const selection = names.includes(previous) ? [previous]
                    : names.length === 1 ? names : [];
                api.setValue?.(control, names);
                api.setSelected?.(control, selection);
            }
            // An object can change while keeping the same name and selection.
            api.triggerChange?.(control);
        };

        options.context.objects.events.on("workspaceDataUpdated", refresh);
        void Promise.resolve().then(refresh);
        return { refresh };
    };

    const getBoundOptions = function(name: string) {
        const table = boundTables.map(asPayloadRecord).find(item => item.name === name);
        return table?.options ?? {};
    };

    const registerObjectSource = function(): void {
        options.api.registerObjectSource?.("truthtables", {
            listNames: () => {
                const variables = Array.isArray(
                    options.context.objects?.workspaceVariables
                )
                    ? options.context.objects.workspaceVariables
                    : [];
                const names = new Set<string>();

                variables.forEach((item: unknown) => {
                    const source = asPayloadRecord(item);
                    const typeTokens = asString(
                        source.display_type || source.type_info
                    ).toLowerCase().split("/").map((value) => {
                        return value.trim();
                    }).filter(Boolean);
                    const name = asString(
                        source.access_key || source.display_name
                    );

                    if (
                        name
                        && (
                            typeTokens.includes("qca_tt")
                            || typeTokens.includes("tt")
                        )
                    ) {
                        names.add(name);
                    }
                });

                return Array.from(names);
            },
            emitSelectionChange: false
        });
    };

    return {
        bindSource,
        getBoundOptions,
        listAvailableNames,
        load,
        registerObjectSource
    };
};
