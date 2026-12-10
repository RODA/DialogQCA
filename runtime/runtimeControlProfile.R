qca_error <- function(code) {
    list(ok = FALSE, error = as.character(code))
}


qca_dataset <- function(name) {
    dataset_name <- as.character(name %||% "")

    if (!nzchar(dataset_name)) return(qca_error("missing-workspace-name"))

    if (!exists(dataset_name, envir = .GlobalEnv, inherits = FALSE)) {
        return(qca_error("workspace-object-not-found"))
    }

    value <- tryCatch(
        get(dataset_name, envir = .GlobalEnv, inherits = FALSE),
        error = function(error) error
    )

    if (inherits(value, "error")) return(qca_error(conditionMessage(value)))
    if (!is.data.frame(value)) return(qca_error("workspace-object-not-dataset"))

    list(ok = TRUE, name = dataset_name, value = value)
}


qca_numeric_column <- function(dataset, variable_name) {
    name <- as.character(variable_name %||% "")

    if (!nzchar(name)) return(qca_error("missing-workspace-variable-name"))

    if (!is.element(name, names(dataset))) {
        return(qca_error("workspace-dataset-variable-not-found"))
    }

    value <- tryCatch(dataset[[name]], error = function(error) error)

    if (inherits(value, "error")) return(qca_error(conditionMessage(value)))

    if (inherits(value, "declared") && requireNamespace("declared", quietly = TRUE)) {
        value <- tryCatch(
            declared::undeclare(value, drop = TRUE),
            error = function(error) value
        )
    }

    list(
        ok = TRUE,
        name = name,
        values = suppressWarnings(as.numeric(as.character(value)))
    )
}


qca_numeric_json <- function(values) {
    if (!length(values)) return("[]")

    encoded <- vapply(values, function(value) {
        if (!is.finite(value) || is.na(value)) return("null")

        json_num(value)
    }, character(1))

    paste0("[", paste(encoded, collapse = ","), "]")
}


qca_string_matrix_json <- function(rows) {
    if (!length(rows)) return("[]")

    encoded <- vapply(rows, function(row) {
        json_strv(as.character(row %||% character(0)))
    }, character(1))

    paste0("[", paste(encoded, collapse = ","), "]")
}


qca_calibration_thresholds <- function(params) {
    if (!requireNamespace("QCA", quietly = TRUE)) {
        return(qca_error("package-qca-not-installed"))
    }

    dataset <- qca_dataset(params$name)

    if (!isTRUE(dataset$ok)) return(dataset)

    column <- qca_numeric_column(dataset$value, params$variableName)

    if (!isTRUE(column$ok)) return(column)

    values <- column$values[is.finite(column$values) & !is.na(column$values)]

    if (!length(values)) {
        return(qca_error("No numeric values are available for finding thresholds."))
    }

    # The transport supplies absent numeric fields as NA, including legacy nth.
    count <- params$count
    if (is.null(count) || !length(count) || (length(count) == 1L && is.na(count))) {
        count <- params$nth
    }
    if (is.null(count) || !length(count) || (length(count) == 1L && is.na(count))) {
        count <- 1L
    }
    count <- suppressWarnings(as.numeric(count))

    if (length(count) != 1L || !is.finite(count) ||
        count != trunc(count) || count < 1L || count > 6L) {
        return(qca_error("Choose a whole number of thresholds from 1 to 6."))
    }

    thresholds <- tryCatch(
        QCA::findTh(values, n = as.integer(count)),
        error = function(error) error
    )

    if (inherits(thresholds, "error")) {
        return(qca_error(conditionMessage(thresholds)))
    }

    thresholds <- suppressWarnings(as.numeric(thresholds))
    if (length(thresholds) != count || any(!is.finite(thresholds))) {
        return(qca_error("findTh() did not return the requested number of finite thresholds."))
    }

    result <- list(isNumeric = TRUE, thresholds = thresholds)
    result_json <- paste0(
        "{",
        "\"isNumeric\": true,",
        "\"thresholds\": ", qca_numeric_json(thresholds),
        "}"
    )

    list(ok = TRUE, result = result, result_json = result_json)
}


