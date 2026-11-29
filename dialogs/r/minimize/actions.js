let source_mode = 'tt';
let selected_source = '';
let selected_outcome = '';
let selected_conditions = [];
let result_name = '';
let assign_label_text = '';
let selectionRequest = 0;
const default_data_options = {
  incl1: '1',
  incl0: '',
  priCut: '0',
  nCut: '1',
  negOut: false,
  showCases: false,
  useLetters: false
};
let data_options = default_data_options;

const contradictionChoiceLabel = (() => {
  const assignText = String(getValue(assign_label) || 'Assign').trim().replace(/:$/, '');
  if (assignText === 'Zuweisen') return 'W';
  if (assignText === 'Przypisz') return 'S';
  if (assignText === 'Ανάθεση') return 'Α';
  return 'C';
})();

const toVisibleIncludeValues = (values) => ['?', contradictionChoiceLabel].filter((item) => {
  if (!Array.isArray(values)) return false;
  if (item === '?') return values.includes('?');
  return values.includes('C') || values.includes(contradictionChoiceLabel);
});

const getIncludeValues = () => {
  const values = getSelected(choice1);
  if (!Array.isArray(values)) return [];
  // Choice selections can carry a sort direction even for these unordered labels.
  const selected = values.map((value) => value.replace(/:(asc|desc)$/i, ''));
  return ['?', 'C'].filter((item) => {
    if (item === '?') return selected.includes('?');
    return selected.includes('C') || selected.includes(contradictionChoiceLabel);
  });
};

const setIncludeValues = (values) => {
  setSelected(choice1, toVisibleIncludeValues(['?', 'C'].filter((item) => Array.isArray(values) && values.includes(item))));
};

const applyLocalizedIncludeChoices = () => {
  const selected = getIncludeValues();
  setValue(choice1, ['?', contradictionChoiceLabel]);
  setSelected(choice1, toVisibleIncludeValues(selected));
};

const normalizeConditionList = (value) => {
  if (Array.isArray(value)) return value.map((item) => String(item || '').trim()).filter(Boolean);
  const text = String(value || '').trim();
  return text ? text.split(',').map((item) => item.trim()).filter(Boolean) : [];
};

const displayOptions = (options) => {
  setValue(incl_1, options.incl1 ?? '');
  setValue(incl_0, options.incl0 ?? '');
  setValue(pri_cut, options.priCut ?? '');
  setValue(n_cut, options.nCut ?? '');
  setValue(neg_out, options.negOut === true);
  setValue(show_cases, options.showCases === true);
  setValue(checkbox1, options.useLetters === true);
};

const syncTruthTableSelections = (options) => {
  const outcome = String(options.outcome || '').trim();
  const conditions = normalizeConditionList(options.conditions);
  displayOptions(options);
  selected_outcome = outcome;
  selected_conditions = conditions;
  setValue(c_outcome, selected_outcome ? [selected_outcome] : []);
  setSelected(c_outcome, selected_outcome ? [selected_outcome] : []);
  setValue(c_conditions, conditions);
  setSelected(c_conditions, conditions);
};

// Optional arguments share lines up to this width, so a command with many
// settings stays compact instead of running down the screen.
const PACKED_WIDTH = 75;

const packArguments = (args) => {
  const lines = [];

  args.forEach((arg) => {
    const last = lines.length ? lines[lines.length - 1] : '';
    const joined = last ? last + ', ' + arg : arg;

    if (last && joined.length <= PACKED_WIDTH) {
      lines[lines.length - 1] = joined;
    } else {
      lines.push(arg);
    }
  });

  return lines;
};

// Minimizing a dataset needs to be told what to explain; minimizing a truth
// table already knows, because the truth table carries it.
const datasetArguments = () => {
  if (source_mode !== 'data') return { mandatory: [], optional: [] };

  const mandatory = [];
  const optional = [];

  if (selected_outcome) {
    mandatory.push('outcome = "' + (isChecked(neg_out) ? '~' : '') + selected_outcome + '"');
  }

  if (selected_conditions.length) {
    mandatory.push('conditions = "' + selected_conditions.join(', ') + '"');
  }

  if (isChecked(show_cases)) optional.push('show.cases = TRUE');
  if (isChecked(checkbox1)) optional.push('use.letters = TRUE');

  const incl_1_value = String(getValue(incl_1) || '').trim() || '1';
  const incl_0_value = String(getValue(incl_0) || '').trim();
  if (incl_1_value !== '1' || incl_0_value) {
    optional.push(incl_0_value
      ? 'incl.cut = "' + incl_1_value + ', ' + incl_0_value + '"'
      : 'incl.cut = ' + incl_1_value);
  }

  const pri_cut_value = String(getValue(pri_cut) || '').trim();
  if (pri_cut_value && pri_cut_value !== '0') optional.push('pri.cut = ' + pri_cut_value);

  const n_cut_value = String(getValue(n_cut) || '').trim() || '1';
  if (n_cut_value !== '1') optional.push('n.cut = ' + n_cut_value);

  return { mandatory, optional };
};

