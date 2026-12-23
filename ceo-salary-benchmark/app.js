(() => {
  "use strict";

  const appBaseUrl = new URL(".", document.currentScript?.src || window.location.href);
  let appBase = document.querySelector("base");
  if (!appBase) {
    appBase = document.createElement("base");
    appBase.dataset.runtimeAppBase = "";
    document.head.prepend(appBase);
  }
  appBase.href = appBaseUrl.href;

  const DATA = window.CEO_BENCHMARK_DATA;
  if (!DATA) throw new Error("Benchmark data did not load.");
  const PREDICTIVE_MODEL = DATA.predictiveModel;
  if (!PREDICTIVE_MODEL || PREDICTIVE_MODEL.schemaVersion !== 3 || PREDICTIVE_MODEL.training?.rpExcluded !== true) {
    throw new Error("Validated predictive-model data did not load.");
  }
  if (!Array.isArray(PREDICTIVE_MODEL.training.records)) {
    throw new Error("Predictive-model training-record provenance did not load.");
  }
  const MODEL_TRAINING_BY_ID = new Map(PREDICTIVE_MODEL.training.records.map((record) => [record.id, record]));
  if (MODEL_TRAINING_BY_ID.size !== PREDICTIVE_MODEL.training.records.length) {
    throw new Error("Predictive-model training-record IDs are not unique.");
  }

  const $ = (selector) => document.querySelector(selector);
  const SVG_NS = "http://www.w3.org/2000/svg";
  const money = (value) => value == null || !Number.isFinite(value)
    ? "—"
    : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
  const compactMoney = (value) => value == null || !Number.isFinite(value)
    ? "—"
    : value >= 1_000_000
      ? `$${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`
      : `$${Math.round(value / 1_000)}K`;
  const compactCurrency = (value, currency = "USD") => {
    if (value == null || !Number.isFinite(value)) return "—";
    const symbol = { USD: "$", GBP: "£", EUR: "€" }[currency] || `${currency} `;
    if (Math.abs(value) >= 1_000_000) return `${symbol}${(value / 1_000_000).toFixed(Math.abs(value) >= 10_000_000 ? 0 : 1)}M`;
    if (Math.abs(value) >= 1_000) return `${symbol}${Math.round(value / 1_000)}K`;
    return `${symbol}${Number.isInteger(value) ? value : value.toFixed(2)}`;
  };
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  // Provisional post-freeze scores carry many decimals; frozen scores use at most one.
  const formatScore = (value) => value == null ? "—" : String(Number(Number(value).toFixed(1)));
  // Earlier shared states omitted the RP defaults. Keep their meaning unless the
  // visitor explicitly requests a different profile; new unqualified visits are generic.
  const profileParameters = new URLSearchParams(window.location.search);
  let legacyRpState = false;
  if (!profileParameters.has("profile") && profileParameters.has("s")) {
    try {
      const payload = decodeUrlState(profileParameters.get("s"));
      legacyRpState = payload && typeof payload === "object" && (payload.v == null || payload.v <= 10);
    } catch { /* The existing shared-state error handler reports invalid payloads. */ }
  }
  const RP_MODE = profileParameters.get("profile")?.toUpperCase() === "RP" || legacyRpState;
  /** @param {string} rp @param {string} generic */
  const profileCopy = (rp, generic) => RP_MODE ? rp : generic;
  /** @param {string | undefined} text */
  const omitProfileProse = (text) => !RP_MODE && /\bRP\b|Rethink Priorities/i.test(text || "");
  /** @type {Readonly<{ expenses: number, staff: number }>} */
  const WEIGHT_TARGET = Object.freeze(RP_MODE
    ? { expenses: 7_500_000, staff: 57 }
    : { expenses: 10_000_000, staff: 50 });
  if (RP_MODE) {
    for (const [attribute, property] of [["data-rp-text", "textContent"], ["data-rp-tooltip", "data-tooltip"], ["data-rp-label", "aria-label"], ["data-rp-href", "href"]]) {
      document.querySelectorAll(`[${attribute}]`).forEach((element) => {
        const value = /** @type {string} */ (element.getAttribute(attribute));
        if (property === "textContent") element.textContent = value;
        else element.setAttribute(property, value);
      });
    }
  }
  document.documentElement.dataset.benchmarkProfile = RP_MODE ? "RP" : "generic";
  // The protocol pre-registers empirical quantiles and limits the main CEO
  // filing analysis to USD 3M-35M; links from earlier URL versions keep their defaults.
  const DEFAULT_FIT = "empirical";
  const LEGACY_DEFAULT_FIT = "lognormal";
  const CEO_DEFAULT_EXPENSE_BAND = Object.freeze({ low: 3_000_000, high: 35_000_000 });
  const AUTO_WEIGHT_TARGET = Object.freeze(RP_MODE ? {
    expenses: Number(DATA.rpReference?.expenses),
    staff: Number(DATA.rpReference?.staff),
  } : { ...WEIGHT_TARGET });
  if (!(AUTO_WEIGHT_TARGET.expenses > 0) || !(AUTO_WEIGHT_TARGET.staff > 0)) {
    throw new Error("The automatic-weight scale profile is unavailable.");
  }
  const AUTO_WEIGHT_TOOLTIP = `Automatic weights never use salary. Form 990 records receive more weight when their reported expenses and employee counts are closer to ${RP_MODE ? "RP's Form 990 values" : "the illustrative reference"} (${compactMoney(AUTO_WEIGHT_TARGET.expenses)} and ${AUTO_WEIGHT_TARGET.staff} employees). Job postings use a separate similarity score based only on non-pay information. Missing organization-size information reduces a record's weight. The target effective sample size controls how concentrated the Form 990 weights may become; pay-source balancing and your adjustments are applied afterward.`;
  const MODEL_PROFILE_DEFAULTS = Object.freeze(RP_MODE ? Object.fromEntries([
    "expenses", "revenue", "staff", "highest_other_base", "focus_area", "ea_relationship",
    "organization_type", "title_group", "location_scope", "remote_category", "fiscal_sponsor_category",
  ].map((key) => [key, PREDICTIVE_MODEL.rpProfile[key]])) : {
    expenses: 10_000_000, revenue: 10_000_000, staff: 50, highest_other_base: 150_000,
    focus_area: "__average__", ea_relationship: "Functional overlap",
    organization_type: "__average__", title_group: "CEO", location_scope: "__average__",
    remote_category: "__average__", fiscal_sponsor_category: "__average__",
  });
  const DEFAULT_POSITION = Object.freeze({
    key: "ceo", label: "CEO", pageLabel: "CEO", defaultMeasure: "base",
    description: "Reviewed CEO pay benchmark using Form 990 filings and job postings.",
  });
  const POSITION_CATALOG = (() => {
    const supplied = Array.isArray(DATA.positionCatalog) ? DATA.positionCatalog : [];
    const catalog = supplied.some((position) => position.key === "ceo")
      ? supplied
      : [DEFAULT_POSITION, ...supplied];
    const byKey = new Map();
    catalog.filter((position) => position.key === "ceo" || !position.supportLevel || ["primary", "exploratory"].includes(position.supportLevel)).forEach((position) => {
      if (!position?.key || byKey.has(position.key)) throw new Error(`Invalid or duplicate position key: ${position?.key || "blank"}`);
      byKey.set(position.key, {
        ...position,
        label: position.label || position.key,
        pageLabel: position.pageLabel || position.label || position.key,
        defaultMeasure: ["base", "cash", "total"].includes(position.defaultMeasure)
          ? position.defaultMeasure : position.key === "ceo" ? "base" : "cash",
      });
    });
    if (!byKey.has("ceo")) byKey.set("ceo", DEFAULT_POSITION);
    return [byKey.get("ceo"), ...[...byKey.values()].filter((position) => position.key !== "ceo")];
  })();
  const POSITION_BY_KEY = new Map(POSITION_CATALOG.map((position) => [position.key, position]));
  const POOLED_POSITION_PARENT = new Map(POSITION_CATALOG.flatMap((position) =>
    (position.memberPositionKeys || []).map((key) => [key, position.key])));
  const EXECUTIVE_POSITION_KEYS = ["operations_leadership", "finance_leadership", "legal_leadership", "chief_of_staff",
    "people_leadership", "research_leadership", "program_leadership", "development_leadership",
    "communications_leadership", "policy_leadership", "managing_director", "executive_vice_president", "senior_vice_president", "vice_president"];
  const otherPositions = POSITION_CATALOG.filter((p) => p.key !== "ceo" && !POOLED_POSITION_PARENT.has(p.key) && !EXECUTIVE_POSITION_KEYS.includes(p.key));
  const POSITION_MENU_GROUPS = [
    ["Executive leadership", EXECUTIVE_POSITION_KEYS.map((key) => {
      if (!POSITION_BY_KEY.has(key)) throw new Error(`Missing menu position: ${key}`);
      return POSITION_BY_KEY.get(key);
    })],
    ["Managers", otherPositions.filter((p) => p.menuGroup === "Managers")],
    ["Research and specialists", otherPositions.filter((p) => p.menuGroup !== "Managers")],
  ];
  const SELECTABLE_POSITIONS = [POSITION_BY_KEY.get("ceo"), ...POSITION_MENU_GROUPS.flatMap(([, positions]) => positions)];
  const POSITION_ROUTE_KEY_BY_SLUG = new Map(
    POSITION_CATALOG.map((position) => [`${position.key.replaceAll("_", "-")}-salary-benchmark`, position.key]),
  );

  function positionRouteSlug(key) {
    if (!POSITION_BY_KEY.has(key)) throw new Error(`No public route for position: ${key}`);
    return `${key.replaceAll("_", "-")}-salary-benchmark`;
  }

  function positionRoutePath(key) {
    return `/${positionRouteSlug(key)}/`;
  }

  function positionFromPath(pathname) {
    const segments = String(pathname || "").split("/").filter(Boolean);
    if (segments.at(-1) === "index.html") segments.pop();
    return POSITION_ROUTE_KEY_BY_SLUG.get(segments.at(-1) || "") || "";
  }

  const INITIAL_ROUTE_POSITION = positionFromPath(window.location.pathname);
  const USE_SEMANTIC_POSITION_ROUTES = /^https?:$/.test(window.location.protocol)
    && Boolean(INITIAL_ROUTE_POSITION);
  const STANDALONE_ROUTE_PATH = window.location.pathname;

  function positionDefinition(key = state.position) {
    return POSITION_BY_KEY.get(key) || POSITION_BY_KEY.get("ceo") || DEFAULT_POSITION;
  }

  const canonicalPositionIncumbents = new Map(Object.values(DATA.positionObservations || {}).flat().map((row) => [row.id, row]));

  function pooledPositionRows(key, getter) {
    const unique = new Map();
    positionDefinition(key).memberPositionKeys.flatMap((member) => getter(member)).forEach((row) => {
      const previous = unique.get(row.id);
      const included = row.defaultIncluded && (!previous || previous.defaultIncluded);
      const chosen = previous && (!previous.defaultIncluded || row.defaultIncluded) ? previous : row;
      unique.set(row.id, { ...chosen, defaultIncluded: included,
        structurallyClean: chosen.structurallyClean && included,
        analysisStatus: [previous?.analysisStatus, row.analysisStatus].includes("excluded") ? "excluded" : chosen.analysisStatus,
        sensitivityOnlyReason: previous?.sensitivityOnlyReason || row.sensitivityOnlyReason,
        highestPaidOtherEmployee40h: undefined, highestPaidOtherEmployee: undefined, otherPayDisclosure: undefined });
    });
    return [...unique.values()];
  }

  function positionIncumbents(key = state.position) {
    if (key === "ceo") return DATA.incumbents;
    if (positionDefinition(key).pooled) return pooledPositionRows(key, positionIncumbents);
    const direct = Array.isArray(DATA.positionObservations?.[key]) ? DATA.positionObservations[key] : [];
    const shared = (DATA.positionMemberships?.[key] || []).map((membership) => {
      const row = canonicalPositionIncumbents.get(membership.observationId);
      if (!row) throw new Error(`Missing cross-listed observation: ${membership.observationId}`);
      // Highest-other disclosure was screened against the canonical role family.
      return { ...row, positionKey: key, defaultIncluded: membership.defaultIncluded,
        analysisStatus: membership.defaultIncluded ? row.analysisStatus : "sensitivity_only",
        structurallyClean: membership.defaultIncluded && row.structurallyClean,
        selectionNote: membership.selectionNote,
        sensitivityOnlyReason: membership.defaultIncluded ? "" : membership.selectionNote,
        crossListingReview: membership,
        positionTaxonomy: { ...row.positionTaxonomy, classificationRule: membership.classificationRule,
          methodologyPath: DATA.categoryExplainers.compensationExpansionAuditPath },
        highestPaidOtherEmployee40h: undefined, highestPaidOtherEmployee: undefined, otherPayDisclosure: undefined };
    });
    return direct.concat(shared);
  }

  function positionJobAds(key = state.position) {
    if (key === "ceo") return DATA.jobAds;
    if (positionDefinition(key).pooled) return pooledPositionRows(key, positionJobAds);
    return Array.isArray(DATA.positionJobAds?.[key]) ? DATA.positionJobAds[key] : [];
  }

  function defaultPositionStream(key = state.position) {
    if (key === "ceo") return "incumbents";
    return positionJobAds(key).length ? "combined" : "incumbents";
  }

  function defaultExpenseBand(stream = state.stream, key = state.position) {
    return key === "ceo" && stream === "incumbents" ? CEO_DEFAULT_EXPENSE_BAND : null;
  }

  function activeRpReferences(key = state.position) {
    if (!RP_MODE) return [];
    if (key === "ceo") return DATA.rpReference ? [DATA.rpReference] : [];
    if (positionDefinition(key).pooled) {
      return [...new Map(positionDefinition(key).memberPositionKeys.flatMap((member) => activeRpReferences(member)).map((row) => [row.id, {
        ...row, highestPaidOtherEmployee40h: undefined, highestPaidOtherEmployee: undefined, otherPayDisclosure: undefined,
      }])).values()];
    }
    return Array.isArray(DATA.rpReferencesByPosition?.[key]) ? DATA.rpReferencesByPosition[key] : [];
  }

  const allPositionIncumbents = Object.entries(DATA.positionObservations || {})
    .filter(([key]) => key !== "ceo" && POSITION_BY_KEY.has(key))
    .flatMap(([, positionRows]) => Array.isArray(positionRows) ? positionRows : []);
  const allPositionJobAds = Object.entries(DATA.positionJobAds || {})
    .filter(([key]) => key !== "ceo" && POSITION_BY_KEY.has(key))
    .flatMap(([, positionRows]) => Array.isArray(positionRows) ? positionRows : []);
  const allRowsByStream = {
    incumbents: [...DATA.incumbents, ...allPositionIncumbents],
    jobAds: [...DATA.jobAds, ...allPositionJobAds],
  };
  Object.entries(allRowsByStream).forEach(([stream, streamRows]) => {
    const ids = new Set();
    streamRows.forEach((row) => {
      if (!row?.id || ids.has(row.id)) throw new Error(`Missing or duplicate ${stream} observation id: ${row?.id || "blank"}`);
      ids.add(row.id);
    });
  });

  const state = {
    position: "ceo",
    stream: "incumbents",
    measure: "base",
    inflationAdjusted: true,
    sample: "primary",
    fit: DEFAULT_FIT,
    weightings: new Set(),
    autoTargetEss: 35,
    discreteWeights: {},
    targetExpense: WEIGHT_TARGET.expenses,
    targetStaff: WEIGHT_TARGET.staff,
    expenseBandwidth: 0.7,
    staffBandwidth: 0.7,
    recencyHalfLife: 4,
    bins: 20,
    autoBins: true,
    view: "histogram",
    axisModes: { histogram: "value", scatterX: "value", scatterY: "value" },
    axisScales: { histogram: "linear", scatterX: "log", scatterY: "linear" },
    histogramAxis: { numerator: "salary", denominator: "expenses" },
    scatterXAxis: { numerator: "expenses", denominator: "staff" },
    scatterYAxis: { numerator: "salary", denominator: "expenses" },
    scatterPlotMode: "bivariate",
    modelRobustnessIntervals: false,
    scatterMatrix: { mode: "mixed", correlation: "spearman", scale: "log", features: ["salary", "expenses", "revenue", "staff"] },
    chartColor: "tier",
    showContours: true,
    showJobAdIntervals: true,
    modelMethod: "bayesian",
    modelCompatibilityLevel: 89, modelEffectUnits: "percent", modelFocusWeights: null, modelTarget: "predictive",
    modelUseAdRanges: false,
    modelIncludeHighestOtherPay: true,
    modelProfile: { ...MODEL_PROFILE_DEFAULTS },
    quantileGranularity: "quintiles",
    customQuantiles: "5, 25, 50, 75, 95",
    markCurve: true,
    sortKey: "tier",
    sortDirection: "asc",
    filters: {
      title: null, sourceType: null, tier: null, topic: null, location: null,
      eaAffinity: null, structure: null, remoteCategory: null, fiscalSponsorCategory: null,
    },
    ranges: {
      salary: { min: null, max: null, low: null, high: null },
      expenses: { min: null, max: null, low: null, high: null },
      matchScore: { min: 0, max: 100, low: 0, high: 100 },
    },
    focusedId: "",
    hoverQuantile: null,
  };

  const LAYOUT_STORAGE_KEY = "rp-salary-benchmark.layout.v1";
  const DEFAULT_LAYOUT = Object.freeze({ settings: 0.156, table: 0.348, results: 0.25 });
  const PANEL_MINIMUMS = Object.freeze({
    settings: 218, analysisDesktop: 360, analysisMedium: 420, table: 350,
    chart: 368, results: 112, shortChart: 247, shortCompactChart: 283, shortResults: 60,
  });

  const inclusion = {
    incumbents: new Map(allRowsByStream.incumbents.map((row) => [row.id, Boolean(row.defaultIncluded)])),
    jobAds: new Map(allRowsByStream.jobAds.map((row) => [row.id, Boolean(row.defaultIncluded)])),
  };
  const customWeights = {
    incumbents: new Map(allRowsByStream.incumbents.map((row) => [row.id, 1])),
    jobAds: new Map(allRowsByStream.jobAds.map((row) => [row.id, 1])),
  };
  const modifiedWeightIds = {
    incumbents: new Set(),
    jobAds: new Set(),
  };
  const wikipediaCache = new Map();
  let organizationPreviewHideTimer = 0;
  let helpTooltipGlobalListenersBound = false;
  let activeAxisSelector = "";

  const refs = {
    appShell: $("#app-shell"), settingsPanel: $("#settings-panel"), analysisColumn: $("#analysis-column"),
    chartPanel: $("#chart-panel"), resultsPanel: $("#results-panel"),
    panelResizers: [...document.querySelectorAll(".panel-resizer")],
    appTitle: $("#app-title"), appDescription: $("#app-description"),
    position: $("#position-select"), positionSelectedLabel: $("#position-selected-label"),
    positionDescription: $("#position-description"),
    stream: $("#stream-select"), streamField: $("#stream-field"), streamDescription: $("#stream-description"),
    measure: $("#measure-select"), measureField: $("#measure-field"),
    dollarBasis: [...document.querySelectorAll('input[name="dollar-basis"]')], dollarBasisField: $("#dollar-basis-field"),
    priceBasisStatus: $("#price-basis-status"), sample: $("#sample-select"), sampleField: $("#sample-field"),
    fit: [...document.querySelectorAll('input[name="distribution"]')], distributionField: $("#distribution-field"),
    weightingComponents: [...document.querySelectorAll('.weighting-field input[type="checkbox"]')],
    sizeControls: $("#size-controls"), expenseTargetField: $("#expense-target-field"), staffTargetField: $("#staff-target-field"),
    recencyField: $("#recency-field"), targetExpense: $("#target-expense"), targetStaff: $("#target-staff"),
    expenseBandwidth: $("#expense-bandwidth"), staffBandwidth: $("#staff-bandwidth"), recencyHalfLife: $("#recency-halflife"),
    expenseBandwidthValue: $("#expense-bandwidth-value"), staffBandwidthValue: $("#staff-bandwidth-value"),
    recencyHalfLifeValue: $("#recency-halflife-value"), discreteWeightEditors: $("#discrete-weight-editors"),
    binField: $("#bin-field"), bins: $("#bin-count"), binValue: $("#bin-value"),
    chartViewTabs: [...document.querySelectorAll('.chart-view-tab[data-chart-view]')],
    chartViewTablist: $("#chart-view-tabs"), chartViewContent: $("#chart-view-content"),
    axisModes: {
      histogram: [...document.querySelectorAll('input[name="histogram-axis-mode"]')],
      scatterX: [...document.querySelectorAll('input[name="scatter-x-axis-mode"]')],
      scatterY: [...document.querySelectorAll('input[name="scatter-y-axis-mode"]')],
    },
    axisScales: {
      histogram: [...document.querySelectorAll('input[name="histogram-axis-scale"]')],
      scatterX: [...document.querySelectorAll('input[name="scatter-x-axis-scale"]')],
      scatterY: [...document.querySelectorAll('input[name="scatter-y-axis-scale"]')],
    },
    axisSettings: $("#axis-settings"), histogramAxisSettings: $("#histogram-axis-settings"), scatterAxisSettings: $("#scatter-axis-settings"),
    scatterControls: $("#scatter-controls"), scatterDisplaySettings: $("#scatter-display-settings"),
    contourField: $("#contour-field"), jobAdIntervalField: $("#job-ad-interval-field"),
    chartColor: $("#chart-color"), chartColorField: $("#chart-color-field"), colorDescription: $("#color-description"), showContours: $("#show-contours"),
    weightingField: $("#weighting-field"),
    showJobAdIntervals: $("#show-job-ad-intervals"),
    modelSettings: $("#model-settings"), modelMethod: $("#model-method"),
    modelUseAdRanges: $("#model-use-ad-ranges"), modelAdRangesField: $("#model-ad-ranges-field"),
    modelIncludeHighestOtherPay: $("#model-include-highest-other"),
    modelHighestOtherField: $("#model-highest-other-field"),
    modelResetProfile: $("#model-reset-profile"), modelExpenses: $("#model-expenses"),
    modelRevenue: $("#model-revenue"), modelStaff: $("#model-staff"),
    modelHighestOther: $("#model-highest-other"),
    modelFocus: $("#model-focus"), modelEa: $("#model-ea"), modelOrganizationType: $("#model-organization-type"),
    modelTitle: $("#model-title"), modelLocation: $("#model-location"),
    modelRemote: $("#model-remote"), modelFiscalSponsor: $("#model-fiscal-sponsor"),
    modelCategoryInputs: $("#model-category-inputs"),
    modelSettingsNote: $("#model-settings-note"), modelDiagnostics: $("#model-diagnostics"),
    modelCvError: $("#model-cv-error"), modelCvCoverage: $("#model-cv-coverage"),
    modelProfileSupport: $("#model-profile-support"), modelProfileReasons: $("#model-profile-reasons"),
    modelTrainingCount: $("#model-training-count"),
    modelMethodDescription: $("#model-method-description"), modelComparisonBody: $("#model-comparison-body"),
    modelContributions: $("#model-contributions"), modelLimitations: $("#model-limitations"),
    comparabilityProfileField: $("#comparability-profile-field"),
    autoTargetEssField: $("#auto-target-ess-field"),
    autoTargetEss: $("#auto-target-ess"), autoTargetEssValue: $("#auto-target-ess-value"),
    autoWeightNote: $("#auto-weight-note"),
    weightProfileSlots: new Map(["comparability", "size", "staff", "recency"].map((key) => [key, $(`#weight-profile-${key}`)])),
    rpScaleReference: $("#rp-scale-reference"),
    reset: $("#reset-settings"), chart: $("#salary-chart"), chartWrap: $("#chart-wrap"),
    tooltip: $("#chart-tooltip"), chartTitle: $("#chart-title"), scatterCorrelations: $("#scatter-correlations"),
    axisSelector: $("#axis-selector-popover"), axisSelectorTitle: $("#axis-selector-title"),
    axisNumerator: $("#axis-numerator"), axisNumeratorLabel: $("#axis-numerator-label"), axisDenominator: $("#axis-denominator"),
    axisDenominatorField: $("#axis-denominator-field"), axisSelectorClose: $("#axis-selector-close"),
    statN: $("#stat-n"), statNUnit: $("#stat-n-unit"), statNeff: $("#stat-neff"),
    statNeffUnit: $("#stat-neff-unit"), statCenter: $("#stat-center"), statCenterUnit: $("#stat-center-unit"),
    quantileGranularity: $("#quantile-granularity"), markCurve: $("#mark-curve"), quantileGrid: $("#quantile-grid"),
    customQuantilesField: $("#custom-quantiles-field"), customQuantiles: $("#custom-quantiles"),
    customQuantilesError: $("#custom-quantiles-error"), chartLegend: $("#chart-legend"),
    quantileBasis: $("#quantile-basis"), sampleDescription: $("#sample-description"),
    resultsTabs: [...document.querySelectorAll('[role="tab"][aria-controls^="results-panel-"]')],
    resultsPanels: [...document.querySelectorAll('.results-tab-panel[role="tabpanel"]')],
    scenarioTabCount: $("#scenario-tab-count"), scenarioName: $("#scenario-name"),
    scenarioSave: $("#scenario-save"), scenarioCount: $("#scenario-count"),
    scenarioStatus: $("#scenario-status"), scenarioComparison: $("#scenario-comparison"),
    robustnessDimensions: [...document.querySelectorAll('input[name="robustness-dimension"]')],
    robustnessWeightingOption: $("#robustness-weighting-option"), robustnessSourceOption: $("#robustness-source-option"),
    robustnessPostingOption: $("#robustness-posting-option"),
    robustnessRun: $("#robustness-run"), robustnessStatus: $("#robustness-status"),
    robustnessResults: $("#robustness-results"), robustnessTooltip: $("#robustness-tooltip"),
    weightingDescription: $("#weighting-description"),
    salaryMin: $("#salary-range-min"), salaryMax: $("#salary-range-max"), salaryRangeValue: $("#salary-range-value"),
    salaryFilterSummary: $("#salary-filter-summary"), salaryFilterStatus: $("#salary-filter-status"),
    expenseMin: $("#expense-range-min"), expenseMax: $("#expense-range-max"), expenseRangeValue: $("#expense-range-value"),
    expenseFilterSummary: $("#expense-filter-summary"), expenseFilterStatus: $("#expense-filter-status"),
    matchScoreMin: $("#match-score-range-min"), matchScoreMax: $("#match-score-range-max"),
    matchScoreRangeValue: $("#match-score-range-value"), matchScoreFilterSummary: $("#match-score-filter-summary"),
    matchScoreFilterStatus: $("#match-score-filter-status"),
    weightColumnSort: $("#weight-column-sort"), weightColumnLabel: $("#weight-column-label"),
    adjustedCompensationSort: $("#adjusted-compensation-sort"),
    adjustedCompensationTerm: $("#adjusted-compensation-term"),
    reportedCompensationSort: $("#reported-compensation-sort"),
    reportedCompensationTerm: $("#reported-compensation-term"),
    tablePanel: $("#evidence-table-panel"), tableScroll: $(".table-scroll"),
    tableBody: $("#organization-table tbody"), dialog: $("#source-dialog"),
    helpTooltip: $("#help-tooltip"), organizationPreview: $("#organization-preview"),
    urlStateError: $("#url-state-error"),
  };

  function loadLayoutPreferences() {
    try {
      const stored = JSON.parse(localStorage.getItem(LAYOUT_STORAGE_KEY) || "null");
      if (!stored || stored.version !== 1) return { ...DEFAULT_LAYOUT };
      const ratio = (value, fallback) => Number.isFinite(Number(value))
        ? clamp(Number(value), 0.05, 0.8) : fallback;
      return {
        settings: ratio(stored.settings, DEFAULT_LAYOUT.settings),
        table: ratio(stored.table, DEFAULT_LAYOUT.table),
        results: stored.results == null ? DEFAULT_LAYOUT.results : ratio(stored.results, DEFAULT_LAYOUT.results),
      };
    } catch (error) {
      console.warn("Unable to read saved panel sizes", error);
      return { ...DEFAULT_LAYOUT };
    }
  }

  let layoutPreferences = loadLayoutPreferences();
  let layoutApplyFrame = 0;
  let resultsPanelAnimationTimer = 0;
  let transientResultsRatio = null;

  function stopResultsPanelSizeAnimation({ freeze = false } = {}) {
    const active = Boolean(resultsPanelAnimationTimer)
      || refs.analysisColumn.classList.contains("is-animating-results-size");
    if (!active) return false;
    let currentHeight = null;
    if (freeze) {
      const columnBounds = refs.analysisColumn.getBoundingClientRect();
      const scaleY = columnBounds.height / Math.max(1, refs.analysisColumn.offsetHeight) || 1;
      currentHeight = refs.resultsPanel.getBoundingClientRect().height / scaleY;
    }
    if (resultsPanelAnimationTimer) window.clearTimeout(resultsPanelAnimationTimer);
    resultsPanelAnimationTimer = 0;
    refs.analysisColumn.classList.remove("is-animating-results-size");
    if (currentHeight != null) refs.analysisColumn.style.setProperty("--results-size", currentHeight + "px");
    requestAnimationFrame(updatePanelResizerAria);
    return true;
  }

  function beginManualResultsResize() {
    stopResultsPanelSizeAnimation({ freeze: true });
    transientResultsRatio = null;
    layoutPreferences.results = refs.resultsPanel.offsetHeight / Math.max(1, refs.analysisColumn.offsetHeight);
  }

  function shellLayoutMetrics() {
    const bounds = refs.appShell.getBoundingClientRect();
    const styles = getComputedStyle(refs.appShell);
    const paddingLeft = parseFloat(styles.paddingLeft) || 0;
    const paddingRight = parseFloat(styles.paddingRight) || 0;
    const gap = parseFloat(styles.columnGap) || 0;
    const layoutWidth = refs.appShell.offsetWidth || refs.appShell.clientWidth || bounds.width || 1;
    const scaleX = bounds.width / layoutWidth || 1;
    const visibleResizers = refs.panelResizers.filter((resizer) => (
      resizer.classList.contains("panel-resizer-vertical") && getComputedStyle(resizer).display !== "none"
    ));
    const contentWidth = Math.max(1, refs.appShell.clientWidth - paddingLeft - paddingRight);
    const resizerWidth = visibleResizers.reduce((sum, resizer) => sum + resizer.offsetWidth, 0);
    const columnCount = window.innerWidth <= 1250 ? 3 : 5;
    return {
      left: bounds.left + paddingLeft * scaleX,
      right: bounds.right - paddingRight * scaleX,
      scaleX,
      gap,
      contentWidth,
      availablePanelWidth: Math.max(1, contentWidth - resizerWidth - gap * (columnCount - 1)),
    };
  }

  function horizontalPanelMinimums() {
    if (window.innerWidth > 820 && window.innerWidth <= 1250 && window.innerHeight <= 450) {
      return { chart: 420, results: 112 };
    }
    const modelDetailsExpanded = refs.analysisColumn.classList.contains("is-model-details-expanded");
    if (window.innerHeight > 720) {
      return {
        chart: modelDetailsExpanded ? 240 : PANEL_MINIMUMS.chart,
        results: PANEL_MINIMUMS.results,
      };
    }
    const compactChart = refs.chartPanel.offsetWidth > 0 && refs.chartPanel.offsetWidth <= 520;
    return {
      chart: modelDetailsExpanded ? 210
        : compactChart ? PANEL_MINIMUMS.shortCompactChart : PANEL_MINIMUMS.shortChart,
      results: PANEL_MINIMUMS.shortResults,
    };
  }

  function updatePanelResizerAria() {
    const metrics = shellLayoutMetrics();
    const shellWidth = metrics.contentWidth;
    const analysisHeight = Math.max(1, refs.analysisColumn.offsetHeight);
    const analysisMinimum = window.innerWidth <= 1250 ? PANEL_MINIMUMS.analysisMedium : PANEL_MINIMUMS.analysisDesktop;
    const horizontalMinimums = horizontalPanelMinimums();
    refs.panelResizers.forEach((resizer) => {
      let percent; let minimum; let maximum; let label;
      if (resizer.dataset.resizer === "settings") {
        const otherWidth = window.innerWidth > 1250 ? refs.tablePanel.offsetWidth : 0;
        percent = refs.settingsPanel.offsetWidth / shellWidth * 100;
        minimum = PANEL_MINIMUMS.settings / shellWidth * 100;
        maximum = (metrics.availablePanelWidth - otherWidth - analysisMinimum) / shellWidth * 100;
        label = "Settings panel " + Math.round(percent) + "% wide";
      } else if (resizer.dataset.resizer === "table") {
        percent = refs.tablePanel.offsetWidth / shellWidth * 100;
        minimum = PANEL_MINIMUMS.table / shellWidth * 100;
        maximum = (metrics.availablePanelWidth - refs.settingsPanel.offsetWidth - analysisMinimum) / shellWidth * 100;
        label = "Table panel " + Math.round(percent) + "% wide";
      } else {
        const resizerHeight = resizer.offsetHeight;
        const gap = parseFloat(getComputedStyle(refs.analysisColumn).rowGap) || 0;
        const available = Math.max(1, analysisHeight - resizerHeight - gap * 2);
        percent = refs.chartPanel.offsetHeight / analysisHeight * 100;
        minimum = horizontalMinimums.chart / analysisHeight * 100;
        maximum = (available - horizontalMinimums.results) / analysisHeight * 100;
        label = "Chart panel " + Math.round(percent) + "% tall";
      }
      const boundedMinimum = clamp(Math.round(minimum), 0, 100);
      const boundedMaximum = clamp(Math.round(Math.max(minimum, maximum)), boundedMinimum, 100);
      const boundedValue = clamp(Math.round(percent), boundedMinimum, boundedMaximum);
      resizer.setAttribute("aria-valuemin", boundedMinimum);
      resizer.setAttribute("aria-valuemax", boundedMaximum);
      resizer.setAttribute("aria-valuenow", boundedValue);
      resizer.setAttribute("aria-valuetext", label);
    });
  }

  function applyLayoutPreferences() {
    cancelAnimationFrame(layoutApplyFrame);
    layoutApplyFrame = 0;
    if (window.innerWidth <= 820) {
      refs.appShell.style.removeProperty("--settings-size");
      refs.appShell.style.removeProperty("--table-size");
      refs.analysisColumn.style.removeProperty("--results-size");
      refs.analysisColumn.classList.remove("has-custom-results-size");
      updatePanelResizerAria();
      return;
    }
    const metrics = shellLayoutMetrics();
    const analysisMinimum = window.innerWidth <= 1250 ? PANEL_MINIMUMS.analysisMedium : PANEL_MINIMUMS.analysisDesktop;
    if (window.innerWidth <= 1250) {
      const settingsWidth = clamp(
        layoutPreferences.settings * metrics.contentWidth,
        PANEL_MINIMUMS.settings,
        Math.max(PANEL_MINIMUMS.settings, metrics.availablePanelWidth - analysisMinimum),
      );
      refs.appShell.style.setProperty("--settings-size", settingsWidth + "px");
      refs.appShell.style.removeProperty("--table-size");
    } else {
      let settingsWidth = Math.max(PANEL_MINIMUMS.settings, layoutPreferences.settings * metrics.contentWidth);
      let tableWidth = Math.max(PANEL_MINIMUMS.table, layoutPreferences.table * metrics.contentWidth);
      const maximumCombined = Math.max(PANEL_MINIMUMS.settings + PANEL_MINIMUMS.table, metrics.availablePanelWidth - analysisMinimum);
      if (settingsWidth + tableWidth > maximumCombined) {
        const reducible = (settingsWidth - PANEL_MINIMUMS.settings) + (tableWidth - PANEL_MINIMUMS.table);
        const reduction = settingsWidth + tableWidth - maximumCombined;
        if (reducible > 0) {
          settingsWidth -= reduction * (settingsWidth - PANEL_MINIMUMS.settings) / reducible;
          tableWidth -= reduction * (tableWidth - PANEL_MINIMUMS.table) / reducible;
        }
      }
      refs.appShell.style.setProperty("--settings-size", settingsWidth + "px");
      refs.appShell.style.setProperty("--table-size", tableWidth + "px");
    }
    const resultsRatio = transientResultsRatio ?? layoutPreferences.results;
    if (resultsRatio == null) {
      refs.analysisColumn.style.removeProperty("--results-size");
      refs.analysisColumn.classList.remove("has-custom-results-size");
    }
    else {
      const analysisHeight = refs.analysisColumn.offsetHeight;
      const resizerHeight = $("#results-panel-resizer").offsetHeight;
      const gap = parseFloat(getComputedStyle(refs.analysisColumn).rowGap) || 0;
      const available = Math.max(1, analysisHeight - resizerHeight - gap * 2);
      const minimums = horizontalPanelMinimums();
      const resultsHeight = clamp(
        resultsRatio * analysisHeight,
        minimums.results,
        Math.max(minimums.results, available - minimums.chart),
      );
      refs.analysisColumn.style.setProperty("--results-size", resultsHeight + "px");
      refs.analysisColumn.classList.add("has-custom-results-size");
    }
    requestAnimationFrame(updatePanelResizerAria);
  }

  function saveLayoutPreferences() {
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify({ version: 1, ...layoutPreferences }));
    } catch (error) {
      console.warn("Unable to save panel sizes", error);
    }
  }

  function expandResultsPanelForRobustness() {
    if (window.innerWidth <= 820 || !robustnessReport?.core.some((result) => result.status === "valid")) return;
    const analysisHeight = refs.analysisColumn.offsetHeight;
    const resizerHeight = $("#results-panel-resizer").offsetHeight;
    const gap = parseFloat(getComputedStyle(refs.analysisColumn).rowGap) || 0;
    const available = Math.max(1, analysisHeight - resizerHeight - gap * 2);
    const minimums = horizontalPanelMinimums();
    const resultsHeight = clamp(
      window.innerHeight * 0.5,
      minimums.results,
      Math.max(minimums.results, available - minimums.chart),
    );
    stopResultsPanelSizeAnimation({ freeze: true });
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      refs.analysisColumn.classList.add("is-animating-results-size");
      // Keep the state class briefly after the 400 ms transition so delayed rendering
      // cannot remove it before observers can identify the animated state.
      resultsPanelAnimationTimer = window.setTimeout(stopResultsPanelSizeAnimation, 600);
    }
    refs.analysisColumn.style.setProperty("--results-size", resultsHeight + "px");
    refs.analysisColumn.classList.add("has-custom-results-size");
    transientResultsRatio = resultsHeight / Math.max(1, analysisHeight);
    requestAnimationFrame(updatePanelResizerAria);
  }

  function expandResultsPanelForModelDetails() {
    if (window.innerWidth <= 820 || state.view !== "model") return;
    const analysisHeight = refs.analysisColumn.offsetHeight;
    const resizerHeight = $("#results-panel-resizer").offsetHeight;
    const gap = parseFloat(getComputedStyle(refs.analysisColumn).rowGap) || 0;
    const available = Math.max(1, analysisHeight - resizerHeight - gap * 2);
    stopResultsPanelSizeAnimation({ freeze: true });
    refs.analysisColumn.classList.add("is-model-details-expanded");
    const minimums = horizontalPanelMinimums();
    const resultsHeight = clamp(
      available * 0.6,
      minimums.results,
      Math.max(minimums.results, available - minimums.chart),
    );
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      refs.analysisColumn.classList.add("is-animating-results-size");
      resultsPanelAnimationTimer = window.setTimeout(stopResultsPanelSizeAnimation, 600);
    }
    refs.analysisColumn.style.setProperty("--results-size", resultsHeight + "px");
    refs.analysisColumn.classList.add("has-custom-results-size");
    transientResultsRatio = resultsHeight / Math.max(1, analysisHeight);
    requestAnimationFrame(updatePanelResizerAria);
  }

  function resizePanelAt(type, clientX, clientY) {
    if (type === "results") {
      beginManualResultsResize();
      const bounds = refs.analysisColumn.getBoundingClientRect();
      const analysisHeight = refs.analysisColumn.offsetHeight || bounds.height;
      const scaleY = bounds.height / analysisHeight || 1;
      const resizerHeight = $("#results-panel-resizer").offsetHeight;
      const gap = parseFloat(getComputedStyle(refs.analysisColumn).rowGap) || 0;
      const available = Math.max(1, analysisHeight - resizerHeight - gap * 2);
      const minimums = horizontalPanelMinimums();
      const pointerFromBottom = (bounds.bottom - clientY) / scaleY;
      const requestedHeight = pointerFromBottom - gap - resizerHeight / 2;
      const resultsHeight = clamp(requestedHeight, minimums.results, Math.max(minimums.results, available - minimums.chart));
      refs.analysisColumn.style.setProperty("--results-size", resultsHeight + "px");
      refs.analysisColumn.classList.add("has-custom-results-size");
      layoutPreferences.results = refs.resultsPanel.offsetHeight / Math.max(1, analysisHeight);
      updatePanelResizerAria();
      return;
    }
    const metrics = shellLayoutMetrics();
    const resizerWidth = type === "settings" ? $("#settings-panel-resizer").offsetWidth : $("#table-panel-resizer").offsetWidth;
    const boundaryOffset = metrics.gap + resizerWidth / 2;
    const analysisMinimum = window.innerWidth <= 1250 ? PANEL_MINIMUMS.analysisMedium : PANEL_MINIMUMS.analysisDesktop;
    if (type === "settings") {
      const otherWidth = window.innerWidth > 1250 ? refs.tablePanel.offsetWidth : 0;
      const maximum = metrics.availablePanelWidth - otherWidth - analysisMinimum;
      const requestedWidth = (clientX - metrics.left) / metrics.scaleX - boundaryOffset;
      const width = clamp(requestedWidth, PANEL_MINIMUMS.settings, Math.max(PANEL_MINIMUMS.settings, maximum));
      refs.appShell.style.setProperty("--settings-size", width + "px");
      layoutPreferences.settings = refs.settingsPanel.offsetWidth / metrics.contentWidth;
    } else {
      const settingsWidth = refs.settingsPanel.offsetWidth;
      const maximum = metrics.availablePanelWidth - settingsWidth - analysisMinimum;
      const requestedWidth = (metrics.right - clientX) / metrics.scaleX - boundaryOffset;
      const width = clamp(requestedWidth, PANEL_MINIMUMS.table, Math.max(PANEL_MINIMUMS.table, maximum));
      refs.appShell.style.setProperty("--table-size", width + "px");
      layoutPreferences.table = refs.tablePanel.offsetWidth / metrics.contentWidth;
    }
    updatePanelResizerAria();
  }

  function resetPanelSize(type) {
    if (type === "results") {
      stopResultsPanelSizeAnimation({ freeze: true });
      transientResultsRatio = null;
    }
    layoutPreferences = { ...layoutPreferences, [type]: DEFAULT_LAYOUT[type] };
    applyLayoutPreferences();
    saveLayoutPreferences();
  }

  function initPanelResizers() {
    refs.panelResizers.forEach((resizer) => {
      const type = resizer.dataset.resizer;
      let pendingPoint = null;
      let resizeFrame = 0;
      const applyPendingPoint = () => {
        resizeFrame = 0;
        if (!pendingPoint) return;
        resizePanelAt(type, pendingPoint.x, pendingPoint.y);
      };
      const move = (event) => {
        pendingPoint = { x: event.clientX, y: event.clientY };
        if (!resizeFrame) resizeFrame = requestAnimationFrame(applyPendingPoint);
      };
      const finish = (event) => {
        if (resizeFrame) {
          cancelAnimationFrame(resizeFrame);
          applyPendingPoint();
        }
        if (event.pointerId != null && resizer.hasPointerCapture?.(event.pointerId)) resizer.releasePointerCapture(event.pointerId);
        resizer.classList.remove("is-active");
        document.body.classList.remove("is-resizing-panels", "is-resizing-vertical", "is-resizing-horizontal");
        saveLayoutPreferences();
      };
      resizer.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        if (type === "results") beginManualResultsResize();
        hideTooltip();
        hideRobustnessTooltip();
        closeAxisSelector();
        resizer.classList.add("is-active");
        document.body.classList.add("is-resizing-panels", type === "results" ? "is-resizing-horizontal" : "is-resizing-vertical");
        resizer.setPointerCapture(event.pointerId);
      });
      resizer.addEventListener("pointermove", (event) => {
        if (!resizer.hasPointerCapture?.(event.pointerId)) return;
        move(event);
      });
      resizer.addEventListener("pointerup", finish);
      resizer.addEventListener("pointercancel", finish);
      resizer.addEventListener("lostpointercapture", finish);
      resizer.addEventListener("dblclick", () => resetPanelSize(type));
      resizer.addEventListener("keydown", (event) => {
        if (event.key === "Home") {
          event.preventDefault();
          resetPanelSize(type);
          return;
        }
        const step = event.shiftKey ? 48 : 16;
        const bounds = resizer.getBoundingClientRect();
        let x = bounds.left + bounds.width / 2;
        let y = bounds.top + bounds.height / 2;
        if (type === "results" && ["ArrowUp", "ArrowDown"].includes(event.key)) y += event.key === "ArrowUp" ? -step : step;
        else if (type !== "results" && ["ArrowLeft", "ArrowRight"].includes(event.key)) x += event.key === "ArrowLeft" ? -step : step;
        else return;
        event.preventDefault();
        resizePanelAt(type, x, y);
        saveLayoutPreferences();
      });
    });
    refs.analysisColumn.addEventListener("transitioncancel", (event) => {
      if (event.target === refs.analysisColumn && event.propertyName === "grid-template-rows") {
        stopResultsPanelSizeAnimation({ freeze: true });
      }
    });
    applyLayoutPreferences();
    window.addEventListener("resize", () => {
      cancelAnimationFrame(layoutApplyFrame);
      layoutApplyFrame = requestAnimationFrame(applyLayoutPreferences);
    });
  }

  function rows() {
    const incumbents = positionIncumbents();
    const jobAds = positionJobAds();
    if (state.view === "model") return [...incumbents, ...jobAds];
    if (state.stream === "combined") return [...incumbents, ...jobAds];
    return state.stream === "incumbents" ? incumbents : jobAds;
  }

  function isCeoPosition() { return state.position === "ceo"; }

  function populatePositionSelect() {
    refs.position.replaceChildren();
    const groups = new Map();
    POSITION_CATALOG.forEach((position) => {
      const groupLabel = position.menuGroup || (position.key === "ceo" ? "Chief executive" : "Other positions");
      if (!groups.has(groupLabel)) {
        const group = document.createElement("optgroup");
        group.label = groupLabel;
        groups.set(groupLabel, group);
        refs.position.append(group);
      }
      const option = document.createElement("option");
      option.value = position.key;
      const count = position.counts?.initialAvailable ?? position.counts?.defaultAvailable ?? position.counts?.defaultIncluded;
      const support = position.expansion && position.supportLevel === "exploratory" ? "; exploratory" : "";
      option.textContent = Number.isFinite(count) ? `${position.label} (n = ${count}${support})` : position.label;
      groups.get(groupLabel).append(option);
    });
    refs.position.value = state.position;
    refs.positionSelectedLabel.textContent = positionDefinition().pageLabel;
    populatePositionMenu();
  }

  function populatePositionMenu() {
    const menu = $("#position-menu");
    const addChoice = (position, container) => {
      const button = document.createElement("button");
      button.type = "button"; button.className = "position-choice"; button.dataset.positionKey = position.key;
      const name = document.createElement("span"); name.textContent = position.label;
      const count = document.createElement("span"); count.className = "position-choice-count";
      const n = position.counts?.initialAvailable ?? position.counts?.defaultAvailable ?? position.counts?.defaultIncluded;
      count.textContent = Number.isFinite(n) ? `(n = ${n})` : "";
      button.append(name, count);
      const subtitle = position.subtitle || (position.key === "ceo" ? "CEO · Executive Director · chief-executive President" : "");
      if (subtitle) {
        const sub = document.createElement("span"); sub.className = "position-choice-subtitle"; sub.textContent = subtitle;
        button.append(sub);
      }
      container.append(button);
    };
    menu.replaceChildren();
    addChoice(positionDefinition("ceo"), menu);
    POSITION_MENU_GROUPS.forEach(([label, positions]) => {
      const heading = document.createElement("p"); heading.className = "position-menu-heading"; heading.textContent = label; menu.append(heading);
      positions.forEach((position) => addChoice(position, menu));
    });
    const note = document.createElement("p"); note.className = "position-menu-note";
    note.textContent = "Use the table’s Title filter to narrow a pooled role. n counts usable records in the starting sample, including advertised ranges.";
    menu.append(note);
  }

  function closePositionMenu({ focus = false } = {}) {
    $("#position-menu").hidden = true;
    $("#position-menu-trigger").setAttribute("aria-expanded", "false");
    if (focus) $("#position-menu-trigger").focus();
  }

  function openPositionMenu() {
    const menu = $("#position-menu");
    menu.querySelectorAll("[data-position-key]").forEach((button) => {
      button.setAttribute("aria-current", String(button.dataset.positionKey === state.position));
    });
    menu.hidden = false;
    const top = Math.min($("#position-menu-trigger").getBoundingClientRect().bottom + 12, window.innerHeight / 3);
    menu.style.top = `${top}px`; menu.style.maxHeight = `${window.innerHeight - top - 16}px`;
    $("#position-menu-trigger").setAttribute("aria-expanded", "true");
    const focusKey = POOLED_POSITION_PARENT.get(state.position) || state.position;
    menu.querySelector(`[data-position-key="${focusKey}"]`).focus();
  }

  function clearAnalyticalFilters() {
    state.filters = {
      title: null, sourceType: null, tier: null, topic: null, location: null,
      eaAffinity: null, structure: null, remoteCategory: null, fiscalSponsorCategory: null,
    };
  }

  function positionRowsForReset(key = state.position) {
    return [...positionIncumbents(key), ...positionJobAds(key)];
  }

  function rowStream(row) {
    return row.evidenceStream || (row.sourceType === "Job posting" ? "jobAds" : "incumbents");
  }

  function rowInclusion(row) { return inclusion[rowStream(row)]; }
  function rowCustomWeights(row) { return customWeights[rowStream(row)]; }
  function rowModifiedWeights(row) { return modifiedWeightIds[rowStream(row)]; }
  function roleHolder(row) { return row.executive || row.personName || ""; }

  const DISCRETE_WEIGHT_KEYS = [
    "tier", "eaAffinity", "sourceType", "topic", "titleGroup", "structure",
    "remoteCategory", "fiscalSponsorCategory",
  ];
  const WEIGHT_LABELS = {
    comparability: "Automatic weights", size: "Expenses", staff: "Staff", recency: "Recency",
    tier: "Peer group", eaAffinity: "Effective Altruism", sourceType: "Pay source", topic: "Area",
    titleGroup: "Title", structure: "Organization type", streamBalanced: "Balance pay sources",
    remoteCategory: "Work model", fiscalSponsorCategory: "Fiscal sponsor",
  };
  const DISCRETE_WEIGHT_NOTES = {
    tier: "Suggested values give the closest peer groups more influence and broader comparison groups less.",
    eaAffinity: "Suggested values give more influence to organizations with a documented connection to effective altruism, while leaving unclassified records neutral.",
    sourceType: "Suggested values give reported Form 990 pay full influence and job-posting midpoints slightly less because postings are offers rather than pay already received.",
    topic: profileCopy("Suggested values give more influence to RP cause areas and research, evidence, evaluation, policy, or advisory work.", "Suggested values favor animal welfare, global health, risk reduction, effective giving, and research, evidence, evaluation, policy or advisory work. These are optional research-cohort preferences, not universal nonprofit weights."),
    titleGroup: "Suggested values give CEO roles full influence, followed by Executive Director, President, other executive, and unreported titles.",
    structure: "Suggested values give more influence to independent, board-accountable nonprofits and less to affiliates, sponsored projects, unclear organizations, or subordinate roles.",
    remoteCategory: profileCopy("Suggested values give fully remote or distributed organizations more influence because RP operates remotely; unknown cases remain close to neutral.", "Suggested values favor fully remote or distributed organizations; unknown cases remain close to neutral. Edit these optional preferences for your comparison."),
    fiscalSponsorCategory: profileCopy("Suggested values give organizations that themselves host fiscally sponsored projects more influence because RP also provides fiscal sponsorship; unknown cases remain close to neutral.", "Suggested values favor organizations that host fiscally sponsored projects; unknown cases remain close to neutral. Edit these optional preferences for your comparison."),
  };

  function defaultDiscreteWeight(key, value, positionKey = state.position) {
    const normalized = String(value || "").toLowerCase();
    if (key === "titleGroup" && positionKey !== "ceo") return 1;
    if (key === "tier") {
      if (normalized === "a" || normalized.includes("strict_primary") || normalized.includes("strict-primary")) return 1;
      if (normalized.includes("expanded_primary")) return 0.85;
      if (normalized === "b" || normalized === "secondary") return 0.7;
      if (normalized.includes("secondary_structural")) return 0.4;
      if (normalized.includes("secondary_scale_unknown")) return 0.45;
      if (normalized.includes("secondary_scale")) return 0.55;
      if (normalized.includes("expanded_broad")) return 0.35;
      if (normalized.includes("date_ambiguity")) return 0.3;
      if (normalized.includes("older_structural")) return 0.25;
      if (normalized.includes("fractional")) return 0.2;
      if (normalized.includes("excluded")) return 0.1;
      return normalized === "c" ? 0.35 : 0.5;
    }
    if (key === "eaAffinity") {
      if (normalized.includes("not coded") || normalized.includes("not reported")) return 1;
      if (normalized.includes("adjacent") || normalized.includes("aligned")) return 1;
      return normalized.includes("functional") ? 0.65 : 0.6;
    }
    if (key === "remoteCategory") {
      if (normalized === "remote") return 1;
      if (normalized.includes("in-person") || normalized.includes("hybrid")) return 0.75;
      return 0.85;
    }
    if (key === "fiscalSponsorCategory") {
      if (normalized === "yes") return 1;
      if (normalized === "no") return 0.8;
      return 0.85;
    }
    if (key === "sourceType") return normalized.includes("form 990") ? 1 : normalized.includes("job posting") ? 0.8 : 0.7;
    if (key === "titleGroup") {
      if (normalized === "ceo" || normalized.includes("chief executive")) return 1;
      if (normalized.includes("executive director")) return 0.85;
      if (normalized.includes("president") || normalized.includes("co-lead")) return 0.75;
      if (normalized.includes("not reported")) return 0.35;
      return 0.6;
    }
    if (key === "structure") {
      if (normalized.includes("independent nonprofit") || normalized === "board of directors" || normalized.includes("board of trustees") || normalized.includes("joint board") || normalized.includes("board (implied")) return 1;
      if (normalized === "nonprofit network" || normalized.includes("membership nonprofit")) return normalized.includes("fiscal sponsor") ? 0.55 : 0.75;
      if (normalized.includes("boards of the affiliated")) return 0.85;
      if (normalized === "affiliated nonprofit group") return 0.65;
      if (normalized.includes("fiscal") || normalized.includes("international nonprofit affiliate") || normalized.includes("university-affiliated")) return 0.55;
      if (normalized.includes("nonprofit/project")) return 0.65;
      if (normalized.includes("advisory board")) return 0.7;
      if (normalized.includes("chief operating officer") || normalized === "subordinate regional unit" || normalized === "university center") return 0.35;
      if (normalized === "public agency / nonprofit hybrid") return 0.5;
      if (normalized === "nonprofit funder" || normalized === "public-private grantmaking endowment") return 0.45;
      if (normalized === "public charity / donor-advised fund") return 0.4;
      if (normalized === "private foundation") return 0.3;
      if (normalized.includes("not extracted") || normalized.includes("not reported")) return 0.6;
      return 0.7;
    }
    if (key === "topic") {
      const recruitmentTopics = {
        "research, evaluation, and policy": 0.9,
        "climate, environment, and conservation": 0.9,
        "philanthropy and nonprofit infrastructure": 0.75,
        "health, workforce, and biomedical research": 0.85,
        "justice, housing, and social policy": 0.8,
        "journalism and knowledge dissemination": 0.65,
        "education, culture, and public engagement": 0.6,
        "conflict prevention and security": 0.8,
      };
      if (recruitmentTopics[normalized] != null) return recruitmentTopics[normalized];
      if (/animal welfare|global health|catastrophic risk|biosecurity|ai,|ea infrastructure|effective giving/.test(normalized)) return 1;
      if (/grantmaking foundation|community foundation|private health foundation|endowment/.test(normalized)) return 0.45;
      if (/university|regional program leadership|direct program delivery|public-facing cultural|local investigative/.test(normalized)) return 0.55;
      if (/research|evaluation|evidence|science|data|policy|advisory|think-and-do|think tank/.test(normalized)) return 0.9;
      if (/field-building|membership|knowledge/.test(normalized)) return 0.75;
      return normalized.includes("not reported") ? 0.6 : 0.65;
    }
    return 1;
  }

  function discreteWeightExplanation(key, category) {
    const normalized = String(category || "Not reported").toLowerCase();
    let explanation;
    if (key === "tier") {
      if (normalized === "a") explanation = "These are the closest Form 990 peers based on role, mission, organization size, and organization type.";
      else if (normalized === "b") explanation = "These are broader Form 990 peers with one meaningful difference in size, mission, location, or organization type.";
      else if (normalized === "c") explanation = "These are the broadest usable Form 990 peers, with larger differences from RP.";
      else if (normalized === "strict_primary") explanation = "These job postings most closely match RP: a current, full-time top executive with board accountability and a similar knowledge-focused organization.";
      else if (normalized.includes("expanded_primary")) explanation = "These job postings remain close matches but differ somewhat in title, mission mix, or overall fit.";
      else if (normalized.includes("scale_unknown")) explanation = "This role is a useful match, but the available sources did not establish the organization's size.";
      else if (normalized.includes("scale")) explanation = "This is a broader comparison because its expenses or staff size differ from RP.";
      else if (normalized.includes("structural")) explanation = "This is a broader comparison because its governance, affiliation, sponsorship, grantmaking, or multi-organization leadership differs from RP.";
      else if (normalized.includes("broad_functional")) explanation = "Some duties overlap with RP, but the mission or operating model is less similar.";
      else if (normalized.includes("date_ambiguity")) explanation = "The posting's dates conflict, so it is kept only as a broader comparison case.";
      else if (normalized.includes("older_structural")) explanation = "This is an older posting with an important organization-type difference and is kept only as a broader comparison case.";
      else if (normalized.includes("fractional")) explanation = "The role is part-time or fractional rather than a standard full-time top executive role.";
      else if (normalized.includes("excluded_grantmaking")) explanation = "Excluded because grantmaking or pass-through stewardship dominates the operating model rather than RP-like knowledge production.";
      else if (normalized.includes("excluded_private_foundation")) explanation = "Excluded because private-foundation governance, endowment, and grantmaking responsibilities are not directly comparable with RP's public-charity operating model.";
      else if (normalized.includes("excluded_subordinate_regional")) explanation = "Excluded because the advertised role leads a regional unit beneath a parent organization rather than the whole organization.";
      else if (normalized.includes("excluded")) explanation = "This record is outside the recommended peer group because of its role, operating model, size, organization type, location, or source quality.";
      else if (normalized.includes("secondary")) explanation = "These postings are useful comparisons with one meaningful difference in size, operating model, location, or organization type.";
      else explanation = "This peer group was assigned from role, mission, size, organization type, location, and source quality.";
      explanation += " Salary was not used to assign the peer group.";
    } else if (key === "eaAffinity") {
      if (normalized.includes("adjacent")) explanation = "The organization or project has a documented connection to effective altruism.";
      else if (normalized.includes("functional")) explanation = "No connection to effective altruism was required, but the organization uses similar research, evaluation, policy, or advisory methods.";
      else explanation = "The available review did not assign a connection category. This does not mean the organization has no connection, so the suggested weight remains neutral.";
      explanation += " Salary was not used to assign this category.";
    } else if (key === "sourceType") {
      explanation = normalized.includes("form 990")
        ? "Form 990 denotes realized incumbent compensation reported in a nonprofit filing. It is historical and measure-specific; Part VII cash is not automatically exact base salary."
        : "Job posting denotes the inflation-adjusted midpoint of an advertised base-salary range. It is forward-looking offer evidence, not realized compensation.";
    } else if (key === "titleGroup") {
      if (!isCeoPosition()) explanation = "This category groups titles within the selected position while keeping each job title exactly as written in the source. Its suggested weight is neutral and editable.";
      else if (normalized === "ceo") explanation = "CEO groups Chief Executive Officer variants and most directly matches RP's organization-wide chief-executive role.";
      else if (normalized.includes("executive director")) explanation = "Executive Director can be the organization-wide top executive, but the title is less consistent across nonprofits and sometimes denotes a narrower role.";
      else if (normalized.includes("president")) explanation = "President includes President/CEO and President titles as written in the source; similarity depends on whether the person clearly leads the whole organization.";
      else if (normalized.includes("not reported")) explanation = "The preserved record did not provide a usable title group, so role comparability cannot be confirmed from this field.";
      else explanation = "Other executive titles include leadership roles outside the main CEO, Executive Director, and President groups; their authority and scope are less consistent.";
    } else if (key === "structure") {
      const structures = {
        "independent nonprofit": "A separate nonprofit legal organization with its own governance; the cleanest structural comparator to RP.",
        "board of directors": "The posting explicitly makes the organization-wide executive accountable to a fiduciary board of directors.",
        "board of trustees": "The organization-wide executive reports to a fiduciary board called trustees; treated similarly to a board of directors.",
        "board (implied by full position description)": "Board accountability is strongly implied by the complete role description, although the reporting line is not stated verbatim.",
        "joint board": "One executive is accountable to a combined or joint governing board; broadly comparable, but potentially more complex than a single-board organization.",
        "boards of h-cap and h-cap education association": "The executive spans two related legal entities and their boards, adding multi-entity governance complexity.",
        "boards of the affiliated organizations": "The executive leads a family of affiliated organizations and reports across multiple boards rather than one standalone nonprofit.",
        "advisory board": "An advisory board guides the role but may lack the fiduciary authority of an independent nonprofit board, often in a fiscally sponsored setting.",
        "president of hopewell fund; advisory board": "The role sits within a fiscal sponsor, with accountability to the sponsor's president and an advisory board rather than an independent fiduciary board.",
        "fiscal sponsor / membership nonprofit": "The organization combines membership governance with fiscal-sponsorship responsibilities, so pass-through and hosted-project activity may differ from RP's core operations.",
        "membership nonprofit": "Governance and executive accountability are materially shaped by an institutional or professional membership base.",
        "international nonprofit affiliate": "The entity is an affiliate within an international nonprofit network rather than a fully standalone organization.",
        "nonprofit or fiscally sponsored": "Accessible evidence did not resolve whether the organization is legally independent or operates under a fiscal sponsor.",
        "nonprofit/project": "The record describes a nonprofit or project-like entity but does not establish a clean standalone governance structure.",
        "chief operating officer": "The executive reports to a Chief Operating Officer and is therefore not the organization-wide top executive.",
        "not extracted": "The preserved evidence did not yield a reliable governance or reporting structure; this is missing information, not an affirmative structure classification.",
      };
      explanation = structures[normalized] || "This organization and leadership type was recorded to show how closely the role resembles RP's top-executive structure.";
    } else if (key === "remoteCategory") {
      explanation = normalized === "remote"
        ? "An official source describes this organization as fully remote, remote-first, or distributed without a regular shared office."
        : normalized.includes("in-person") || normalized.includes("hybrid")
          ? "An official source describes a regular office, work site, or hybrid arrangement; this category does not mean every employee works on site every day."
          : "The reviewed official sources did not establish an organization-wide remote or office-based work model.";
    } else if (key === "fiscalSponsorCategory") {
      explanation = normalized === "yes"
        ? "Official materials show that this organization legally or administratively hosts projects for other groups."
        : normalized === "no"
          ? "Reviewed official legal or program materials support that this organization does not itself offer fiscal sponsorship. Being sponsored by another organization is not the same as serving as a sponsor."
          : "The reviewed official sources did not establish whether this organization itself hosts fiscally sponsored projects.";
    } else {
      const weight = defaultDiscreteWeight(key, category);
      let rationale = "This mission and operating category is used to assess similarity to RP.";
      if (weight === 1) rationale += " It directly overlaps an RP cause area or evidence-oriented priority and receives the reference suggestion.";
      else if (weight >= 0.9) rationale += " It strongly overlaps research, evaluation, evidence, science, policy, data, or advisory work.";
      else if (weight >= 0.75) rationale += " It has a useful field-building, membership, or knowledge role, with a moderate operating-model difference.";
      else if (weight <= 0.45) rationale += " Grantmaking, foundation, or endowment activity is materially less comparable with RP's knowledge-production model.";
      else if (weight <= 0.55) rationale += " Delivery, university, regional, cultural, or local-service features make it a broader functional comparator.";
      else rationale += " It has partial functional overlap but a less direct mission or operating-model match.";
      explanation = `${rationale} Salary was not used to assign the mission area.`;
    }
    if (!RP_MODE) explanation = explanation.replaceAll("RP-like", "research-focused").replaceAll("RP’s", "a research nonprofit’s").replaceAll("RP's", "a research nonprofit's").replace(/\ban RP\b/g, "a research-focused").replace(/\bRP\b/g, "a research-focused nonprofit");
    return `${explanation} Suggested weight: ${defaultDiscreteWeight(key, category).toFixed(2)}; 1.00 is the reference. You can edit this value.`;
  }

  function ensureDiscreteWeights(key) {
    if (!state.discreteWeights[key]) state.discreteWeights[key] = {};
    rows().forEach((row) => {
      const category = String(row[key] || "Not reported");
      if (state.discreteWeights[key][category] == null) state.discreteWeights[key][category] = defaultDiscreteWeight(key, category);
    });
    return state.discreteWeights[key];
  }

  function wikipediaSearchUrl(organization) {
    return `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(organization)}`;
  }

  function wikipediaUrl(row) {
    return row.wikipediaUrl || wikipediaSearchUrl(row.organization);
  }

  function positionFloating(element, anchor, gap = 8) {
    const anchorBox = anchor.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    const left = clamp(anchorBox.left + anchorBox.width / 2 - box.width / 2, 8, window.innerWidth - box.width - 8);
    let top = anchorBox.top - box.height - gap;
    if (top < 8) top = anchorBox.bottom + gap;
    top = clamp(top, 8, window.innerHeight - box.height - 8);
    element.style.left = `${left}px`; element.style.top = `${top}px`;
  }

  function initializeHelpTooltips(root = document) {
    root.querySelectorAll(".info-tooltip[data-tooltip]").forEach((trigger) => {
      if (trigger.dataset.tooltipBound === "true") return;
      trigger.dataset.tooltipBound = "true";
      const show = () => {
        refs.helpTooltip.innerHTML = modelMathHtml(trigger.dataset.tooltip);
        refs.helpTooltip.hidden = false;
        positionFloating(refs.helpTooltip, trigger);
      };
      const hide = () => { refs.helpTooltip.hidden = true; };
      trigger.addEventListener("pointerenter", show); trigger.addEventListener("pointerleave", hide);
      trigger.addEventListener("focus", show); trigger.addEventListener("blur", hide);
      trigger.addEventListener("keydown", (event) => { if (event.key === "Escape") hide(); });
    });
    if (!helpTooltipGlobalListenersBound) {
      window.addEventListener("resize", () => { refs.helpTooltip.hidden = true; });
      window.addEventListener("scroll", () => { refs.helpTooltip.hidden = true; }, true);
      helpTooltipGlobalListenersBound = true;
    }
  }

  async function wikipediaPreview(row) {
    if (!row.wikipediaTitle) return null;
    if (wikipediaCache.has(row.organization)) return wikipediaCache.get(row.organization);
    const request = (async () => {
      const parameters = new URLSearchParams({
        action: "query", titles: row.wikipediaTitle, prop: "extracts|info",
        exintro: "1", explaintext: "1", exsentences: "2",
        inprop: "url", redirects: "1", format: "json", origin: "*",
      });
      const response = await fetch(`https://en.wikipedia.org/w/api.php?${parameters}`);
      if (!response.ok) throw new Error(`Wikipedia returned ${response.status}`);
      const payload = await response.json();
      return Object.values(payload.query?.pages || {})[0] || null;
    })().catch(() => null);
    wikipediaCache.set(row.organization, request);
    return request;
  }

  function scheduleOrganizationPreviewHide() {
    window.clearTimeout(organizationPreviewHideTimer);
    organizationPreviewHideTimer = window.setTimeout(() => { refs.organizationPreview.hidden = true; }, 180);
  }

  async function showOrganizationPreview(anchor, row) {
    window.clearTimeout(organizationPreviewHideTimer);
    refs.organizationPreview.dataset.rowId = row.id;
    $("#organization-preview-title").textContent = row.organization;
    $("#organization-preview-wikipedia").textContent = row.wikipediaTitle
      ? "Loading verified Wikipedia summary…"
      : "No verified Wikipedia article is available for this organization.";
    const homepage = $("#organization-preview-homepage");
    homepage.hidden = !row.homepageUrl; homepage.href = row.homepageUrl || "#";
    const wiki = $("#organization-preview-wiki");
    wiki.href = wikipediaUrl(row);
    wiki.textContent = row.wikipediaTitle ? "Open Wikipedia article ↗" : "Search Wikipedia ↗";
    refs.organizationPreview.hidden = false;
    positionFloating(refs.organizationPreview, anchor, 10);
    const result = await wikipediaPreview(row);
    if (refs.organizationPreview.dataset.rowId !== row.id) return;
    if (!row.wikipediaTitle) return;
    if (!result) {
      $("#organization-preview-wikipedia").textContent = "The verified Wikipedia summary could not be loaded.";
      return;
    }
    $("#organization-preview-wikipedia").textContent = result.extract || "No introductory Wikipedia summary is available.";
    if (result.fullurl) wiki.href = result.fullurl;
    positionFloating(refs.organizationPreview, anchor, 10);
  }

  function salaryForBasis(row, inflationAdjusted) {
    const values = inflationAdjusted ? row.salary : row.nominalSalary;
    const modelRecord = state.view === "model" ? MODEL_TRAINING_BY_ID.get(row.id) : null;
    const measure = modelRecord?.observation === "cash_proxy"
      ? "cash"
      : rowStream(row) === "jobAds" || state.view === "model" ? "base" : state.measure;
    const value = values?.[measure];
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  function salary(row) { return salaryForBasis(row, state.inflationAdjusted); }

  function salaryRange(row) {
    if (rowStream(row) !== "jobAds") return null;
    return state.inflationAdjusted ? row.range : row.nominalRange;
  }

  function reportedSalaryDisplay(row) {
    if (rowStream(row) !== "jobAds") {
      return compactMoney(salaryForBasis(row, false));
    }
    const range = row.reportedRange || row.nominalRange;
    if (range?.low == null || range?.high == null) return "—";
    const currency = row.reportedCurrency || "USD";
    const suffix = row.reportedPayPeriod && row.reportedPayPeriod !== "year" ? `/${row.reportedPayPeriod}` : "";
    if (range.low === range.high) return `${compactCurrency(range.low, currency)}${suffix}`;
    const high = compactCurrency(range.high, currency);
    const symbol = { USD: "$", GBP: "£", EUR: "€" }[currency] || `${currency} `;
    return `${compactCurrency(range.low, currency)}–${high.startsWith(symbol) ? high.slice(symbol.length) : high}${suffix}`;
  }

  function priceBasisLabel() {
    return state.inflationAdjusted ? DATA.priceBasis : "Source-year USD";
  }

  function compensationMeasureLabel() {
    if (isCeoPosition()) return "Salary";
    if (state.measure === "base") return "Base pay";
    if (state.measure === "total") return "Total pay";
    return "Reported pay";
  }

  function compactCompensationMeasureLabel() {
    return isCeoPosition() ? "Salary" : state.measure === "base" ? "Base pay"
      : state.measure === "total" ? "Total pay" : "Reported pay";
  }

  function positionSalaryLabel() {
    const position = positionDefinition();
    return `${position.metricLabel || position.pageLabel} Salary`;
  }

  function compactNumber(value) {
    if (value == null || !Number.isFinite(value)) return "—";
    const absolute = Math.abs(value);
    if (absolute >= 1_000) return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
    if (absolute >= 10) return value.toLocaleString("en-US", { maximumFractionDigits: 1 });
    if (absolute >= 1) return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
    if (absolute >= 0.01) return value.toLocaleString("en-US", { maximumFractionDigits: 3 });
    return value.toPrecision(3);
  }

  const numericVariables = {
    salary: {
      get shortLabel() { return positionSalaryLabel(); }, label: () => `${positionSalaryLabel()} (${priceBasisLabel()})`,
      value: salary, format: compactMoney, fullFormat: money, logarithmic: false,
    },
    expenses: {
      shortLabel: "Expenses", label: () => "Annual expenses",
      value: (row) => row.expenses, format: compactMoney, fullFormat: money, logarithmic: true,
    },
    revenue: {
      shortLabel: "Revenue", label: () => "Annual revenue",
      value: (row) => row.revenue, format: compactMoney, fullFormat: money, logarithmic: true,
    },
    staff: {
      shortLabel: "Staff", label: () => "Staff count",
      value: (row) => row.staff, format: (value) => value == null ? "—" : Math.round(value).toLocaleString("en-US"),
      fullFormat: (value) => value == null ? "—" : `${Math.round(value).toLocaleString("en-US")} staff`, logarithmic: true,
    },
    comparabilityScore: {
      shortLabel: "Similarity score", label: () => "Similarity score",
      value: (row) => row.comparabilityScore, format: (value) => value == null ? "—" : `${Math.round(value)}`,
      fullFormat: (value) => value == null ? "—" : `${Number(value).toFixed(1)} / 100`, logarithmic: false,
    },
    compensationYear: {
      shortLabel: "Pay year", label: () => "Pay year",
      value: (row) => row.compensationYear, format: (value) => value == null ? "—" : `${Math.round(value)}`,
      fullFormat: (value) => value == null ? "—" : `${Math.round(value)}`, logarithmic: false,
    },
    highestPaidOtherEmployee: {
      get shortLabel() { return `Non-${positionDefinition().pageLabel} highest-paid employee (40h)`; },
      label: () => `Non-${positionDefinition().pageLabel} highest-paid eligible employee in the same filing (40h equivalent, ${priceBasisLabel()})`,
      value: (row) => {
        const measure = rowStream(row) === "jobAds" ? "base" : state.measure;
        const observation = row.highestPaidOtherEmployee40h?.[measure];
        const value = state.inflationAdjusted ? observation?.adjusted : observation?.nominal;
        return Number.isFinite(value) && value > 0 ? value : null;
      },
      format: compactMoney,
      fullFormat: money,
      logarithmic: false,
      highestPaidOtherEmployee: true,
    },
  };

  function filingSourceId(row) {
    return row?.sourceId || String(row?.id || "").split("::", 1)[0];
  }

  function sameFilingPositionMatches(row, positionKey) {
    if (!row || !POSITION_BY_KEY.has(positionKey)) return [];
    if (positionKey === state.position) return salary(row) == null ? [] : [row];
    const sourceId = filingSourceId(row);
    if (!sourceId || !Number.isFinite(row.compensationYear)) return [];
    const isRpReference = row.analysisStatus === "reference_not_analyzed" || row.id === DATA.rpReference?.id;
    const candidates = isRpReference
      ? activeRpReferences(positionKey)
      : positionIncumbents(positionKey).filter(presetSelected);
    return candidates.filter((candidate) => (
      filingSourceId(candidate) === sourceId
      && candidate.compensationYear === row.compensationYear
      && candidate.id !== row.id
      && salaryForBasis(candidate, state.inflationAdjusted) != null
    ));
  }

  function sameFilingPositionSalary(row, positionKey) {
    const matched = sameFilingPositionMatches(row, positionKey);
    return matched.length === 1 ? salaryForBasis(matched[0], state.inflationAdjusted) : null;
  }

  POSITION_CATALOG.forEach((position) => {
    const key = `position:${position.key}`;
    numericVariables[key] = {
      shortLabel: `${position.metricLabel || position.label} salary`,
      label: () => `${position.metricLabel || position.label} compensation (${priceBasisLabel()}; unique same-filing match)`,
      value: (row) => sameFilingPositionSalary(row, position.key),
      format: compactMoney,
      fullFormat: money,
      logarithmic: false,
      positionKey: position.key,
    };
  });

  function selectableNumericVariables(retainedKeys = []) {
    const nonPosition = Object.entries(numericVariables).filter(([, variable]) => !variable.positionKey);
    const positions = SELECTABLE_POSITIONS.map((position) => [`position:${position.key}`, numericVariables[`position:${position.key}`]]);
    // A saved title-specific metric must not silently acquire a broader denominator.
    const retained = [...new Set(retainedKeys)].filter((key) =>
      POOLED_POSITION_PARENT.has(numericVariables[key]?.positionKey));
    return [...nonPosition, ...positions, ...retained.map((key) => [key, numericVariables[key]])];
  }

  const axisStateKeys = { histogram: "histogramAxis", scatterX: "scatterXAxis", scatterY: "scatterYAxis" };

  function axisExpression(axisKey) { return state[axisStateKeys[axisKey]]; }
  function axisMode(axisKey) { return state.axisModes[axisKey]; }

  function recommendedAxisScale(axisKey) {
    const numerator = numericVariables[axisExpression(axisKey).numerator] || numericVariables.salary;
    return axisMode(axisKey) === "ratio" || numerator.logarithmic ? "log" : "linear";
  }

  function normalizeAxisExpressions(axisKey = null) {
    const axisKeys = axisKey ? [axisKey] : Object.keys(axisStateKeys);
    axisKeys.forEach((key) => {
      if (axisMode(key) !== "ratio") return;
      const expression = axisExpression(key);
      if (expression.numerator !== expression.denominator) return;
      expression.denominator = Object.keys(numericVariables).find((key) => key !== expression.numerator);
    });
  }

  function axisDescriptor(axisKey) {
    const expression = axisExpression(axisKey);
    const numerator = numericVariables[expression.numerator] || numericVariables.salary;
    const denominator = numericVariables[expression.denominator] || numericVariables.expenses;
    const mode = axisMode(axisKey);
    const scaleSetting = state.axisScales[axisKey];
    const logarithmic = scaleSetting === "log";
    if (mode === "value") {
      return {
        axisKey, label: numerator.label(), shortLabel: numerator.shortLabel, format: numerator.format,
        fullFormat: numerator.fullFormat, mode, scaleSetting, logarithmic,
        primaryLabel: (row) => expression.numerator === "salary" ? measureLabel(row) : numerator.label(),
        value: (row) => numerator.value(row),
      };
    }
    const ratioLabel = (variableKey, variable) => variableKey === "salary" ? positionSalaryLabel() : variable.shortLabel;
    const numeratorLabel = ratioLabel(expression.numerator, numerator);
    const denominatorLabel = ratioLabel(expression.denominator, denominator);
    return {
      axisKey,
      label: `${numeratorLabel} / ${denominatorLabel}`,
      shortLabel: `${numeratorLabel} / ${denominatorLabel}`,
      format: compactNumber,
      fullFormat: (value) => value == null || !Number.isFinite(value) ? "—" : value.toLocaleString("en-US", { maximumSignificantDigits: 5 }),
      mode, scaleSetting, logarithmic,
      primaryLabel: () => `${numeratorLabel} / ${denominatorLabel}`,
      value: (row) => {
        const top = numerator.value(row);
        const bottom = denominator.value(row);
        return Number.isFinite(top) && Number.isFinite(bottom) && top > 0 && bottom > 0 ? top / bottom : null;
      },
    };
  }

  function axisUsesSalary(axisKey) {
    const expression = axisExpression(axisKey);
    return expression.numerator === "salary"
      || (axisMode(axisKey) === "ratio" && expression.denominator === "salary");
  }

  function axisValueAtSalary(axisKey, row, salaryValue) {
    const expression = axisExpression(axisKey);
    const valueFor = (key) => key === "salary" ? salaryValue : numericVariables[key]?.value(row);
    const numerator = valueFor(expression.numerator);
    if (axisMode(axisKey) === "value") return numerator;
    const denominator = valueFor(expression.denominator);
    return Number.isFinite(numerator) && Number.isFinite(denominator) && numerator > 0 && denominator > 0
      ? numerator / denominator : null;
  }

  function axisInterval(axisKey, row) {
    if (!state.showJobAdIntervals || !axisUsesSalary(axisKey)) return null;
    const range = salaryRange(row);
    if (!(range?.low > 0) || !(range?.high > range.low)) return null;
    const first = axisValueAtSalary(axisKey, row, range.low);
    const second = axisValueAtSalary(axisKey, row, range.high);
    if (!Number.isFinite(first) || !Number.isFinite(second) || first <= 0 || second <= 0) return null;
    return { low: Math.min(first, second), high: Math.max(first, second), atLowSalary: first, atHighSalary: second };
  }

  function axisGeometry(descriptor) {
    return descriptor.logarithmic
      ? { transform: Math.log, inverse: Math.exp, jacobian: (value) => value }
      : { transform: (value) => value, inverse: (value) => value, jacobian: () => 1 };
  }

  function axisDisplayLabel(descriptor) {
    return descriptor.label;
  }

  function variableEligibility(row, variableKey, requirePositive = false) {
    const variable = numericVariables[variableKey];
    if (!variable) return { eligible: false, reason: "The selected measure is unavailable." };
    const value = variable.value(row);
    if (Number.isFinite(value) && (!requirePositive || value > 0)) return { eligible: true, value, reason: "" };
    if (variableKey.startsWith("position:")) {
      const positionKey = variableKey.slice("position:".length);
      const label = POSITION_BY_KEY.get(positionKey)?.label || humanizeCategory(positionKey);
      const matches = sameFilingPositionMatches(row, positionKey);
      if (matches.length > 1) {
        return { eligible: false, value: null, reason: `More than one ${label} compensation row appears in the same filing, so no unique match can be used.` };
      }
      return { eligible: false, value: null, reason: `No unique positive ${label} compensation row is available from the same filing.` };
    }
    if (variableKey === "highestPaidOtherEmployee") {
      return {
        eligible: false,
        value: null,
        reason: `No eligible positive employee-pay disclosure other than the selected ${positionDefinition().pageLabel} is available in the same Form 990 filing.`,
      };
    }
    const reasons = {
      salary: `No usable ${measureLabel(row)} record is available.`,
      expenses: "Annual expenses are not reported for this record.",
      revenue: "Annual revenue is not reported for this record.",
      staff: "A comparable staff count is not reported for this record.",
      comparabilityScore: "A similarity score is not available for this record.",
      compensationYear: "The pay year is not reported for this record.",
    };
    const label = variable.shortLabel || humanizeCategory(variableKey);
    const reason = Number.isFinite(value) && requirePositive
      ? `${label} must be greater than zero for this plot.`
      : reasons[variableKey] || `${label} is not reported for this record.`;
    return { eligible: false, value: null, reason };
  }

  function axisEligibility(axisKey, row) {
    const expression = axisExpression(axisKey);
    const descriptor = axisDescriptor(axisKey);
    const positiveValueRequired = descriptor.logarithmic || axisKey === "histogram";
    const numerator = variableEligibility(
      row,
      expression.numerator,
      axisMode(axisKey) === "ratio" || positiveValueRequired,
    );
    if (!numerator.eligible) return numerator;
    if (axisMode(axisKey) === "ratio") {
      const denominator = variableEligibility(row, expression.denominator, true);
      if (!denominator.eligible) return denominator;
    }
    const value = descriptor.value(row);
    if (!Number.isFinite(value) || (positiveValueRequired && value <= 0)) {
      return { eligible: false, value: null, reason: `${descriptor.shortLabel} cannot be plotted on the selected axis.` };
    }
    return { eligible: true, value, reason: "" };
  }

  function plotEligibility(row) {
    if (state.view === "model") {
      if (!isCeoPosition()) return { eligible: false, reason: "The predictive model is currently validated only for CEO pay." };
      const trainingRecord = MODEL_TRAINING_BY_ID.get(row.id);
      if (!trainingRecord) {
        return { eligible: false, reason: "This record is outside the model's reviewed training cohort." };
      }
      const activeTrainingIds = new Set(activeModelTrainingRecords().map((record) => String(record.id)));
      if (!activeTrainingIds.has(String(trainingRecord.id))) {
        return { eligible: false, reason: "This record is not used by the selected model specification." };
      }
      if (["gam", "linear", "intercept", "svr", "gp"].includes(state.modelMethod) && trainingRecord.observation !== "exact_base") {
        return {
          eligible: false,
          reason: `${currentModelComparisonRow().label} uses exact Form 990 base salaries only.`,
        };
      }
      if (trainingRecord.source === "job_ad" && !state.modelUseAdRanges) {
        return { eligible: false, reason: "Advertised ranges are switched off for this model prediction." };
      }
      const reason = trainingRecord.observation === "cash_proxy"
        ? "Included through the model's separate cash-to-base measurement layer."
        : trainingRecord.source === "job_ad"
          ? "Included through the model's advertised-range likelihood."
          : "Included as an exact Form 990 base-salary observation.";
      return { eligible: true, reason, trainingRecord };
    }
    if (state.view === "histogram") return axisEligibility("histogram", row);
    if (state.scatterPlotMode === "matrix") {
      const available = scatterMatrixColumns().filter((column) => state.scatterMatrix.features.includes(column.key) && Number.isFinite(column.value(row))).length;
      return { eligible: available >= 2, reason: available >= 2 ? "Available in at least one matrix pair." : "Fewer than two selected matrix features are available." };
    }
    const horizontal = axisEligibility("scatterX", row);
    if (!horizontal.eligible) return { ...horizontal, reason: `Horizontal axis: ${horizontal.reason}` };
    const vertical = axisEligibility("scatterY", row);
    if (!vertical.eligible) return { ...vertical, reason: `Vertical axis: ${vertical.reason}` };
    return { eligible: true, reason: "" };
  }

  function axisItems(axisKey) {
    const descriptor = axisDescriptor(axisKey);
    return selectedRows((row) => axisEligibility(axisKey, row).eligible)
      .map((item) => ({ ...item, value: descriptor.value(item.row) }));
  }

  function currentPlotItems() {
    if (state.view === "histogram") return axisItems("histogram");
    if (state.view === "model") return [];
    const xDescriptor = axisDescriptor("scatterX");
    const yDescriptor = axisDescriptor("scatterY");
    return selectedRows((row) => axisEligibility("scatterX", row).eligible && axisEligibility("scatterY", row).eligible)
      .map((item) => ({
        ...item,
        xValue: xDescriptor.value(item.row),
        yValue: yDescriptor.value(item.row),
        value: yDescriptor.value(item.row),
      }));
  }

  function analysisAxisKey() { return state.view === "scatter" ? "scatterY" : state.view === "histogram" ? "histogram" : null; }
  function analysisItems() { return state.view === "model" ? [] : state.view === "scatter" ? currentPlotItems() : axisItems("histogram"); }

  function sampleQuantile(values, probability) {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!sorted.length) return NaN;
    const position = clamp(probability, 0, 1) * (sorted.length - 1);
    const lower = Math.floor(position); const upper = Math.ceil(position);
    const fraction = position - lower;
    return sorted[lower] * (1 - fraction) + sorted[upper] * fraction;
  }

  function effectiveSampleSize(weights) {
    const sum = weights.reduce((total, value) => total + value, 0);
    const sumSquares = weights.reduce((total, value) => total + value * value, 0);
    return sumSquares > 0 ? (sum * sum) / sumSquares : 0;
  }

  function uniformScaleCalibration(candidateRows, status, distances = null) {
    const distanceMap = distances || new Map(candidateRows.map((row) => [row.id, 0]));
    return {
      bandwidth: null,
      ess: candidateRows.length,
      maximum: candidateRows.length ? 1 : 0,
      expenseScale: null,
      staffScale: null,
      status,
      distances: distanceMap,
      weights: new Map(candidateRows.map((row) => [row.id, 1])),
    };
  }

  function scaleSimilarityCalibration(candidateRows, requestedTargetEss = state.autoTargetEss) {
    if (!candidateRows.length) throw new Error("Auto-weight calibration received an empty Form 990 sample.");
    if (candidateRows.length === 1) return uniformScaleCalibration(candidateRows, "uniform_small_sample");
    const logExpenses = candidateRows.map((row) => row.expenses > 0 ? Math.log(row.expenses) : NaN);
    const logStaff = candidateRows.map((row) => row.staff > 0 ? Math.log(row.staff) : NaN);
    const observedExpenses = logExpenses.filter(Number.isFinite);
    const observedStaff = logStaff.filter(Number.isFinite);
    if (observedExpenses.length < 2 || observedStaff.length < 2) {
      return uniformScaleCalibration(candidateRows, "uniform_insufficient_scale");
    }
    const robustScale = (values) => Math.max(
      (sampleQuantile(values, 0.75) - sampleQuantile(values, 0.25)) / 1.349,
      0.1,
    );
    const expenseScale = robustScale(observedExpenses);
    const staffScale = robustScale(observedStaff);
    const expenseMedian = sampleQuantile(observedExpenses, 0.5);
    const staffMedian = sampleQuantile(observedStaff, 0.5);
    const rpExpense = Math.log(AUTO_WEIGHT_TARGET.expenses);
    const rpStaff = Math.log(AUTO_WEIGHT_TARGET.staff);
    const distances = candidateRows.map((row, index) => {
      const expenseMissing = !Number.isFinite(logExpenses[index]);
      const staffMissing = !Number.isFinite(logStaff[index]);
      const expense = expenseMissing ? expenseMedian : logExpenses[index];
      const staff = staffMissing ? staffMedian : logStaff[index];
      const d2 = ((expense - rpExpense) / expenseScale) ** 2
        + ((staff - rpStaff) / staffScale) ** 2
        + Number(expenseMissing) + Number(staffMissing);
      return { row, distance: Math.sqrt(d2) };
    });
    const targetEss = Math.min(requestedTargetEss, distances.length);
    const distanceMap = new Map(distances.map(({ row, distance }) => [row.id, distance]));
    if (targetEss === distances.length) {
      return uniformScaleCalibration(candidateRows, "uniform_target_exceeds_sample", distanceMap);
    }
    const metricsAt = (bandwidth) => {
      const raw = distances.map(({ distance }) => Math.exp(-0.5 * (distance / bandwidth) ** 2));
      const total = raw.reduce((sum, value) => sum + value, 0);
      const normalized = total > 0 ? raw.map((value) => (raw.length * value) / total) : raw;
      return {
        raw, normalized, ess: effectiveSampleSize(raw),
        maximum: normalized.length ? Math.max(...normalized) : 0,
      };
    };
    let low = 0.05; let high = 1;
    while (high < 512) {
      const metrics = metricsAt(high);
      if (metrics.ess >= targetEss && metrics.maximum <= 6) break;
      high *= 2;
    }
    const feasible = metricsAt(high);
    if (feasible.ess + 1e-8 < targetEss || feasible.maximum > 6 + 1e-8) {
      throw new Error("Auto-weight bandwidth calibration could not satisfy its ESS and maximum-weight constraints.");
    }
    for (let iteration = 0; iteration < 60; iteration += 1) {
      const midpoint = (low + high) / 2;
      const metrics = metricsAt(midpoint);
      if (metrics.ess >= targetEss && metrics.maximum <= 6) high = midpoint;
      else low = midpoint;
    }
    const bandwidth = high;
    const metrics = metricsAt(bandwidth);
    return {
      bandwidth, ess: metrics.ess, maximum: metrics.maximum,
      expenseScale, staffScale,
      status: "adaptive_kernel",
      distances: distanceMap,
      weights: new Map(distances.map(({ row }, index) => [row.id, metrics.normalized[index]])),
    };
  }

  function boundedMeanOneWeights(ratios, minimum = 0.5, maximum = 1.5) {
    if (!ratios.length || ratios.some((value) => !Number.isFinite(value) || value <= 0)) {
      throw new Error("Posting Auto-weight normalization received an invalid score ratio.");
    }
    const meanAt = (multiplier) => ratios.reduce(
      (sum, value) => sum + clamp(value * multiplier, minimum, maximum), 0,
    ) / ratios.length;
    let low = 0;
    let high = 1;
    while (meanAt(high) < 1 && high < 1e6) high *= 2;
    if (meanAt(high) < 1) throw new Error("Posting Auto-weights could not be normalized to mean 1 within their bounds.");
    for (let iteration = 0; iteration < 80; iteration += 1) {
      const midpoint = (low + high) / 2;
      if (meanAt(midpoint) >= 1) high = midpoint;
      else low = midpoint;
    }
    const weights = ratios.map((value) => clamp(value * high, minimum, maximum));
    const mean = weights.reduce((sum, value) => sum + value, 0) / weights.length;
    if (Math.abs(mean - 1) > 1e-8) throw new Error("Posting Auto-weights did not normalize to mean 1.");
    return { weights, multiplier: high };
  }

  function postingMatchCalibration(candidateRows) {
    if (!candidateRows.length) throw new Error("Auto-weight calibration received an empty recruitment-posting sample.");
    const scores = candidateRows.map((row) => {
      const score = Number(row.comparabilityScore);
      if (!Number.isFinite(score) || score <= 0) {
        throw new Error(`Invalid frozen match score for recruitment posting ${row.id}.`);
      }
      return score;
    });
    const scoreMean = scores.reduce((sum, score) => sum + score, 0) / scores.length;
    const ratios = scores.map((score) => score / scoreMean);
    const bounded = boundedMeanOneWeights(ratios);
    return {
      bandwidth: null,
      ess: effectiveSampleSize(bounded.weights),
      maximum: Math.max(...bounded.weights),
      minimum: Math.min(...bounded.weights),
      scoreMean,
      normalizationMultiplier: bounded.multiplier,
      status: "posting_match_score",
      scores: new Map(candidateRows.map((row, index) => [row.id, scores[index]])),
      weights: new Map(candidateRows.map((row, index) => [row.id, bounded.weights[index]])),
    };
  }

  function autoWeightCalibrations(candidateRows, targetEss = state.autoTargetEss) {
    const incumbents = candidateRows.filter((row) => rowStream(row) === "incumbents");
    const jobAds = candidateRows.filter((row) => rowStream(row) === "jobAds");
    const calibrations = new Map();
    if (incumbents.length) calibrations.set("incumbents", scaleSimilarityCalibration(incumbents, targetEss));
    if (jobAds.length) calibrations.set("jobAds", postingMatchCalibration(jobAds));
    return calibrations;
  }

  function baseWeight(row, autoCalibrations = new Map()) {
    const latestYear = Math.max(...rows().map((item) => item.compensationYear || 0));
    let weight = 1;
    if (state.weightings.has("comparability")) {
      const stream = rowStream(row);
      const autoWeight = autoCalibrations.get(stream)?.weights.get(row.id);
      if (!Number.isFinite(autoWeight) || autoWeight <= 0) throw new Error(`Missing Auto-weight for ${row.id}.`);
      weight *= autoWeight;
    }
    if (state.weightings.has("size")) weight *= row.expenses && row.expenses > 0
      ? Math.exp(-0.5 * (Math.log(row.expenses / state.targetExpense) / state.expenseBandwidth) ** 2) : 0.45;
    if (state.weightings.has("staff")) weight *= row.staff && row.staff > 0
      ? Math.exp(-0.5 * (Math.log(row.staff / state.targetStaff) / state.staffBandwidth) ** 2) : 0.45;
    if (state.weightings.has("recency")) weight *= row.compensationYear
      ? 0.5 ** (Math.max(0, latestYear - row.compensationYear) / state.recencyHalfLife) : 0.45;
    DISCRETE_WEIGHT_KEYS.forEach((key) => {
      if (!state.weightings.has(key)) return;
      const category = String(row[key] || "Not reported");
      weight *= ensureDiscreteWeights(key)[category];
    });
    return weight;
  }

  function weightedSelection(eligibleForPlot = () => true) {
    const candidateRows = rows()
      .filter((row) => (
        passesFilters(row)
        && salary(row) != null
        && rowInclusion(row).get(row.id)
        && eligibleForPlot(row)
      ));
    const autoCalibrations = state.weightings.has("comparability")
      ? autoWeightCalibrations(candidateRows)
      : new Map();
    const selected = candidateRows
      .map((row) => ({
        row, value: salary(row), automaticWeight: baseWeight(row, autoCalibrations),
        customWeight: rowCustomWeights(row).get(row.id) ?? 1,
      }))
      .filter((item) => item.automaticWeight > 0 && Number.isFinite(item.automaticWeight));
    if (!isCeoPosition()) {
      const organizationTotals = new Map();
      selected.forEach((item) => {
        const organization = String(item.row.organization || "Not reported");
        organizationTotals.set(organization, (organizationTotals.get(organization) || 0) + 1);
      });
      selected.forEach((item) => {
        const organization = String(item.row.organization || "Not reported");
        item.rawWeight = (item.automaticWeight / organizationTotals.get(organization)) * item.customWeight;
      });
    } else {
      const balanceGroupCounts = new Map();
      selected.forEach((item) => {
        const group = String(item.row.organizationBalanceGroup || "").trim();
        if (group) balanceGroupCounts.set(group, (balanceGroupCounts.get(group) || 0) + 1);
      });
      selected.forEach((item) => {
        const group = String(item.row.organizationBalanceGroup || "").trim();
        const organizationShare = group ? 1 / balanceGroupCounts.get(group) : 1;
        item.rawWeight = item.automaticWeight * organizationShare * item.customWeight;
      });
    }
    const positive = selected.filter((item) => item.rawWeight > 0 && Number.isFinite(item.rawWeight));
    if (state.weightings.has("streamBalanced") && state.stream === "combined") {
      const streamTotals = new Map();
      positive.forEach((item) => streamTotals.set(rowStream(item.row), (streamTotals.get(rowStream(item.row)) || 0) + item.rawWeight));
      positive.forEach((item) => { item.rawWeight /= streamTotals.get(rowStream(item.row)) || 1; });
    }
    const mean = positive.length ? positive.reduce((sum, item) => sum + item.rawWeight, 0) / positive.length : 0;
    return positive.map(({ row, value, rawWeight }) => ({ row, value, weight: mean ? rawWeight / mean : 0 }));
  }

  function selectedRows(eligibleForPlot) {
    return weightedSelection(eligibleForPlot);
  }

  function passesFilters(row) {
    const categoricalMatch = Object.entries(state.filters).every(([key, selected]) => {
      if (selected == null) return true;
      return selected.has(String(row[key] || "Not reported"));
    });
    if (!categoricalMatch) return false;
    return ["salary", "expenses", "matchScore"].every((key) => {
      const range = state.ranges[key];
      if (range.min == null || range.max == null) return true;
      const restricted = range.low > range.min || range.high < range.max;
      const value = key === "salary" ? salary(row) : key === "expenses" ? row.expenses : row.comparabilityScore;
      if (value == null) return !restricted;
      return value >= range.low && value <= range.high;
    });
  }

  function presetSelected(row) {
    const available = salary(row) != null;
    if (state.sample === "sensitivity") return Boolean(available && (
      row.defaultIncluded || ["sensitivity_only", "structural_sensitivity", "sensitivity_hours_review"].includes(row.analysisStatus)
    ));
    if (state.sample === "clean") return Boolean(row.defaultIncluded && row.structurallyClean && available);
    if (state.sample === "tierA") return Boolean(row.defaultIncluded && available && (row.tier === "A" || row.tier === "strict_primary"));
    if (state.sample === "observed") return available;
    return Boolean(row.defaultIncluded && available);
  }

  function applyPreset() {
    for (const row of rows()) rowInclusion(row).set(row.id, presetSelected(row));
  }

  function configureRanges() {
    const salaries = rows().map(salary).filter((value) => value != null && Number.isFinite(value));
    const expenses = rows().map((row) => row.expenses).filter((value) => value != null && value > 0 && Number.isFinite(value));
    const salaryMin = salaries.length ? Math.floor(Math.min(...salaries) / 10_000) * 10_000 : 0;
    const salaryMax = salaries.length ? Math.max(salaryMin + 10_000, Math.ceil(Math.max(...salaries) / 10_000) * 10_000) : 10_000;
    const expenseMin = expenses.length ? Math.min(...expenses) : 1;
    const expenseMax = expenses.length ? Math.max(expenseMin + 1, Math.max(...expenses)) : 2;
    state.ranges.salary = { min: salaryMin, max: salaryMax, low: salaryMin, high: salaryMax };
    state.ranges.expenses = { min: expenseMin, max: expenseMax, low: expenseMin, high: expenseMax };
    Object.assign(state.ranges.expenses, defaultExpenseRange());
    state.ranges.matchScore = { min: 0, max: 100, low: 0, high: 100 };
    Object.assign(refs.salaryMin, { min: salaryMin, max: salaryMax, step: 5_000, value: salaryMin });
    Object.assign(refs.salaryMax, { min: salaryMin, max: salaryMax, step: 5_000, value: salaryMax });
    refs.salaryMin.disabled = !salaries.length; refs.salaryMax.disabled = !salaries.length;
    refs.expenseMin.value = expenseSliderPosition(state.ranges.expenses.low);
    refs.expenseMax.value = expenseSliderPosition(state.ranges.expenses.high);
    refs.expenseMin.disabled = !expenses.length; refs.expenseMax.disabled = !expenses.length;
    refs.matchScoreMin.value = 0; refs.matchScoreMax.value = 100;
    updateRangeLabels();
  }

  function defaultExpenseRange(range = state.ranges.expenses, stream = state.stream) {
    const band = defaultExpenseBand(stream);
    if (!band || range.min == null || range.max == null) return { low: range.min, high: range.max };
    const low = clamp(band.low, range.min, range.max);
    return { low, high: clamp(band.high, low, range.max) };
  }

  function expenseFromSlider(position) {
    const range = state.ranges.expenses;
    if (Number(position) <= 0) return range.min;
    if (Number(position) >= 1000) return range.max;
    if (range.min <= 0 || range.max <= range.min) return range.min;
    return Math.exp(Math.log(range.min) + (Number(position) / 1000) * Math.log(range.max / range.min));
  }

  function updateRange(key, changed) {
    const lowInput = key === "salary" ? refs.salaryMin : key === "expenses" ? refs.expenseMin : refs.matchScoreMin;
    const highInput = key === "salary" ? refs.salaryMax : key === "expenses" ? refs.expenseMax : refs.matchScoreMax;
    if (Number(lowInput.value) > Number(highInput.value)) {
      if (changed === "low") highInput.value = lowInput.value;
      else lowInput.value = highInput.value;
    }
    state.ranges[key].low = key === "expenses" ? expenseFromSlider(lowInput.value) : Number(lowInput.value);
    state.ranges[key].high = key === "expenses" ? expenseFromSlider(highInput.value) : Number(highInput.value);
    updateRangeLabels();
    renderAll();
  }

  function updateRangeLabels() {
    const salary = state.ranges.salary;
    const expenses = state.ranges.expenses;
    const matchScore = state.ranges.matchScore;
    refs.salaryRangeValue.value = salary.low === salary.min && salary.high === salary.max
      ? "All" : `${compactMoney(salary.low)}–${compactMoney(salary.high)}`;
    refs.expenseRangeValue.value = expenses.low === expenses.min && expenses.high === expenses.max
      ? "All" : `${compactMoney(expenses.low)}–${compactMoney(expenses.high)}`;
    refs.matchScoreRangeValue.value = matchScore.low === matchScore.min && matchScore.high === matchScore.max
      ? "All" : `${Math.round(matchScore.low)}–${Math.round(matchScore.high)}`;
    const salaryActive = refs.salaryRangeValue.value !== "All";
    const expenseActive = refs.expenseRangeValue.value !== "All";
    const matchScoreActive = refs.matchScoreRangeValue.value !== "All";
    refs.salaryFilterSummary.dataset.active = String(salaryActive);
    refs.expenseFilterSummary.dataset.active = String(expenseActive);
    refs.matchScoreFilterSummary.dataset.active = String(matchScoreActive);
    refs.salaryFilterSummary.setAttribute("aria-label", salaryActive
      ? `Filter salary, active range ${refs.salaryRangeValue.value}` : "Filter salary, all values included");
    refs.expenseFilterSummary.setAttribute("aria-label", expenseActive
      ? `Filter expenses, active range ${refs.expenseRangeValue.value}` : "Filter expenses, all values included");
    refs.matchScoreFilterSummary.setAttribute("aria-label", matchScoreActive
      ? `Filter similarity score, active range ${refs.matchScoreRangeValue.value}` : "Filter similarity score, all values included");
    refs.salaryFilterStatus.textContent = salaryActive
      ? `Salary filter · ${refs.salaryRangeValue.value}` : "All salaries included";
    refs.expenseFilterStatus.textContent = expenseActive
      ? `Expense filter · ${refs.expenseRangeValue.value}` : "All expenses included";
    refs.matchScoreFilterStatus.textContent = matchScoreActive
      ? `Similarity-score filter · ${refs.matchScoreRangeValue.value}` : "All similarity scores included";
    [["salary", refs.salaryMin, refs.salaryMax], ["expenses", refs.expenseMin, refs.expenseMax], ["matchScore", refs.matchScoreMin, refs.matchScoreMax]].forEach(([key, low, high]) => {
      const minimum = Number(low.min); const maximum = Number(low.max);
      const track = document.querySelector(`[data-range-filter="${key}"] .dual-range`);
      track.style.setProperty("--range-low", `${((Number(low.value) - minimum) / (maximum - minimum)) * 100}%`);
      track.style.setProperty("--range-high", `${((Number(high.value) - minimum) / (maximum - minimum)) * 100}%`);
    });
  }

  function weightedMean(items) {
    const total = items.reduce((sum, item) => sum + item.weight, 0);
    return total ? items.reduce((sum, item) => sum + item.value * item.weight, 0) / total : NaN;
  }

  function weightedQuantile(items, probability) {
    if (!items.length) return NaN;
    const sorted = [...items].sort((a, b) => a.value - b.value);
    const total = sorted.reduce((sum, item) => sum + item.weight, 0);
    const target = probability * total;
    let cumulative = 0;
    for (const item of sorted) {
      cumulative += item.weight;
      if (cumulative >= target) return item.value;
    }
    return sorted.at(-1).value;
  }

  function weightedPercentilePosition(items, value, accessor) {
    const valid = items.filter((item) => Number.isFinite(accessor(item)) && item.weight > 0);
    const totalWeight = valid.reduce((sum, item) => sum + item.weight, 0);
    if (!valid.length || !totalWeight || !Number.isFinite(value)) return null;
    const belowWeight = valid.reduce((sum, item) => sum + (accessor(item) < value ? item.weight : 0), 0);
    const equalWeight = valid.reduce((sum, item) => sum + (accessor(item) === value ? item.weight : 0), 0);
    return {
      percentile: ((belowWeight + equalWeight / 2) / totalWeight) * 100,
      count: valid.length,
    };
  }

  function percentilePositionLabel(items, value, accessor) {
    const valid = items.filter((item) => Number.isFinite(accessor(item)) && item.weight > 0);
    const position = weightedPercentilePosition(valid, value, accessor);
    if (!position) return "Unavailable";
    const modeled = fitModel(valid.map((item) => ({ ...item, value: accessor(item) })));
    const percentileValue = modeled?.cdf ? modeled.cdf(value) * 100 : position.percentile;
    const belowCount = valid.reduce((count, item) => count + (accessor(item) < value ? 1 : 0), 0);
    const equalCount = valid.reduce((count, item) => count + (accessor(item) === value ? 1 : 0), 0);
    const rank = belowCount + (Math.max(equalCount, 1) + 1) / 2;
    const percentile = clamp(percentileValue, 0, 100).toFixed(1).replace(/\.0$/, "");
    const formattedRank = Number.isInteger(rank) ? rank.toFixed(0) : rank.toFixed(1);
    return `${percentile} (#${formattedRank} / ${position.count})`;
  }

  function normalQuantile(p) {
    const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
    const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
    const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
    const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
    const plow = 0.02425;
    if (p < plow) {
      const q = Math.sqrt(-2 * Math.log(p));
      return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
        ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    if (p > 1 - plow) {
      const q = Math.sqrt(-2 * Math.log(1 - p));
      return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
        ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    const q = p - 0.5;
    const r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }

  function normalCdf(value) {
    const absolute = Math.abs(value);
    const t = 1 / (1 + 0.2316419 * absolute);
    const density = Math.exp(-(absolute ** 2) / 2) / Math.sqrt(2 * Math.PI);
    const tail = density * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return value >= 0 ? 1 - tail : tail;
  }

  function logGamma(z) {
    const coefficients = [676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406, 12.5073432786869, -0.13857109526572, 9.98436957801957e-6, 1.50563273514931e-7];
    if (z < 0.5) return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * z)) - logGamma(1 - z);
    let x = 0.9999999999998099;
    z -= 1;
    coefficients.forEach((coefficient, index) => { x += coefficient / (z + index + 1); });
    const t = z + coefficients.length - 0.5;
    return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
  }

  function gammaDeviance(delta) {
    return Math.abs(delta) < 0.001
      ? delta ** 2 * (0.5 - delta / 3 + delta ** 2 / 4 - delta ** 3 / 5 + delta ** 4 / 6)
      : delta - Math.log1p(delta);
  }

  function gammaP(shape, x) {
    if (x <= 0) return 0;
    // Temme's large-shape expansion (DLMF 8.12); avoid the slow central series.
    if (shape >= 100000) {
      const delta = (x - shape) / shape;
      const deviance = gammaDeviance(delta);
      const eta = Math.sign(delta) * Math.sqrt(2 * deviance);
      const correction = Math.abs(delta) < 0.001
        ? -1 / 3 + delta / 12 - 23 * delta ** 2 / 540
        : 1 / delta - 1 / eta;
      return clamp(normalCdf(eta * Math.sqrt(shape))
        - Math.exp(-shape * deviance) * correction / Math.sqrt(2 * Math.PI * shape), 0, 1);
    }
    const epsilon = 1e-12;
    let converged = false;
    if (x < shape + 1) {
      let sum = 1 / shape;
      let term = sum;
      let ap = shape;
      for (let n = 1; n < 10000; n += 1) {
        ap += 1;
        term *= x / ap;
        sum += term;
        if (Math.abs(term) < Math.abs(sum) * epsilon) { converged = true; break; }
      }
      if (!converged) throw new Error("Gamma CDF series did not converge.");
      return sum * Math.exp(-x + shape * Math.log(x) - logGamma(shape));
    }
    let b = x + 1 - shape;
    let c = 1 / 1e-30;
    let d = 1 / b;
    let h = d;
    for (let i = 1; i < 10000; i += 1) {
      const an = -i * (i - shape);
      b += 2;
      d = an * d + b;
      if (Math.abs(d) < 1e-30) d = 1e-30;
      c = b + an / c;
      if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d;
      const delta = d * c;
      h *= delta;
      if (Math.abs(delta - 1) < epsilon) { converged = true; break; }
    }
    if (!converged) throw new Error("Gamma CDF continued fraction did not converge.");
    return 1 - Math.exp(-x + shape * Math.log(x) - logGamma(shape)) * h;
  }

  function fitModel(items, fit = state.fit) {
    if (items.length < 2 || items.every((item) => item.value === items[0].value)) return null;
    const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);
    if (fit === "lognormal") {
      const mu = items.reduce((sum, item) => sum + Math.log(item.value) * item.weight, 0) / totalWeight;
      const variance = items.reduce((sum, item) => sum + (Math.log(item.value) - mu) ** 2 * item.weight, 0) / totalWeight;
      const sigma = Math.sqrt(Math.max(variance, 1e-9));
      return {
        quantile: (p) => Math.exp(mu + sigma * normalQuantile(p)),
        density: (x) => x <= 0 ? 0 : Math.exp(-((Math.log(x) - mu) ** 2) / (2 * sigma ** 2)) / (x * sigma * Math.sqrt(2 * Math.PI)),
        cdf: (x) => x <= 0 ? 0 : normalCdf((Math.log(x) - mu) / sigma),
      };
    }
    if (fit === "gamma") {
      const mean = weightedMean(items);
      const variance = items.reduce((sum, item) => sum + (item.value - mean) ** 2 * item.weight, 0) / totalWeight;
      const varianceFloor = Math.max(mean ** 2 * 1e-9, Number.EPSILON);
      const stableVariance = Math.max(variance, varianceFloor);
      const shape = Math.max(mean ** 2 / stableVariance, 0.01);
      const scale = Math.max(stableVariance / mean, Number.EPSILON);
      return {
        quantile: (p) => {
          let low = Math.log(Number.MIN_VALUE);
          let high = Math.max(mean * 4, 1);
          while (gammaP(shape, high / scale) < p) high *= 2;
          high = Math.log(high);
          for (let i = 0; i < 80; i += 1) {
            const mid = (low + high) / 2;
            if (gammaP(shape, Math.exp(mid) / scale) < p) low = mid; else high = mid;
          }
          return Math.exp((low + high) / 2);
        },
        density: (x) => {
          if (x <= 0) return 0;
          if (shape < 100000) return Math.exp((shape - 1) * Math.log(x) - x / scale - logGamma(shape) - shape * Math.log(scale));
          const delta = (x - mean) / mean;
          const deviance = gammaDeviance(delta);
          return Math.exp(-shape * deviance - Math.log(x)
            + 0.5 * Math.log(shape / (2 * Math.PI)) - 1 / (12 * shape));
        },
        cdf: (x) => x <= 0 ? 0 : gammaP(shape, x / scale),
      };
    }
    return null;
  }

  function distributionQuantile(items, p, fit = state.fit) {
    const model = fitModel(items, fit);
    return model ? model.quantile(p) : weightedQuantile(items, p);
  }

  function logNormalMixture(means, scales) {
    if (!means.length || means.length !== scales.length
      || means.some((value) => !Number.isFinite(value))
      || scales.some((value) => !Number.isFinite(value) || value <= 0)) {
      throw new Error("Invalid predictive distribution components.");
    }
    const cdfLog = (value) => means.reduce((sum, mean, index) => (
      sum + normalCdf((value - mean) / scales[index])
    ), 0) / means.length;
    const densityLog = (value) => means.reduce((sum, mean, index) => (
      sum + Math.exp(-0.5 * ((value - mean) / scales[index]) ** 2)
        / (scales[index] * Math.sqrt(2 * Math.PI))
    ), 0) / means.length;
    const density = (value) => value > 0 ? densityLog(Math.log(value)) / value : 0;
    density.logarithmic = densityLog;
    const quantiles = new Map();
    return {
      count: means.length,
      density,
      cdf: (value) => value > 0 ? cdfLog(Math.log(value)) : 0,
      expected: means.reduce((sum, mean, index) => sum + Math.exp(mean + scales[index] ** 2 / 2), 0) / means.length,
      quantile: (probability) => {
        if (!(probability > 0 && probability < 1)) throw new Error("Invalid predictive quantile probability.");
        if (!quantiles.has(probability)) {
          let low = Math.min(...means.map((mean, index) => mean - 12 * scales[index]));
          let high = Math.max(...means.map((mean, index) => mean + 12 * scales[index]));
          for (let i = 0; i < 60; i += 1) {
            const middle = (low + high) / 2;
            if (cdfLog(middle) < probability) low = middle; else high = middle;
          }
          quantiles.set(probability, Math.exp((low + high) / 2));
        }
        return quantiles.get(probability);
      },
    };
  }

  function svgElement(name, attributes = {}) {
    const element = document.createElementNS(SVG_NS, name);
    Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
    return element;
  }

  function appendRpMarker(svg, x, y, item, context = {}, size = 26) {
    const primaryFormat = context.primaryFormat || money;
    const group = svgElement("g", {
      class: "rp-chart-marker", transform: `translate(${x} ${y})`, tabindex: "0", role: "button",
      "aria-label": `Rethink Priorities reference, ${primaryFormat(item.value)}; excluded from calculations`,
    });
    group.append(svgElement("image", {
      href: "assets/rethink-priorities-favicon.png", x: -size / 2, y: -size / 2,
      width: size, height: size, preserveAspectRatio: "xMidYMid meet", class: "rp-chart-marker-logo",
    }));
    const tooltipEvent = (event) => {
      if (Number.isFinite(event.clientX) && Number.isFinite(event.clientY) && (event.clientX || event.clientY)) return event;
      const bounds = group.getBoundingClientRect();
      return { clientX: bounds.left + bounds.width / 2, clientY: bounds.top + bounds.height / 2 };
    };
    const show = (event) => showTooltip(tooltipEvent(event), item, { ...context, reference: true });
    group.addEventListener("pointerenter", show);
    group.addEventListener("pointermove", (event) => positionTooltip(event));
    group.addEventListener("pointerleave", hideTooltip);
    group.addEventListener("focus", show);
    group.addEventListener("blur", hideTooltip);
    group.addEventListener("click", () => focusRpReferenceRow(item.row.id));
    group.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") focusRpReferenceRow(item.row.id); });
    svg.append(group);
    return group;
  }

  function squareBinCount(items, axisMin, axisMax, innerWidth, innerHeight, geometry) {
    let best = { bins: 20, score: Infinity };
    const model = fitModel(items);
    const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);
    for (let count = 2; count <= 200; count += 1) {
      const totals = Array(count).fill(0);
      items.forEach((item) => {
        const position = geometry.transform(item.value);
        const index = clamp(Math.floor(((position - axisMin) / (axisMax - axisMin)) * count), 0, count - 1);
        totals[index] += item.weight;
      });
      const binWidth = (axisMax - axisMin) / count;
      const densityPeak = model ? Math.max(...Array.from({ length: 101 }, (_, index) => {
        const value = geometry.inverse(axisMin + (index / 100) * (axisMax - axisMin));
        return model.density(value) * geometry.jacobian(value) * totalWeight * binWidth;
      })) : 0;
      const maxTotal = Math.max(...totals, densityPeak, 1) * 1.1;
      const typicalWeight = items.reduce((sum, item) => sum + item.weight, 0) / items.length;
      const blockWidth = innerWidth / count;
      const blockHeight = innerHeight * typicalWeight / maxTotal;
      const sizePenalty = Math.min(blockWidth, blockHeight) < 7 ? (7 - Math.min(blockWidth, blockHeight)) / 2 : 0;
      const score = Math.abs(Math.log(blockWidth / Math.max(blockHeight, 0.1))) + sizePenalty;
      if (score < best.score) best = { bins: count, score };
    }
    return best.bins;
  }

  function appendCategoryLegend(colorMap) {
    colorMap.forEach((color, label) => {
      const item = document.createElement("span"); item.title = label;
      const swatch = document.createElement("i"); swatch.className = "swatch"; swatch.style.background = color;
      item.append(swatch, document.createTextNode(label)); refs.chartLegend.append(item);
    });
  }

  function renderHistogramLegend(colorMap) {
    refs.chartLegend.replaceChildren();
    appendCategoryLegend(colorMap);
    if (state.fit !== "empirical") {
      const density = document.createElement("span"); density.innerHTML = `<i class="line-swatch"></i> ${state.fit === "gamma" ? "Gamma" : "Lognormal"} density`;
      refs.chartLegend.append(density);
    }
    const rug = document.createElement("span"); rug.innerHTML = '<i class="rug-swatch"></i> Individual values'; refs.chartLegend.append(rug);
  }

  function quantilePercentiles() {
    if (state.quantileGranularity === "deciles") return Array.from({ length: 9 }, (_, index) => (index + 1) * 10);
    if (state.quantileGranularity === "percentiles") return Array.from({ length: 99 }, (_, index) => index + 1);
    if (state.quantileGranularity !== "custom") return [20, 40, 60, 80];
    const tokens = state.customQuantiles.split(",").map((value) => Number(value.trim()));
    const valid = tokens.length > 0 && tokens.every((value) => Number.isFinite(value) && value > 0 && value < 100);
    return valid ? [...new Set(tokens)].sort((a, b) => a - b) : [];
  }

  function appendOutlinedDensityPath(svg, path) {
    svg.append(svgElement("path", { d: path, class: "density-line-outline" }));
    svg.append(svgElement("path", { d: path, class: "density-line" }));
  }

  function appendCurveQuantileMarks(svg, model, percentiles, xScale, yScale, margin, sumWeight, binWidthAxis, axisMin, axisMax, formatter, geometry, curveYForValue = null, avoidBounds = []) {
    if (!state.markCurve || !model || !percentiles.length || percentiles.length >= 21) return;
    const expectedWeight = (value) => model.density(value) * geometry.jacobian(value) * sumWeight * binWidthAxis;
    const curveY = curveYForValue || ((value) => margin.top + yScale(expectedWeight(value)));
    const delta = Math.max((axisMax - axisMin) / 1500, Number.EPSILON);
    const candidates = [];
    percentiles.forEach((percentile) => {
      const value = model.quantile(percentile / 100);
      if (!Number.isFinite(value) || value <= 0) return;
      const position = geometry.transform(value);
      if (position < axisMin || position > axisMax) return;
      const x = xScale(value);
      const y = curveY(value);
      const before = geometry.inverse(Math.max(axisMin, position - delta));
      const after = geometry.inverse(Math.min(axisMax, position + delta));
      const tangentAngle = Math.atan2(
        curveY(after) - curveY(before),
        xScale(after) - xScale(before),
      );
      let normalX = -Math.sin(tangentAngle);
      let normalY = Math.cos(tangentAngle);
      if (normalY > 0) { normalX *= -1; normalY *= -1; }
      const tickOuter = 9;
      const tickGap = 5;
      const tickOutlinePath = [
        `M${x - normalX * tickOuter},${y - normalY * tickOuter}L${x - normalX * tickGap},${y - normalY * tickGap}`,
        `M${x + normalX * tickGap},${y + normalY * tickGap}L${x + normalX * tickOuter},${y + normalY * tickOuter}`,
      ].join(" ");
      const tickPath = `M${x - normalX * tickOuter},${y - normalY * tickOuter}L${x + normalX * tickOuter},${y + normalY * tickOuter}`;
      let textAngle = tangentAngle * 180 / Math.PI;
      if (textAngle > 90) textAngle -= 180;
      if (textAngle < -90) textAngle += 180;
      const labelX = x + normalX * 24;
      const labelY = y + normalY * 24;
      const label = svgElement("g", { transform: `translate(${labelX} ${labelY}) rotate(${textAngle})`, class: "curve-quantile-mark" });
      const percentileLine = svgElement("text", { x: 0, y: -7, "text-anchor": "middle", class: "curve-quantile-label percentile" });
      const percentilePrefix = svgElement("tspan");
      percentilePrefix.textContent = "P";
      const percentileSubscript = svgElement("tspan", { "baseline-shift": "sub", "font-size": "7.5" });
      percentileSubscript.textContent = Number.isInteger(percentile) ? percentile : percentile.toFixed(1);
      percentileLine.append(percentilePrefix, percentileSubscript);
      const amountLine = svgElement("text", { x: 0, y: 13, "text-anchor": "middle", class: "curve-quantile-label amount" });
      amountLine.textContent = formatter(value);
      label.append(percentileLine, amountLine);
      label.setAttribute("visibility", "hidden");
      svg.append(label);
      positionCurveQuantileLabelStack(label, percentileLine, amountLine);
      const bounds = label.getBoundingClientRect();
      label.remove();
      label.removeAttribute("visibility");
      candidates.push({ percentile, bounds, label, tickOutlinePath, tickPath });
    });
    const overlaps = (first, second, padding = 3) => first.right + padding > second.left
      && second.right + padding > first.left
      && first.bottom + padding > second.top
      && second.bottom + padding > first.top;
    const retained = [];
    [...candidates]
      .sort((first, second) => Math.abs(first.percentile - 50) - Math.abs(second.percentile - 50) || first.percentile - second.percentile)
      .forEach((candidate) => {
        if (avoidBounds.some((bounds) => overlaps(bounds, candidate.bounds, 6))) return;
        if (retained.some((existing) => overlaps(existing.bounds, candidate.bounds))) return;
        retained.push(candidate);
      });
    retained.sort((first, second) => first.bounds.left - second.bounds.left).forEach((candidate) => {
      svg.append(svgElement("path", { d: candidate.tickOutlinePath, class: "curve-quantile-tick-outline" }));
      svg.append(svgElement("path", { d: candidate.tickPath, class: "curve-quantile-tick" }));
      svg.append(candidate.label);
    });
  }

  function quantileLabelMetrics(label, percentileLine, amountLine) {
    percentileLine.setAttribute("y", "0");
    amountLine.setAttribute("y", "0");
    const percentileBox = percentileLine.getBBox();
    const amountBox = amountLine.getBBox();
    const matrix = label.getScreenCTM();
    const screenScaleY = Math.max(matrix ? Math.hypot(matrix.c, matrix.d) : 1, 0.01);
    const renderedLineHeight = Math.min(percentileBox.height, amountBox.height) * screenScaleY;
    // SVG text bounds include more font-cell leading than the visible glyphs.
    // Slightly overlap those bounds so the painted labels retain only a small
    // optical gap instead of looking like two unrelated annotations.
    const lineInsetPx = clamp(renderedLineHeight * 0.34, 4, 6);
    return {
      percentileBox,
      amountBox,
      screenScaleY,
      renderedLineHeight,
      lineInsetPx,
      lineInset: lineInsetPx / screenScaleY,
    };
  }

  function positionCurveQuantileLabelStack(label, percentileLine, amountLine) {
    const initialBox = label.getBBox();
    const initialCenter = initialBox.y + initialBox.height / 2;
    const metrics = quantileLabelMetrics(label, percentileLine, amountLine);
    // Rotated labels need a little more breathing room than the horizontal
    // empirical labels because their white outlines otherwise clip each other.
    const lineSeparationPx = metrics.renderedLineHeight * 0.25;
    const lineInsetPx = Math.max(metrics.lineInsetPx - lineSeparationPx, 0.5);
    const lineInset = lineInsetPx / metrics.screenScaleY;
    const amountY = metrics.percentileBox.y + metrics.percentileBox.height
      - lineInset - metrics.amountBox.y;
    amountLine.setAttribute("y", amountY.toFixed(2));
    const positionedBox = label.getBBox();
    const centerDelta = initialCenter - (positionedBox.y + positionedBox.height / 2);
    percentileLine.setAttribute("y", centerDelta.toFixed(2));
    amountLine.setAttribute("y", (amountY + centerDelta).toFixed(2));
    label.dataset.lineInsetPx = lineInsetPx.toFixed(2);
    label.dataset.lineSeparationPx = lineSeparationPx.toFixed(2);
  }

  function positionQuantileLabelStack(label, percentileLine, amountLine) {
    const metrics = quantileLabelMetrics(label, percentileLine, amountLine);
    const amountStroke = (Number.parseFloat(getComputedStyle(amountLine).strokeWidth) || 0) / 2;
    const guideGapPx = clamp(metrics.amountBox.height * metrics.screenScaleY * 0.55, 5, 8);
    const guideGap = guideGapPx / metrics.screenScaleY;
    const amountY = -guideGap - (metrics.amountBox.y + metrics.amountBox.height + amountStroke);
    amountLine.setAttribute("y", amountY.toFixed(2));
    const amountTextTop = amountY + metrics.amountBox.y;
    const percentileY = amountTextTop + metrics.lineInset
      - (metrics.percentileBox.y + metrics.percentileBox.height);
    percentileLine.setAttribute("y", percentileY.toFixed(2));
    label.dataset.lineInsetPx = metrics.lineInsetPx.toFixed(2);
    label.dataset.guideGapPx = guideGapPx.toFixed(2);
    // Start the guide slightly behind the amount line. The guide is painted
    // first, so the label's white outline masks the overlap while the visible
    // dash still meets the bottom of the annotation.
    return { guideStartOffset: -(guideGap + amountStroke * 3) };
  }

  function selectEmpiricalQuantileLabels(candidates) {
    const locationDeduplicated = [];
    [...candidates]
      .sort((first, second) => Math.abs(first.percentile - 50) - Math.abs(second.percentile - 50)
        || first.percentile - second.percentile)
      .forEach((candidate) => {
        if (!locationDeduplicated.some((existing) => Math.abs(existing.x - candidate.x) < 0.5)) {
          locationDeduplicated.push(candidate);
        }
      });
    const sorted = locationDeduplicated.sort((first, second) => first.bounds.right - second.bounds.right
      || first.bounds.left - second.bounds.left || first.percentile - second.percentile);
    const plans = [{ items: [], centrality: 0 }];
    sorted.forEach((candidate, index) => {
      let predecessor = index - 1;
      while (predecessor >= 0 && sorted[predecessor].bounds.right > candidate.bounds.left) predecessor -= 1;
      const base = plans[predecessor + 1];
      const included = {
        items: [...base.items, candidate],
        centrality: base.centrality + (100 - Math.abs(candidate.percentile - 50)),
      };
      const excluded = plans[index];
      plans.push(
        included.items.length > excluded.items.length
        || (included.items.length === excluded.items.length && included.centrality > excluded.centrality)
          ? included : excluded,
      );
    });
    return plans.at(-1).items;
  }

  function appendEmpiricalQuantileMarks(svg, items, percentiles, xScale, margin, plotBottom, formatter) {
    if (!state.markCurve || state.fit !== "empirical" || !percentiles.length || percentiles.length >= 21) return;
    const candidates = percentiles.map((percentile) => {
      const value = weightedQuantile(items, percentile / 100);
      if (!Number.isFinite(value)) return null;
      const x = xScale(value);
      const label = svgElement("g", {
        transform: `translate(${x} ${margin.top})`,
        class: "empirical-quantile-mark",
        "aria-hidden": "true",
      });
      const percentileLine = svgElement("text", { x: 0, y: 0, "text-anchor": "middle", class: "empirical-quantile-label percentile" });
      const percentilePrefix = svgElement("tspan");
      percentilePrefix.textContent = "P";
      const percentileSubscript = svgElement("tspan", { "baseline-shift": "sub", "font-size": "7.5" });
      percentileSubscript.textContent = Number.isInteger(percentile) ? percentile : percentile.toFixed(1);
      percentileLine.append(percentilePrefix, percentileSubscript);
      const amountLine = svgElement("text", { x: 0, y: 0, "text-anchor": "middle", class: "empirical-quantile-label amount" });
      amountLine.textContent = formatter(value);
      label.append(percentileLine, amountLine);
      label.setAttribute("visibility", "hidden");
      svg.append(label);
      const labelLayout = positionQuantileLabelStack(label, percentileLine, amountLine);
      const rawBounds = label.getBoundingClientRect();
      const bounds = {
        left: rawBounds.left - 3,
        right: rawBounds.right + 3,
        top: rawBounds.top - 3,
        bottom: rawBounds.bottom + 3,
      };
      const svgBounds = svg.getBoundingClientRect();
      label.remove();
      label.removeAttribute("visibility");
      if (bounds.left < svgBounds.left + 2 || bounds.right > svgBounds.right - 2) return null;
      return {
        percentile, value, x, bounds, label,
        guideY1: margin.top + labelLayout.guideStartOffset,
      };
    }).filter(Boolean);
    const retained = selectEmpiricalQuantileLabels(candidates);
    retained.sort((first, second) => first.x - second.x).forEach((candidate) => {
      svg.append(svgElement("line", {
        x1: candidate.x, x2: candidate.x, y1: candidate.guideY1, y2: plotBottom,
        class: "empirical-quantile-guide", "aria-hidden": "true",
      }));
      svg.append(candidate.label);
    });
  }

  function highlightRug(id, highlighted) {
    refs.chart.querySelectorAll(".rug-line").forEach((rug) => {
      if (rug.dataset.rugId === id) rug.classList.toggle("is-highlighted", highlighted || state.focusedId === id);
    });
  }

  function appendAxisControl(svg, axisKey, label, attributes) {
    const group = svgElement("g", {
      class: "axis-variable-control", role: "button", tabindex: "0",
      "aria-label": `Change ${axisKey === "scatterY" ? "vertical" : "horizontal"} axis; currently ${label}`,
    });
    const text = svgElement("text", { ...attributes, class: "axis-variable-label" });
    text.textContent = label;
    group.append(text);
    svg.append(group);
    const textBounds = text.getBBox();
    const isVertical = Boolean(attributes.transform);
    const triangleX = isVertical ? Number(attributes.x) + textBounds.width / 2 + 7 : textBounds.x + textBounds.width + 7;
    const triangleY = Number(attributes.y) - 6;
    const triangle = svgElement("path", {
      d: `M${triangleX},${triangleY} l7,0 l-3.5,5 z`, class: "axis-variable-triangle",
    });
    if (attributes.transform) triangle.setAttribute("transform", attributes.transform);
    group.append(triangle);
    const activate = (event) => {
      if (event.type === "keydown" && !["Enter", " "].includes(event.key)) return;
      event.preventDefault();
      openAxisSelector(axisKey, group);
    };
    group.addEventListener("click", activate);
    group.addEventListener("keydown", activate);
  }

  function populateAxisSelector(axisKey) {
    const expression = axisExpression(axisKey);
    const buildGroups = () => {
      const pay = document.createElement("optgroup");
      pay.label = "Pay";
      const organizationStats = document.createElement("optgroup");
      organizationStats.label = "Organization statistics";
      selectableNumericVariables([expression.numerator, expression.denominator]).forEach(([value, definition]) => {
        const option = document.createElement("option");
        option.value = value;
        if (definition.positionKey) {
          const pairCount = positionIncumbents().filter((row) => (
            presetSelected(row) && definition.value(row) != null
          )).length;
          const retained = POOLED_POSITION_PARENT.has(definition.positionKey) ? " · title-specific selection" : "";
          option.textContent = `${POSITION_BY_KEY.get(definition.positionKey).label} pay${retained} · matching records: ${pairCount}`;
          option.disabled = pairCount === 0 && value !== expression.numerator && value !== expression.denominator;
          pay.append(option);
        } else {
          option.textContent = definition.label();
          const isPay = value === "salary" || value === "highestPaidOtherEmployee";
          (isPay ? pay : organizationStats).append(option);
        }
      });
      return [pay, organizationStats];
    };
    refs.axisNumerator.replaceChildren(...buildGroups());
    refs.axisDenominator.replaceChildren(...buildGroups());
    refs.axisNumerator.value = expression.numerator;
    refs.axisDenominator.value = expression.denominator;
    refs.axisNumeratorLabel.textContent = axisMode(axisKey) === "ratio" ? "Numerator" : "Measure";
    refs.axisDenominatorField.hidden = axisMode(axisKey) !== "ratio";
    refs.axisSelectorTitle.textContent = axisKey === "histogram" ? "Histogram axis"
      : axisKey === "scatterX" ? "Horizontal axis" : "Vertical axis";
  }

  function openAxisSelector(axisKey, anchor) {
    activeAxisSelector = axisKey;
    populateAxisSelector(axisKey);
    refs.axisSelector.hidden = false;
    const wrap = refs.chartWrap.getBoundingClientRect();
    const target = anchor.getBoundingClientRect();
    const width = refs.axisSelector.offsetWidth;
    const height = refs.axisSelector.offsetHeight;
    const preferredLeft = target.left - wrap.left + target.width / 2 - width / 2;
    const preferredTop = target.top - wrap.top - height - 8;
    refs.axisSelector.style.left = `${clamp(preferredLeft, 8, Math.max(8, wrap.width - width - 8))}px`;
    refs.axisSelector.style.top = `${clamp(preferredTop, 8, Math.max(8, wrap.height - height - 8))}px`;
    refs.axisNumerator.focus();
  }

  function closeAxisSelector() {
    activeAxisSelector = "";
    refs.axisSelector.hidden = true;
  }

  function updateAxisExpression(part, value) {
    if (!activeAxisSelector || !numericVariables[value]) return;
    const expression = axisExpression(activeAxisSelector);
    expression[part] = value;
    if (axisMode(activeAxisSelector) === "ratio" && expression.numerator === expression.denominator) {
      const alternative = Object.keys(numericVariables).find((key) => key !== value);
      expression[part === "numerator" ? "denominator" : "numerator"] = alternative;
    }
    state.axisScales[activeAxisSelector] = recommendedAxisScale(activeAxisSelector);
    syncAxisControls();
    if (activeAxisSelector === "histogram") state.autoBins = true;
    closeAxisSelector();
    renderAll();
  }

  function paddedDomain(values, relativePadding = 0.08, positive = true) {
    const low = Math.min(...values); const high = Math.max(...values);
    const scale = Math.max(Math.abs(low), Math.abs(high), Number.EPSILON);
    const padding = Math.max((high - low) * relativePadding, scale * 0.025, Number.EPSILON);
    return [positive ? Math.max(0, low - padding) : low - padding, high + padding];
  }

  function measuredChartSize() {
    const bounds = refs.chartWrap.getBoundingClientRect();
    return {
      width: Math.max(1, Math.round(bounds.width || refs.chartWrap.clientWidth || 720)),
      height: Math.max(1, Math.round(bounds.height || refs.chartWrap.clientHeight || 340)),
    };
  }

  function renderHistogram() {
    const descriptor = axisDescriptor("histogram");
    const geometry = axisGeometry(descriptor);
    const items = axisItems("histogram");
    const svg = refs.chart;
    svg.replaceChildren();
    const colors = categoryColors(items);
    renderHistogramLegend(colors);
    const markNoun = isCeoPosition() ? "organization" : "reported role";
    $("#chart-description").textContent = `A histogram of ${descriptor.label.toLowerCase()}. Each block represents one ${markNoun}; larger blocks have more influence when weighting is active.`;
    const { width, height } = measuredChartSize();
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const percentiles = quantilePercentiles();
    const showEmpiricalQuantileMarks = state.markCurve && state.fit === "empirical"
      && percentiles.length > 0 && percentiles.length < 21;
    const compactWidth = width < 480;
    const compactHeight = height < 230;
    const margin = {
      top: showEmpiricalQuantileMarks ? (compactHeight ? 36 : 44) : (compactHeight ? 9 : 14),
      right: compactWidth ? 9 : 18,
      bottom: compactHeight ? 37 : 46,
      left: compactWidth ? 56 : 66,
    };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;
    if (!items.length) {
      const empty = svgElement("text", { x: width / 2, y: height / 2, "text-anchor": "middle", fill: "#52879E", "font-size": 13 });
      empty.textContent = `No ${isCeoPosition() ? "organizations" : "role records"} have a value for the current selection.`;
      svg.append(empty);
      appendAxisControl(svg, "histogram", axisDisplayLabel(descriptor), {
        x: width / 2 - 5, y: height - 6, "text-anchor": "middle",
      });
      refs.statN.textContent = "0"; refs.statNeff.textContent = "0"; refs.statCenter.textContent = "—";
      return;
    }

    const rpItems = activeRpReferences().map((row) => ({ row, value: descriptor.value(row), weight: 0 }))
      .filter((item) => Number.isFinite(item.value) && (!descriptor.logarithmic || item.value > 0));
    const values = [...items.map((item) => item.value), ...rpItems.map((item) => item.value)];
    const [axisMin, axisMax] = paddedDomain(values.map(geometry.transform), 0.08, !descriptor.logarithmic);
    const xScale = (value) => margin.left + ((geometry.transform(value) - axisMin) / (axisMax - axisMin)) * innerWidth;
    if (state.autoBins) {
      state.bins = squareBinCount(items, axisMin, axisMax, innerWidth, innerHeight, geometry);
      refs.bins.value = state.bins;
      refs.binValue.value = state.bins;
      state.autoBins = false;
    }
    const binWidthAxis = (axisMax - axisMin) / state.bins;
    const bins = Array.from({ length: state.bins }, (_, index) => ({ index, total: 0, items: [] }));
    items.forEach((item) => {
      const index = clamp(Math.floor((geometry.transform(item.value) - axisMin) / binWidthAxis), 0, state.bins - 1);
      bins[index].items.push(item);
      bins[index].total += item.weight;
    });
    const model = fitModel(items);
    const sumWeight = items.reduce((sum, item) => sum + item.weight, 0);
    const densityPoints = model ? Array.from({ length: 181 }, (_, index) => {
      const position = axisMin + (index / 180) * (axisMax - axisMin);
      const value = geometry.inverse(position);
      return { value, expectedWeight: model.density(value) * geometry.jacobian(value) * sumWeight * binWidthAxis };
    }) : [];
    const densityPeak = densityPoints.length ? Math.max(...densityPoints.map((point) => point.expectedWeight)) : 0;
    const maxWeight = Math.max(...bins.map((bin) => bin.total), densityPeak, 1) * 1.1;
    const yScale = (weight) => innerHeight - (weight / maxWeight) * innerHeight;

    const gridTicks = clamp(Math.floor(innerHeight / 55), 2, 4);
    for (let i = 0; i <= gridTicks; i += 1) {
      const value = (maxWeight * i) / gridTicks;
      const y = margin.top + yScale(value);
      svg.append(svgElement("line", { x1: margin.left, x2: width - margin.right, y1: y, y2: y, class: "grid-line" }));
      const label = svgElement("text", { x: margin.left - 8, y: y + 3, "text-anchor": "end", fill: "#52879E", "font-size": 9 });
      label.textContent = value.toFixed(value < 10 ? 1 : 0);
      svg.append(label);
    }

    const plotBottom = margin.top + innerHeight;
    appendEmpiricalQuantileMarks(svg, items, percentiles, xScale, margin, plotBottom, descriptor.format);
    const rpLogoY = margin.top + 14;
    rpItems.forEach((item) => {
      const x = xScale(item.value);
      svg.append(svgElement("line", {
        x1: x, x2: x, y1: rpLogoY + 14, y2: plotBottom,
        class: "rp-reference-guide", "aria-hidden": "true",
      }));
    });
    bins.forEach((bin) => {
      const binLow = geometry.inverse(axisMin + bin.index * binWidthAxis);
      const binHigh = geometry.inverse(axisMin + (bin.index + 1) * binWidthAxis);
      const x0 = xScale(binLow) + 1;
      const x1 = xScale(binHigh) - 1;
      let cumulative = 0;
      [...bin.items].sort((a, b) => b.weight - a.weight).forEach((item) => {
        const y0 = margin.top + yScale(cumulative + item.weight);
        const y1 = margin.top + yScale(cumulative);
        const category = chartCategory(item.row);
        const fill = colors.get(category);
        const rect = svgElement("rect", {
          x: x0, y: y0, width: Math.max(1, x1 - x0), height: Math.max(2, y1 - y0),
          fill, style: `--bar-hover-fill:${mixHex(fill, "#000000", 0.17)}`,
          class: `bar-block${state.focusedId === item.row.id ? " is-focused" : ""}`,
          tabindex: "0", role: "button", "aria-label": `${item.row.organization}, ${item.row.title || "reported role"}, ${descriptor.fullFormat(item.value)}`,
        });
        rect.addEventListener("pointerenter", (event) => {
          highlightRug(item.row.id, true);
          showTooltip(event, item, {
            category,
            primaryLabel: descriptor.primaryLabel(item.row), primaryFormat: descriptor.fullFormat,
            chartDetail: ["Histogram bar", `${descriptor.format(binLow)}–${descriptor.format(binHigh)}`],
            rankDetails: [[`${descriptor.shortLabel} percentile`, percentilePositionLabel(items, item.value, (candidate) => candidate.value)]],
          });
        });
        rect.addEventListener("pointermove", (event) => positionTooltip(event));
        rect.addEventListener("pointerleave", () => { highlightRug(item.row.id, false); hideTooltip(); });
        rect.addEventListener("focus", () => highlightRug(item.row.id, true));
        rect.addEventListener("blur", () => highlightRug(item.row.id, false));
        rect.addEventListener("click", () => focusRow(item.row.id));
        rect.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") focusRow(item.row.id); });
        svg.append(rect);
        cumulative += item.weight;
      });
    });

    if (model) {
      const path = densityPoints.map((point, index) => {
        const x = xScale(point.value);
        const y = margin.top + yScale(point.expectedWeight);
        return `${index ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`;
      }).join("");
      appendOutlinedDensityPath(svg, path);
      appendCurveQuantileMarks(
        svg, model, percentiles, xScale, yScale, margin,
        sumWeight, binWidthAxis, axisMin, axisMax, descriptor.format, geometry,
      );
    }

    items.forEach((item) => {
      const x = xScale(item.value);
      svg.append(svgElement("line", {
        x1: x, x2: x, y1: plotBottom + 2, y2: plotBottom + 8,
        class: `rug-line${state.focusedId === item.row.id ? " is-highlighted" : ""}`, "data-rug-id": item.row.id,
      }));
    });

    if (state.hoverQuantile != null) {
      const x = xScale(state.hoverQuantile);
      svg.append(svgElement("line", { x1: x, x2: x, y1: margin.top, y2: plotBottom, class: "quantile-guide" }));
    }

    rpItems.forEach((item) => appendRpMarker(svg, xScale(item.value), rpLogoY, item, {
      primaryLabel: descriptor.primaryLabel(item.row), primaryFormat: descriptor.fullFormat,
      rankDetails: [[`${descriptor.shortLabel} percentile`, percentilePositionLabel(items, item.value, (candidate) => candidate.value)]],
    }));

    const tickCount = clamp(Math.floor(innerWidth / 90), 3, 8);
    for (let i = 0; i <= tickCount; i += 1) {
      const value = geometry.inverse(axisMin + (i / tickCount) * (axisMax - axisMin));
      const x = xScale(value);
      const label = svgElement("text", { x, y: plotBottom + 20, "text-anchor": "middle", fill: "#52879E", "font-size": 10 });
      label.textContent = descriptor.format(value);
      svg.append(label);
    }
    appendAxisControl(svg, "histogram", axisDisplayLabel(descriptor), {
      x: margin.left + innerWidth / 2 - 5, y: height - 6, "text-anchor": "middle",
    });
    const yAxisTitle = svgElement("text", {
      x: 14, y: margin.top + innerHeight / 2, transform: `rotate(-90 14 ${margin.top + innerHeight / 2})`,
      "text-anchor": "middle", fill: "#3E454A", "font-size": 10, "font-weight": 700,
    });
    yAxisTitle.textContent = state.stream === "combined" || !isCeoPosition()
      ? "Weighted records per bar" : "Weighted organizations per bar";
    svg.append(yAxisTitle);

    const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);
    const squared = items.reduce((sum, item) => sum + item.weight ** 2, 0);
    refs.statN.textContent = items.length;
    refs.statNeff.textContent = squared ? (totalWeight ** 2 / squared).toFixed(1) : "0";
    refs.statCenter.textContent = descriptor.format(distributionQuantile(items, 0.5));
  }
  const categoryPalette = ["#2D6885", "#44B0DF", "#75CCEC", "#52879E", "#3E454A", "#B7E2F2"];

  function humanizeCategory(value) {
    return String(value || "Not reported")
      .replace(/[_-]+/g, " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  function eaAffinityLabel(value) {
    const raw = String(value || "Not classified");
    const normalized = raw.toLowerCase();
    if (normalized.includes("adjacent") || normalized.includes("aligned")) return "Connected to effective altruism";
    if (normalized.includes("functional")) return "Similar work; no documented connection";
    if (/not coded|not reported|uncoded/.test(normalized)) return "Not classified";
    return humanizeCategory(raw);
  }

  function peerTierInfo(value) {
    const raw = String(value || "Not reported");
    const normalized = raw.toLowerCase();
    if (normalized === "a" || normalized === "strict_primary" || normalized === "closest peers" || normalized.startsWith("tier a")) return { label: "Closest peers", order: 0 };
    if (normalized === "b" || normalized === "secondary" || normalized === "broader peers" || normalized.startsWith("secondary_") || normalized.startsWith("tier b")) return { label: "Broader peers", order: 1 };
    if (normalized === "c" || normalized === "broadest peers" || normalized.startsWith("expanded_") || normalized.startsWith("tier c")) return { label: "Broadest peers", order: 2 };
    if (normalized === "broader case" || normalized.includes("sensitivity")) return { label: "Broader case", order: 3 };
    if (normalized === "outside recommended group" || normalized.startsWith("excluded")) return { label: "Outside recommended group", order: 4 };
    return { label: humanizeCategory(raw), order: 5 };
  }

  function peerCategoryLabel(value) {
    const raw = String(value || "Not reported");
    const normalized = raw.toLowerCase();
    const exact = {
      a: "Form 990 · closest peers",
      strict_primary: "Job posting · closest peers",
      b: "Form 990 · broader peers",
      secondary: "Job posting · broader peers",
      secondary_scale: "Broader case · organization size differs",
      secondary_structural: "Broader case · organization type differs",
      c: "Form 990 · broadest peers",
      expanded_primary_title: "Broadest case · job title differs",
      expanded_secondary_scale: "Broadest case · organization size differs",
      expanded_secondary_scale_unknown: "Broadest case · organization size unknown",
      expanded_secondary_structural: "Broadest case · organization type differs",
      expanded_broad_functional: "Broadest case · mission or work differs",
      date_ambiguity_sensitivity: "Broader case · posting date unclear",
      fractional_sensitivity: "Broader case · part-time role",
      older_structural_sensitivity: "Broader case · older posting and different organization type",
      excluded: "Outside recommended group",
      excluded_grantmaking: "Outside recommended group · grantmaking model",
      excluded_private_foundation: "Outside recommended group · private foundation",
      excluded_subordinate_regional: "Outside recommended group · regional role",
    };
    return exact[normalized] || peerTierInfo(raw).label;
  }

  function categoryDisplayLabel(key, value) {
    if (key === "tier") return peerCategoryLabel(value);
    if (key === "eaAffinity") return eaAffinityLabel(value);
    if (key === "titleGroup" && !isCeoPosition()) return humanizeCategory(value);
    if (key === "fiscalSponsorCategory") {
      return { Yes: "Serves as sponsor", No: "Does not serve as sponsor", Unknown: "Unknown" }[value]
        || String(value || "Unknown");
    }
    return String(value || "Not reported");
  }

  function tableDisplayLabel(value, fallback = "—") {
    if (value == null || String(value).trim() === "") return fallback;
    const label = String(value);
    return /^unknown$/i.test(label.trim()) ? "NA" : label;
  }

  function tierSortValue(value) {
    const raw = String(value || "Not reported").toLowerCase();
    const details = [
      "a", "strict_primary", "b", "secondary", "secondary_scale", "secondary_structural",
      "c", "expanded_primary_title", "expanded_secondary_scale", "expanded_secondary_scale_unknown",
      "expanded_secondary_structural", "expanded_broad_functional", "date_ambiguity_sensitivity",
      "fractional_sensitivity", "older_structural_sensitivity", "excluded", "excluded_grantmaking",
      "excluded_private_foundation", "excluded_subordinate_regional",
    ];
    const detailOrder = details.indexOf(raw);
    return peerTierInfo(raw).order * 100 + (detailOrder < 0 ? 99 : detailOrder);
  }

  function chartCategory(row) {
    const raw = String(row[state.chartColor] || "Not reported");
    if (state.chartColor === "tier") return peerTierInfo(raw).label;
    return categoryDisplayLabel(state.chartColor, raw);
  }

  function mixHex(hex, target, amount) {
    const source = hex.match(/[a-f\d]{2}/gi).map((value) => parseInt(value, 16));
    const destination = target.match(/[a-f\d]{2}/gi).map((value) => parseInt(value, 16));
    return `#${source.map((value, index) => Math.round(value + (destination[index] - value) * amount).toString(16).padStart(2, "0")).join("")}`;
  }

  function categoryColors(items) {
    const categories = [...new Set(items.map((item) => chartCategory(item.row)))].sort((a, b) => {
      if (state.chartColor !== "tier") return a.localeCompare(b);
      return peerTierInfo(a).order - peerTierInfo(b).order;
    });
    return new Map(categories.map((category, index) => {
      const cycle = Math.floor(index / categoryPalette.length);
      const base = categoryPalette[index % categoryPalette.length];
      const color = cycle % 2 ? mixHex(base, "#ffffff", Math.min(0.18 + cycle * 0.05, 0.42)) : mixHex(base, "#000000", Math.min(cycle * 0.05, 0.25));
      return [category, color];
    }));
  }

  function appendPointSizeLegend(items) {
    const sizingActive = state.weightings.size > 0 || items.some((item) => rowModifiedWeights(item.row).has(item.row.id));
    if (!sizingActive) return;
    const legend = document.createElement("span");
    legend.className = "point-size-legend";
    legend.setAttribute("aria-label", "Larger marks have more influence in the results");
    const title = document.createElement("span");
    title.className = "point-size-legend-label";
    title.textContent = "Larger mark = more influence";
    legend.append(title);
    [0.5, 1, 2].forEach((weight) => {
      const key = document.createElement("span"); key.className = "point-size-key";
      const swatch = document.createElement("i"); swatch.className = "point-size-swatch";
      const diameter = 9 * Math.sqrt(weight);
      swatch.style.width = `${diameter.toFixed(1)}px`; swatch.style.height = `${diameter.toFixed(1)}px`;
      key.append(swatch, document.createTextNode(`${weight.toFixed(1)}×`));
      legend.append(key);
    });
    refs.chartLegend.append(legend);
  }

  function renderScatterLegend(colorMap, contoursShown, items, intervalsShown = false) {
    refs.chartLegend.replaceChildren();
    appendCategoryLegend(colorMap);
    if (intervalsShown) {
      const interval = document.createElement("span");
      interval.innerHTML = '<i class="interval-swatch"></i> Advertised range · point is midpoint';
      refs.chartLegend.append(interval);
    }
    if (contoursShown) {
      const contour = document.createElement("span"); contour.innerHTML = '<i class="contour-swatch"></i> Approximate spread: 50 / 80 / 95%';
      refs.chartLegend.append(contour);
    }
    appendPointSizeLegend(items);
  }

  function appendCovarianceContours(svg, points, clipId) {
    if (!state.showContours || points.length < 3) return false;
    const total = points.reduce((sum, point) => sum + point.item.weight, 0);
    const meanX = points.reduce((sum, point) => sum + point.x * point.item.weight, 0) / total;
    const meanY = points.reduce((sum, point) => sum + point.y * point.item.weight, 0) / total;
    const varianceX = points.reduce((sum, point) => sum + (point.x - meanX) ** 2 * point.item.weight, 0) / total;
    const varianceY = points.reduce((sum, point) => sum + (point.y - meanY) ** 2 * point.item.weight, 0) / total;
    const covariance = points.reduce((sum, point) => sum + (point.x - meanX) * (point.y - meanY) * point.item.weight, 0) / total;
    const trace = varianceX + varianceY;
    const root = Math.sqrt(Math.max(0, ((varianceX - varianceY) / 2) ** 2 + covariance ** 2));
    const eigenA = trace / 2 + root;
    const eigenB = trace / 2 - root;
    if (!(eigenA > 0) || !(eigenB > 0)) return false;
    const angle = Math.atan2(2 * covariance, varianceX - varianceY) * 90 / Math.PI;
    const group = svgElement("g", { "clip-path": `url(#${clipId})` });
    [0.95, 0.8, 0.5].forEach((probability, index) => {
      const radius = Math.sqrt(-2 * Math.log(1 - probability));
      group.append(svgElement("ellipse", {
        cx: meanX, cy: meanY, rx: radius * Math.sqrt(eigenA), ry: radius * Math.sqrt(eigenB),
        transform: `rotate(${angle} ${meanX} ${meanY})`, class: "covariance-contour",
        opacity: [0.35, 0.55, 0.8][index], "stroke-dasharray": index === 2 ? "" : "5 4",
      }));
    });
    svg.append(group);
    return true;
  }

  function weightedCorrelations(items, xAccessor, yAccessor) {
    return RelationshipPlots.correlations(items.map((item) => ({ x: xAccessor(item), y: yAccessor(item), weight: item.weight })));
  }

  function updateCorrelationSummary(correlations = {}) {
    const format = (value) => Number.isFinite(value) ? value.toFixed(3) : "—";
    refs.scatterCorrelations.textContent = `Weighted r = ${format(correlations.pearson)}, ρ = ${format(correlations.spearman)}`;
    refs.scatterCorrelations.setAttribute("aria-label", `Weighted Pearson r ${format(correlations.pearson)}; weighted Spearman rho ${format(correlations.spearman)}`);
    refs.scatterCorrelations.title = "Weighted Pearson r measures linear association; weighted Spearman ρ measures rank association. Both range from −1 to +1, and association does not imply causation.";
  }

  function renderScatter() {
    const xDescriptor = axisDescriptor("scatterX");
    const yDescriptor = axisDescriptor("scatterY");
    const xGeometry = axisGeometry(xDescriptor);
    const yGeometry = axisGeometry(yDescriptor);
    const items = currentPlotItems();
    const rpItems = activeRpReferences().map((row) => ({
      row, xValue: xDescriptor.value(row), yValue: yDescriptor.value(row), weight: 0,
    })).filter((item) => Number.isFinite(item.xValue) && (!xDescriptor.logarithmic || item.xValue > 0)
      && Number.isFinite(item.yValue) && (!yDescriptor.logarithmic || item.yValue > 0));
    const svg = refs.chart;
    svg.replaceChildren();
    $("#chart-description").textContent = `A scatterplot of ${yDescriptor.label.toLowerCase()} against ${xDescriptor.label.toLowerCase()} for ${positionDefinition().pageLabel} pay records.`;
    const { width, height } = measuredChartSize();
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const compactWidth = width < 480;
    const compactHeight = height < 230;
    const margin = {
      top: compactHeight ? 9 : 14,
      right: compactWidth ? 9 : 18,
      bottom: compactHeight ? 40 : 50,
      left: compactWidth ? 58 : 72,
    };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;
    if (!items.length) {
      const empty = svgElement("text", { x: width / 2, y: height / 2, "text-anchor": "middle", fill: "#52879E", "font-size": 13 });
      empty.textContent = `No selected ${isCeoPosition() ? "organizations" : "role records"} have values for both axes.`;
      svg.append(empty); refs.chartLegend.replaceChildren();
      appendAxisControl(svg, "scatterX", axisDisplayLabel(xDescriptor), {
        x: width / 2 - 5, y: height - 6, "text-anchor": "middle",
      });
      appendAxisControl(svg, "scatterY", axisDisplayLabel(yDescriptor), {
        x: 14, y: height / 2, transform: `rotate(-90 14 ${height / 2})`, "text-anchor": "middle",
      });
      updateCorrelationSummary();
      refs.statN.textContent = "0"; refs.statNeff.textContent = "0"; refs.statCenter.textContent = "—";
      return;
    }
    const xTransform = xGeometry.transform;
    const yTransform = yGeometry.transform;
    const transformedX = items.map((item) => xTransform(item.xValue));
    const transformedY = items.map((item) => yTransform(item.yValue));
    const advertisedIntervals = items.map((item) => ({
      item,
      x: axisInterval("scatterX", item.row),
      y: axisInterval("scatterY", item.row),
    })).filter((interval) => interval.x || interval.y);
    if (advertisedIntervals.length) {
      $("#chart-description").textContent += " Advertised low-to-high ranges are drawn around job-posting midpoints.";
    }
    const advertisedIntervalsById = new Map(advertisedIntervals.map((interval) => [interval.item.row.id, interval]));
    advertisedIntervals.forEach((interval) => {
      if (interval.x) transformedX.push(xTransform(interval.x.low), xTransform(interval.x.high));
      if (interval.y) transformedY.push(yTransform(interval.y.low), yTransform(interval.y.high));
    });
    rpItems.forEach((item) => {
      transformedX.push(xTransform(item.xValue));
      transformedY.push(yTransform(item.yValue));
    });
    const [xMin, xMax] = paddedDomain(transformedX, 0.08, false);
    const [yMin, yMax] = paddedDomain(transformedY, 0.08, false);
    const xScale = (value) => margin.left + ((xTransform(value) - xMin) / (xMax - xMin)) * innerWidth;
    const yScale = (value) => margin.top + innerHeight - ((yTransform(value) - yMin) / (yMax - yMin)) * innerHeight;
    const yTickCount = clamp(Math.floor(innerHeight / 55), 2, 4);
    for (let index = 0; index <= yTickCount; index += 1) {
      const transformed = yMin + (index / yTickCount) * (yMax - yMin);
      const yValue = yGeometry.inverse(transformed);
      const y = yScale(yValue);
      svg.append(svgElement("line", { x1: margin.left, x2: width - margin.right, y1: y, y2: y, class: "grid-line" }));
      const label = svgElement("text", { x: margin.left - 8, y: y + 3, "text-anchor": "end", fill: "#52879E", "font-size": 9 });
      label.textContent = yDescriptor.format(yValue); svg.append(label);
    }
    const plotBottom = margin.top + innerHeight;
    const xTickCount = clamp(Math.floor(innerWidth / 90), 3, 6);
    for (let index = 0; index <= xTickCount; index += 1) {
      const transformed = xMin + (index / xTickCount) * (xMax - xMin);
      const value = xGeometry.inverse(transformed);
      const x = margin.left + (index / xTickCount) * innerWidth;
      svg.append(svgElement("line", { x1: x, x2: x, y1: plotBottom, y2: plotBottom + 4, stroke: "#52879E" }));
      const label = svgElement("text", { x, y: plotBottom + 20, "text-anchor": "middle", fill: "#52879E", "font-size": 9 });
      label.textContent = xDescriptor.format(value); svg.append(label);
    }
    const clipId = "scatter-plot-clip";
    const defs = svgElement("defs");
    const clip = svgElement("clipPath", { id: clipId });
    clip.append(svgElement("rect", { x: margin.left, y: margin.top, width: innerWidth, height: innerHeight }));
    defs.append(clip); svg.append(defs);
    const points = items.map((item) => ({ item, x: xScale(item.xValue), y: yScale(item.yValue) }));
    const intervalGroup = svgElement("g", { class: "job-ad-intervals", "clip-path": `url(#${clipId})`, "aria-hidden": "true" });
    advertisedIntervals.forEach(({ item, x: xInterval, y: yInterval }) => {
      const midpointX = xScale(item.xValue);
      const midpointY = yScale(item.yValue);
      if (xInterval && yInterval) {
        const range = salaryRange(item.row);
        const locus = Array.from({ length: 25 }, (_, index) => {
          const salaryValue = range.low + index / 24 * (range.high - range.low);
          return {
            x: axisValueAtSalary("scatterX", item.row, salaryValue),
            y: axisValueAtSalary("scatterY", item.row, salaryValue),
          };
        }).filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
        if (locus.length > 1) {
          const path = locus.map((point, index) => `${index ? "L" : "M"}${xScale(point.x).toFixed(2)},${yScale(point.y).toFixed(2)}`).join(" ");
          intervalGroup.append(svgElement("path", { d: path, class: "job-ad-interval" }));
          [locus[0], locus.at(-1)].forEach((point) => {
            intervalGroup.append(svgElement("circle", {
              cx: xScale(point.x), cy: yScale(point.y), r: 2.2,
              class: "job-ad-interval job-ad-interval-endpoint",
            }));
          });
        }
        return;
      }
      if (xInterval) {
        const x1 = xScale(xInterval.low); const x2 = xScale(xInterval.high);
        intervalGroup.append(svgElement("line", { x1, x2, y1: midpointY, y2: midpointY, class: "job-ad-interval" }));
        intervalGroup.append(svgElement("line", { x1, x2: x1, y1: midpointY - 3, y2: midpointY + 3, class: "job-ad-interval job-ad-interval-cap" }));
        intervalGroup.append(svgElement("line", { x1: x2, x2, y1: midpointY - 3, y2: midpointY + 3, class: "job-ad-interval job-ad-interval-cap" }));
      }
      if (yInterval) {
        const y1 = yScale(yInterval.low); const y2 = yScale(yInterval.high);
        intervalGroup.append(svgElement("line", { x1: midpointX, x2: midpointX, y1, y2, class: "job-ad-interval" }));
        intervalGroup.append(svgElement("line", { x1: midpointX - 3, x2: midpointX + 3, y1, y2: y1, class: "job-ad-interval job-ad-interval-cap" }));
        intervalGroup.append(svgElement("line", { x1: midpointX - 3, x2: midpointX + 3, y1: y2, y2, class: "job-ad-interval job-ad-interval-cap" }));
      }
    });
    svg.append(intervalGroup);
    const contoursShown = appendCovarianceContours(svg, points, clipId);
    if (state.hoverQuantile != null && state.hoverQuantile > 0) {
      const y = yScale(state.hoverQuantile);
      svg.append(svgElement("line", { x1: margin.left, x2: width - margin.right, y1: y, y2: y, class: "quantile-guide" }));
    }
    const colors = categoryColors(items);
    const correlations = weightedCorrelations(items, (item) => xTransform(item.xValue), (item) => yTransform(item.yValue));
    points.forEach(({ item, x, y }) => {
      const category = chartCategory(item.row);
      const advertisedInterval = advertisedIntervalsById.get(item.row.id);
      const advertisedRangeLabel = [
        advertisedInterval?.y
          ? `${yDescriptor.label} advertised range ${yDescriptor.fullFormat(advertisedInterval.y.low)} to ${yDescriptor.fullFormat(advertisedInterval.y.high)}` : "",
        advertisedInterval?.x
          ? `${xDescriptor.label} advertised range ${xDescriptor.fullFormat(advertisedInterval.x.low)} to ${xDescriptor.fullFormat(advertisedInterval.x.high)}` : "",
      ].filter(Boolean).join(", ");
      const baseRadius = 4.5;
      const radius = baseRadius * Math.sqrt(clamp(item.weight, 0.16, 10));
      const point = svgElement("circle", {
        cx: x, cy: y, r: radius, fill: colors.get(category), "data-weight": item.weight.toFixed(6),
        class: `scatter-point${state.focusedId === item.row.id ? " is-focused" : ""}`, tabindex: "0", role: "button",
        "aria-label": [
          item.row.organization, item.row.title || "reported role",
          `${yDescriptor.label}${advertisedInterval?.y ? " midpoint" : ""} ${yDescriptor.fullFormat(item.yValue)}`,
          `${xDescriptor.label}${advertisedInterval?.x ? " midpoint" : ""} ${xDescriptor.fullFormat(item.xValue)}`,
          advertisedRangeLabel,
        ].filter(Boolean).join(", "),
      });
      const tooltipContext = {
        category, primaryLabel: yDescriptor.primaryLabel(item.row), primaryFormat: yDescriptor.fullFormat,
        chartDetail: [xDescriptor.label, xDescriptor.fullFormat(item.xValue)],
        rankDetails: [
          [`${yDescriptor.shortLabel} percentile`, percentilePositionLabel(items, item.yValue, (candidate) => candidate.yValue)],
          [`${xDescriptor.shortLabel} percentile`, percentilePositionLabel(items, item.xValue, (candidate) => candidate.xValue)],
        ],
      };
      const showPointTooltip = (event) => {
        if (Number.isFinite(event.clientX) && Number.isFinite(event.clientY) && (event.clientX || event.clientY)) {
          showTooltip(event, item, tooltipContext);
          return;
        }
        const bounds = point.getBoundingClientRect();
        showTooltip({ clientX: bounds.left + bounds.width / 2, clientY: bounds.top + bounds.height / 2 }, item, tooltipContext);
      };
      point.addEventListener("pointerenter", showPointTooltip);
      point.addEventListener("pointermove", positionTooltip); point.addEventListener("pointerleave", hideTooltip);
      point.addEventListener("focus", showPointTooltip); point.addEventListener("blur", hideTooltip);
      point.addEventListener("click", () => focusRow(item.row.id));
      point.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") focusRow(item.row.id); });
      svg.append(point);
    });
    rpItems.forEach((item) => {
      appendRpMarker(svg, xScale(item.xValue), yScale(item.yValue), { ...item, value: item.yValue }, {
        primaryLabel: yDescriptor.primaryLabel(item.row), primaryFormat: yDescriptor.fullFormat,
        chartDetail: [xDescriptor.label, xDescriptor.fullFormat(item.xValue)],
        rankDetails: [
          [`${yDescriptor.shortLabel} percentile`, percentilePositionLabel(items, item.yValue, (candidate) => candidate.yValue)],
          [`${xDescriptor.shortLabel} percentile`, percentilePositionLabel(items, item.xValue, (candidate) => candidate.xValue)],
        ],
      }, 28);
    });
    updateCorrelationSummary(correlations);
    appendAxisControl(svg, "scatterX", axisDisplayLabel(xDescriptor), {
      x: margin.left + innerWidth / 2 - 5, y: height - 6, "text-anchor": "middle",
    });
    appendAxisControl(svg, "scatterY", axisDisplayLabel(yDescriptor), {
      x: 14, y: margin.top + innerHeight / 2, transform: `rotate(-90 14 ${margin.top + innerHeight / 2})`, "text-anchor": "middle",
    });
    renderScatterLegend(colors, contoursShown, items, advertisedIntervals.length > 0);
    const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);
    const squared = items.reduce((sum, item) => sum + item.weight ** 2, 0);
    refs.statN.textContent = items.length;
    refs.statNeff.textContent = squared ? (totalWeight ** 2 / squared).toFixed(1) : "0";
    refs.statCenter.textContent = yDescriptor.format(distributionQuantile(items, 0.5));
  }

  function scatterMatrixColumns() {
    const columns = selectableNumericVariables(state.scatterMatrix.features).map(([key, variable]) => ({ key,
      label: variable.shortLabel + (POOLED_POSITION_PARENT.has(variable.positionKey) ? " (title-specific)" : ""),
      group: variable.positionKey || ["salary", "highestPaidOtherEmployee"].includes(key) ? "Pay" : "Organization statistics",
      rawValue: variable.value, expression: { numerator: key, denominator: key === "expenses" ? "staff" : "expenses" }, mode: "value", rawFormat: variable.format }));
    ["scatterX", "scatterY"].forEach((axis) => {
      if (axisMode(axis) !== "ratio") return;
      const descriptor = axisDescriptor(axis);
      columns.push({ key: axis, group: "Ratios", label: descriptor.shortLabel, rawValue: descriptor.value,
        expression: { ...axisExpression(axis) }, mode: "ratio", rawFormat: compactNumber });
    });
    return columns.map((column) => ({ ...column,
      value: (row) => {
        const value = column.rawValue(row);
        return !Number.isFinite(value) || state.scatterMatrix.scale === "log" && value <= 0 ? NaN
          : state.scatterMatrix.scale === "log" ? Math.log(value) : value;
      },
      format: (value) => state.scatterMatrix.scale === "log" ? column.rawFormat(Math.exp(value)) : column.rawFormat(value),
    }));
  }

  function renderScatterMatrix(container = $("#scatter-matrix"), expanded = false) {
    const columns = scatterMatrixColumns();
    const items = selectedRows();
    const colors = categoryColors(items);
    const settings = state.scatterMatrix;
    const getPair = (x, y) => {
      const paired = selectedRows((row) => Number.isFinite(x.value(row)) && Number.isFinite(y.value(row)));
      return [...paired.map((item) => ({ x: x.value(item.row), y: y.value(item.row), weight: item.weight,
        color: colors.get(chartCategory(item.row)), label: item.row.organization, item })),
      ...activeRpReferences().map((row) => ({ x: x.value(row), y: y.value(row), weight: 0,
        color: "#f2bd42", label: `${row.organization} (reference)`, reference: true, item: { row } }))];
    };
    const openPair = (x, y) => {
      state.scatterXAxis = { ...x.expression }; state.scatterYAxis = { ...y.expression };
      state.axisModes.scatterX = x.mode; state.axisModes.scatterY = y.mode;
      state.axisScales.scatterX = settings.scale; state.axisScales.scatterY = settings.scale;
      if (expanded) $("#model-explanation-dialog").close();
      state.scatterPlotMode = "bivariate"; hideTooltip(); syncControlsFromState(); renderAll();
    };
    RelationshipPlots.explorer(container, { columns, getPair, settings, onCell: openPair,
      scales: [["log", "Log scale"], ["linear", "Original scale"]], maximumPoints: Infinity,
      onPoint: (point) => point.reference ? focusRpReferenceRow(point.item.row.id) : focusRow(point.item.row.id),
      onChange: () => {
        refs.statCenter.textContent = settings.scale === "log" ? "Log" : "Original";
        renderTable(); scheduleUrlState();
        if (expanded) renderScatterMatrix();
      },
      note: profileCopy("Weighted, pairwise-complete records; each cell reports n. Log scale uses positive values. Gold marks RP (excluded from correlations). Open a pair for ranges, contours and quantile summaries.", "Weighted, pairwise-complete records; each cell reports n. Log scale uses positive values. Open a pair for ranges, contours and quantile summaries."),
    });
    if (!expanded) {
      const expand = resultElement("button", "text-button", "Expand ↗"); expand.type = "button";
      expand.addEventListener("click", () => {
        $("#model-explanation-title").textContent = "Relationships among organization characteristics";
        renderScatterMatrix($("#model-explanation-content"), true);
        $("#model-explanation-dialog").showModal(); $("#model-explanation-dialog").scrollTop = 0;
      });
      container.querySelector(".relationship-controls").append(expand);
    }
    refs.chartTitle.textContent = "Relationships among selected features";
    refs.statN.textContent = items.length; refs.statNUnit.textContent = "selected records";
    refs.statNeff.textContent = "Pairwise"; refs.statNeffUnit.textContent = "available cases";
    refs.statCenter.textContent = settings.scale === "log" ? "Log" : "Original"; refs.statCenterUnit.textContent = "value scale";
    refs.chartLegend.replaceChildren(); appendCategoryLegend(colors); appendPointSizeLegend(items);
    $("#chart-description").textContent = profileCopy("A selectable matrix of weighted record correlations and pairs plots. Correlations exclude RP reference marks and use the values available in each pair.", "A selectable matrix of weighted record correlations and pairs plots, using the values available in each pair.");
  }

  const MODEL_CONTINUOUS_LABELS = Object.freeze({
    expenses: "Expenses", revenue: "Revenue", staff: "Employees",
    highest_other_base: "Non-CEO highest base pay (40h)",
  });
  const MODEL_FAMILY_COLORS = Object.freeze({
    bayesian: "#0072b2", bayesianGam: "#d55e00", bayesianExact: "#0072b2",
    linear: "#555b65", gam: "#a66b00", gamCategorical: "#a66b00", svr: "#8e5b9e", gp: "#2b8c9b", intercept: "#30343b",
  });
  const MODEL_FAMILY_NAMES = Object.freeze({ bayesian: "Bayesian multilevel", bayesianExact: "Bayesian multilevel",
    bayesianGam: "Bayesian GAM", linear: "OLS", gam: "GAM", gamCategorical: "GAM",
    svr: "RBF support-vector regression", gp: "RBF Gaussian process", intercept: "Intercept only" });
  PREDICTIVE_MODEL.comparison.forEach((row) => {
    row.baseOnly = row.cashProxyN === 0 && !row.includeAdvertisedRanges;
    row.includeCategories = isBayesianMethod(row.method) || row.method === "gamCategorical";
    row.label = MODEL_FAMILY_NAMES[row.method]
      + (row.method === "bayesianExact" ? " · base only" : "")
      + (["gam", "gamCategorical"].includes(row.method) ? ` · ${row.includeCategories ? "categorical" : "numeric"}` : "")
      + (row.includeAdvertisedRanges ? " + ad ranges" : "")
      + (row.method === "intercept" ? "" : ` · ${row.includeHighestOtherPay ? "with" : "without"} other pay`);
  });

  function isBayesianMethod(method = state.modelMethod) { return ["bayesian", "bayesianGam", "bayesianExact"].includes(method); }
  function usesModelCategories() { return isBayesianMethod() || state.modelMethod === "gamCategorical"; }
  function categoryDraws(model, key) {
    if (model.draws) return model.draws[key];
    const feature = { focus: "focus_area", ea: "ea_relationship", organizationType: "organization_type", title: "title_group",
      location: "location_scope", remote: "remote_category", fiscalSponsor: "fiscal_sponsor_category" }[key];
    const effect = model.categoryEffects?.[feature];
    return effect ? model.uncertainty.coefficientDraws.map((draw) => effect.basis.map((basis) => SalaryModelMath.dot(draw, basis))) : null;
  }

  function activeModelKey() {
    if (state.modelMethod === "intercept") return "intercept";
    const suffix = state.modelIncludeHighestOtherPay ? "" : "NoHighest";
    if (isBayesianMethod() && state.modelMethod !== "bayesianExact" && state.modelUseAdRanges) return `${state.modelMethod}Ranges${suffix}`;
    return `${state.modelMethod}${suffix}`;
  }

  function activeModelArtifact() {
    return PREDICTIVE_MODEL.models[activeModelKey()] || null;
  }

  function modelPreprocessing(model) {
    return new Map((model?.preprocessing || []).map((item) => [item.key, item]));
  }

  function modelContinuousKeys(model) {
    const keys = (model?.preprocessing || [])
      .map((definition) => definition.key)
      .filter((key) => Object.hasOwn(MODEL_CONTINUOUS_LABELS, key))
      .filter((key) => key !== "highest_other_base" || state.modelIncludeHighestOtherPay);
    if (keys.length) return keys;
    return ["expenses", "revenue", "staff", ...(state.modelIncludeHighestOtherPay ? ["highest_other_base"] : [])];
  }

  function modelContinuousVector(model) {
    const preprocessing = modelPreprocessing(model);
    const standardized = modelContinuousKeys(model).map((key) => {
      const definition = preprocessing.get(key);
      const raw = Number(state.modelProfile[key]);
      if (!definition || !Number.isFinite(raw) || raw <= 0) return NaN;
      const transformed = definition.transform === "log" ? Math.log(raw) : raw;
      return (transformed - definition.center) / definition.scale;
    });
    return [...standardized, ...standardized.map(() => 0)];
  }

  function linearModelDesignVector(model, continuousKeys, standardized) {
    const byKey = new Map(continuousKeys.map((key, index) => [key, standardized[index]]));
    const columns = model.designColumns || model.activeDesignColumns || [];
    return columns.map((column) => {
      if (column.startsWith("log_")) return byKey.get(column.slice(4)) ?? NaN;
      if (column.endsWith("_missing")) return 0;
      return NaN;
    });
  }

  function modelCategoryDefinition(key) {
    return PREDICTIVE_MODEL.categoricalFeatures.find((feature) => feature.key === key);
  }

  function modelCategoryIndex(key, value) {
    if (value === "__average__" || (key === "focus_area" && value === "__mixture__")) return -1;
    const index = modelCategoryDefinition(key)?.levels.indexOf(value) ?? -1;
    if (index < 0) throw new Error(`Unknown predictive-model category: ${key}=${value}`);
    return index;
  }

  function median(values) { return sampleQuantile(values, 0.5); }

  function medianAcrossDraws(values) {
    return median(values.filter(Number.isFinite));
  }

  function interpolateModelEffect(effect, value) {
    const x = effect.z; const y = effect.effect;
    if (!x.length || x.length !== y.length) throw new Error("Invalid GAM effect grid");
    if (value <= x[0]) return y[0];
    if (value >= x.at(-1)) return y.at(-1);
    let low = 0; let high = x.length - 1;
    while (high - low > 1) {
      const middle = Math.floor((low + high) / 2);
      if (x[middle] <= value) low = middle; else high = middle;
    }
    const fraction = (value - x[low]) / (x[high] - x[low]);
    return y[low] + fraction * (y[high] - y[low]);
  }

  function gamModelPrediction() {
    const model = activeModelArtifact();
    if (!model) return null;
    const vector = modelContinuousVector(model);
    const continuousKeys = modelContinuousKeys(model);
    if (vector.slice(0, continuousKeys.length).some((value) => !Number.isFinite(value))) return null;
    const effectKeys = { expenses: "expenses", revenue: "revenue", staff: "staff", highest_other_base: "highestOther" };
    const contributions = continuousKeys.map((key, index) => ({
      key,
      label: MODEL_CONTINUOUS_LABELS[key],
      value: interpolateModelEffect(model.effects[effectKeys[key]], vector[index]),
      draws: model.uncertainty.coefficientDraws.map((draw) => SalaryModelMath.dot(draw,
        SalaryModelMath.interpolateBasis(model.uncertainty.effectBasis[index], vector[index]))),
    }));
    if (model.categoryEffects) {
      const labels = { focus_area: "Focus area", ea_relationship: "Effective Altruism", organization_type: "Organization type",
        title_group: "Title group", location_scope: "CEO hiring market", remote_category: "Work model", fiscal_sponsor_category: "Fiscal sponsor" };
      for (const [key, effect] of Object.entries(model.categoryEffects)) {
        const value = state.modelProfile[key];
        let basis;
        if (key === "focus_area" && value === "__mixture__") {
          const weights = state.modelFocusWeights;
          if (!Array.isArray(weights) || weights.length !== effect.levels.length || weights.some((w) => !Number.isFinite(w) || w < 0) || Math.abs(weights.reduce((a, b) => a + b, 0) - 100) > .01) return null;
          basis = effect.basis[0].map((_, j) => effect.basis.reduce((sum, row, i) => sum + weights[i] * row[j] / 100, 0));
        } else if (value === "__average__") basis = effect.basis[0].map(() => 0);
        else {
          const index = effect.levels.indexOf(value);
          if (index < 0) throw new Error(`Unknown GAM category: ${key}=${value}`);
          basis = effect.basis[index];
        }
        const draws = model.uncertainty.coefficientDraws.map((draw) => SalaryModelMath.dot(draw, basis));
        const estimate = value === "__average__" ? 0 : value === "__mixture__"
          ? SalaryModelMath.dot(state.modelFocusWeights, effect.values) / 100 : effect.values[effect.levels.indexOf(value)];
        contributions.push({ key, label: labels[key], value: estimate, draws });
      }
    }
    const mu = model.baseline + contributions.reduce((sum, contribution) => sum + contribution.value, 0);
    const muDraws = model.uncertainty.coefficientDraws.map((draw, i) => SalaryModelMath.dot(draw, model.uncertainty.baselineBasis)
      + contributions.reduce((sum, item) => sum + item.draws[i], 0));
    return residualCalibratedPrediction(currentModelComparisonRow()?.key || "gam", model, mu, contributions, muDraws);
  }

  function residualCalibratedPrediction(methodKey, model, mu, contributions = [], muDraws = null) {
    const residuals = model.residuals;
    const mean = residuals.reduce((sum, value) => sum + value, 0) / residuals.length;
    const variance = residuals.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (residuals.length - 1);
    const bandwidth = Math.max(0.04, 1.06 * Math.sqrt(variance) * residuals.length ** -0.2);
    const distribution = logNormalMixture(residuals.map((residual) => mu + residual), residuals.map(() => bandwidth));
    return {
      methodKey, model, mu, muDraws, distribution, reference: mu - contributions.reduce((sum, item) => sum + item.value, 0),
      expected: distribution.expected,
      median: distribution.quantile(0.5),
      contributions,
    };
  }

  function interceptModelPrediction() {
    const model = PREDICTIVE_MODEL.models.intercept;
    return residualCalibratedPrediction("intercept", model, model.baseline, [], model.uncertainty.coefficientDraws.map((draw) => draw[0]));
  }

  function linearModelPrediction() {
    const model = activeModelArtifact();
    if (!model) return null;
    const continuousKeys = modelContinuousKeys(model);
    const standardized = modelContinuousVector(model).slice(0, continuousKeys.length);
    if (standardized.some((value) => !Number.isFinite(value))) return null;
    const vector = linearModelDesignVector(model, continuousKeys, standardized);
    if (vector.length !== model.coefficients.length || vector.some((value) => !Number.isFinite(value))) return null;
    const designColumns = model.designColumns || model.activeDesignColumns || [];
    const coefficientByColumn = new Map(designColumns.map((column, index) => [column, model.coefficients[index]]));
    const contributions = continuousKeys.map((key, index) => ({
      key,
      label: MODEL_CONTINUOUS_LABELS[key],
      value: standardized[index] * (coefficientByColumn.get(`log_${key}`) || 0),
      draws: model.uncertainty.coefficientDraws.map((draw) => {
        const column = designColumns.indexOf(`log_${key}`);
        return column >= 0 ? standardized[index] * draw[column + 1] : 0;
      }),
    }));
    const mu = model.baseline + vector.reduce((sum, value, index) => (
      sum + value * model.coefficients[index]
    ), 0);
    return residualCalibratedPrediction(currentModelComparisonRow()?.key || "linear", model, mu, contributions,
      model.uncertainty.coefficientDraws.map((draw) => SalaryModelMath.dot([1, ...vector], draw)));
  }

  function bayesianModelPrediction() {
    const model = activeModelArtifact();
    if (!model) return null;
    const vector = modelContinuousVector(model);
    const continuousKeys = modelContinuousKeys(model);
    if (vector.slice(0, continuousKeys.length).some((value) => !Number.isFinite(value))) return null;
    const draws = model.draws;
    const focusWeights = state.modelProfile.focus_area === "__mixture__" ? state.modelFocusWeights : null;
    if (state.modelProfile.focus_area === "__mixture__" && (!Array.isArray(focusWeights)
      || focusWeights.length !== draws.focus[0].length || focusWeights.some((value) => !Number.isFinite(value) || value < 0)
      || Math.abs(focusWeights.reduce((sum, value) => sum + value, 0) - 100) > .01)) return null;
    const curve = (column, value, draw) => model.curvature
      ? SalaryModelMath.dot(SalaryModelMath.curvature(value, model.curvature[column]), draws.smooth[column][draw]) : 0;
    const categoryIndexes = {
      focus: modelCategoryIndex("focus_area", state.modelProfile.focus_area),
      organizationType: modelCategoryIndex("organization_type", state.modelProfile.organization_type),
      title: modelCategoryIndex("title_group", state.modelProfile.title_group),
      location: modelCategoryIndex("location_scope", state.modelProfile.location_scope),
      remote: modelCategoryIndex("remote_category", state.modelProfile.remote_category),
      fiscalSponsor: modelCategoryIndex("fiscal_sponsor_category", state.modelProfile.fiscal_sponsor_category),
      ea: state.modelProfile.ea_relationship === "__average__"
        ? -1 : PREDICTIVE_MODEL.eaLevels.indexOf(state.modelProfile.ea_relationship),
    };
    if (categoryIndexes.ea < -1) throw new Error(`Unknown EA model category: ${state.modelProfile.ea_relationship}`);
    const mu = [];
    for (let index = 0; index < draws.alpha.length; index += 1) {
      let value = draws.alpha[index] + vector.reduce((sum, item, column) => sum + item * draws.beta[index][column], 0);
      value += continuousKeys.reduce((sum, key, column) => sum + curve(column, vector[column], index), 0);
      Object.entries(categoryIndexes).forEach(([key, categoryIndex]) => {
        if (categoryIndex >= 0) value += draws[key][index][categoryIndex];
      });
      if (focusWeights) value += SalaryModelMath.dot(focusWeights, draws.focus[index]) / 100;
      mu.push(value);
    }
    const contributionSpecs = [
      ...continuousKeys.map((key, column) => [MODEL_CONTINUOUS_LABELS[key], () => draws.beta.map((row, i) => row[column] * vector[column]
        + curve(column, vector[column], i) - curve(column, 0, i)), key]),
      ["Focus area", () => focusWeights ? draws.focus.map((row) => SalaryModelMath.dot(focusWeights, row) / 100)
        : categoryIndexes.focus < 0 ? [0] : draws.focus.map((row) => row[categoryIndexes.focus]), "focus"],
      ["Effective Altruism", () => categoryIndexes.ea < 0 ? [0] : draws.ea.map((row) => row[categoryIndexes.ea])],
      ["Organization type", () => categoryIndexes.organizationType < 0 ? [0] : draws.organizationType.map((row) => row[categoryIndexes.organizationType])],
      ["Title group", () => categoryIndexes.title < 0 ? [0] : draws.title.map((row) => row[categoryIndexes.title])],
      ["CEO hiring market", () => categoryIndexes.location < 0 ? [0] : draws.location.map((row) => row[categoryIndexes.location])],
      ["Work model", () => categoryIndexes.remote < 0 ? [0] : draws.remote.map((row) => row[categoryIndexes.remote])],
      ["Fiscal sponsor", () => categoryIndexes.fiscalSponsor < 0 ? [0] : draws.fiscalSponsor.map((row) => row[categoryIndexes.fiscalSponsor])],
    ];
    const distribution = logNormalMixture(mu, draws.sigma.map((row) => row[0]));
    return {
      methodKey: currentModelComparisonRow()?.key || (state.modelUseAdRanges ? "bayesian_ranges" : "bayesian"),
      model, mu, distribution,
      reference: medianAcrossDraws(draws.alpha.map((alpha, i) => alpha + continuousKeys.reduce((sum, key, j) => sum + curve(j, 0, i), 0))),
      expected: distribution.expected,
      median: distribution.quantile(0.5),
      contributions: contributionSpecs.map(([label, accessor, key]) => ({ label, key, draws: accessor(), value: medianAcrossDraws(accessor()) })),
    };
  }

  function kernelModelPrediction() {
    const model = activeModelArtifact();
    const vector = modelContinuousVector(model);
    if (vector.some((value) => !Number.isFinite(value))) return null;
    const family = state.modelMethod;
    const result = SalaryModelMath.kernelPrediction(model.kernel, vector, family);
    const contributions = SalaryModelMath.kernelContributions(model.kernel, vector, family, model.uncertainty.kernelDraws)
      .map((item, j) => ({ ...item, key: modelContinuousKeys(model)[j], label: MODEL_CONTINUOUS_LABELS[modelContinuousKeys(model)[j]] }));
    if (family === "svr") return residualCalibratedPrediction(currentModelComparisonRow().key, model, result.mean, contributions,
      model.uncertainty.kernelDraws.map((draw) => SalaryModelMath.kernelPrediction(model.kernel, vector, family, draw).mean));
    const distribution = logNormalMixture([result.mean], [Math.sqrt(result.variance + model.kernel.noise ** 2)]);
    return { methodKey: currentModelComparisonRow().key, model, mu: result.mean, latentVariance: result.variance,
      distribution, expected: distribution.expected, median: distribution.quantile(.5), contributions,
      reference: SalaryModelMath.kernelPrediction(model.kernel, vector.map(() => 0), family).mean };
  }

  const modelPredictionCache = new Map();
  function expectationView() { return state.modelTarget === "expectation"; }

  function locationDistribution(prediction) {
    if (state.modelMethod === "gp") return logNormalMixture([prediction.mu], [Math.sqrt(prediction.latentVariance)]);
    const draws = Array.isArray(prediction.mu) ? prediction.mu : prediction.muDraws;
    if (!draws?.length || draws.some((value) => !Number.isFinite(value))) throw new Error("Missing finite log-location draws");
    const mean = draws.reduce((sum, value) => sum + value, 0) / draws.length;
    const sd = Math.sqrt(draws.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (draws.length - 1));
    // Smooth only the plotted density; summaries use the retained draws directly.
    const distribution = logNormalMixture(draws, draws.map(() => Math.max(1e-6, 1.06 * sd * draws.length ** -.2)));
    return { ...distribution, expected: draws.reduce((sum, value) => sum + Math.exp(value), 0) / draws.length,
      quantile: (p) => Math.exp(sampleQuantile(draws, p)),
      cdf: (value) => draws.filter((mu) => mu <= Math.log(value)).length / draws.length };
  }

  function currentModelPrediction() {
    if (!isCeoPosition()) return null;
    const key = JSON.stringify([activeModelKey(), state.modelProfile, state.modelFocusWeights, state.modelTarget]);
    if (modelPredictionCache.has(key)) return modelPredictionCache.get(key);
    const prediction = state.modelMethod === "intercept" ? interceptModelPrediction()
      : state.modelMethod === "linear" ? linearModelPrediction()
        : ["gam", "gamCategorical"].includes(state.modelMethod) ? gamModelPrediction()
          : ["svr", "gp"].includes(state.modelMethod) ? kernelModelPrediction() : bayesianModelPrediction();
    if (prediction) {
      prediction.quantileUncertaintyCache = new Map();
      if (expectationView()) {
        prediction.distribution = locationDistribution(prediction);
        prediction.expected = prediction.distribution.expected;
        prediction.median = prediction.distribution.quantile(.5);
      }
    }
    if (modelPredictionCache.size >= 64) modelPredictionCache.clear();
    modelPredictionCache.set(key, prediction);
    return prediction;
  }

  // Prediction comparisons are synchronous and never change controls or the saved profile.
  function withModelComparison(row, evaluate) {
    const saved = [state.modelMethod, state.modelUseAdRanges, state.modelIncludeHighestOtherPay];
    const spec = modelComparisonSpec(row);
    try {
      state.modelMethod = spec.method;
      state.modelUseAdRanges = spec.useAdRanges;
      state.modelIncludeHighestOtherPay = spec.includeHighestOtherPay;
      return evaluate();
    } finally {
      [state.modelMethod, state.modelUseAdRanges, state.modelIncludeHighestOtherPay] = saved;
    }
  }

  function modelFamilyLabel(row) {
    return MODEL_FAMILY_NAMES[row.method];
  }

  function renderProfileResults() {
    renderChart();
    renderQuantiles();
    if (state.view === "model" && activeResultsTab === "robustness") runModelRobustnessAnalysis();
  }

  function quantileUncertainty(prediction, probability) {
    const level = state.modelCompatibilityLevel / 100;
    const key = `${probability}:${level}`;
    if (prediction.quantileUncertaintyCache.has(key)) return prediction.quantileUncertaintyCache.get(key);
    const tail = (1 - level) / 2;
    const z = SalaryModelMath.normalQuantile(probability);
    let interval;
    if (expectationView()) {
      interval = [prediction.distribution.quantile(tail), prediction.distribution.quantile(1 - tail)];
    } else if (isBayesianMethod()) {
      const quantiles = prediction.mu.map((mu, i) => Math.exp(mu + prediction.model.draws.sigma[i][0] * z));
      interval = [sampleQuantile(quantiles, tail), sampleQuantile(quantiles, 1 - tail)];
    } else if (state.modelMethod === "gp") {
      const center = prediction.mu + prediction.model.kernel.noise * z;
      const radius = SalaryModelMath.normalQuantile(1 - tail) * Math.sqrt(prediction.latentVariance);
      interval = [Math.exp(center - radius), Math.exp(center + radius)];
    } else {
      const quantiles = prediction.muDraws.map((mu, i) => {
        const residuals = prediction.model.uncertainty.residualDraws[i];
        const mean = residuals.reduce((sum, value) => sum + value, 0) / residuals.length;
        const sd = Math.sqrt(residuals.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (residuals.length - 1));
        const bandwidth = Math.max(.04, 1.06 * sd * residuals.length ** -.2);
        return logNormalMixture(residuals.map((value) => value + mu), residuals.map(() => bandwidth)).quantile(probability);
      });
      interval = [sampleQuantile(quantiles, tail), sampleQuantile(quantiles, 1 - tail)];
    }
    prediction.quantileUncertaintyCache.set(key, interval);
    return interval;
  }

  function modelComparisonRow(key) {
    return PREDICTIVE_MODEL.comparison.find((row) => row.key === key);
  }

  function modelComparisonSpec(row) {
    if (!row) return null;
    if (!row.method || !PREDICTIVE_MODEL.models[row.modelKey]) throw new Error("Invalid model comparison registry");
    return { method: row.method, useAdRanges: row.includeAdvertisedRanges,
      includeHighestOtherPay: row.method === "intercept" ? state.modelIncludeHighestOtherPay : row.includeHighestOtherPay };
  }

  function currentModelComparisonRow() {
    return PREDICTIVE_MODEL.comparison.find((row) => {
      const spec = modelComparisonSpec(row);
      return spec?.method === state.modelMethod
        && (!isBayesianMethod() || spec.useAdRanges === state.modelUseAdRanges)
        && (state.modelMethod === "intercept" || spec.includeHighestOtherPay === state.modelIncludeHighestOtherPay);
    }) || null;
  }

  function activeModelTrainingRecords() {
    const model = activeModelArtifact();
    if (Array.isArray(model?.trainingRecordIds)) {
      const ids = new Set(model.trainingRecordIds.map(String));
      return PREDICTIVE_MODEL.training.records.filter((record) => ids.has(String(record.id)));
    }
    return PREDICTIVE_MODEL.training.records.filter((record) => {
      if (["gam", "linear", "intercept", "svr", "gp"].includes(state.modelMethod)) return record.observation === "exact_base";
      if (state.modelUseAdRanges) return true;
      return record.source === "filing";
    });
  }

  function modelProfileCoverage() {
    if (state.modelMethod === "intercept") return { label: "Not used", warnings: [] };
    const warnings = [];
    const active = activeModelArtifact();
    const preprocessing = modelPreprocessing(active);
    modelContinuousKeys(active).forEach((key) => {
      const definition = preprocessing.get(key);
      const value = Number(state.modelProfile[key]);
      if (!Number.isFinite(value) || value <= 0) warnings.push(`${key} is invalid`);
      else if (definition && (value < definition.minimum || value > definition.maximum)) warnings.push(`${key.replace("compensation_", "")} is outside the training range`);
    });
    if (usesModelCategories()) {
      PREDICTIVE_MODEL.categoricalFeatures.forEach((definition) => {
        const value = state.modelProfile[definition.key];
        if (value === "__average__") return;
        const index = definition.levels.indexOf(value);
        const counts = (["bayesianExact", "gamCategorical"].includes(state.modelMethod) ? definition.exactCounts : state.modelUseAdRanges ? definition.counts : definition.filingCounts) || definition.counts || [];
        const count = counts[index] || 0;
        if (value === "__mixture__") return;
        if (count < 3) warnings.push(count ? `${value} has only ${count} record${count === 1 ? "" : "s"} in this model`
          : `${value} has no training examples; its effect relies on partial pooling`);
      });
      const eaIndex = PREDICTIVE_MODEL.eaLevels.indexOf(state.modelProfile.ea_relationship);
      const eaCounts = (["bayesianExact", "gamCategorical"].includes(state.modelMethod) ? PREDICTIVE_MODEL.eaExactCounts : state.modelUseAdRanges ? PREDICTIVE_MODEL.eaCounts : PREDICTIVE_MODEL.eaFilingCounts)
        || PREDICTIVE_MODEL.eaCounts || [];
      const eaCount = eaIndex >= 0 ? eaCounts[eaIndex] || 0 : 0;
      if (eaCount > 0 && eaCount < 3) warnings.push(`${state.modelProfile.ea_relationship} has only ${eaCount} record${eaCount === 1 ? "" : "s"} in this model`);
    }
    return { label: warnings.length ? "Sparse" : "Typical", warnings };
  }

  function renderModelContributions(prediction) {
    refs.modelContributions.replaceChildren();
    $("#model-joint-drivers").disabled = !prediction.contributions.length;
    $("#model-driver-joint").hidden = !prediction.contributions.length;
    $("#model-joint-preview").replaceChildren();
    $("#model-driver-reference").textContent = "";
    if (!prediction.contributions.length) {
      const note = document.createElement("p");
      note.className = "model-no-contributions";
      note.textContent = "This method uses no profile inputs.";
      refs.modelContributions.append(note);
      return;
    }
    const effectValue = (value) => state.modelEffectUnits === "percent" ? Math.expm1(value) * 100 : value;
    const maximum = Math.max(...prediction.contributions.map((item) => Math.abs(effectValue(item.value))), 0.01);
    $("#model-driver-reference").textContent = `Reference: ${modelMoney(Math.exp(prediction.reference))}. Click a driver for uncertainty.`;
    const heading = resultElement("div", "model-contribution-heading");
    heading.append(resultElement("span", "", "Driver"), resultElement("span", "", state.modelEffectUnits === "percent" ? "Effect (%)" : "Effect (log)"));
    refs.modelContributions.append(heading);
    prediction.contributions.forEach((item) => {
      const row = document.createElement("div");
      row.className = `model-contribution${item.value < 0 ? " is-negative" : ""}`;
      const label = document.createElement("button"); label.type = "button"; label.className = "model-driver-button"; label.textContent = item.label;
      label.setAttribute("aria-label", `Inspect ${item.label} uncertainty`);
      label.addEventListener("click", () => showDriverExplanation(prediction, item));
      const track = document.createElement("span"); track.className = "model-contribution-track";
      const bar = document.createElement("i"); bar.className = "model-contribution-bar";
      const width = Math.max(0, Math.abs(effectValue(item.value)) / maximum * 50);
      bar.style.width = `${width}%`;
      bar.style.left = item.value < 0 ? `${50 - width}%` : "50%";
      track.append(bar);
      const value = document.createElement("output"); value.textContent = formatModelEffect(item.value);
      value.style.left = `calc(${item.value < 0 ? 50 : 50 + width}% + 5px)`;
      track.append(value);
      row.append(label, track); refs.modelContributions.append(row);
    });
    const { columns, count } = jointDriverColumns(prediction);
    const shortLabels = { "Non-CEO highest base pay (40h)": "Other pay", "Effective Altruism": "EA", "Organization type": "Org type",
      "Title group": "Title", "CEO hiring market": "Market", "Work model": "Work", "Fiscal sponsor": "Sponsor", "Focus area": "Focus" };
    RelationshipPlots.compactHeatmap($("#model-joint-preview"), {
      columns: columns.map((column) => ({ ...column, shortLabel: shortLabels[column.label] || column.label })),
      getPair: (x, y) => Array.from({ length: count }, (_, i) => ({ x: effectValue(x.draws.length === 1 ? x.draws[0] : x.draws[i]),
        y: effectValue(y.draws.length === 1 ? y.draws[0] : y.draws[i]), weight: 1 })),
    });
  }

  function formatModelEffect(value) {
    const transformed = state.modelEffectUnits === "percent" ? 100 * Math.expm1(value) : value;
    return `${transformed >= 0 ? "+" : ""}${transformed.toFixed(state.modelEffectUnits === "percent" ? 1 : 3)}${state.modelEffectUnits === "percent" ? "%" : ""}`;
  }

  function showModelSpecification(row) {
    $("#model-explanation-title").textContent = row.label;
    $("#model-explanation-content").innerHTML = salaryModelVignette(row, PREDICTIVE_MODEL.models[row.modelKey], PREDICTIVE_MODEL, RP_MODE);
    $("#model-explanation-dialog").showModal();
  }

  function showDriverExplanation(prediction, item) {
    const content = $("#model-explanation-content");
    $("#model-explanation-title").textContent = `${item.label}: model contribution`;
    content.replaceChildren();
    const actions = resultElement("div", "driver-view-actions");
    const joint = resultElement("button", "text-button", "Joint uncertainty ↗"); joint.type = "button";
    joint.addEventListener("click", () => showJointDrivers(prediction, item));
    actions.append(joint); content.append(actions);
    const categorySpecs = {
      "Focus area": ["focus", "focus_area"], "Effective Altruism": ["ea", "ea_relationship"],
      "Organization type": ["organizationType", "organization_type"], "Title group": ["title", "title_group"],
      "CEO hiring market": ["location", "location_scope"], "Work model": ["remote", "remote_category"],
      "Fiscal sponsor": ["fiscalSponsor", "fiscal_sponsor_category"],
    };
    const spec = categorySpecs[item.label];
    const tail = (1 - state.modelCompatibilityLevel / 100) / 2;
    const summary = (label, draws, normal = null) => ({ label,
      center: normal ? normal.mean : sampleQuantile(draws, .5),
      low: normal ? normal.mean + SalaryModelMath.normalQuantile(tail) * normal.sd : sampleQuantile(draws, tail),
      high: normal ? normal.mean + SalaryModelMath.normalQuantile(1 - tail) * normal.sd : sampleQuantile(draws, 1 - tail),
    });
    const omittedModels = [];
    const comparisons = PREDICTIVE_MODEL.comparison.map((row) => ({ row,
      prediction: withModelComparison(row, currentModelPrediction),
      modelLabel: `${modelFamilyLabel(row)} · base only ${row.baseOnly ? "✓" : "—"} · cats ${row.includeCategories ? "✓" : "—"} · other ${row.includeHighestOtherPay ? "✓" : "—"} · ads ${row.includeAdvertisedRanges ? "✓" : "—"}`,
    }));
    const effects = ["Selected profile contrast", ...(spec ? modelCategoryLevels(spec[1]) : [])];
    const entries = effects.flatMap((label, level) => comparisons.flatMap(({ row, prediction: other, modelLabel }) => {
      const model = PREDICTIVE_MODEL.models[row.modelKey];
      const category = spec && categoryDraws(model, spec[0]);
      if (spec && !category) {
        if (!level) omittedModels.push(row.method === "gam" ? "GAM · numeric" : modelFamilyLabel(row));
        return [];
      }
      const contribution = level ? { draws: category.map((draw) => draw[level - 1]) }
        : other?.contributions.find((candidate) => candidate.label === item.label);
      return [{ ...(contribution ? summary(label, contribution.draws, contribution.normal)
        : { label, unavailable: other ? "Not included" : "Invalid profile" }), key: row.key, modelLabel, color: MODEL_FAMILY_COLORS[row.method] }];
    }));
    const note = document.createElement("p");
    note.textContent = `${state.modelCompatibilityLevel}% intervals for ${spec ? "every category and the selected profile" : "the selected profile"}, relative to each model’s training reference. Bayesian/GP intervals are credible; other methods use approximate compatibility intervals. Effects are associations.`;
    content.append(note);
    content.append(resultElement("p", "", "Color identifies model family; outlines mark the selected model."));
    if (omittedModels.length) content.append(resultElement("p", "", `Not included in: ${[...new Set(omittedModels)].join(", ")}.`));
    const transform = (value) => state.modelEffectUnits === "percent" ? Math.expm1(value) * 100 : value;
    const bounds = entries.filter((entry) => !entry.unavailable).flatMap((entry) => [transform(entry.low), transform(entry.high), 0]);
    let low = Math.min(...bounds); let high = Math.max(...bounds);
    const padding = Math.max((high - low) * .1, state.modelEffectUnits === "percent" ? 1 : .01);
    low -= padding; high += padding;
    const width = 1400;
    const labelWidth = 285; const plotWidth = 360;
    const modelX = labelWidth + plotWidth + 25;
    const valueX = 1135;
    let nextY = 65;
    entries.forEach((entry, i) => {
      if (i && entry.label !== entries[i - 1].label) nextY += 24;
      entry.y = nextY;
      nextY += 32;
    });
    const height = nextY + 60;
    const x = (value) => labelWidth + (transform(value) - low) / (high - low) * plotWidth;
    const svg = svgElement("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": `${item.label} effect forest plot`, class: "model-effect-figure" });
    const zero = x(0);
    svg.append(svgElement("line", { x1: zero, x2: zero, y1: 42, y2: height - 60, stroke: "#a9b7bd", "stroke-dasharray": "4 4" }));
    [[15, "Effect"], [modelX, "Model / variant"], [valueX, `Estimate [${state.modelCompatibilityLevel}% interval]`]].forEach(([x, title]) => {
      const heading = svgElement("text", { x, y: 22, "font-size": 14, "font-weight": 700 }); heading.textContent = title; svg.append(heading);
    });
    entries.forEach((entry, i) => {
      const y = entry.y;
      const selected = entry.key === prediction.methodKey;
      const row = svgElement("g", { class: `model-effect-row${selected ? " is-selected" : ""}`, "data-effect": entry.label, "data-model-key": entry.key || prediction.methodKey });
      if (selected) row.append(svgElement("rect", { x: labelWidth - 10, y: y - 15, width: width - labelWidth - 5, height: 30,
        rx: 4, fill: "none", stroke: "#253b42", "stroke-width": 1.5, class: "model-effect-selection" }));
      const firstInGroup = !i || entry.label !== entries[i - 1].label;
      if (firstInGroup) {
        const label = svgElement("text", { x: labelWidth - 15, y: y + 5, "text-anchor": "end", "font-size": 14, class: "model-effect-name" });
        label.textContent = entry.label; row.append(label);
        if (i) row.append(svgElement("line", { x1: 15, x2: width - 15, y1: y - 28, y2: y - 28, stroke: "#dbe5e8" }));
      }
      row.append(svgElement("rect", { x: modelX - 11, y: y - 8, width: 4, height: 14, fill: entry.color }));
      const modelLabel = svgElement("text", { x: modelX, y: y + 5, "font-size": 13, class: "model-effect-model" });
      modelLabel.textContent = entry.modelLabel;
      if (entry.key === prediction.methodKey) modelLabel.setAttribute("font-weight", "bold");
      row.append(modelLabel);
      svg.append(row);
      if (entry.unavailable) {
        const missing = svgElement("text", { x: labelWidth, y: y + 5, "font-size": 13 }); missing.textContent = entry.unavailable;
        row.append(missing); return;
      }
      const value = svgElement("text", { x: valueX, y: y + 5, "font-size": 13, class: "model-effect-estimate" }); value.textContent = `${formatModelEffect(entry.center)} [${formatModelEffect(entry.low)}, ${formatModelEffect(entry.high)}]`;
      if (selected) row.append(svgElement("line", { x1: x(entry.low), x2: x(entry.high), y1: y, y2: y,
        stroke: "#253b42", "stroke-width": 7, "stroke-linecap": "round", class: "model-effect-interval-outline" }));
      row.append(svgElement("line", { x1: x(entry.low), x2: x(entry.high), y1: y, y2: y, stroke: entry.color || "#397c89", "stroke-width": 4 }),
        svgElement("circle", { cx: x(entry.center), cy: y, r: 5, fill: entry.color || "#123f4c", stroke: selected ? "#253b42" : "none", "stroke-width": 1.5 }), value);
    });
    for (let i = 0; i <= 4; i += 1) {
      const value = low + i / 4 * (high - low);
      const label = svgElement("text", { x: labelWidth + i / 4 * plotWidth, y: height - 34, "text-anchor": "middle", "font-size": 13 });
      label.textContent = `${value.toFixed(state.modelEffectUnits === "percent" ? 1 : 2)}${state.modelEffectUnits === "percent" ? "%" : ""}`; svg.append(label);
    }
    content.append(svg);
    if (!$("#model-explanation-dialog").open) $("#model-explanation-dialog").showModal();
  }

  function selectModelComparisonMethod(methodKey, { focus = true } = {}) {
    const spec = modelComparisonSpec(modelComparisonRow(methodKey));
    if (!spec) return;
    state.modelMethod = spec.method;
    state.modelUseAdRanges = spec.useAdRanges;
    if (spec.method !== "intercept") state.modelIncludeHighestOtherPay = spec.includeHighestOtherPay;
    syncModelControls();
    renderAll();
    requestAnimationFrame(() => {
      if (focus) refs.modelComparisonBody.querySelector(`[data-model-method="${methodKey}"]`)?.focus();
    });
  }

  let modelComparisonSort = { key: "", direction: 1 };
  document.querySelectorAll("[data-model-sort]").forEach((button) => button.addEventListener("click", () => {
    const key = button.dataset.modelSort;
    modelComparisonSort = { key, direction: key === modelComparisonSort.key ? -modelComparisonSort.direction : 1 };
    const prediction = currentModelPrediction();
    if (prediction) renderModelDiagnostics(prediction);
  }));

  function jointDriverColumns(prediction, includeCategoryLevels = false) {
    const contributions = prediction.contributions;
    const row = modelComparisonRow(prediction.methodKey);
    const jointDraws = row.method === "gp"
      ? SalaryModelMath.jointNormalDraws(contributions.map((item) => item.value), contributions.map((item) => item.covariance)) : null;
    const count = jointDraws?.length || Math.max(...contributions.map((item) => item.draws.length));
    const columns = contributions.map((item, j) => ({ key: `profile:${j}`, label: item.label,
      group: item.key === "highest_other_base" ? "Employee pay" : Object.hasOwn(MODEL_CONTINUOUS_LABELS, item.key) ? "Organization statistics" : "Profile category effects",
      draws: jointDraws ? jointDraws.map((draw) => draw[j]) : item.draws }));
    if (includeCategoryLevels && (prediction.model.draws || prediction.model.categoryEffects)) {
      const specs = [["focus", "focus_area", "Focus"], ["ea", "ea_relationship", "EA"], ["organizationType", "organization_type", "Org type"],
        ["title", "title_group", "Title"], ["location", "location_scope", "Hiring market"], ["remote", "remote_category", "Work model"], ["fiscalSponsor", "fiscal_sponsor_category", "Fiscal sponsor"]];
      specs.forEach(([key, feature, label]) => modelCategoryLevels(feature).forEach((level, j) => columns.push({
        key: `${key}:${j}`, group: `${label} levels`, label: `${label}: ${level}`, draws: categoryDraws(prediction.model, key).map((draw) => draw[j]),
      })));
    }
    if (columns.some((column) => ![1, count].includes(column.draws.length) || column.draws.some((value) => !Number.isFinite(value)))) throw new Error("Joint driver draws must be finite and aligned");
    return { columns, count };
  }

  function showJointDrivers(prediction, focusedItem = null) {
    const content = $("#model-explanation-content");
    const row = modelComparisonRow(prediction.methodKey);
    $("#model-explanation-title").textContent = "Joint uncertainty in prediction drivers";
    content.replaceChildren();
    const label = resultElement("label", "relationship-controls", "Model");
    const modelSelect = document.createElement("select"); modelSelect.setAttribute("aria-label", "Joint uncertainty model");
    PREDICTIVE_MODEL.comparison.filter((candidate) => candidate.method !== "intercept").forEach((candidate) => {
      const option = document.createElement("option"); option.value = candidate.key; option.textContent = candidate.label;
      option.disabled = !withModelComparison(candidate, currentModelPrediction);
      modelSelect.append(option);
    });
    modelSelect.value = row.key;
    modelSelect.addEventListener("change", () => {
      const selected = modelComparisonRow(modelSelect.value);
      const other = withModelComparison(selected, currentModelPrediction);
      if (!other) throw new Error("Cannot show joint uncertainty for an invalid profile");
      showJointDrivers(other);
    });
    label.append(modelSelect); content.append(label);
    if (focusedItem) {
      const back = resultElement("button", "text-button", "Back to effect intervals"); back.type = "button";
      back.addEventListener("click", () => showDriverExplanation(prediction, focusedItem)); content.append(back);
    }
    const contributions = prediction.contributions;
    const { columns: rawColumns, count } = jointDriverColumns(prediction, true);
    const settings = { mode: "mixed", correlation: "pearson", scale: state.modelEffectUnits,
      features: contributions.flatMap((item, j) => Object.hasOwn(MODEL_CONTINUOUS_LABELS, item.key) || item.label === focusedItem?.label ? [`profile:${j}`] : []) };
    const columns = rawColumns.map((column) => ({ ...column,
      value: (i) => { const v = column.draws.length === 1 ? column.draws[0] : column.draws[i]; return settings.scale === "percent" ? 100 * Math.expm1(v) : v; },
      format: (v) => `${v.toFixed(settings.scale === "percent" ? 1 : 2)}${settings.scale === "percent" ? "%" : ""}`,
    }));
    const source = row.method.startsWith("bayesian") ? "Aligned posterior draws"
      : row.method === "gp" ? "Joint conditional GP simulation; fitted kernel held fixed"
        : row.method === "svr" ? "Aligned bootstrap fits" : "Joint coefficient approximation";
    const explorer = resultElement("div", "model-joint-explorer"); content.append(explorer);
    RelationshipPlots.explorer(explorer, { columns, settings,
      getPair: (x, y) => Array.from({ length: count }, (_, i) => ({ x: x.value(i), y: y.value(i), weight: 1, color: MODEL_FAMILY_COLORS[row.method], label: `Draw ${i + 1}` })),
      scales: [["percent", "Percent salary effect"], ["log", "Log salary effect"]],
      onChange: () => { state.modelEffectUnits = settings.scale; $("#model-effect-units").value = settings.scale; renderModelContributions(currentModelPrediction()); scheduleUrlState(); },
      note: `${source} (${count}). Correlations use all draws; small pairs show up to 250. Profile contributions are contrasts from the training reference, not slopes. Category levels are available under Features.`,
    });
    const dialog = $("#model-explanation-dialog"); if (!dialog.open) dialog.showModal(); dialog.scrollTop = 0;
  }

  function renderModelDiagnostics(prediction) {
    const metric = modelComparisonRow(prediction.methodKey);
    const coverage = modelProfileCoverage();
    refs.modelCvError.textContent = `${(metric.meanAbsPercentError * 100).toFixed(0)}%`;
    refs.modelCvCoverage.textContent = `${(metric.coverage90 * 100).toFixed(0)}%`;
    refs.modelProfileSupport.textContent = coverage.label;
    refs.modelProfileSupport.classList.toggle("model-profile-warning", coverage.warnings.length > 0);
    refs.modelProfileSupport.title = coverage.warnings.join("; ");
    refs.modelProfileSupport.setAttribute("aria-describedby", "model-profile-reasons");
    refs.modelProfileReasons.hidden = !coverage.warnings.length;
    refs.modelProfileReasons.textContent = coverage.warnings.length
      ? `Limited support: ${coverage.warnings.join("; ")}.` : "";
    refs.modelTrainingCount.textContent = `${activeModelTrainingRecords().length}`;
    refs.modelMethodDescription.innerHTML = "<strong>Same held-out base salaries and grouped folds.</strong> Click a column to sort, a method to select, or (?) for its specification.";
    refs.modelComparisonBody.replaceChildren();
    document.querySelectorAll("[data-model-sort]").forEach((button) => {
      button.closest("th").setAttribute("aria-sort", button.dataset.modelSort === modelComparisonSort.key
        ? modelComparisonSort.direction === 1 ? "ascending" : "descending" : "none");
    });
    const sortValue = (row) => modelComparisonSort.key === "method" ? modelFamilyLabel(row) : row[modelComparisonSort.key];
    const rows = [...PREDICTIVE_MODEL.comparison];
    if (modelComparisonSort.key) rows.sort((a, b) => modelComparisonSort.direction * (typeof sortValue(a) === "string"
      ? sortValue(a).localeCompare(sortValue(b)) : Number(sortValue(a)) - Number(sortValue(b))));
    rows.forEach((row) => {
      const tr = document.createElement("tr");
      tr.classList.toggle("is-selected", row.key === prediction.methodKey);
      tr.dataset.methodKey = row.key;
      const methodCell = document.createElement("th");
      methodCell.scope = "row";
      const methodContents = resultElement("span", "model-method-content");
      methodCell.append(methodContents);
      if (modelComparisonSpec(row)) {
        const activate = () => selectModelComparisonMethod(row.key);
        tr.classList.add("is-actionable");
        tr.tabIndex = 0;
        tr.setAttribute("aria-label", `Use ${row.label} for the prediction`);
        tr.addEventListener("click", (event) => {
          if (!event.target.closest("button")) activate();
        });
        tr.addEventListener("keydown", (event) => {
          if (event.target !== tr || !["Enter", " "].includes(event.key)) return;
          event.preventDefault();
          activate();
        });
        const button = document.createElement("button");
        button.type = "button";
        button.className = "model-method-button";
        button.dataset.modelMethod = row.key;
        button.textContent = modelFamilyLabel(row);
        button.setAttribute("aria-pressed", String(row.key === prediction.methodKey));
        button.setAttribute("aria-label", `Use ${row.label} for the prediction`);
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          activate();
        });
        methodContents.append(button);
      }
      const details = document.createElement("button"); details.type = "button"; details.className = "info-tooltip model-spec-button";
      details.textContent = "?"; details.setAttribute("aria-label", `Model specification: ${row.label}`);
      details.addEventListener("click", (event) => { event.stopPropagation(); showModelSpecification(row); });
      methodContents.append(details);
      const metrics = [
        row.baseOnly ? "Yes" : "No",
        row.includeCategories ? "Yes" : "No",
        row.includeHighestOtherPay ? "Yes" : "No",
        row.includeAdvertisedRanges ? "Yes" : "No",
        row.logRmse.toFixed(3),
        `${(row.meanAbsPercentError * 100).toFixed(1)}%`,
        `${(row.coverage90 * 100).toFixed(0)}%`,
        row.meanLogPredictiveDensity.toFixed(3),
        row.logCrps.toFixed(3),
      ];
      tr.append(methodCell, ...metrics.map((value) => {
        const cell = document.createElement("td");
        cell.textContent = value;
        return cell;
      }));
      refs.modelComparisonBody.append(tr);
    });
    renderModelContributions(prediction);
    const warningText = coverage.warnings.length
      ? `This target profile has limited support: ${coverage.warnings.join("; ")}. ` : "";
    refs.modelLimitations.textContent = warningText;
  }

  function modelChartGeometry(domainValues) {
    const values = domainValues.filter((value) => Number.isFinite(value) && value > 0);
    if (values.length < 2) throw new Error("Predictive-chart domain requires at least two positive values");
    const low = Math.min(...values); const high = Math.max(...values);
    const logarithmic = high / low >= 20;
    const transform = logarithmic ? Math.log : (value) => value;
    const inverse = logarithmic ? Math.exp : (value) => value;
    const transformedValues = values.map(transform);
    let [axisMin, axisMax] = logarithmic
      ? [Math.min(...transformedValues), Math.max(...transformedValues)]
      : paddedDomain(transformedValues, 0.08, true);
    if (logarithmic) {
      const padding = (axisMax - axisMin) * 0.08;
      axisMin -= padding;
      axisMax += padding;
      axisMin = Math.max(axisMin, Math.log(Number.MIN_VALUE));
      axisMax = Math.min(axisMax, Math.log(Number.MAX_VALUE));
    }
    return {
      logarithmic, transform, inverse,
      jacobian: logarithmic ? (value) => value : () => 1,
      axisMin, axisMax,
    };
  }

  function modelMoney(value) {
    if (value == null || !Number.isFinite(value)) return "—";
    const absolute = Math.abs(value);
    if (absolute >= 1e15 || (absolute > 0 && absolute < 0.001)) return `$${value.toExponential(1)}`;
    if (absolute >= 1_000) {
      return new Intl.NumberFormat("en-US", {
        style: "currency", currency: "USD", notation: "compact", maximumSignificantDigits: 3,
      }).format(value);
    }
    return new Intl.NumberFormat("en-US", {
      style: "currency", currency: "USD", maximumSignificantDigits: 3,
    }).format(value);
  }

  function renderModelLegend() {
    refs.chartLegend.replaceChildren();
    [["model-legend-50", "50% prediction interval"], ["model-legend-80", "80% prediction interval"], ["model-legend-95", "95% prediction interval"]].forEach(([className, label]) => {
      const item = document.createElement("span"); item.innerHTML = `<i class="swatch ${className}"></i> ${expectationView() ? label.replace("prediction", "estimation") : label}`; refs.chartLegend.append(item);
    });
  }

  function clearModelDetailsForInvalidPrediction() {
    $("#model-joint-drivers").disabled = true;
    $("#model-driver-joint").hidden = true;
    $("#model-joint-preview").replaceChildren();
    $("#model-driver-reference").textContent = "";
    refs.modelMethodDescription.textContent = "Model details are available after the required profile inputs are valid.";
    refs.modelComparisonBody.replaceChildren();
    refs.modelContributions.replaceChildren();
    refs.modelLimitations.textContent = "";
    refs.modelCvError.textContent = "—";
    refs.modelCvCoverage.textContent = "—";
    refs.modelProfileSupport.textContent = "—";
    refs.modelProfileSupport.classList.remove("model-profile-warning");
    refs.modelProfileSupport.removeAttribute("title");
    refs.modelProfileReasons.hidden = true;
    refs.modelProfileReasons.textContent = "";
    refs.modelTrainingCount.textContent = "—";
  }

  function renderModel() {
    const svg = refs.chart;
    svg.replaceChildren();
    const prediction = currentModelPrediction();
    const { width, height } = measuredChartSize();
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    refs.chartLegend.replaceChildren();
    if (!prediction || prediction.distribution.count < 1) {
      refs.modelDiagnostics.hidden = true;
      clearModelDetailsForInvalidPrediction();
      const empty = svgElement("text", { x: width / 2, y: height / 2, "text-anchor": "middle", fill: "#52879E", "font-size": 13 });
      empty.textContent = isCeoPosition() ? (isBayesianMethod() && state.modelProfile.focus_area === "__mixture__"
        ? "Enter positive numeric inputs and focus shares totaling 100%."
        : "Enter positive model inputs to generate a prediction.") : "The predictive model is currently validated only for CEO pay.";
      svg.append(empty);
      $("#chart-description").textContent = empty.textContent;
      refs.statN.textContent = "—"; refs.statNeff.textContent = "—"; refs.statCenter.textContent = "—";
      return;
    }
    refs.modelDiagnostics.hidden = false;
    renderModelDiagnostics(prediction);
    const distribution = prediction.distribution;
    const intervals = {
      95: [distribution.quantile(.025), distribution.quantile(.975)],
      80: [distribution.quantile(.1), distribution.quantile(.9)],
      50: [distribution.quantile(.25), distribution.quantile(.75)],
    };
    const referenceSalary = RP_MODE ? Number(PREDICTIVE_MODEL.rpProfile.reference_salary) : NaN;
    const compactWidth = width < 480; const compactHeight = height < 230;
    const margin = { top: compactHeight ? 30 : 38, right: compactWidth ? 10 : 18, bottom: compactHeight ? 38 : 48, left: compactWidth ? 58 : 68 };
    const innerWidth = width - margin.left - margin.right; const innerHeight = height - margin.top - margin.bottom;
    const domainValues = [intervals[95][0], intervals[95][1], referenceSalary].filter((value) => value > 0);
    const geometry = modelChartGeometry(domainValues);
    const { axisMin, axisMax } = geometry;
    svg.dataset.modelAxisScale = geometry.logarithmic ? "log" : "linear";
    const xScale = (value) => margin.left + ((geometry.transform(value) - axisMin) / (axisMax - axisMin)) * innerWidth;
    const density = distribution.density;
    const displayDensity = geometry.logarithmic
      ? (value) => density.logarithmic(Math.log(value))
      : density;
    const points = Array.from({ length: 181 }, (_, index) => {
      const axisValue = axisMin + index / 180 * (axisMax - axisMin);
      const value = geometry.inverse(axisValue);
      return { value, density: displayDensity(value) };
    });
    const peak = Math.max(...points.map((point) => point.density));
    const yScale = (value) => margin.top + innerHeight - value / peak * innerHeight * .92;
    const bottom = margin.top + innerHeight;
    Object.entries(intervals).sort((a, b) => Number(b[0]) - Number(a[0])).forEach(([level, interval]) => {
      const intervalPoints = [
        { value: interval[0], density: displayDensity(interval[0]) },
        ...points.filter((point) => point.value > interval[0] && point.value < interval[1]),
        { value: interval[1], density: displayDensity(interval[1]) },
      ];
      const intervalPath = [
        `M${xScale(interval[0]).toFixed(2)},${bottom.toFixed(2)}`,
        ...intervalPoints.map((point) => `L${xScale(point.value).toFixed(2)},${yScale(point.density).toFixed(2)}`),
        `L${xScale(interval[1]).toFixed(2)},${bottom.toFixed(2)}Z`,
      ].join(" ");
      svg.append(svgElement("path", {
        d: intervalPath, class: `model-interval-${level}`, "aria-hidden": "true",
      }));
    });
    const areaPath = [`M${xScale(points[0].value)},${bottom}`, ...points.map((point) => `L${xScale(point.value).toFixed(2)},${yScale(point.density).toFixed(2)}`), `L${xScale(points.at(-1).value)},${bottom}Z`].join(" ");
    const linePath = points.map((point, index) => `${index ? "L" : "M"}${xScale(point.value).toFixed(2)},${yScale(point.density).toFixed(2)}`).join(" ");
    svg.append(svgElement("path", { d: areaPath, class: "model-density-area" }));
    appendOutlinedDensityPath(svg, linePath);
    const medianValue = distribution.quantile(.5);
    svg.append(svgElement("line", {
      x1: xScale(medianValue), x2: xScale(medianValue),
      y1: yScale(displayDensity(medianValue)), y2: bottom,
      class: "model-median-line",
    }));
    let referenceMarker = null;
    const referenceAvoidBounds = [];
    if (geometry.transform(referenceSalary) >= axisMin && geometry.transform(referenceSalary) <= axisMax) {
      const referenceX = xScale(referenceSalary);
      const markerSize = 26;
      const rpLogoY = Math.max(markerSize / 2 + 2, margin.top - markerSize / 2 - 2);
      svg.append(svgElement("line", {
        x1: referenceX, x2: referenceX, y1: rpLogoY + markerSize / 2 + 1, y2: bottom,
        class: "rp-reference-guide", "aria-hidden": "true",
      }));
      const predictivePercentile = distribution.cdf(referenceSalary) * 100;
      referenceMarker = appendRpMarker(svg, referenceX, rpLogoY, {
        row: DATA.rpReference, value: referenceSalary, weight: 0,
      }, {
        primaryLabel: "RP filing salary", primaryFormat: money,
        chartDetail: ["Model reference", "Excluded from model fitting"],
        rankDetails: [[expectationView() ? "Estimation percentile" : "Predictive percentile", `${predictivePercentile.toFixed(1)} (model distribution)`]],
      }, markerSize);
      const markerBounds = referenceMarker.getBoundingClientRect();
      referenceAvoidBounds.push({
        left: markerBounds.left - 7, right: markerBounds.right + 7,
        top: markerBounds.top - 7, bottom: markerBounds.bottom + 7,
      });
      referenceMarker.remove();
    }
    appendCurveQuantileMarks(
      svg,
      distribution,
      quantilePercentiles(), xScale, null, margin, 1, 1, axisMin, axisMax, modelMoney,
      geometry,
      (value) => yScale(displayDensity(value)),
      referenceAvoidBounds,
    );
    const hoveredQuantilePosition = state.hoverQuantile > 0
      ? geometry.transform(state.hoverQuantile) : NaN;
    if (Number.isFinite(hoveredQuantilePosition)
      && hoveredQuantilePosition >= axisMin && hoveredQuantilePosition <= axisMax) {
      const x = xScale(state.hoverQuantile);
      svg.append(svgElement("line", { x1: x, x2: x, y1: margin.top, y2: bottom, class: "quantile-guide" }));
    }
    if (referenceMarker) svg.append(referenceMarker);
    const tickCount = clamp(Math.floor(innerWidth / 100), 3, 7);
    for (let index = 0; index <= tickCount; index += 1) {
      const axisValue = axisMin + index / tickCount * (axisMax - axisMin);
      const value = geometry.inverse(axisValue); const x = xScale(value);
      const label = svgElement("text", {
        x, y: bottom + 19,
        "text-anchor": index === 0 ? "start" : index === tickCount ? "end" : "middle",
        fill: "#52879E", "font-size": 10,
        class: "model-axis-tick", "data-value": value,
      });
      label.textContent = modelMoney(value); svg.append(label);
    }
    const xTitle = svgElement("text", { x: margin.left + innerWidth / 2, y: height - 6, "text-anchor": "middle", fill: "#3E454A", "font-size": 10, "font-weight": 700 });
    xTitle.textContent = expectationView() ? "Expected log salary, exponentiated (July 2026 USD)" : "Predicted CEO Salary (July 2026 USD)"; svg.append(xTitle);
    const yTitle = svgElement("text", { x: 14, y: margin.top + innerHeight / 2, transform: `rotate(-90 14 ${margin.top + innerHeight / 2})`, "text-anchor": "middle", fill: "#3E454A", "font-size": 10, "font-weight": 700 });
    yTitle.textContent = expectationView() ? "Estimation density" : "Predictive density"; svg.append(yTitle);
    $("#chart-description").textContent = expectationView() ? "Estimation uncertainty in exp(μ), the exponentiated expected log salary (SVR: fitted log-location). Shading shows central 50%, 80%, and 95% intervals."
      : prediction.methodKey.startsWith("bayesian")
      ? "A posterior predictive distribution for CEO salary at the selected organization profile. Shaded regions show 50%, 80%, and 95% prediction intervals."
      : state.modelMethod === "gp" ? "A conditional Gaussian-process predictive distribution for CEO salary. Shaded regions show 50%, 80%, and 95% prediction intervals, with estimated kernel parameters held fixed."
      : "A residual-calibrated predictive distribution for CEO salary at the selected organization profile. Shaded regions show 50%, 80%, and 95% prediction intervals.";
    renderModelLegend();
    refs.statN.textContent = modelMoney(prediction.expected); refs.statNUnit.innerHTML = modelMathHtml(expectationView() ? "mean of exp(μ)" : "expected salary");
    refs.statNeff.textContent = modelMoney(prediction.median); refs.statNeffUnit.textContent = expectationView() ? "median estimate" : "median";
    const summaryInterval = expectationView() ? quantileUncertainty(prediction, .5) : intervals[80];
    refs.statCenter.textContent = summaryInterval.map(modelMoney).join("–"); refs.statCenterUnit.textContent = expectationView() ? `${state.modelCompatibilityLevel}% estimation interval` : "80% prediction range";
  }

  function renderChart() {
    const matrix = state.view === "scatter" && state.scatterPlotMode === "matrix";
    // Avoid invalidating SVG text layout when the view has not changed.
    if (refs.chart.hasAttribute("hidden") !== matrix) refs.chart.toggleAttribute("hidden", matrix);
    if ($("#scatter-matrix").hidden === matrix) $("#scatter-matrix").hidden = !matrix;
    if (state.view === "model") renderModel();
    else if (matrix) renderScatterMatrix();
    else if (state.view === "scatter") renderScatter();
    else renderHistogram();
  }

  function showTooltip(event, item, context = {}) {
    const row = item.row;
    const tier = peerTierInfo(row.tier);
    const detailedPeerGroup = peerCategoryLabel(row.tier);
    const evidence = [row.sourceType, row.compensationYear].filter(Boolean).join(" · ");
    const displayedRange = salaryRange(row);
    const range = displayedRange
      ? `${money(displayedRange.low)}–${money(displayedRange.high)}`
      : "";
    const colorLabel = {
      topic: "Area", eaAffinity: "Effective Altruism", sourceType: "Pay source",
      titleGroup: "Title group", structure: "Organization type",
      remoteCategory: "Work model", fiscalSponsorCategory: "Fiscal sponsor",
    }[state.chartColor];
    const plottedAxisKeys = state.view === "scatter" ? ["scatterX", "scatterY"] : ["histogram"];
    const usesHighestPaidOther = plottedAxisKeys.some((axisKey) => {
      const expression = axisExpression(axisKey);
      return expression.numerator === "highestPaidOtherEmployee"
        || (axisMode(axisKey) === "ratio" && expression.denominator === "highestPaidOtherEmployee");
    });
    const highestPaidOtherMeasure = rowStream(row) === "jobAds" ? "base" : state.measure;
    const highestPaidOther = usesHighestPaidOther ? row.highestPaidOtherEmployee40h?.[highestPaidOtherMeasure] : null;
    const details = [
      context.chartDetail,
      ...(context.rankDetails || []),
      highestPaidOther ? [
        `Highest-paid disclosed employee outside the ${positionDefinition().pageLabel} position`,
        `${highestPaidOther.person} · ${highestPaidOther.title} · ${highestPaidOther.weeklyHours} reported hours/week · ${money(highestPaidOther.reportedNominal)} reported → ${money(highestPaidOther.nominal)} at 40h (source-year USD) · #${highestPaidOther.sourceRank} of ${highestPaidOther.eligibleDisclosures} eligible disclosures`,
      ] : null,
      range ? ["Advertised range", range] : null,
      context.reference ? ["How this record is used", "RP reference only · shown for context, not included in results"] : ["Peer group", tier.label],
      !context.reference && detailedPeerGroup !== tier.label ? ["Detailed peer group", detailedPeerGroup] : null,
      !context.reference && colorLabel ? [`Color · ${colorLabel}`, context.category] : null,
      evidence ? ["Pay source", evidence] : null,
      !context.reference && row.comparabilityScore != null ? ["Similarity score", `${formatScore(row.comparabilityScore)} / 100`] : null,
      !context.reference ? ["Weight in results", item.weight > 0 && item.weight < 0.01 ? "<0.01" : item.weight.toFixed(2)] : null,
    ].filter(Boolean);
    const primaryLabel = context.primaryLabel || measureLabel(row);
    const primaryFormat = context.primaryFormat || money;
    refs.tooltip.innerHTML = `
      <div class="chart-tooltip-heading">
        <strong>${escapeHtml(row.organization)}</strong>
        <span>${escapeHtml([row.title || "Reported role", !isCeoPosition() ? roleHolder(row) : ""].filter(Boolean).join(" · "))}</span>
      </div>
      <div class="chart-tooltip-value">
        <span>${escapeHtml(primaryLabel)}</span>
        <strong>${escapeHtml(primaryFormat(item.value))}</strong>
      </div>
      <dl>${details.map(([term, value]) => `<div><dt>${escapeHtml(term)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>
      <p class="chart-tooltip-hint">Select this mark to highlight ${context.reference ? "the RP reference row" : "its row"} in the table.</p>`;
    refs.tooltip.hidden = false;
    positionTooltip(event);
  }

  function positionTooltip(event) {
    const bounds = refs.chartWrap.getBoundingClientRect();
    const tooltipWidth = refs.tooltip.offsetWidth;
    const tooltipHeight = refs.tooltip.offsetHeight;
    const pointerX = event.clientX - bounds.left;
    const pointerY = event.clientY - bounds.top;
    let left = pointerX + 14;
    if (left + tooltipWidth > bounds.width - 5) left = pointerX - tooltipWidth - 14;
    let top = pointerY - tooltipHeight - 12;
    if (top < 5) top = pointerY + 14;
    refs.tooltip.style.left = `${clamp(left, 5, Math.max(5, bounds.width - tooltipWidth - 5))}px`;
    refs.tooltip.style.top = `${clamp(top, 5, Math.max(5, bounds.height - tooltipHeight - 5))}px`;
  }

  function hideTooltip() { refs.tooltip.hidden = true; }

  function renderQuantiles() {
    if (state.view === "model") {
      const prediction = currentModelPrediction();
      if (!prediction?.distribution?.count) {
        refs.quantileBasis.textContent = "Enter valid required profile inputs to calculate predicted quantiles.";
        refs.customQuantilesField.hidden = state.quantileGranularity !== "custom";
        refs.customQuantilesError.textContent = "";
        refs.quantileGrid.replaceChildren();
        return;
      }
      const intervalLabel = isBayesianMethod() ? "credible" : state.modelMethod === "gp" ? "conditional credible" : "approximate compatibility";
      const predictive = isBayesianMethod() || state.modelMethod === "gp";
      refs.quantileBasis.innerHTML = `${escapeHtml(currentModelComparisonRow().label)}. <strong>${predictive ? "Predictive salary percentiles:" : "Estimated salary percentiles:"}</strong> ${predictive ? "peer variation + model uncertainty" : "residual peer variation at the fitted prediction"}. <strong>${state.modelCompatibilityLevel}% ${intervalLabel} intervals:</strong> estimation uncertainty about each underlying peer percentile.${predictive ? " At P50, these intervals describe exp(expected log salary)." : ""}`;
      refs.quantileBasis.title = "For Bayesian models, percentile intervals summarize exp(μ + σ Φ⁻¹(p)) across posterior draws. At the median, this is exp(μ), where μ is expected log salary. Other percentiles also depend on peer spread. The headline percentile comes from the predictive distribution; it can differ from the center of the parameter-based interval. Expected salary means E(salary), not exp(E(log salary)). GP intervals condition on fitted kernel parameters; other methods use joint coefficient or bootstrap approximations.";
      if (expectationView()) {
        refs.quantileBasis.innerHTML = `${escapeHtml(currentModelComparisonRow().label)}. <strong>Estimation percentiles of ${modelMathHtml("exp(μ)")}:</strong> uncertainty in expected log salary, exponentiated; no residual peer variation.${state.modelMethod === "svr" ? " SVR uses fitted log-location." : ""} The ${state.modelCompatibilityLevel}% interval above summarizes this same distribution.`;
        refs.quantileBasis.title = "μ = E(log salary | inputs); exp(μ) is a geometric mean, not expected dollar salary. Bayesian: posterior draws; GP: conditional latent-function distribution; other methods: coefficient or bootstrap approximation. No second interval is estimated around these uncertainty percentiles.";
      }
      refs.customQuantilesField.hidden = state.quantileGranularity !== "custom";
      const percentiles = quantilePercentiles();
      if (state.quantileGranularity === "custom") {
        refs.customQuantilesError.textContent = percentiles.length
          ? "" : "Enter comma-separated values greater than 0 and less than 100.";
      } else refs.customQuantilesError.textContent = "";
      refs.quantileGrid.replaceChildren();
      refs.quantileGrid.classList.toggle("is-percentiles", percentiles.length > 20);
      percentiles.forEach((percentile) => {
        const value = prediction ? prediction.distribution.quantile(percentile / 100) : NaN;
        const button = document.createElement("button"); button.type = "button"; button.className = "quantile-cell";
        button.dataset.value = value;
        const label = percentileParts(percentile);
        button.innerHTML = `<span>${label.number}<sup>${label.suffix}</sup> percentile</span><strong>${compactMoney(value)}</strong>`;
        if (!expectationView()) {
          const interval = quantileUncertainty(prediction, percentile / 100);
          const uncertainty = document.createElement("small"); uncertainty.className = "quantile-uncertainty";
          uncertainty.textContent = `${compactMoney(interval[0])}–${compactMoney(interval[1])}`;
          uncertainty.title = `${state.modelCompatibilityLevel}% ${intervalLabel} interval for the underlying peer percentile (estimation uncertainty).`;
          button.append(uncertainty);
          button.setAttribute("aria-label", `${formatPercentile(percentile)}: ${money(value)}; ${state.modelCompatibilityLevel}% ${intervalLabel} interval ${money(interval[0])} to ${money(interval[1])}`);
        } else button.setAttribute("aria-label", `${formatPercentile(percentile)} of exp(μ): ${money(value)}`);
        button.addEventListener("pointerenter", () => { state.hoverQuantile = value; renderChart(); });
        button.addEventListener("pointerleave", () => { state.hoverQuantile = null; renderChart(); });
        button.addEventListener("focus", () => { state.hoverQuantile = value; renderChart(); });
        button.addEventListener("blur", () => { state.hoverQuantile = null; renderChart(); });
        refs.quantileGrid.append(button);
      });
      return;
    }
    const descriptor = axisDescriptor(analysisAxisKey());
    refs.quantileBasis.removeAttribute("title");
    const items = analysisItems();
    const model = fitModel(items);
    refs.quantileBasis.textContent = model
      ? `Estimated from the fitted ${state.fit} curve for ${descriptor.shortLabel}`
      : `Based on weighted percentiles of the selected records for ${descriptor.shortLabel}${state.fit !== "empirical" ? " (too little variation to fit a curve)" : ""}`;
    refs.customQuantilesField.hidden = state.quantileGranularity !== "custom";
    const percentiles = quantilePercentiles();
    if (state.quantileGranularity === "custom") {
      const valid = percentiles.length > 0;
      refs.customQuantilesError.textContent = valid ? "" : "Enter comma-separated values greater than 0 and less than 100.";
    } else refs.customQuantilesError.textContent = "";
    refs.quantileGrid.replaceChildren();
    refs.quantileGrid.classList.toggle("is-percentiles", percentiles.length > 20);
    percentiles.forEach((percentile) => {
      const probability = percentile / 100;
      const value = items.length ? (model ? model.quantile(probability) : weightedQuantile(items, probability)) : NaN;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "quantile-cell";
      const label = percentileParts(percentile);
      button.innerHTML = `<span>${label.number}<sup>${label.suffix}</sup> percentile</span><strong>${descriptor.format(value)}</strong>`;
      button.setAttribute("aria-label", `${formatPercentile(percentile)}: ${descriptor.fullFormat(value)}`);
      button.addEventListener("pointerenter", () => { state.hoverQuantile = value; renderChart(); });
      button.addEventListener("pointerleave", () => { state.hoverQuantile = null; renderChart(); });
      button.addEventListener("focus", () => { state.hoverQuantile = value; renderChart(); });
      button.addEventListener("blur", () => { state.hoverQuantile = null; renderChart(); });
      refs.quantileGrid.append(button);
    });
  }

  function formatPercentile(value) {
    const { number, suffix } = percentileParts(value);
    return `${number}${suffix} percentile`;
  }

  function percentileParts(value) {
    const rounded = Number.isInteger(value) ? value : value.toFixed(1);
    const integer = Math.floor(value);
    const suffix = integer % 100 >= 11 && integer % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[integer % 10] || "th");
    return { number: rounded, suffix };
  }

  function tableRows(weightMap = new Map(), eligibilityMap = new Map()) {
    const filtered = rows().filter((row) => (
      (state.view === "model" ? MODEL_TRAINING_BY_ID.has(row.id) : salary(row) != null)
      && (state.view === "model" || passesFilters(row))
    ));
    const direction = state.sortDirection === "asc" ? 1 : -1;
    return filtered.sort((a, b) => {
      const value = (row) => {
        if (state.sortKey === "inclusion") {
          const checked = Boolean(rowInclusion(row).get(row.id));
          const eligible = Boolean(eligibilityMap.get(row.id)?.eligible);
          if (checked && eligible) return 0;
          if (checked) return 1;
          return eligible ? 2 : 3;
        }
        if (state.sortKey === "tier") return tierSortValue(row.tier);
        if (state.sortKey === "adjustedSalary") return salaryForBasis(row, true) ?? -Infinity;
        if (state.sortKey === "reportedSalary") return salaryForBasis(row, false) ?? -Infinity;
        if (state.sortKey === "salary") return salary(row) ?? -Infinity;
        if (state.sortKey === "weight") return weightMap.get(row.id) || 0;
        if (["expenses", "staff", "comparabilityScore", "compensationYear"].includes(state.sortKey)) return row[state.sortKey] ?? -Infinity;
        return String(row[state.sortKey] || "").toLowerCase();
      };
      const av = value(a); const bv = value(b);
      const comparison = (av < bv ? -1 : av > bv ? 1 : 0) * direction;
      return comparison || a.organization.localeCompare(b.organization);
    });
  }

  function areaFamily(value) {
    const normalized = String(value || "").toLowerCase();
    if (/\bai\b|artificial intelligence|technology|data science/.test(normalized)) return "AI, technology & data";
    if (/animal welfare|food systems/.test(normalized)) return "Animal welfare & food systems";
    if (/nuclear risk|security|foreign policy|conflict/.test(normalized)) return "Conflict, security & foreign policy";
    if (/climate|environment|conservation|clean energy/.test(normalized)) return "Climate & environment";
    if (/global health|global development|health policy|biomedical|workforce/.test(normalized)) return "Health & global development";
    if (/justice|housing|social policy/.test(normalized)) return "Justice, housing & social policy";
    if (/education|culture|public engagement/.test(normalized)) return "Education, culture & public engagement";
    if (/open science|open knowledge|journalism|knowledge dissemination|research infrastructure/.test(normalized)) return "Open science, journalism & knowledge";
    if (/philanthrop|effective giving|ea infrastructure|nonprofit infrastructure|grantmaking/.test(normalized)) return "Philanthropy & nonprofit infrastructure";
    if (/research|evaluation|policy|evidence/.test(normalized)) return "Research, evaluation & policy";
    return "Other areas";
  }

  function buildFilterMenus() {
    document.querySelectorAll("[data-filter-menu]").forEach((container) => {
      const key = container.dataset.filterMenu;
      const label = {
        title: "Title", sourceType: "Pay source", tier: "Peer group", topic: "Focus Area",
        location: "Location", eaAffinity: "Effective Altruism", structure: "Organization type",
        remoteCategory: "Work model", fiscalSponsorCategory: "Fiscal sponsor",
      }[key] || key;
      const values = [...new Set(rows().map((row) => String(row[key] || "Not reported")))].sort((a, b) => a.localeCompare(b));
      const selected = state.filters[key];
      container.replaceChildren();
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      const panel = document.createElement("div");
      panel.className = "filter-popover";
      const status = document.createElement("div");
      status.className = "filter-status";
      status.setAttribute("aria-live", "polite");
      const actions = document.createElement("div");
      actions.className = "filter-actions";
      const allButton = document.createElement("button");
      allButton.type = "button";
      const updateMenuState = () => {
        const current = state.filters[key];
        const count = current == null ? values.length : current.size;
        const active = count !== values.length;
        summary.dataset.active = String(active);
        summary.setAttribute("aria-label", active
          ? `Filter ${label}, ${count} of ${values.length} selected`
          : `Filter ${label}, all ${values.length} selected`);
        status.textContent = active ? `${count} of ${values.length} selected` : `All ${values.length} selected`;
        allButton.textContent = active ? "Select all" : "Deselect all";
      };
      updateMenuState();
      allButton.addEventListener("click", () => {
        state.filters[key] = state.filters[key] == null ? new Set() : null;
        buildFilterMenus();
        document.querySelector(`[data-filter-menu="${key}"] details`).open = true;
        renderAll();
      });
      actions.append(allButton);
      const options = document.createElement("div");
      options.className = "filter-options";
      const appendOption = (value, parent = options, afterChange = null) => {
        const label = document.createElement("label");
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox"; checkbox.checked = selected == null || selected.has(value);
        checkbox.addEventListener("change", () => {
          const next = state.filters[key] == null ? new Set(values) : new Set(state.filters[key]);
          if (checkbox.checked) next.add(value); else next.delete(value);
          state.filters[key] = next.size === values.length ? null : next;
          updateMenuState();
          if (afterChange) afterChange();
          renderAll();
        });
        const span = document.createElement("span"); span.textContent = categoryDisplayLabel(key, value);
        label.append(checkbox, span); parent.append(label);
        return checkbox;
      };
      if (key === "title" || key === "topic") {
        const grouped = new Map();
        rows().forEach((row) => {
          const group = key === "title"
            ? (!isCeoPosition()
              ? humanizeCategory(row.titleGroup || "Other reported titles")
              : row.titleGroup || "Other executive titles")
            : areaFamily(row.topic);
          const value = String(row[key] || "Not reported");
          if (!grouped.has(group)) grouped.set(group, new Set());
          grouped.get(group).add(value);
        });
        [...grouped].sort(([a], [b]) => a.localeCompare(b)).forEach(([group, groupSet]) => {
          const groupValues = [...groupSet].sort((a, b) => a.localeCompare(b));
          const wrapper = document.createElement("section"); wrapper.className = "filter-group";
          const groupLabel = document.createElement("label"); groupLabel.className = "filter-group-heading";
          const groupCheckbox = document.createElement("input"); groupCheckbox.type = "checkbox";
          const groupText = document.createElement("span"); groupText.className = "filter-group-title";
          const childCheckboxes = [];
          const syncGroupState = () => {
            const checkedCount = childCheckboxes.filter((checkbox) => checkbox.checked).length;
            groupCheckbox.checked = checkedCount === groupValues.length;
            groupCheckbox.indeterminate = checkedCount > 0 && checkedCount < groupValues.length;
            groupText.textContent = `${group} · ${checkedCount}/${groupValues.length}`;
            groupCheckbox.setAttribute("aria-label", `${groupCheckbox.checked ? "Deselect" : "Select"} all ${group} ${key === "title" ? "titles" : "areas"}`);
          };
          groupCheckbox.addEventListener("change", () => {
            const next = state.filters[key] == null ? new Set(values) : new Set(state.filters[key]);
            groupValues.forEach((value) => { if (groupCheckbox.checked) next.add(value); else next.delete(value); });
            state.filters[key] = next.size === values.length ? null : next;
            childCheckboxes.forEach((checkbox) => { checkbox.checked = groupCheckbox.checked; });
            syncGroupState();
            updateMenuState();
            renderAll();
          });
          groupLabel.append(groupCheckbox, groupText);
          wrapper.append(groupLabel);
          groupValues.forEach((value) => childCheckboxes.push(appendOption(value, wrapper, syncGroupState)));
          syncGroupState();
          options.append(wrapper);
        });
      } else values.forEach((value) => appendOption(value));
      panel.append(status, actions, options); details.append(summary, panel); container.append(details);
    });
  }

  function appendRpReferenceRow(reference, index) {
    const tr = document.createElement("tr");
    tr.className = "rp-reference-row";
    tr.dataset.referenceId = reference.id;
    tr.dataset.referenceIndex = index;
    tr.setAttribute("aria-label", `Rethink Priorities ${reference.title || positionDefinition().label} reference row; shown for context, not included in peer results`);
    const values = [
      "", reference.organization, reference.title, compactMoney(salaryForBasis(reference, true)),
      compactMoney(reference.expenses), reference.staff == null ? "—" : String(reference.staff), reference.tier || "Reference", "—", tableDisplayLabel(reference.location),
      tableDisplayLabel(reference.remoteCategory || "Unknown"), tableDisplayLabel(reference.fiscalSponsorCategory || "Unknown"), "—", tableDisplayLabel(reference.structure),
      reference.compensationYear == null ? "—" : String(reference.compensationYear), reference.sourceType || "Form 990", "", "", reportedSalaryDisplay(reference),
    ];
    const cellClasses = [
      "check-column", "org-cell rp-reference-name", "title-cell",
      "money-cell adjusted-salary-cell", "money-cell", "number-cell",
      "tier-cell", "topic-cell", "metadata-cell", "metadata-cell", "metadata-cell", "metadata-cell", "metadata-cell", "number-cell",
      "evidence-cell", "weight-cell", "number-cell score-cell", "money-cell reported-salary-cell",
    ];
    values.forEach((value, index) => {
      const td = document.createElement("td");
      td.textContent = value;
      td.className = cellClasses[index];
      if (index === 5 && reference.staffYear === 2023 && reference.currentFilingStaff === 0) td.title = "RP's 2023 Form 990 reports 43 individuals employed on Part I, line 5. The 2024 filing reports zero, so the most recent usable comparable filing count is shown.";
      tr.append(td);
    });
    const source = document.createElement("td");
    source.className = "source-cell";
    const preview = document.createElement("button");
    preview.type = "button"; preview.className = "preview-button rp-reference-preview"; preview.textContent = "View";
    preview.addEventListener("click", () => openSourceDialog(reference));
    source.append(preview);
    if (reference.sourceUrl) {
      const link = document.createElement("a");
      link.className = "rp-reference-source"; link.href = reference.sourceUrl; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = "1 ↗";
      link.setAttribute("aria-label", `RP source 1: ${reference.compensationYear || "reported"} Form 990`);
      source.append(link);
    }
    if (reference.secondarySourceUrl) {
      const separator = document.createTextNode(" · ");
      const secondaryLink = document.createElement("a");
      secondaryLink.className = "rp-reference-source"; secondaryLink.href = reference.secondarySourceUrl;
      secondaryLink.target = "_blank"; secondaryLink.rel = "noopener noreferrer"; secondaryLink.textContent = "2 ↗";
      secondaryLink.setAttribute("aria-label", `RP source 2: ${reference.secondarySourceLabel || "secondary filing source"}`);
      source.append(separator, secondaryLink);
    }
    tr.append(source);
    refs.tableBody.append(tr);
  }

  function renderTable() {
    refs.weightColumnLabel.replaceChildren();
    const weightLabelLines = state.view === "model" ? ["Model", "Data"] : ["Weight"];
    weightLabelLines.forEach((line, index) => {
      if (index) refs.weightColumnLabel.append(document.createTextNode(" "));
      const span = document.createElement("span");
      span.textContent = line;
      refs.weightColumnLabel.append(span);
    });
    refs.weightColumnSort.disabled = state.view === "model";
    refs.weightColumnSort.setAttribute("aria-label", state.view === "model"
      ? "Model observation type"
      : "Sort by weight");
    refs.tableBody.replaceChildren();
    activeRpReferences().forEach(appendRpReferenceRow);
    const eligibilityMap = new Map(rows().map((row) => [row.id, plotEligibility(row)]));
    const selection = state.view === "model" ? [] : currentPlotItems();
    const weightMap = state.view === "model"
      ? new Map([...eligibilityMap].filter(([, eligibility]) => eligibility.eligible).map(([id]) => [id, 1]))
      : new Map(selection.map((item) => [item.row.id, item.weight]));
    tableRows(weightMap, eligibilityMap).forEach((row) => {
      const available = state.view === "model" ? MODEL_TRAINING_BY_ID.has(row.id) : salary(row) != null;
      const eligibility = eligibilityMap.get(row.id);
      const tr = document.createElement("tr");
      if (state.view !== "model" && !rowInclusion(row).get(row.id)) tr.classList.add("is-excluded");
      if (!available) tr.classList.add("is-unavailable");
      if (!eligibility.eligible) tr.classList.add("is-plot-ineligible");
      if (state.focusedId === row.id) tr.classList.add("is-focused");
      tr.dataset.id = row.id;
      tr.dataset.plotEligible = String(eligibility.eligible);
      if (!eligibility.eligible) {
        tr.setAttribute("aria-label", `${row.organization} is unavailable for the current plot: ${eligibility.reason}`);
      }

      const toggleCell = document.createElement("td");
      toggleCell.className = "check-column";
      const toggle = document.createElement("input");
      toggle.type = "checkbox";
      toggle.className = "row-toggle";
      toggle.checked = state.view === "model" ? eligibility.eligible : available && rowInclusion(row).get(row.id);
      toggle.disabled = !available || state.view === "model";
      const defaultExclusionReason = plainAnalysisStatus(row.analysisStatus || row.auditStatus);
      const inclusionHelp = !available
        ? `${row.organization} has no usable pay record for ${measureLabel(row)}. ${defaultExclusionReason}.`
        : row.defaultIncluded
          ? `Include ${row.organization}`
          : `${row.organization} is not in the recommended peer group: ${defaultExclusionReason}. Select to include it.`;
      const toggleHelp = state.view === "model"
        ? `${row.organization}: the model uses a fixed reviewed training cohort; table selections are preserved but do not refit it.`
        : inclusionHelp;
      toggle.setAttribute("aria-label", toggleHelp);
      toggle.title = toggleHelp;
      toggle.addEventListener("change", () => { rowInclusion(row).set(row.id, toggle.checked); renderAll(); });
      toggleCell.append(toggle);

      const org = document.createElement("td");
      org.className = "org-cell";
      const orgName = row.homepageUrl ? document.createElement("a") : document.createElement("span");
      orgName.className = "organization-name"; orgName.textContent = row.organization;
      if (row.homepageUrl) {
        orgName.href = row.homepageUrl; orgName.target = "_blank"; orgName.rel = "noopener noreferrer";
      } else orgName.tabIndex = 0;
      orgName.addEventListener("pointerenter", () => showOrganizationPreview(orgName, row));
      orgName.addEventListener("pointerleave", scheduleOrganizationPreviewHide);
      orgName.addEventListener("focus", () => showOrganizationPreview(orgName, row));
      orgName.addEventListener("blur", scheduleOrganizationPreviewHide);
      const orgLinks = document.createElement("span"); orgLinks.className = "organization-links";
      if (row.homepageUrl) {
        const homepage = document.createElement("a"); homepage.href = row.homepageUrl; homepage.target = "_blank";
        homepage.rel = "noopener noreferrer"; homepage.textContent = "Website ↗"; orgLinks.append(homepage);
      }
      const wiki = document.createElement("a"); wiki.href = wikipediaUrl(row); wiki.target = "_blank";
      wiki.rel = "noopener noreferrer"; wiki.textContent = "Wikipedia ↗"; orgLinks.append(wiki);
      org.append(orgName, orgLinks);

      const title = document.createElement("td");
      title.className = "title-cell"; title.title = row.rawTitle || row.title || "";
      const roleTitle = document.createElement("span");
      roleTitle.className = "role-title"; roleTitle.textContent = row.title || "Not reported";
      title.append(roleTitle);
      if (!isCeoPosition() && roleHolder(row)) {
        const roleHolderLine = document.createElement("small");
        roleHolderLine.className = "role-holder"; roleHolderLine.textContent = roleHolder(row);
        title.append(roleHolderLine);
      }

      const evidenceType = document.createElement("td");
      evidenceType.className = "evidence-cell"; evidenceType.textContent = row.sourceType || "—";

      const adjustedSalaryCell = document.createElement("td");
      adjustedSalaryCell.className = "money-cell adjusted-salary-cell";
      adjustedSalaryCell.textContent = compactMoney(salaryForBasis(row, true));
      adjustedSalaryCell.title = `${money(salaryForBasis(row, true))} in ${DATA.priceBasis}`;
      const reportedSalaryCell = document.createElement("td");
      reportedSalaryCell.className = "money-cell reported-salary-cell";
      reportedSalaryCell.textContent = reportedSalaryDisplay(row);
      reportedSalaryCell.title = rowStream(row) === "jobAds"
        ? (row.reportedSalaryText || `${reportedSalaryDisplay(row)} advertised in the source`)
        : `${money(salaryForBasis(row, false))} reported in the source-year filing`;

      const weightCell = document.createElement("td");
      weightCell.className = "weight-cell";
      if (state.view === "model") {
        const status = document.createElement("span");
        status.className = "model-training-status";
        const modelRecord = MODEL_TRAINING_BY_ID.get(row.id);
        status.textContent = eligibility.eligible
          ? modelRecord.observation === "cash_proxy" ? "Cash proxy"
            : modelRecord.source === "job_ad" ? modelRecord.observation === "interval" ? "Ad range" : "Ad amount"
              : "Base"
          : "—";
        status.title = eligibility.eligible
          ? `${eligibility.reason} The predictive model does not use table weights.`
          : eligibility.reason;
        weightCell.append(status);
      } else {
      const weightInput = document.createElement("input");
      weightInput.type = "number"; weightInput.min = "0"; weightInput.max = "10"; weightInput.step = "0.1";
      const isModified = rowModifiedWeights(row).has(row.id);
      const normalizedWeight = weightMap.get(row.id) || 0;
      weightInput.value = isModified
        ? (rowCustomWeights(row).get(row.id) ?? 1)
        : eligibility.eligible ? normalizedWeight.toFixed(2) : "";
      if (!isModified && !eligibility.eligible) weightInput.placeholder = "—";
      weightInput.className = `weight-input${isModified ? " is-user-modified" : ""}`;
      weightInput.disabled = !available;
      weightInput.title = !eligibility.eligible
        ? `${isModified ? `Saved custom multiplier: ${Number(rowCustomWeights(row).get(row.id) ?? 1).toFixed(2)}. ` : ""}Not used on this chart: ${eligibility.reason}`
        : isModified
        ? `Custom multiplier: ${Number(rowCustomWeights(row).get(row.id) ?? 1).toFixed(2)} · final weight in results: ${normalizedWeight.toFixed(2)}`
        : `Automatic weight: ${normalizedWeight.toFixed(2)} (weights are scaled so included records average 1)`;
      weightInput.setAttribute("aria-label", `${isModified ? "Custom weight multiplier" : "Automatic weight"} for ${row.organization}`);
      weightInput.addEventListener("change", () => {
        const value = clamp(Number(weightInput.value) || 0, 0, 10);
        rowCustomWeights(row).set(row.id, value);
        rowModifiedWeights(row).add(row.id);
        if (value === 0) rowInclusion(row).set(row.id, false);
        renderAll();
      });
      weightCell.append(weightInput);
      }

      const comparability = document.createElement("td");
      comparability.className = "number-cell score-cell"; comparability.textContent = formatScore(row.comparabilityScore);
      const tier = document.createElement("td"); tier.className = "tier-cell"; tier.textContent = peerCategoryLabel(row.tier);
      const topic = document.createElement("td"); topic.className = "topic-cell"; topic.title = row.topic || ""; topic.textContent = tableDisplayLabel(row.topic);
      const expenses = document.createElement("td"); expenses.className = "money-cell"; expenses.textContent = compactMoney(row.expenses);
      const location = document.createElement("td"); location.className = "metadata-cell";
      const market = document.createElement("button"); market.type = "button"; market.className = "metadata-evidence-button";
      market.textContent = row.ceoHiringMarket === "Location not reported" ? "NA" : tableDisplayLabel(row.ceoHiringMarket);
      market.title = `CEO hiring market: ${row.ceoHiringMarket}. Basis: ${humanizeCategory(row.ceoHiringMarketBasis)}.`;
      market.addEventListener("click", () => openOperatingMetadataDialog(row, "remote"));
      const footprint = document.createElement("small"); footprint.className = "organization-footprint";
      footprint.textContent = `Footprint: ${{ us: "US", international: "international", outside_us: "outside US", unknown: "unknown" }[row.operatingFootprint] || row.operatingFootprint}`;
      location.append(market, footprint);
      const remote = document.createElement("td"); remote.className = "metadata-cell has-explainer";
      const remoteButton = document.createElement("button"); remoteButton.type = "button"; remoteButton.className = "metadata-evidence-button";
      remoteButton.textContent = tableDisplayLabel(row.remoteCategory || "Unknown");
      if (row.remoteCategory === "Unknown" && row.workModelGuess && row.workModelGuess !== "unknown") {
        const guess = document.createElement("small"); guess.className = "organization-footprint";
        guess.textContent = `Guess: ${humanizeCategory(row.workModelGuess)}`;
        remoteButton.append(guess);
      }
      remoteButton.title = `${row.remoteCategory === "Unknown" && row.workModelGuess !== "unknown"
        ? `Best guess: ${humanizeCategory(row.workModelGuess)} (${row.workModelGuessConfidence} confidence). ` : ""}${row.operatingMetadata?.remoteEvidence || "No work-model classification established."}`;
      remoteButton.setAttribute("aria-label", `View work-model evidence for ${row.organization}: ${tableDisplayLabel(row.remoteCategory || "Unknown")}`);
      remoteButton.addEventListener("click", () => openOperatingMetadataDialog(row, "remote")); remote.append(remoteButton);
      const fiscalSponsor = document.createElement("td"); fiscalSponsor.className = "metadata-cell has-explainer";
      const fiscalSponsorButton = document.createElement("button"); fiscalSponsorButton.type = "button"; fiscalSponsorButton.className = "metadata-evidence-button";
      fiscalSponsorButton.textContent = tableDisplayLabel(categoryDisplayLabel("fiscalSponsorCategory", row.fiscalSponsorCategory || "Unknown"));
      fiscalSponsorButton.title = row.operatingMetadata?.fiscalSponsorEvidence || "No fiscal-sponsorship classification could be established from the reviewed official sources.";
      fiscalSponsorButton.setAttribute("aria-label", `View fiscal-sponsor evidence for ${row.organization}: ${fiscalSponsorButton.textContent}`);
      fiscalSponsorButton.addEventListener("click", () => openOperatingMetadataDialog(row, "fiscalSponsor")); fiscalSponsor.append(fiscalSponsorButton);
      const staff = document.createElement("td"); staff.className = "number-cell"; staff.textContent = row.staff ?? "—";
      const ea = document.createElement("td"); ea.className = "metadata-cell"; ea.textContent = tableDisplayLabel(eaAffinityLabel(row.eaAffinity));
      const structure = document.createElement("td"); structure.className = "metadata-cell"; structure.textContent = tableDisplayLabel(row.structure);
      if (/^(not coded|not classified|uncoded)$/i.test(ea.textContent)) {
        ea.classList.add("has-explainer");
        ea.title = row.categoryProvenance?.ea?.rationale
          || "The saved source did not establish the organization's connection to effective altruism; blank does not mean none.";
      }
      if (/^(not extracted|not reported|uncoded)$/i.test(structure.textContent)) {
        structure.classList.add("has-explainer");
        structure.title = row.categoryProvenance?.structure?.rationale
          || "The saved source did not provide enough information to classify the organization type.";
      }
      const year = document.createElement("td"); year.className = "number-cell"; year.textContent = row.compensationYear || "—";
      const source = document.createElement("td");
      source.className = "source-cell";
      const previewButton = document.createElement("button"); previewButton.type = "button"; previewButton.className = "preview-button"; previewButton.textContent = "View";
      previewButton.addEventListener("click", () => openSourceDialog(row)); source.append(previewButton);
      if (row.sourceUrl) {
        const link = document.createElement("a"); link.className = "source-link"; link.href = row.sourceUrl; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = "Open ↗"; source.append(link);
      }
      tr.append(toggleCell, org, title, adjustedSalaryCell, expenses, staff, tier, topic, location, remote, fiscalSponsor, ea, structure, year, evidenceType, weightCell, comparability, reportedSalaryCell, source);
      refs.tableBody.append(tr);
    });
    document.querySelectorAll("thead button[data-sort]").forEach((button) => {
      const active = button.dataset.sort === state.sortKey;
      button.dataset.active = active;
      button.dataset.direction = active ? state.sortDirection : "";
      button.title = `Sort by ${button.textContent.trim()}`;
      button.closest("th").setAttribute("aria-sort", active
        ? (state.sortDirection === "asc" ? "ascending" : "descending")
        : "none");
    });
    scheduleTableStickyOffset();
  }

  let tableStickyFrame = null;

  function scheduleTableStickyOffset() {
    if (tableStickyFrame != null) cancelAnimationFrame(tableStickyFrame);
    tableStickyFrame = requestAnimationFrame(() => {
      tableStickyFrame = null;
      const headerHeight = document.querySelector("#organization-table thead")?.getBoundingClientRect().height || 29;
      refs.tableScroll.style.setProperty("--table-header-height", `${headerHeight}px`);
      let referenceTop = headerHeight;
      refs.tableBody.querySelectorAll(".rp-reference-row").forEach((row) => {
        row.style.setProperty("--rp-reference-top", `${referenceTop}px`);
        referenceTop += row.getBoundingClientRect().height;
      });
    });
  }

  function alignHeaderFilterPopover(details) {
    if (!details?.open) return;
    requestAnimationFrame(() => {
      const popover = details.querySelector(".filter-popover");
      if (!popover) return;
      popover.style.transform = "";
      const bounds = refs.tableScroll.getBoundingClientRect();
      const rectangle = popover.getBoundingClientRect();
      let shift = 0;
      if (rectangle.left < bounds.left + 4) shift += bounds.left + 4 - rectangle.left;
      if (rectangle.right + shift > bounds.right - 4) shift -= rectangle.right + shift - bounds.right + 4;
      popover.style.transform = shift ? `translateX(${shift}px)` : "";
    });
  }

  function alignOpenHeaderFilterPopovers() {
    const bounds = refs.tableScroll.getBoundingClientRect();
    document.querySelectorAll(".header-filter-menu details[open]").forEach((details) => {
      const header = details.closest("th");
      const rectangle = header?.getBoundingClientRect();
      if (!rectangle || rectangle.right <= bounds.left || rectangle.left >= bounds.right) {
        details.open = false;
        return;
      }
      alignHeaderFilterPopover(details);
    });
  }

  function activateHeaderFilterPopover(details) {
    if (!details?.open) return;
    closeHeaderFilterPopovers({ except: details });
    alignHeaderFilterPopover(details);
  }

  function closeHeaderFilterPopovers({ except = null, restoreFocus = false } = {}) {
    const openDetails = [...document.querySelectorAll(".header-filter-menu details[open]")]
      .filter((details) => details !== except);
    if (!openDetails.length) return false;
    const focusedDetails = openDetails.find((details) => details.contains(document.activeElement));
    const focusTarget = restoreFocus
      ? (focusedDetails || openDetails[0]).querySelector("summary")
      : null;
    openDetails.forEach((details) => { details.open = false; });
    focusTarget?.focus();
    return true;
  }

  function focusRow(id) {
    state.focusedId = id;
    renderChart();
    renderTable();
    requestAnimationFrame(() => {
      refs.tableBody.querySelector(`tr[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  function focusRpReferenceRow(id = "") {
    const selector = id ? `.rp-reference-row[data-reference-id="${CSS.escape(id)}"]` : ".rp-reference-row";
    refs.tableBody.querySelector(selector)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function plainAuditStatus(value) {
    const raw = String(value || "").trim();
    const normalized = raw.toLowerCase();
    if (!normalized) return "Source record";
    if (normalized.startsWith("high confidence")) return "High-confidence title match";
    if (normalized.startsWith("medium confidence")) return "Medium-confidence title match";
    const labels = {
      "no compensation observation": "No usable pay record",
      no_expected_compensation_record: "No expected pay record",
      part_vii_discrepancy: "Part VII amount differs from Schedule J",
      salary_discrepancy_or_unverifiable: "Salary differs from the source or could not be confirmed",
      schedule_j_base_omitted_or_mismatched: "Schedule J base pay is missing or inconsistent",
      verified: "Verified",
      verified_official_current_form990_pdf: "Verified current official Form 990",
      verified_official_form990_pdf: "Verified official Form 990",
      verified_rendered_form990: "Verified Form 990",
      verified_rendered_form990ez: "Verified Form 990-EZ",
      verified_source_native_scanned_form990: "Verified scanned Form 990",
      verified_with_structural_flag: "Verified; organization type flagged",
      wrong_or_incomplete_source: "Source is incomplete or did not match",
      "post-freeze archived-source verification": "Verified from saved job posting",
      "verified source-native form 990 · sensitivity-only peer review": "Verified Form 990; broader peer case",
    };
    return labels[normalized] || humanizeCategory(raw);
  }

  function plainAnalysisStatus(value) {
    const normalized = String(value || "").trim().toLowerCase();
    const labels = {
      primary: "Included in the recommended peer group",
      primary_with_structure_flag: "Included; organization type flagged for review",
      primary_older_clean: "Included; older but usable record",
      primary_current_filing: "Included; current filing",
      primary_living_review: "Included after the latest review",
      "selected; no clean observation": "Selected peer, but no clean pay record",
      excluded_transition: "Excluded because of a leadership transition",
      excluded_partial_year: "Excluded because it covers only part of a year",
      excluded_measurement: "Excluded because the pay measure is not comparable",
      excluded_part_time: "Excluded because the role is part-time",
      structural_sensitivity: "Broader case because the organization type differs",
      sensitivity_only: "Broader comparison case",
      sensitivity_hours_review: "Sensitivity only; full-time role hours unresolved",
      included: "Included",
      no: "Not included",
    };
    return labels[normalized] || (normalized ? humanizeCategory(normalized) : "Outside the recommended peer group");
  }

  function openSourceDialog(row) {
    row = { ...row, ...DATA.compensationSourceUpdates?.[row.id] };
    $("#dialog-source-type").textContent = `${row.sourceType} · ${plainAuditStatus(row.auditStatus)}`;
    $("#dialog-title").textContent = row.organization;
    $("#dialog-measure-label").textContent = measureLabel(row);
    $("#dialog-value").textContent = money(salary(row));
    const evidence = String(row.evidenceText || "");
    // These descriptions combine source facts with review notes. Omit whole
    // profile-specific sentences while preserving the remaining source wording.
    $("#dialog-evidence").textContent = omitProfileProse(evidence)
      ? evidence.split(/(?<=[.!?])\s+/).filter((sentence) => !omitProfileProse(sentence)).join(" ")
        + " [Organization-specific comparison note omitted.]"
      : evidence;
    const meta = $("#dialog-meta");
    meta.replaceChildren();
    [
      ["Person / role", [roleHolder(row), row.rawTitle || row.title].filter(Boolean).join(" · ") || "Not reported"],
      ["Pay year", row.compensationYear || "Not reported"],
      ...(row.expansionReview && row.evidenceStream === "incumbents" ? [
        ["Employment coverage", "Reported calendar-year compensation; a complete employment year is not independently established."],
        ["Reported weekly hours", `${row.averageHoursPerWeek ?? "Not reported"} at filing organization · ${row.averageHoursRelatedOrgs ?? "Not reported"} at related organizations`],
        ["Contractual FTE", row.expansionReview.contractualFte ?? "Not established; reported hours alone do not establish FTE."],
        ["Pay standardization", "Reported pay, without annualizing a partial year or rescaling to a 40-hour week."],
      ] : []),
      ["Dollar basis shown", state.inflationAdjusted ? `${DATA.priceBasis} · inflation adjustment ${Number(row.cpiFactor || 1).toFixed(4)}×` : "Original reported dollars · no inflation adjustment"],
      ["Inflation reference period", row.cpiPeriod || "Not reported"],
      ["Peer group", row.tier || "Not classified"],
      ["Area", row.topic || "Not classified"],
      ["Source location / work arrangement", [row.sourceLocationDescription, row.remoteStatus].filter(Boolean).join(" · ") || "Not reported"],
      ["CEO hiring geography", `${row.ceoHiringMarket || "Location not reported"} · ${humanizeCategory(row.ceoHiringMarketBasis || "unknown")}`],
      ["Organization footprint", humanizeCategory(row.operatingFootprint || "unknown")],
      ...(row.eligibilityReview ? [["Role eligibility review", row.eligibilityReview]] : []),
      ["Effective Altruism", eaAffinityLabel(row.eaAffinity)],
      ["Organization type", row.structure || "Not classified"],
      ...(row.sourceMissionOperatingModel ? [["Mission / operating model (source wording)", row.sourceMissionOperatingModel]] : []),
      ...(row.sourceReportingRelationship ? [["Reporting line (source wording)", row.sourceReportingRelationship]] : []),
      ["Organization size", `${compactMoney(row.expenses)} expenses · ${row.staff ?? "—"} staff${row.staffFte ? ` (${row.staffFte} full-time equivalents)` : ""}`],
      ...(row.expansionReview && row.evidenceStream === "incumbents" ? [
        ["Organization financial period", `${row.expansionReview.taxPeriodBegin || "Not reported"} to ${row.expansionReview.taxPeriodEnd || "Not reported"}`],
        ["Employee-count basis", row.expansionReview.staffDefinition],
      ] : []),
      ...(row.filingStaff != null ? [["Employees reported on Form 990", `${row.filingStaff} on Part I, line 5 (${row.staffYear || row.compensationYear})`]] : []),
      ...(row.currentFilingStaff != null ? [["Employees in latest Form 990", `${row.currentFilingStaff} on Part I, line 5 (${row.compensationYear})`]] : []),
      ["Website listed in filing", row.homepageUrl || "Not available in the saved source"],
      ["Saved source file", row.localPath || "No saved original"],
      ...(row.evidenceUpdate ? [["Source review status", plainAuditStatus(row.evidenceUpdate.status)]] : []),
    ].forEach(([term, description]) => {
      const dt = document.createElement("dt"); dt.textContent = term;
      const dd = document.createElement("dd"); dd.textContent = description;
      meta.append(dt, dd);
    });
    renderCategoryProvenance(row);
    const cached = $("#dialog-cached");
    cached.hidden = !row.cachedSource; cached.href = row.cachedSource || "#";
    const external = $("#dialog-external");
    external.hidden = !row.sourceUrl; external.href = row.sourceUrl || "#";
    const secondaryCached = $("#dialog-secondary-cached");
    secondaryCached.hidden = !row.secondaryCachedSource; secondaryCached.href = row.secondaryCachedSource || "#";
    secondaryCached.textContent = row.secondaryCachedLabel ? `Open ${row.secondaryCachedLabel}` : "Open saved staff source";
    const secondaryExternal = $("#dialog-secondary-external");
    secondaryExternal.hidden = !row.secondarySourceUrl; secondaryExternal.href = row.secondarySourceUrl || "#";
    secondaryExternal.textContent = row.secondarySourceLabel ? `Open ${row.secondarySourceLabel} ↗` : "Open additional source ↗";
    refs.dialog.showModal();
  }

  function openOperatingMetadataDialog(row, field) {
    const metadata = row.operatingMetadata || {};
    const remote = field === "remote";
    const label = remote ? "Work model" : "Fiscal sponsor";
    const value = remote
      ? row.remoteCategory || "Unknown"
      : categoryDisplayLabel("fiscalSponsorCategory", row.fiscalSponsorCategory || "Unknown");
    const evidence = remote ? metadata.remoteEvidence : metadata.fiscalSponsorEvidence;
    const sourceUrl = remote ? metadata.remoteSourceUrl : metadata.fiscalSponsorSourceUrl;
    const localPath = remote ? metadata.remoteLocalPath : metadata.fiscalSponsorLocalPath;
    $("#dialog-source-type").textContent = `Organization metadata · ${humanizeCategory(metadata.confidence || "Unspecified")} confidence`;
    $("#dialog-title").textContent = row.organization;
    $("#dialog-measure-label").textContent = label;
    $("#dialog-value").textContent = value;
    $("#dialog-evidence").textContent = evidence || `No organization-wide ${label.toLowerCase()} classification could be established.`;
    const meta = $("#dialog-meta");
    meta.replaceChildren();
    [
      ["Classification", value],
      ...(remote ? [
        ["Evidence basis", humanizeCategory(metadata.workModelBasis || "unknown")],
        ["Detailed work model", humanizeCategory(row.workModelDetail || "unknown")],
        ...(row.workModelGuess && row.workModelGuess !== "unknown" ? [["Best guess", `${humanizeCategory(row.workModelGuess)} · ${row.workModelGuessConfidence} confidence`]] : []),
        ...(row.workModelPlausible?.length ? [["Plausible arrangements", row.workModelPlausible.map(humanizeCategory).join(" / ")]] : []),
        ["CEO hiring geography", `${row.ceoHiringMarket || "Location not reported"} · ${humanizeCategory(row.ceoHiringMarketBasis || "unknown")}`],
        ["Organization footprint", humanizeCategory(row.operatingFootprint || "unknown")],
        ["Historical evidence", metadata.historicalNotes || "No dated historic policy established"],
      ] : []),
      ["Reviewed", metadata.retrievedAt || "Not reported"],
      ["Confidence", humanizeCategory(metadata.confidence || "Unspecified")],
      ["Review note", metadata.caveats || "None recorded"],
      ["Local audit copy", localPath || "No local source was available"],
    ].forEach(([term, description]) => {
      const dt = document.createElement("dt"); dt.textContent = term;
      const dd = document.createElement("dd"); dd.textContent = description;
      meta.append(dt, dd);
    });
    if (remote) (metadata.reviewEvidence || []).forEach((item) => {
      const dt = document.createElement("dt"); dt.textContent = `${item.role || "Source"} · ${item.published_date || item.date || "Date unknown"}`;
      const dd = document.createElement("dd");
      const quote = document.createElement("p"); quote.textContent = item.excerpt || "No work-arrangement statement found.";
      const link = document.createElement("a"); link.href = item.archive_url || item.url; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = "Review cited source ↗";
      dd.append(quote, link);
      if (item.cachedSource) {
        const saved = document.createElement("a"); saved.href = item.cachedSource;
        saved.target = "_blank"; saved.rel = "noopener noreferrer"; saved.textContent = "Saved review copy ↗";
        dd.append(document.createTextNode(" · "), saved);
      }
      meta.append(dt, dd);
    });
    const details = $("#dialog-category-provenance");
    details.hidden = true; details.open = false;
    const cached = $("#dialog-cached");
    const publishedLocalPath = localPath && localPath.startsWith("evidence/") ? localPath : "";
    cached.hidden = !publishedLocalPath; cached.href = publishedLocalPath || "#";
    const external = $("#dialog-external");
    external.hidden = !sourceUrl; external.href = sourceUrl || "#";
    $("#dialog-secondary-cached").hidden = true;
    $("#dialog-secondary-external").hidden = true;
    refs.dialog.showModal();
  }

  function renderCategoryProvenance(row) {
    const details = $("#dialog-category-provenance");
    const provenance = row.categoryProvenance;
    details.hidden = !provenance;
    details.open = false;
    if (!provenance) return;

    let omittedComparisonNote = false;
    /** @param {string | undefined} text */
    const reviewText = (text) => {
      // Preserve source prose verbatim; organization-specific comparisons belong
      // to their explicit profile, not a rewritten generic evidence statement.
      if (omitProfileProse(text)) {
        omittedComparisonNote = true;
        return "";
      }
      return text || "";
    };
    const caveats = reviewText(provenance.caveats);
    const expansion = provenance.provenanceType === "independent_expansion_review";
    $("#dialog-provenance-confidence").textContent = expansion ? provenance.confidence
      : `${humanizeCategory(provenance.confidence || "Unspecified")} confidence in this classification`;
    $("#dialog-provenance-intro").textContent = expansion
      ? "Organization categories reuse reviewed employer profiles where available. Role scope is assessed separately from disclosed pay."
      : [
      "These categories were assigned without using pay.",
      caveats ? `Important note: ${caveats}` : "",
    ].filter(Boolean).join(" ");

    const records = $("#dialog-provenance-records");
    records.replaceChildren();
    const categories = expansion ? [
      ["Role classification", row.titleGroup, row.positionTaxonomy.classificationRule, row.positionTaxonomy.methodologyPath],
      ["Source verification", row.sourceType, row.expansionReview.verification, row.sourceUrl],
    ] : [
      ["Peer group", [provenance.tier.value, provenance.tier.label].filter(Boolean).join(" · "), provenance.tier.rationale, provenance.tier.citation],
      ["Effective Altruism", provenance.ea.value || "Not classified", provenance.ea.rationale, provenance.ea.citation],
      ["Organization type", [provenance.structure.expected && `Expected type: ${provenance.structure.expected}`, provenance.structure.observationFlag && `Record flag: ${provenance.structure.observationFlag}`].filter(Boolean).join(" · ") || "Not classified", provenance.structure.rationale, provenance.structure.citation],
      ["Area", [provenance.topic.value, reviewText(provenance.topic.sourceDescription)].filter(Boolean).join(" · ") || "Not classified", provenance.topic.rationale, provenance.topic.citation],
      ["Title", provenance.title.analysisGroup || "Not classified", provenance.title.rationale, provenance.title.citation],
    ];
    const observation = row.observationCategoryProvenance;
    if (observation) {
      const differences = [];
      if (observation.tier.value !== provenance.tier.value) differences.push(`original peer group ${provenance.tier.value || "not classified"} → filed-record peer group ${observation.tier.value || "not classified"}`);
      if (observation.topic.value !== provenance.topic.value) differences.push("the mission area used for the filed record differs from the original peer-selection label");
      categories.push([
        "Review of the filed record",
        [observation.tier.value && `Tier ${observation.tier.value}`, observation.tier.label, observation.structure.observationFlag && `Flag: ${observation.structure.observationFlag}`].filter(Boolean).join(" · "),
        [reviewText(observation.tier.rationale), reviewText(observation.structure.rationale), differences.length ? `Recorded difference: ${differences.join("; ")}.` : "The peer group and mission area agree between the selection and filing reviews."].filter(Boolean).join(" "),
        [observation.tier.citation, observation.structure.citation].filter(Boolean).join(" | "),
      ]);
    }
    const historical = row.historicalCategoryProvenance;
    if (historical) {
      const historicalValues = [
        `EA ${historical.ea.value || "not classified"}`,
        `organization type ${historical.structure.expected || "not classified"}`,
        `mission area ${historical.topic.value || "not classified"}`,
      ].join(" · ");
      categories.push([
        "Earlier category record",
        historicalValues,
        "The earlier record left these job-posting fields unclassified unless an exact pre-pay match existed. The categories shown above were added in a later source review; the original record was not changed.",
        [historical.ea.citation, historical.structure.citation, historical.topic.citation].filter(Boolean).join(" | "),
      ]);
    }
    categories.forEach(([label, value, rationale, citation]) => {
      const section = document.createElement("section");
      const heading = document.createElement("h3");
      const headingLabel = document.createElement("span"); headingLabel.textContent = label;
      const headingValue = document.createElement("strong"); headingValue.textContent = value;
      heading.append(headingLabel, headingValue);
      const visibleRationale = reviewText(rationale);
      const description = document.createElement("p");
      description.textContent = visibleRationale || (rationale ? "" : "No additional explanation is available.");
      description.hidden = !description.textContent;
      const citations = document.createElement("div"); citations.className = "provenance-citations";
      appendCitationLinks(citations, citation);
      section.append(heading, description, citations);
      records.append(section);
    });
    if (omittedComparisonNote) $("#dialog-provenance-intro").textContent += " Organization-specific comparison notes are omitted here; the original review documents remain linked below.";

    const links = $("#dialog-provenance-links");
    links.replaceChildren();
    const provenanceLinks = expansion ? [
      ["Compensation integration audit", DATA.categoryExplainers.compensationExpansionAuditPath],
    ] : [
      ["Category definitions", DATA.categoryExplainers.dictionaryPath],
      ["Reasons for each row (CSV)", DATA.categoryExplainers.rationalesPath],
      ["How categories were assigned", DATA.categoryExplainers.methodologyPath],
      ["Data-quality report", DATA.categoryExplainers.validationPath],
    ];
    if (row.categoryEnrichment) provenanceLinks.push(
      ["Job-posting category data", DATA.categoryExplainers.jobAdEnrichmentPath],
      ["How job-posting categories were assigned", DATA.categoryExplainers.jobAdEnrichmentMethodologyPath],
    );
    if (row.evidenceUpdate) provenanceLinks.push(
      ["Job-posting source update", DATA.categoryExplainers.jobAdEvidenceUpdatesPath],
    );
    if (row.categoryProvenance?.sourceWave === "authorized_job_board_addition") provenanceLinks.push(
      ["GoodStructures posting integration", DATA.categoryExplainers.goodStructuresJobAdIntegrationPath],
    );
    if (row.goodStructuresReview) provenanceLinks.push(
      ["Reviewed position posting", DATA.categoryExplainers.goodStructuresPositionJobAdReviewPath],
      ["Position-posting method", DATA.categoryExplainers.goodStructuresPositionJobAdIntegrationPath],
    );
    if (row.positionTaxonomy) provenanceLinks.push(
      ["Standardized position list", DATA.categoryExplainers.positionCatalogPath],
      ["How positions were grouped", DATA.categoryExplainers.positionMethodologyPath],
      ["Position-level records", DATA.categoryExplainers.positionObservationsPath],
      ["Position classification rules", DATA.categoryExplainers.positionTaxonomyPath],
    );
    provenanceLinks.forEach(([label, href]) => {
      const anchor = document.createElement("a"); anchor.href = href; anchor.target = "_blank"; anchor.textContent = `${label} ↗`;
      links.append(anchor);
    });
  }

  function appendCitationLinks(container, citation) {
    if (!citation) {
      container.textContent = "No row-specific source citation is available.";
      return;
    }
    citation.split(" | ").forEach((item, index) => {
      if (index) container.append(document.createTextNode(" · "));
      const separator = item.indexOf("#");
      const path = separator >= 0 ? item.slice(0, separator) : item;
      const locator = separator >= 0 ? item.slice(separator + 1) : "";
      if (path.startsWith("benchmark/") || path.startsWith("evidence/")) {
        const anchor = document.createElement("a");
        anchor.href = path; anchor.target = "_blank";
        anchor.textContent = `${path.split("/").pop()}${locator ? ` · ${locator.replaceAll(";", " · ")}` : ""}`;
        container.append(anchor);
      } else if (/^https?:\/\//i.test(path)) {
        const anchor = document.createElement("a");
        anchor.href = path; anchor.target = "_blank"; anchor.rel = "noopener noreferrer";
        anchor.textContent = new URL(path).hostname;
        container.append(anchor);
      } else container.append(document.createTextNode(item));
    });
  }

  function measureLabel(row = null) {
    const basis = state.inflationAdjusted ? "July 2026 USD" : "original reported USD";
    if (row && rowStream(row) === "jobAds") return `Job-posting midpoint, ${basis}`;
    if (row) {
      const rowMeasure = rowStream(row) === "jobAds" ? "base" : state.measure;
      return {
        base: `Base pay (Schedule J), ${basis}`,
        cash: `Reported cash pay (Part VII), ${basis}`,
        total: `Total reported pay, ${basis}`,
      }[rowMeasure];
    }
    if (state.stream === "combined") return `Comparable pay estimate, ${basis}`;
    if (state.stream === "jobAds") return `Job-posting midpoint, ${basis}`;
    return {
      base: `Base pay (Schedule J), ${basis}`,
      cash: `Reported cash pay (Part VII), ${basis}`,
      total: `Total reported pay, ${basis}`,
    }[state.measure];
  }

  // Pay-source weighting needs two sources: the CEO benchmark, or a position with job ads.
  function paySourceWeightingAvailable() { return isCeoPosition() || positionJobAds().length > 0; }

  function renderWeightControls() {
    if (!isCeoPosition()) state.weightings.delete("comparability");
    if (!paySourceWeightingAvailable()) state.weightings.delete("sourceType");
    refs.weightingComponents.forEach((input) => {
      input.checked = state.weightings.has(input.value);
      if (input.value === "comparability") input.disabled = !isCeoPosition();
      else if (input.value === "sourceType") input.disabled = !paySourceWeightingAvailable();
      else if (input.value === "streamBalanced") input.disabled = state.stream !== "combined" || !isCeoPosition();
      else input.disabled = false;
      const label = input.closest("label");
      if (label && (input.value === "comparability" || input.value === "sourceType")) {
        label.title = input.disabled
          ? (input.value === "comparability"
            ? "Unavailable: automatic weighting currently covers the CEO benchmark only."
            : "Unavailable when this position has only Form 990 records.")
          : "";
      }
    });
    const continuous = ["size", "staff", "recency"];
    refs.sizeControls.hidden = !continuous.some((key) => state.weightings.has(key));
    refs.expenseTargetField.hidden = !state.weightings.has("size");
    refs.staffTargetField.hidden = !state.weightings.has("staff");
    refs.recencyField.hidden = !state.weightings.has("recency");
    const components = [...state.weightings].filter((key) => key !== "streamBalanced").map((key) => WEIGHT_LABELS[key]);
    const balanced = state.weightings.has("streamBalanced") && state.stream === "combined";
    let baseDescription = components.length
      ? state.weightings.has("comparability")
        ? `Automatic weights compare Form 990 organizations with ${RP_MODE ? "RP" : "the illustrative $10M / 50-person reference"} by expenses and staff (target effective sample size ${state.autoTargetEss}); job postings use reviewed research-cohort non-pay similarity scores. Salary is not used.`
        : `Weights combine ${components.join(" × ")}. Records missing a selected size, staff, or year value receive a reduced weight.`
      : (isCeoPosition()
        ? "No weighting options selected: every included record counts equally."
        : "No weighting options selected: each selected organization has equal total influence.");
    if (!isCeoPosition()) {
      if (components.length) baseDescription += " Each organization starts with equal total influence; selected multipliers and custom row adjustments then change that influence.";
      baseDescription += " Automatic CEO weighting has not yet been extended to this position.";
    }
    refs.weightingDescription.textContent = balanced
      ? `${baseDescription} Form 990 records and job postings then receive equal total influence.`
      : baseDescription;
    const discrete = DISCRETE_WEIGHT_KEYS.filter((key) => state.weightings.has(key));
    refs.discreteWeightEditors.hidden = !discrete.length;
    refs.discreteWeightEditors.replaceChildren();
    discrete.forEach((key) => {
      const weights = ensureDiscreteWeights(key);
      const details = document.createElement("details");
      details.open = discrete.length === 1;
      const summary = document.createElement("summary"); summary.textContent = `${WEIGHT_LABELS[key]} category weights`;
      const note = document.createElement("p"); note.className = "discrete-weight-note";
      const componentNote = key === "titleGroup" && !isCeoPosition()
        ? "Title categories organize job titles within this position while keeping the wording from each source. They begin at a neutral 1.00."
        : DISCRETE_WEIGHT_NOTES[key];
      note.textContent = `${componentNote} Suggested weights use reviewed non-pay categories and are editable: 1.00 is the reference and 0 removes a category from the results.`;
      const grid = document.createElement("div"); grid.className = "discrete-weight-grid";
      Object.keys(weights).sort((a, b) => a.localeCompare(b)).forEach((category) => {
        const label = document.createElement("span"); label.className = "discrete-weight-category";
        const labelText = document.createElement("span");
        const categoryLabel = categoryDisplayLabel(key, category);
        labelText.textContent = categoryLabel; labelText.title = categoryLabel;
        const help = document.createElement("button");
        help.type = "button"; help.className = "info-tooltip"; help.textContent = "?";
        help.dataset.tooltip = discreteWeightExplanation(key, category);
        help.setAttribute("aria-label", `About ${WEIGHT_LABELS[key]} category ${categoryLabel}`);
        label.append(labelText, help);
        const input = document.createElement("input");
        input.type = "number"; input.min = "0"; input.max = "10"; input.step = "0.05"; input.value = weights[category];
        input.setAttribute("aria-label", `${WEIGHT_LABELS[key]} multiplier for ${categoryLabel}`);
        input.addEventListener("change", () => {
          weights[category] = clamp(Number(input.value) || 0, 0, 10);
          input.value = weights[category];
          renderAll();
        });
        grid.append(label, input);
      });
      details.append(summary, note, grid); refs.discreteWeightEditors.append(details);
      initializeHelpTooltips(details);
    });
  }

  function componentResponse(key, value, autoCalibration = null) {
    if (key === "comparability") {
      if (!autoCalibration) return 0;
      if (autoCalibration.status === "posting_match_score") {
        return clamp(
          (value / autoCalibration.scoreMean) * autoCalibration.normalizationMultiplier,
          0.5, 1.5,
        );
      }
      return autoCalibration.status === "adaptive_kernel"
        ? Math.exp(-0.5 * (value / autoCalibration.bandwidth) ** 2)
        : 1;
    }
    if (key === "size") return Math.exp(-0.5 * (Math.log(value / state.targetExpense) / state.expenseBandwidth) ** 2);
    if (key === "staff") return Math.exp(-0.5 * (Math.log(value / state.targetStaff) / state.staffBandwidth) ** 2);
    const latestYear = Math.max(...rows().map((row) => row.compensationYear || 0));
    return 0.5 ** (Math.max(0, latestYear - value) / state.recencyHalfLife);
  }

  function renderWeightProfiles() {
    const keys = ["comparability", "size", "staff", "recency"].filter((key) => state.weightings.has(key));
    refs.comparabilityProfileField.hidden = !state.weightings.has("comparability");
    refs.autoTargetEssField.hidden = !state.weightings.has("comparability") || state.stream === "jobAds";
    refs.rpScaleReference.hidden = !RP_MODE || !keys.some((key) => key === "size" || key === "staff");
    refs.weightProfileSlots.forEach((slot) => slot.replaceChildren());
    keys.forEach((key) => {
      let values;
      let format;
      let logarithmic = false;
      let parameter;
      let axisTitle;
      let autoCalibration = null;
      if (key === "comparability") {
        const candidates = rows().filter((row) => (
          passesFilters(row) && salary(row) != null && rowInclusion(row).get(row.id)
          && plotEligibility(row).eligible
        ));
        const calibrations = autoWeightCalibrations(candidates);
        const filingCalibration = calibrations.get("incumbents");
        const postingCalibration = calibrations.get("jobAds");
        autoCalibration = state.stream === "jobAds" ? postingCalibration : filingCalibration || postingCalibration;
        if (!autoCalibration) return;
        if (autoCalibration.status === "posting_match_score") {
          refs.autoTargetEssField.hidden = true;
          values = [...autoCalibration.scores.values()];
          format = (value) => value.toFixed(0);
          parameter = `Job postings · average similarity score ${autoCalibration.scoreMean.toFixed(1)} · effective sample size ${autoCalibration.ess.toFixed(1)} · largest weight ${autoCalibration.maximum.toFixed(2)}`;
          axisTitle = "Reviewed similarity score (0–100)";
        } else {
          values = [0, ...autoCalibration.distances.values()];
          format = (value) => value.toFixed(1);
          parameter = autoCalibration.status === "adaptive_kernel"
            ? `Form 990 records · target effective sample size ${state.autoTargetEss} · achieved ${autoCalibration.ess.toFixed(1)} · largest weight ${autoCalibration.maximum.toFixed(2)}`
            : `Form 990 records · equal weights because the group is small or lacks enough organization-size information`;
          if (postingCalibration) {
            parameter += `; job postings · effective sample size ${postingCalibration.ess.toFixed(1)} · largest weight ${postingCalibration.maximum.toFixed(2)}`;
          }
          axisTitle = profileCopy("Difference in organization size from RP (log scale)", "Difference from illustrative reference size (log scale)");
        }
      } else if (key === "size") {
        values = rows().map((row) => row.expenses).filter((value) => value > 0); format = compactMoney; logarithmic = true;
        parameter = `Reference ${compactMoney(state.targetExpense)} · matching range ${state.expenseBandwidth.toFixed(2)}`;
        axisTitle = "Annual expenses (USD)";
      } else if (key === "staff") {
        values = rows().map((row) => row.staff).filter((value) => value > 0); format = (value) => Math.round(value).toLocaleString(); logarithmic = true;
        parameter = `Reference ${state.targetStaff.toLocaleString()} · matching range ${state.staffBandwidth.toFixed(2)}`;
        axisTitle = "Staff count";
      } else {
        values = rows().map((row) => row.compensationYear).filter((value) => value > 0); format = (value) => value.toFixed(0);
        parameter = `${state.recencyHalfLife.toFixed(1)}-year half-life`;
        axisTitle = "Pay year";
      }
      if (!values.length) return;
      const postingProfile = key === "comparability" && autoCalibration?.status === "posting_match_score";
      let target = key === "comparability" ? (postingProfile ? null : 0) : key === "size" ? state.targetExpense : key === "staff" ? state.targetStaff : null;
      const rpReference = !RP_MODE ? null : key === "comparability" ? (postingProfile ? null : 0) : key === "size" ? WEIGHT_TARGET.expenses : key === "staff" ? WEIGHT_TARGET.staff : null;
      const domainValues = [...values, target, rpReference].filter((value) => value != null && Number.isFinite(value));
      const rawMin = Math.min(...domainValues); const rawMax = Math.max(...domainValues);
      if (key === "recency") target = rawMax;
      const domainMin = logarithmic ? Math.log(rawMin) : rawMin;
      const domainMax = logarithmic ? Math.log(rawMax) : rawMax;
      const domainSpan = Math.max(domainMax - domainMin, 1);
      const width = 220; const height = 148; const margin = { top: 17, right: 8, bottom: 38, left: 43 };
      const innerWidth = width - margin.left - margin.right; const innerHeight = height - margin.top - margin.bottom;
      const samples = Array.from({ length: 81 }, (_, index) => {
        const transformed = domainMin + (index / 80) * domainSpan;
        const value = logarithmic ? Math.exp(transformed) : transformed;
        return { value, weight: componentResponse(key, value, autoCalibration), x: margin.left + (index / 80) * innerWidth };
      });
      const maxWeight = Math.max(1, ...samples.map((sample) => sample.weight)) * 1.08;
      const y = (weight) => margin.top + innerHeight - (weight / maxWeight) * innerHeight;
      const figure = document.createElement("div"); figure.className = "weight-profile-figure";
      const heading = document.createElement("div"); heading.className = "weight-profile-heading";
      const title = document.createElement("strong"); title.textContent = WEIGHT_LABELS[key];
      heading.append(title);
      if (key === "comparability") {
        const help = document.createElement("button");
        help.type = "button"; help.className = "info-tooltip"; help.textContent = "?";
        help.dataset.tooltip = AUTO_WEIGHT_TOOLTIP;
        help.setAttribute("aria-label", "About auto-weights");
        heading.append(help);
      }
      const description = document.createElement("span"); description.textContent = parameter;
      const referenceDescription = rpReference == null ? "" : key === "comparability"
        ? "; RP reference"
        : `; RP operating target ${format(rpReference)}`;
      const svg = svgElement("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": `${WEIGHT_LABELS[key]}: how the record's weight changes${referenceDescription}` });
      const xTicks = Array.from({ length: 4 }, (_, index) => {
        const ratio = index / 3;
        const transformed = domainMin + ratio * domainSpan;
        return { ratio, value: logarithmic ? Math.exp(transformed) : transformed };
      });
      const yTicks = Array.from({ length: 4 }, (_, index) => (index / 3) * maxWeight);
      yTicks.forEach((tick) => {
        const tickY = y(tick);
        svg.append(svgElement("line", { x1: margin.left, x2: width - margin.right, y1: tickY, y2: tickY, class: "weight-profile-grid-line" }));
        const label = svgElement("text", { x: margin.left - 5, y: tickY + 3, "text-anchor": "end", class: "weight-profile-label weight-profile-y-tick" });
        label.textContent = tick < 0.05 ? "0" : tick.toFixed(1); svg.append(label);
      });
      xTicks.forEach(({ ratio, value }, index) => {
        const tickX = margin.left + ratio * innerWidth;
        svg.append(svgElement("line", { x1: tickX, x2: tickX, y1: margin.top + innerHeight, y2: margin.top + innerHeight + 4, class: "weight-profile-axis" }));
        const label = svgElement("text", {
          x: tickX, y: margin.top + innerHeight + 14,
          "text-anchor": index === 0 ? "start" : index === xTicks.length - 1 ? "end" : "middle",
          class: "weight-profile-label weight-profile-x-tick",
        });
        label.textContent = format(value); svg.append(label);
      });
      svg.append(svgElement("line", { x1: margin.left, x2: width - margin.right, y1: margin.top + innerHeight, y2: margin.top + innerHeight, class: "weight-profile-axis" }));
      svg.append(svgElement("line", { x1: margin.left, x2: margin.left, y1: margin.top, y2: margin.top + innerHeight, class: "weight-profile-axis" }));
      const positionX = (value) => {
        const position = logarithmic ? Math.log(value) : value;
        return margin.left + ((position - domainMin) / domainSpan) * innerWidth;
      };
      const targetDiffersFromRp = rpReference == null || Math.abs(positionX(target) - positionX(rpReference)) > 0.5;
      if (target != null && target >= rawMin && target <= rawMax && targetDiffersFromRp) {
        const targetX = positionX(target);
        svg.append(svgElement("line", { x1: targetX, x2: targetX, y1: margin.top, y2: margin.top + innerHeight, class: "weight-profile-target" }));
      }
      if (rpReference != null && rpReference >= rawMin && rpReference <= rawMax) {
        const referenceX = positionX(rpReference);
        svg.append(svgElement("line", { x1: referenceX, x2: referenceX, y1: margin.top, y2: margin.top + innerHeight, class: "weight-profile-rp-reference" }));
        const referenceLabel = svgElement("text", {
          x: referenceX, y: margin.top - 5, "text-anchor": referenceX < margin.left + 12 ? "start" : referenceX > width - margin.right - 12 ? "end" : "middle",
          class: "weight-profile-rp-label",
        });
        referenceLabel.textContent = "RP"; svg.append(referenceLabel);
      }
      const path = samples.map((sample, index) => `${index ? "L" : "M"}${sample.x.toFixed(2)},${y(sample.weight).toFixed(2)}`).join("");
      svg.append(svgElement("path", { d: path, class: "weight-profile-curve" }));
      const xTitle = svgElement("text", { x: margin.left + innerWidth / 2, y: height - 2, "text-anchor": "middle", class: "weight-profile-axis-title" });
      xTitle.textContent = axisTitle;
      const yTitle = svgElement("text", {
        x: 10, y: margin.top + innerHeight / 2, transform: `rotate(-90 10 ${margin.top + innerHeight / 2})`,
        "text-anchor": "middle", class: "weight-profile-axis-title",
      });
      yTitle.textContent = key === "comparability"
        ? (postingProfile ? "Automatic weight" : "Similarity weight (0–1)")
        : "Weight multiplier";
      svg.append(xTitle, yTitle); figure.append(heading, description, svg); refs.weightProfileSlots.get(key).append(figure);
      initializeHelpTooltips(figure);
    });
  }

  function updatePositionControls() {
    const position = positionDefinition();
    const ceo = isCeoPosition();
    const hasJobAds = positionJobAds().length > 0;
    refs.position.value = position.key;
    refs.positionSelectedLabel.textContent = position.pageLabel;
    const description = position.description || (ceo
      ? DEFAULT_POSITION.description
      : "Pay reported for selected roles in nonprofit Form 990 filings.");
    refs.positionDescription.textContent = ceo
      ? description
      : `${description} Each selected organization has equal total influence before weighting adjustments.`;
    refs.appTitle.setAttribute("aria-label", `${position.pageLabel} salary benchmark`);
    document.title = `${position.pageLabel} Salary Benchmark · vetr.dev`;
    refs.appDescription.content = positionSearchDescriptions[/** @type {keyof typeof positionSearchDescriptions} */ (position.key)];
    refs.tablePanel.setAttribute("aria-label", ceo
      ? "Organization pay table"
      : `${position.pageLabel} pay table`);
    const tableCompensationTerm = compactCompensationMeasureLabel();
    refs.adjustedCompensationTerm.textContent = tableCompensationTerm;
    refs.reportedCompensationTerm.textContent = tableCompensationTerm;
    refs.adjustedCompensationSort.setAttribute(
      "aria-label", `Sort by July 2026 adjusted ${compensationMeasureLabel().toLowerCase()}`,
    );
    refs.reportedCompensationSort.setAttribute(
      "aria-label", `Sort by source-reported ${compensationMeasureLabel().toLowerCase()}`,
    );
    [...refs.stream.options].forEach((option) => {
      option.disabled = !ceo && !hasJobAds && option.value !== "incumbents";
    });
    refs.stream.disabled = !ceo && !hasJobAds;
    refs.streamDescription.textContent = ceo || hasJobAds
      ? ""
      : "This position currently has only pay reported in Form 990 filings.";
    refs.autoWeightNote.textContent = ceo
      ? profileCopy("Form 990s: similarity to RP's size · postings: non-pay similarity", "Form 990s: illustrative $10M / 50-person reference · postings: research-cohort similarity")
      : "Automatic CEO weighting only";
  }

  function updateHeadings() {
    updatePositionControls();
    syncModelControls();
    const isModel = state.view === "model";
    const isJobs = state.stream === "jobAds";
    const isCombined = state.stream === "combined";
    refs.measureField.hidden = isModel || isJobs || isCombined;
    refs.streamField.hidden = isModel;
    refs.dollarBasisField.hidden = isModel;
    refs.sampleField.hidden = isModel;
    refs.distributionField.hidden = isModel;
    refs.axisSettings.hidden = isModel;
    refs.chartColorField.hidden = isModel;
    refs.weightingField.hidden = isModel;
    refs.settingsPanel.classList.toggle("is-model-view", isModel);
    refs.tablePanel.classList.toggle("is-model-view", isModel);
    refs.modelSettings.hidden = !isModel;
    if (isModel) {
      refs.chartTitle.innerHTML = modelMathHtml(isCeoPosition() ? (expectationView() ? "Geometric Salary · exp(μ)" : "Predicted CEO Salary for Selected Profile") : "CEO Prediction Model Unavailable");
    } else {
      const plotted = axisDescriptor(analysisAxisKey());
      refs.chartTitle.textContent = state.view === "scatter"
        ? `${plotted.shortLabel} by ${axisDescriptor("scatterX").shortLabel}`
        : `Distribution of ${plotted.shortLabel}`;
      refs.statNUnit.textContent = isCombined || !isCeoPosition() ? "records" : "organizations";
      refs.statNeffUnit.textContent = "effective sample size";
      refs.statCenterUnit.textContent = "median";
    }
    refs.priceBasisStatus.textContent = priceBasisLabel();
    refs.scatterControls.hidden = state.view !== "scatter" || state.scatterPlotMode === "matrix";
    $("#scatter-plot-mode").value = state.scatterPlotMode;
    refs.scatterDisplaySettings.hidden = state.view !== "scatter";
    refs.modelDiagnostics.hidden = !isModel || !isCeoPosition();
    refs.binField.hidden = state.view !== "histogram";
    refs.histogramAxisSettings.hidden = state.view !== "histogram";
    refs.scatterAxisSettings.hidden = state.view !== "scatter";
    refs.chartViewTabs.forEach((tab) => {
      const selected = tab.dataset.chartView === state.view;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (tab.dataset.chartView === "model") {
        tab.setAttribute("aria-disabled", String(!isCeoPosition()));
        tab.setAttribute("aria-label", isCeoPosition()
          ? "Model"
          : "Model, unavailable because the predictive model is currently validated only for CEO pay");
        tab.title = isCeoPosition() ? "Predict salary from organization characteristics" : "The predictive model is currently validated only for CEO pay";
      }
    });
    refs.chartViewContent.setAttribute("aria-labelledby", `chart-tab-${state.view}`);
    const roleLabel = positionDefinition().pageLabel;
    refs.sampleDescription.textContent = {
      primary: `Reviewed ${roleLabel} pay records used in the main benchmark.`,
      sensitivity: "Recommended records plus broader comparisons, including unresolved CEO-hours cases.",
      clean: profileCopy("Recommended records from organization types most similar to RP.", "Recommended records from independent, board-accountable research nonprofits."),
      tierA: "Only the closest Form 990 peers and job-posting matches.",
      observed: "All records with usable pay, including broader comparisons.",
    }[state.sample];
    refs.colorDescription.textContent = {
      tier: "Peer groups run from closest to broader and broadest comparisons. Peer group affects optional weighting, not whether the source itself is valid.",
      topic: "Mission or operating category assigned during peer review.",
      eaAffinity: "Whether the organization has a documented connection to effective altruism or instead does similar work, assigned before reviewing pay.",
      sourceType: "Separates pay reported in Form 990 filings from salary ranges advertised in job postings.",
      titleGroup: isCeoPosition()
        ? "A broad category used for navigation; job titles remain exactly as written in the source."
        : "A reviewed role and seniority category; job titles remain exactly as written in the source.",
      structure: "Organization and leadership type recorded during source review.",
      remoteCategory: "Whether official sources describe the organization as fully remote/distributed, office-based/hybrid, or leave the organization-wide work model unknown.",
      fiscalSponsorCategory: "Whether official sources show that the organization itself hosts fiscally sponsored projects; this is distinct from being sponsored by another organization.",
    }[state.chartColor];
    refs.expenseBandwidthValue.value = `${state.expenseBandwidth.toFixed(2)}×`;
    refs.staffBandwidthValue.value = `${state.staffBandwidth.toFixed(2)}×`;
    refs.recencyHalfLifeValue.value = `${state.recencyHalfLife.toFixed(1)} years`;
    refs.autoTargetEssValue.value = state.autoTargetEss;
    refs.binValue.value = state.bins;
  }

  function activateChartView(view, { focus = false } = {}) {
    if (!["histogram", "scatter", "model"].includes(view)) return;
    if (view === "model" && !isCeoPosition()) return;
    state.view = view;
    state.focusedId = "";
    state.hoverQuantile = null;
    closeAxisSelector();
    hideTooltip();
    renderWeightControls();
    renderAll();
    if (focus) refs.chartViewTabs.find((tab) => tab.dataset.chartView === view)?.focus();
  }

  function chartViewKeyFromKeyboard(event) {
    const available = refs.chartViewTabs.filter((tab) => tab.getAttribute("aria-disabled") !== "true");
    const current = available.indexOf(event.currentTarget);
    if (event.key === "Home") return available[0]?.dataset.chartView || "";
    if (event.key === "End") return available.at(-1)?.dataset.chartView || "";
    if (!["ArrowLeft", "ArrowRight"].includes(event.key) || current < 0) return "";
    const direction = event.key === "ArrowRight" ? 1 : -1;
    return available[(current + direction + available.length) % available.length]?.dataset.chartView || "";
  }

  const URL_STATE_VERSION = 11;
  const SUPPORTED_URL_STATE_VERSIONS = Object.freeze([2, 3, 4, 5, 6, 7, 8, 9, 10, URL_STATE_VERSION]);
  const URL_WEIGHT_CODES = Object.freeze({
    comparability: "c", size: "e", staff: "s", recency: "r", tier: "t", eaAffinity: "a",
    sourceType: "v", topic: "o", titleGroup: "j", structure: "u", streamBalanced: "b",
    remoteCategory: "w", fiscalSponsorCategory: "f",
  });
  const URL_FILTER_CODES = Object.freeze({
    title: "h", sourceType: "v", tier: "t", topic: "o", location: "l",
    eaAffinity: "a", structure: "u", remoteCategory: "w", fiscalSponsorCategory: "c",
  });
  const URL_STREAM_CODES = Object.freeze({ incumbents: "i", jobAds: "j", combined: "a" });
  const URL_MEASURE_CODES = Object.freeze({ base: "b", cash: "c", total: "t" });
  const URL_SAMPLE_CODES = Object.freeze({ primary: "p", sensitivity: "s", clean: "c", tierA: "a", observed: "o" });
  const URL_FIT_CODES = Object.freeze({ empirical: "e", lognormal: "l", gamma: "g" });
  const URL_QUANTILE_CODES = Object.freeze({ quintiles: "q", deciles: "d", percentiles: "p", custom: "c" });
  const URL_VARIABLE_CODES = Object.freeze({
    salary: "s", expenses: "e", revenue: "r", staff: "f", comparabilityScore: "m",
    compensationYear: "y", highestPaidOtherEmployee: "d",
  });
  const reverseCodes = (codes) => Object.fromEntries(Object.entries(codes).map(([key, value]) => [value, key]));
  const URL_WEIGHT_KEYS = reverseCodes(URL_WEIGHT_CODES);
  const URL_FILTER_KEYS = reverseCodes(URL_FILTER_CODES);
  const URL_STREAM_KEYS = reverseCodes(URL_STREAM_CODES);
  const URL_MEASURE_KEYS = reverseCodes(URL_MEASURE_CODES);
  const URL_SAMPLE_KEYS = reverseCodes(URL_SAMPLE_CODES);
  const URL_FIT_KEYS = reverseCodes(URL_FIT_CODES);
  const URL_QUANTILE_KEYS = reverseCodes(URL_QUANTILE_CODES);
  const URL_VARIABLE_KEYS = reverseCodes(URL_VARIABLE_CODES);
  const MODEL_PROFILE_URL_FIELDS = Object.freeze({
    expenses: "e", revenue: "r", staff: "s", highest_other_base: "h",
    focus_area: "f", ea_relationship: "a", organization_type: "o",
    title_group: "t", location_scope: "l", remote_category: "w", fiscal_sponsor_category: "c",
  });
  const MODEL_CATEGORY_KEYS = Object.freeze([
    "focus_area", "ea_relationship", "organization_type", "title_group", "location_scope",
    "remote_category", "fiscal_sponsor_category",
  ]);
  const MODEL_PROFILE_BOUNDS = Object.freeze({
    expenses: [1, Number.MAX_SAFE_INTEGER], revenue: [1, Number.MAX_SAFE_INTEGER],
    staff: [1, 1_000_000], highest_other_base: [1, Number.MAX_SAFE_INTEGER],
  });
  function encodeVariableKey(key) {
    if (URL_VARIABLE_CODES[key]) return URL_VARIABLE_CODES[key];
    if (key.startsWith("position:") && POSITION_BY_KEY.has(key.slice("position:".length))) {
      return `p:${key.slice("position:".length)}`;
    }
    throw new Error(`Unsupported analysis variable: ${key}`);
  }
  function decodeVariableKey(token) {
    if (URL_VARIABLE_KEYS[token]) return URL_VARIABLE_KEYS[token];
    if (typeof token !== "string" || !token.startsWith("p:")) return "";
    const key = token.slice(2);
    return POSITION_BY_KEY.has(key) ? `position:${key}` : "";
  }

  function modelCategoryLevels(key) {
    if (key === "ea_relationship") return PREDICTIVE_MODEL.eaLevels;
    return modelCategoryDefinition(key)?.levels || [];
  }

  function encodeModelCategory(key, value) {
    if (key === "focus_area" && value === "__mixture__") return -1;
    if (value === "__average__") return 0;
    const index = modelCategoryLevels(key).indexOf(value);
    if (index < 0) throw new Error(`Unknown predictive-model category: ${key}=${value}`);
    return index + 1;
  }

  function decodeModelCategory(key, code, fallback) {
    if (key === "focus_area" && code === -1) return "__mixture__";
    if (code === 0) return key === "ea_relationship" ? fallback : "__average__";
    const index = Number(code) - 1;
    return Number.isInteger(index) && modelCategoryLevels(key)[index] != null
      ? modelCategoryLevels(key)[index] : fallback;
  }

  function compactModelState() {
    const compact = {};
    const methodCode = { intercept: "i", linear: "l", gam: "g", gamCategorical: "c", bayesianGam: "a", bayesianExact: "e", svr: "s", gp: "p" }[state.modelMethod];
    if (methodCode) compact.m = methodCode;
    if (isBayesianMethod() && state.modelUseAdRanges) compact.d = 1;
    if (state.modelMethod !== "intercept" && !state.modelIncludeHighestOtherPay) compact.x = 0;
    if (state.modelCompatibilityLevel !== 89) compact.u = state.modelCompatibilityLevel;
    if (expectationView()) compact.target = "e";
    if (state.modelEffectUnits === "log") compact.v = "l";
    if (state.modelRobustnessIntervals) compact.ui = 1;
    if (usesModelCategories() && state.modelProfile.focus_area === "__mixture__") compact.j = state.modelFocusWeights;
    Object.entries(MODEL_PROFILE_URL_FIELDS).forEach(([key, code]) => {
      const categorical = MODEL_CATEGORY_KEYS.includes(key);
      if (state.modelMethod === "intercept" || (!usesModelCategories() && categorical)) return;
      if (key === "highest_other_base" && !state.modelIncludeHighestOtherPay) return;
      const value = state.modelProfile[key];
      if (!categorical && !Number.isFinite(value)) return;
      const reference = MODEL_PROFILE_DEFAULTS[key];
      if (value === reference) return;
      compact[code] = categorical
        ? encodeModelCategory(key, value) : value;
    });
    return compact;
  }
  const allShareRows = [...allRowsByStream.incumbents, ...allRowsByStream.jobAds];
  const shareRowCodes = new Map();
  let urlSyncReady = false;
  let urlSyncScheduled = false;
  const SCENARIO_STORAGE_KEY = RP_MODE ? "rp-salary-benchmark.scenarios.v1" : "nonprofit-salary-benchmark.scenarios.v1";
  const MAX_SCENARIOS = 4;
  let savedScenarios = [];
  let activeScenarioId = "";
  let activeResultsTab = "quantiles";
  let robustnessReport = null;
  let robustnessResultWidth = 0;
  let robustnessResizeFrame = 0;
  let chartResizeFrame = 0;
  let chartResizeKey = "";
  const HISTORY_LIMIT = 80;
  let undoHistory = [];
  let redoHistory = [];
  let currentHistoryEntry = null;
  let historyRestoring = false;
  let historyCoalesceKey = "";

  function shareRowCode(row) {
    let hash = 0x811c9dc5;
    for (const character of row.id) {
      hash ^= character.charCodeAt(0);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(36);
  }

  allShareRows.forEach((row) => {
    const code = shareRowCode(row);
    if (shareRowCodes.has(code) && shareRowCodes.get(code).id !== row.id) throw new Error(`Share-state row-code collision: ${code}`);
    shareRowCodes.set(code, row);
  });

  function encodeUrlState(payload) {
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 8192) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    }
    return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  }

  function decodeUrlState(encoded) {
    const padded = encoded.replaceAll("-", "+").replaceAll("_", "/").padEnd(Math.ceil(encoded.length / 4) * 4, "=");
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  function sharePayload() {
    if (state.view === "model") {
      const payload = { v: URL_STATE_VERSION, l: 2 };
      const modelState = compactModelState();
      if (Object.keys(modelState).length) payload.y = modelState;
      if (state.quantileGranularity !== "quintiles") payload.q = URL_QUANTILE_CODES[state.quantileGranularity];
      if (state.quantileGranularity === "custom") payload.z = state.customQuantiles;
      return payload;
    }
    const filterState = {};
    Object.entries(state.filters).forEach(([key, values]) => {
      if (values != null) filterState[URL_FILTER_CODES[key]] = [...values].map(String).sort((a, b) => a.localeCompare(b));
    });
    const discreteOverrides = {};
    Object.entries(state.discreteWeights)
      .sort(([a], [b]) => String(URL_WEIGHT_CODES[a]).localeCompare(String(URL_WEIGHT_CODES[b])))
      .forEach(([key, values]) => {
      if (!state.weightings.has(key)) return;
      const overrides = Object.fromEntries(Object.entries(values)
        .filter(([category, value]) => value !== defaultDiscreteWeight(key, category))
        .sort(([a], [b]) => a.localeCompare(b)));
      if (Object.keys(overrides).length) discreteOverrides[URL_WEIGHT_CODES[key]] = overrides;
      });
    const inclusionOverrides = rows().reduce((result, row) => {
      const current = Boolean(rowInclusion(row).get(row.id));
      if (current !== presetSelected(row)) result.push([shareRowCode(row), current ? 1 : 0]);
      return result;
    }, []);
    const customOverrides = rows().filter((row) => rowModifiedWeights(row).has(row.id))
      .map((row) => [shareRowCode(row), rowCustomWeights(row).get(row.id) ?? 1]);
    const parameters = {};
    if (state.weightings.has("size") && state.targetExpense !== WEIGHT_TARGET.expenses) parameters.e = state.targetExpense;
    if (state.weightings.has("staff") && state.targetStaff !== WEIGHT_TARGET.staff) parameters.s = state.targetStaff;
    if (state.weightings.has("size") && state.expenseBandwidth !== 0.7) parameters.b = state.expenseBandwidth;
    if (state.weightings.has("staff") && state.staffBandwidth !== 0.7) parameters.f = state.staffBandwidth;
    if (state.weightings.has("recency") && state.recencyHalfLife !== 4) parameters.r = state.recencyHalfLife;
    if (state.weightings.has("comparability") && state.autoTargetEss !== 35) parameters.a = state.autoTargetEss;
    const ranges = {};
    if (state.ranges.salary.low !== state.ranges.salary.min || state.ranges.salary.high !== state.ranges.salary.max) ranges.s = [state.ranges.salary.low, state.ranges.salary.high];
    const expenseDefault = defaultExpenseRange();
    if (state.ranges.expenses.low !== expenseDefault.low || state.ranges.expenses.high !== expenseDefault.high) ranges.e = [state.ranges.expenses.low, state.ranges.expenses.high];
    if (state.ranges.matchScore.low !== state.ranges.matchScore.min || state.ranges.matchScore.high !== state.ranges.matchScore.max) ranges.m = [state.ranges.matchScore.low, state.ranges.matchScore.high];
    const payload = { v: URL_STATE_VERSION };
    const defaultStream = defaultPositionStream();
    if (state.stream !== defaultStream) payload.e = URL_STREAM_CODES[state.stream];
    if (state.measure !== positionDefinition().defaultMeasure && state.stream === "incumbents") payload.m = URL_MEASURE_CODES[state.measure];
    if (!state.inflationAdjusted) payload.n = 1;
    if (state.sample !== "primary") payload.p = URL_SAMPLE_CODES[state.sample];
    if (state.fit !== DEFAULT_FIT) payload.g = URL_FIT_CODES[state.fit];
    const expressionCode = (expression) => [
      encodeVariableKey(expression.numerator),
      encodeVariableKey(expression.denominator),
    ];
    const quantileAxisKey = analysisAxisKey();
    const quantileMode = axisMode(quantileAxisKey);
    const quantileExpression = axisExpression(quantileAxisKey);
    if (quantileMode === "ratio") payload.a = 1;
    const nondefaultQuantileExpression = quantileExpression.numerator !== "salary"
      || (quantileMode === "ratio" && quantileExpression.denominator !== "expenses");
    if (nondefaultQuantileExpression) {
      if (state.view === "scatter") payload.k = expressionCode(quantileExpression);
      else payload.h = expressionCode(quantileExpression);
    }
    // A scatter analysis uses the rows with both axes, so its view and horizontal axis are
    // part of the analysis, and of the fingerprint that tells analyses apart.
    if (state.view === "scatter") {
      payload.l = 1;
      payload.j = expressionCode(state.scatterXAxis);
      if (state.scatterPlotMode === "matrix") payload.mx = { ...state.scatterMatrix, xMode: state.axisModes.scatterX };
      else if (state.axisModes.scatterX === "ratio") payload.u = 1;
    }
    if (state.weightings.size) payload.w = [...state.weightings]
      .map((key) => URL_WEIGHT_CODES[key]).sort((a, b) => a.localeCompare(b)).join("");
    if (Object.keys(parameters).length) payload.x = parameters;
    if (state.quantileGranularity !== "quintiles") payload.q = URL_QUANTILE_CODES[state.quantileGranularity];
    if (state.quantileGranularity === "custom") payload.z = state.customQuantiles;
    if (Object.keys(discreteOverrides).length) payload.d = discreteOverrides;
    if (Object.keys(filterState).length) payload.f = filterState;
    if (Object.keys(ranges).length) payload.r = ranges;
    if (inclusionOverrides.length) payload.i = inclusionOverrides;
    if (customOverrides.length) payload.c = customOverrides;
    return payload;
  }

  function analyticalFingerprint() {
    return state.position + "|" + encodeUrlState(sharePayload());
  }

  function resultElement(name, className = "", textContent = "") {
    const element = document.createElement(name);
    if (className) element.className = className;
    if (textContent !== "") element.textContent = textContent;
    return element;
  }

  function resultsTabKey(tab) {
    return tab.id.replace("results-tab-", "");
  }

  function activateResultsTab(key, { focus = false } = {}) {
    if (!["quantiles", "compare", "robustness", "model-details"].includes(key)) return;
    const target = refs.resultsTabs.find((tab) => resultsTabKey(tab) === key);
    if (!target || target.hidden || target.disabled) return;
    activeResultsTab = key;
    if (key !== "model-details") refs.analysisColumn.classList.remove("is-model-details-expanded");
    refs.resultsTabs.forEach((tab) => {
      const active = resultsTabKey(tab) === key;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      if (active && focus) tab.focus();
    });
    refs.resultsPanels.forEach((panel) => {
      panel.hidden = panel.id !== "results-panel-" + key;
    });
    if (key === "compare") renderScenarioComparison();
    if (key === "robustness") {
      updateRobustnessAvailability();
      if (state.view === "model") expandResultsPanelForRobustness();
    }
  }

  function resultsTabKeyFromKeyboard(event) {
    const available = refs.resultsTabs.filter((tab) => !tab.hidden && !tab.disabled);
    const current = available.indexOf(event.currentTarget);
    if (event.key === "Home") return resultsTabKey(available[0]);
    if (event.key === "End") return resultsTabKey(available.at(-1));
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return "";
    const direction = event.key === "ArrowRight" ? 1 : -1;
    return resultsTabKey(available[(current + direction + available.length) % available.length]);
  }

  function scenarioFormatKind(axisKey) {
    const descriptor = axisDescriptor(axisKey);
    if (descriptor.mode === "ratio") return "number";
    const variableKey = axisExpression(axisKey).numerator;
    return ["salary", "expenses", "revenue"].includes(variableKey) || variableKey.startsWith("position:")
      ? "money" : "number";
  }

  function scenarioFormatValue(value, kind) {
    return kind === "money" ? compactMoney(value) : compactNumber(value);
  }

  function scenarioDelta(value, baseline, kind) {
    if (!Number.isFinite(value) || !Number.isFinite(baseline)) return "";
    const difference = value - baseline;
    if (Math.abs(difference) < 1e-12) return "No change";
    const sign = difference > 0 ? "+" : "−";
    return sign + scenarioFormatValue(Math.abs(difference), kind);
  }

  function scenarioWeightLabel() {
    if (!state.weightings.size) return "Equal base weights";
    if (state.weightings.has("comparability")) {
      return state.weightings.has("streamBalanced") ? "Automatic + 50/50 sources" : "Automatic";
    }
    return [...state.weightings].map((key) => WEIGHT_LABELS[key] || humanizeCategory(key)).join(" × ");
  }

  function scenarioFilterLabel() {
    const categorical = Object.values(state.filters).filter((values) => values != null).length;
    const numeric = Object.values(state.ranges).filter((range) => (
      range && (range.low > range.min || range.high < range.max)
    )).length;
    if (!categorical && !numeric) return "None";
    return [categorical ? categorical + " column" + (categorical === 1 ? "" : "s") : "", numeric ? numeric + " range" + (numeric === 1 ? "" : "s") : ""]
      .filter(Boolean).join(" + ");
  }

  function scenarioWeightParameterLabel() {
    const values = [];
    if (state.weightings.has("comparability")) values.push("Target eff. n " + state.autoTargetEss);
    if (state.weightings.has("size")) values.push("Expenses " + compactMoney(state.targetExpense) + ", bw " + state.expenseBandwidth.toFixed(2));
    if (state.weightings.has("staff")) values.push("Staff " + compactNumber(state.targetStaff) + ", bw " + state.staffBandwidth.toFixed(2));
    if (state.weightings.has("recency")) values.push("Half-life " + state.recencyHalfLife.toFixed(1) + " years");
    return values.length ? values.join("; ") : "Defaults";
  }

  function scenarioRpSummary(items, descriptor, formatKind) {
    const references = activeRpReferences().map((row) => descriptor.value(row)).filter((value) => Number.isFinite(value) && value > 0);
    if (references.length !== 1 || !items.length) return { value: NaN, formatted: "Unavailable", percentile: NaN };
    const value = references[0];
    const model = fitModel(items);
    const empirical = weightedPercentilePosition(items, value, (item) => item.value).percentile;
    const percentile = model?.cdf ? model.cdf(value) * 100 : empirical;
    return {
      value,
      formatted: scenarioFormatValue(value, formatKind),
      percentile: Number.isFinite(percentile) ? clamp(percentile, 0, 100) : NaN,
    };
  }

  function scenarioSummary() {
    if (state.view === "model") {
      const prediction = currentModelPrediction();
      if (!prediction?.distribution.count) throw new Error("The selected model profile does not produce a prediction.");
      const values = [0.25, 0.5, 0.75].map((probability) => prediction.distribution.quantile(probability));
      const reference = RP_MODE ? Number(PREDICTIVE_MODEL.rpProfile.reference_salary) : NaN;
      const referencePercentile = prediction.distribution.cdf(reference) * 100;
      const trainingRows = activeModelTrainingRecords();
      const trainingOrganizations = new Set(trainingRows.map((row) => String(row.organization || row.id).trim().toLowerCase()));
      const method = currentModelComparisonRow()?.label || {
        intercept: "Intercept only",
        linear: "Scale linear",
        gam: "Numeric-input GAM",
      }[state.modelMethod] || `Bayesian multilevel${state.modelUseAdRanges ? " + ad ranges" : ""}`;
      return {
        axisSignature: `model|${JSON.stringify(compactModelState())}`,
        axisLabel: expectationView() ? "Geometric salary · exp(μ)" : "Predicted CEO Salary", formatKind: "money", position: "CEO",
        source: state.modelUseAdRanges && isBayesianMethod() ? "Form 990s + job-ad ranges" : "Form 990s",
        measure: "Modeled base salary", basis: "July 2026 USD", sample: "Fixed reviewed training cohort",
        distribution: method, weighting: expectationView() ? "Log-location estimation" : "Predictive model", filters: "Not applied to model training",
        peerOverrides: "0 rows", weightEdits: "0 edits", weightParameters: "Model profile inputs",
        records: trainingRows.length,
        organizations: trainingOrganizations.size,
        effectiveN: prediction.distribution.count,
        rpValue: reference, rpPercentile: referencePercentile,
        p25: values[0], p50: values[1], p75: values[2],
        formatted: {
          p25: compactMoney(values[0]), p50: compactMoney(values[1]), p75: compactMoney(values[2]),
          rpValue: compactMoney(reference),
        },
      };
    }
    const items = analysisItems();
    const axisKey = analysisAxisKey();
    const descriptor = axisDescriptor(axisKey);
    const formatKind = scenarioFormatKind(axisKey);
    const values = [0.25, 0.5, 0.75].map((probability) => distributionQuantile(items, probability));
    const expression = axisExpression(axisKey);
    const expressionVariables = [expression.numerator, axisMode(axisKey) === "ratio" ? expression.denominator : ""];
    const usesPay = expressionVariables.some((key) => key === "salary" || key.startsWith("position:"));
    const payDefinition = usesPay ? state.stream + ":" + (state.stream === "incumbents" ? state.measure : "base") : "";
    const organizationCount = new Set(items.map((item) => String(item.row.organization || item.row.id))).size;
    const sourceLabel = {
      incumbents: "Form 990s", jobAds: "Job postings", combined: "All sources",
    }[state.stream];
    const measureLabel = state.stream === "incumbents"
      ? { base: "Schedule J base", cash: "Part VII cash", total: "Total reported pay" }[state.measure]
      : state.stream === "jobAds" ? "Advertised midpoint" : "Base pay + advertised midpoint";
    const payload = sharePayload();
    const discreteEditCount = Object.values(payload.d || {}).reduce((total, values) => total + Object.keys(values).length, 0);
    const rowWeightEditCount = payload.c?.length || 0;
    const rp = scenarioRpSummary(items, descriptor, formatKind);
    const summary = {
      axisSignature: [
        state.position, axisMode(axisKey), expression.numerator,
        axisMode(axisKey) === "ratio" ? expression.denominator : "", payDefinition,
        state.inflationAdjusted ? "adjusted" : "nominal",
      ].join("|"),
      axisLabel: descriptor.shortLabel,
      formatKind,
      position: positionDefinition().label,
      source: sourceLabel,
      measure: measureLabel,
      basis: state.inflationAdjusted ? "July 2026 USD" : "Original USD",
      sample: {
        primary: "Recommended peers", sensitivity: "Recommended + broader",
        clean: "Similar organization types", tierA: "Closest peers only", observed: "All usable salaries",
      }[state.sample],
      distribution: { empirical: "Empirical", lognormal: "Lognormal", gamma: "Gamma" }[state.fit],
      weighting: scenarioWeightLabel(),
      filters: scenarioFilterLabel(),
      peerOverrides: (payload.i?.length || 0) + " row" + ((payload.i?.length || 0) === 1 ? "" : "s"),
      weightEdits: (rowWeightEditCount + discreteEditCount) + " edit" + ((rowWeightEditCount + discreteEditCount) === 1 ? "" : "s"),
      weightParameters: scenarioWeightParameterLabel(),
      records: items.length,
      organizations: organizationCount,
      effectiveN: effectiveSampleSize(items.map((item) => item.weight)),
      rpValue: rp.value,
      rpPercentile: rp.percentile,
      p25: values[0], p50: values[1], p75: values[2],
    };
    summary.formatted = {
      p25: scenarioFormatValue(summary.p25, formatKind),
      p50: scenarioFormatValue(summary.p50, formatKind),
      p75: scenarioFormatValue(summary.p75, formatKind),
      rpValue: rp.formatted,
    };
    return summary;
  }

  function validStoredScenario(value) {
    const structurallyValid = value && typeof value.id === "string" && typeof value.name === "string"
      && typeof value.position === "string" && POSITION_BY_KEY.has(value.position)
      && typeof value.encodedState === "string" && value.summary && typeof value.summary === "object"
      && [value.summary.p25, value.summary.p50, value.summary.p75, value.summary.effectiveN]
        .every((number) => Number.isFinite(Number(number)))
      && value.summary.formatted && typeof value.summary.formatted === "object";
    if (!structurallyValid) return false;
    try {
      return SUPPORTED_URL_STATE_VERSIONS.includes(decodeUrlState(value.encodedState)?.v);
    } catch {
      return false;
    }
  }

  function loadSavedScenarios() {
    try {
      const stored = JSON.parse(localStorage.getItem(SCENARIO_STORAGE_KEY) || "{\"version\":1,\"scenarios\":[]}");
      if (stored?.version !== 1 || !Array.isArray(stored.scenarios)) throw new Error("Unsupported scenario workspace.");
      savedScenarios = stored.scenarios.filter(validStoredScenario).slice(0, MAX_SCENARIOS);
      const skipped = stored.scenarios.length - savedScenarios.length;
      if (skipped > 0) refs.scenarioStatus.textContent = skipped + " invalid saved scenario" + (skipped === 1 ? " was" : "s were") + " skipped.";
    } catch (error) {
      savedScenarios = [];
      refs.scenarioStatus.textContent = "Saved scenarios could not be read; this tab will use a temporary workspace.";
      console.warn("Unable to read saved benchmark scenarios", error);
    }
  }

  // Writes the scenarios and reports a change as done only once browser storage has taken it;
  // otherwise the status says the change lasts only until the page closes.
  function persistSavedScenarios(done) {
    try {
      localStorage.setItem(SCENARIO_STORAGE_KEY, JSON.stringify({ version: 1, scenarios: savedScenarios }));
      refs.scenarioStatus.textContent = done;
    } catch (error) {
      refs.scenarioStatus.textContent = done + " Browser storage is unavailable, so this change lasts only until this page closes.";
      console.warn("Unable to save benchmark scenarios", error);
    }
  }

  function nextScenarioName() {
    let index = 1;
    const names = new Set(savedScenarios.map((scenario) => scenario.name));
    while (names.has("Scenario " + index)) index += 1;
    return "Scenario " + index;
  }

  function saveCurrentScenario() {
    if (savedScenarios.length >= MAX_SCENARIOS) {
      refs.scenarioStatus.textContent = "Four scenarios are already saved. Update or remove one before adding another.";
      return;
    }
    const encodedState = encodeUrlState(sharePayload());
    const position = state.position;
    if (savedScenarios.some((scenario) => scenario.position === position && scenario.encodedState === encodedState)) {
      refs.scenarioStatus.textContent = "This exact analytical scenario is already saved.";
      return;
    }
    const name = refs.scenarioName.value.trim().slice(0, 40) || nextScenarioName();
    const timestamp = new Date().toISOString();
    const scenario = {
      id: globalThis.crypto?.randomUUID?.() || String(Date.now()) + "-" + Math.random().toString(36).slice(2),
      name, position, encodedState, createdAt: timestamp, updatedAt: timestamp,
      dataGeneratedAt: DATA.generatedAt || DATA.generated || "",
      summary: scenarioSummary(),
    };
    savedScenarios.push(scenario);
    activeScenarioId = scenario.id;
    refs.scenarioName.value = "";
    persistSavedScenarios(name + " saved.");
    renderScenarioComparison();
  }

  function updateSavedScenario(id) {
    const scenario = savedScenarios.find((candidate) => candidate.id === id);
    if (!scenario) return;
    if (scenario.position !== state.position && !window.confirm("Update " + scenario.name + " with the current " + positionDefinition().label + " analysis?")) return;
    scenario.position = state.position;
    scenario.encodedState = encodeUrlState(sharePayload());
    scenario.updatedAt = new Date().toISOString();
    scenario.dataGeneratedAt = DATA.generatedAt || DATA.generated || "";
    scenario.summary = scenarioSummary();
    activeScenarioId = scenario.id;
    persistSavedScenarios(scenario.name + " updated.");
    renderScenarioComparison();
  }

  function renameSavedScenario(id, name) {
    const scenario = savedScenarios.find((candidate) => candidate.id === id);
    if (!scenario) return;
    scenario.name = String(name || "").trim().slice(0, 40) || "Untitled scenario";
    scenario.updatedAt = new Date().toISOString();
    persistSavedScenarios("Scenario renamed to " + scenario.name + ".");
    renderScenarioComparison();
  }

  function removeSavedScenario(id) {
    const scenario = savedScenarios.find((candidate) => candidate.id === id);
    if (!scenario) return;
    if (!window.confirm("Remove the saved scenario “" + scenario.name + "”?")) return;
    savedScenarios = savedScenarios.filter((candidate) => candidate.id !== id);
    if (activeScenarioId === id) activeScenarioId = "";
    persistSavedScenarios(scenario.name + " removed.");
    renderScenarioComparison();
  }

  function savedScenarioUrl(scenario) {
    const url = new URL(window.location.href);
    if (RP_MODE) url.searchParams.set("profile", "RP");
    if (USE_SEMANTIC_POSITION_ROUTES) {
      url.pathname = positionRoutePath(scenario.position);
      url.searchParams.delete("position");
    } else {
      url.pathname = STANDALONE_ROUTE_PATH;
      if (scenario.position === "ceo") url.searchParams.delete("position");
      else url.searchParams.set("position", scenario.position);
    }
    const payload = decodeUrlState(scenario.encodedState);
    if (Object.keys(payload).length === 1) url.searchParams.delete("s");
    else url.searchParams.set("s", scenario.encodedState);
    return url.href;
  }

  async function copySavedScenarioLink(id) {
    const scenario = savedScenarios.find((candidate) => candidate.id === id);
    if (!scenario) return;
    try {
      await navigator.clipboard.writeText(savedScenarioUrl(scenario));
      refs.scenarioStatus.textContent = scenario.name + " link copied.";
    } catch (error) {
      refs.scenarioStatus.textContent = "The scenario link could not be copied in this browser.";
      console.warn("Unable to copy saved scenario link", error);
    }
  }

  // What a scenario or link leaves as the reader had it. The view is not among them: a scatter
  // analysis uses only the rows with both axes, so the view changes which rows are analysed.
  function presentationState() {
    return {
      bins: state.bins, autoBins: state.autoBins, chartColor: state.chartColor,
      axisScales: { ...state.axisScales }, showContours: state.showContours,
      showJobAdIntervals: state.showJobAdIntervals,
      markCurve: state.markCurve, sortKey: state.sortKey, sortDirection: state.sortDirection,
      scatterXAxis: { ...state.scatterXAxis }, scatterXMode: state.axisModes.scatterX,
    };
  }

  function restorePresentationState(presentation) {
    state.bins = presentation.bins;
    state.autoBins = presentation.autoBins;
    state.chartColor = presentation.chartColor;
    state.axisScales = { ...presentation.axisScales };
    state.showContours = presentation.showContours;
    state.showJobAdIntervals = presentation.showJobAdIntervals !== false;
    state.markCurve = presentation.markCurve;
    state.sortKey = presentation.sortKey;
    state.sortDirection = presentation.sortDirection;
    state.scatterXAxis = { ...presentation.scatterXAxis };
    state.axisModes.scatterX = presentation.scatterXMode;
  }

  function benchmarkHistorySnapshot() {
    const stateSnapshot = structuredClone(state);
    stateSnapshot.weightings = [...state.weightings].sort((a, b) => a.localeCompare(b));
    stateSnapshot.filters = Object.fromEntries(Object.entries(state.filters).map(([key, values]) => [
      key,
      values == null ? null : [...values].map(String).sort((a, b) => a.localeCompare(b)),
    ]));
    delete stateSnapshot.focusedId;
    delete stateSnapshot.hoverQuantile;
    delete stateSnapshot.autoBins;
    const rowState = Object.fromEntries(Object.keys(allRowsByStream).map((stream) => [stream, {
      inclusion: allRowsByStream[stream].map((row) => [row.id, Boolean(inclusion[stream].get(row.id))]),
      customWeights: allRowsByStream[stream].map((row) => [row.id, customWeights[stream].get(row.id) ?? 1]),
      modifiedWeightIds: [...modifiedWeightIds[stream]].sort((a, b) => a.localeCompare(b)),
    }]));
    return {
      version: 1,
      state: stateSnapshot,
      rowState,
      activeResultsTab,
    };
  }

  function historyEntry(snapshot = benchmarkHistorySnapshot()) {
    return { snapshot, signature: JSON.stringify(snapshot) };
  }

  function initializeBenchmarkHistory() {
    undoHistory = [];
    redoHistory = [];
    currentHistoryEntry = historyEntry();
    historyCoalesceKey = "";
  }

  function recordBenchmarkHistory(coalesceKey = "") {
    if (historyRestoring || !currentHistoryEntry) return;
    const nextEntry = historyEntry();
    if (nextEntry.signature === currentHistoryEntry.signature) return;
    const coalescing = Boolean(coalesceKey && coalesceKey === historyCoalesceKey);
    if (!coalescing) {
      undoHistory.push(currentHistoryEntry);
      if (undoHistory.length > HISTORY_LIMIT) undoHistory.shift();
    } else if (undoHistory.at(-1)?.signature === nextEntry.signature) {
      undoHistory.pop();
      currentHistoryEntry = nextEntry;
      redoHistory = [];
      historyCoalesceKey = "";
      return;
    }
    currentHistoryEntry = nextEntry;
    redoHistory = [];
    historyCoalesceKey = coalesceKey;
  }

  function restoreBenchmarkHistorySnapshot(snapshot) {
    if (!snapshot || snapshot.version !== 1 || !snapshot.state || !snapshot.rowState) {
      throw new Error("Unsupported benchmark history state.");
    }
    const restoredState = structuredClone(snapshot.state);
    restoredState.weightings = new Set(restoredState.weightings || []);
    restoredState.filters = Object.fromEntries(Object.entries(restoredState.filters || {}).map(([key, values]) => [
      key,
      values == null ? null : new Set(values.map(String)),
    ]));
    restoredState.focusedId = "";
    restoredState.hoverQuantile = null;
    restoredState.autoBins = false;
    Object.assign(state, restoredState);
    Object.entries(snapshot.rowState).forEach(([stream, values]) => {
      if (!inclusion[stream] || !customWeights[stream] || !modifiedWeightIds[stream]) return;
      values.inclusion.forEach(([id, selected]) => {
        if (inclusion[stream].has(id)) inclusion[stream].set(id, Boolean(selected));
      });
      values.customWeights.forEach(([id, value]) => {
        if (customWeights[stream].has(id)) customWeights[stream].set(id, Number(value));
      });
      modifiedWeightIds[stream].clear();
      values.modifiedWeightIds.forEach((id) => {
        if (customWeights[stream].has(id)) modifiedWeightIds[stream].add(id);
      });
    });
    activeResultsTab = ["quantiles", "compare", "robustness", "model-details"].includes(snapshot.activeResultsTab)
      ? snapshot.activeResultsTab : "quantiles";
    closeAxisSelector();
    hideTooltip();
    hideRobustnessTooltip();
    refs.helpTooltip.hidden = true;
    refs.organizationPreview.hidden = true;
    closeHeaderFilterPopovers();
    buildFilterMenus();
    renderWeightControls();
    syncControlsFromState();
    activateResultsTab(activeResultsTab);
    renderAll();
    if (activeResultsTab === "model-details") {
      requestAnimationFrame(expandResultsPanelForModelDetails);
    }
  }

  function stepBenchmarkHistory(direction) {
    const source = direction === "undo" ? undoHistory : redoHistory;
    const destination = direction === "undo" ? redoHistory : undoHistory;
    if (!source.length || !currentHistoryEntry || historyRestoring) return false;
    const nextEntry = source.pop();
    const previousEntry = currentHistoryEntry;
    const resumeUrlSync = urlSyncReady;
    historyRestoring = true;
    urlSyncReady = false;
    try {
      restoreBenchmarkHistorySnapshot(nextEntry.snapshot);
      destination.push(previousEntry);
      if (destination.length > HISTORY_LIMIT) destination.shift();
      currentHistoryEntry = historyEntry();
      historyCoalesceKey = "";
      return true;
    } catch (error) {
      source.push(nextEntry);
      console.error(`Unable to ${direction} the benchmark change`, error);
      return false;
    } finally {
      urlSyncReady = resumeUrlSync;
      if (urlSyncReady) writeUrlState();
      historyRestoring = false;
    }
  }

  function historyControlKey(target) {
    if (!(target instanceof Element)) return "document";
    const rowId = target.closest("tr[data-id]")?.dataset.id || "";
    return [
      target.id || target.getAttribute("name") || target.getAttribute("aria-label")
        || target.dataset.sort || target.className || target.tagName,
      rowId,
    ].map(String).join(":");
  }

  function hasNativeUndo(target) {
    if (!(target instanceof Element)) return false;
    if (target.closest('[contenteditable=""], [contenteditable="true"]')) return true;
    if (target instanceof HTMLTextAreaElement) return true;
    if (!(target instanceof HTMLInputElement)) return false;
    return ["text", "search", "email", "url", "tel", "password", "number"].includes(target.type);
  }

  function applyAnalysisPayloadTransaction(nextPayload, nextPosition) {
    if (!SUPPORTED_URL_STATE_VERSIONS.includes(nextPayload?.v) || !POSITION_BY_KEY.has(nextPosition)) {
      return { ok: false, error: new Error("Unsupported analysis state.") };
    }
    const presentation = presentationState();
    const previousPayload = sharePayload();
    const previousPosition = state.position;
    const previousActiveScenarioId = activeScenarioId;
    const resumeUrlSync = urlSyncReady;
    urlSyncReady = false;
    try {
      reset();
      restoreUrlState(structuredClone(nextPayload), nextPosition);
      const restoredScatterX = { axis: { ...state.scatterXAxis }, mode: state.axisModes.scatterX };
      restorePresentationState(presentation);
      // A scatter analysis's rows depend on its horizontal axis, so that is not presentation.
      if (state.view === "scatter") {
        state.scatterXAxis = restoredScatterX.axis;
        state.axisModes.scatterX = restoredScatterX.mode;
      }
      state.focusedId = "";
      state.hoverQuantile = null;
      buildFilterMenus();
      renderWeightControls();
      syncControlsFromState();
      renderAll();
      return { ok: true };
    } catch (error) {
      try {
        reset();
        restoreUrlState(previousPayload, previousPosition);
        restorePresentationState(presentation);
        activeScenarioId = previousActiveScenarioId;
        buildFilterMenus();
        renderWeightControls();
        syncControlsFromState();
        renderAll();
      } catch (rollbackError) {
        console.error("Unable to restore the analysis after a failed state change", rollbackError);
      }
      return { ok: false, error };
    } finally {
      urlSyncReady = resumeUrlSync;
      if (urlSyncReady) writeUrlState();
    }
  }

  function applySavedScenario(id) {
    const scenario = savedScenarios.find((candidate) => candidate.id === id);
    if (!scenario) return;
    let nextPayload;
    try {
      nextPayload = decodeUrlState(scenario.encodedState);
      if (!SUPPORTED_URL_STATE_VERSIONS.includes(nextPayload?.v)) throw new Error("Unsupported saved-state version.");
    } catch (error) {
      refs.scenarioStatus.textContent = scenario.name + " could not be read and was not applied.";
      console.warn("Unable to decode saved benchmark scenario", error);
      return;
    }
    const applied = applyAnalysisPayloadTransaction(nextPayload, scenario.position);
    if (applied.ok) {
      scenario.encodedState = encodeUrlState(sharePayload());
      scenario.summary = scenarioSummary();
      scenario.dataGeneratedAt = DATA.generatedAt || DATA.generated || "";
      scenario.updatedAt = new Date().toISOString();
      activeScenarioId = scenario.id;
      persistSavedScenarios(scenario.name + " applied.");
      renderScenarioComparison();
    } else {
      refs.scenarioStatus.textContent = scenario.name + " could not be applied; the prior analysis was restored.";
      console.warn("Unable to apply saved benchmark scenario", applied.error);
    }
  }

  function scenarioMetricCell(scenario, metric, baseline, { scenarioHeaderId = "", metricHeaderId = "", stale = false, baselineStale = false } = {}) {
    const cell = document.createElement("td");
    if (scenarioHeaderId && metricHeaderId) cell.setAttribute("headers", metricHeaderId + " " + scenarioHeaderId);
    const value = scenario.summary[metric.key];
    if (stale && metric.dataDependent) {
      cell.textContent = "Refresh needed";
      cell.classList.add("scenario-stale-cell");
      return cell;
    }
    if (metric.numeric) {
      const main = resultElement("span", "scenario-metric-value", metric.format(scenario.summary, value));
      cell.append(main);
      if (baseline && !baselineStale && scenario.summary.axisSignature === baseline.summary.axisSignature) {
        const delta = scenarioDelta(value, baseline.summary[metric.key], metric.deltaKind || scenario.summary.formatKind);
        if (delta) cell.append(resultElement("small", "scenario-delta", delta + " vs " + baseline.name));
      } else if (baseline) {
        cell.append(resultElement("small", "scenario-delta", baselineStale ? "Baseline needs refresh" : "Different quantity or pay definition"));
      }
    } else {
      cell.textContent = String(value ?? "—");
      if (metric.key === "axisLabel") cell.innerHTML = modelMathHtml(value ?? "—");
      if (baseline && value !== baseline.summary[metric.key]) cell.classList.add("scenario-assumption-different");
    }
    return cell;
  }

  function renderScenarioComparison() {
    const count = savedScenarios.length;
    refs.scenarioTabCount.textContent = count;
    refs.scenarioTabCount.setAttribute("aria-label", count + " saved scenario" + (count === 1 ? "" : "s"));
    refs.scenarioCount.textContent = count + " / " + MAX_SCENARIOS + " saved";
    refs.scenarioSave.disabled = count >= MAX_SCENARIOS;
    refs.scenarioName.placeholder = nextScenarioName();
    refs.scenarioComparison.replaceChildren();
    if (!count) {
      refs.scenarioComparison.append(resultElement("p", "scenario-empty", "No scenarios saved yet."));
      return;
    }
    const wrapper = resultElement("div", "scenario-table-wrap");
    const table = resultElement("table", "scenario-table");
    const caption = resultElement("caption", "sr-only", "Saved analytical scenario comparison");
    table.append(caption);
    const thead = document.createElement("thead");
    const header = document.createElement("tr");
    const metricHeading = document.createElement("th");
    metricHeading.scope = "col";
    metricHeading.id = "scenario-metric-heading";
    metricHeading.textContent = "Metric";
    header.append(metricHeading);
    const currentDataVersion = DATA.generatedAt || DATA.generated || "";
    const scenarioHeaderIds = new Map();
    savedScenarios.forEach((scenario, scenarioIndex) => {
      const heading = document.createElement("th");
      heading.scope = "col";
      heading.id = "scenario-column-" + scenarioIndex;
      scenarioHeaderIds.set(scenario.id, heading.id);
      const accessibleName = resultElement("span", "sr-only", scenario.name);
      accessibleName.id = heading.id + "-name";
      heading.append(accessibleName);
      const name = resultElement("input", "scenario-name-input");
      name.type = "text";
      name.maxLength = 40;
      name.value = scenario.name;
      name.setAttribute("aria-label", "Rename " + scenario.name);
      name.dataset.scenarioName = scenario.id;
      heading.append(name);
      const actions = resultElement("div", "scenario-column-actions");
      const current = scenario.position === state.position && scenario.encodedState === encodeUrlState(sharePayload());
      [["apply", "Apply"], ["update", "Update with current"], ["copy", "Copy link"], ["remove", "Remove"]].forEach(([action, label]) => {
        const button = resultElement("button", "", label);
        button.type = "button";
        button.setAttribute("aria-label", label + " " + scenario.name);
        button.dataset.scenarioAction = action;
        button.dataset.scenarioId = scenario.id;
        if (action === "update" && current) button.disabled = true;
        actions.append(button);
      });
      heading.append(actions);
      if (current) heading.append(resultElement("small", "scenario-delta", "Current analysis"));
      else if (activeScenarioId === scenario.id) heading.append(resultElement("small", "scenario-delta", "Edited from this scenario"));
      if (scenarioIndex === 0) heading.append(resultElement("small", "scenario-delta", "Baseline"));
      const savedDataVersion = scenario.dataGeneratedAt;
      if (savedDataVersion && currentDataVersion && savedDataVersion !== currentDataVersion) {
        heading.append(resultElement("small", "scenario-stale", "Saved under an older data version"));
      }
      header.append(heading);
    });
    thead.append(header);
    table.append(thead);
    const tbody = document.createElement("tbody");
    const metrics = [
      { key: "p25", label: "25th percentile", numeric: true, dataDependent: true, format: (summary) => summary.formatted.p25 },
      { key: "p50", label: "Median", numeric: true, dataDependent: true, format: (summary) => summary.formatted.p50 },
      { key: "p75", label: "75th percentile", numeric: true, dataDependent: true, format: (summary) => summary.formatted.p75 },
      { key: "rpValue", label: "RP reference", numeric: true, dataDependent: true, format: (summary) => summary.formatted.rpValue || "Unavailable" },
      { key: "rpPercentile", label: "RP percentile", numeric: true, dataDependent: true, deltaKind: "number", format: (_summary, value) => Number.isFinite(value) ? "P" + value.toFixed(1) : "Unavailable" },
      { key: "records", label: "Records", numeric: false, dataDependent: true },
      { key: "organizations", label: "Organizations", numeric: false, dataDependent: true },
      { key: "effectiveN", label: "Effective n", numeric: false, dataDependent: true },
      { key: "axisLabel", label: "Outcome", numeric: false },
      { key: "position", label: "Position", numeric: false },
      { key: "sample", label: "Sample", numeric: false },
      { key: "source", label: "Pay source", numeric: false },
      { key: "measure", label: "Pay measure", numeric: false },
      { key: "distribution", label: "Distribution", numeric: false },
      { key: "weighting", label: "Weighting", numeric: false },
      { key: "weightParameters", label: "Weight parameters", numeric: false },
      { key: "filters", label: "Filters", numeric: false },
      { key: "peerOverrides", label: "Peer overrides", numeric: false },
      { key: "weightEdits", label: "Weight edits", numeric: false },
      { key: "basis", label: "Dollar basis", numeric: false },
    ];
    metrics.filter((metric) => RP_MODE || !["rpValue", "rpPercentile"].includes(metric.key)).forEach((metric, metricIndex) => {
      const row = document.createElement("tr");
      const heading = document.createElement("th");
      heading.scope = "row";
      heading.id = "scenario-metric-" + metricIndex;
      heading.textContent = metric.label;
      row.append(heading);
      savedScenarios.forEach((scenario, scenarioIndex) => {
        const scenarioHeaderId = scenarioHeaderIds.get(scenario.id);
        const stale = Boolean(scenario.dataGeneratedAt && currentDataVersion && scenario.dataGeneratedAt !== currentDataVersion);
        const baseline = scenarioIndex === 0 ? null : savedScenarios[0];
        const baselineStale = Boolean(baseline?.dataGeneratedAt && currentDataVersion && baseline.dataGeneratedAt !== currentDataVersion);
        if (metric.key === "effectiveN" && !stale) {
          const cell = document.createElement("td");
          cell.setAttribute("headers", heading.id + " " + scenarioHeaderId);
          cell.textContent = Number(scenario.summary.effectiveN || 0).toFixed(1);
          row.append(cell);
        } else row.append(scenarioMetricCell(scenario, metric, baseline, {
          scenarioHeaderId, metricHeaderId: heading.id, stale, baselineStale,
        }));
      });
      tbody.append(row);
    });
    table.append(tbody);
    wrapper.append(table);
    refs.scenarioComparison.append(wrapper);
  }

  function robustnessFiltersSnapshot() {
    return Object.fromEntries(Object.entries(state.filters).map(([key, values]) => [
      key, values == null ? null : new Set(values),
    ]));
  }

  function robustnessRangesSnapshot() {
    return Object.fromEntries(Object.entries(state.ranges).map(([key, range]) => [key, { ...range }]));
  }

  function currentRobustnessSpec() {
    const positionRows = [...positionIncumbents(state.position), ...positionJobAds(state.position)];
    return {
      position: state.position,
      stream: state.stream,
      measure: state.measure,
      inflationAdjusted: state.inflationAdjusted,
      sample: state.sample,
      fit: state.fit,
      weightMode: "current",
      membershipMode: "exact",
      selectedIds: new Set(positionRows.filter((row) => rowInclusion(row).get(row.id)).map((row) => row.id)),
      postingPoint: "midpoint",
      skipFilters: false,
      streamBalanced: state.weightings.has("streamBalanced"),
      autoTargetEss: state.autoTargetEss,
      weightings: new Set(state.weightings),
      targetExpense: state.targetExpense,
      targetStaff: state.targetStaff,
      expenseBandwidth: state.expenseBandwidth,
      staffBandwidth: state.staffBandwidth,
      recencyHalfLife: state.recencyHalfLife,
      discreteWeights: structuredClone(state.discreteWeights),
      customWeights: new Map(positionRows.map((row) => [row.id, rowCustomWeights(row).get(row.id) ?? 1])),
      filters: robustnessFiltersSnapshot(),
      ranges: robustnessRangesSnapshot(),
    };
  }

  function robustnessRowsForSpec(spec) {
    const incumbents = positionIncumbents(spec.position);
    const jobAds = positionJobAds(spec.position);
    if (spec.stream === "incumbents") return incumbents;
    if (spec.stream === "jobAds") return jobAds;
    if (spec.stream === "combined") return [...incumbents, ...jobAds];
    throw new Error("Unsupported robustness pay source.");
  }

  function robustnessSalary(row, spec) {
    if (rowStream(row) === "jobAds" && spec.postingPoint && spec.postingPoint !== "midpoint") {
      const range = spec.inflationAdjusted ? row.range : row.nominalRange;
      const value = range?.[spec.postingPoint];
      return Number.isFinite(value) && value > 0 ? value : null;
    }
    const values = spec.inflationAdjusted ? row.salary : row.nominalSalary;
    const measure = rowStream(row) === "jobAds" ? "base" : spec.measure;
    const value = values?.[measure];
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  function robustnessPresetSelected(row, spec) {
    const available = robustnessSalary(row, spec) != null;
    if (spec.membershipMode === "exact" || spec.membershipMode === "cohort") {
      return Boolean(available && spec.selectedIds?.has(row.id));
    }
    if (spec.sample === "sensitivity") return Boolean(available && (
      row.defaultIncluded || ["sensitivity_only", "structural_sensitivity", "sensitivity_hours_review"].includes(row.analysisStatus)
    ));
    if (spec.sample === "clean") return Boolean(row.defaultIncluded && row.structurallyClean && available);
    if (spec.sample === "tierA") return Boolean(row.defaultIncluded && available && (row.tier === "A" || row.tier === "strict_primary"));
    if (spec.sample === "observed") return available;
    if (spec.sample !== "primary") throw new Error("Unsupported robustness sample.");
    return Boolean(row.defaultIncluded && available);
  }

  // The default expense band is a filing-scale rule; postings mostly lack
  // filing-comparable expenses, so switching stream drops an unmodified band.
  function robustnessRangesForStream(ranges, stream) {
    const expenses = ranges?.expenses;
    if (!expenses || defaultExpenseBand(stream)) return ranges;
    const banded = defaultExpenseRange(expenses, "incumbents");
    if (expenses.low !== banded.low || expenses.high !== banded.high) return ranges;
    return { ...ranges, expenses: { ...expenses, low: expenses.min, high: expenses.max } };
  }

  function robustnessPassesFilters(row, spec) {
    if (spec.skipFilters) return true;
    const categorical = Object.entries(spec.filters).every(([key, selected]) => {
      if (selected == null) return true;
      return selected.has(String(row[key] || "Not reported"));
    });
    if (!categorical) return false;
    return ["salary", "expenses", "matchScore"].every((key) => {
      const range = spec.ranges[key];
      if (!range || range.min == null || range.max == null) return true;
      const restricted = range.low > range.min || range.high < range.max;
      const value = key === "salary" ? robustnessSalary(row, spec)
        : key === "expenses" ? row.expenses : row.comparabilityScore;
      if (value == null) return !restricted;
      return value >= range.low && value <= range.high;
    });
  }

  function robustnessDiscreteWeight(spec, key, category) {
    const explicit = spec.discreteWeights?.[key]?.[category];
    return Number.isFinite(explicit) ? explicit : defaultDiscreteWeight(key, category, spec.position);
  }

  function robustnessBaseWeight(row, spec, calibrations, latestYear) {
    const activeWeights = spec.weightMode === "automatic" ? new Set(["comparability"])
      : spec.weightMode === "equal" ? new Set() : spec.weightings;
    let weight = 1;
    if (activeWeights.has("comparability")) {
      const value = calibrations.get(rowStream(row))?.weights.get(row.id);
      if (!Number.isFinite(value) || value <= 0) throw new Error("An Automatic weight is unavailable.");
      weight *= value;
    }
    if (activeWeights.has("size")) weight *= row.expenses > 0
      ? Math.exp(-0.5 * (Math.log(row.expenses / spec.targetExpense) / spec.expenseBandwidth) ** 2) : 0.45;
    if (activeWeights.has("staff")) weight *= row.staff > 0
      ? Math.exp(-0.5 * (Math.log(row.staff / spec.targetStaff) / spec.staffBandwidth) ** 2) : 0.45;
    if (activeWeights.has("recency")) weight *= row.compensationYear
      ? 0.5 ** (Math.max(0, latestYear - row.compensationYear) / spec.recencyHalfLife) : 0.45;
    DISCRETE_WEIGHT_KEYS.forEach((key) => {
      if (!activeWeights.has(key)) return;
      const category = String(row[key] || "Not reported");
      weight *= robustnessDiscreteWeight(spec, key, category);
    });
    return weight;
  }

  function robustnessWeightedSelection(spec) {
    const candidateRows = robustnessRowsForSpec(spec).filter((row) => (
      robustnessPresetSelected(row, spec) && robustnessPassesFilters(row, spec)
    ));
    if (!candidateRows.length) return { items: [], calibrationWarnings: [], calibrations: [] };
    const usesAutomatic = spec.weightMode === "automatic"
      || (spec.weightMode === "current" && spec.weightings.has("comparability"));
    const calibrations = usesAutomatic
      ? autoWeightCalibrations(candidateRows, spec.autoTargetEss)
      : new Map();
    const latestYear = Math.max(...candidateRows.map((row) => row.compensationYear || 0));
    const selected = candidateRows.map((row) => {
      const automaticWeight = robustnessBaseWeight(row, spec, calibrations, latestYear);
      const customWeight = spec.weightMode === "current" ? spec.customWeights.get(row.id) ?? 1 : 1;
      return { row, value: robustnessSalary(row, spec), automaticWeight, customWeight };
    }).filter((item) => (
      Number.isFinite(item.value) && item.value > 0
      && Number.isFinite(item.automaticWeight) && item.automaticWeight > 0
    ));
    if (spec.position !== "ceo") {
      const organizationTotals = new Map();
      selected.forEach((item) => {
        const organization = String(item.row.organization || "Not reported");
        organizationTotals.set(organization, (organizationTotals.get(organization) || 0) + 1);
      });
      selected.forEach((item) => {
        const organization = String(item.row.organization || "Not reported");
        item.rawWeight = (item.automaticWeight / organizationTotals.get(organization)) * item.customWeight;
      });
    } else {
      const balanceGroupCounts = new Map();
      selected.forEach((item) => {
        const group = String(item.row.organizationBalanceGroup || "").trim();
        if (group) balanceGroupCounts.set(group, (balanceGroupCounts.get(group) || 0) + 1);
      });
      selected.forEach((item) => {
        const group = String(item.row.organizationBalanceGroup || "").trim();
        const organizationShare = group ? 1 / balanceGroupCounts.get(group) : 1;
        item.rawWeight = item.automaticWeight * organizationShare * item.customWeight;
      });
    }
    const positive = selected.filter((item) => Number.isFinite(item.rawWeight) && item.rawWeight > 0);
    const balanceStreams = spec.streamBalanced || (
      spec.weightMode === "current" && spec.weightings.has("streamBalanced")
    );
    if (balanceStreams && spec.stream === "combined") {
      const streamTotals = new Map();
      positive.forEach((item) => {
        const stream = rowStream(item.row);
        streamTotals.set(stream, (streamTotals.get(stream) || 0) + item.rawWeight);
      });
      if (!streamTotals.get("incumbents") || !streamTotals.get("jobAds")) {
        throw new Error("Both pay sources are required for 50/50 balancing.");
      }
      positive.forEach((item) => { item.rawWeight /= streamTotals.get(rowStream(item.row)); });
    }
    const mean = positive.reduce((sum, item) => sum + item.rawWeight, 0) / positive.length;
    if (!Number.isFinite(mean) || mean <= 0) throw new Error("Final robustness weights are invalid.");
    const calibrationWarnings = [];
    const calibrationDetails = [];
    calibrations.forEach((calibration, stream) => {
      calibrationDetails.push({
        stream, status: calibration.status, effectiveN: calibration.ess, maximum: calibration.maximum,
      });
      const source = stream === "incumbents" ? "Form 990" : "Job posting";
      if (calibration.status === "uniform_target_exceeds_sample") {
        calibrationWarnings.push(source + " Automatic weights reverted to equal weights because the target effective n reached the available sample size.");
      } else if (calibration.status === "uniform_insufficient_scale") {
        calibrationWarnings.push(source + " Automatic weights reverted to equal weights because too little comparable scale data were available.");
      } else if (calibration.status === "uniform_small_sample") {
        calibrationWarnings.push(source + " Automatic weights reverted to equal weights because only one record was available.");
      }
    });
    return {
      items: positive.map((item) => ({ row: item.row, value: item.value, weight: item.rawWeight / mean })),
      calibrationWarnings,
      calibrations: calibrationDetails,
    };
  }

  function organizationWeightDiagnostics(items) {
    const totals = new Map();
    items.forEach((item) => {
      const organization = String(item.row.organization || item.row.id);
      totals.set(organization, (totals.get(organization) || 0) + item.weight);
    });
    const total = [...totals.values()].reduce((sum, value) => sum + value, 0);
    const shares = [...totals.values()].map((value) => value / total);
    return {
      count: totals.size,
      effectiveN: shares.length ? 1 / shares.reduce((sum, value) => sum + value ** 2, 0) : 0,
      maximumShare: shares.length ? Math.max(...shares) : 0,
    };
  }

  function robustnessSampleLabel(sample) {
    return {
      tierA: "Closest peers", primary: "Recommended peers",
      clean: "Similar organization types", sensitivity: "Recommended + broader",
    }[sample] || humanizeCategory(sample);
  }

  function robustnessFitLabel(fit) {
    return { empirical: "Empirical", lognormal: "Lognormal", gamma: "Gamma" }[fit] || humanizeCategory(fit);
  }

  function robustnessWeightLabel(spec) {
    if (spec.weightMode === "automatic") return "Automatic (target eff. n " + spec.autoTargetEss + ")";
    if (spec.weightMode === "equal") return spec.position === "ceo" ? "Equal (co-leaders share)" : "Equal organizations";
    const keys = spec.weightings instanceof Set ? [...spec.weightings] : [...(spec.weightingKeys || [])];
    if (!keys.length) return spec.position === "ceo" ? "Equal (co-leaders share)" : "Equal organizations";
    if (keys.includes("comparability")) {
      const automatic = "Automatic (target eff. n " + spec.autoTargetEss + ")";
      return keys.includes("streamBalanced") ? automatic + " + 50/50 sources" : automatic;
    }
    return keys.map((key) => WEIGHT_LABELS[key] || humanizeCategory(key)).join(" × ");
  }

  function robustnessSpecLabel(spec) {
    const sample = robustnessSampleLabel(spec.sample);
    const fit = robustnessFitLabel(spec.fit);
    const weight = robustnessWeightLabel(spec);
    return sample + " · " + fit + " · " + weight;
  }

  function robustnessCoreApplyPayload(basePayload, spec) {
    const payload = structuredClone(basePayload);
    delete payload.a;
    delete payload.h;
    delete payload.k;
    delete payload.l;
    delete payload.i;
    if (spec.sample === "primary") delete payload.p;
    else payload.p = URL_SAMPLE_CODES[spec.sample];
    if (spec.fit === DEFAULT_FIT) delete payload.g;
    else payload.g = URL_FIT_CODES[spec.fit];
    if (spec.weightMode === "equal") {
      delete payload.w;
      delete payload.x;
      delete payload.d;
      delete payload.c;
    } else if (spec.weightMode === "automatic") {
      payload.w = URL_WEIGHT_CODES.comparability;
      delete payload.d;
      delete payload.c;
      if (spec.autoTargetEss === 35) delete payload.x;
      else payload.x = { a: spec.autoTargetEss };
    }
    return payload;
  }

  function evaluateRobustnessSpec(spec, metadata = {}) {
    const base = {
      id: metadata.id || Math.random().toString(36).slice(2),
      family: metadata.family || "Core",
      label: metadata.label || robustnessSpecLabel(spec),
      spec: {
        position: spec.position, sample: spec.sample, fit: spec.fit, weightMode: spec.weightMode,
        stream: spec.stream, measure: spec.measure, inflationAdjusted: spec.inflationAdjusted,
        streamBalanced: spec.streamBalanced, autoTargetEss: spec.autoTargetEss,
        weightingKeys: [...(spec.weightings || [])],
        customWeightEditCount: spec.weightMode === "current"
          ? [...(spec.customWeights || new Map()).values()].filter((value) => Math.abs(Number(value) - 1) > 1e-9).length
          : 0,
        skipFilters: Boolean(spec.skipFilters),
        categoricalFilterCount: Object.values(spec.filters || {}).filter((values) => values != null).length,
        rangeFilterCount: Object.values(spec.ranges || {}).filter((range) => (
          range && range.min != null && range.max != null && (range.low > range.min || range.high < range.max)
        )).length,
      },
      applyPayload: metadata.applyPayload ? structuredClone(metadata.applyPayload) : null,
      status: "error", warning: "", rowCount: 0, organizationCount: 0,
      rowEffectiveN: 0, organizationEffectiveN: 0, maximumOrganizationShare: 0,
      q25: NaN, q50: NaN, q75: NaN, sourceCounts: {}, calibrations: [],
    };
    try {
      const selection = robustnessWeightedSelection(spec);
      const items = selection.items;
      base.calibrations = selection.calibrations;
      base.rowCount = items.length;
      const organizations = organizationWeightDiagnostics(items);
      base.organizationCount = organizations.count;
      base.rowEffectiveN = effectiveSampleSize(items.map((item) => item.weight));
      base.organizationEffectiveN = organizations.effectiveN;
      base.maximumOrganizationShare = organizations.maximumShare;
      items.forEach((item) => {
        const source = rowStream(item.row);
        base.sourceCounts[source] = (base.sourceCounts[source] || 0) + 1;
      });
      if (organizations.count < 5) throw new Error("Fewer than five organizations.");
      if (organizations.effectiveN < 3) throw new Error("Organization-level effective n is below 3.");
      if (new Set(items.map((item) => item.value)).size < 2) throw new Error("Pay values have no usable dispersion.");
      if (spec.fit !== "empirical" && !fitModel(items, spec.fit)) throw new Error("The fitted distribution is unavailable.");
      base.q25 = distributionQuantile(items, 0.25, spec.fit);
      base.q50 = distributionQuantile(items, 0.5, spec.fit);
      base.q75 = distributionQuantile(items, 0.75, spec.fit);
      if (![base.q25, base.q50, base.q75].every((value) => Number.isFinite(value) && value > 0)) {
        throw new Error("A requested quartile could not be estimated.");
      }
      base.status = "valid";
      const warnings = [...selection.calibrationWarnings];
      if (organizations.count < 10 || organizations.effectiveN < 8) warnings.push("Small peer set; descriptive only.");
      else if (organizations.maximumShare > 0.2) warnings.push("One organization has more than 20% of the influence.");
      base.warning = warnings.join(" ");
    } catch (error) {
      base.status = "error";
      base.warning = error instanceof Error ? error.message : String(error);
    }
    return base;
  }

  function robustnessOptionValues(selectedDimensions, baseSpec) {
    return {
      fits: selectedDimensions.has("distribution") ? ["empirical", "lognormal", "gamma"] : [baseSpec.fit],
      samples: selectedDimensions.has("sample")
        ? ["tierA", "primary", "clean", "sensitivity"] : [baseSpec.sample],
      weights: selectedDimensions.has("weighting") && baseSpec.position === "ceo"
        ? ["equal", "automatic"] : [selectedDimensions.has("weighting") ? "equal" : "current"],
    };
  }

  function robustnessCompletionLabel(report) {
    const results = [...report.core, ...report.source, ...report.measures, ...report.posting, ...report.dollars];
    const valid = results.filter((result) => result.status === "valid").length;
    return valid + " of " + results.length + " specifications produced usable results.";
  }

  function robustnessFiltersWithoutPaySource(filters) {
    const cloned = Object.fromEntries(Object.entries(filters).map(([key, values]) => [
      key, values == null ? null : new Set(values),
    ]));
    cloned.sourceType = null;
    return cloned;
  }

  function robustnessCohortIds(spec, predicate = () => true) {
    return new Set(robustnessRowsForSpec(spec).filter((row) => (
      robustnessPresetSelected(row, spec) && robustnessPassesFilters(row, spec) && predicate(row)
    )).map((row) => row.id));
  }

  function runModelRobustnessAnalysis() {
    const fingerprint = JSON.stringify([state.modelProfile, state.modelFocusWeights, state.modelTarget]);
    if (robustnessReport?.kind !== "model" || robustnessReport.fingerprint !== fingerprint) {
      const core = PREDICTIVE_MODEL.comparison.map((row) => withModelComparison(row, () => {
        const prediction = currentModelPrediction();
        const records = activeModelTrainingRecords();
        return { kind: "model", id: row.key, row, label: row.label,
          status: prediction ? "valid" : "invalid", warning: prediction ? "" : "Required profile inputs are invalid",
          rowCount: records.length, organizationCount: new Set(records.map((record) => record.organization)).size,
          q25: prediction?.distribution.quantile(.25), q50: prediction?.median, q75: prediction?.distribution.quantile(.75) };
      }));
      robustnessReport = { kind: "model", fingerprint, core, source: [], measures: [], posting: [], dollars: [] };
    }
    if (state.modelRobustnessIntervals && robustnessReport.intervalLevel !== state.modelCompatibilityLevel) {
      robustnessReport.core.filter((result) => result.status === "valid").forEach((result) => withModelComparison(result.row, () => {
        const prediction = currentModelPrediction();
        result.intervals = Object.fromEntries([["q25", .25], ["q50", .5], ["q75", .75]].map(([key, probability]) => [key, quantileUncertainty(prediction, probability)]));
      }));
      robustnessReport.intervalLevel = state.modelCompatibilityLevel;
    }
    robustnessReport.current = robustnessReport.core.find((result) => result.id === currentModelComparisonRow()?.key);
    refs.robustnessStatus.textContent = `${robustnessReport.core.filter((result) => result.status === "valid").length} / ${robustnessReport.core.length} models evaluated at the current profile.`;
    renderRobustnessReport();
  }

  function runRobustnessAnalysis() {
    if (state.view === "model") { runModelRobustnessAnalysis(); return; }
    const fingerprint = analyticalFingerprint();
    const dimensions = new Set(refs.robustnessDimensions.filter((input) => input.checked && !input.disabled).map((input) => input.value));
    const baseSpec = currentRobustnessSpec();
    const basePayload = sharePayload();
    const options = robustnessOptionValues(dimensions, baseSpec);
    const core = [];
    options.samples.forEach((sample) => options.fits.forEach((fit) => options.weights.forEach((weightMode) => {
      const spec = {
        ...baseSpec, sample, fit, weightMode, streamBalanced: false,
        membershipMode: "preset",
        autoTargetEss: weightMode === "automatic" ? 35 : baseSpec.autoTargetEss,
        weightings: weightMode === "current" ? new Set(baseSpec.weightings) : new Set(),
      };
      core.push(evaluateRobustnessSpec(spec, {
        id: ["core", sample, fit, weightMode].join("-"),
        family: "Core", label: robustnessSpecLabel(spec),
        applyPayload: robustnessCoreApplyPayload(basePayload, spec),
      }));
    })));
    const source = [];
    if (dimensions.has("source") && baseSpec.position === "ceo") {
      const sourceFilters = robustnessFiltersWithoutPaySource(baseSpec.filters);
      [
        { stream: "incumbents", streamBalanced: false, label: "Form 990 base pay" },
        { stream: "jobAds", streamBalanced: false, label: "Job-posting midpoint" },
        { stream: "combined", streamBalanced: false, label: "All sources · unbalanced influence" },
        { stream: "combined", streamBalanced: true, label: "All sources · 50/50 influence" },
      ].forEach((option) => {
        const spec = {
          ...baseSpec, stream: option.stream, measure: "base", sample: "primary",
          fit: DEFAULT_FIT, weightMode: "equal", weightings: new Set(),
          streamBalanced: option.streamBalanced, membershipMode: "preset", filters: sourceFilters,
          ranges: robustnessRangesForStream(baseSpec.ranges, option.stream),
        };
        source.push(evaluateRobustnessSpec(spec, {
          id: "source-" + option.stream + "-" + Number(option.streamBalanced),
          family: "Pay source", label: option.label,
        }));
      });
    }
    const measures = [];
    if (dimensions.has("measure")) {
      const measureBase = {
        ...baseSpec, stream: "incumbents", measure: "base", sample: "primary",
        fit: DEFAULT_FIT, weightMode: "equal", weightings: new Set(), streamBalanced: false,
        membershipMode: "preset", filters: robustnessFiltersWithoutPaySource(baseSpec.filters),
      };
      const cohort = robustnessCohortIds(measureBase, (row) => ["base", "cash", "total"].every((measure) => {
        const values = measureBase.inflationAdjusted ? row.salary : row.nominalSalary;
        return Number.isFinite(values?.[measure]) && values[measure] > 0;
      }));
      [["base", "Schedule J base pay"], ["cash", "Part VII reported cash"], ["total", "Total reported pay"]].forEach(([measure, label]) => {
        const spec = { ...measureBase, measure, membershipMode: "cohort", selectedIds: cohort, skipFilters: true };
        measures.push(evaluateRobustnessSpec(spec, {
          id: "measure-" + measure, family: "Pay measure", label,
        }));
      });
    }
    const posting = [];
    if (dimensions.has("posting") && baseSpec.position === "ceo") {
      const postingBase = {
        ...baseSpec, stream: "jobAds", measure: "base", sample: "primary",
        fit: DEFAULT_FIT, weightMode: "equal", weightings: new Set(), streamBalanced: false,
        membershipMode: "preset", filters: robustnessFiltersWithoutPaySource(baseSpec.filters),
        ranges: robustnessRangesForStream(baseSpec.ranges, "jobAds"),
      };
      const cohort = robustnessCohortIds(postingBase, (row) => {
        const range = postingBase.inflationAdjusted ? row.range : row.nominalRange;
        return Number.isFinite(range?.low) && range.low > 0 && Number.isFinite(range?.high) && range.high > 0;
      });
      [["low", "Advertised lower bound"], ["midpoint", "Advertised midpoint"], ["high", "Advertised upper bound"]].forEach(([postingPoint, label]) => {
        const spec = { ...postingBase, postingPoint, membershipMode: "cohort", selectedIds: cohort, skipFilters: true };
        posting.push(evaluateRobustnessSpec(spec, {
          id: "posting-" + postingPoint, family: "Ad range", label,
        }));
      });
    }
    const dollars = [];
    if (dimensions.has("dollars")) {
      const cohort = robustnessCohortIds(baseSpec);
      [true, false].forEach((inflationAdjusted) => {
        const spec = {
          ...baseSpec, inflationAdjusted, membershipMode: "cohort", selectedIds: cohort, skipFilters: true,
        };
        dollars.push(evaluateRobustnessSpec(spec, {
          id: "dollars-" + (inflationAdjusted ? "adjusted" : "nominal"),
          family: "Dollar basis",
          label: inflationAdjusted ? "Inflation adjusted · July 2026 USD" : "Original reported USD",
        }));
      });
    }
    const current = evaluateRobustnessSpec(baseSpec, {
      id: "current", family: "Current", label: "Current salary specification",
    });
    robustnessReport = {
      fingerprint, positionKey: baseSpec.position, position: positionDefinition().label,
      basis: baseSpec.inflationAdjusted ? "July 2026 USD" : "Original USD",
      dimensions: [...dimensions], core, source, measures, posting, dollars, current, generatedAt: new Date().toISOString(),
    };
    renderRobustnessReport();
    refs.robustnessStatus.textContent = robustnessCompletionLabel(robustnessReport);
  }

  function robustnessRange(results, key) {
    const values = results.filter((result) => result.status === "valid").map((result) => result[key]).filter(Number.isFinite);
    return values.length ? [Math.min(...values), Math.max(...values)] : [NaN, NaN];
  }

  function robustnessRangeLabel(range) {
    return range.every(Number.isFinite) ? compactMoney(range[0]) + "–" + compactMoney(range[1]) : "Unavailable";
  }

  function robustnessLargestDriver(report) {
    const dimensions = [
      ["sample", "Sample"], ["fit", "Distribution"], ["weightMode", "Weighting"],
    ];
    const candidates = dimensions.map(([key, label]) => {
      const groups = new Map();
      report.core.filter((result) => result.status === "valid").forEach((result) => {
        const option = result.spec[key];
        if (!groups.has(option)) groups.set(option, []);
        groups.get(option).push(result.q50);
      });
      const medians = [...groups.values()].map((values) => sampleQuantile(values, 0.5));
      return { label, spread: medians.length > 1 ? Math.max(...medians) - Math.min(...medians) : 0 };
    }).filter((candidate) => candidate.spread > 0);
    candidates.sort((a, b) => b.spread - a.spread);
    return candidates[0] || null;
  }

  function robustnessPaySourceLabel(stream) {
    return { incumbents: "Form 990s", jobAds: "Job postings", combined: "All sources" }[stream] || humanizeCategory(stream);
  }

  function robustnessPayMeasureLabel(spec) {
    if (spec.stream === "jobAds") return "Advertised midpoint";
    if (spec.stream === "combined") return "Base pay + advertised midpoint";
    return { base: "Schedule J base pay", cash: "Part VII reported cash", total: "Total reported pay" }[spec.measure]
      || humanizeCategory(spec.measure);
  }

  function robustnessFilterLabel(spec) {
    if (spec.skipFilters) return "Not reapplied to the matched records";
    const categorical = Number(spec.categoricalFilterCount || 0);
    const numeric = Number(spec.rangeFilterCount || 0);
    if (!categorical && !numeric) return "None";
    return [
      categorical ? categorical + " column" + (categorical === 1 ? "" : "s") : "",
      numeric ? numeric + " range" + (numeric === 1 ? "" : "s") : "",
    ].filter(Boolean).join(" + ") + " retained";
  }

  function robustnessQuantileLabel(key) {
    return { q25: "25th percentile", q50: "Median", q75: "75th percentile" }[key] || key;
  }

  function robustnessPayloadSettingSignature(payload, key) {
    const keys = {
      sample: ["p", "i"],
      distribution: ["g"],
      weighting: ["w", "x", "d", "c"],
      source: ["e"],
      measure: ["m"],
      basis: ["n"],
      filters: ["f", "r"],
    }[key] || [];
    return JSON.stringify(keys.map((token) => (
      payload && Object.hasOwn(payload, token) ? payload[token] : null
    )));
  }

  function robustnessCompactFilterValue(value) {
    const text = humanizeCategory(String(value));
    return text.length > 26 ? text.slice(0, 25).trimEnd() + "…" : text;
  }

  function robustnessPayloadFilterLabel(payload, fallbackSpec) {
    if (fallbackSpec?.skipFilters) return "Not reapplied to the matched records";
    const categoricalLabels = {
      h: "Title", v: "Pay source", t: "Peer group", o: "Focus area",
      l: "Location", a: "Effective Altruism", u: "Structure",
    };
    const rangeLabels = { s: "Salary", e: "Expenses", m: "Score" };
    const categorical = Object.entries(payload?.f || {}).sort(([a], [b]) => a.localeCompare(b)).map(([code, values]) => {
      const selected = Array.isArray(values) ? values : [];
      const preview = selected.slice(0, 2).map(robustnessCompactFilterValue).join(", ");
      const remainder = selected.length > 2 ? " +" + (selected.length - 2) : "";
      return (categoricalLabels[code] || "Filter") + ": " + (preview || "none") + remainder;
    });
    const numeric = Object.entries(payload?.r || {}).sort(([a], [b]) => a.localeCompare(b)).map(([code, range]) => {
      const format = code === "m" ? (value) => String(Number(value).toFixed(0)) : compactMoney;
      const [low, high] = Array.isArray(range) ? range : [];
      return (rangeLabels[code] || "Range") + ": " + format(low) + "–" + format(high);
    });
    return [...categorical, ...numeric].join("; ") || robustnessFilterLabel(fallbackSpec);
  }

  function robustnessPayloadWeightLabel(spec, payload) {
    const details = [];
    const parameters = payload?.x || {};
    if (Object.hasOwn(parameters, "e")) details.push("expense target " + compactMoney(Number(parameters.e)));
    if (Object.hasOwn(parameters, "s")) details.push("staff target " + Number(parameters.s));
    if (Object.hasOwn(parameters, "b")) details.push("expense bandwidth " + Number(parameters.b).toFixed(2) + "×");
    if (Object.hasOwn(parameters, "f")) details.push("staff bandwidth " + Number(parameters.f).toFixed(2) + "×");
    if (Object.hasOwn(parameters, "r")) details.push("recency half-life " + Number(parameters.r).toFixed(1) + " years");
    const categoryEdits = Object.entries(payload?.d || {}).flatMap(([code, values]) => (
      Object.entries(values || {}).map(([category, value]) => {
        const key = URL_WEIGHT_KEYS[code];
        const label = WEIGHT_LABELS[key] || humanizeCategory(key || code);
        return label + " " + robustnessCompactFilterValue(category) + " = " + Number(value).toFixed(2);
      })
    ));
    if (categoryEdits.length) {
      details.push(categoryEdits.slice(0, 2).join(", ") + (categoryEdits.length > 2 ? " +" + (categoryEdits.length - 2) : ""));
    }
    const rowEdits = Array.isArray(payload?.c) ? payload.c.length : 0;
    if (rowEdits) details.push(rowEdits + " row weight " + (rowEdits === 1 ? "edit" : "edits"));
    return [robustnessWeightLabel(spec), ...details].join(" · ");
  }

  function robustnessSettingValue(spec, payload, key) {
    if (key === "sample") {
      const rowChoices = Array.isArray(payload?.i) ? payload.i.length : 0;
      return robustnessSampleLabel(spec.sample)
        + (rowChoices ? " · " + rowChoices + " row " + (rowChoices === 1 ? "choice" : "choices") : "");
    }
    if (key === "distribution") return robustnessFitLabel(spec.fit);
    if (key === "weighting") return robustnessPayloadWeightLabel(spec, payload);
    if (key === "source") return robustnessPaySourceLabel(spec.stream);
    if (key === "measure") return robustnessPayMeasureLabel(spec);
    if (key === "basis") return spec.inflationAdjusted ? "July 2026 USD" : "Original USD";
    if (key === "filters") return robustnessPayloadFilterLabel(payload, spec);
    return "";
  }

  function hideRobustnessTooltip() {
    refs.robustnessTooltip.hidden = true;
    refs.robustnessTooltip.removeAttribute("data-spec-id");
  }

  function positionRobustnessTooltip(event, anchor) {
    if (refs.robustnessTooltip.hidden) return;
    const anchorBounds = anchor.getBoundingClientRect();
    const pointerX = Number.isFinite(event?.clientX) && event.clientX > 0
      ? event.clientX : anchorBounds.left + anchorBounds.width / 2;
    const pointerY = Number.isFinite(event?.clientY) && event.clientY > 0
      ? event.clientY : anchorBounds.top + anchorBounds.height / 2;
    const width = refs.robustnessTooltip.offsetWidth;
    const height = refs.robustnessTooltip.offsetHeight;
    let left = pointerX + 12;
    if (left + width > window.innerWidth - 8) left = pointerX - width - 12;
    let top = pointerY - height - 12;
    if (top < 8) top = pointerY + 12;
    refs.robustnessTooltip.style.left = clamp(left, 8, Math.max(8, window.innerWidth - width - 8)) + "px";
    refs.robustnessTooltip.style.top = clamp(top, 8, Math.max(8, window.innerHeight - height - 8)) + "px";
  }

  function showRobustnessTooltip(event, anchor, result, key, { applies = true } = {}) {
    const tooltip = refs.robustnessTooltip;
    const heading = resultElement("strong", "", result.label);
    const list = document.createElement("dl");
    if (result.kind === "model") {
      for (const [label, value] of [[robustnessQuantileLabel(key), money(result[key])],
        ...(state.modelRobustnessIntervals && result.intervals ? [[`${state.modelCompatibilityLevel}% ${expectationView() ? "estimation" : "percentile"} interval`, result.intervals[key].map(money).join("–")]] : []),
        ["Other pay", result.row.includeHighestOtherPay ? "Yes" : "No"],
        ["Ad ranges", result.row.includeAdvertisedRanges ? "Yes" : "No"],
        ["Training records", result.rowCount]]) {
        const detail = document.createElement("div"); detail.append(resultElement("dt", "", label), resultElement("dd", "", value)); list.append(detail);
      }
      tooltip.replaceChildren(heading, list, resultElement("p", "", applies ? "Select to use this model." : "Current model."));
      tooltip.dataset.specId = result.id; tooltip.hidden = false; positionRobustnessTooltip(event, anchor); return;
    }
    const currentPayload = sharePayload();
    const liveSpec = currentRobustnessSpec();
    liveSpec.categoricalFilterCount = Object.values(liveSpec.filters).filter((values) => values != null).length;
    liveSpec.rangeFilterCount = Object.values(liveSpec.ranges).filter((range) => (
      range && range.min != null && range.max != null && (range.low > range.min || range.high < range.max)
    )).length;
    const addRow = (label, value, settingKey = "") => {
      const row = document.createElement("div");
      const changed = Boolean(applies && settingKey
        && robustnessPayloadSettingSignature(result.applyPayload, settingKey)
          !== robustnessPayloadSettingSignature(currentPayload, settingKey));
      const term = resultElement("dt", "", label);
      if (changed) {
        const marker = resultElement("span", "robustness-change-tag", "Δ");
        marker.setAttribute("aria-label", "Changed from the current view");
        term.append(" ", marker);
      }
      row.dataset.setting = settingKey || "diagnostic";
      row.dataset.changed = String(changed);
      if (changed) row.classList.add("is-changed");
      const detail = document.createElement("dd");
      if (changed) {
        const currentValue = robustnessSettingValue(liveSpec, currentPayload, settingKey);
        const prior = resultElement("del", "robustness-current-value", currentValue);
        const arrow = resultElement("span", "robustness-diff-arrow", "→");
        arrow.setAttribute("aria-hidden", "true");
        const next = resultElement("strong", "robustness-candidate-value", value);
        detail.classList.add("robustness-value-diff");
        detail.setAttribute("aria-label", "Current: " + currentValue + ". Selected: " + value + ".");
        detail.append(prior, arrow, next);
      } else detail.textContent = value;
      row.append(term, detail);
      list.append(row);
    };
    addRow(robustnessQuantileLabel(key), money(result[key]));
    addRow("Sample", robustnessSettingValue(result.spec, result.applyPayload, "sample"), "sample");
    addRow("Distribution", robustnessSettingValue(result.spec, result.applyPayload, "distribution"), "distribution");
    addRow("Weighting", robustnessSettingValue(result.spec, result.applyPayload, "weighting"), "weighting");
    addRow("Pay source", robustnessSettingValue(result.spec, result.applyPayload, "source"), "source");
    addRow("Pay measure", robustnessSettingValue(result.spec, result.applyPayload, "measure"), "measure");
    addRow("Dollar basis", robustnessSettingValue(result.spec, result.applyPayload, "basis"), "basis");
    addRow("Filters", robustnessSettingValue(result.spec, result.applyPayload, "filters"), "filters");
    addRow("Data", result.rowCount + " records · " + result.organizationCount + " organizations · effective n " + result.organizationEffectiveN.toFixed(1));
    const hint = resultElement(
      "p", "",
      applies ? "Δ marks settings that differ. Select to apply this specification." : "This is the current analysis.",
    );
    tooltip.replaceChildren(heading, list, hint);
    tooltip.dataset.specId = result.id;
    tooltip.hidden = false;
    positionRobustnessTooltip(event, anchor);
  }

  function robustnessPointAriaLabel(result, key, applies = true) {
    if (result.kind === "model") return `${result.label}. ${robustnessQuantileLabel(key)} ${money(result[key])}. ${state.modelRobustnessIntervals && result.intervals ? `${state.modelCompatibilityLevel}% ${expectationView() ? "estimation" : "percentile"} interval ${result.intervals[key].map(money).join(" to ")}. ` : ""}${applies ? "Select to apply." : "Current model."}`;
    return result.label + ". " + robustnessQuantileLabel(key) + " " + money(result[key]) + ". "
      + result.rowCount + " records from " + result.organizationCount + " organizations; effective n "
      + result.organizationEffectiveN.toFixed(1) + ". " + (applies ? "Select to apply." : "Current analysis.");
  }

  function applyRobustnessResult(result, key, { restoreFocus = false } = {}) {
    if (result.kind === "model") {
      if (result.status !== "valid") return;
      hideRobustnessTooltip();
      selectModelComparisonMethod(result.id, { focus: false });
      refs.robustnessStatus.textContent = `Applied ${result.label}.`;
      if (restoreFocus) requestAnimationFrame(() => refs.robustnessResults.querySelector(
        `.robustness-spec-point[data-spec-id="${result.id}"][data-quantile="${key}"]`)?.focus({ preventScroll: true }));
      return;
    }
    if (result.status !== "valid" || !result.applyPayload) return;
    hideRobustnessTooltip();
    const applied = applyAnalysisPayloadTransaction(result.applyPayload, result.spec.position);
    if (!applied.ok) {
      refs.robustnessStatus.textContent = "This specification could not be applied; the prior analysis was restored.";
      console.warn("Unable to apply robustness specification", applied.error);
      return;
    }
    runRobustnessAnalysis();
    refs.robustnessStatus.textContent = "Applied " + result.label + " and refreshed the robustness check.";
    if (restoreFocus) requestAnimationFrame(() => {
      refs.robustnessResults.querySelector(
        '.robustness-spec-point[data-spec-id="' + result.id + '"][data-quantile="' + key + '"]',
      )?.focus({ preventScroll: true });
    });
  }

  function robustnessPointPositions(results, key, x, y) {
    const candidates = [-8, -4, 0, 4, 8].flatMap((dx) => (
      [-10, -5, 0, 5, 10].map((dy) => ({ dx, dy, displacement: dx ** 2 + dy ** 2 }))
    )).sort((a, b) => a.displacement - b.displacement);
    const placed = [];
    return results.map((result) => {
      const baseX = x(result[key]);
      const scored = candidates.map((candidate) => {
        const pointX = baseX + candidate.dx;
        const pointY = y + candidate.dy;
        const nearest = placed.length ? Math.min(...placed.map((point) => (
          Math.hypot(point.x - pointX, point.y - pointY)
        ))) : Infinity;
        return { ...candidate, x: pointX, y: pointY, nearest };
      });
      const selected = scored.find((candidate) => candidate.nearest >= 8)
        || scored.sort((a, b) => b.nearest - a.nearest || a.displacement - b.displacement)[0];
      const point = { result, x: selected.x, y: selected.y };
      placed.push(point);
      return point;
    });
  }

  function robustnessChart(report, descriptionId) {
    const valid = report.core.filter((result) => result.status === "valid");
    if (!valid.length) return resultElement("p", "robustness-warning", report.kind === "model" ? "Enter valid profile inputs to compare predictions." : "No core specification met the minimum peer-set requirements.");
    const width = Math.max(300, Math.floor(refs.robustnessResults.getBoundingClientRect().width || 720));
    const showIntervals = report.kind === "model" && state.modelRobustnessIntervals;
    const rowHeight = showIntervals ? valid.length * 12 + 22 : 28;
    const locationOnly = report.kind === "model" && expectationView();
    const height = showIntervals ? rowHeight * (locationOnly ? 1 : 3) + 40 : locationOnly ? 76 : 132;
    const margin = { left: width < 420 ? 54 : 64, right: width < 420 ? 8 : 14, top: 8, bottom: 24 };
    const keys = locationOnly ? [["q50", "Median"]] : [
      ["q25", "P25"], ["q50", "Median"], ["q75", "P75"],
    ];
    const values = valid.flatMap((result) => keys.map(([key]) => result[key]));
    if (showIntervals) valid.forEach((result) => keys.forEach(([key]) => values.push(...result.intervals[key])));
    keys.forEach(([key]) => {
      if (report.current.status === "valid") values.push(report.current[key]);
    });
    let minimum = Math.min(...values);
    let maximum = Math.max(...values);
    if (!(maximum > minimum)) {
      minimum *= 0.95;
      maximum *= 1.05;
    }
    const padding = (maximum - minimum) * 0.04;
    minimum = Math.max(0, minimum - padding);
    maximum += padding;
    const x = (value) => margin.left + ((value - minimum) / (maximum - minimum)) * (width - margin.left - margin.right);
    const svg = svgElement("svg", {
      viewBox: "0 0 " + width + " " + height,
      role: "img",
      "aria-label": "Core robustness ranges for the 25th percentile, median, and 75th percentile",
      "aria-describedby": descriptionId,
    });
    const pointerPoints = [];
    keys.forEach(([key, label], rowIndex) => {
      const rowTargets = [];
      const y = margin.top + 18 + rowIndex * rowHeight;
      const range = robustnessRange(valid, key);
      const labelNode = svgElement("text", { x: margin.left - 8, y: y + 3, "text-anchor": "end", class: "robustness-label" });
      labelNode.textContent = label;
      svg.append(labelNode);
      if (!showIntervals) svg.append(svgElement("line", {
        x1: x(range[0]), x2: x(range[1]), y1: y, y2: y, class: "robustness-range",
      }));
      const positions = showIntervals ? valid.map((result, i) => ({ result, x: x(result[key]), y: y + i * 12 })) : robustnessPointPositions(valid, key, x, y);
      positions.forEach(({ result, x: pointX, y: pointY }) => {
        const target = svgElement("g", {
          class: "robustness-spec-point", tabindex: "-1", role: "button",
          "data-spec-id": result.id, "data-quantile": key,
          "aria-label": robustnessPointAriaLabel(result, key),
          "aria-describedby": "robustness-tooltip",
        });
        if (showIntervals) {
          const interval = result.intervals[key];
          const color = MODEL_FAMILY_COLORS[result.row.method];
          target.append(svgElement("line", { x1: x(interval[0]), x2: x(interval[1]), y1: pointY, y2: pointY,
            class: "robustness-percentile-interval", stroke: color, "stroke-width": 2, opacity: .65,
            "data-low": interval[0], "data-high": interval[1], "data-level": state.modelCompatibilityLevel }));
          interval.forEach((value) => target.append(svgElement("line", { x1: x(value), x2: x(value), y1: pointY - 2, y2: pointY + 2, stroke: color })));
        }
        target.append(
          svgElement("circle", { cx: pointX, cy: pointY, r: 9, class: "robustness-point-hit" }),
          svgElement("circle", { cx: pointX, cy: pointY, r: 3.1, class: "robustness-point" }),
        );
        if (showIntervals) target.querySelector(".robustness-point").style.fill = MODEL_FAMILY_COLORS[result.row.method];
        target.addEventListener("focus", (event) => showRobustnessTooltip(event, target, result, key));
        target.addEventListener("blur", hideRobustnessTooltip);
        target.addEventListener("keydown", (event) => {
          if (!["Enter", " "].includes(event.key)) return;
          event.preventDefault();
          applyRobustnessResult(result, key, { restoreFocus: true });
        });
        rowTargets.push(target);
        pointerPoints.push({ x: pointX, y: pointY, target, result, key, applies: true });
        svg.append(target);
      });
      if (report.current.status === "valid") {
        const centerX = x(report.current[key]);
        const currentY = showIntervals ? positions.find((point) => point.result.id === report.current.id).y : y;
        const target = svgElement("g", {
          class: "robustness-current-point", tabindex: "-1", role: "img",
          "aria-label": robustnessPointAriaLabel(report.current, key, false),
          "aria-describedby": "robustness-tooltip",
        });
        target.append(
          svgElement("circle", { cx: centerX, cy: currentY, r: 9, class: "robustness-point-hit" }),
          svgElement("rect", {
            x: centerX - 4, y: currentY - 4, width: 8, height: 8,
            transform: "rotate(45 " + centerX + " " + currentY + ")", class: "robustness-point is-current",
          }),
        );
        target.addEventListener("focus", (event) => showRobustnessTooltip(event, target, report.current, key, { applies: false }));
        target.addEventListener("blur", hideRobustnessTooltip);
        rowTargets.push(target);
        pointerPoints.unshift({ x: centerX, y: currentY, target, result: report.current, key, applies: false });
        svg.append(target);
      }
      rowTargets.forEach((target, index) => {
        if (index === 0) target.setAttribute("tabindex", "0");
        target.addEventListener("focus", () => {
          rowTargets.forEach((candidate) => candidate.setAttribute("tabindex", candidate === target ? "0" : "-1"));
        });
        target.addEventListener("keydown", (event) => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          const currentIndex = rowTargets.indexOf(target);
          const nextIndex = event.key === "Home" ? 0
            : event.key === "End" ? rowTargets.length - 1
              : (currentIndex + (event.key === "ArrowRight" ? 1 : -1) + rowTargets.length) % rowTargets.length;
          rowTargets[nextIndex].focus();
        });
      });
    });
    const axisY = height - margin.bottom;
    svg.append(svgElement("line", { x1: margin.left, x2: width - margin.right, y1: axisY, y2: axisY, class: "robustness-axis" }));
    for (let index = 0; index <= 4; index += 1) {
      const value = minimum + (index / 4) * (maximum - minimum);
      const xPosition = x(value);
      svg.append(svgElement("line", { x1: xPosition, x2: xPosition, y1: axisY, y2: axisY + 4, class: "robustness-axis" }));
      const label = svgElement("text", { x: xPosition, y: axisY + 14, "text-anchor": "middle", class: "robustness-tick" });
      label.textContent = compactMoney(value);
      svg.append(label);
    }
    let hoveredPoint = null;
    const overlay = svgElement("rect", {
      x: Math.max(0, margin.left - 14), y: Math.max(0, margin.top),
      width: width - margin.left - margin.right + 28,
      height: axisY - margin.top - 2,
      class: "robustness-pointer-overlay", "aria-hidden": "true",
    });
    const nearestPoint = (event) => {
      const matrix = svg.getScreenCTM();
      if (!matrix) return null;
      const point = svg.createSVGPoint();
      point.x = event.clientX;
      point.y = event.clientY;
      const local = point.matrixTransform(matrix.inverse());
      const nearest = pointerPoints.reduce((best, candidate) => {
        const distance = Math.hypot(candidate.x - local.x, candidate.y - local.y);
        return !best || distance < best.distance ? { ...candidate, distance } : best;
      }, null);
      return nearest?.distance <= 15 ? nearest : null;
    };
    const setHoveredPoint = (event, point) => {
      if (hoveredPoint?.target !== point?.target) {
        hoveredPoint?.target.classList.remove("is-hovered");
        point?.target.classList.add("is-hovered");
        hoveredPoint = point;
        if (point) showRobustnessTooltip(event, point.target, point.result, point.key, { applies: point.applies });
        else hideRobustnessTooltip();
      } else if (point) positionRobustnessTooltip(event, point.target);
      overlay.classList.toggle("is-actionable", Boolean(point?.applies));
    };
    overlay.addEventListener("pointermove", (event) => setHoveredPoint(event, nearestPoint(event)));
    overlay.addEventListener("pointerleave", (event) => setHoveredPoint(event, null));
    overlay.addEventListener("click", (event) => {
      const point = nearestPoint(event);
      if (point?.applies) applyRobustnessResult(point.result, point.key);
    });
    svg.append(overlay);
    return svg;
  }

  function appendRobustnessComparison(parent, title, results, note = "") {
    if (!results.length) return;
    const section = resultElement("section", "robustness-comparison");
    section.append(resultElement("h3", "", title));
    if (note) section.append(resultElement("p", "result-note", note));
    const list = resultElement("div", "robustness-comparison-list");
    results.forEach((result) => {
      const row = resultElement("div", "robustness-comparison-row");
      row.append(resultElement("span", "", result.label));
      row.append(resultElement("strong", "", result.status === "valid" ? compactMoney(result.q50) : "Unavailable"));
      if (result.warning) row.title = result.warning;
      list.append(row);
    });
    section.append(list);
    parent.append(section);
  }

  function robustnessAuditTable(report, initialState = {}) {
    const initiallyOpen = Boolean(initialState.open);
    const details = resultElement("details", "robustness-audit");
    const all = [...report.core, ...report.source, ...report.measures, ...report.posting, ...report.dollars];
    const collapsedLabel = "View all " + all.length + " specifications";
    const expandedLabel = "Hide all " + all.length + " specifications";
    const summary = resultElement("summary", "", collapsedLabel);
    const wrapperId = "robustness-all-specifications";
    summary.setAttribute("aria-controls", wrapperId);
    summary.setAttribute("aria-expanded", "false");
    details.append(summary);
    const wrapper = resultElement("div", "robustness-table-wrap");
    wrapper.id = wrapperId;
    wrapper.tabIndex = 0;
    wrapper.setAttribute("aria-label", "All robustness specifications; scroll to see every column and row");
    wrapper.scrollTop = Number(initialState.scrollTop || 0);
    wrapper.scrollLeft = Number(initialState.scrollLeft || 0);
    const table = resultElement("table", "robustness-table");
    const caption = resultElement("caption", "sr-only", "All robustness specifications and results");
    table.append(caption);
    const thead = document.createElement("thead");
    const header = document.createElement("tr");
    const modelReport = report.kind === "model";
    (modelReport ? ["Method", "Base only", "Categories", "Other pay", "Ad ranges", "P25", "Median", "P75", "Records", "Warning"]
      : ["Family", "Specification", "P25", "Median", "P75", "Records", "Orgs", "Org. eff. n", "Max org. share", "Warning"]).forEach((label) => {
      const cell = document.createElement("th");
      cell.scope = "col";
      cell.textContent = label;
      header.append(cell);
    });
    thead.append(header);
    table.append(thead);
    const tbody = document.createElement("tbody");
    all.forEach((result) => {
      const row = document.createElement("tr");
      if (result.status !== "valid") row.classList.add("is-invalid");
      const values = modelReport ? [modelFamilyLabel(result.row), result.row.baseOnly ? "Yes" : "No", result.row.includeCategories ? "Yes" : "No", result.row.includeHighestOtherPay ? "Yes" : "No",
        result.row.includeAdvertisedRanges ? "Yes" : "No",
        ...["q25", "q50", "q75"].map((key) => result.status === "valid" ? compactMoney(result[key]) : "—"),
        result.rowCount, result.warning] : [
        result.family, result.label,
        result.status === "valid" ? compactMoney(result.q25) : "—",
        result.status === "valid" ? compactMoney(result.q50) : "—",
        result.status === "valid" ? compactMoney(result.q75) : "—",
        result.rowCount, result.organizationCount, result.organizationEffectiveN.toFixed(1),
        (result.maximumOrganizationShare * 100).toFixed(1) + "%", result.warning || "",
      ];
      values.forEach((value, index) => {
        const isLabel = index === (modelReport ? 0 : 1);
        const cell = document.createElement(isLabel ? "th" : "td");
        if (isLabel) cell.scope = "row";
        cell.textContent = value;
        if (index >= 2 && index <= 8) cell.classList.add("is-number");
        row.append(cell);
      });
      tbody.append(row);
    });
    table.append(tbody);
    wrapper.append(table);
    details.append(wrapper);
    const syncDisclosureState = () => {
      summary.textContent = details.open ? expandedLabel : collapsedLabel;
      summary.setAttribute("aria-expanded", String(details.open));
    };
    details.open = initiallyOpen;
    syncDisclosureState();
    let suppressInitialToggle = initiallyOpen;
    details.addEventListener("toggle", () => {
      syncDisclosureState();
      if (suppressInitialToggle) {
        suppressInitialToggle = false;
        return;
      }
      if (details.open) {
        requestAnimationFrame(() => wrapper.scrollIntoView({ block: "nearest", inline: "nearest" }));
      }
    });
    return details;
  }

  function renderRobustnessReport() {
    hideRobustnessTooltip();
    const previousAudit = refs.robustnessResults.querySelector(".robustness-audit");
    const previousAuditWrapper = previousAudit?.querySelector(".robustness-table-wrap");
    const auditState = {
      open: Boolean(previousAudit?.open),
      scrollTop: previousAuditWrapper?.scrollTop || 0,
      scrollLeft: previousAuditWrapper?.scrollLeft || 0,
      wrapperFocused: document.activeElement === previousAuditWrapper,
      summaryFocused: document.activeElement === previousAudit?.querySelector("summary"),
      panelScrollTop: refs.resultsPanel.scrollTop,
    };
    const measuredWidth = Math.round(refs.robustnessResults.getBoundingClientRect().width || 0);
    if (measuredWidth) robustnessResultWidth = measuredWidth;
    refs.robustnessResults.replaceChildren();
    if (!robustnessReport) return;
    const report = robustnessReport;
    const validCore = report.core.filter((result) => result.status === "valid");
    const summary = resultElement("div", "robustness-summary");
    [
      ["P25 range", robustnessRangeLabel(robustnessRange(validCore, "q25"))],
      ["Median range", robustnessRangeLabel(robustnessRange(validCore, "q50"))],
      ["P75 range", robustnessRangeLabel(robustnessRange(validCore, "q75"))],
      [report.kind === "model" ? "Usable models" : "Usable core specs", validCore.length + " / " + report.core.length],
    ].forEach(([label, value]) => {
      const item = document.createElement("div");
      item.append(resultElement("span", "", label), resultElement("strong", "", value));
      summary.append(item);
    });
    refs.robustnessResults.append(summary);
    const figure = resultElement("section", "robustness-figure");
    figure.append(resultElement("h3", "", "Comparable specification range"));
    const chartDescription = resultElement(
      "p", "sr-only",
      "Across usable core specifications, the 25th percentile ranges from " + robustnessRangeLabel(robustnessRange(validCore, "q25"))
        + ", the median ranges from " + robustnessRangeLabel(robustnessRange(validCore, "q50"))
        + ", and the 75th percentile ranges from " + robustnessRangeLabel(robustnessRange(validCore, "q75"))
        + ". The current salary specification is " + (report.current.status === "valid"
          ? compactMoney(report.current.q25) + ", " + compactMoney(report.current.q50) + ", and " + compactMoney(report.current.q75)
            + ", respectively, based on " + report.current.rowCount + " records from " + report.current.organizationCount + " organizations."
          : "unavailable."),
    );
    chartDescription.id = "robustness-chart-description";
    figure.append(chartDescription, robustnessChart(report, chartDescription.id));
    refs.robustnessResults.append(figure);
    const driver = report.kind === "model" ? null : robustnessLargestDriver(report);
    if (driver) {
      refs.robustnessResults.append(resultElement(
        "p", "result-note",
        "Largest typical median shift among the varied core choices: " + driver.label + " (" + compactMoney(driver.spread) + "). The dark diamond is the current salary specification.",
      ));
    }
    const comparisons = resultElement("div", "robustness-comparisons");
    appendRobustnessComparison(
      comparisons, "Pay-source check", report.source,
      "All four use Recommended peers, a lognormal fit, and equal base influence. Different evidence types do not expand the core range.",
    );
    appendRobustnessComparison(
      comparisons, "Reported-pay measure check", report.measures,
      "Base, reported cash, and total pay use the same Form 990 records with all three measures available.",
    );
    appendRobustnessComparison(
      comparisons, "Job-posting range check", report.posting,
      "Lower bounds, midpoints, and upper bounds use the same job postings.",
    );
    appendRobustnessComparison(
      comparisons, "Dollar-basis check", report.dollars,
      "Adjusted and original dollars use the same records and are not combined into one range.",
    );
    if (comparisons.childElementCount) refs.robustnessResults.append(comparisons);
    const audit = robustnessAuditTable(report, auditState);
    refs.robustnessResults.append(audit);
    const nextSummary = audit.querySelector("summary");
    if (auditState.open) {
      const nextWrapper = audit.querySelector(".robustness-table-wrap");
      const restoreAuditReadingPosition = () => {
        nextWrapper.scrollTop = auditState.scrollTop;
        nextWrapper.scrollLeft = auditState.scrollLeft;
        refs.resultsPanel.scrollTop = auditState.panelScrollTop;
        if (auditState.wrapperFocused) nextWrapper.focus({ preventScroll: true });
        else if (auditState.summaryFocused) nextSummary.focus({ preventScroll: true });
      };
      restoreAuditReadingPosition();
      requestAnimationFrame(restoreAuditReadingPosition);
    } else if (auditState.summaryFocused) nextSummary.focus({ preventScroll: true });
  }

  function updateRobustnessAvailability() {
    const weightingInput = refs.robustnessWeightingOption.querySelector("input");
    const sourceInput = refs.robustnessSourceOption.querySelector("input");
    const postingInput = refs.robustnessPostingOption.querySelector("input");
    const ceo = isCeoPosition();
    const modelView = state.view === "model";
    const robustnessTab = refs.resultsTabs.find((tab) => resultsTabKey(tab) === "robustness");
    const modelDetailsTab = refs.resultsTabs.find((tab) => resultsTabKey(tab) === "model-details");
    robustnessTab.hidden = false;
    modelDetailsTab.hidden = !modelView;
    if (!modelView && activeResultsTab === "model-details") {
      activateResultsTab("quantiles");
    }
    if (modelView && activeResultsTab === "model-details") activateResultsTab("model-details");
    refs.robustnessRun.disabled = false;
    $("#empirical-robustness-options").hidden = modelView;
    $("#empirical-robustness-note").hidden = modelView;
    $("#model-robustness-note").hidden = !modelView;
    $("#model-robustness-interval-option").hidden = !modelView;
    $("#model-robustness-intervals").checked = state.modelRobustnessIntervals;
    $("#model-robustness-note").textContent = `All fitted models at the current profile. Points are salary percentiles; the diamond marks the selected model.${state.modelRobustnessIntervals ? ` Lines show ${state.modelCompatibilityLevel}% estimation intervals for the underlying peer percentiles; colors identify model families.` : " Model differences show sensitivity to the specification."} Select a point to use that model.`;
    if (expectationView()) $("#model-robustness-note").innerHTML = modelMathHtml(`Median estimates of exp(μ) across models; SVR uses fitted log-location.${state.modelRobustnessIntervals ? ` Lines show ${state.modelCompatibilityLevel}% estimation intervals.` : ""} The diamond marks the selected model. Select a point to use that model.`);
    $("#model-robustness-interval-option").lastChild.textContent = expectationView() ? " Show estimation intervals" : " Show percentile uncertainty intervals";
    weightingInput.disabled = !ceo || modelView;
    refs.robustnessWeightingOption.title = ceo ? "" : "Automatic weights are available only for the CEO benchmark.";
    sourceInput.disabled = !ceo || modelView;
    refs.robustnessSourceOption.title = ceo ? "" : positionJobAds().length
      ? "This position has too few job-posting organizations for a stable pay-source comparison."
      : "This position currently has only Form 990 records.";
    postingInput.disabled = !ceo || modelView;
    refs.robustnessPostingOption.title = ceo ? "" : positionJobAds().length
      ? "This position has too few job-posting organizations for a stable lower/midpoint/upper comparison."
      : "No source-validated job-posting ranges are available for this position.";
    if (modelView) {
      if (activeResultsTab === "robustness") runModelRobustnessAnalysis();
      return;
    }
    if (robustnessReport && (robustnessReport.kind === "model" || robustnessReport.positionKey !== state.position)) {
      robustnessReport = null;
      robustnessResultWidth = 0;
      hideRobustnessTooltip();
      refs.robustnessResults.replaceChildren();
      refs.robustnessStatus.textContent = "Run the check to compare the selected alternatives for the current position.";
    }
    if (robustnessReport) {
      const stale = robustnessReport.fingerprint !== analyticalFingerprint();
      refs.robustnessStatus.textContent = stale
        ? "Settings changed since this check was run. Run it again to refresh the results."
        : robustnessCompletionLabel(robustnessReport);
      robustnessReport.current = evaluateRobustnessSpec(currentRobustnessSpec(), {
        id: "current", family: "Current", label: "Current salary specification",
      });
      renderRobustnessReport();
    }
  }

  function writeUrlState() {
    urlSyncScheduled = false;
    if (!urlSyncReady) return;
    const url = new URL(window.location.href);
    if (RP_MODE) url.searchParams.set("profile", "RP");
    const payload = sharePayload();
    if (USE_SEMANTIC_POSITION_ROUTES) {
      url.pathname = positionRoutePath(state.position);
      url.searchParams.delete("position");
    } else {
      url.pathname = STANDALONE_ROUTE_PATH;
      if (state.position === "ceo") url.searchParams.delete("position");
      else url.searchParams.set("position", state.position);
    }
    if (Object.keys(payload).length === 1) url.searchParams.delete("s");
    else url.searchParams.set("s", encodeUrlState(payload));
    history.replaceState(null, "", url);
  }

  function scheduleUrlState() {
    if (!urlSyncReady || urlSyncScheduled) return;
    urlSyncScheduled = true;
    queueMicrotask(writeUrlState);
  }

  function clearUrlState() {
    const url = new URL(window.location.href);
    if (RP_MODE) url.searchParams.set("profile", "RP");
    url.pathname = USE_SEMANTIC_POSITION_ROUTES
      ? positionRoutePath("ceo")
      : STANDALONE_ROUTE_PATH;
    url.searchParams.delete("s");
    url.searchParams.delete("position");
    history.replaceState(null, "", url);
  }

  function finiteNumber(value, fallback, minimum = -Infinity, maximum = Infinity) {
    if (value == null || value === "") return fallback;
    return Number.isFinite(Number(value)) ? clamp(Number(value), minimum, maximum) : fallback;
  }

  function expenseSliderPosition(value) {
    const range = state.ranges.expenses;
    if (value <= range.min) return 0;
    if (value >= range.max) return 1000;
    return Math.round((Math.log(value / range.min) / Math.log(range.max / range.min)) * 1000);
  }

  function syncAxisControls() {
    Object.entries(refs.axisModes).forEach(([axisKey, radios]) => {
      radios.forEach((radio) => { radio.checked = radio.value === state.axisModes[axisKey]; });
    });
    Object.entries(refs.axisScales).forEach(([axisKey, radios]) => {
      radios.forEach((radio) => { radio.checked = radio.value === state.axisScales[axisKey]; });
    });
  }

  function populateModelSelect(select, levels, { includeAverage = true } = {}) {
    select.replaceChildren();
    if (includeAverage) {
      const average = document.createElement("option");
      average.value = "__average__";
      average.textContent = "Average category effect";
      select.append(average);
    }
    levels.forEach((level) => {
      const option = document.createElement("option");
      option.value = level;
      option.textContent = level;
      select.append(option);
    });
  }

  function activeModelCategoryCounts(key) {
    if (key === "ea_relationship") {
      return (["bayesianExact", "gamCategorical"].includes(state.modelMethod) ? PREDICTIVE_MODEL.eaExactCounts : state.modelUseAdRanges ? PREDICTIVE_MODEL.eaCounts : PREDICTIVE_MODEL.eaFilingCounts)
        || PREDICTIVE_MODEL.eaCounts;
    }
    const definition = modelCategoryDefinition(key);
    return (["bayesianExact", "gamCategorical"].includes(state.modelMethod) ? definition?.exactCounts : state.modelUseAdRanges ? definition?.counts : definition?.filingCounts) || definition?.counts;
  }

  function populateModelControls({ normalize = usesModelCategories() } = {}) {
    const definitions = [
      [refs.modelFocus, "focus_area", true],
      [refs.modelEa, "ea_relationship", false],
      [refs.modelOrganizationType, "organization_type", true],
      [refs.modelTitle, "title_group", true],
      [refs.modelLocation, "location_scope", true],
      [refs.modelRemote, "remote_category", true],
      [refs.modelFiscalSponsor, "fiscal_sponsor_category", true],
    ];
    definitions.forEach(([select, key, includeAverage]) => {
      const allLevels = modelCategoryLevels(key);
      const counts = activeModelCategoryCounts(key);
      const supportedLevels = usesModelCategories() && Array.isArray(counts)
        ? allLevels.filter((level, index) => Number(counts[index]) > 0) : allLevels;
      if (normalize && !["__average__", "__mixture__"].includes(state.modelProfile[key]) && !allLevels.includes(state.modelProfile[key])) {
        const reference = MODEL_PROFILE_DEFAULTS[key];
        state.modelProfile[key] = supportedLevels.includes(reference)
          ? reference : includeAverage ? "__average__" : supportedLevels[0] || reference;
      }
      // Switching models must preserve a valid profile, including a category
      // whose effect is prior-only in the selected training cohort.
      if (allLevels.includes(state.modelProfile[key]) && !supportedLevels.includes(state.modelProfile[key])) {
        supportedLevels.push(state.modelProfile[key]);
      }
      populateModelSelect(select, supportedLevels, { includeAverage });
      if (key === "focus_area") {
        const option = document.createElement("option"); option.value = "__mixture__"; option.textContent = "Custom focus shares"; select.append(option);
      }
    });
  }

  function syncModelControls() {
    populateModelControls();
    refs.modelMethod.value = state.modelMethod === "bayesianExact" ? "bayesian" : state.modelMethod;
    refs.modelExpenses.value = state.modelProfile.expenses;
    refs.modelRevenue.value = state.modelProfile.revenue;
    refs.modelStaff.value = state.modelProfile.staff;
    refs.modelHighestOther.value = state.modelProfile.highest_other_base;
    refs.modelFocus.value = state.modelProfile.focus_area;
    refs.modelEa.value = state.modelProfile.ea_relationship;
    refs.modelOrganizationType.value = state.modelProfile.organization_type;
    refs.modelTitle.value = state.modelProfile.title_group;
    refs.modelLocation.value = state.modelProfile.location_scope;
    refs.modelRemote.value = state.modelProfile.remote_category;
    refs.modelFiscalSponsor.value = state.modelProfile.fiscal_sponsor_category;
    $("#model-compatibility-level").value = state.modelCompatibilityLevel;
    $("#model-target").value = state.modelTarget;
    const estimation = isBayesianMethod() ? "Posterior uncertainty in expected log salary, displayed as exp(μ)."
      : state.modelMethod === "gp" ? "Conditional uncertainty in mean log salary, displayed as exp(μ); fitted kernel parameters are held fixed."
        : state.modelMethod === "svr" ? "Bootstrap uncertainty in the fitted log-location, displayed as exp(μ); tuning and preprocessing are held fixed."
          : "Approximate coefficient uncertainty in mean log salary, displayed as exp(μ); preprocessing is held fixed.";
    const predictive = isBayesianMethod() ? "Posterior predictive salary distribution, including parameter uncertainty and residual variation among peers."
      : state.modelMethod === "gp" ? "Conditional predictive salary distribution, including latent-mean uncertainty and peer noise; fitted kernel parameters are held fixed."
        : "Salary distribution at the fitted location with held-out residual calibration. Residual spread combines peer variation and prediction error; estimation is not separately integrated into this curve.";
    const targetHelp = `All models are fitted on log salary. Estimation only: ${estimation} Estimation + peer variation: ${predictive} exp(μ) means exponentiation of the fitted log-location. Expected dollar salary is a separate summary.`;
    $("#model-target-help").dataset.tooltip = targetHelp;
    $("#model-target").title = targetHelp;
    $("#model-target option[value=expectation]").title = estimation;
    $("#model-target option[value=predictive]").title = predictive;
    $("#model-effect-units").value = state.modelEffectUnits;
    $("#model-focus-mixture").hidden = state.modelProfile.focus_area !== "__mixture__";
    if (state.modelProfile.focus_area === "__mixture__" && !state.modelFocusWeights) state.modelFocusWeights = modelCategoryLevels("focus_area").map(() => 0);
    const focusContainer = $("#model-focus-weights");
    if (!focusContainer.children.length) modelCategoryLevels("focus_area").forEach((label, j) => {
      const field = document.createElement("label");
      const title = document.createElement("span"); title.textContent = label;
      const input = document.createElement("input"); input.type = "number"; input.min = "0"; input.max = "100"; input.step = "any"; input.dataset.focusIndex = j;
      input.addEventListener("input", () => {
        state.modelFocusWeights[j] = Number(input.value);
        const total = state.modelFocusWeights.reduce((sum, value) => sum + value, 0);
        $("#model-focus-error").textContent = Math.abs(total - 100) > .01 ? `Shares total ${total.toFixed(1)}%; enter 100%.` : "";
        renderProfileResults(); scheduleUrlState();
      });
      field.append(title, input); focusContainer.append(field);
    });
    focusContainer.querySelectorAll("input").forEach((input, j) => { input.value = state.modelFocusWeights?.[j] || 0; });
    const bayesian = isBayesianMethod();
    const allowsAds = bayesian && state.modelMethod !== "bayesianExact";
    const intercept = state.modelMethod === "intercept";
    refs.modelUseAdRanges.checked = bayesian && state.modelUseAdRanges;
    refs.modelIncludeHighestOtherPay.checked = state.modelIncludeHighestOtherPay;
    refs.modelCategoryInputs.hidden = !usesModelCategories();
    const baseChoice = ["bayesian", "bayesianExact"].includes(state.modelMethod);
    $("#model-base-only").checked = currentModelComparisonRow().baseOnly;
    $("#model-base-only").disabled = !baseChoice;
    $("#model-base-only-field").classList.toggle("is-disabled", !baseChoice);
    refs.modelUseAdRanges.disabled = !allowsAds;
    refs.modelIncludeHighestOtherPay.disabled = intercept;
    refs.modelAdRangesField.classList.toggle("is-disabled", !allowsAds);
    refs.modelHighestOtherField.classList.toggle("is-disabled", intercept);
    [refs.modelExpenses, refs.modelRevenue, refs.modelStaff]
      .forEach((input) => { input.disabled = intercept; });
    refs.modelHighestOther.disabled = intercept || !state.modelIncludeHighestOtherPay;
    const highestOtherValue = Number(state.modelProfile.highest_other_base);
    refs.modelHighestOther.setAttribute("aria-invalid", String(
      !intercept && state.modelIncludeHighestOtherPay
      && (!Number.isFinite(highestOtherValue) || highestOtherValue < MODEL_PROFILE_BOUNDS.highest_other_base[0]
        || highestOtherValue > MODEL_PROFILE_BOUNDS.highest_other_base[1]),
    ));
    const core = RP_MODE ? DATA.rpReference?.coreScale : null;
    refs.modelSettingsNote.textContent = intercept ? "Profile inputs are unused."
      : core ? `RP inputs default to its ${compactMoney(core.expenses)} core budget and ${core.staff} FTE; its 2024 filing reports ${compactMoney(DATA.rpReference.expenses)} consolidated expenses, including sponsored projects.` : "Illustrative inputs: $10M expenses, $10M revenue, 50 employees and $150K highest-other base pay. Category averages are centered model effects, not an average organization. Edit these inputs for your comparison.";
  }

  function syncControlsFromState() {
    refs.position.value = state.position;
    refs.positionSelectedLabel.textContent = positionDefinition().pageLabel;
    refs.stream.value = state.stream;
    refs.measure.value = state.measure;
    refs.sample.value = state.sample;
    refs.dollarBasis.forEach((radio) => { radio.checked = radio.value === (state.inflationAdjusted ? "adjusted" : "nominal"); });
    refs.fit.forEach((radio) => { radio.checked = radio.value === state.fit; });
    syncAxisControls();
    syncModelControls();
    refs.chartColor.value = state.chartColor;
    refs.showContours.checked = state.showContours;
    refs.showJobAdIntervals.checked = state.showJobAdIntervals;
    refs.targetExpense.value = state.targetExpense / 1_000_000;
    refs.targetStaff.value = state.targetStaff;
    refs.expenseBandwidth.value = state.expenseBandwidth;
    refs.staffBandwidth.value = state.staffBandwidth;
    refs.recencyHalfLife.value = state.recencyHalfLife;
    refs.autoTargetEss.value = state.autoTargetEss;
    refs.bins.value = state.bins;
    refs.quantileGranularity.value = state.quantileGranularity;
    refs.customQuantiles.value = state.customQuantiles;
    refs.markCurve.checked = state.markCurve;
    refs.salaryMin.value = state.ranges.salary.low;
    refs.salaryMax.value = state.ranges.salary.high;
    refs.expenseMin.value = expenseSliderPosition(state.ranges.expenses.low);
    refs.expenseMax.value = expenseSliderPosition(state.ranges.expenses.high);
    refs.matchScoreMin.value = state.ranges.matchScore.low;
    refs.matchScoreMax.value = state.ranges.matchScore.high;
    updateRangeLabels();
  }

  function expandCompactUrlState(payload, semanticPosition = "") {
    if (!SUPPORTED_URL_STATE_VERSIONS.includes(payload?.v)) return payload;
    const version = payload.v;
    const custom = {};
    (payload.c || []).forEach(([code, value]) => {
      const row = shareRowCodes.get(String(code));
      if (!row) return;
      const stream = rowStream(row);
      if (!custom[stream]) custom[stream] = [];
      custom[stream].push([row.id, value]);
    });
    const discrete = {};
    Object.entries(payload.d || {}).forEach(([code, values]) => {
      if (URL_WEIGHT_KEYS[code]) discrete[URL_WEIGHT_KEYS[code]] = values;
    });
    const filters = {};
    Object.entries(payload.f || {}).forEach(([code, values]) => {
      if (URL_FILTER_KEYS[code]) filters[URL_FILTER_KEYS[code]] = values;
    });
    return {
      v: 1,
      a: {
        pos: POSITION_BY_KEY.has(semanticPosition)
          ? semanticPosition
          : version >= 6 && POSITION_BY_KEY.has(payload.o) ? payload.o : "ceo",
        s: payload.e ? URL_STREAM_KEYS[payload.e] : version === 2 ? "incumbents" : undefined,
        m: URL_MEASURE_KEYS[payload.m], p: URL_SAMPLE_KEYS[payload.p],
        ia: payload.n !== 1,
        d: URL_FIT_KEYS[payload.g],
        am: payload.a === 1 ? "ratio" : "value",
        vw: payload.l === 2 ? "model" : payload.l === 1 ? "scatter" : "histogram",
        hx: payload.h, sx: payload.j, sy: payload.k, pm: payload.y, mx: payload.mx, xm: payload.u === 1 ? "ratio" : undefined,
        w: [...String(payload.w || "")].map((code) => URL_WEIGHT_KEYS[code]).filter(Boolean),
        te: payload.x?.e, ts: payload.x?.s, eb: payload.x?.b, sb: payload.x?.f, rh: payload.x?.r, ae: payload.x?.a,
        q: URL_QUANTILE_KEYS[payload.q], qq: payload.z,
      },
      d: discrete,
      f: filters,
      r: payload.r,
      i: (payload.i || []).map(([code, selected]) => [shareRowCodes.get(String(code))?.id, selected]).filter(([id]) => id),
      c: custom,
    };
  }

  function restoreUrlState(payload, semanticPosition = "") {
    const sourceVersion = payload?.v;
    const compactVersion = SUPPORTED_URL_STATE_VERSIONS.includes(payload?.v);
    payload = expandCompactUrlState(payload, semanticPosition);
    if (!payload || payload.v !== 1 || typeof payload.a !== "object") throw new Error("Unsupported or incomplete state version.");
    const analysis = payload.a;
    const enumValue = (value, allowed, fallback) => allowed.includes(value) ? value : fallback;
    state.position = enumValue(analysis.pos, [...POSITION_BY_KEY.keys()], "ceo");
    // Version 10 changed the CEO stream, fit and expense-range defaults.
    const legacyDefaults = sourceVersion < 10;
    const fallbackStream = sourceVersion === 1 ? "incumbents" : legacyDefaults ? "combined" : defaultPositionStream(state.position);
    state.stream = enumValue(analysis.s, ["incumbents", "jobAds", "combined"], fallbackStream);
    if (!isCeoPosition() && !positionJobAds().length) state.stream = "incumbents";
    state.measure = enumValue(analysis.m, ["base", "cash", "total"], positionDefinition().defaultMeasure);
    state.inflationAdjusted = analysis.ia !== false;
    if (state.stream === "combined") state.measure = positionDefinition().defaultMeasure;
    state.sample = enumValue(analysis.p, ["primary", "sensitivity", "clean", "tierA", "observed"], state.sample);
    state.fit = enumValue(analysis.d, ["empirical", "lognormal", "gamma"], legacyDefaults ? LEGACY_DEFAULT_FIT : DEFAULT_FIT);
    const validWeights = [...DISCRETE_WEIGHT_KEYS, "comparability", "size", "staff", "recency", "streamBalanced"];
    state.weightings = new Set((Array.isArray(analysis.w) ? analysis.w : []).filter((value) => validWeights.includes(value)));
    if (state.weightings.has("comparability")) {
      const preserveStreamBalance = state.weightings.has("streamBalanced");
      state.weightings = new Set(["comparability"]);
      if (preserveStreamBalance) state.weightings.add("streamBalanced");
    }
    if (!isCeoPosition()) {
      state.weightings.delete("comparability");
      state.weightings.delete("streamBalanced");
    }
    if (!paySourceWeightingAvailable()) state.weightings.delete("sourceType");
    state.targetExpense = finiteNumber(analysis.te, state.targetExpense, 1_000_000, 100_000_000);
    state.targetStaff = finiteNumber(analysis.ts, state.targetStaff, 1, 1000);
    state.expenseBandwidth = finiteNumber(analysis.eb, state.expenseBandwidth, 0.2, 1.5);
    state.staffBandwidth = finiteNumber(analysis.sb, state.staffBandwidth, 0.2, 1.5);
    state.recencyHalfLife = finiteNumber(analysis.rh, state.recencyHalfLife, 1, 12);
    state.autoTargetEss = Math.round(finiteNumber(analysis.ae, state.autoTargetEss, 20, 60));
    state.bins = Math.round(finiteNumber(analysis.b, state.bins, 2, 200));
    state.autoBins = compactVersion;
    state.view = enumValue(analysis.vw, ["histogram", "scatter", "model"], state.view);
    state.scatterPlotMode = analysis.mx ? "matrix" : "bivariate";
    state.scatterMatrix = {
      mode: enumValue(analysis.mx?.mode, ["mixed", "mixed-reverse", "pairs", "heatmap"], "mixed"),
      correlation: enumValue(analysis.mx?.correlation, ["pearson", "spearman"], "spearman"),
      scale: enumValue(analysis.mx?.scale, ["log", "linear"], "log"),
      features: Array.isArray(analysis.mx?.features) ? [...new Set(analysis.mx.features)].filter((key) => Object.hasOwn(numericVariables, key) || ["scatterX", "scatterY"].includes(key)) : ["salary", "expenses", "revenue", "staff"],
    };
    if (state.view === "model" && !isCeoPosition()) state.view = "histogram";
    state.modelMethod = ({ i: "intercept", l: "linear", g: "gam", c: "gamCategorical", a: "bayesianGam", e: "bayesianExact", s: "svr", p: "gp" })[analysis.pm?.m] || "bayesian";
    state.modelUseAdRanges = isBayesianMethod() && state.modelMethod !== "bayesianExact" && analysis.pm?.d === 1;
    state.modelIncludeHighestOtherPay = analysis.pm?.x !== 0;
    state.modelCompatibilityLevel = finiteNumber(analysis.pm?.u, 89, 50, 99);
    state.modelTarget = analysis.pm?.target === "e" ? "expectation" : "predictive";
    state.modelEffectUnits = analysis.pm?.v === "l" ? "log" : "percent";
    state.modelRobustnessIntervals = analysis.pm?.ui === 1;
    const focusWeights = analysis.pm?.j;
    state.modelFocusWeights = Array.isArray(focusWeights) && focusWeights.length === modelCategoryLevels("focus_area").length
      && focusWeights.every((value) => Number.isFinite(value) && value >= 0 && value <= 100) ? focusWeights : null;
    state.modelProfile = { ...MODEL_PROFILE_DEFAULTS };
    Object.entries(MODEL_PROFILE_URL_FIELDS).forEach(([key, code]) => {
      if (!Object.hasOwn(analysis.pm || {}, code)) return;
      const value = analysis.pm[code];
      if (MODEL_CATEGORY_KEYS.includes(key)) {
        state.modelProfile[key] = decodeModelCategory(key, value, MODEL_PROFILE_DEFAULTS[key]);
      } else {
        const [minimum, maximum] = MODEL_PROFILE_BOUNDS[key];
        state.modelProfile[key] = finiteNumber(value, MODEL_PROFILE_DEFAULTS[key], minimum, maximum);
      }
    });
    const restoredAxisMode = enumValue(analysis.am, ["value", "ratio"], "value");
    state.axisModes = { histogram: "value", scatterX: "value", scatterY: "value" };
    state.axisScales = { histogram: "linear", scatterX: "log", scatterY: "linear" };
    if (sourceVersion === 1 || sourceVersion === 4) {
      Object.keys(state.axisModes).forEach((axisKey) => { state.axisModes[axisKey] = restoredAxisMode; });
    } else state.axisModes[state.view === "scatter" ? "scatterY" : "histogram"] = restoredAxisMode;
    const decodeExpression = (encoded, fallback) => {
      if (Array.isArray(encoded) && encoded.length === 2) {
        const numerator = decodeVariableKey(encoded[0]);
        const denominator = decodeVariableKey(encoded[1]);
        if (numericVariables[numerator] && numericVariables[denominator]) return { numerator, denominator };
        return fallback;
      }
      if (typeof encoded !== "string") return fallback;
      if (encoded.length === 2 && URL_VARIABLE_KEYS[encoded[0]] && URL_VARIABLE_KEYS[encoded[1]]) {
        return { numerator: URL_VARIABLE_KEYS[encoded[0]], denominator: URL_VARIABLE_KEYS[encoded[1]] };
      }
      return fallback;
    };
    state.histogramAxis = decodeExpression(analysis.hx, state.histogramAxis);
    state.scatterXAxis = decodeExpression(analysis.sx, state.scatterXAxis);
    state.scatterYAxis = decodeExpression(analysis.sy, state.scatterYAxis);
    if (analysis.mx) state.axisModes.scatterX = enumValue(analysis.mx.xMode, ["value", "ratio"], "value");
    else if (analysis.xm === "ratio") state.axisModes.scatterX = "ratio";
    if (analysis.x && numericVariables[analysis.x]) state.scatterXAxis.numerator = analysis.x;
    normalizeAxisExpressions();
    Object.keys(state.axisScales).forEach((axisKey) => { state.axisScales[axisKey] = recommendedAxisScale(axisKey); });
    state.chartColor = enumValue(
      analysis.c,
      ["tier", "topic", "eaAffinity", "sourceType", "titleGroup", "structure", "remoteCategory", "fiscalSponsorCategory"],
      state.chartColor,
    );
    state.showContours = analysis.co !== 0;
    state.quantileGranularity = enumValue(analysis.q, ["quintiles", "deciles", "percentiles", "custom"], state.quantileGranularity);
    state.customQuantiles = typeof analysis.qq === "string" ? analysis.qq : state.customQuantiles;
    state.markCurve = analysis.qm !== 0;
    state.sortKey = typeof analysis.sk === "string" ? analysis.sk : state.sortKey;
    state.sortDirection = analysis.sd === "desc" ? "desc" : "asc";
    state.filters = Object.fromEntries(Object.keys(state.filters).map((key) => [key, Array.isArray(payload.f?.[key]) ? new Set(payload.f[key].map(String)) : null]));
    state.discreteWeights = {};
    Object.entries(payload.d || {}).forEach(([key, overrides]) => {
      if (!DISCRETE_WEIGHT_KEYS.includes(key) || !overrides || typeof overrides !== "object") return;
      const values = ensureDiscreteWeights(key);
      Object.entries(overrides).forEach(([category, value]) => { values[category] = finiteNumber(value, defaultDiscreteWeight(key, category), 0, 10); });
    });
    Object.keys(modifiedWeightIds).forEach((stream) => {
      modifiedWeightIds[stream].clear();
      (payload.c?.[stream] || []).forEach(([id, value]) => {
        if (!customWeights[stream].has(id)) return;
        customWeights[stream].set(id, finiteNumber(value, 1, 0, 10));
        modifiedWeightIds[stream].add(id);
      });
    });
    applyPreset();
    configureRanges();
    const salaryRange = payload.r?.s;
    const expenseRange = payload.r?.e;
    const matchScoreRange = payload.r?.m;
    if (Array.isArray(salaryRange) && salaryRange.length === 2) {
      state.ranges.salary.low = finiteNumber(salaryRange[0], state.ranges.salary.min, state.ranges.salary.min, state.ranges.salary.max);
      state.ranges.salary.high = finiteNumber(salaryRange[1], state.ranges.salary.max, state.ranges.salary.low, state.ranges.salary.max);
    }
    if (Array.isArray(expenseRange) && expenseRange.length === 2) {
      state.ranges.expenses.low = finiteNumber(expenseRange[0], state.ranges.expenses.min, state.ranges.expenses.min, state.ranges.expenses.max);
      state.ranges.expenses.high = finiteNumber(expenseRange[1], state.ranges.expenses.max, state.ranges.expenses.low, state.ranges.expenses.max);
    } else if (legacyDefaults) {
      state.ranges.expenses.low = state.ranges.expenses.min;
      state.ranges.expenses.high = state.ranges.expenses.max;
    }
    if (Array.isArray(matchScoreRange) && matchScoreRange.length === 2) {
      state.ranges.matchScore.low = finiteNumber(matchScoreRange[0], state.ranges.matchScore.min, state.ranges.matchScore.min, state.ranges.matchScore.max);
      state.ranges.matchScore.high = finiteNumber(matchScoreRange[1], state.ranges.matchScore.max, state.ranges.matchScore.low, state.ranges.matchScore.max);
    }
    (payload.i || []).forEach(([id, selected]) => {
      const row = rows().find((candidate) => candidate.id === id);
      if (row) rowInclusion(row).set(id, selected === 1);
    });
    syncControlsFromState();
  }

  function renderAll() {
    updateHeadings();
    renderWeightProfiles();
    renderChart();
    renderQuantiles();
    renderTable();
    renderScenarioComparison();
    updateRobustnessAvailability();
    scheduleUrlState();
  }

  function reset() {
    const resumeUrlSync = urlSyncReady;
    urlSyncReady = false;
    activeScenarioId = "";
    Object.assign(state, {
      position: "ceo", stream: defaultPositionStream("ceo"), measure: "base", inflationAdjusted: true, sample: "primary", fit: DEFAULT_FIT, weightings: new Set(), discreteWeights: {}, autoTargetEss: 35,
      targetExpense: WEIGHT_TARGET.expenses, targetStaff: WEIGHT_TARGET.staff, expenseBandwidth: 0.7, staffBandwidth: 0.7, recencyHalfLife: 4,
      bins: 20, autoBins: true, view: "histogram",
      axisModes: { histogram: "value", scatterX: "value", scatterY: "value" },
      axisScales: { histogram: "linear", scatterX: "log", scatterY: "linear" },
      histogramAxis: { numerator: "salary", denominator: "expenses" },
      scatterXAxis: { numerator: "expenses", denominator: "staff" },
      scatterYAxis: { numerator: "salary", denominator: "expenses" },
      scatterPlotMode: "bivariate",
      modelRobustnessIntervals: false,
      scatterMatrix: { mode: "mixed", correlation: "spearman", scale: "log", features: ["salary", "expenses", "revenue", "staff"] },
      chartColor: "tier", showContours: true, showJobAdIntervals: true,
      modelCompatibilityLevel: 89, modelEffectUnits: "percent", modelFocusWeights: null, modelTarget: "predictive",
      modelMethod: "bayesian", modelUseAdRanges: false, modelIncludeHighestOtherPay: true,
      modelProfile: { ...MODEL_PROFILE_DEFAULTS },
      quantileGranularity: "quintiles", customQuantiles: "5, 25, 50, 75, 95", markCurve: true,
      sortKey: "tier", sortDirection: "asc",
      filters: {
        title: null, sourceType: null, tier: null, topic: null, location: null,
        eaAffinity: null, structure: null, remoteCategory: null,
        fiscalSponsorCategory: null,
      },
      ranges: {
        salary: { min: null, max: null, low: null, high: null },
        expenses: { min: null, max: null, low: null, high: null },
        matchScore: { min: 0, max: 100, low: 0, high: 100 },
      },
      focusedId: "", hoverQuantile: null,
    });
    Object.entries(allRowsByStream).forEach(([stream, streamRows]) => {
      modifiedWeightIds[stream].clear();
      streamRows.forEach((row) => { inclusion[stream].set(row.id, Boolean(row.defaultIncluded)); customWeights[stream].set(row.id, 1); });
    });
    refs.position.value = state.position; refs.positionSelectedLabel.textContent = positionDefinition().pageLabel;
    refs.stream.value = state.stream; refs.measure.value = state.measure; refs.sample.value = state.sample;
    refs.dollarBasis.forEach((radio) => { radio.checked = radio.value === "adjusted"; });
    refs.fit.forEach((radio) => { radio.checked = radio.value === state.fit; });
    syncAxisControls();
    syncModelControls();
    refs.chartColor.value = state.chartColor; refs.showContours.checked = true; refs.showJobAdIntervals.checked = true;
    refs.targetExpense.value = WEIGHT_TARGET.expenses / 1_000_000; refs.targetStaff.value = WEIGHT_TARGET.staff;
    refs.expenseBandwidth.value = 0.7; refs.staffBandwidth.value = 0.7; refs.recencyHalfLife.value = 4; refs.bins.value = state.bins;
    refs.autoTargetEss.value = 35; refs.autoTargetEssValue.value = 35;
    refs.quantileGranularity.value = "quintiles";
    refs.markCurve.checked = true;
    refs.customQuantiles.value = state.customQuantiles;
    applyPreset(); configureRanges(); buildFilterMenus(); renderWeightControls();
    renderAll();
    clearUrlState();
    urlSyncReady = resumeUrlSync;
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);
  }

  function modelMathHtml(value) {
    return escapeHtml(value).replace(/exp\(μ\)|e\^μ/g, '<var class="math-expression">e<sup>μ</sup></var>');
  }

  function activatePosition(key) {
    if (!POSITION_BY_KEY.has(key)) return;
    state.position = key;
    if (state.view === "model" && key !== "ceo") state.view = "histogram";
    state.stream = defaultPositionStream(key);
    state.measure = positionDefinition().defaultMeasure;
    state.sample = positionDefinition().defaultSample || "primary";
    state.inflationAdjusted = positionDefinition().defaultInflationAdjusted !== false;
    state.focusedId = "";
    state.hoverQuantile = null;
    state.autoBins = true;
    state.discreteWeights = {};
    state.weightings.delete("comparability");
    state.weightings.delete("streamBalanced");
    clearAnalyticalFilters();
    positionRowsForReset().forEach((row) => {
      rowInclusion(row).set(row.id, Boolean(row.defaultIncluded));
      rowCustomWeights(row).set(row.id, 1);
      rowModifiedWeights(row).delete(row.id);
    });
    applyPreset();
    configureRanges();
    buildFilterMenus();
    renderWeightControls();
    syncControlsFromState();
    renderAll();
  }

  refs.resultsTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const key = resultsTabKey(tab);
      activateResultsTab(key);
      if (key === "model-details") requestAnimationFrame(expandResultsPanelForModelDetails);
    });
    tab.addEventListener("keydown", (event) => {
      const key = resultsTabKeyFromKeyboard(event);
      if (!key) return;
      event.preventDefault();
      activateResultsTab(key, { focus: true });
      if (key === "model-details") requestAnimationFrame(expandResultsPanelForModelDetails);
    });
  });
  refs.chartViewTabs.forEach((tab) => {
    tab.addEventListener("click", () => activateChartView(tab.dataset.chartView));
    tab.addEventListener("keydown", (event) => {
      const view = chartViewKeyFromKeyboard(event);
      if (!view) return;
      event.preventDefault();
      activateChartView(view, { focus: true });
    });
  });
  refs.scenarioSave.addEventListener("click", saveCurrentScenario);
  refs.scenarioName.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    saveCurrentScenario();
  });
  refs.scenarioComparison.addEventListener("change", (event) => {
    const id = event.target.dataset.scenarioName;
    if (id) renameSavedScenario(id, event.target.value);
  });
  refs.scenarioComparison.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-scenario-action]");
    if (!button) return;
    const id = button.dataset.scenarioId;
    if (button.dataset.scenarioAction === "apply") applySavedScenario(id);
    if (button.dataset.scenarioAction === "update") updateSavedScenario(id);
    if (button.dataset.scenarioAction === "copy") copySavedScenarioLink(id);
    if (button.dataset.scenarioAction === "remove") removeSavedScenario(id);
  });
  refs.robustnessRun.addEventListener("click", () => {
    refs.robustnessRun.disabled = true;
    refs.robustnessResults.setAttribute("aria-busy", "true");
    refs.robustnessStatus.textContent = "Calculating sensitivity specifications…";
    requestAnimationFrame(() => {
      try {
        runRobustnessAnalysis();
        expandResultsPanelForRobustness();
      } catch (error) {
        refs.robustnessStatus.textContent = "The robustness check stopped because an analysis specification was invalid.";
        console.error("Unable to run robustness analysis", error);
      } finally {
        refs.robustnessRun.disabled = false;
        refs.robustnessResults.removeAttribute("aria-busy");
      }
    });
  });
  window.addEventListener("storage", (event) => {
    if (event.key !== SCENARIO_STORAGE_KEY) return;
    loadSavedScenarios();
    renderScenarioComparison();
  });

  refs.position.addEventListener("change", () => activatePosition(refs.position.value));
  $("#position-menu-trigger").addEventListener("click", () => {
    if ($("#position-menu").hidden) openPositionMenu(); else closePositionMenu();
  });
  $("#position-menu").addEventListener("click", (event) => {
    const button = event.target.closest("[data-position-key]");
    if (!button) return;
    activatePosition(button.dataset.positionKey);
    closePositionMenu({ focus: true });
  });
  $("#position-menu").addEventListener("keydown", (event) => {
    if (event.key === "Escape") { event.preventDefault(); closePositionMenu({ focus: true }); return; }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const choices = [...$("#position-menu").querySelectorAll("button, summary")].filter((item) => item.getClientRects().length);
    const index = choices.indexOf(document.activeElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? choices.length - 1
      : (index + (event.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length;
    choices[next].focus();
  });
  document.addEventListener("pointerdown", (event) => {
    if (!event.target.closest("#position-menu, #position-menu-trigger")) closePositionMenu();
  });
  document.addEventListener("focusin", (event) => {
    if (!event.target.closest("#position-menu, #position-menu-trigger")) closePositionMenu();
  });
  refs.stream.addEventListener("change", () => {
    state.stream = refs.stream.value; state.focusedId = ""; state.autoBins = true;
    if (state.stream === "combined") {
      state.measure = positionDefinition().defaultMeasure;
      refs.measure.value = state.measure;
    }
    clearAnalyticalFilters();
    applyPreset(); configureRanges(); buildFilterMenus(); renderWeightControls(); renderAll();
  });
  refs.measure.addEventListener("change", () => {
    state.measure = refs.measure.value; state.focusedId = ""; state.autoBins = true;
    applyPreset(); configureRanges(); renderAll();
  });
  refs.dollarBasis.forEach((radio) => radio.addEventListener("change", () => {
    if (!radio.checked) return;
    const expenseRange = { ...state.ranges.expenses };
    const matchScoreRange = { ...state.ranges.matchScore };
    state.inflationAdjusted = radio.value === "adjusted";
    state.autoBins = true;
    configureRanges();
    state.ranges.expenses = expenseRange;
    state.ranges.matchScore = matchScoreRange;
    refs.expenseMin.value = expenseSliderPosition(expenseRange.low);
    refs.expenseMax.value = expenseSliderPosition(expenseRange.high);
    refs.matchScoreMin.value = matchScoreRange.low;
    refs.matchScoreMax.value = matchScoreRange.high;
    updateRangeLabels();
    renderAll();
  }));
  refs.sample.addEventListener("change", () => { state.sample = refs.sample.value; applyPreset(); renderAll(); });
  refs.fit.forEach((radio) => radio.addEventListener("change", () => { if (radio.checked) { state.fit = radio.value; renderAll(); } }));
  refs.weightingComponents.forEach((input) => input.addEventListener("change", () => {
    if (input.checked && input.value === "comparability") {
      const preserveStreamBalance = state.weightings.has("streamBalanced");
      state.weightings.clear();
      state.weightings.add("comparability");
      if (preserveStreamBalance) state.weightings.add("streamBalanced");
    } else if (input.checked) {
      if (input.value !== "streamBalanced") state.weightings.delete("comparability");
      state.weightings.add(input.value);
    } else state.weightings.delete(input.value);
    renderWeightControls(); renderAll();
  }));
  refs.targetExpense.addEventListener("change", () => { state.targetExpense = clamp(Number(refs.targetExpense.value) || WEIGHT_TARGET.expenses / 1_000_000, 1, 100) * 1_000_000; renderAll(); });
  refs.targetStaff.addEventListener("change", () => { state.targetStaff = clamp(Number(refs.targetStaff.value) || WEIGHT_TARGET.staff, 1, 1000); renderAll(); });
  refs.expenseBandwidth.addEventListener("input", () => { state.expenseBandwidth = Number(refs.expenseBandwidth.value); renderAll(); });
  refs.staffBandwidth.addEventListener("input", () => { state.staffBandwidth = Number(refs.staffBandwidth.value); renderAll(); });
  refs.recencyHalfLife.addEventListener("input", () => { state.recencyHalfLife = Number(refs.recencyHalfLife.value); renderAll(); });
  refs.autoTargetEss.addEventListener("input", () => { state.autoTargetEss = Number(refs.autoTargetEss.value); renderAll(); });
  refs.bins.addEventListener("input", () => { state.autoBins = false; state.bins = Number(refs.bins.value); renderAll(); });
  refs.quantileGranularity.addEventListener("change", () => { state.quantileGranularity = refs.quantileGranularity.value; renderQuantiles(); renderChart(); });
  refs.customQuantiles.addEventListener("input", () => { state.customQuantiles = refs.customQuantiles.value; renderQuantiles(); renderChart(); });
  refs.markCurve.addEventListener("change", () => { state.markCurve = refs.markCurve.checked; renderChart(); });
  refs.modelMethod.addEventListener("change", () => {
    state.modelMethod = ["bayesian", "bayesianGam", "linear", "gam", "gamCategorical", "svr", "gp", "intercept"].includes(refs.modelMethod.value)
      ? refs.modelMethod.value : "bayesian";
    if (!isBayesianMethod() || state.modelMethod === "bayesianExact") state.modelUseAdRanges = false;
    syncModelControls();
    renderAll();
  });
  refs.modelUseAdRanges.addEventListener("change", () => {
    state.modelUseAdRanges = refs.modelUseAdRanges.checked;
    syncModelControls();
    renderAll();
  });
  $("#model-base-only").addEventListener("change", (event) => {
    state.modelMethod = event.target.checked ? "bayesianExact" : "bayesian";
    state.modelUseAdRanges = false; syncModelControls(); renderAll();
  });
  refs.modelIncludeHighestOtherPay.addEventListener("change", () => {
    state.modelIncludeHighestOtherPay = refs.modelIncludeHighestOtherPay.checked;
    syncModelControls();
    renderAll();
  });
  [
    [refs.modelExpenses, "expenses"],
    [refs.modelRevenue, "revenue"],
    [refs.modelStaff, "staff"],
    [refs.modelHighestOther, "highest_other_base"],
  ].forEach(([input, key]) => {
    const [minimum, maximum] = MODEL_PROFILE_BOUNDS[key];
    input.addEventListener("input", () => {
      const value = Number(input.value);
      const valid = input.value !== "" && Number.isFinite(value) && value >= minimum && value <= maximum;
      input.setAttribute("aria-invalid", String(!valid));
      if (!valid) {
        state.modelProfile[key] = null;
        renderProfileResults();
        return;
      }
      state.modelProfile[key] = value;
      renderProfileResults();
      scheduleUrlState();
    });
    input.addEventListener("change", () => {
      const value = Number(input.value);
      state.modelProfile[key] = Number.isFinite(value) && value >= minimum && value <= maximum
        ? value : MODEL_PROFILE_DEFAULTS[key];
      input.value = state.modelProfile[key];
      input.setAttribute("aria-invalid", "false");
      renderAll();
    });
  });
  [
    [refs.modelFocus, "focus_area"], [refs.modelEa, "ea_relationship"],
    [refs.modelOrganizationType, "organization_type"], [refs.modelTitle, "title_group"],
    [refs.modelLocation, "location_scope"], [refs.modelRemote, "remote_category"],
    [refs.modelFiscalSponsor, "fiscal_sponsor_category"],
  ].forEach(([select, key]) => select.addEventListener("change", () => {
    state.modelProfile[key] = select.value;
    if (key === "focus_area" && select.value === "__mixture__" && !state.modelFocusWeights) {
      state.modelFocusWeights = modelCategoryLevels("focus_area").map(() => 0);
    }
    syncModelControls();
    renderAll();
  }));
  $("#model-target").addEventListener("change", (event) => {
    state.modelTarget = event.target.value; state.hoverQuantile = null; renderAll();
  });
  $("#model-compatibility-level").addEventListener("change", (event) => {
    const value = Number(event.target.value);
    state.modelCompatibilityLevel = Number.isFinite(value) && value >= 50 && value <= 99 ? value : 89;
    event.target.value = state.modelCompatibilityLevel;
    renderAll();
  });
  $("#model-effect-units").addEventListener("change", (event) => {
    state.modelEffectUnits = event.target.value === "log" ? "log" : "percent";
    renderAll();
  });
  refs.modelResetProfile.addEventListener("click", () => {
    state.modelProfile = { ...MODEL_PROFILE_DEFAULTS };
    state.modelFocusWeights = null;
    syncModelControls();
    renderAll();
  });
  Object.entries(refs.axisModes).forEach(([axisKey, radios]) => radios.forEach((radio) => radio.addEventListener("change", () => {
    if (!radio.checked) return;
    state.axisModes[axisKey] = radio.value;
    normalizeAxisExpressions(axisKey);
    state.axisScales[axisKey] = recommendedAxisScale(axisKey);
    syncAxisControls();
    if (axisKey === "histogram") state.autoBins = true;
    closeAxisSelector();
    renderAll();
  })));
  Object.entries(refs.axisScales).forEach(([axisKey, radios]) => radios.forEach((radio) => radio.addEventListener("change", () => {
    if (!radio.checked) return;
    state.axisScales[axisKey] = radio.value;
    if (axisKey === "histogram") state.autoBins = true;
    renderAll();
  })));
  refs.axisNumerator.addEventListener("change", () => updateAxisExpression("numerator", refs.axisNumerator.value));
  refs.axisDenominator.addEventListener("change", () => updateAxisExpression("denominator", refs.axisDenominator.value));
  refs.axisSelectorClose.addEventListener("click", closeAxisSelector);
  document.addEventListener("pointerdown", (event) => {
    if (refs.axisSelector.hidden || refs.axisSelector.contains(event.target) || event.target.closest?.(".axis-variable-control")) return;
    closeAxisSelector();
  });
  document.addEventListener("pointerdown", (event) => {
    closeHeaderFilterPopovers({ except: event.target.closest?.(".header-filter-menu details") || null });
  }, true);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    closeAxisSelector();
    hideRobustnessTooltip();
    if (closeHeaderFilterPopovers({ restoreFocus: true })) event.preventDefault();
  });
  refs.chartColor.addEventListener("change", () => { state.chartColor = refs.chartColor.value; renderAll(); });
  $("#scatter-plot-mode").addEventListener("change", (event) => { state.scatterPlotMode = event.target.value; renderAll(); });
  $("#model-joint-drivers").addEventListener("click", () => showJointDrivers(currentModelPrediction()));
  $("#model-robustness-intervals").addEventListener("change", (event) => {
    state.modelRobustnessIntervals = event.target.checked; updateRobustnessAvailability(); scheduleUrlState();
  });
  refs.showContours.addEventListener("change", () => { state.showContours = refs.showContours.checked; renderChart(); });
  refs.showJobAdIntervals.addEventListener("change", () => {
    state.showJobAdIntervals = refs.showJobAdIntervals.checked;
    renderChart();
  });
  refs.salaryMin.addEventListener("input", () => updateRange("salary", "low"));
  refs.salaryMax.addEventListener("input", () => updateRange("salary", "high"));
  refs.expenseMin.addEventListener("input", () => updateRange("expenses", "low"));
  refs.expenseMax.addEventListener("input", () => updateRange("expenses", "high"));
  refs.matchScoreMin.addEventListener("input", () => updateRange("matchScore", "low"));
  refs.matchScoreMax.addEventListener("input", () => updateRange("matchScore", "high"));
  $(".chart-jump").addEventListener("click", () => {
    const analysis = /** @type {HTMLElement} */ (refs.analysisColumn);
    analysis.focus({ preventScroll: true });
    analysis.scrollIntoView({ block: "start" });
  });
  refs.reset.addEventListener("click", reset);
  document.addEventListener("toggle", (event) => {
    if (event.target.matches?.(".header-filter-menu details")) activateHeaderFilterPopover(event.target);
  }, true);
  refs.tableScroll.addEventListener("scroll", alignOpenHeaderFilterPopovers);
  document.addEventListener("change", scheduleUrlState);
  document.addEventListener("input", (event) => {
    if (event.target.matches?.('#model-settings input[type="number"][aria-invalid="true"]')) return;
    scheduleUrlState();
  });
  document.querySelectorAll("thead button[data-sort]").forEach((button) => button.addEventListener("click", () => {
    const key = button.dataset.sort;
    if (state.sortKey === key) state.sortDirection = state.sortDirection === "asc" ? "desc" : "asc";
    else { state.sortKey = key; state.sortDirection = "asc"; }
    renderTable();
    scheduleUrlState();
  }));
  document.addEventListener("input", (event) => {
    if (event.target.matches?.('#model-settings input[type="number"][aria-invalid="true"]')) return;
    recordBenchmarkHistory(historyControlKey(event.target));
  });
  document.addEventListener("change", (event) => {
    recordBenchmarkHistory();
    if (historyCoalesceKey === historyControlKey(event.target)) historyCoalesceKey = "";
  });
  document.addEventListener("click", () => {
    recordBenchmarkHistory();
    historyCoalesceKey = "";
  });
  document.addEventListener("keydown", (event) => {
    const nativeUndo = hasNativeUndo(event.target);
    if (!nativeUndo && !event.altKey && (event.ctrlKey || event.metaKey)) {
      const key = event.key.toLowerCase();
      const direction = key === "z" ? (event.shiftKey ? "redo" : "undo")
        : key === "y" && !event.shiftKey ? "redo" : "";
      if (direction) {
        if (stepBenchmarkHistory(direction)) event.preventDefault();
        return;
      }
    }
    if (nativeUndo) return;
    recordBenchmarkHistory();
    historyCoalesceKey = "";
  });

  initPanelResizers();
  const observer = new ResizeObserver((entries) => {
    const bounds = entries[0]?.contentRect;
    const key = Math.round(bounds?.width || 0) + "x" + Math.round(bounds?.height || 0);
    if (key === chartResizeKey) return;
    chartResizeKey = key;
    cancelAnimationFrame(chartResizeFrame);
    chartResizeFrame = requestAnimationFrame(renderChart);
  });
  observer.observe(refs.chartWrap);
  const robustnessObserver = new ResizeObserver((entries) => {
    const width = Math.round(entries[0]?.contentRect.width || 0);
    if (!robustnessReport || activeResultsTab !== "robustness" || Math.abs(width - robustnessResultWidth) <= 1) return;
    robustnessResultWidth = width;
    cancelAnimationFrame(robustnessResizeFrame);
    robustnessResizeFrame = requestAnimationFrame(renderRobustnessReport);
  });
  robustnessObserver.observe(refs.robustnessResults);
  const tableObserver = new ResizeObserver(scheduleTableStickyOffset);
  tableObserver.observe(refs.tableScroll);
  refs.organizationPreview.addEventListener("pointerenter", () => window.clearTimeout(organizationPreviewHideTimer));
  refs.organizationPreview.addEventListener("pointerleave", scheduleOrganizationPreviewHide);
  populatePositionSelect();
  populateModelControls();
  loadSavedScenarios();
  activateResultsTab("quantiles");
  const initialUrl = new URL(window.location.href);
  const encodedInitialState = initialUrl.searchParams.get("s");
  const pathPosition = positionFromPath(initialUrl.pathname);
  const legacyPosition = initialUrl.searchParams.get("position") || "";
  const semanticPosition = pathPosition && pathPosition !== "ceo"
    ? pathPosition
    : POSITION_BY_KEY.has(legacyPosition) ? legacyPosition : pathPosition;
  if (encodedInitialState || POSITION_BY_KEY.has(semanticPosition)) {
    try {
      restoreUrlState(encodedInitialState ? decodeUrlState(encodedInitialState) : { v: URL_STATE_VERSION }, semanticPosition);
      if (!encodedInitialState && positionDefinition().defaultSample === "observed") {
        state.sample = "observed";
        state.inflationAdjusted = positionDefinition().defaultInflationAdjusted !== false;
        applyPreset();
        configureRanges();
        syncControlsFromState();
      }
    } catch (error) {
      applyPreset();
      configureRanges();
      syncControlsFromState();
      refs.urlStateError.textContent = "This shared analysis link could not be read, so the default settings were loaded.";
      refs.urlStateError.hidden = false;
      console.warn("Unable to restore shared benchmark state", error);
    }
  } else {
    applyPreset();
    configureRanges();
    syncControlsFromState();
  }
  buildFilterMenus();
  renderWeightControls();
  initializeHelpTooltips();
  renderAll();
  if (document.fonts?.ready) document.fonts.ready.then(() => renderChart());
  urlSyncReady = true;
  writeUrlState();
  initializeBenchmarkHistory();
  // The generated role pages share this entry point and its canonical asset directory.
  if (location.protocol !== "file:") import("./tutorial.js");
})();
