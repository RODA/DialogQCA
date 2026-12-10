import type {
    ProfileCustomJSApi,
    ProfileCustomJSContext
} from "dialogforge/shared/dialog-runtime/renderer/modules/profileCustomJSApi";
import { selectConfigurationExclusions } from "../external/r/configurationReview";
import {
    createCalibrateDialogRuntime
} from "../external/r/calibrateDialogRuntime";
import {
    createCalibrateThresholdController
} from "../external/r/calibrateThresholds";
import {
    createDataAccess
} from "../external/r/dataAccess";
import {
    createDialogUi
} from "../external/r/dialogUi";
import {
    createExternalInvoker,
    QCA_EXTERNAL_CALLS
} from "../external/r/externalCalls";
import {
    registerObjectBindings
} from "../external/r/objectBindings";
import type {
    DialogQcaRuntimeApi
} from "../external/r/runtimeApi";
import {
    asPayloadRecord,
    asString
} from "../external/r/runtimeApi";
import {
    createTruthTableAccess
} from "../external/r/truthTables";
import {
    createVennDialogRuntime
} from "../external/r/vennDialogRuntime";
import {
    createXYPlotDialogRuntime
} from "../external/r/xyPlotDialogRuntime";
import {
    createFissDialogRuntime
} from "../external/r/fissDialogRuntime";


const registerRuntimeProxyCalls = function(options: {
    api: DialogQcaRuntimeApi;
    invoke: (
        name: string,
        parameters?: Record<string, unknown>
    ) => Promise<unknown>;
}): void {
    const register = options.api.registerExternalCall;

    if (!register) {
        return;
    }

    register(QCA_EXTERNAL_CALLS.ANALYTIC_CONDITION_DOMAINS, parameters =>
        options.invoke(QCA_EXTERNAL_CALLS.ANALYTIC_CONDITION_DOMAINS, asPayloadRecord(parameters))
    );
    register(QCA_EXTERNAL_CALLS.ANALYTIC_CONFIGURATIONS, parameters =>
        options.invoke(QCA_EXTERNAL_CALLS.ANALYTIC_CONFIGURATIONS, asPayloadRecord(parameters))
    );
    register(QCA_EXTERNAL_CALLS.SELECT_CONFIGURATION_EXCLUSIONS, parameters =>
        selectConfigurationExclusions(options.api.getElementNode?.("b_review"), asPayloadRecord(parameters))
    );
    register(QCA_EXTERNAL_CALLS.REMEMBER_ANALYTIC_SELECTIONS, parameters =>
        options.invoke(QCA_EXTERNAL_CALLS.REMEMBER_ANALYTIC_SELECTIONS, asPayloadRecord(parameters))
    );

    register(QCA_EXTERNAL_CALLS.GET_CALIBRATE_THRESHOLDS, async (parameters) => {
        const payload = asPayloadRecord(parameters);

        try {
            return await options.invoke("qca.getCalibrateThresholds", {
                dataset: payload.dataset || payload.name,
                variable: payload.variable || payload.variableName,
                thresholdCount: payload.thresholdCount || payload.nth || payload.count
            });
        } catch (error) {
            console.error("Unable to calculate QCA calibration thresholds", error);
            return null;
        }
    });

    register(QCA_EXTERNAL_CALLS.GET_CALIBRATE_PREVIEW, async (parameters) => {
        const payload = asPayloadRecord(parameters);

        try {
            return await options.invoke("qca.getCalibratePreview", {
                dataset: payload.dataset || payload.name,
                variable: payload.variable || payload.variableName,
                thresholds: payload.thresholds,
                thresholdNames: payload.thresholdNames,
                variant: payload.variant || payload.calibrateType,
                logistic: payload.logistic,
                ecdf: payload.ecdf,
                idm: payload.idm,
                below: payload.below,
                above: payload.above,
                increasing: payload.increasing,
                bell: payload.bell
            });
        } catch (error) {
            console.error("Unable to build QCA calibration preview", error);
            return null;
        }
    });

    register(QCA_EXTERNAL_CALLS.GET_XYPLOT_PREVIEW, async (parameters) => {
        const payload = asPayloadRecord(parameters);

        try {
            return await options.invoke("qca.getXYPlotPreview", {
                dataset: payload.dataset || payload.name,
                xVariable: payload.xVariable || payload.xVariableName,
                yVariable: payload.yVariable || payload.yVariableName
            });
        } catch (error) {
            console.error("Unable to build QCA XY plot preview", error);
            return null;
        }
    });

    register(QCA_EXTERNAL_CALLS.GET_FISS_DIALOG_STATE, async (parameters) => {
        try {
            return await options.invoke(
                "qca.getFissDialogState",
                asPayloadRecord(parameters)
            );
        } catch (error) {
            console.error("Unable to build QCA Fiss chart preview", error);
            return null;
        }
    });

    register(QCA_EXTERNAL_CALLS.EXPORT_FISS_PDF, async (parameters) => {
        return await options.invoke(
            "qca.exportFissPdf",
            asPayloadRecord(parameters)
        );
    });
};