const usesSolutionDepth = (has_remainders) => has_remainders && Number(getValue(input2)) > 0;

const buildCommand = () => {
  const source_name = selected_source || (source_mode === 'tt' ? '<tt>' : '<dataset>');
  const from_dataset = datasetArguments();

  // Only the settings that differ from the R defaults are written out.
  const optional = from_dataset.optional.slice();

  const include_values = getIncludeValues();
  const has_remainders = include_values.includes('?');
  if (include_values.length) optional.push('include = "' + include_values.join(', ') + '"');

  const directional_expectations = String(getValue(input4) || '').trim();
  if (directional_expectations && has_remainders) {
    optional.push('dir.exp = "' + directional_expectations + '"');
  }

  if (isChecked(show_details)) optional.push('details = TRUE');
  if (isChecked(max_sol)) optional.push('all.sol = TRUE');
  if (isChecked(row_dom)) optional.push('row.dom = TRUE');

  const pi_cons = String(getValue(input3) || '').trim() || '0';
  if (pi_cons !== '0') optional.push('pi.cons = ' + pi_cons);

  const pi_depth_value = Number(getValue(pi_depth));
  if (has_remainders && pi_depth_value > 0) optional.push('pi.depth = ' + pi_depth_value);

  const sol_cons = String(getValue(input2) || '').trim() || '0';
  if (sol_cons !== '0') optional.push('sol.cons = ' + sol_cons);

  const sol_cov = String(getValue(input1) || '').trim() || '1';
  if (sol_cov !== '1') optional.push('sol.cov = ' + sol_cov);

  const sol_depth_value = Number(getValue(sol_depth));
  if (usesSolutionDepth(has_remainders) && sol_depth_value > 0) optional.push('sol.depth = ' + sol_depth_value);

  const command = call('minimize', [
    source_name,
    from_dataset.mandatory,
    packArguments(optional)
  ]);

  return (isChecked(assign) && result_name ? result_name + ' <- ' : '') + command;
};

const refresh = () => {
  if (isChecked(assign)) {
    show(object_name);
    setValue(assign_label, assign_label_text + ':');
    result_name = String(getValue(object_name) || '').trim();
  } else {
    hide(object_name);
    if (!assign_label_text) assign_label_text = String(getValue(assign_label) || 'Assign');
    setValue(assign_label, assign_label_text);
    result_name = '';
  }

  if (source_mode === 'data') {
    enable(c_outcome);
    enable(c_conditions);
    enable(incl_1);
    enable(incl_0);
    enable(pri_cut);
    enable(n_cut);
    enable(neg_out);
    enable(checkbox1);
    enable(show_cases);
  } else {
    disable(c_outcome);
    disable(c_conditions);
    disable(incl_1);
    disable(incl_0);
    disable(pri_cut);
    disable(n_cut);
    disable(neg_out);
    disable(checkbox1);
    disable(show_cases);
  }

  const has_remainders = getIncludeValues().includes('?');
  enable(input4, has_remainders);
  enable(pi_depth, has_remainders);
  enable(sol_depth, usesSolutionDepth(has_remainders));

  updateSyntax(buildCommand());
};

enableSearch(c_datasets, c_outcome, c_conditions);
callExternal('rememberVariableSelections', {
  source: c_datasets,
  dependents: [c_outcome, c_conditions]
});
hide(object_name);
assign_label_text = String(getValue(assign_label) || 'Assign');
applyLocalizedIncludeChoices();

const syncDatasetSelections = () => {
  if (selected_source) {
    const variables = listColumns(selected_source);
    setValue(c_outcome, variables);
    setValue(c_conditions, variables);
    selected_outcome = getSelected(c_outcome)[0] || '';
    selected_conditions = getSelected(c_conditions);
  } else {
    clearContent(c_outcome, c_conditions);
    selected_outcome = '';
    selected_conditions = [];
  }
};