qca_calibration_arguments <- function(params, values) {
    thresholds <- suppressWarnings(as.numeric(as.character(
        params$thresholds %||% numeric(0)
    )))
    thresholds <- thresholds[is.finite(thresholds)]
    variant <- tolower(trimws(as.character(params$variant %||% "fuzzy")))
    bell <- isTRUE(params$bell)
    required_count <- if (identical(variant, "crisp")) {
        max(1L, length(thresholds))
    } else if (bell) {
        6L
    } else {
        3L
    }

    if (length(thresholds) < required_count) {
        return(qca_error("insufficient-thresholds"))
    }

    if (identical(variant, "crisp")) {
        threshold_argument <- if (length(thresholds) == 1L) {
            thresholds[[1L]]
        } else {
            thresholds
        }
    } else {
        threshold_names <- as.character(params$thresholdNames %||% character(0))
        threshold_names <- threshold_names[
            seq_len(min(length(threshold_names), length(thresholds)))
        ]

        if (!length(threshold_names)) {
            threshold_names <- if (bell) {
                c("e1", "c1", "i1", "i2", "c2", "e2")
            } else {
                c("e", "c", "i")
            }
        }

        threshold_argument <- paste(
            paste0(
                threshold_names[seq_len(length(thresholds))],
                "=",
                thresholds
            ),
            collapse = ", "
        )
    }

    arguments <- list(values, thresholds = threshold_argument)

    if (identical(variant, "crisp")) {
        arguments$type <- "crisp"
        return(list(ok = TRUE, value = arguments))
    }

    if (!isTRUE(params$logistic)) arguments$logistic <- FALSE
    if (isTRUE(params$ecdf)) arguments$ecdf <- TRUE

    idm <- suppressWarnings(as.numeric(params$idm %||% NA_real_))
    below <- suppressWarnings(as.numeric(params$below %||% 1))
    above <- suppressWarnings(as.numeric(params$above %||% 1))

    if (isTRUE(params$logistic) && is.finite(idm) && !is.na(idm)) {
        arguments$idm <- idm
    }

    if (is.finite(below) && !is.na(below)) arguments$below <- below
    if (is.finite(above) && !is.na(above)) arguments$above <- above

    list(ok = TRUE, value = arguments)
}


qca_calibration_preview <- function(params) {
    if (!requireNamespace("QCA", quietly = TRUE)) {
        return(qca_error("package-qca-not-installed"))
    }

    dataset <- qca_dataset(params$name)

    if (!isTRUE(dataset$ok)) return(dataset)

    column <- qca_numeric_column(dataset$value, params$variableName)

    if (!isTRUE(column$ok)) return(column)

    if (!length(column$values)) {
        return(list(
            ok = TRUE,
            result = list(values = numeric(0), rowNames = character(0)),
            result_json = "{\"values\": [], \"rowNames\": []}"
        ))
    }

    arguments <- qca_calibration_arguments(params, column$values)

    if (!isTRUE(arguments$ok)) return(arguments)

    preview <- tryCatch(
        do.call(QCA::calibrate, arguments$value),
        error = function(error) error
    )

    if (inherits(preview, "error")) {
        return(qca_error(conditionMessage(preview)))
    }

    row_names <- rownames(dataset$value)

    if (is.null(row_names) || length(row_names) != length(column$values)) {
        row_names <- as.character(seq_along(column$values))
    }

    values <- suppressWarnings(as.numeric(as.character(preview)))
    result <- list(values = values, rowNames = as.character(row_names))
    result_json <- paste0(
        "{\"values\": ", qca_numeric_json(values),
        ",\"rowNames\": ", json_strv(result$rowNames),
        "}"
    )

    list(ok = TRUE, result = result, result_json = result_json)
}


qca_fit_triplet <- function(x, y, relation) {
    fit <- tryCatch(QCA::pof(x, y, rel = relation), error = function(error) error)

    if (inherits(fit, "error")) {
        return(c(NA_character_, NA_character_, NA_character_))
    }

    values <- if (identical(relation, "suf")) {
        c(fit$incl.cov$inclS, fit$incl.cov$covS, fit$incl.cov$PRI)
    } else {
        c(fit$incl.cov$inclN, fit$incl.cov$covN, fit$incl.cov$RoN)
    }

    formatC(values, format = "f", digits = 3)
}


qca_xyplot_preview <- function(params) {
    if (!requireNamespace("QCA", quietly = TRUE)) {
        return(qca_error("package-qca-not-installed"))
    }

    dataset <- qca_dataset(params$name)

    if (!isTRUE(dataset$ok)) return(dataset)

    x <- qca_numeric_column(dataset$value, params$xVariableName)
    y <- qca_numeric_column(dataset$value, params$yVariableName)

    if (!isTRUE(x$ok)) return(x)
    if (!isTRUE(y$ok)) return(y)

    row_names <- rownames(dataset$value)

    if (is.null(row_names) || length(row_names) != length(x$values)) {
        row_names <- as.character(seq_along(x$values))
    }

    keep <- is.finite(x$values) & !is.na(x$values) &
        is.finite(y$values) & !is.na(y$values)
    x_values <- x$values[keep]
    y_values <- y$values[keep]
    labels <- as.character(row_names)[keep]
    not_x <- 1 - x_values
    not_y <- 1 - y_values
    sufficiency <- list(
        qca_fit_triplet(x_values, y_values, "suf"),
        qca_fit_triplet(not_x, y_values, "suf"),
        qca_fit_triplet(x_values, not_y, "suf"),
        qca_fit_triplet(not_x, not_y, "suf")
    )
    necessity <- list(
        qca_fit_triplet(x_values, y_values, "nec"),
        qca_fit_triplet(not_x, y_values, "nec"),
        qca_fit_triplet(x_values, not_y, "nec"),
        qca_fit_triplet(not_x, not_y, "nec")
    )
    result <- list(
        labels = labels,
        x = x_values,
        y = y_values,
        sufficiency = sufficiency,
        necessity = necessity
    )
    result_json <- paste0(
        "{\"labels\":", json_strv(labels),
        ",\"x\":", qca_numeric_json(x_values),
        ",\"y\":", qca_numeric_json(y_values),
        ",\"sufficiency\":", qca_string_matrix_json(sufficiency),
        ",\"necessity\":", qca_string_matrix_json(necessity),
        "}"
    )

    list(ok = TRUE, result = result, result_json = result_json)
}