const XY_PLOT_TOOLBAR_LABELS: Record<string, {
    guides: string;
    fill: string;
    jitter: string;
    labels: string;
    rotation: string;
}> = {
    "Condition X:": {
        guides: "Guides",
        fill: "Fill",
        jitter: "Jitter",
        labels: "Labels",
        rotation: "Rotate case labels"
    },
    "Bedingung X:": {
        guides: "Hilfslinien",
        fill: "Füllen",
        jitter: "Jitter",
        labels: "Beschriftungen",
        rotation: "Beschriftungen drehen"
    },
    "Condition X :": {
        guides: "Repères",
        fill: "Remplir",
        jitter: "Jitter",
        labels: "Étiquettes",
        rotation: "Faire pivoter les étiquettes"
    },
    "Warunek X:": {
        guides: "Linie pomocnicze",
        fill: "Wypełnij",
        jitter: "Rozproszenie",
        labels: "Etykiety",
        rotation: "Obróć etykiety"
    },
    "Condición X:": {
        guides: "Guías",
        fill: "Rellenar",
        jitter: "Dispersión",
        labels: "Etiquetas",
        rotation: "Rotar etiquetas"
    },
    "Condiția X:": {
        guides: "Ghidaje",
        fill: "Umple",
        jitter: "Dispersie",
        labels: "Etichete",
        rotation: "Rotește etichetele"
    },
    "Συνθήκη X:": {
        guides: "Οδηγοί",
        fill: "Γέμισμα",
        jitter: "Διασπορά",
        labels: "Ετικέτες",
        rotation: "Περιστροφή ετικετών"
    }
};


const getXYPlotToolbarLabels = function(
    api: DialogQcaRuntimeApi,
    localeMarker: string
) {
    const node = api.getElementNode?.(localeMarker);
    const marker = asString(api.getValue?.(localeMarker))
        || (node instanceof HTMLElement ? asString(node.textContent) : "");

    return XY_PLOT_TOOLBAR_LABELS[marker]
        || XY_PLOT_TOOLBAR_LABELS["Condition X:"];
};