const storeDataOptions = () => {
  data_options = {
    incl1: String(getValue(incl_1) || '').trim() || '1',
    incl0: String(getValue(incl_0) || '').trim(),
    priCut: String(getValue(pri_cut) || '').trim(),
    nCut: String(getValue(n_cut) || '').trim() || '1',
    negOut: isChecked(neg_out),
    showCases: isChecked(show_cases),
    useLetters: isChecked(checkbox1)
  };
};

source_mode = isChecked(r_truthtable) ? 'tt' : 'data';
const sourceBinding = bindObjects({ dialog: 'qca.minimize', datasets: c_datasets });
refresh();

onChange(radiogroup1, async () => {
  const next_mode = isChecked(r_truthtable) ? 'tt' : 'data';
  if (next_mode === source_mode) {
    refresh();
    return;
  }

  if (source_mode === 'data') storeDataOptions();
  source_mode = next_mode;
  selected_source = '';
  selected_outcome = '';
  selected_conditions = [];
  clearContent(c_datasets, c_outcome, c_conditions);

  if (source_mode === 'data') displayOptions(data_options);
  await sourceBinding.refresh();
  refresh();
});

onChange(c_datasets, async () => {
  const request = ++selectionRequest;
  clearError(c_datasets);
  selected_source = getSelected(c_datasets)[0] || '';
  selected_outcome = '';
  selected_conditions = [];

  if (source_mode === 'data') {
    syncDatasetSelections();
  } else {
    const options = selected_source
      ? await callExternal('qca.getTruthTableOptions', { name: selected_source }) : {};
    if (request !== selectionRequest || source_mode !== 'tt') return;
    syncTruthTableSelections(options || {});
  }

  refresh();
});

onChange(c_outcome, () => {
  clearError(c_outcome);
  selected_outcome = getSelected(c_outcome)[0] || '';
  refresh();
});

onChange(c_conditions, () => {
  clearError(c_conditions);
  selected_conditions = getSelected(c_conditions);
  refresh();
});

onChange(assign, refresh);
onChange(object_name, refresh);
onChange(show_details, refresh);
onChange(max_sol, refresh);
onChange(row_dom, refresh);
onChange(neg_out, refresh);
onChange(show_cases, refresh);
onChange(checkbox1, refresh);
onChange(incl_1, refresh);
onChange(incl_0, refresh);
onChange(pri_cut, refresh);
onChange(n_cut, refresh);
onChange(choice1, refresh);
onChange(input4, refresh);
onChange(input1, refresh);
onChange(input2, () => {
  const value = String(getValue(input2) || '').trim();
  if (value && value !== '1') {
    const include_values = getIncludeValues();
    if (!include_values.includes('?')) setIncludeValues(include_values.concat('?'));
  }
  refresh();
});
onChange(input3, () => {
  const value = String(getValue(input3) || '').trim();
  if (value && value !== '1') {
    const include_values = getIncludeValues();
    if (!include_values.includes('?')) setIncludeValues(include_values.concat('?'));
  }
  refresh();
});
onChange(sol_depth, refresh);
onChange(pi_depth, refresh);

onClick(b_run, () => {
  if (!selected_source) {
    addError(c_datasets, source_mode === 'tt' ? 'No truth table selected' : 'No dataset selected');
    return;
  }

  if (source_mode === 'data' && !selected_outcome) {
    addError(c_outcome, 'No outcome selected');
    return;
  }

  if (source_mode === 'data' && !selected_conditions.length) {
    addError(c_conditions, 'No condition(s) selected');
    return;
  }

  if (isChecked(assign) && !String(getValue(object_name) || '').trim()) {
    addError(object_name, 'Object name needed');
    return;
  }

  run(buildCommand());
});

onClick(b_reset, async () => {
  resetDialog();
  data_options = default_data_options;
  clearContent(c_datasets, c_outcome, c_conditions);
  applyLocalizedIncludeChoices();
  source_mode = isChecked(r_truthtable) ? 'tt' : 'data';
  selected_source = '';
  selected_outcome = '';
  selected_conditions = [];
  result_name = '';
  if (source_mode === 'data') displayOptions(data_options);
  await sourceBinding.refresh();
  refresh();
});