qca_truth_table_rows <- function(object) {
    table <- tryCatch(object$tt %||% list(), error = function(error) list())
    data <- tryCatch({
        if (!is.null(dim(table)) && length(colnames(table) %||% character(0))) {
            as.data.frame(table, stringsAsFactors = FALSE)
        } else {
            NULL
        }
    }, error = function(error) NULL)

    ids <- tryCatch({
        as.character(rownames(table) %||% object$id %||% character(0))
    }, error = function(error) character(0))

    out <- tryCatch({
        if (!is.null(data) && is.element("OUT", colnames(data))) {
            as.character(data[, "OUT", drop = TRUE])
        } else if (!is.null(table$OUT)) {
            as.character(table$OUT)
        } else if (!is.null(object$OUT)) {
            as.character(object$OUT)
        } else {
            character(0)
        }
    }, error = function(error) character(0))

    cases <- tryCatch({
        if (!is.null(data) && is.element("cases", colnames(data))) {
            as.character(data[, "cases", drop = TRUE])
        } else {
            as.character(table$cases %||% object$cases %||% character(0))
        }
    }, error = function(error) character(0))

    list(id = ids, out = out, cases = cases)
}


qca_truth_table_json <- function(item) {
    options <- item$options %||% list()
    conditions <- as.character(options$conditions %||% character(0))
    if (length(conditions) == 1L) {
        conditions <- trimws(strsplit(conditions, ",", fixed = TRUE)[[1L]])
    }
    inclusion <- as.character(options$incl.cut %||% character(0))
    inclusion_one <- if (length(inclusion) >= 1L) inclusion[[1L]] else ""
    inclusion_zero <- if (length(inclusion) >= 2L) inclusion[[2L]] else ""

    paste0(
        "{\"name\":", json_str(item$name),
        ",\"options\":{",
        "\"outcome\":", json_str(as.character(options$outcome %||% "")),
        ",\"conditions\":", json_strv(conditions),
        ",\"incl1\":", json_str(inclusion_one),
        ",\"incl0\":", json_str(inclusion_zero),
        ",\"priCut\":", json_str(as.character(options$pri.cut %||% "")),
        ",\"nCut\":", json_str(as.character(options$n.cut %||% "")),
        ",\"negOut\":", json_bool(as.logical(options$neg.out)),
        ",\"showCases\":", json_bool(as.logical(options$show.cases)),
        ",\"useLetters\":", json_bool(as.logical(options$use.letters)),
        "},\"multivalue\":", json_bool(item$multivalue),
        ",\"id\":", json_strv(item$id),
        ",\"out\":", json_strv(item$out),
        ",\"cases\":", json_strv(item$cases),
        "}"
    )
}


# Development snapshots with and without multi-value support share a version.
qca_has_multivalue_induction <- local({
    supported <- NULL
    function() {
        if (is.null(supported)) {
            supported <<- tryCatch({
                QCA::analyticInduction(data.frame(M = 2L, Y = 1L), "Y", "M[2]")
                TRUE
            }, error = function(e) FALSE)
        }
        supported
    }
})

qca_analytic_condition_domains <- function(params) {
    dataset <- qca_dataset(params$name)
    if (!dataset$ok) return(dataset)
    levels <- lapply(dataset$value, function(column) {
        if (!is.numeric(column) || !is.null(dim(column))) return(numeric())
        values <- unique(column[is.finite(column)])
        if (!length(values) || any(values < 0)) return(numeric())
        if (any(values != floor(values))) {
            if (all(values <= 1)) return(c(0, 1))
            return(numeric())
        }
        if (length(values) > 20L) return(numeric())
        sort(values)
    })
    levels <- levels[lengths(levels) > 0L]
    multi_value <- vapply(levels, function(codes) max(codes) > 1, logical(1))
    if (any(multi_value) && !qca_has_multivalue_induction()) {
        levels <- levels[!multi_value]
    }
    outcomes <- names(Filter(function(x) {
        is.numeric(x) && is.null(dim(x)) && length(x) > 0L &&
            all(is.finite(x) & x >= 0 & x <= 1)
    }, dataset$value))
    arguments <- names(formals(QCA::analyticInduction))
    case_reporting <- is.element("show.cases", arguments)
    can_exclude <- is.element("exclude", arguments)
    can_review <- is.element("preview", arguments)
    result <- list(names = names(levels), levels = unname(levels), outcomes = outcomes,
        caseReporting = case_reporting, canExclude = can_exclude, canReview = can_review)
    levels_json <- paste(vapply(levels, qca_numeric_json, character(1)), collapse = ",")
    json <- paste0('{"names":', json_strv(names(levels)),
        ',"levels":[', levels_json, '],"outcomes":', json_strv(outcomes),
        ',"caseReporting":', json_bool(case_reporting), ',"canExclude":', json_bool(can_exclude),
        ',"canReview":', json_bool(can_review), '}')
    list(ok = TRUE, result = result, result_json = json)
}


