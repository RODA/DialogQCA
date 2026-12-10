import type {
    ProfileCustomJSContext
} from "dialogforge/shared/dialog-runtime/renderer/modules/profileCustomJSApi";


export const QCA_EXTERNAL_CALLS = Object.freeze({
    ANALYTIC_CONDITION_DOMAINS: "qca.analyticConditionDomains",
    ANALYTIC_CONFIGURATIONS: "qca.analyticConfigurations",
    SELECT_CONFIGURATION_EXCLUSIONS: "qca.selectConfigurationExclusions",
    REMEMBER_ANALYTIC_SELECTIONS: "qca.rememberAnalyticSelections",
    GET_TRUTH_TABLE_OPTIONS: "qca.getTruthTableOptions",
    LIST_TRUTH_TABLES: "qca.listTruthTables",
    GET_CALIBRATE_THRESHOLDS: "qca.getCalibrateThresholds",
    GET_CALIBRATE_PREVIEW: "qca.getCalibratePreview",
    RENDER_CALIBRATE_PREVIEW: "qca.renderCalibratePreview",
    INIT_CALIBRATE_DIALOG: "qca.initializeCalibrateDialog",
    SYNC_CALIBRATE_DIALOG: "qca.syncCalibrateDialog",
    VALIDATE_CALIBRATE_DIALOG: "qca.validateCalibrateDialog",
    INIT_CALIBRATE_THRESHOLDS: "qca.initializeCalibrateThresholdStore",
    SAVE_CALIBRATE_THRESHOLDS: "qca.saveCalibrateActiveThresholds",
    RESTORE_CALIBRATE_THRESHOLDS: "qca.restoreCalibrateActiveThresholds",
    GET_CALIBRATE_THRESHOLD_SPEC: "qca.getCalibrateActiveThresholdSpec",
    SET_CALIBRATE_VISIBLE_THRESHOLDS: "qca.setCalibrateVisibleThresholdValues",
    INSERT_CALIBRATE_THRESHOLD_VALUE: "qca.insertCalibrateThresholdValueFromPlot",
    GET_XYPLOT_PREVIEW: "qca.getXYPlotPreview",
    INIT_XYPLOT_DIALOG: "qca.initializeXYPlotDialog",
    SYNC_XYPLOT_DIALOG: "qca.syncXYPlotDialog",
    RENDER_VENN: "qca.renderVenn",
    INIT_VENN_DIALOG: "qca.initializeVennDialog",
    SYNC_VENN_DIALOG: "qca.syncVennDialog",
    GET_FISS_DIALOG_STATE: "qca.getFissDialogState",
    EXPORT_FISS_PDF: "qca.exportFissPdf",
    INIT_FISS_DIALOG: "qca.initializeFissDialog",
    SYNC_FISS_DIALOG: "qca.syncFissDialog",

    // Reserved for a future "filter cases" feature. Nothing answers this yet,
    // and the object reference resolver falls back to the plain object name
    // until something does.
    GET_FILTER_STATE: "filter:getState"
});


export const createExternalInvoker = function(context: ProfileCustomJSContext) {
    return async function(
        name: string,
        parameters: Record<string, unknown> = {}
    ): Promise<unknown> {
        const result = await context.coms.invoke(
            "base-app:callDialogExternal",
            name,
            parameters
        );

        const response = result && typeof result === "object"
            ? result as Record<string, unknown>
            : {};

        if (response.status !== "ready") {
            throw new Error(
                String(
                    response.message
                    || `Dialog external call failed: ${name}`
                )
            );
        }

        return response.value;
    };
};