export const extendCustomJSApi = async function(
    api: ProfileCustomJSApi,
    context: ProfileCustomJSContext
): Promise<void> {
    const runtimeApi = api as unknown as DialogQcaRuntimeApi;
    const register = runtimeApi.registerExternalCall;

    if (!register) {
        return;
    }

    const invoke = createExternalInvoker(context);
    const dataAccess = createDataAccess(context);
    const dialogUi = createDialogUi(runtimeApi, context);
    const thresholds = createCalibrateThresholdController(runtimeApi);
    const truthTables = createTruthTableAccess({
        api: runtimeApi,
        context,
        invoke
    });
    const calibration = createCalibrateDialogRuntime({
        api: runtimeApi,
        thresholds,
        getDialogKey: dialogUi.getDialogKey,
        setVisible: dialogUi.setVisible,
        setChecked: dialogUi.setChecked,
        getDatasetVariables: dataAccess.getDatasetVariables,
        getVariableValues: dataAccess.getVariableValues,
        listDatasetColumns: dataAccess.listDatasetColumns,
        invoke
    });
    const xyPlot = createXYPlotDialogRuntime({
        api: runtimeApi,
        getDialogKey: dialogUi.getDialogKey,
        getToolbarLabels: (localeMarker) => {
            return getXYPlotToolbarLabels(runtimeApi, localeMarker);
        },
        setVisible: dialogUi.setVisible,
        getDatasetVariables: dataAccess.getDatasetVariables,
        getVariableValues: dataAccess.getVariableValues,
        listDatasetColumns: dataAccess.listDatasetColumns,
        invoke
    });
    const venn = createVennDialogRuntime({
        api: runtimeApi,
        loadTruthTables: truthTables.load,
        listTruthTableNames: truthTables.listAvailableNames
    });
    const fiss = createFissDialogRuntime({
        api: runtimeApi,
        invoke
    });
    let vennWorkspaceWatcherAttached = false;
    let fissWorkspaceWatcherAttached = false;

    truthTables.registerObjectSource();
    registerObjectBindings({
        api,
        runtimeApi,
        context,
        bindTruthTableSource: truthTables.bindSource,
        getDatasetVariables: dataAccess.getDatasetVariables
    });
    registerRuntimeProxyCalls({
        api: runtimeApi,
        invoke
    });

    register(QCA_EXTERNAL_CALLS.GET_TRUTH_TABLE_OPTIONS, (parameters) => {
        return truthTables.getBoundOptions(asString(asPayloadRecord(parameters).name));
    });
    register(QCA_EXTERNAL_CALLS.LIST_TRUTH_TABLES, async () => {
        return await truthTables.load(true);
    });

    register(QCA_EXTERNAL_CALLS.INIT_CALIBRATE_DIALOG, async (parameters) => {
        return await calibration.synchronize({
            ...asPayloadRecord(parameters),
            event: "init"
        });
    });
    register(QCA_EXTERNAL_CALLS.SYNC_CALIBRATE_DIALOG, async (parameters) => {
        return await calibration.synchronize(parameters);
    });
    register(QCA_EXTERNAL_CALLS.VALIDATE_CALIBRATE_DIALOG, async (parameters) => {
        return await calibration.validate(parameters);
    });
    register(QCA_EXTERNAL_CALLS.INIT_CALIBRATE_THRESHOLDS, (parameters) => {
        const context = thresholds.getContext(parameters);

        thresholds.resetState(context.stateKey);

        return null;
    });
    register(QCA_EXTERNAL_CALLS.SAVE_CALIBRATE_THRESHOLDS, (parameters) => {
        const thresholdContext = thresholds.getContext(parameters);
        const state = thresholds.getState(thresholdContext.stateKey);

        state.currentKey = thresholdContext.activeKey;
        state.store[thresholdContext.activeKey] = thresholds.readValues(
            thresholdContext.thresholdInputIds
        );

        return state.store[thresholdContext.activeKey].slice();
    });
    register(QCA_EXTERNAL_CALLS.RESTORE_CALIBRATE_THRESHOLDS, (parameters) => {
        const thresholdContext = thresholds.getContext(parameters);
        const state = thresholds.getState(thresholdContext.stateKey);
        const values = state.store[thresholdContext.activeKey] || [];

        state.currentKey = thresholdContext.activeKey;
        thresholds.applyVisibleValues(
            thresholdContext.thresholdInputIds,
            thresholdContext.visibleThresholdCount,
            values
        );

        return values.slice(0, thresholdContext.visibleThresholdCount);
    });
    register(QCA_EXTERNAL_CALLS.GET_CALIBRATE_THRESHOLD_SPEC, (parameters) => {
        return thresholds.buildSpec(parameters);
    });
    register(QCA_EXTERNAL_CALLS.SET_CALIBRATE_VISIBLE_THRESHOLDS, (parameters) => {
        const payload = asPayloadRecord(parameters);
        const thresholdContext = thresholds.getContext(parameters);
        const values = Array.isArray(payload.values)
            ? payload.values.map(asString)
            : [];

        thresholds.applyVisibleValues(
            thresholdContext.thresholdInputIds,
            thresholdContext.visibleThresholdCount,
            values
        );

        return values.slice(0, thresholdContext.visibleThresholdCount);
    });
    register(QCA_EXTERNAL_CALLS.INSERT_CALIBRATE_THRESHOLD_VALUE, (parameters) => {
        return thresholds.buildInsertion(parameters);
    });
    register(QCA_EXTERNAL_CALLS.RENDER_CALIBRATE_PREVIEW, (parameters) => {
        return calibration.renderPreview(parameters);
    });

    register(QCA_EXTERNAL_CALLS.INIT_XYPLOT_DIALOG, async (parameters) => {
        return await xyPlot.synchronize({
            ...asPayloadRecord(parameters),
            event: "init"
        });
    });
    register(QCA_EXTERNAL_CALLS.SYNC_XYPLOT_DIALOG, async (parameters) => {
        return await xyPlot.synchronize(parameters);
    });

    register(QCA_EXTERNAL_CALLS.RENDER_VENN, (parameters) => {
        return venn.render(parameters);
    });
    register(QCA_EXTERNAL_CALLS.INIT_VENN_DIALOG, async (parameters) => {
        const payload = asPayloadRecord(parameters);
        const truthTableSelect = asString(payload.truthTableSelect);

        venn.attachInputBlur(payload.customInput);

        if (truthTableSelect) {
            await venn.refreshTruthTableSelect(payload);

            if (!vennWorkspaceWatcherAttached) {
                vennWorkspaceWatcherAttached = true;
                context.objects?.events?.on?.("workspaceDataUpdated", () => {
                    void venn.refreshTruthTableSelect(payload).then(() => {
                        return venn.sync(payload);
                    });
                });
            }
        }

        return await venn.sync(payload);
    });
    register(QCA_EXTERNAL_CALLS.SYNC_VENN_DIALOG, (parameters) => {
        return venn.sync(parameters);
    });

    register(QCA_EXTERNAL_CALLS.INIT_FISS_DIALOG, async (parameters) => {
        const payload = asPayloadRecord(parameters);
        const state = await fiss.synchronize({
            ...payload,
            event: "init"
        });

        if (!fissWorkspaceWatcherAttached) {
            fissWorkspaceWatcherAttached = true;
            context.objects?.events?.on?.("workspaceDataUpdated", () => {
                void fiss.synchronize({
                    ...payload,
                    event: "workspace"
                });
            });
        }

        return state;
    });
    register(QCA_EXTERNAL_CALLS.SYNC_FISS_DIALOG, (parameters) => {
        return fiss.synchronize(parameters);
    });
};


export {
    QCA_EXTERNAL_CALLS as EXTERNAL_CALLS
} from "../external/r/externalCalls";