qca_analytic_configurations <- function(params) {
    review <- tryCatch({
        command <- str2lang(params$code)
        if (!is.call(command) || !identical(command[[1L]], quote(analyticInduction)) ||
            !isTRUE(command$preview)) {
            stop("Expected an analyticInduction configuration preview.")
        }
        command[[1L]] <- quote(QCA::analyticInduction)
        eval(command, .GlobalEnv)
    }, error = function(error) error)
    if (inherits(review, "error")) return(qca_error(conditionMessage(review)))

    minimum <- command$n.cut %||% 1L
    observed <- asplit(review$configurations, 1L)
    coded <- asplit(review$coded, 1L)
    conditions <- colnames(review$configurations)
    json <- paste0('{"conditions":', json_strv(conditions),
        ',"observed":', qca_string_matrix_json(observed),
        ',"coded":', qca_string_matrix_json(coded),
        ',"frequency":', qca_numeric_json(review$frequency),
        ',"cumulative":', qca_numeric_json(review$cumulative),
        ',"exclude":', qca_numeric_json(review$exclude),
        ',"minimum":', json_num(minimum), '}')
    list(ok = TRUE, result = list(conditions = conditions, observed = unname(observed),
        coded = unname(coded), frequency = review$frequency, cumulative = review$cumulative,
        exclude = review$exclude, minimum = minimum), result_json = json)
}


qca_truth_tables <- function() {
    object_names <- tryCatch(
        ls(envir = .GlobalEnv),
        error = function(error) character(0)
    )
    result <- list()

    for (object_name in object_names) {
        if (bindingIsActive(object_name, .GlobalEnv)) next
        object <- tryCatch(
            get(object_name, envir = .GlobalEnv, inherits = FALSE),
            error = function(error) NULL
        )

        if (is.null(object)) next

        classes <- tryCatch(
            as.character(class(object)),
            error = function(error) character(0)
        )

        if (!any(is.element(classes, c("QCA_tt", "tt")))) next

        rows <- qca_truth_table_rows(object)
        result[[length(result) + 1L]] <- list(
            name = object_name,
            options = tryCatch(
                object$options %||% list(),
                error = function(error) list()
            ),
            multivalue = any(object$noflevels > 2L, na.rm = TRUE),
            id = rows$id,
            out = rows$out,
            cases = rows$cases
        )
    }

    result_json <- if (length(result)) {
        paste0(
            "[",
            paste(vapply(result, qca_truth_table_json, character(1)), collapse = ","),
            "]"
        )
    } else {
        "[]"
    }

    list(ok = TRUE, result = result, result_json = result_json)
}


qca_fiss_solution_names <- function() {
    object_names <- tryCatch(
        ls(envir = .GlobalEnv, all.names = TRUE),
        error = function(error) character(0)
    )

    object_names[vapply(object_names, function(object_name) {
        object <- tryCatch(
            get(object_name, envir = .GlobalEnv, inherits = FALSE),
            error = function(error) NULL
        )

        inherits(object, "QCA_min") && length(object$i.sol)
    }, logical(1))]
}


qca_fiss_named_strings <- function(value) {
    if (is.null(value)) return(character(0))

    if (is.list(value)) {
        output <- vapply(value, function(entry) {
            as.character(entry %||% "")[[1L]]
        }, character(1))
        names(output) <- names(value)
        return(output)
    }

    output <- as.character(value)
    names(output) <- names(value)
    output
}


qca_fiss_named_json <- function(value) {
    if (!length(value)) return("{}")

    entries <- vapply(seq_along(value), function(index) {
        paste0(
            json_str(names(value)[index]), ":",
            json_str(as.character(value[index]))
        )
    }, character(1))

    paste0("{", paste(entries, collapse = ","), "}")
}


qca_fiss_candidates_json <- function(candidates) {
    if (!length(candidates)) return("[]")

    entries <- vapply(seq_along(candidates), function(index) {
        paste0(
            "{\"configuration\":", json_str(names(candidates)[index]),
            ",\"terms\":", json_strv(as.character(candidates[[index]])),
            "}"
        )
    }, character(1))

    paste0("[", paste(entries, collapse = ","), "]")
}


