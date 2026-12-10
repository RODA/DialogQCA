const binding = bindObjects({ datasets: c_datasets });
enableSearch(c_datasets, c_outcome, c_condition, c_values);
const assignLabel = String(getValue(assign_label));

const choices = new Map();
let selectedConditions = [];
let currentCondition = '';
let domains = new Map();
let datasetName = '';
let revision = 0;
let domainsReady = false;
let caseReporting = false;
let canExclude = false;
let canReview = false;
let reviewing = false;
let renderingConditions = false;
let renderingValues = false;

// Keep ordinary R names readable and quote literal workspace names when needed.
const symbol = name => {
  if (/^(?:[a-zA-Z]|\.(?!\d))[\w.]*$/.test(name) &&
      !/^(?:if|else|repeat|while|function|for|in|next|break|TRUE|FALSE|NULL|Inf|NaN|NA(?:_integer_|_real_|_complex_|_character_)?)$/.test(name)) {
    return name;
  }
  return '`' + name.replace(/[\\`]/g, '\\$&') + '`';
};

const buildCommand = (reportErrors = false, preview = false) => {
  const invalid = (control, message) => {
    if (reportErrors) addError(control, message);
    return '';
  };

  const dataset = getSelected(c_datasets)[0];
  if (!dataset) return invalid(c_datasets, 'Select a dataset.');
  const outcome = getSelected(c_outcome)[0];
  if (!outcome) return invalid(c_outcome, 'Select an outcome.');

  const conditions = [];
  for (const name of selectedConditions) {
    const selection = choices.get(name);
    if (!selection?.length) continue;
    if (!/^[A-Za-z][A-Za-z0-9_.]*$/.test(name)) {
      return invalid(c_condition, 'Condition names must start with a letter and contain only letters, digits, dots or underscores.');
    }
    const levels = domains.get(name);
    conditions.push(selection.length === levels.length ? name : name + '[' + selection.join(',') + ']');
  }
  if (!conditions.length) return invalid(c_condition, 'Select at least one condition.');

  const reference = getReference(c_datasets);
  const args = [
    reference === dataset ? symbol(dataset) : reference,
    'outcome = ' + JSON.stringify(outcome),
    'conditions = ' + JSON.stringify(conditions.join(', '))
  ];

  const membership = String(getValue(incl_cut)).trim();
  const frequency = String(getValue(n_cut)).trim();
  const decimal = /^[+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
  if (!decimal.test(membership) || Number(membership) > 1) {
    return invalid(incl_cut, 'Enter an outcome membership from 0 to 1.');
  }
  if (!decimal.test(frequency) || !Number.isSafeInteger(Number(frequency)) || Number(frequency) < 1) {
    return invalid(n_cut, 'Enter a positive whole number of cases.');
  }

  if (Number(membership) !== 1) args.push('incl.cut = ' + Number(membership));
  if (Number(frequency) !== 1) args.push('n.cut = ' + Number(frequency));

  const excluded = String(getValue(exclude) || '').trim();
  if (canExclude && excluded) {
    if (/['"`‘’“”]/.test(excluded)) {
      return invalid(exclude, 'Enter the exclusion without quotation marks.');
    }
    if (/^\d+(?:\s*,\s*\d+)+$/.test(excluded)) {
      args.push('exclude = c(' + excluded.split(/\s*,\s*/).join(', ') + ')');
    } else {
      let depth = 0;
      for (const ch of excluded) {
        if (ch === '(' || ch === '[') depth++;
        if (ch === ')' || ch === ']') depth--;
        if (ch === ',' && depth === 0) {
          return invalid(exclude, 'Enter row numbers separated by commas, one expression, or an object name.');
        }
      }
      args.push('exclude = ' + excluded);
    }
  }
  if (preview) return call('analyticInduction', [...args, 'preview = TRUE']);
  if (caseReporting && isChecked(show_cases)) {
    args.push('show.cases = TRUE');
  }

  const saveResult = isChecked(assign);
  const result = saveResult ? String(getValue(object_name) || '').trim() : '';
  if (saveResult && !result && reportErrors) return invalid(object_name, 'Object name needed');
  return (result ? symbol(result) + ' <- ' : '') + call('analyticInduction', args);
};

const refresh = () => {
  enable(b_review, domainsReady && !reviewing);
  enable(exclude_label, canExclude);
  enable(exclude, canExclude);
  enable(show_cases, caseReporting);
  enable(show_cases_label, caseReporting);
  const saveResult = isChecked(assign);
  show(object_name, saveResult);
  setValue(assign_label, saveResult ? assignLabel + ':' : assignLabel);
  clearError(b_review, exclude, c_datasets, c_outcome, c_condition, incl_cut, n_cut, object_name);
  updateSyntax(buildCommand());
};

const renderValues = () => {
  const name = currentCondition;
  const selection = choices.get(name) || [];
  renderingValues = true;
  try {
    setValue(c_values, domains.get(name) || []);
    setSelected(c_values, selection);
  } finally {
    renderingValues = false;
  }
};

const renderConditions = () => {
  const outcome = getSelected(c_outcome)[0];
  choices.delete(outcome);
  selectedConditions = selectedConditions.filter(name => name !== outcome && domains.has(name));
  if (!selectedConditions.includes(currentCondition)) currentCondition = '';
  const rows = (datasetName ? listColumns(datasetName) : []).map(column => ({
    ...column,
    enabled: column.name !== outcome && domains.has(column.name)
  }));
  renderingConditions = true;
  try {
    setValue(c_condition, rows);
    setSelected(c_condition, selectedConditions);
  } finally {
    renderingConditions = false;
  }
  renderValues();
  refresh();
};

const rememberSelections = () => callExternal('qca.rememberAnalyticSelections', {
  dataset: datasetName,
  selection: {
    outcome: getSelected(c_outcome)[0] || '',
    condition: currentCondition,
    conditions: selectedConditions,
    values: [...choices]
  }
});

const loadConditions = async () => {
  const request = ++revision;
  const dataset = getSelected(c_datasets)[0] || '';
  if (dataset !== datasetName || !dataset) {
    datasetName = dataset;
    domainsReady = false;
    choices.clear();
    domains.clear();
    caseReporting = false;
    canExclude = false;
    canReview = false;
    setValue(c_outcome, []);
    renderConditions();
  }
  if (!dataset) return;
  let result;
  try {
    result = await callExternal('qca.analyticConditionDomains', { dataset });
  } catch (error) {
    if (request === revision) {
      domainsReady = false;
      caseReporting = false;
      canExclude = false;
      canReview = false;
      domains.clear();
      choices.clear();
      renderConditions();
      addError(c_datasets, String(error.message || error));
    }
    return;
  }
  if (request !== revision) return;
  const remembered = domainsReady ? undefined : result?.selection;
  const previousOutcome = remembered?.outcome ?? getSelected(c_outcome)[0];
  domainsReady = false;
  const columns = listColumns(dataset);
  caseReporting = result?.caseReporting === true;
  canExclude = result?.canExclude === true;
  canReview = result?.canReview === true;
  const outcomes = new Set(result?.outcomes || []);
  setValue(c_outcome, columns.map(column => ({ ...column, enabled: outcomes.has(column.name) })));
  setSelected(c_outcome, outcomes.has(previousOutcome) ? [previousOutcome] : []);
  const available = new Set(columns
    .filter(column => column.enabled !== false)
    .map(column => column.name));
  domains = new Map((result?.names || [])
    .map((name, i) => [name, result.levels[i].map(String)])
    .filter(([name]) => available.has(name)));
  const selections = remembered?.values || [...choices];
  choices.clear();
  for (const [name, selection] of selections) {
    const retained = (domains.get(name) || []).filter(level => selection.includes(level));
    if (retained.length) choices.set(name, retained);
  }
  if (remembered) {
    selectedConditions = [...remembered.conditions];
    currentCondition = remembered.condition;
  }
  domainsReady = true;
  renderConditions();
};

onChange(c_values, () => {
  if (!domainsReady || renderingValues) return;
  const name = currentCondition;
  if (!domains.has(name)) return;
  const selected = new Set(getSelected(c_values));
  const selection = domains.get(name).filter(level => selected.has(level));
  if (selection.length) choices.set(name, selection);
  else choices.delete(name);
  refresh();
  return rememberSelections();
});

onChange(c_datasets, loadConditions);
onChange(c_outcome, () => {
  if (!domainsReady) return;
  renderConditions();
  return rememberSelections();
});
onChange(c_condition, () => {
  if (!domainsReady || renderingConditions) return;
  const selected = getSelected(c_condition);
  const added = selected.filter(name => !selectedConditions.includes(name));
  if (!added.length && selected.length === selectedConditions.length) return;
  selectedConditions = selectedConditions.filter(name => selected.includes(name)).concat(added);
  currentCondition = added.at(-1) || '';
  renderValues();
  refresh();
  return rememberSelections();
});
for (const control of [incl_cut, n_cut, exclude, show_cases, assign, object_name]) onChange(control, refresh);

onClick(b_review, async () => {
  if (!canReview) {
    showMessage('Review configurations', 'Update QCA and restart R to review configurations. The loaded analyticInduction() lacks the preview argument.', 'info');
    return;
  }
  const command = buildCommand(true, true);
  if (!command || reviewing) return;
  reviewing = true;
  enable(b_review, false);
  clearError(b_review);
  try {
    const preview = await callExternal('qca.analyticConfigurations', { code: command });
    if (command !== buildCommand(false, true)) return;
    const selection = await callExternal('qca.selectConfigurationExclusions', preview);
    if (typeof selection === 'string' && command === buildCommand(false, true)) {
      setValue(exclude, selection);
      refresh();
    }
  } catch (error) {
    addError(b_review, String(error.message || error));
  } finally {
    reviewing = false;
    enable(b_review, domainsReady);
  }
});

onClick(b_run, () => {
  const command = buildCommand(true);
  if (command) run(command);
});

onClick(b_reset, async () => {
  ++revision;
  domainsReady = false;
  choices.clear();
  selectedConditions = [];
  currentCondition = '';
  resetDialog();
  refresh();
  await callExternal('qca.rememberAnalyticSelections', { reset: true });
  await binding.refresh();
  await loadConditions();
});
loadConditions();