qca_fiss_chart <- function(
    object, branch, model, parsimonious = NULL, resolve = NULL, necessity = NULL
) {
    arguments <- list(
        x = object,
        branch = branch,
        model = model
    )

    if (!is.null(parsimonious)) {
        arguments$parsimonious <- parsimonious
    }

    if (
        !is.null(resolve) &&
        is.element("resolve", names(formals(QCA::fissChart)))
    ) {
        arguments$resolve <- resolve
    }

    if (length(necessity)) {
        if (!is.element("necessity", names(formals(QCA::fissChart)))) {
            stop("Necessity markers require a QCA version with fissChart(necessity = ...).",
                call. = FALSE)
        }
        arguments$necessity <- necessity
    }

    do.call(QCA::fissChart, arguments)
}


qca_fiss_condition_labels <- function(
    object, chart, use.labels = isTRUE(as.logical(object$tt$options$use.labels))
) {
    conditions <- rownames(chart$values)

    if (!use.labels) return(conditions)

    categories <- object$tt$categories %||% list()
    vapply(conditions, function(condition) {
        values <- as.character(categories[[condition]] %||% character(0))
        if (length(values) >= 2L && nzchar(values[[2L]])) {
            values[[2L]]
        }
        else {
            condition
        }
    }, character(1))
}


qca_fiss_outcome_label <- function(
    object, chart, use.labels = isTRUE(as.logical(object$tt$options$use.labels))
) {
    outcome <- as.character(chart$outcome %||% object$tt$options$outcome %||% "")[[1L]]
    negated <- isTRUE(chart$neg.out) || startsWith(outcome, "~")
    outcome <- sub("^~", "", outcome)
    if (use.labels) {
        categories <- as.character(
            (object$tt$categories %||% list())[[outcome]] %||% character(0)
        )
        index <- if (negated) 1L else 2L
        if (length(categories) >= index && nzchar(categories[[index]])) {
            return(categories[[index]])
        }
    }

    paste0(if (negated) "~" else "", outcome)
}


qca_fiss_plot_command <- function(
    object_name, object, branch, model, chart, title, legend, labels
) {
    quote_r <- function(value) {
        encodeString(as.character(value), quote = "\"")
    }
    format_call <- function(name, arguments, compact = FALSE) {
        single_line <- paste0(name, "(", paste(arguments, collapse = ", "), ")")
        if (
            (compact || length(arguments) == 1L) &&
            !any(grepl("\n", arguments, fixed = TRUE)) &&
            nchar(single_line) <= 75L
        ) {
            return(single_line)
        }

        paste0(
            name, "(\n",
            paste0("  ", gsub("\n", "\n  ", arguments, fixed = TRUE), collapse = ",\n"),
            "\n)"
        )
    }
    object_reference <- paste(
        deparse(as.name(object_name), width.cutoff = 500L),
        collapse = ""
    )
    chart_args <- object_reference

    # A NULL branch/model is automatic only when there is a single choice.
    if (length(object$i.sol) > 1L) {
        chart_args <- c(chart_args, paste0("branch = ", quote_r(branch)))
    }
    models <- object$i.sol[[branch]]$solution
    if (is.list(models) && length(models) > 1L) {
        chart_args <- c(chart_args, paste0("model = ", model))
    }

    if (any(lengths(chart$candidates) > 1L)) {
        selected <- vapply(unname(chart$parsimonious), quote_r, character(1))
        chart_args <- c(chart_args, paste0(
            "parsimonious = ", format_call("c", selected, compact = TRUE)
        ))
    }

    if (length(chart$necessity)) {
        literals <- vapply(chart$necessity, quote_r, character(1))
        argument <- if (length(literals) == 1L) literals else format_call("c", literals, compact = TRUE)
        chart_args <- c(chart_args, paste0("necessity = ", argument))
    }

    plot_args <- format_call("fissChart", chart_args)
    default_labels <- as.character(chart$condition.labels %||% rownames(chart$values))
    if (!identical(as.character(labels), default_labels)) {
        plot_args <- c(plot_args, paste0(
            "labels = ", format_call("c", vapply(labels, quote_r, character(1)), compact = TRUE)
        ))
    }
    default_title <- paste0(
        "Configurations for ",
        chart$outcome.label %||% paste0(if (isTRUE(chart$neg.out)) "~" else "", chart$outcome)
    )
    if (!identical(as.character(title), as.character(default_title))) {
        plot_args <- c(plot_args, paste0("main = ", quote_r(title)))
    }
    if (!isTRUE(legend)) {
        plot_args <- c(plot_args, "legend = FALSE")
    }

    format_call("plot", plot_args)
}


qca_fiss_dialog_state <- function(params) {
    solution_names <- qca_fiss_solution_names()
    selected_solution <- trimws(as.character(
        params$solutionName %||% params$name %||% ""
    ))

    requested_labels <- params$useLabels
    if (!is.element(selected_solution, solution_names)) {
        if (nzchar(selected_solution)) requested_labels <- NULL
        selected_solution <- if (length(solution_names)) {
            solution_names[[length(solution_names)]]
        } else {
            ""
        }
    }

    requested_title <- as.character(params$title %||% "")[[1L]]
    necessity_input <- trimws(as.character(params$necessity %||% "")[[1L]])
    necessity <- if (nzchar(necessity_input)) {
        # Keep a final empty entry so an incomplete list cannot be exported.
        entries <- strsplit(paste0(necessity_input, ",."), ",", fixed = TRUE)[[1L]]
        trimws(entries[-length(entries)])
    } else {
        character(0)
    }

    empty_result <- function(message = "") {
        result <- list(
            solutionNames = solution_names,
            selectedSolution = selected_solution,
            branches = character(0),
            selectedBranch = "",
            models = character(0),
            selectedModel = "",
            ambiguities = list(),
            selectedAmbiguity = "",
            coreCandidates = character(0),
            selectedCoreTerm = "",
            coreSelections = character(0),
            title = requested_title,
            legend = isTRUE(params$legend),
            useLabels = isTRUE(params$useLabels),
            command = "",
            message = message,
            renderPayload = list(
                kind = "fiss",
                title = requested_title,
                conditions = character(0),
                configurations = character(0),
                expressions = character(0),
                values = list(),
                roles = list(),
                fit = list(),
                solutionFit = numeric(0),
                legend = isTRUE(params$legend),
                message = message
            )
        )

        result_json <- paste0(
            "{\"solutionNames\":", json_strv(result$solutionNames),
            ",\"selectedSolution\":", json_str(result$selectedSolution),
            ",\"branches\":[],\"selectedBranch\":\"\",",
            "\"models\":[],\"selectedModel\":\"\",",
            "\"ambiguities\":[],\"selectedAmbiguity\":\"\",",
            "\"coreCandidates\":[],\"selectedCoreTerm\":\"\",",
            "\"coreSelections\":{},\"title\":", json_str(requested_title), ",",
            "\"legend\":", json_bool(result$legend),
            ",\"useLabels\":", json_bool(result$useLabels),
            ",\"command\":\"\",\"message\":", json_str(message),
            ",\"renderPayload\":{\"kind\":\"fiss\",\"title\":",
            json_str(requested_title), ",",
            "\"conditions\":[],\"configurations\":[],\"expressions\":[],",
            "\"values\":[],\"roles\":[],\"fit\":[],\"solutionFit\":[],",
            "\"legend\":", json_bool(result$legend),
            ",\"message\":", json_str(message), "}}"
        )

        list(ok = TRUE, result = result, result_json = result_json)
    }

    if (!nzchar(selected_solution)) {
        return(empty_result("Create an intermediate QCA solution before opening a Fiss chart."))
    }

    if (
        !requireNamespace("QCA", quietly = TRUE) ||
        !exists("fissChart", envir = asNamespace("QCA"), inherits = FALSE)
    ) {
        return(empty_result("This dialog requires a QCA version that provides fissChart()."))
    }

    object <- tryCatch(
        get(selected_solution, envir = .GlobalEnv, inherits = FALSE),
        error = function(error) NULL
    )
    branches <- names(object$i.sol %||% list())
    selected_branch <- trimws(as.character(params$branch %||% ""))
    if (!is.element(selected_branch, branches)) {
        selected_branch <- if (length(branches)) branches[[1L]] else ""
    }

    branch_solution <- object$i.sol[[selected_branch]]
    models <- branch_solution$solution %||% list()
    if (!is.list(models)) models <- list(models)
    model_names <- paste0("M", seq_along(models))
    selected_model <- trimws(as.character(params$model %||% ""))
    if (!is.element(selected_model, model_names)) {
        selected_model <- if (length(model_names)) model_names[[1L]] else ""
    }
    model_index <- match(selected_model, model_names)

    preview <- tryCatch(
        qca_fiss_chart(
            object,
            branch = selected_branch,
            model = model_index,
            resolve = "first"
        ),
        error = function(error) error
    )
    if (inherits(preview, "error")) {
        state <- empty_result(conditionMessage(preview))
        state$result$branches <- branches
        state$result$selectedBranch <- selected_branch
        state$result$models <- model_names
        state$result$selectedModel <- selected_model
        state$result_json <- sub(
            "\"branches\":[],\"selectedBranch\":\"\",\"models\":[],\"selectedModel\":\"\"",
            paste0(
                "\"branches\":", json_strv(branches),
                ",\"selectedBranch\":", json_str(selected_branch),
                ",\"models\":", json_strv(model_names),
                ",\"selectedModel\":", json_str(selected_model)
            ),
            state$result_json,
            fixed = TRUE
        )
        return(state)
    }

    core_selections <- qca_fiss_named_strings(params$coreSelections)
    selected_terms <- preview$parsimonious
    for (configuration in names(preview$candidates)) {
        proposed <- if (is.element(configuration, names(core_selections))) {
            core_selections[[configuration]]
        } else {
            ""
        }
        if (is.element(proposed, preview$candidates[[configuration]])) {
            selected_terms[[configuration]] <- proposed
        }
    }

    chart <- tryCatch(
        qca_fiss_chart(
            object,
            branch = selected_branch,
            model = model_index,
            parsimonious = selected_terms,
            necessity = necessity
        ),
        error = function(error) error
    )
    if (inherits(chart, "error")) {
        # Keep the selected model and its controls available for correction.
        chart_error <- conditionMessage(chart)
        chart <- preview
    } else {
        chart_error <- ""
    }
    core_selections <- chart$parsimonious
    ambiguous <- chart$candidates[lengths(chart$candidates) > 1L]
    ambiguous_names <- names(ambiguous)
    selected_ambiguity <- trimws(as.character(params$ambiguity %||% ""))
    if (!is.element(selected_ambiguity, ambiguous_names)) {
        selected_ambiguity <- if (length(ambiguous_names)) ambiguous_names[[1L]] else ""
    }
    core_candidates <- if (nzchar(selected_ambiguity)) {
        ambiguous[[selected_ambiguity]]
    } else {
        character(0)
    }
    selected_core <- if (nzchar(selected_ambiguity)) {
        chart$parsimonious[[selected_ambiguity]]
    } else {
        ""
    }
    use_labels <- if (is.null(requested_labels)) {
        isTRUE(as.logical(object$tt$options$use.labels))
    } else {
        isTRUE(requested_labels)
    }
    title <- requested_title
    if (!nzchar(trimws(title))) {
        title <- paste0(
            "Configurations for ", qca_fiss_outcome_label(object, chart, use_labels)
        )
    }
    legend <- isTRUE(params$legend)
    condition_labels <- qca_fiss_condition_labels(object, chart, use_labels)
    configurations <- colnames(chart$values)
    configuration_labels <- as.character(seq_along(configurations))
    fit <- lapply(seq_along(configurations), function(index) {
        row <- chart$fit[index, , drop = FALSE]
        c(
            consistency = as.numeric(row$inclS),
            rawCoverage = as.numeric(row$covS),
            uniqueCoverage = as.numeric(row$covU)
        )
    })
    solution_fit <- c(
        consistency = as.numeric(chart$solution.fit$inclS[[1L]]),
        coverage = as.numeric(chart$solution.fit$covS[[1L]])
    )
    command <- qca_fiss_plot_command(
        selected_solution,
        object,
        selected_branch,
        model_index,
        chart,
        title,
        legend,
        condition_labels
    )
    if (nzchar(chart_error)) command <- ""
    message <- if (length(ambiguous)) {
        "Review the core term for each ambiguous configuration."
    } else {
        "Core conditions have a unique parsimonious match."
    }
    values <- lapply(seq_len(nrow(chart$values)), function(index) {
        unname(chart$values[index, ])
    })
    roles <- lapply(seq_len(nrow(chart$roles)), function(index) {
        unname(chart$roles[index, ])
    })
    render_payload <- list(
        kind = "fiss",
        title = title,
        conditions = if (nzchar(chart_error)) character(0) else condition_labels,
        configurations = configuration_labels,
        expressions = chart$expressions %||% configurations,
        values = values,
        roles = roles,
        fit = fit,
        solutionFit = solution_fit,
        legend = legend,
        message = chart_error
    )
    fit_json <- if (length(fit)) {
        paste0("[", paste(vapply(fit, function(row) {
            paste0(
                "{\"consistency\":", json_num(row[["consistency"]]),
                ",\"rawCoverage\":", json_num(row[["rawCoverage"]]),
                ",\"uniqueCoverage\":",
                if (is.na(row[["uniqueCoverage"]])) "null" else json_num(row[["uniqueCoverage"]]),
                "}"
            )
        }, character(1)), collapse = ","), "]")
    } else {
        "[]"
    }
    payload_json <- paste0(
        "{\"kind\":\"fiss\",\"title\":", json_str(title),
        ",\"conditions\":", json_strv(render_payload$conditions),
        ",\"configurations\":", json_strv(configuration_labels),
        ",\"expressions\":", json_strv(render_payload$expressions),
        ",\"values\":", qca_string_matrix_json(values),
        ",\"roles\":", qca_string_matrix_json(roles),
        ",\"fit\":", fit_json,
        ",\"solutionFit\":{\"consistency\":", json_num(solution_fit[["consistency"]]),
        ",\"coverage\":", json_num(solution_fit[["coverage"]]), "}",
        ",\"legend\":", json_bool(legend),
        ",\"message\":", json_str(chart_error), "}"
    )
    result <- list(
        solutionNames = solution_names,
        selectedSolution = selected_solution,
        branches = branches,
        selectedBranch = selected_branch,
        models = model_names,
        selectedModel = selected_model,
        ambiguities = ambiguous,
        selectedAmbiguity = selected_ambiguity,
        coreCandidates = core_candidates,
        selectedCoreTerm = selected_core,
        coreSelections = core_selections,
        title = title,
        legend = legend,
        necessity = necessity_input,
        necessityLiterals = chart$necessity,
        useLabels = use_labels,
        command = command,
        message = message,
        renderPayload = render_payload
    )
    result_json <- paste0(
        "{\"solutionNames\":", json_strv(solution_names),
        ",\"selectedSolution\":", json_str(selected_solution),
        ",\"branches\":", json_strv(branches),
        ",\"selectedBranch\":", json_str(selected_branch),
        ",\"models\":", json_strv(model_names),
        ",\"selectedModel\":", json_str(selected_model),
        ",\"ambiguities\":", qca_fiss_candidates_json(ambiguous),
        ",\"selectedAmbiguity\":", json_str(selected_ambiguity),
        ",\"coreCandidates\":", json_strv(core_candidates),
        ",\"selectedCoreTerm\":", json_str(selected_core),
        ",\"coreSelections\":", qca_fiss_named_json(core_selections),
        ",\"title\":", json_str(title),
        ",\"necessity\":", json_str(necessity_input),
        ",\"legend\":", json_bool(legend),
        ",\"useLabels\":", json_bool(use_labels),
        ",\"command\":", json_str(command),
        ",\"message\":", json_str(message),
        ",\"renderPayload\":", payload_json,
        "}"
    )

    list(ok = TRUE, result = result, result_json = result_json)
}


qca_fiss_export_pdf <- function(params) {
    state <- qca_fiss_dialog_state(params)
    if (!isTRUE(state$ok)) return(state)

    selection <- state$result
    if (nzchar(selection$renderPayload$message)) {
        return(qca_error(selection$renderPayload$message))
    }
    if (!nzchar(selection$selectedSolution)) {
        return(qca_error(selection$message %||% "missing-intermediate-solution"))
    }

    object <- tryCatch(
        get(selection$selectedSolution, envir = .GlobalEnv, inherits = FALSE),
        error = function(error) error
    )
    if (inherits(object, "error")) return(qca_error(conditionMessage(object)))

    models <- object$i.sol[[selection$selectedBranch]]$solution
    if (!is.list(models)) models <- list(models)
    model <- match(selection$selectedModel, paste0("M", seq_along(models)))
    if (is.na(model)) return(qca_error("missing-intermediate-model"))

    chart <- tryCatch(
        qca_fiss_chart(
            object,
            branch = selection$selectedBranch,
            model = model,
            parsimonious = selection$coreSelections,
            necessity = selection$necessityLiterals
        ),
        error = function(error) error
    )
    if (inherits(chart, "error")) return(qca_error(conditionMessage(chart)))

    labels <- qca_fiss_condition_labels(object, chart, selection$useLabels)
    render <- function(path, width, height) {
        grDevices::pdf(
            path, width = width, height = height,
            onefile = TRUE, paper = "special"
        )
        on.exit(grDevices::dev.off(), add = TRUE)
        graphics::plot(
            chart,
            labels = labels,
            main = selection$title,
            legend = isTRUE(selection$legend)
        )
    }
    probe <- tempfile(fileext = ".pdf")
    target <- tempfile(fileext = ".pdf")
    on.exit(unlink(c(probe, target)), add = TRUE)

    grob <- tryCatch(render(probe, 100, 100), error = function(error) error)
    if (inherits(grob, "error")) return(qca_error(conditionMessage(grob)))

    size <- suppressWarnings(as.numeric(attr(grob, "size")))
    if (length(size) != 2L || any(!is.finite(size)) || any(size <= 0)) {
        return(qca_error("fiss-chart-size-unavailable"))
    }
    size <- ceiling(size * 100) / 100 + 0.02

    output <- tryCatch(
        render(target, size[[1L]], size[[2L]]),
        error = function(error) error
    )
    if (inherits(output, "error")) return(qca_error(conditionMessage(output)))

    bytes <- readBin(target, what = "raw", n = file.info(target)$size)
    hex <- paste(sprintf("%02x", as.integer(bytes)), collapse = "")
    result <- list(
        dataHex = hex,
        width = size[[1L]],
        height = size[[2L]]
    )
    result_json <- paste0(
        "{\"dataHex\":", json_str(hex),
        ",\"width\":", json_num(size[[1L]]),
        ",\"height\":", json_num(size[[2L]]),
        "}"
    )

    list(ok = TRUE, result = result, result_json = result_json)
}


runtime_dispatch_product_method <- function(method, params) {
    switch(method,
        "workspace.analytic_configurations" = qca_analytic_configurations(params),
        "workspace.analytic_condition_domains" = qca_analytic_condition_domains(params),
        "workspace.qca_truth_tables" = qca_truth_tables(),
        "workspace.dataset_calibrate_thresholds" = qca_calibration_thresholds(params),
        "workspace.dataset_calibrate_preview" = qca_calibration_preview(params),
        "workspace.dataset_xyplot_preview" = qca_xyplot_preview(params),
        "workspace.fiss_dialog_state" = qca_fiss_dialog_state(params),
        "workspace.fiss_export_pdf" = qca_fiss_export_pdf(params),
        NULL
    )
}
