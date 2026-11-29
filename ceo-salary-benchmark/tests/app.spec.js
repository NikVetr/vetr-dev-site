const { test, expect } = require("@playwright/test");

// This suite retains the original RP reference/profile fixtures. Generic entry behavior
// and old-link migration are covered separately in profiles.spec.js.
const chartViewTab = (page, view) => page.locator(`[role="tab"][data-chart-view="${view}"]`);

async function pooledOperationsRows(page) {
  return page.evaluate(() => {
    const d = window.CEO_BENCHMARK_DATA;
    const members = d.positionCatalog.find(p => p.key === "operations_leadership").memberPositionKeys;
    const canonical = new Map(Object.values(d.positionObservations).flat().map(r => [r.id, r]));
    return [...new Map(members.flatMap(key => [
      ...d.positionObservations[key],
      ...(d.positionMemberships[key] || []).map(m => ({ ...canonical.get(m.observationId), defaultIncluded: m.defaultIncluded })),
    ]).map(r => [r.id, r])).values()];
  });
}

async function selectChartView(page, view) {
  const tab = chartViewTab(page, view);
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#chart-view-content")).toHaveAttribute("aria-labelledby", `chart-tab-${view}`);
}

// Many interaction checks were written against the pooled filing-and-posting,
// lognormal view that preceded the protocol default.
async function resetToPooledLognormal(page) {
  await page.locator("#reset-settings").click();
  await expect(page.locator("#stream-select")).toHaveValue("incumbents");
  await page.locator("#stream-select").selectOption("combined");
  await page.locator('input[name="distribution"][value="lognormal"]').check();
}

async function showAllExpenses(page) {
  for (const [selector, value] of [["#expense-range-min", "0"], ["#expense-range-max", "1000"]]) {
    await page.locator(selector).evaluate((input, position) => {
      input.value = position;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
  }
  await expect(page.locator("#expense-range-value")).toHaveText("All");
}

test("benchmark interactions and validated sources", async ({ page }) => {
  // The pooled-view resets add several re-renders to this long interaction walk-through.
  test.setTimeout(90_000);
  const errors = [];
  const wikipediaRequests = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://en.wikipedia.org/**", (route) => {
    wikipediaRequests.push(route.request().url());
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ query: { pages: { 1: {
        title: "Center for AI Safety", extract: "A nonprofit organization focused on artificial intelligence safety.",
        fullurl: "https://en.wikipedia.org/wiki/Center_for_AI_Safety",
      } } } }),
    });
  });
  await page.goto("/ceo-salary-benchmark/?profile=RP");

  await expect(page.getByRole("heading", { name: "CEO salary benchmark" })).toBeVisible();
  const defaultCounts = await page.evaluate(() => {
    const data = window.CEO_BENCHMARK_DATA;
    const base = data.incumbents.filter((row) => row.defaultIncluded && row.salary?.base > 0);
    return {
      main: base.filter((row) => row.expenses >= 3e6 && row.expenses <= 35e6).length,
      combined: base.length + data.jobAds.filter((row) => row.defaultIncluded && row.salary?.base > 0).length,
    };
  });
  await expect(page.locator("#stream-select")).toHaveValue("incumbents");
  await expect(page.locator('input[name="distribution"][value="empirical"]')).toBeChecked();
  await expect(page.locator("#expense-range-value")).toHaveText("$3.0M–$35M");
  await expect(page.locator("#stat-n")).toHaveText(String(defaultCounts.main));
  // The remaining checks exercise the pooled filing-and-posting view.
  await page.locator("#stream-select").selectOption("combined");
  await page.locator('input[name="distribution"][value="lognormal"]').check();
  await expect(page.locator("base[data-runtime-app-base]")).toHaveCount(1);
  await expect(page.locator("base[data-runtime-app-base]")).toHaveAttribute(
    "href",
    "http://127.0.0.1:4173/ceo-salary-benchmark/",
  );
  await expect(page.locator("#position-select")).toHaveValue("ceo");
  await expect(page.locator(".settings-panel #position-select")).toHaveCount(0);
  await expect(page.locator("#app-title .title-position-select #position-select")).toHaveCount(1);
  await expect(page.locator("#position-selected-label")).toHaveCSS("color", "rgb(62, 69, 74)");
  await page.locator(".title-position-select").hover();
  await expect(page.locator("#position-selected-label")).toHaveCSS("color", "rgb(45, 104, 133)");
  await page.locator("#position-select").focus();
  await expect(page.locator("#position-selected-label")).toHaveCSS("color", "rgb(45, 104, 133)");
  await expect(page.locator(".app-header .eyebrow")).toHaveText("Rethink Priorities");
  await expect(page.locator(".app-header .subtitle")).toHaveCount(0);
  await expect(page.locator("#archive-status")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "About source and observation counts" })).toHaveCount(0);
  await expect(page.locator(".app-header .header-meta > span")).toHaveCount(1);
  for (const removedLabel of ["Analysis", "Incumbent compensation", "Row-level evidence", "Current weighted distribution"]) {
    await expect(page.getByText(removedLabel, { exact: true })).toHaveCount(0);
  }
  await expect(page.locator(".table-footnote")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Organizations" })).toHaveCount(0);
  await expect(page.locator("#included-count")).toHaveCount(0);
  await expect(page.locator(".table-panel")).toHaveAttribute("aria-label", "Organization pay table");
  const tableHeaders = await page.locator("#organization-table thead th").evaluateAll((headers) => headers.map((header) => {
    const explicitLabel = header.querySelector("button[data-sort], :scope > .sr-only");
    if (explicitLabel) return explicitLabel.textContent.trim();
    return [...header.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent.trim()).join(" ").trim();
  }));
  expect(tableHeaders).toEqual(["Selected", "Organization", "Title", "2026 Adj. Salary", "Expenses", "Staff", "Peer Group", "Focus Area", "CEO market / footprint", "Work Model", "Fiscal Sponsor", "Effective Altruism", "Organization Type", "Year", "Pay Source", "Weight", "Score", "Reported Salary", "Source"]);
  await expect(page.locator('thead button[data-sort="adjustedSalary"] > span > span')).toHaveCount(2);
  await expect(page.locator('thead button[data-sort="reportedSalary"] > span > span')).toHaveCount(2);
  expect(await page.locator("#organization-table .title-column").evaluate((header) => header.getBoundingClientRect().width)).toBeLessThan(140);
  const longTitleCell = page.locator('tr[data-id]:has-text("New Jersey League of Conservation Voters") .title-cell');
  await expect(longTitleCell).toHaveText("Executive Director and Chief Executive Officer");
  const titleWrapping = await longTitleCell.evaluate((cell) => {
    const style = getComputedStyle(cell);
    return {
      whiteSpace: style.whiteSpace,
      fitsWidth: cell.scrollWidth <= cell.clientWidth + 1,
      usesMultipleLines: cell.scrollHeight > Number.parseFloat(style.lineHeight) * 1.5,
    };
  });
  expect(titleWrapping).toEqual({ whiteSpace: "normal", fitsWidth: true, usesMultipleLines: true });
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", "assets/rethink-priorities-favicon.png");
  await expect(page.locator("#stream-select")).toHaveValue("combined");
  await expect(page.locator("#measure-field")).toBeHidden();
  await expect(page.locator('input[name="dollar-basis"][value="adjusted"]')).toBeChecked();
  await expect(page.locator("#price-basis-status")).toHaveText("July 2026 USD");
  await page.getByRole("button", { name: "About inflation adjustment" }).hover();
  await expect(page.locator("#help-tooltip")).toContainText("Bureau of Labor Statistics CPI-U");
  await expect(page.locator("#help-tooltip")).toContainText("CUUR0000SA0");
  await expect(page.locator("#help-tooltip")).toContainText("333.918");
  await expect(page.locator("#stat-n")).toHaveText(String(defaultCounts.combined));
  await expect(page.locator(".bar-block")).toHaveCount(defaultCounts.combined);
  const screenedRosterIntegration = await page.evaluate(() => {
    const incumbents = window.CEO_BENCHMARK_DATA.incumbents.filter((row) => !row.expansionReview);
    const byOrganization = (organization) => incumbents.filter((row) => row.organization === organization);
    return {
      projectHealthyChildren: byOrganization("Project Healthy Children").map((row) => ({
        executive: row.executive, title: row.title, nominalSalary: row.nominalSalary,
        expenses: row.expenses, staff: row.staff, defaultIncluded: row.defaultIncluded,
        cachedSource: row.cachedSource,
      })),
      giveWell: byOrganization("GiveWell").map((row) => ({
        nominalSalary: row.nominalSalary, defaultIncluded: row.defaultIncluded,
      })),
      copenhagen: byOrganization("Copenhagen Consensus Center").map((row) => ({
        nominalSalary: row.nominalSalary, defaultIncluded: row.defaultIncluded,
      })),
      livingPromotions: incumbents
        .filter((row) => row.livingPeerReview && !row.legacyDefaultIncluded && row.defaultIncluded)
        .map((row) => row.organization)
        .sort(),
    };
  });
  expect(screenedRosterIntegration).toEqual({
    projectHealthyChildren: [{
      executive: "FELIX BROOKS-CHURCH", title: "CEO",
      nominalSalary: { base: 97072, cash: 97072, total: 213840 },
      expenses: 5867621, staff: 3, defaultIncluded: true,
      cachedSource: "evidence/original/src-990-ext-project-healthy-children.pdf",
    }],
    giveWell: [{
      nominalSalary: { base: 423600, cash: 424805, total: 463395 },
      defaultIncluded: false,
    }],
    copenhagen: [{
      nominalSalary: { base: 435166, cash: 497770, total: 497770 },
      defaultIncluded: false,
    }],
    livingPromotions: ["Berkeley Existential Risk Initiative", "Foresight Institute"],
  });
  const explainerCoverage = await page.evaluate(() => ({
    definitions: Object.values(window.CEO_BENCHMARK_DATA.categoryExplainers.definitions)
      .reduce((total, field) => total + Object.keys(field).length, 0),
    rows: [...window.CEO_BENCHMARK_DATA.incumbents, ...window.CEO_BENCHMARK_DATA.jobAds]
      .filter((row) => row.categoryProvenance).length,
    filingReviews: window.CEO_BENCHMARK_DATA.incumbents
      .filter((row) => row.observationCategoryProvenance).length,
    packageCounts: window.CEO_BENCHMARK_DATA.categoryExplainers.rationaleCounts,
  }));
  expect(explainerCoverage).toEqual({
    definitions: 280,
    rows: 226,
    filingReviews: 122,
    packageCounts: { reference_selection: 144, form990: 135, job_ad: 33 },
  });
  const wikipediaCoverage = await page.evaluate(() => {
    const rows = [...window.CEO_BENCHMARK_DATA.incumbents, ...window.CEO_BENCHMARK_DATA.jobAds]
      .filter((row) => !row.expansionReview);
    const profiles = new Map(rows.map((row) => [row.organization, {
      title: row.wikipediaTitle,
      url: row.wikipediaUrl,
    }]));
    return {
      organizations: profiles.size,
      mapped: [...profiles.values()].filter((profile) => profile.title && profile.url).length,
      knownUnsafeMappings: ["NumFOCUS", "Sightline Institute", "ideas42", "American Immigration Council"]
        .map((organization) => profiles.get(organization)?.title || ""),
    };
  });
  expect(wikipediaCoverage).toEqual({
    organizations: 189,
    mapped: 100,
    knownUnsafeMappings: ["", "", "", ""],
  });
  const methodologyResponse = await page.request.get("/ceo-salary-benchmark/benchmark/deliverables/category_explainers/methodology_notes.md");
  expect(methodologyResponse.ok()).toBe(true);
  expect(await methodologyResponse.text()).toContain("Classification layers");
  const ssrcClassifications = await page.evaluate(() => {
    const row = window.CEO_BENCHMARK_DATA.incumbents.find((item) => item.organization === "Social Science Research Council");
    return [row.tier, row.categoryProvenance.tier.value, row.observationCategoryProvenance.tier.value];
  });
  expect(ssrcClassifications).toEqual(["A", "A", "B"]);
  await expect(page.locator('input[name="distribution"][value="lognormal"]')).toBeChecked();
  await expect(page.locator(".density-line-outline")).toHaveCount(1);
  await expect(page.locator(".density-line")).toHaveCount(1);
  await expect(page.locator(".density-line-outline")).toHaveAttribute("d", await page.locator(".density-line").getAttribute("d"));
  await expect(page.locator(".density-line-outline")).toHaveCSS("stroke", "rgba(255, 255, 255, 0.96)");
  await expect(page.locator(".rug-line")).toHaveCount(defaultCounts.combined);
  await expect(page.locator(".rp-reference-guide")).toHaveCount(1);
  await expect(page.locator(".rp-chart-marker")).toHaveCount(1);
  await expect(page.locator(".rp-chart-marker image")).toHaveAttribute("href", "assets/rethink-priorities-favicon.png");
  await expect(page.locator(".rp-chart-marker-logo")).toHaveCSS("filter", /drop-shadow/);
  await expect(page.locator(".rp-chart-marker rect")).toHaveCount(0);
  await expect(page.locator("#chart-legend")).not.toContainText("RP reference");
  const rpHistogramPlacement = await page.locator("#salary-chart").evaluate((svg) => {
    const guide = svg.querySelector(".rp-reference-guide");
    const marker = svg.querySelector(".rp-chart-marker");
    const block = svg.querySelector(".bar-block");
    return {
      guideX: Number(guide.getAttribute("x1")),
      markerX: marker.transform.baseVal.consolidate().matrix.e,
      guideBehindBlocks: Boolean(guide.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING),
    };
  });
  expect(Math.abs(rpHistogramPlacement.markerX - rpHistogramPlacement.guideX)).toBeLessThan(0.001);
  expect(rpHistogramPlacement.guideBehindBlocks).toBe(true);
  const rpPercentilesByDistribution = {};
  for (const distribution of ["lognormal", "gamma", "empirical"]) {
    await page.locator(`input[name="distribution"][value="${distribution}"]`).check();
    await page.locator(".rp-chart-marker").hover();
    rpPercentilesByDistribution[distribution] = await page
      .locator('#chart-tooltip dl div:has(dt:text-is("CEO Salary percentile")) dd')
      .textContent();
    expect(rpPercentilesByDistribution[distribution]).toMatch(/^\d+(?:\.\d)? \(#\d+(?:\.5)? \/ \d+\)$/);
  }
  expect(new Set(Object.values(rpPercentilesByDistribution)).size).toBeGreaterThan(1);
  await page.locator('input[name="distribution"][value="lognormal"]').check();
  await expect(page.locator("#salary-chart")).toContainText("Weighted records per bar");
  await expect(page.locator("#quantile-basis")).toHaveText("Estimated from the fitted lognormal curve for CEO Salary");
  await expect(page.getByRole("heading", { name: /^Quantiles/ })).toBeVisible();
  await page.getByRole("button", { name: "About quantiles" }).hover();
  await expect(page.locator("#help-tooltip")).toContainText("50th percentile is the median");
  await expect(page.locator('#quantile-granularity option[value="quintiles"]')).toHaveText("Quintiles");
  await expect(page.locator("#mark-curve")).toBeChecked();
  await expect(page.locator("label:has(#mark-curve)")).toContainText("Mark graph");
  await expect(page.locator(".curve-quantile-tick")).toHaveCount(4);
  await expect(page.locator(".curve-quantile-tick-outline")).toHaveCount(4);
  await expect(page.locator(".curve-quantile-tick-outline").first()).toHaveCSS("stroke", "rgba(255, 255, 255, 0.96)");
  expect(await page.locator(".curve-quantile-tick").evaluateAll((ticks) => ticks.every((tick) => (tick.getAttribute("d").match(/M/g) || []).length === 1))).toBe(true);
  expect(await page.locator(".curve-quantile-tick-outline").evaluateAll((ticks) => ticks.every((tick) => (tick.getAttribute("d").match(/M/g) || []).length === 2))).toBe(true);
  await expect(page.locator(".curve-quantile-mark")).toHaveCount(4);
  await expect(page.locator(".curve-quantile-label.amount").first()).toHaveText(/^\$\d+K$/);
  await expect(page.locator(".curve-quantile-mark").first().locator("text").first()).toHaveCSS("font-size", "10px");
  await expect(page.locator(".curve-quantile-label").first()).toHaveCSS("fill", "rgb(45, 104, 133)");
  await expect(page.locator(".curve-quantile-label.amount").first()).toHaveCSS("fill", "rgb(62, 69, 74)");
  const curveLabelSpacingMatches = await page.locator(".curve-quantile-mark").evaluateAll((marks) => marks.every((mark) => {
    const [percentile, amount] = mark.querySelectorAll("text");
    const percentileBox = percentile.getBBox();
    const amountBox = amount.getBBox();
    const matrix = mark.getScreenCTM();
    const scale = Math.hypot(matrix.c, matrix.d);
    const lineInset = (percentileBox.y + percentileBox.height - amountBox.y) * scale;
    const renderedLineHeight = Math.min(percentileBox.height, amountBox.height) * scale;
    const separation = Number(mark.dataset.lineSeparationPx);
    return lineInset >= 0.5 && lineInset <= 3.25
      && Math.abs(lineInset - Number(mark.dataset.lineInsetPx)) <= 0.35
      && Math.abs(separation - renderedLineHeight * 0.25) <= 0.35;
  }));
  expect(curveLabelSpacingMatches).toBe(true);
  await expect(page.locator("#show-rug")).toHaveCount(0);
  await expect(page.locator(".reference-band")).toHaveCount(0);
  await expect(page.locator(".density-line")).toHaveAttribute("d", /L/);
  await expect(page.locator("#bin-count")).toHaveAttribute("min", "2");
  await expect(page.locator("#bin-count")).toHaveAttribute("max", "200");
  await expect(page.locator('thead button[data-sort="tier"]').locator("xpath=ancestor::th")).toHaveAttribute("aria-sort", "ascending");
  await expect(page.locator("tbody tr[data-id] .tier-cell").first()).toHaveText("Form 990 · closest peers");
  await expect(page.locator("tbody tr[data-id] .tier-cell").nth(1)).toHaveText("Form 990 · closest peers");
  const rpReferenceRow = page.locator("tbody .rp-reference-row");
  await expect(rpReferenceRow).toHaveCount(1);
  await expect(rpReferenceRow).toContainText("Rethink Priorities");
  await expect(rpReferenceRow).toContainText("CEO");
  await expect(rpReferenceRow).toContainText("Form 990");
  await expect(rpReferenceRow).toContainText("$155K");
  await expect(rpReferenceRow).toContainText("$20M");
  await expect(rpReferenceRow).toContainText("2024");
  await expect(rpReferenceRow.locator("td").nth(1)).toHaveText("Rethink Priorities");
  await expect(rpReferenceRow.locator("td").nth(5)).toHaveText("43");
  await expect(rpReferenceRow.locator("td").nth(5)).toHaveAttribute("title", /2023 Form 990 reports 43 individuals employed/);
  for (const cellIndex of [3, 4, 5, 7, 15, 17]) {
    const [referenceAlignment, peerAlignment] = await Promise.all([
      rpReferenceRow.locator("td").nth(cellIndex).evaluate((cell) => getComputedStyle(cell).textAlign),
      page.locator("tbody tr[data-id]").first().locator("td").nth(cellIndex).evaluate((cell) => getComputedStyle(cell).textAlign),
    ]);
    expect(referenceAlignment).toBe(peerAlignment);
  }
  await expect(rpReferenceRow.locator("td")).toHaveCount(19);
  await expect(rpReferenceRow.locator(".source-cell .preview-button")).toHaveCount(1);
  await expect(rpReferenceRow.locator(".source-cell").getByRole("link", { name: /source 1/i })).toHaveText("1 ↗");
  await expect(rpReferenceRow.locator(".source-cell").getByRole("link", { name: /source 2/i })).toHaveText("2 ↗");
  await expect(rpReferenceRow.locator("input")).toHaveCount(0);
  await expect(rpReferenceRow.locator("td").first()).toHaveCSS("color", "rgb(255, 255, 255)");
  await rpReferenceRow.locator(".preview-button").click();
  await expect(page.locator("#dialog-value")).toHaveText("$155,230");
  await expect(page.locator("#dialog-evidence")).toContainText("Schedule J base: $145,826");
  await expect(page.locator("#dialog-evidence")).toContainText("$20,378,936 total functional expenses");
  await expect(page.locator("#dialog-evidence")).toContainText("43 individuals employed");
  await expect(page.locator("#dialog-meta")).toContainText("0 on Part I, line 5");
  await expect(page.locator("#dialog-cached")).toHaveAttribute("href", "evidence/original/src-990-rp-reference.xml");
  await expect(page.locator("#dialog-external")).toHaveAttribute("href", "https://projects.propublica.org/nonprofits/organizations/843896318");
  await expect(page.locator("#dialog-secondary-cached")).toHaveAttribute("href", "evidence/original/src-990-rp-staff-2023.pdf");
  await expect(page.locator("#dialog-secondary-external")).toHaveAttribute("href", "https://rethinkpriorities.org/wp-content/uploads/2024/11/RP-2023-990-No-Schedule-B.pdf");
  await expect(page.locator("#dialog-category-provenance")).toBeHidden();
  await page.locator("#source-dialog").screenshot({ path: "tmp/app-rp-source-preview.png" });
  await page.locator(".dialog-close").click();
  const excludedPostingToggle = page.locator('tr[data-id="SRC-AD-MOST-2025"] .row-toggle');
  await expect(excludedPostingToggle).not.toBeChecked();
  await expect(excludedPostingToggle).toHaveAttribute("title", /not in the recommended peer group.*Select to include it/);
  const excludedPostingRow = page.locator('tr[data-id="SRC-AD-MOST-2025"]');
  await expect(excludedPostingRow.locator("td").nth(11)).toHaveText("Similar work; no documented connection");
  await expect(excludedPostingRow.locator("td").nth(12)).toHaveText("independent nonprofit");
  const postingEnrichmentCoverage = await page.evaluate(() => {
    const rows = window.CEO_BENCHMARK_DATA.jobAds;
    const definitions = window.CEO_BENCHMARK_DATA.categoryExplainers.definitions;
    const missing = rows.filter((row) => [row.eaAffinity, row.structure, row.topic]
      .some((value) => !value || /^(not coded|not extracted|uncoded)$/i.test(value)));
    const missingDefinitions = rows.flatMap((row) => [
      ["ea_relationship", row.eaAffinity],
      ["expected_structure", row.structure],
      ["topic_cluster", row.topic],
    ]).filter(([field, value]) => !definitions[field]?.[value]);
    return {
      rows: rows.length,
      missing: missing.map((row) => row.id),
      missingDefinitions,
      eaValues: [...new Set(rows.map((row) => row.eaAffinity))].sort(),
      topicCount: new Set(rows.map((row) => row.topic)).size,
      enriched: rows.filter((row) => row.categoryEnrichment && row.historicalCategoryProvenance).length,
    };
  });
  expect(postingEnrichmentCoverage).toEqual({
    rows: 40,
    missing: [],
    missingDefinitions: [],
    eaValues: ["EA-adjacent", "functional-only"],
    topicCount: 11,
    enriched: 33,
  });
  for (const [column, cellIndex] of [["expenses", 4], ["staff", 5]]) {
    const centerDifference = await rpReferenceRow.locator("td").nth(cellIndex).evaluate((cell, sortColumn) => {
      const header = document.querySelector(`thead button[data-sort="${sortColumn}"]`).closest("th");
      const cellRect = cell.getBoundingClientRect();
      const headerRect = header.getBoundingClientRect();
      return (cellRect.left + cellRect.width / 2) - (headerRect.left + headerRect.width / 2);
    }, column);
    expect(Math.abs(centerDifference)).toBeLessThan(1);
  }
  await page.locator(".table-scroll").evaluate((element) => { element.scrollTop = 400; });
  const stickyReferenceGap = await rpReferenceRow.locator("td").first().evaluate((cell) => {
    const header = document.querySelector("#organization-table thead").getBoundingClientRect();
    return cell.getBoundingClientRect().top - header.bottom;
  });
  expect(Math.abs(stickyReferenceGap)).toBeLessThan(2);
  await page.locator('thead button[data-sort="expenses"]').evaluate((element) => element.scrollIntoView({ block: "nearest", inline: "center" }));
  await page.locator(".table-panel").screenshot({ path: "tmp/app-sticky-rp-reference.png" });
  await page.locator(".table-scroll").evaluate((element) => { element.scrollTop = 0; element.scrollLeft = 0; });
  expect(await page.locator("#bin-field").evaluate((element) => element.previousElementSibling?.classList.contains("axis-settings"))).toBe(true);
  await expect(page.locator(".method-note")).toHaveCount(0);
  const blockAspect = await page.locator(".bar-block").first().evaluate((element) => {
    return Number(element.getAttribute("width")) / Number(element.getAttribute("height"));
  });
  expect(blockAspect).toBeGreaterThan(0.5);
  expect(blockAspect).toBeLessThan(2);
  const highestBlock = await page.locator(".bar-block").evaluateAll((blocks) => Math.min(...blocks.map((block) => Number(block.getAttribute("y")))));
  expect(highestBlock).toBeGreaterThan(14);
  const densityIsOverlay = await page.locator("#salary-chart").evaluate((svg) => {
    const children = [...svg.children];
    const lastBar = Math.max(...[...svg.querySelectorAll(".bar-block")].map((bar) => children.indexOf(bar)));
    return children.indexOf(svg.querySelector(".density-line")) > lastBar;
  });
  expect(densityIsOverlay).toBe(true);
  const firstHistogramBlock = page.locator(".bar-block").first();
  const restingHistogramFill = await firstHistogramBlock.evaluate((element) => getComputedStyle(element).fill);
  await firstHistogramBlock.hover();
  await expect(firstHistogramBlock).toHaveCSS("filter", "none");
  await expect.poll(() => firstHistogramBlock.evaluate((element) => getComputedStyle(element).fill)).not.toBe(restingHistogramFill);
  await page.locator(".chart-panel").screenshot({ path: "tmp/app-histogram-hover-vector.png" });
  await expect(page.locator(".rug-line.is-highlighted")).toHaveCount(1);
  await expect(page.locator("#chart-tooltip")).toBeVisible();
  await expect(page.locator("#chart-tooltip .chart-tooltip-value strong")).toContainText("$");
  await expect(page.locator("#chart-tooltip dt")).toContainText(["Histogram bar", "CEO Salary percentile", "Peer group", "Pay source", "Similarity score", "Weight in results"]);
  const salaryPercentileDetail = page.locator('#chart-tooltip dl div:has(dt:text-is("CEO Salary percentile")) dd');
  await expect(salaryPercentileDetail).toHaveText(new RegExp(`^\\d+(?:\\.\\d)? \\(#\\d+(?:\\.5)? / ${defaultCounts.combined}\\)$`));
  const lognormalPercentile = await salaryPercentileDetail.textContent();
  await page.locator('input[name="distribution"][value="empirical"]').check();
  await page.locator(".bar-block").first().hover();
  const empiricalPercentile = await salaryPercentileDetail.textContent();
  expect(empiricalPercentile).not.toBe(lognormalPercentile);
  await page.locator('input[name="distribution"][value="lognormal"]').check();
  await expect(page.locator("#chart-tooltip .chart-tooltip-hint")).toContainText("highlight its row");
  await page.locator("#chart-title").hover();
  await expect(page.locator(".rug-line.is-highlighted")).toHaveCount(0);
  await page.locator(".rp-chart-marker").hover();
  await expect(page.locator("#chart-tooltip")).toContainText("Rethink Priorities");
  await expect(page.locator("#chart-tooltip")).toContainText("$155,230");
  await expect(page.locator("#chart-tooltip dt")).toContainText(["CEO Salary percentile", "How this record is used", "Pay source"]);
  await expect(salaryPercentileDetail).toHaveText(new RegExp(`^\\d+(?:\\.\\d)? \\(#\\d+(?:\\.5)? / ${defaultCounts.combined}\\)$`));
  await expect(page.locator("#chart-tooltip")).toContainText("shown for context, not included in results");
  await expect(page.locator("#chart-tooltip")).not.toContainText("Weight in results");
  await expect(page.locator("#chart-tooltip .chart-tooltip-hint")).toContainText("RP reference row");
  await page.locator(".chart-panel").screenshot({ path: "tmp/app-rp-histogram-reference.png" });
  await page.locator("#chart-title").hover();
  const histogramTickLines = await page.locator("#salary-chart").evaluate((svg) => {
    const rug = svg.querySelector(".rug-line");
    const baseline = Number(rug.getAttribute("y1")) - 2;
    return [...svg.querySelectorAll("line:not(.rug-line)")].filter((line) =>
      Number(line.getAttribute("y1")) === baseline && Number(line.getAttribute("y2")) === baseline + 4).length;
  });
  expect(histogramTickLines).toBe(0);
  await expect(page.locator("aside.settings-panel").locator('[data-chart-view]')).toHaveCount(0);
  await expect(page.locator("#chart-view-tabs").locator('[role="tab"][data-chart-view]')).toHaveCount(3);
  await page.locator("#chart-color").selectOption("eaAffinity");
  await expect(page.locator("#color-description")).toContainText("effective altruism");
  expect(new Set(await page.locator(".bar-block").evaluateAll((blocks) => blocks.map((block) => block.getAttribute("fill")))).size).toBeGreaterThan(1);

  await page.locator('input[name="distribution"][value="gamma"]').check();
  await expect(page.locator("#chart-legend")).toContainText("Gamma density");
  await expect(page.locator("#quantile-basis")).toHaveText("Estimated from the fitted gamma curve for CEO Salary");
  await page.locator('input[name="distribution"][value="empirical"]').check();
  await expect(page.locator(".density-line-outline")).toHaveCount(0);
  await expect(page.locator(".density-line")).toHaveCount(0);
  const empiricalMarkCount = await page.locator(".empirical-quantile-mark").count();
  expect(empiricalMarkCount).toBeGreaterThan(0);
  expect(empiricalMarkCount).toBeLessThanOrEqual(4);
  await expect(page.locator(".empirical-quantile-guide")).toHaveCount(empiricalMarkCount);
  await expect(page.locator(".empirical-quantile-label.amount").first()).toHaveText(/^\$\d+K$/);
  await expect(page.locator(".empirical-quantile-label").first()).toHaveCSS("fill", "rgb(45, 104, 133)");
  await expect(page.locator(".empirical-quantile-label.amount").first()).toHaveCSS("fill", "rgb(62, 69, 74)");
  await expect(page.locator(".empirical-quantile-guide").first()).toHaveCSS("stroke-dasharray", "5px, 4px");
  expect(await page.locator(".empirical-quantile-guide").evaluateAll((guides) => guides.every((guide) =>
    Number(guide.getAttribute("y1")) < Number(guide.getAttribute("y2"))))).toBe(true);
  expect(await page.locator("#salary-chart").evaluate((svg) => {
    const guide = svg.querySelector(".empirical-quantile-guide");
    const block = svg.querySelector(".bar-block");
    return Boolean(guide.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING);
  })).toBe(true);
  expect(await page.locator(".empirical-quantile-mark").evaluateAll((marks) => {
    const rectangles = marks.map((mark) => mark.getBoundingClientRect()).sort((a, b) => a.left - b.left);
    return rectangles.every((rectangle, index) => index === 0 || rectangle.left >= rectangles[index - 1].right + 6);
  })).toBe(true);
  expect(await page.locator(".empirical-quantile-mark").evaluateAll((marks) => marks.every((mark) => {
    const percentile = mark.querySelector(".percentile").getBoundingClientRect();
    const amount = mark.querySelector(".amount").getBoundingClientRect();
    const inset = percentile.bottom - amount.top;
    return inset >= 3.8 && inset <= 6.2;
  }))).toBe(true);
  expect(await page.locator(".empirical-quantile-guide").evaluateAll((guides) => guides.every((guide, index) => {
    const amount = document.querySelectorAll(".empirical-quantile-mark .amount")[index].getBoundingClientRect();
    const overlap = guide.getBoundingClientRect().top - amount.bottom;
    return overlap >= -6 && overlap <= 0;
  }))).toBe(true);
  await expect(page.locator("#quantile-basis")).toHaveText("Based on weighted percentiles of the selected records for CEO Salary");
  await page.locator('input[name="distribution"][value="lognormal"]').check();

  await page.getByLabel("Include American Immigration Council").uncheck();
  await expect(page.locator("#stat-n")).toHaveText(String(defaultCounts.combined - 1));
  await expect(page.locator(".bar-block")).toHaveCount(defaultCounts.combined - 1);
  await resetToPooledLognormal(page);

  const cpiContract = await page.evaluate(() => {
    const posting = window.CEO_BENCHMARK_DATA.jobAds.find((row) => row.organization === "Technical Assistance Collaborative");
    return {
      series: window.CEO_BENCHMARK_DATA.cpi.seriesId,
      target: window.CEO_BENCHMARK_DATA.cpi.targetIndex,
      midpoint: posting.nominalSalary.base,
      range: [posting.nominalRange.low, posting.nominalRange.high],
    };
  });
  expect(cpiContract).toEqual({ series: "CUUR0000SA0", target: 333.918, midpoint: 270000, range: [240000, 300000] });
  await page.locator("#stream-select").selectOption("incumbents");
  const caisInflationRow = page.locator('tbody tr[data-id="SRC-990-EXT-CENTER-FOR-AI-SAFETY"]');
  await expect(caisInflationRow.locator(".adjusted-salary-cell")).toHaveText("$335K");
  await expect(caisInflationRow.locator(".reported-salary-cell")).toHaveText("$315K");
  await caisInflationRow.locator(".preview-button").click();
  await expect(page.locator("#dialog-value")).toHaveText("$334,818");
  await expect(page.locator("#dialog-evidence")).toContainText("Schedule J base: $314,534");
  await expect(page.locator("#dialog-secondary-cached")).toBeHidden();
  await expect(page.locator("#dialog-secondary-external")).toBeHidden();
  await page.locator(".dialog-close").click();
  await page.locator('input[name="dollar-basis"][value="nominal"]').check();
  await expect(page.locator("#price-basis-status")).toHaveText("Source-year USD");
  await expect(page.locator("#salary-chart")).toContainText("CEO Salary (Source-year USD)");
  await expect(rpReferenceRow).toContainText("$146K");
  await expect(page.locator(".rp-chart-marker")).toHaveAttribute("aria-label", /\$145,826/);
  await expect(caisInflationRow.locator(".adjusted-salary-cell")).toHaveText("$335K");
  await expect(caisInflationRow.locator(".reported-salary-cell")).toHaveText("$315K");
  await caisInflationRow.locator(".preview-button").click();
  await expect(page.locator("#dialog-value")).toHaveText("$314,534");
  await expect(page.locator("#dialog-meta")).toContainText("Original reported dollars · no inflation adjustment");
  await page.locator(".dialog-close").click();
  await resetToPooledLognormal(page);

  await expect(page.locator("#show-unavailable")).toHaveCount(0);
  await expect(page.locator(".unavailable-toggle")).toHaveCount(0);
  await expect(page.locator("tbody .row-toggle:disabled")).toHaveCount(0);

  await page.locator('[data-filter-menu="tier"] summary').click();
  const tierOptionCount = await page.locator('[data-filter-menu="tier"] .filter-options input').count();
  await page.locator('[data-filter-menu="tier"] .filter-options label').filter({ hasText: /^Form 990 · broadest peers$/ }).locator("input").uncheck();
  await expect(page.locator('[data-filter-menu="tier"] summary')).toHaveAttribute("data-active", "true");
  await expect(page.locator('[data-filter-menu="tier"] .filter-status')).toHaveText(`${tierOptionCount - 1} of ${tierOptionCount} selected`);
  await expect(page.locator("#stat-n")).not.toHaveText(String(defaultCounts.combined));
  const filteredN = Number(await page.locator("#stat-n").textContent());
  await expect(page.locator(".bar-block")).toHaveCount(filteredN);

  await resetToPooledLognormal(page);
  await expect(page.locator("#sample-select")).toContainText("Recommended peers");
  await expect(page.locator("#sample-select")).toContainText("Recommended + broader");
  await expect(page.locator('#sample-select option[value="tierA"]')).toHaveText("Closest peers only");
  await expect(page.locator("#sample-description")).toContainText("Reviewed CEO pay records");
  await page.locator("#sample-select").selectOption("sensitivity");
  await expect(page.locator("#sample-description")).toContainText("broader comparisons");
  await expect(page.locator("#stat-n")).toHaveText("168");
  await page.locator("#stream-select").selectOption("incumbents");
  await page.locator("#measure-select").selectOption("cash");
  // Broader comparisons include sensitivities outside the default filing-expense band.
  await showAllExpenses(page);
  await expect(page.locator("#stat-n")).toHaveText("159");
  for (const organization of ["Animal Equality", "Compassion in World Farming USA", "Center for Public Integrity", "Nuclear Threat Initiative"]) {
    await expect(page.locator(`tbody tr[data-id]:has(.organization-name:text-is("${organization}")) .row-toggle`)).toBeChecked();
  }
  await page.locator("#sample-select").selectOption("clean");
  await expect(page.locator("#sample-description")).toContainText("organization types most similar to RP");
  await resetToPooledLognormal(page);
  const titleFilterSummary = page.locator('[data-filter-menu="title"] summary');
  const titleFilterDetails = page.locator('[data-filter-menu="title"] details');
  await titleFilterSummary.click();
  const firstTitleOption = page.locator('[data-filter-menu="title"] .filter-options input').first();
  await firstTitleOption.click();
  await expect(titleFilterDetails).toHaveAttribute("open", "");
  await firstTitleOption.click();
  await expect(titleFilterDetails).toHaveAttribute("open", "");
  await page.locator("#chart-title").click();
  await expect(titleFilterDetails).not.toHaveAttribute("open", "");
  await titleFilterSummary.click();
  await page.keyboard.press("Escape");
  await expect(titleFilterDetails).not.toHaveAttribute("open", "");
  await expect(titleFilterSummary).toBeFocused();
  await titleFilterSummary.click();
  await page.locator("#salary-filter-summary").click();
  await expect(page.locator('.header-filter-menu details[open]')).toHaveCount(1);
  await expect(titleFilterDetails).not.toHaveAttribute("open", "");
  await expect(page.locator('[data-numeric-filter="salary"] details')).toHaveAttribute("open", "");
  await page.locator(".table-scroll").evaluate((element) => { element.scrollLeft = 0; });
  await page.locator('[data-filter-menu="title"] summary').click();
  await page.locator(".table-scroll").evaluate((element) => { element.scrollLeft = element.scrollWidth; });
  await expect(page.locator('[data-filter-menu="title"] details')).not.toHaveAttribute("open", "");
  await page.locator(".table-scroll").evaluate((element) => { element.scrollLeft = 0; });
  await page.locator('[data-filter-menu="title"] summary').click();
  const titleOptions = page.locator('[data-filter-menu="title"] .filter-options input');
  expect(await titleOptions.evaluateAll((options) => options.every((option) => option.checked))).toBe(true);
  const ceoGroup = page.locator('[data-filter-menu="title"] .filter-group').filter({ has: page.locator(".filter-group-heading", { hasText: /^CEO/ }) });
  await expect(ceoGroup).toHaveCount(1);
  const ceoGroupCheckbox = ceoGroup.locator(".filter-group-heading input");
  const ceoTitleCheckboxes = ceoGroup.locator(':scope > label:not(.filter-group-heading) input[type="checkbox"]');
  expect(await ceoTitleCheckboxes.count()).toBeGreaterThan(1);
  await ceoTitleCheckboxes.first().uncheck();
  await expect(ceoGroupCheckbox).not.toBeChecked();
  expect(await ceoGroupCheckbox.evaluate((checkbox) => checkbox.indeterminate)).toBe(true);
  await expect(ceoTitleCheckboxes.nth(1)).toBeChecked();
  await ceoTitleCheckboxes.first().check();
  await expect(ceoGroupCheckbox).toBeChecked();
  await ceoGroup.locator(".filter-group-heading").click();
  expect(await ceoGroup.locator('input[type="checkbox"]').evaluateAll((options) => options.every((option) => !option.checked))).toBe(true);
  await ceoGroup.locator(".filter-group-heading").click();
  expect(await ceoGroup.locator('input[type="checkbox"]').evaluateAll((options) => options.every((option) => option.checked))).toBe(true);
  await expect(page.locator('[data-filter-menu="title"] .filter-actions button')).toHaveText("Deselect all");
  await page.locator('[data-filter-menu="title"] .filter-actions button').click();
  expect(await page.locator('[data-filter-menu="title"] .filter-options input').evaluateAll((options) => options.every((option) => !option.checked))).toBe(true);
  await expect(page.locator("#stat-n")).toHaveText("0");
  await expect(page.locator('[data-filter-menu="title"] .filter-actions button')).toHaveText("Select all");
  await page.locator('[data-filter-menu="title"] .filter-actions button').click();
  expect(await page.locator('[data-filter-menu="title"] .filter-options input').evaluateAll((options) => options.every((option) => option.checked))).toBe(true);

  await page.locator(".table-scroll").evaluate((element) => { element.scrollLeft = element.scrollWidth; });
  await page.locator('[data-filter-menu="topic"] summary').click();
  const areaGroups = page.locator('[data-filter-menu="topic"] .filter-group');
  await expect(areaGroups).toHaveCount(11);
  await page.locator(".table-panel").screenshot({ path: "tmp/app-area-filter-groups.png" });
  const areaValues = await page.locator('[data-filter-menu="topic"] .filter-group > label:not(.filter-group-heading) span').allTextContents();
  expect(areaValues.some((value) => /\$|\bbudget\b|\bstaff\b/i.test(value))).toBe(false);
  const climateGroup = areaGroups.filter({ has: page.locator(".filter-group-heading", { hasText: /^Climate & environment/ }) });
  const climateGroupCheckbox = climateGroup.locator(".filter-group-heading input");
  const climateAreaCheckboxes = climateGroup.locator(':scope > label:not(.filter-group-heading) input[type="checkbox"]');
  expect(await climateAreaCheckboxes.count()).toBeGreaterThan(1);
  await climateAreaCheckboxes.first().uncheck();
  await expect(climateGroupCheckbox).not.toBeChecked();
  expect(await climateGroupCheckbox.evaluate((checkbox) => checkbox.indeterminate)).toBe(true);
  await expect(climateAreaCheckboxes.nth(1)).toBeChecked();
  await climateGroupCheckbox.check();
  expect(await climateAreaCheckboxes.evaluateAll((checkboxes) => checkboxes.every((checkbox) => checkbox.checked))).toBe(true);
  await climateGroupCheckbox.uncheck();
  expect(await climateAreaCheckboxes.evaluateAll((checkboxes) => checkboxes.every((checkbox) => !checkbox.checked))).toBe(true);
  await climateGroupCheckbox.check();
  expect(await climateAreaCheckboxes.evaluateAll((checkboxes) => checkboxes.every((checkbox) => checkbox.checked))).toBe(true);
  await page.locator(".table-scroll").evaluate((element) => { element.scrollLeft = 0; });

  await expect(page.locator("#salary-range-min")).not.toBeVisible();
  await page.locator("#salary-filter-summary").click();
  await expect(page.locator("#salary-range-min")).toBeVisible();
  await page.locator("#salary-range-min").fill("300000");
  await expect(page.locator("#salary-range-value")).not.toHaveText("All");
  await expect(page.locator("#salary-filter-summary")).toHaveAttribute("data-active", "true");
  await expect(page.locator("#salary-filter-status")).toContainText("Salary filter");
  await expect(page.locator("#stat-n")).not.toHaveText(String(defaultCounts.combined));
  await resetToPooledLognormal(page);
  await expect(page.locator("#expense-range-min")).not.toBeVisible();
  await page.locator("#expense-filter-summary").click();
  await page.locator("#expense-range-min").fill("500");
  await expect(page.locator("#expense-range-value")).not.toHaveText("All");
  await expect(page.locator("#expense-filter-summary")).toHaveAttribute("data-active", "true");
  await expect(page.locator("#expense-filter-status")).toContainText("Expense filter");
  await expect(page.locator("#stat-n")).not.toHaveText(String(defaultCounts.combined));
  await resetToPooledLognormal(page);
  const matchScoreUnfilteredN = Number(await page.locator("#stat-n").textContent());
  await expect(page.locator("#match-score-range-min")).not.toBeVisible();
  await page.locator("#match-score-filter-summary").click();
  await expect(page.locator("#match-score-range-min")).toBeVisible();
  await page.locator("#match-score-range-min").fill("90");
  await expect(page.locator("#match-score-range-value")).toHaveText("90–100");
  await expect(page.locator("#match-score-filter-summary")).toHaveAttribute("data-active", "true");
  await expect(page.locator("#match-score-filter-status")).toContainText("Similarity-score filter");
  await expect.poll(async () => Number(await page.locator("#stat-n").textContent())).toBeLessThan(matchScoreUnfilteredN);
  expect(await page.locator('[data-numeric-filter="matchScore"] .filter-popover').evaluate((popover) => {
    const rectangle = popover.getBoundingClientRect();
    const bounds = popover.closest(".table-scroll").getBoundingClientRect();
    return rectangle.left >= bounds.left && rectangle.right <= bounds.right;
  })).toBe(true);
  await page.locator(".table-panel").screenshot({ path: "tmp/app-match-score-filter.png" });
  const matchScoreRangeBeforeBasisChange = await page.locator("#match-score-range-value").textContent();
  await page.locator("#expense-filter-summary").locator("xpath=..").evaluate((details) => { details.open = true; });
  await page.locator("#expense-range-min").fill("500");
  const expenseRangeBeforeBasisChange = await page.locator("#expense-range-value").textContent();
  await page.locator("#salary-filter-summary").locator("xpath=..").evaluate((details) => { details.open = true; });
  await page.locator("#salary-range-min").fill("300000");
  await page.locator('input[name="dollar-basis"][value="nominal"]').check();
  await expect(page.locator("#salary-range-value")).toHaveText("All");
  await expect(page.locator("#expense-range-value")).toHaveText(expenseRangeBeforeBasisChange);
  await expect(page.locator("#expense-filter-summary")).toHaveAttribute("data-active", "true");
  await expect(page.locator("#match-score-range-value")).toHaveText(matchScoreRangeBeforeBasisChange);
  await expect(page.locator("#match-score-filter-summary")).toHaveAttribute("data-active", "true");

  await resetToPooledLognormal(page);
  const salaryHeader = page.locator('thead button[data-sort="adjustedSalary"]');
  const reportedSalaryHeader = page.locator('thead button[data-sort="reportedSalary"]');
  const titleHeader = page.locator('thead button[data-sort="title"]');
  await expect(salaryHeader.locator("xpath=ancestor::th")).toHaveAttribute("aria-sort", "none");
  await salaryHeader.click();
  await expect(salaryHeader.locator("xpath=ancestor::th")).toHaveAttribute("aria-sort", "ascending");
  await salaryHeader.click();
  await expect(salaryHeader.locator("xpath=ancestor::th")).toHaveAttribute("aria-sort", "descending");
  await reportedSalaryHeader.click();
  await expect(reportedSalaryHeader.locator("xpath=ancestor::th")).toHaveAttribute("aria-sort", "ascending");
  await titleHeader.click();
  await expect(titleHeader.locator("xpath=ancestor::th")).toHaveAttribute("aria-sort", "ascending");
  const tierHeaderWidth = await page.locator("thead .tier-column").first().evaluate((cell) => cell.getBoundingClientRect().width);
  expect(tierHeaderWidth).toBeLessThanOrEqual(80);
  await expect(page.locator("#organization-table thead tr")).toHaveCount(1);
  await expect(page.locator("#table-rp-reference-layer")).toHaveCount(0);
  const filterPlacements = await page.locator("#organization-table thead th.filterable-column").evaluateAll((headers) => headers.map((header) => {
    const controls = header.querySelector(".header-controls").getBoundingClientRect();
    const sortButton = header.querySelector("button[data-sort]");
    const sort = sortButton.getBoundingClientRect();
    const filter = header.querySelector(".header-filter-menu").getBoundingClientRect();
    const bounds = header.getBoundingClientRect();
    const sortIcon = getComputedStyle(sortButton, "::after");
    const sortIconTop = controls.top + Number.parseFloat(sortIcon.top);
    const sortIconRight = controls.right - Number.parseFloat(sortIcon.right);
    return {
      width: filter.width,
      height: filter.height,
      verticalGap: filter.top - sortIconTop - Number.parseFloat(sortIcon.height),
      rightOffset: Math.abs(filter.right - sortIconRight),
      contained: controls.left >= bounds.left && controls.right <= bounds.right
        && filter.left >= controls.left && filter.right <= controls.right,
      sortTargetHeight: sort.height,
      controlHeight: controls.height,
    };
  }));
  expect(
    filterPlacements.every(({ width, height, verticalGap, rightOffset, contained, sortTargetHeight, controlHeight }) => (
      width >= 24 && width <= 24.5 && height >= 24 && height <= 24.5
      && Math.abs(verticalGap) <= 0.5
      && rightOffset <= 0.5 && contained && sortTargetHeight >= 48 && controlHeight >= 48
    )),
    JSON.stringify(filterPlacements),
  ).toBe(true);
  await page.locator(".table-panel").screenshot({ path: "tmp/app-dual-salary-columns.png" });

  await resetToPooledLognormal(page);
  await page.locator("#quantile-granularity").selectOption("percentiles");
  await expect(page.locator(".quantile-cell")).toHaveCount(99);
  await expect(page.locator(".curve-quantile-tick")).toHaveCount(0);
  await expect(page.locator(".quantile-cell sup")).toHaveCount(99);
  await expect(page.locator(".quantile-cell").first().locator("sup")).toHaveText("st");
  await expect(page.locator(".quantile-cell").nth(10).locator("sup")).toHaveText("th");
  await page.locator(".quantile-panel").screenshot({ path: "tmp/app-percentiles.png" });
  await page.locator("#quantile-granularity").selectOption("custom");
  await page.locator("#custom-quantiles").fill("5, 50, 95");
  await expect(page.locator(".quantile-cell")).toHaveCount(3);
  await expect(page.locator(".curve-quantile-tick")).toHaveCount(3);
  await page.locator("#custom-quantiles").fill("40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50");
  await expect(page.locator(".quantile-cell")).toHaveCount(11);
  const declutteredMarkCount = await page.locator(".curve-quantile-mark").count();
  expect(declutteredMarkCount).toBeGreaterThan(0);
  expect(declutteredMarkCount).toBeLessThan(11);
  const adjacentCurveLabelsOverlap = await page.locator(".curve-quantile-mark").evaluateAll((marks) => {
    const rectangles = marks.map((mark) => mark.getBoundingClientRect()).sort((a, b) => a.left - b.left);
    return rectangles.some((rectangle, index) => index > 0
      && rectangle.left < rectangles[index - 1].right + 2
      && rectangle.top < rectangles[index - 1].bottom + 2
      && rectangle.bottom + 2 > rectangles[index - 1].top);
  });
  expect(adjacentCurveLabelsOverlap).toBe(false);
  await page.locator(".chart-panel").screenshot({ path: "tmp/app-decluttered-curve-quantiles.png" });

  await resetToPooledLognormal(page);
  await expect(page.getByRole("button", { name: "About auto-weights" })).toHaveCount(0);
  expect(await page.locator('.auto-weight-rule input[value="comparability"]').evaluate((input) => input.closest("#weighting-components"))).toBeNull();
  await expect(page.locator(".component-group-label")).toHaveText("Optional adjustments");
  await page.locator('.stream-balance-rule input[value="streamBalanced"]').check();
  await page.locator('#weighting-components input[value="size"]').check();
  await page.locator('.auto-weight-rule input[value="comparability"]').check();
  await expect(page.locator('.auto-weight-rule input[value="comparability"]')).toBeChecked();
  await expect(page.locator('#weighting-components input[value="size"]')).not.toBeChecked();
  await expect(page.locator('.stream-balance-rule input[value="streamBalanced"]')).toBeChecked();
  await expect(page.locator("#comparability-profile-field")).toBeVisible();
  await expect(page.locator("#comparability-profile-field")).toHaveCSS("padding-left", "0px");
  await expect(page.locator("#comparability-profile-field")).toHaveCSS("border-left-width", "0px");
  await page.getByRole("button", { name: "About auto-weights" }).hover();
  await expect(page.locator("#help-tooltip")).toContainText("Automatic weights never use salary");
  await expect(page.locator("#help-tooltip")).toContainText("reported expenses and employee counts are closer to RP");
  await expect(page.locator("#help-tooltip")).toContainText("similarity score based only on non-pay information");
  await expect(page.locator("#help-tooltip")).toContainText("target effective sample size");
  await expect(page.locator("#help-tooltip")).toContainText("Missing organization-size information reduces");
  await expect(page.locator("#auto-weight-note")).toHaveText("Form 990s: similarity to RP's size · postings: non-pay similarity");
  await page.locator('#weighting-components input[value="size"]').check();
  await expect(page.locator('.auto-weight-rule input[value="comparability"]')).not.toBeChecked();
  await expect(page.locator('.stream-balance-rule input[value="streamBalanced"]')).toBeChecked();
  await expect(page.locator("#comparability-profile-field")).toBeHidden();
  await expect(page.locator("#size-controls")).toBeVisible();
  await expect(page.locator("#expense-target-field")).toBeVisible();
  await expect(page.locator("#weight-profile-size")).toBeVisible();
  await expect(page.locator("#weight-profile-size .weight-profile-rp-reference")).toHaveCount(1);
  await expect(page.locator("#weight-profile-size .weight-profile-rp-label")).toHaveText("RP");
  await expect(page.locator("#weight-profile-size svg")).toHaveAttribute("aria-label", /RP operating target \$7\.5M/);
  await expect(page.locator(".settings-panel #weight-profile-size")).toHaveCount(1);
  await expect(page.locator(".chart-panel .weight-profile-slot")).toHaveCount(0);
  await expect(page.locator(".weight-profile-curve")).toHaveCount(1);
  await expect(page.locator("#rp-scale-reference")).toBeVisible();
  await expect(page.locator("#rp-scale-reference")).toContainText("57 full-time-equivalent staff");
  await page.locator('#weighting-components input[value="staff"]').check();
  await expect(page.locator("#staff-target-field")).toBeVisible();
  await expect(page.locator("#target-staff")).toHaveValue("57");
  await expect(page.locator("#expense-target-field")).toBeVisible();
  await expect(page.locator(".weight-profile-curve")).toHaveCount(2);
  await expect(page.locator("#weight-profile-staff svg")).toHaveAttribute("aria-label", /RP operating target 57/);
  await expect(page.locator(".weight-profile-rp-reference")).toHaveCount(2);
  await expect(page.locator(".weight-profile-rp-label")).toHaveCount(2);
  await expect(page.locator(".weight-profile-axis-title")).toHaveCount(4);
  await expect(page.locator(".weight-profile-x-tick")).toHaveCount(8);
  await expect(page.locator(".weight-profile-y-tick")).toHaveCount(8);
  await expect(page.locator("#weight-profile-size")).toContainText("Annual expenses (USD)");
  await expect(page.locator("#weight-profile-size")).not.toContainText("log scale");
  await expect(page.locator("#weight-profile-size")).toContainText("Weight multiplier");
  const expenseCurveBefore = await page.locator("#weight-profile-size .weight-profile-curve").getAttribute("d");
  await page.locator("#expense-bandwidth").fill("1.2");
  await expect(page.locator("#weight-profile-size .weight-profile-figure")).toContainText("matching range 1.20");
  expect(await page.locator("#weight-profile-size .weight-profile-curve").getAttribute("d")).not.toBe(expenseCurveBefore);
  const rpExpenseX = await page.locator("#weight-profile-size .weight-profile-rp-reference").getAttribute("x1");
  await page.locator("#target-expense").fill("10");
  await page.locator("#target-expense").press("Tab");
  await expect(page.locator("#weight-profile-size .weight-profile-figure")).toContainText("Reference $10M");
  await expect(page.locator("#weight-profile-size .weight-profile-target")).toHaveCount(1);
  await expect(page.locator("#weight-profile-size .weight-profile-rp-reference")).toHaveAttribute("x1", rpExpenseX);
  const componentOrder = await page.locator("#size-controls").evaluate((element) => [...element.children].map((child) => child.id));
  expect(componentOrder.slice(0, 2)).toEqual(["expense-target-field", "staff-target-field"]);
  expect(await page.locator("#expense-target-field").evaluate((element) => element.querySelector("#expense-bandwidth").compareDocumentPosition(element.querySelector("#weight-profile-size")) & Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy();
  expect(await page.locator("#staff-target-field").evaluate((element) => element.querySelector("#staff-bandwidth").compareDocumentPosition(element.querySelector("#weight-profile-staff")) & Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy();
  await expect(page.locator("#weighting-description")).toContainText("Expenses × Staff");
  await page.locator('#weighting-components input[value="tier"]').check();
  await expect(page.locator("#discrete-weight-editors")).toBeVisible();
  await expect(page.locator("#discrete-weight-editors .discrete-weight-note")).toContainText("closest peer groups");
  const tierWeightEditor = page.locator("#discrete-weight-editors details").filter({ hasText: "Peer group category weights" });
  expect(await tierWeightEditor.locator(".info-tooltip").count()).toBe(await tierWeightEditor.locator('input[type="number"]').count());
  const tierAHelp = page.getByRole("button", { name: "About Peer group category Form 990 · closest peers" });
  await tierAHelp.scrollIntoViewIfNeeded();
  await tierAHelp.hover();
  await expect(page.locator("#help-tooltip")).toBeVisible();
  await expect(page.locator("#help-tooltip")).toContainText("closest Form 990 peers");
  await expect(page.locator("#help-tooltip")).toContainText("You can edit this value");
  await page.screenshot({ path: "tmp/app-weight-category-explainer.png" });
  const tierAWeight = page.getByLabel("Peer group multiplier for Form 990 · closest peers");
  await expect(tierAWeight).toHaveValue("1");
  await expect(page.getByLabel("Peer group multiplier for Form 990 · broader peers")).toHaveValue("0.7");
  await expect(page.getByLabel("Peer group multiplier for Form 990 · broadest peers")).toHaveValue("0.35");
  await tierAWeight.fill("0.8");
  await tierAWeight.blur();
  await expect(tierAWeight).toHaveValue("0.8");
  await page.locator('#weighting-components input[value="tier"]').uncheck();
  await page.locator('#weighting-components input[value="tier"]').check();
  await expect(page.getByLabel("Peer group multiplier for Form 990 · closest peers")).toHaveValue("0.8");

  await page.locator('#weighting-components input[value="eaAffinity"]').check();
  const eaWeightEditor = page.locator("#discrete-weight-editors details").filter({ hasText: "Effective Altruism category weights" });
  await eaWeightEditor.locator("summary").click();
  expect(await eaWeightEditor.locator(".discrete-weight-grid").evaluate((grid) =>
    grid.querySelectorAll(".info-tooltip").length === grid.querySelectorAll('input[type="number"]').length)).toBe(true);
  await page.getByRole("button", { name: "About Effective Altruism category Connected to effective altruism" }).hover();
  await expect(page.locator("#help-tooltip")).toContainText("documented connection to effective altruism");
  await expect(page.getByLabel("Effective Altruism multiplier for Connected to effective altruism")).toHaveValue("1");
  await expect(page.getByLabel("Effective Altruism multiplier for Similar work; no documented connection")).toHaveValue("0.65");
  await page.locator('#weighting-components input[value="titleGroup"]').check();
  await expect(page.getByLabel("Title multiplier for CEO")).toHaveValue("1");
  await expect(page.getByLabel("Title multiplier for Executive Director")).toHaveValue("0.85");
  await expect(page.getByLabel("Title multiplier for President")).toHaveValue("0.75");
  await expect(page.getByLabel("Title multiplier for Not reported")).toHaveValue("0.35");
  await page.locator('#weighting-components input[value="topic"]').check();
  await expect(page.getByLabel("Area multiplier for AI, catastrophic risk, biosecurity, and technology policy")).toHaveValue("1");
  await expect(page.getByLabel("Area multiplier for Research, evaluation, philanthropy infrastructure, and policy")).toHaveValue("0.9");
  await page.locator('#weighting-components input[value="structure"]').check();
  const structureWeightEditor = page.locator("#discrete-weight-editors details").filter({ hasText: "Organization type category weights" });
  await structureWeightEditor.locator("summary").click();
  expect(await structureWeightEditor.locator(".discrete-weight-grid").evaluate((grid) =>
    grid.querySelectorAll(".info-tooltip").length === grid.querySelectorAll('input[type="number"]').length)).toBe(true);
  await page.getByRole("button", { name: "About Organization type category independent nonprofit" }).hover();
  await expect(page.locator("#help-tooltip")).toContainText("separate nonprofit legal organization");
  await expect(page.getByLabel("Organization type multiplier for independent nonprofit")).toHaveValue("1");
  await expect(page.getByLabel("Organization type multiplier for membership nonprofit")).toHaveValue("0.75");

  const cais = page.locator("tbody tr").filter({ hasText: "Center for AI Safety" });
  await expect(cais).toHaveCount(1);
  await cais.locator(".preview-button").click();
  await expect(page.locator("#source-dialog")).toBeVisible();
  await expect(page.locator("#dialog-evidence")).toContainText("$314,534");
  await page.locator("#dialog-category-provenance summary").click();
  await expect(page.locator("#dialog-provenance-records section")).toHaveCount(6);
  await expect(page.locator("#dialog-provenance-records")).toContainText("comparability score 94.0");
  await expect(page.locator("#dialog-provenance-intro")).toContainText("assigned without using pay");
  await expect(page.getByRole("link", { name: "How categories were assigned ↗" })).toHaveAttribute("href", "benchmark/deliverables/category_explainers/methodology_notes.md");
  await page.locator("#source-dialog").screenshot({ path: "tmp/app-category-provenance.png" });
  await page.locator(".dialog-close").click();

  const centerForAiSafety = page.locator("tbody tr").filter({ hasText: "Center for AI Safety" });
  await expect(centerForAiSafety.locator(".organization-name")).toHaveAttribute("href", /safe\.ai/i);
  const orgCellBox = await centerForAiSafety.locator(".org-cell").boundingBox();
  await page.mouse.move(orgCellBox.x + orgCellBox.width - 2, orgCellBox.y + orgCellBox.height / 2);
  await expect(page.locator("#organization-preview")).toBeHidden();
  await centerForAiSafety.locator(".organization-name").hover();
  await expect(page.locator("#organization-preview")).toBeVisible();
  await expect(page.locator("#organization-preview-local")).toHaveCount(0);
  await expect(page.locator("#organization-preview-wikipedia")).toContainText("nonprofit organization focused on artificial intelligence safety");
  const centerForAiSafetyRequests = wikipediaRequests.filter((url) => url.includes("titles=Center+for+AI+Safety"));
  expect(centerForAiSafetyRequests).toHaveLength(1);
  expect(centerForAiSafetyRequests[0]).not.toContain("generator=search");

  const numfocus = page.locator("tbody tr").filter({ hasText: "NumFOCUS" });
  await numfocus.locator(".organization-name").hover();
  await expect(page.locator("#organization-preview-wikipedia")).toHaveText("No verified Wikipedia article is available for this organization.");
  await expect(page.locator("#organization-preview-wiki")).toHaveText("Search Wikipedia ↗");
  expect(wikipediaRequests.some((url) => url.includes("titles=NumFOCUS"))).toBe(false);

  await page.locator("#stream-select").selectOption("jobAds");
  await expect(page.locator("#stat-n")).toHaveText("15");
  await expect(page.locator("#chart-legend")).toContainText("Closest peers");
  await expect(page.locator("#chart-legend")).toContainText("Broader peers");
  await expect(page.locator("#chart-legend")).toContainText("Broadest peers");
  await expect(page.locator("#chart-legend")).not.toContainText("strict_primary");
  await expect(page.locator("#chart-legend .swatch")).toHaveCount(3);
  await expect(page.locator("tbody tr[data-id] .tier-cell").first()).toHaveText("Job posting · closest peers");
  await expect(page.getByLabel("Peer group multiplier for Job posting · closest peers")).toHaveValue("1");
  await expect(page.getByLabel("Peer group multiplier for Broadest case · job title differs")).toHaveValue("0.85");
  await expect(page.getByLabel("Peer group multiplier for Outside recommended group", { exact: true })).toHaveValue("0.1");
  await expect(page.locator("tbody tr").filter({ hasText: "Chief Executive Officer" }).first()).toBeVisible();
  await page.locator(".bar-block").first().hover();
  await expect(page.locator("#chart-tooltip")).toContainText("Job-posting midpoint, July 2026 USD");
  await expect(page.locator("#chart-tooltip")).toContainText("Advertised range");
  await page.locator(".chart-panel").screenshot({ path: "tmp/app-recruitment-tooltip.png" });
  const seattle = page.locator('tbody tr[data-id="SRC-AD-SEATTLEBG"]');
  await expect(seattle.locator(".row-toggle")).not.toBeChecked();
  await expect(seattle.locator(".tier-cell")).toHaveText("Broadest case · mission or work differs");
  await expect(seattle.locator(".adjusted-salary-cell")).toHaveText("$280K");
  await expect(seattle.locator(".reported-salary-cell")).toHaveText("$250K–290K");
  await page.locator("#sample-select").selectOption("sensitivity");
  await expect(page.locator("#stat-n")).toHaveText("23");
  await expect(seattle.locator(".row-toggle")).toBeChecked();
  await page.locator("#sample-select").selectOption("primary");
  await expect(page.locator("#stat-n")).toHaveText("15");
  await expect(seattle.locator(".row-toggle")).not.toBeChecked();
  await seattle.locator(".preview-button").click();
  await expect(page.locator("#dialog-evidence")).toContainText("$250,000–$290,000");
  await expect(page.locator("#dialog-meta")).toContainText("Verified from saved job posting");
  await expect(page.locator("#dialog-cached")).toHaveAttribute("href", "evidence/original/src-ad-seattlebg.html");
  await expect(page.locator("#dialog-category-provenance")).toContainText("expanded_broad_functional");
  await page.locator("#dialog-category-provenance summary").click();
  await expect(page.getByRole("link", { name: "Job-posting source update ↗" })).toHaveAttribute("href", "benchmark/enrichment/job_ad_evidence_updates.csv");
  await page.locator(".dialog-close").click();
  const hcap = page.locator("tbody tr").filter({ hasText: "Healthcare Career Advancement Program" });
  await expect(hcap).toHaveCount(1);
  await hcap.locator(".preview-button").click();
  await expect(page.locator("#dialog-evidence")).toContainText("$150,000–$170,000");
  await expect(page.locator("#dialog-meta")).toContainText("Health, workforce, and biomedical research");
  await expect(page.locator("#dialog-meta")).toContainText("affiliated nonprofit group");
  await expect(page.locator("#dialog-meta")).toContainText("Boards of H-CAP and H-CAP Education Association");
  await page.locator("#dialog-category-provenance summary").click();
  await expect(page.locator("#dialog-provenance-confidence")).toHaveText("High confidence in this classification");
  await expect(page.locator("#dialog-provenance-records")).toContainText("expanded_secondary_structural");
  await expect(page.locator("#dialog-provenance-records")).toContainText("Earlier category record");
  await expect(page.getByRole("link", { name: "How job-posting categories were assigned ↗" })).toHaveAttribute("href", "benchmark/enrichment/job_ad_category_methodology.md");
  await page.locator(".dialog-close").click();
  const cscce = page.locator('tbody tr[data-id="SRC-AD-CSCCE"]');
  await expect(cscce.locator(".row-toggle")).not.toBeChecked();
  await expect(cscce.locator(".reported-salary-cell")).toHaveText("$84K–164K");
  await cscce.locator(".preview-button").click();
  await expect(page.locator("#dialog-source-type")).toContainText("Salary differs from the source or could not be confirmed");
  await expect(page.locator("#dialog-meta")).toContainText("fiscally sponsored project");
  await expect(page.locator("#dialog-secondary-cached")).toHaveAttribute("href", "evidence/original/src-ad-cscce-about.pdf");
  await expect(page.locator("#dialog-secondary-cached")).toHaveText("Open cached About page");
  await expect(page.locator("#dialog-secondary-external")).toHaveAttribute("href", "https://www.cscce.org/about/");
  await expect(page.locator("#dialog-secondary-external")).toHaveText("Open official About page ↗");
  await page.locator("#dialog-category-provenance summary").click();
  await expect(page.locator("#dialog-provenance-records")).toContainText("Community Initiatives");
  await expect(page.locator('#dialog-provenance-records a[href="https://www.cscce.org/about/"]').first()).toHaveText("www.cscce.org");
  const cscceAboutCitation = page.locator('#dialog-provenance-records a[href="benchmark/sources/native/job_ads/src-ad-cscce-about.pdf"]').first();
  await expect(cscceAboutCitation).toBeVisible();
  await expect(cscceAboutCitation).toContainText("page=1");
  await page.locator(".dialog-close").click();

  await page.locator("#stream-select").selectOption("combined");
  await expect(page.locator("#measure-field")).toBeHidden();
  await expect(page.locator(".method-note")).toHaveCount(0);
  await expect(page.locator("#stat-n")).toHaveText(String(defaultCounts.combined));
  await page.locator('[data-filter-menu="sourceType"] summary').click();
  await expect(page.locator('[data-filter-menu="sourceType"] .filter-options input')).toHaveCount(3);
  await page.locator('#weighting-components input[value="sourceType"]').check();
  await expect(page.getByLabel("Pay source multiplier for Form 990", { exact: true })).toHaveValue("1");
  await expect(page.getByLabel("Pay source multiplier for Form 990-EZ")).toHaveValue("1");
  await expect(page.getByLabel("Pay source multiplier for Job posting")).toHaveValue("0.8");
  await expect(page.locator('.stream-balance-rule input[value="streamBalanced"]')).toBeEnabled();
  expect(await page.locator('.stream-balance-rule input[value="streamBalanced"]').evaluate((input) => input.closest("#weighting-components"))).toBeNull();
  await page.getByRole("button", { name: "About equal influence by pay source" }).hover();
  await expect(page.locator("#help-tooltip")).toContainText("each receive half of the total influence");
  await page.locator('.stream-balance-rule input[value="streamBalanced"]').check();
  await expect(page.locator("#weighting-description")).toContainText("receive equal total influence");
  await selectChartView(page, "scatter");
  await expect(page.locator("#scatter-controls")).toBeVisible();
  await expect(page.locator(".scatter-point")).not.toHaveCount(0);
  await expect(page.locator(".rp-reference-guide")).toHaveCount(0);
  await expect(page.locator(".rp-chart-marker")).toHaveCount(1);
  await expect(page.locator("#chart-legend")).not.toContainText("RP reference");
  await expect(page.locator("#stat-n")).toHaveText(String(await page.locator(".scatter-point").count()));
  await expect(page.locator(".correlation-annotation")).toHaveCount(0);
  await expect(page.locator("#scatter-correlations")).toHaveText(/Weighted r = -?\d\.\d{3}, ρ = -?\d\.\d{3}/);
  await expect(page.locator("#scatter-correlations")).toHaveAttribute("aria-label", /weighted Spearman rho/i);
  await page.getByRole("button", { name: "About correlation statistics" }).hover();
  await expect(page.locator("#help-tooltip")).toContainText("Pearson r measures linear association");
  await expect(page.locator("#help-tooltip")).toContainText("association does not imply causation");
  await expect(page.locator(".axis-variable-control")).toHaveCount(2);
  await expect(page.locator(".point-size-legend")).toContainText("Larger mark = more influence");
  await expect(page.locator(".point-size-legend")).toContainText("0.5×1.0×2.0×");
  await expect(page.locator(".point-size-swatch")).toHaveCount(3);
  await page.locator(".chart-panel").screenshot({ path: "tmp/app-weighted-scatter.png" });
  const maximumPointAreaMultiple = await page.locator(".scatter-point").evaluateAll((points) => Math.max(...points.map((point) => (Number(point.getAttribute("r")) / 4.5) ** 2)));
  expect(maximumPointAreaMultiple).toBeLessThanOrEqual(10.001);
  await expect(page.locator(".covariance-contour")).toHaveCount(3);
  await page.locator(".scatter-point").first().hover();
  await expect(page.locator("#chart-tooltip dt")).toContainText(["CEO Salary percentile", "Expenses percentile"]);
  await page.locator(".rp-chart-marker").hover();
  await expect(page.locator("#chart-tooltip")).toContainText("Rethink Priorities");
  await expect(page.locator("#chart-tooltip dt")).toContainText(["Annual expenses", "CEO Salary percentile", "Expenses percentile", "How this record is used"]);
  await expect(page.locator('#chart-tooltip dl div:has(dt:text-is("CEO Salary percentile")) dd')).toHaveText(/^\d+(?:\.\d)? \(#\d+(?:\.5)? \/ \d+\)$/);
  await page.locator(".chart-panel").screenshot({ path: "tmp/app-rp-scatter-reference.png" });
  await page.locator("#chart-color").selectOption("sourceType");
  await expect(page.locator("#chart-legend")).toContainText("Form 990");
  await expect(page.locator("#chart-legend")).toContainText("Job posting");
  await page.locator('.axis-variable-control[aria-label^="Change horizontal"]').click();
  await page.locator("#axis-numerator").selectOption("staff");
  await expect(page.locator("#salary-chart")).toContainText("Staff count");
  await expect(page.locator("#salary-chart")).not.toContainText("log scale");
  await expect(page.locator(".rp-chart-marker")).toHaveCount(1);
  await page.locator('.axis-variable-control[aria-label^="Change horizontal"]').click();
  await page.locator("#axis-numerator").selectOption("comparabilityScore");
  await expect(page.locator(".rp-chart-marker")).toHaveCount(0);
  await expect(page.locator("#chart-legend")).not.toContainText("RP reference");
  await page.locator("#show-contours").uncheck();
  await expect(page.locator(".covariance-contour")).toHaveCount(0);
  await expect(page.locator("#table-search")).toHaveCount(0);
  await expect(page.locator('thead button[data-sort="remoteStatus"]')).toHaveCount(0);

  expect(errors).toEqual([]);
});

test("organization work-model and fiscal-sponsor evidence stays connected to charts and weights", async ({ page }) => {
  test.setTimeout(60_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  // Evidence dialogs are checked across every listed row, including sensitivities outside the default expense band.
  await page.locator("#stream-select").selectOption("combined");

  const metadata = await page.evaluate(() => {
    const data = window.CEO_BENCHMARK_DATA;
    const groupedRows = (groups) => Object.values(groups || {}).flat();
    const ceoRows = [...data.incumbents, ...data.jobAds];
    const allRows = [
      ...ceoRows,
      ...groupedRows(data.positionObservations),
      ...groupedRows(data.positionJobAds),
      ...groupedRows(data.rpReferencesByPosition),
      data.rpReference,
    ].filter(Boolean);
    const claims = allRows.flatMap((row) => [
      {
        id: row.id,
        organization: row.organization,
        field: "remote",
        fieldLabel: "Work model",
        value: row.remoteCategory || "Unknown",
        evidence: row.operatingMetadata?.remoteEvidence || "",
        localPath: row.operatingMetadata?.remoteLocalPath || "",
        sourceUrl: row.operatingMetadata?.remoteSourceUrl || "",
        reviewEvidence: row.operatingMetadata?.reviewEvidence || [],
        workModelGuess: row.workModelGuess,
        workModelPlausible: row.workModelPlausible,
        defaultIncluded: row.defaultIncluded,
      },
      {
        id: row.id,
        organization: row.organization,
        field: "fiscalSponsor",
        fieldLabel: "Fiscal sponsor",
        value: ({ Yes: "Serves as sponsor", No: "Does not serve as sponsor", Unknown: "Unknown" })[
          row.fiscalSponsorCategory || "Unknown"
        ],
        evidence: row.operatingMetadata?.fiscalSponsorEvidence || "",
        localPath: row.operatingMetadata?.fiscalSponsorLocalPath || "",
        sourceUrl: row.operatingMetadata?.fiscalSponsorSourceUrl || "",
        defaultIncluded: row.defaultIncluded,
      },
    ]);
    const archivedClaims = claims.filter((claim) => claim.localPath);
    const dialogTarget = claims.find((claim) => (
      claim.defaultIncluded && claim.localPath && claim.sourceUrl && claim.evidence
      && ceoRows.some((row) => row.id === claim.id)
    ));
    const plottedRows = ceoRows.filter((row) => row.defaultIncluded && Number(row.salary?.base) > 0);
    return {
      archivedClaimCount: archivedClaims.length,
      invalidLocalPaths: archivedClaims
        .filter((claim) => !claim.localPath.startsWith("evidence/original/"))
        .map((claim) => `${claim.organization}/${claim.field}: ${claim.localPath}`),
      localPaths: [...new Set([
        ...archivedClaims.map((claim) => claim.localPath),
        ...allRows.flatMap((row) => (row.operatingMetadata?.reviewEvidence || [])
          .map((item) => item.cachedSource).filter(Boolean)),
      ])].sort(),
      dialogTarget,
      remoteCategories: [...new Set(plottedRows.map((row) => row.remoteCategory || "Unknown"))].sort(),
      fiscalSponsorCategories: [...new Set(plottedRows.map((row) => row.fiscalSponsorCategory || "Unknown"))].sort(),
    };
  });

  expect(metadata.archivedClaimCount).toBeGreaterThan(0);
  expect(metadata.invalidLocalPaths).toEqual([]);
  expect(metadata.localPaths.length).toBeGreaterThan(0);
  const fetchResults = await page.evaluate(async (localPaths) => Promise.all(localPaths.map(async (localPath) => {
    const response = await fetch(new URL(localPath, document.baseURI), { cache: "no-store" });
    return { localPath, ok: response.ok, status: response.status };
  })), metadata.localPaths);
  expect(fetchResults.filter((result) => !result.ok)).toEqual([]);

  expect(metadata.dialogTarget).toBeTruthy();
  const target = metadata.dialogTarget;
  const targetTableValue = target.value === "Unknown" ? "NA" : target.value;
  const buttonLabel = target.field === "remote"
    ? `View work-model evidence for ${target.organization}: ${targetTableValue}`
    : `View fiscal-sponsor evidence for ${target.organization}: ${targetTableValue}`;
  const evidenceButton = page.getByRole("button", { name: buttonLabel, exact: true }).first();
  await evidenceButton.scrollIntoViewIfNeeded();
  await expect(evidenceButton).toBeVisible();
  await evidenceButton.click();
  await expect(page.locator("#source-dialog")).toBeVisible();
  await expect(page.locator("#dialog-source-type")).toContainText("Organization metadata");
  await expect(page.locator("#dialog-title")).toHaveText(target.organization);
  await expect(page.locator("#dialog-measure-label")).toHaveText(target.fieldLabel);
  await expect(page.locator("#dialog-value")).toHaveText(target.value);
  await expect(page.locator("#dialog-evidence")).toHaveText(target.evidence);
  const metadataTerms = ["Classification", ...(target.field === "remote" ? [
    "Evidence basis", "Detailed work model",
    ...(target.workModelGuess && target.workModelGuess !== "unknown" ? ["Best guess"] : []),
    ...(target.workModelPlausible?.length ? ["Plausible arrangements"] : []),
    "CEO hiring geography", "Organization footprint", "Historical evidence",
  ] : []), "Reviewed", "Confidence", "Review note", "Local audit copy"];
  await expect(page.locator("#dialog-meta dt")).toHaveCount(metadataTerms.length + (target.reviewEvidence?.length || 0));
  expect((await page.locator("#dialog-meta dt").allTextContents()).slice(0, metadataTerms.length)).toEqual(metadataTerms);
  const reviewedLinks = page.getByRole("link", { name: "Review cited source ↗", exact: true });
  await expect(reviewedLinks).toHaveCount(target.reviewEvidence?.length || 0);
  for (const [index, item] of (target.reviewEvidence || []).entries()) {
    await expect(reviewedLinks.nth(index)).toHaveAttribute("href", item.archive_url || item.url);
  }
  const savedReviews = (target.reviewEvidence || []).filter((item) => item.cachedSource);
  const savedLinks = page.getByRole("link", { name: "Saved review copy ↗", exact: true });
  await expect(savedLinks).toHaveCount(savedReviews.length);
  for (const [index, item] of savedReviews.entries()) {
    await expect(savedLinks.nth(index)).toHaveAttribute("href", item.cachedSource);
  }
  await expect(page.locator("#dialog-category-provenance")).toBeHidden();
  await expect(page.locator("#dialog-cached")).toBeVisible();
  await expect(page.locator("#dialog-cached")).toHaveAttribute("href", target.localPath);
  await expect(page.locator("#dialog-external")).toBeVisible();
  await expect(page.locator("#dialog-external")).toHaveAttribute("href", target.sourceUrl);
  await page.locator(".dialog-close").click();

  const uncertainWork = page.getByRole("button", {
    name: "View work-model evidence for Copenhagen Consensus Center: NA", exact: true,
  }).first();
  await expect(uncertainWork).toContainText("Guess: Remote");
  await uncertainWork.click();
  await expect(page.locator("#dialog-value")).toHaveText("Unknown");
  await expect(page.locator("#dialog-meta")).toContainText("Remote · medium confidence");
  await expect(page.locator("#dialog-meta")).toContainText("Plausible arrangements");
  await page.locator(".dialog-close").click();

  const fiscalSponsorLabels = metadata.fiscalSponsorCategories.map((category) => ({
    Yes: "Serves as sponsor", No: "Does not serve as sponsor", Unknown: "Unknown",
  })[category]);
  for (const [field, expectedLabels] of [
    ["remoteCategory", metadata.remoteCategories],
    ["fiscalSponsorCategory", fiscalSponsorLabels],
  ]) {
    await page.locator("#chart-color").selectOption(field);
    await expect(page.locator("#chart-color")).toHaveValue(field);
    const legendLabels = await page.locator("#chart-legend > span").allTextContents();
    expectedLabels.forEach((label) => expect(legendLabels).toContain(label));
    await expect(page.locator(".bar-block")).not.toHaveCount(0);
  }

  const exerciseWeight = async (key, label, categoryLabel) => {
    const checkbox = page.locator(`#weighting-components input[value="${key}"]`);
    await checkbox.check();
    await expect(checkbox).toBeChecked();
    const editor = page.locator("#discrete-weight-editors details")
      .filter({ hasText: `${label} category weights` });
    await expect(editor).toBeVisible();
    if (await editor.getAttribute("open") === null) await editor.locator("summary").click();
    const input = page.getByLabel(`${label} multiplier for ${categoryLabel}`, { exact: true });
    await expect(input).toBeVisible();
    const priorWeights = await page.locator("tbody tr:not(.is-excluded) .weight-input:not(.is-user-modified)")
      .evaluateAll((inputs) => inputs.map((item) => item.value));
    const nextMultiplier = await input.inputValue() === "0.37" ? "0.52" : "0.37";
    await input.fill(nextMultiplier);
    await input.press("Tab");
    await expect(input).toHaveValue(nextMultiplier);
    const updatedWeights = await page.locator("tbody tr:not(.is-excluded) .weight-input:not(.is-user-modified)")
      .evaluateAll((inputs) => inputs.map((item) => item.value));
    expect(updatedWeights).not.toEqual(priorWeights);
  };

  await exerciseWeight("remoteCategory", "Work model", metadata.remoteCategories[0]);
  await exerciseWeight("fiscalSponsorCategory", "Fiscal sponsor", fiscalSponsorLabels[0]);
  await expect(page.locator("#weighting-description")).toContainText("Work model × Fiscal sponsor");
  expect(errors).toEqual([]);
});

test("non-CEO category multipliers change weights and survive robustness evaluation", async ({ page }) => {
  await page.goto("/cfo-salary-benchmark/");
  await page.locator("#measure-select").selectOption("base");
  const readWeights = () => page.locator("tbody tr:not(.is-excluded) .weight-input")
    .evaluateAll((inputs) => inputs.map((input) => input.value));
  const equalWeights = await readWeights();
  await page.locator('#weighting-components input[value="eaAffinity"]').check();
  const weighted = await readWeights();
  expect(weighted).not.toEqual(equalWeights);
  const input = page.getByLabel("Effective Altruism multiplier for Connected to effective altruism", { exact: true });
  await input.fill("2");
  await input.press("Tab");
  expect(await readWeights()).not.toEqual(weighted);
  await expect(page.locator("#weighting-description")).toContainText("multipliers and custom row adjustments then change");
  const quantiles = await page.locator("#quantile-grid").textContent();
  await page.getByRole("tab", { name: "Robustness" }).click();
  await page.getByRole("button", { name: "Run check", exact: true }).click();
  await page.getByRole("tab", { name: "Quantiles" }).click();
  await expect(page.locator("#quantile-grid")).toHaveText(quantiles);
});

test("chart folder tabs expose accessible mouse and keyboard navigation", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");

  const tablist = page.getByRole("tablist", { name: "Analysis view" });
  const histogram = chartViewTab(page, "histogram");
  const scatter = chartViewTab(page, "scatter");
  const model = chartViewTab(page, "model");
  await expect(tablist).toBeVisible();
  await expect(tablist.getByRole("tab")).toHaveCount(3);
  await expect(histogram).toHaveAttribute("aria-selected", "true");
  await expect(histogram).toHaveAttribute("tabindex", "0");
  await expect(scatter).toHaveAttribute("tabindex", "-1");
  await expect(model).toHaveAttribute("aria-disabled", "false");

  const folderGeometry = await page.evaluate(() => {
    const settings = document.querySelector("#settings-panel").getBoundingClientRect();
    const table = document.querySelector("#evidence-table-panel").getBoundingClientRect();
    const tablist = document.querySelector("#chart-view-tabs");
    const selected = tablist.querySelector('[role="tab"][aria-selected="true"]');
    const selectedBounds = selected.getBoundingClientRect();
    const content = document.querySelector("#chart-view-content");
    const contentBounds = content.getBoundingClientRect();
    const seam = getComputedStyle(selected, "::after");
    return {
      settingsTop: settings.top,
      tableTop: table.top,
      selectedTop: selectedBounds.top,
      selectedBottom: selectedBounds.bottom,
      contentTop: contentBounds.top,
      selectedBorderBottom: getComputedStyle(selected).borderBottomColor,
      tablistBackground: getComputedStyle(tablist).backgroundColor,
      seamBackground: seam.backgroundColor,
      seamHeight: Number.parseFloat(seam.height),
      contentBackground: getComputedStyle(content).backgroundColor,
    };
  });
  expect(Math.abs(folderGeometry.selectedTop - folderGeometry.settingsTop)).toBeLessThanOrEqual(1);
  expect(Math.abs(folderGeometry.selectedTop - folderGeometry.tableTop)).toBeLessThanOrEqual(1);
  expect(Math.abs(folderGeometry.selectedBottom - folderGeometry.contentTop)).toBeLessThanOrEqual(1);
  expect(folderGeometry.selectedBorderBottom).toBe("rgba(0, 0, 0, 0)");
  expect(folderGeometry.tablistBackground).toBe("rgba(0, 0, 0, 0)");
  expect(folderGeometry.seamBackground).toBe(folderGeometry.contentBackground);
  expect(folderGeometry.seamHeight).toBeGreaterThanOrEqual(2);

  await histogram.focus();
  await histogram.press("ArrowRight");
  await expect(scatter).toBeFocused();
  await expect(scatter).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#scatter-display-settings")).toBeVisible();
  await expect(page.locator("#chart-view-content")).toHaveAttribute("aria-labelledby", "chart-tab-scatter");

  await scatter.press("End");
  await expect(model).toBeFocused();
  await expect(model).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#model-settings")).toBeVisible();
  await expect(page.locator("#chart-view-content")).toHaveAttribute("aria-labelledby", "chart-tab-model");

  await model.press("ArrowRight");
  await expect(histogram).toBeFocused();
  await expect(histogram).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#histogram-axis-settings")).toBeVisible();
  expect(errors).toEqual([]);
});

test("model view starts from the RP profile and renders predictions, quantiles, and validation", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");

  const defaults = await page.evaluate(() => {
    const model = window.CEO_BENCHMARK_DATA.predictiveModel;
    return {
      expenses: String(model.rpProfile.expenses),
      revenue: String(model.rpProfile.revenue),
      staff: String(model.rpProfile.staff),
      highestOther: String(model.rpProfile.highest_other_base),
      focus: model.rpProfile.focus_area,
      ea: model.rpProfile.ea_relationship,
      type: model.rpProfile.organization_type,
      title: model.rpProfile.title_group,
      location: model.rpProfile.location_scope,
      remote: model.rpProfile.remote_category,
      fiscalSponsor: model.rpProfile.fiscal_sponsor_category,
      exactFilings: model.training.exactFilings,
      cashProxyFilings: model.training.cashProxyFilings,
      advertisedRecords: model.training.advertisedRecords,
      comparisonRows: model.comparison.length,
      comparison: model.comparison.map(({ key, label, includeHighestOtherPay }) => ({ key, label, includeHighestOtherPay })),
    };
  });
  await page.locator("#stream-select").selectOption("incumbents");
  await page.locator("#measure-select").selectOption("total");
  await selectChartView(page, "model");

  await expect(page.locator("#model-method")).toHaveValue("bayesian");
  await expect(page.locator("#model-use-ad-ranges")).not.toBeChecked();
  await expect(page.locator("#model-include-highest-other")).toBeChecked();
  await expect(page.locator("#model-include-highest-other")).toBeEnabled();
  await expect(page.locator("#model-expenses")).toHaveValue(defaults.expenses);
  await expect(page.locator("#model-revenue")).toHaveValue(defaults.revenue);
  await expect(page.locator("#model-staff")).toHaveValue(defaults.staff);
  await expect(page.locator("#model-highest-other")).toHaveValue(defaults.highestOther);
  await expect(page.locator("#model-highest-other").locator("xpath=ancestor::label").locator(".info-tooltip")).toHaveCount(0);
  await expect(page.locator("#model-year")).toHaveCount(0);
  await expect(page.locator("#model-focus")).toHaveValue(defaults.focus);
  await expect(page.locator("#model-ea")).toHaveValue(defaults.ea);
  await expect(page.locator("#model-organization-type")).toHaveValue(defaults.type);
  await expect(page.locator("#model-title")).toHaveValue(defaults.title);
  await expect(page.locator("#model-location")).toHaveValue(defaults.location);
  await expect(page.locator("#model-remote")).toHaveValue(defaults.remote);
  await expect(page.locator("#model-fiscal-sponsor")).toHaveValue(defaults.fiscalSponsor);
  const zeroCountCategories = await page.evaluate(() => {
    const model = window.CEO_BENCHMARK_DATA.predictiveModel;
    const rows = model.categoricalFeatures.map((definition) => ({
      key: definition.key,
      levels: definition.levels.filter((level, index) => Number(definition.filingCounts[index]) === 0),
    }));
    rows.push({
      key: "ea_relationship",
      levels: model.eaLevels.filter((level, index) => Number(model.eaFilingCounts[index]) === 0),
    });
    return rows;
  });
  const categorySelectors = {
    focus_area: "#model-focus", ea_relationship: "#model-ea",
    organization_type: "#model-organization-type", title_group: "#model-title",
    location_scope: "#model-location", remote_category: "#model-remote",
    fiscal_sponsor_category: "#model-fiscal-sponsor",
  };
  for (const { key, levels } of zeroCountCategories) {
    const available = await page.locator(`${categorySelectors[key]} option`).evaluateAll((options) => options.map((option) => option.value));
    for (const level of levels) expect(available).not.toContain(level);
  }

  await expect(page.locator("#chart-title")).toHaveText("Predicted CEO Salary for Selected Profile");
  await expect(page.locator("#chart-description")).toContainText("posterior predictive distribution");
  await expect(page.locator(".density-line")).toHaveCount(1);
  await expect(page.locator(".model-interval-50")).toHaveCount(1);
  await expect(page.locator(".model-interval-80")).toHaveCount(1);
  await expect(page.locator(".model-interval-95")).toHaveCount(1);
  const intervalGeometry = await page.locator("#salary-chart").evaluate((svg) => [50, 80, 95].map((level) => {
    const interval = svg.querySelector(`.model-interval-${level}`);
    const density = svg.querySelector(".model-density-area");
    return {
      tag: interval?.tagName.toLowerCase(),
      path: interval?.getAttribute("d") || "",
      intervalHeight: interval?.getBBox().height || 0,
      densityHeight: density?.getBBox().height || 0,
    };
  }));
  intervalGeometry.forEach(({ tag, path, intervalHeight, densityHeight }) => {
    expect(tag).toBe("path");
    expect(path.match(/L/g)?.length || 0).toBeGreaterThan(3);
    expect(intervalHeight).toBeGreaterThan(0);
    expect(intervalHeight).toBeLessThanOrEqual(densityHeight + 0.5);
  });
  await expect(page.locator(".rp-reference-guide")).toHaveCount(1);
  await expect(page.locator(".rp-chart-marker")).toHaveCount(1);
  const sharedQuantileMarkCount = await page.locator(".curve-quantile-mark").count();
  expect(sharedQuantileMarkCount).toBeGreaterThan(0);
  await expect(page.locator(".curve-quantile-tick")).toHaveCount(sharedQuantileMarkCount);
  await expect(page.locator(".curve-quantile-tick-outline")).toHaveCount(sharedQuantileMarkCount);
  await expect(page.locator(".curve-quantile-label.percentile")).toHaveCount(sharedQuantileMarkCount);
  await expect(page.locator(".curve-quantile-label.amount")).toHaveCount(sharedQuantileMarkCount);
  const rpReferenceGeometry = await page.locator("#salary-chart").evaluate((svg) => {
    const guide = svg.querySelector(".rp-reference-guide");
    const marker = svg.querySelector(".rp-chart-marker");
    const transform = marker.getAttribute("transform").match(/translate\(([-\d.]+)\s+([-\d.]+)\)/);
    return {
      guideX1: Number(guide.getAttribute("x1")),
      guideX2: Number(guide.getAttribute("x2")),
      guideY1: Number(guide.getAttribute("y1")),
      guideY2: Number(guide.getAttribute("y2")),
      markerX: Number(transform[1]),
      markerY: Number(transform[2]),
      markerRole: marker.getAttribute("role"),
    };
  });
  expect(Math.abs(rpReferenceGeometry.guideX1 - rpReferenceGeometry.markerX)).toBeLessThanOrEqual(0.01);
  expect(Math.abs(rpReferenceGeometry.guideX2 - rpReferenceGeometry.markerX)).toBeLessThanOrEqual(0.01);
  expect(rpReferenceGeometry.guideY1 - rpReferenceGeometry.markerY).toBeCloseTo(14, 1);
  expect(rpReferenceGeometry.guideY2).toBeGreaterThan(rpReferenceGeometry.guideY1);
  expect(rpReferenceGeometry.markerRole).toBe("button");
  const markerClearsAnnotations = await page.locator("#salary-chart").evaluate((svg) => {
    const marker = svg.querySelector(".rp-chart-marker").getBoundingClientRect();
    return [...svg.querySelectorAll(".curve-quantile-mark")].every((label) => {
      const bounds = label.getBoundingClientRect();
      return marker.right + 2 <= bounds.left || bounds.right + 2 <= marker.left
        || marker.bottom + 2 <= bounds.top || bounds.bottom + 2 <= marker.top;
    });
  });
  expect(markerClearsAnnotations).toBe(true);
  await page.locator(".rp-chart-marker").hover();
  await expect(page.locator("#chart-tooltip")).toContainText("Model reference");
  await expect(page.locator("#chart-tooltip")).toContainText("Excluded from model fitting");
  await expect(page.locator("#stat-n-unit")).toHaveText("expected salary");
  await expect(page.locator("#stat-neff-unit")).toHaveText("median");
  await expect(page.locator("#stat-center-unit")).toHaveText("80% prediction range");
  for (const statistic of ["#stat-n", "#stat-neff", "#stat-center"]) {
    await expect(page.locator(statistic)).toContainText("$");
  }

  await expect(page.locator("#quantile-basis")).toContainText("Bayesian multilevel");
  await expect(page.locator(".quantile-cell")).toHaveCount(4);
  expect(await page.locator(".quantile-cell strong").allTextContents()).toEqual(
    expect.arrayContaining([expect.stringMatching(/^\$[\d,.]+[KMB]?$/)]),
  );
  await expect(page.locator("#model-diagnostics")).toBeVisible();
  await expect(page.locator("#model-cv-error")).toHaveText(/^\d+%$/);
  await expect(page.locator("#model-cv-coverage")).toHaveText(/^\d+%$/);
  await expect(page.locator("#model-training-count")).toHaveText(String(defaults.exactFilings + defaults.cashProxyFilings));
  await expect(page.locator('tbody tr[data-id^="SRC-AD"]')).not.toHaveCount(0);
  await expect(page.locator("#organization-table .header-filter-menu:visible")).toHaveCount(0);
  await expect(page.locator("#model-profile-support")).toHaveText(/^(Typical|Sparse)$/);
  await expect(page.locator("#model-profile-reasons")).not.toContainText("0 filing examples");
  await expect(page.locator("#model-limitations")).not.toContainText("0 filing examples");
  await expect(page.locator("#weight-column-label > span")).toHaveText(["Model", "Data"]);
  const tableModelColumnIndexes = await page.locator("#organization-table thead th").evaluateAll((headers) => ({
    paySource: headers.findIndex((header) => header.querySelector('[data-sort="sourceType"]')),
    modelData: headers.findIndex((header) => header.querySelector("#weight-column-sort")),
    score: headers.findIndex((header) => header.querySelector('[data-sort="comparabilityScore"]')),
  }));
  expect(tableModelColumnIndexes.modelData).toBe(tableModelColumnIndexes.paySource + 1);
  expect(tableModelColumnIndexes.score).toBe(tableModelColumnIndexes.modelData + 1);
  // Headers size to their label and control rail; score cells must not widen the column beyond that.
  const scoreColumn = await page.locator("#organization-table .score-column").evaluate((header) => {
    const style = getComputedStyle(header);
    const intrinsic = header.querySelector(".header-controls").getBoundingClientRect().width
      + Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight)
      + Number.parseFloat(style.borderLeftWidth) + Number.parseFloat(style.borderRightWidth);
    return { width: header.getBoundingClientRect().width, intrinsic };
  });
  expect(scoreColumn.width).toBeLessThanOrEqual(scoreColumn.intrinsic + 0.5);
  expect(await page.locator("#organization-table tbody .score-cell").allTextContents())
    .toEqual(expect.not.arrayContaining([expect.stringMatching(/\.\d{2,}/)]));
  await expect(page.locator("#organization-table tbody .metadata-evidence-button", { hasText: "Unknown" })).toHaveCount(0);
  await expect(page.locator("#organization-table tbody .metadata-evidence-button", { hasText: "NA" })).not.toHaveCount(0);
  await expect(page.locator("#chart-view-content #model-method-description")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Robustness" })).toBeVisible();
  const modelDetailsTab = page.getByRole("tab", { name: "Model details" });
  await expect(modelDetailsTab).toBeVisible();
  await expect(page.locator("#results-panel-model-details")).toBeHidden();
  await page.getByRole("tab", { name: "Quantiles" }).focus();
  await page.getByRole("tab", { name: "Quantiles" }).press("End");
  await expect(modelDetailsTab).toBeFocused();
  await expect(modelDetailsTab).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#results-panel-model-details")).toBeVisible();
  await expect.poll(async () => page.locator("#analysis-column").evaluate((column) => {
    const chart = column.querySelector("#chart-panel").getBoundingClientRect().height;
    const results = column.querySelector("#results-panel").getBoundingClientRect().height;
    return results / (chart + results);
  })).toBeGreaterThan(0.57);
  await page.mouse.move(1, 1);
  await expect(page.locator("#chart-tooltip")).toBeHidden();
  await page.locator("#analysis-column").screenshot({ path: "tmp/app-model-details-expanded.png" });
  await expect(page.locator("#model-method-description")).toBeVisible();
  await expect(page.locator("#model-comparison-body tr")).toHaveCount(defaults.comparisonRows);
  expect(defaults.comparisonRows).toBe(21);
  expect(defaults.comparison.map(({ key }) => key)).toEqual(expect.arrayContaining([
    "intercept", "linear", "linear_no_highest", "gam", "gam_no_highest",
    "bayesian", "bayesian_no_highest", "bayesian_ranges", "bayesian_ranges_no_highest",
  ]));
  await expect(page.locator("#model-comparison-body tr.is-selected")).toHaveCount(1);
  await expect(page.locator("#model-contributions .model-contribution")).not.toHaveCount(0);
  await expect(page.locator("#model-comparison-body tr.is-actionable")).toHaveCount(defaults.comparisonRows);
  await expect(page.locator("#model-comparison-body .model-method-button")).toHaveCount(defaults.comparisonRows);
  for (const { key } of defaults.comparison) {
    const row = page.locator(`#model-comparison-body tr[data-method-key="${key}"]`);
    await expect(row).toHaveClass(/is-actionable/);
    await expect(row).toHaveAttribute("tabindex", "0");
    await expect(row.locator(".model-method-button")).toHaveCount(1);
  }
  const compactTable = await page.locator(".model-comparison-scroll").evaluate((scroll) => {
    const table = scroll.querySelector("table");
    const columnWidths = [...table.querySelectorAll("thead th")].map((cell) => cell.getBoundingClientRect().width);
    return {
      scrollWidth: scroll.getBoundingClientRect().width,
      tableWidth: table.getBoundingClientRect().width,
      tableMinWidth: getComputedStyle(table).minWidth,
      columnWidths,
    };
  });
  expect(compactTable.tableMinWidth).toBe("0px");
  expect(compactTable.tableWidth).toBeLessThan(compactTable.scrollWidth + 160);
  expect(compactTable.columnWidths[0]).toBeGreaterThan(Math.max(...compactTable.columnWidths.slice(1)));

  await page.getByRole("button", { name: "About prediction methods" }).hover();
  await expect(page.locator("#help-tooltip")).toContainText("numeric and categorical inputs");
  await expect(page.locator("#help-tooltip")).toContainText("Other methods use numeric inputs");
  await expect(page.locator("#help-tooltip")).toContainText("intercept baseline uses none");

  const numericModelInputs = ["#model-expenses", "#model-revenue", "#model-staff", "#model-highest-other"];
  const linearRow = page.locator('#model-comparison-body tr[data-method-key="linear"]');
  await linearRow.focus();
  await linearRow.press("Enter");
  await expect(page.locator("#model-method")).toHaveValue("linear");
  await expect(page.locator("#model-use-ad-ranges")).toBeDisabled();
  await expect(page.locator("#model-use-ad-ranges")).not.toBeChecked();
  await expect(page.locator("#model-category-inputs")).toBeHidden();
  for (const selector of numericModelInputs) await expect(page.locator(selector)).toBeEnabled();
  await expect(page.locator("#quantile-basis")).toContainText("OLS");
  await expect(page.locator("#model-contributions .model-contribution")).toHaveCount(4);
  await expect(page.locator("#model-contributions .model-no-contributions")).toHaveCount(0);
  await expect(page.locator("#model-profile-support")).toHaveText("Typical");
  await expect(page.locator("#model-profile-reasons")).toBeHidden();
  await expect(page.locator("#model-training-count")).toHaveText(String(defaults.exactFilings));
  await expect(linearRow).toHaveClass(/is-selected/);

  const linearNoHighestRow = page.locator('#model-comparison-body tr[data-method-key="linear_no_highest"]');
  await linearNoHighestRow.click();
  await expect(page.locator("#model-method")).toHaveValue("linear");
  await expect(page.locator("#model-include-highest-other")).not.toBeChecked();
  await expect(page.locator("#model-highest-other")).toBeDisabled();
  await expect(page.locator("#quantile-basis")).toContainText("without other pay");
  await expect(page.locator("#model-contributions .model-contribution")).toHaveCount(3);
  await expect(page.locator("#model-contributions")).not.toContainText("Non-CEO highest base pay");
  await expect(page.locator("#model-profile-support")).toHaveText("Typical");
  await expect(linearNoHighestRow).toHaveClass(/is-selected/);

  const interceptRow = page.locator('#model-comparison-body tr[data-method-key="intercept"]');
  await interceptRow.click();
  await expect(page.locator("#model-method")).toHaveValue("intercept");
  await expect(page.locator("#model-use-ad-ranges")).toBeDisabled();
  await expect(page.locator("#model-use-ad-ranges")).not.toBeChecked();
  await expect(page.locator("#model-include-highest-other")).toBeDisabled();
  await expect(page.locator("#model-category-inputs")).toBeHidden();
  for (const selector of numericModelInputs) await expect(page.locator(selector)).toBeDisabled();
  await expect(page.locator("#quantile-basis")).toContainText("Intercept only");
  await expect(page.locator("#model-contributions .model-contribution")).toHaveCount(0);
  await expect(page.locator("#model-contributions .model-no-contributions")).toHaveText("This method uses no profile inputs.");
  await expect(page.locator("#model-profile-support")).toHaveText("Not used");
  await expect(page.locator("#model-profile-reasons")).toBeHidden();
  await expect(page.locator("#model-training-count")).toHaveText(String(defaults.exactFilings));
  await expect(interceptRow).toHaveClass(/is-selected/);

  await page.locator('#model-comparison-body tr[data-method-key="bayesian_ranges"] td').first().click();
  await expect(page.locator("#model-method")).toHaveValue("bayesian");
  await expect(page.locator("#model-use-ad-ranges")).toBeChecked();
  await expect(page.locator('#model-comparison-body tr[data-method-key="bayesian_ranges"]')).toHaveClass(/is-selected/);

  const gamRow = page.locator('#model-comparison-body tr[data-method-key="gam"]');
  await gamRow.focus();
  await gamRow.press("Enter");
  await expect(page.locator("#model-method")).toHaveValue("gam");
  await expect(page.locator("#model-use-ad-ranges")).toBeDisabled();
  await expect(page.locator("#model-use-ad-ranges")).not.toBeChecked();
  await expect(page.locator("#model-category-inputs")).toBeHidden();
  await expect(page.locator("#model-settings-note")).toContainText("core budget");

  const bayesianRow = page.locator('#model-comparison-body tr[data-method-key="bayesian"]');
  await bayesianRow.focus();
  await bayesianRow.press("Space");
  await expect(page.locator("#model-method")).toHaveValue("bayesian");
  await expect(page.locator("#model-use-ad-ranges")).not.toBeChecked();
  await expect(page.locator("#model-category-inputs")).toBeVisible();
  await expect(page.locator("#model-settings-note")).toContainText("core budget");

  const filingOnlyExpected = await page.locator("#stat-n").textContent();
  await page.locator("#model-use-ad-ranges").check();
  await expect(page.locator("#model-training-count")).toHaveText(String(defaults.exactFilings + defaults.cashProxyFilings + defaults.advertisedRecords));
  await expect(page.locator("#quantile-basis")).toContainText("ad ranges");
  await expect(page.locator("#stat-n")).not.toHaveText(filingOnlyExpected);
  await page.locator("#model-method").selectOption("gam");
  await expect(page.locator("#model-category-inputs")).toBeHidden();
  await expect(page.locator("#model-use-ad-ranges")).toBeDisabled();
  await expect(page.locator("#model-use-ad-ranges")).not.toBeChecked();
  await expect(page.locator("#model-training-count")).toHaveText(String(defaults.exactFilings));
  await expect(page.locator("#quantile-basis")).toContainText("GAM · numeric");
  await expect(page.locator(".density-line")).toHaveCount(1);
  await expect.poll(() => {
    const encoded = new URL(page.url()).searchParams.get("s");
    return encoded ? JSON.parse(Buffer.from(encoded, "base64url").toString()).y : null;
  }).toMatchObject({ m: "g" });
  const gamUrlModelState = JSON.parse(Buffer.from(
    new URL(page.url()).searchParams.get("s"), "base64url",
  ).toString()).y;
  expect(gamUrlModelState).not.toHaveProperty("d");

  const expectedBefore = await page.locator("#stat-n").textContent();
  await page.locator("#model-expenses").fill(String(Number(defaults.expenses) * 2));
  await expect.poll(() => page.locator("#stat-n").textContent()).not.toBe(expectedBefore);
  await selectChartView(page, "histogram");
  await expect(modelDetailsTab).toBeHidden();
  await expect(page.getByRole("tab", { name: "Robustness" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Quantiles" })).toHaveAttribute("aria-selected", "true");
  expect(errors).toEqual([]);
});

test("model diagnostics and saved scenarios use fixed method-specific artifact cohorts", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await page.evaluate(() => localStorage.removeItem("rp-salary-benchmark.scenarios.v1"));
  await page.reload();

  const expected = await page.evaluate(() => {
    const records = window.CEO_BENCHMARK_DATA.predictiveModel.training.records;
    const summarize = (selected) => ({
      records: selected.length,
      organizations: new Set(selected.map((record) => String(record.organization || record.id).trim().toLowerCase())).size,
    });
    return {
      bayesian: summarize(records.filter((record) => record.source === "filing")),
      bayesianRanges: summarize(records),
      gam: summarize(records.filter((record) => record.observation === "exact_base")),
    };
  });

  await page.locator("#sample-select").selectOption("tierA");
  await page.locator('[data-filter-menu="title"] summary').click();
  await page.locator('[data-filter-menu="title"] .filter-actions button').click();
  await expect(page.locator("#stat-n")).toHaveText("0");
  await selectChartView(page, "model");

  const saveModelScenario = async (name) => {
    await page.getByRole("tab", { name: /Compare/ }).click();
    await page.locator("#scenario-name").fill(name);
    await page.getByRole("button", { name: "Save current" }).click();
  };

  await expect(page.locator("#model-training-count")).toHaveText(String(expected.bayesian.records));
  await saveModelScenario("Bayesian filings");

  await page.locator("#model-use-ad-ranges").check();
  await expect(page.locator("#model-training-count")).toHaveText(String(expected.bayesianRanges.records));
  await saveModelScenario("Bayesian ranges");

  await page.locator("#model-method").selectOption("gam");
  await expect(page.locator("#model-training-count")).toHaveText(String(expected.gam.records));
  await saveModelScenario("GAM exact base");

  const summaries = await page.evaluate(() => Object.fromEntries(JSON.parse(
    localStorage.getItem("rp-salary-benchmark.scenarios.v1"),
  ).scenarios.map((scenario) => [scenario.name, {
    records: scenario.summary.records,
    organizations: scenario.summary.organizations,
    filters: scenario.summary.filters,
  }])));
  expect(summaries).toEqual({
    "Bayesian filings": { ...expected.bayesian, filters: "Not applied to model training" },
    "Bayesian ranges": { ...expected.bayesianRanges, filters: "Not applied to model training" },
    "GAM exact base": { ...expected.gam, filters: "Not applied to model training" },
  });
  expect(errors).toEqual([]);
});

test("predictive density stays legible for extreme profile predictions", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await selectChartView(page, "model");
  await expect(page.locator("#salary-chart")).toHaveAttribute("data-model-axis-scale", "linear");

  await page.locator("#model-highest-other").fill("18");
  await expect(page.locator("#salary-chart")).toHaveAttribute("data-model-axis-scale", "log");
  await expect(page.locator("#stat-n")).not.toHaveText("$0K");
  await expect(page.locator("#stat-neff")).not.toHaveText("$0K");
  await expect(page.locator("#stat-center")).not.toHaveText("$0K–$0K");

  const readGeometry = () => page.locator("#salary-chart").evaluate((svg) => {
    const viewBox = svg.viewBox.baseVal;
    const svgBounds = svg.getBoundingClientRect();
    const boxes = [
      ".model-density-area", ".density-line", ".model-interval-50",
      ".model-interval-80", ".model-interval-95", ".model-median-line",
      ".rp-reference-guide",
    ].map((selector) => {
      const element = svg.querySelector(selector);
      const box = element.getBBox();
      return { selector, x: box.x, y: box.y, width: box.width, height: box.height };
    });
    const pathsAreFinite = [...svg.querySelectorAll("path")].every((path) => {
      const data = path.getAttribute("d") || "";
      return data.length > 0 && !/NaN|Infinity/.test(data);
    });
    const outsideAnnotations = [...svg.querySelectorAll(".curve-quantile-mark, .model-axis-tick, .rp-chart-marker")]
      .flatMap((element) => {
        const bounds = element.getBoundingClientRect();
        const inside = bounds.left >= svgBounds.left - 1 && bounds.right <= svgBounds.right + 1
          && bounds.top >= svgBounds.top - 1 && bounds.bottom <= svgBounds.bottom + 1;
        return inside ? [] : [{ className: element.getAttribute("class"),
          left: bounds.left - svgBounds.left, right: bounds.right - svgBounds.left,
          top: bounds.top - svgBounds.top, bottom: bounds.bottom - svgBounds.top }];
      });
    const ticks = [...svg.querySelectorAll(".model-axis-tick")].map((tick) => ({
      value: Number(tick.dataset.value), label: tick.textContent,
    }));
    return {
      viewBox: { width: viewBox.width, height: viewBox.height }, boxes,
      pathsAreFinite, annotationsInsideSvg: outsideAnnotations.length === 0, outsideAnnotations, ticks,
      quantileMarks: svg.querySelectorAll(".curve-quantile-mark").length,
    };
  });
  const geometry = await readGeometry();
  expect(geometry.pathsAreFinite).toBe(true);
  expect(geometry.annotationsInsideSvg).toBe(true);
  expect(geometry.quantileMarks).toBeGreaterThan(0);
  geometry.boxes.forEach(({ selector, x, y, width, height }) => {
    expect(x, `${selector} left edge`).toBeGreaterThanOrEqual(-0.5);
    expect(y, `${selector} top edge`).toBeGreaterThanOrEqual(-0.5);
    expect(x + width, `${selector} right edge`).toBeLessThanOrEqual(geometry.viewBox.width + 0.5);
    expect(y + height, `${selector} bottom edge`).toBeLessThanOrEqual(geometry.viewBox.height + 0.5);
  });
  const interval95 = geometry.boxes.find(({ selector }) => selector === ".model-interval-95");
  expect(interval95.width).toBeGreaterThan(geometry.viewBox.width * 0.05);
  expect(interval95.height).toBeGreaterThan(geometry.viewBox.height * 0.2);
  expect(geometry.ticks.length).toBeGreaterThanOrEqual(4);
  expect(new Set(geometry.ticks.map(({ label }) => label)).size).toBe(geometry.ticks.length);
  expect(geometry.ticks.every(({ value }) => Number.isFinite(value) && value > 0)).toBe(true);
  expect(geometry.ticks.at(-1).value / geometry.ticks[0].value).toBeGreaterThan(20);
  await page.locator("#chart-panel").screenshot({ path: "tmp/model-extreme-small-prediction.png" });

  await page.locator("#model-highest-other").fill("180000000000");
  await expect(page.locator("#salary-chart")).toHaveAttribute("data-model-axis-scale", "log");
  const largeGeometry = await readGeometry();
  expect(largeGeometry.pathsAreFinite).toBe(true);
  expect(largeGeometry.outsideAnnotations).toEqual([]);
  expect(largeGeometry.quantileMarks).toBeGreaterThan(0);
  const largeInterval95 = largeGeometry.boxes.find(({ selector }) => selector === ".model-interval-95");
  expect(largeInterval95.width).toBeGreaterThan(largeGeometry.viewBox.width * 0.05);
  expect(largeInterval95.height).toBeGreaterThan(largeGeometry.viewBox.height * 0.2);
  largeGeometry.boxes.forEach(({ selector, x, y, width, height }) => {
    expect(x, `${selector} large-profile left edge`).toBeGreaterThanOrEqual(-0.5);
    expect(y, `${selector} large-profile top edge`).toBeGreaterThanOrEqual(-0.5);
    expect(x + width, `${selector} large-profile right edge`).toBeLessThanOrEqual(largeGeometry.viewBox.width + 0.5);
    expect(y + height, `${selector} large-profile bottom edge`).toBeLessThanOrEqual(largeGeometry.viewBox.height + 0.5);
  });
  await page.locator("#chart-panel").screenshot({ path: "tmp/model-extreme-large-prediction.png" });
  expect(errors).toEqual([]);
});

test("model state round-trips through the compact URL and participates in undo and redo", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await selectChartView(page, "model");

  await page.locator("#model-highest-other").fill("");
  await expect(page.locator("#model-diagnostics")).toBeHidden();
  await expect(page.locator("#model-comparison-body tr")).toHaveCount(0);
  await expect(page.locator("#model-contributions")).toBeEmpty();
  await expect(page.locator("#model-method-description")).toContainText("required profile inputs are valid");
  await page.locator("#model-include-highest-other").uncheck();
  await expect(page.locator("#model-diagnostics")).toBeVisible();
  await expect(page.locator("#model-highest-other")).toBeDisabled();
  await expect(page.locator("#model-comparison-body tr")).toHaveCount(21);
  await expect(page.locator('#model-comparison-body tr[data-method-key="bayesian_no_highest"]')).toHaveClass(/is-selected/);

  const defaultExpenses = Number(await page.locator("#model-expenses").inputValue());
  const changedExpenses = defaultExpenses + 1_234_567;
  const alternativeFocus = await page.locator("#model-focus option").evaluateAll((options, current) =>
    options.map((option) => option.value).find((value) => value && value !== current),
  await page.locator("#model-focus").inputValue());
  await page.locator("#model-expenses").fill(String(changedExpenses));
  await page.locator("#model-expenses").blur();
  await page.locator("#model-focus").selectOption(alternativeFocus);
  await page.locator("#model-use-ad-ranges").check();
  await page.locator("#quantile-granularity").selectOption("deciles");
  await expect.poll(() => new URL(page.url()).searchParams.has("s")).toBe(true);
  await page.waitForTimeout(100);
  const sharedUrl = page.url();
  const predictionBeforeReload = await page.locator("#stat-n").textContent();
  expect(sharedUrl.length).toBeLessThan(500);
  const encodedModelProfile = JSON.parse(Buffer.from(
    new URL(sharedUrl).searchParams.get("s"), "base64url",
  ).toString()).y;
  expect(encodedModelProfile).not.toHaveProperty("y");
  expect(encodedModelProfile).toMatchObject({ d: 1, x: 0 });
  expect(encodedModelProfile).not.toHaveProperty("h");

  await page.reload();
  await expect(chartViewTab(page, "model")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#model-expenses")).toHaveValue(String(changedExpenses));
  await expect(page.locator("#model-focus")).toHaveValue(alternativeFocus);
  await expect(page.locator("#model-use-ad-ranges")).toBeChecked();
  await expect(page.locator("#model-include-highest-other")).not.toBeChecked();
  await expect(page.locator("#model-highest-other")).toBeDisabled();
  await expect(page.locator("#quantile-granularity")).toHaveValue("deciles");
  await expect(page.locator("#stat-n")).toHaveText(predictionBeforeReload);

  const originalStaff = Number(await page.locator("#model-staff").inputValue());
  const changedStaff = originalStaff + 7;
  await page.locator("#model-staff").fill(String(changedStaff));
  await page.locator("#model-staff").blur();
  await chartViewTab(page, "model").focus();
  await page.keyboard.press("Control+z");
  await expect(page.locator("#model-staff")).toHaveValue(String(originalStaff));
  await page.keyboard.press("Control+Shift+z");
  await expect(page.locator("#model-staff")).toHaveValue(String(changedStaff));

  await page.locator("#model-include-highest-other").check();
  await chartViewTab(page, "model").focus();
  await page.keyboard.press("Control+z");
  await expect(page.locator("#model-include-highest-other")).not.toBeChecked();
  await page.keyboard.press("Control+Shift+z");
  await expect(page.locator("#model-include-highest-other")).toBeChecked();
  await page.locator("#model-include-highest-other").uncheck();

  await page.locator("#model-method").selectOption("linear");
  await expect.poll(async () => {
    const encoded = new URL(page.url()).searchParams.get("s");
    return encoded ? JSON.parse(Buffer.from(encoded, "base64url").toString()).y : null;
  }).toMatchObject({ m: "l", x: 0 });
  await page.locator("#model-method").selectOption("intercept");
  await expect(page.locator("#model-include-highest-other")).toBeDisabled();
  await expect.poll(async () => {
    const encoded = new URL(page.url()).searchParams.get("s");
    return encoded ? JSON.parse(Buffer.from(encoded, "base64url").toString()).y : null;
  }).toMatchObject({ m: "i" });
  const interceptUrlState = JSON.parse(Buffer.from(
    new URL(page.url()).searchParams.get("s"), "base64url",
  ).toString()).y;
  expect(interceptUrlState).not.toHaveProperty("x");
  expect(errors).toEqual([]);
});

test("model specifications, percentile uncertainty, focus shares and driver figures are interactive", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await selectChartView(page, "model");
  await page.locator("#model-method").selectOption("bayesianGam");
  await expect(page.locator("#model-remote")).toHaveValue("Remote");
  const salary = await page.locator(".quantile-cell strong").allTextContents();
  const wide = await page.locator(".quantile-uncertainty").allTextContents();
  await page.locator("#model-compatibility-level").fill("50");
  await page.locator("#model-compatibility-level").blur();
  await expect(page.locator("#quantile-basis")).toContainText("50% credible");
  expect(await page.locator(".quantile-cell strong").allTextContents()).toEqual(salary);
  expect(await page.locator(".quantile-uncertainty").allTextContents()).not.toEqual(wide);
  await page.getByRole("tab", { name: "Model details" }).click();
  await expect(page.locator(".model-spec-button")).toHaveCount(21);
  await page.getByRole("button", { name: "Model specification: Bayesian GAM · with other pay", exact: true }).click();
  const dialog = page.locator("#model-explanation-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Regularized curvature");
  await expect(dialog).toContainText("LKJ(2)");
  const ratio = await dialog.evaluate((element) => element.getBoundingClientRect().width / window.innerWidth);
  expect(ratio).toBeGreaterThan(.8);
  await dialog.getByRole("button", { name: "Close model explanation" }).click();
  await page.getByRole("button", { name: "Inspect Focus area uncertainty", exact: true }).click();
  await expect(dialog.locator("svg")).toHaveAttribute("aria-label", "Focus area effect forest plot");
  await dialog.getByRole("button", { name: "Close model explanation" }).click();
  await page.locator("#model-effect-units").selectOption("log");
  expect((await page.locator(".model-contribution output").allTextContents()).every((value) => !value.includes("%"))).toBe(true);
  await page.locator("#model-focus").selectOption("__mixture__");
  await expect(page.locator("#model-diagnostics")).toBeHidden();
  await page.locator('#model-focus-weights input[data-focus-index="0"]').fill("40");
  await page.locator('#model-focus-weights input[data-focus-index="7"]').fill("60");
  await expect(page.locator("#model-diagnostics")).toBeVisible();
  await expect.poll(() => {
    const encoded = new URL(page.url()).searchParams.get("s");
    return encoded ? JSON.parse(Buffer.from(encoded, "base64url").toString()).y?.j?.[7] : null;
  }).toBe(60);
  await page.reload();
  await expect(page.locator("#model-method")).toHaveValue("bayesianGam");
  await expect(page.locator("#model-focus")).toHaveValue("__mixture__");
  await expect(page.locator('#model-focus-weights input[data-focus-index="7"]')).toHaveValue("60");
  await expect(page.locator("#model-compatibility-level")).toHaveValue("50");
  for (const method of ["svr", "gp"]) {
    await page.locator("#model-method").selectOption(method);
    await expect(page.locator(".density-line")).toHaveCount(1);
    await expect(page.locator(".quantile-uncertainty")).toHaveCount(4);
    await expect(page.locator("#model-category-inputs")).toBeHidden();
    await page.getByRole("tab", { name: "Model details" }).click();
    await page.getByRole("button", { name: "Inspect Expenses uncertainty", exact: true }).click();
    await expect(dialog.locator("svg")).toBeVisible();
    await dialog.getByRole("button", { name: "Close model explanation" }).click();
  }
  expect(errors).toEqual([]);
});

test("Model is unavailable outside the CEO benchmark without entering an invalid view", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/coo-salary-benchmark/");

  const histogram = chartViewTab(page, "histogram");
  const scatter = chartViewTab(page, "scatter");
  const model = chartViewTab(page, "model");
  await expect(model).toHaveAttribute("aria-disabled", "true");
  await expect(model).toHaveAttribute("aria-label", /unavailable.*only for CEO pay/i);
  await model.evaluate((element) => element.click());
  await expect(histogram).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#model-settings")).toBeHidden();

  await histogram.focus();
  await histogram.press("End");
  await expect(scatter).toBeFocused();
  await expect(scatter).toHaveAttribute("aria-selected", "true");
  await expect(model).toHaveAttribute("aria-selected", "false");
  expect(errors).toEqual([]);
});

test("scatter advertised ranges are presentation-only and preserve results", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await page.locator("#stream-select").selectOption("jobAds");
  await selectChartView(page, "scatter");

  await page.locator('.axis-variable-control[aria-label^="Change horizontal"]').click();
  await page.locator("#axis-numerator").selectOption("salary");
  await expect(page.locator("#show-job-ad-intervals")).toBeChecked();
  await expect(page.locator(".job-ad-intervals .job-ad-interval")).not.toHaveCount(0);
  await expect(page.locator("#chart-legend")).toContainText("Advertised range · point is midpoint");
  const rangePoint = page.locator('.scatter-point[aria-label*="advertised range"]').first();
  await expect(rangePoint).toHaveAttribute("aria-label", /advertised range .+ to .+/);
  expect(await page.locator(".job-ad-interval").first().evaluate((interval) => getComputedStyle(interval).pointerEvents)).toBe("none");
  await rangePoint.focus();
  await expect(page.locator("#chart-tooltip")).toBeVisible();
  await expect(page.locator("#chart-tooltip")).toContainText("Advertised range");
  const pointCount = await page.locator(".scatter-point").count();
  const statistics = await page.locator("#stat-n, #stat-neff, #stat-center, #scatter-correlations").allTextContents();
  const quantiles = await page.locator("#quantile-grid").textContent();

  await page.locator("#show-job-ad-intervals").uncheck();
  await expect(page.locator(".job-ad-intervals .job-ad-interval")).toHaveCount(0);
  await expect(page.locator("#chart-legend")).not.toContainText("Advertised range");
  await expect(page.locator(".scatter-point")).toHaveCount(pointCount);
  expect(await page.locator("#stat-n, #stat-neff, #stat-center, #scatter-correlations").allTextContents()).toEqual(statistics);
  expect(await page.locator("#quantile-grid").textContent()).toBe(quantiles);
  expect(errors).toEqual([]);
});

test("chart tabs and model chart reflow within narrow and short containers", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await selectChartView(page, "model");

  const narrowGeometry = await page.locator("#chart-view-tabs").evaluate((tablist) => {
    const bounds = tablist.getBoundingClientRect();
    return {
      overflow: tablist.scrollWidth - tablist.clientWidth,
      tabs: [...tablist.querySelectorAll('[role="tab"]')].map((tab) => {
        const tabBounds = tab.getBoundingClientRect();
        return { left: tabBounds.left - bounds.left, right: tabBounds.right - bounds.left };
      }),
    };
  });
  expect(narrowGeometry.overflow).toBeLessThanOrEqual(1);
  expect(narrowGeometry.tabs.every((tab) => tab.left >= -1 && tab.right <= 391)).toBe(true);
  await expect.poll(() => page.locator("#salary-chart").evaluate((svg) => {
    const wrap = document.querySelector("#chart-wrap").getBoundingClientRect();
    const viewBox = svg.getAttribute("viewBox").split(/\s+/).map(Number);
    return Math.abs(viewBox[2] - wrap.width) <= 2 && Math.abs(viewBox[3] - wrap.height) <= 2;
  })).toBe(true);
  await expect(page.locator("#salary-chart")).toContainText("Predicted CEO Salary");

  await page.setViewportSize({ width: 1024, height: 486 });
  await expect.poll(() => page.locator("#salary-chart").evaluate((svg) => {
    const wrap = document.querySelector("#chart-wrap").getBoundingClientRect();
    const viewBox = svg.getAttribute("viewBox").split(/\s+/).map(Number);
    const svgBounds = svg.getBoundingClientRect();
    return Math.abs(viewBox[2] - wrap.width) <= 2
      && Math.abs(viewBox[3] - wrap.height) <= 2
      && svgBounds.width <= wrap.width + 1
      && svgBounds.height <= wrap.height + 1;
  })).toBe(true);
  expect(errors).toEqual([]);
});

test("GoodStructures discoveries retain native pay and conservative sample dispositions", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await expect(page.locator("#chart-title")).toHaveText("Distribution of CEO Salary");

  const integration = await page.evaluate(() => {
    const ids = [
      "SRC-AD-CAIF-2026",
      "SRC-AD-ALLFED-2026",
      "SRC-AD-AAPO-2026",
      "SRC-AD-TAIMAKA-2025",
      "SRC-AD-EAD-2026",
      "SRC-AD-SCREWWORM-2025",
      "SRC-AD-FIRST-EMBRACE-2026",
    ];
    return Object.fromEntries(window.CEO_BENCHMARK_DATA.jobAds
      .filter((row) => ids.includes(row.id))
      .map((row) => [row.id, {
        auditStatus: row.auditStatus,
        defaultIncluded: row.defaultIncluded,
        analysisStatus: row.analysisStatus,
        salary: row.salary.base,
        reportedRange: row.reportedRange,
        reportedCurrency: row.reportedCurrency,
        reportedPayPeriod: row.reportedPayPeriod,
        cachedSource: row.cachedSource,
        secondaryCachedSource: row.secondaryCachedSource,
      }]));
  });

  expect(Object.keys(integration)).toHaveLength(7);
  expect(Object.values(integration).every((row) => row.auditStatus === "verified")).toBe(true);
  expect(Object.entries(integration)
    .filter(([, row]) => row.defaultIncluded)
    .map(([id]) => id)
    .sort()).toEqual([]);
  // The GBP and EUR postings are currency and labor-market sensitivities.
  expect(Object.entries(integration)
    .filter(([, row]) => row.analysisStatus === "sensitivity_only")
    .map(([id]) => id)
    .sort()).toEqual(["SRC-AD-CAIF-2026", "SRC-AD-EAD-2026", "SRC-AD-SCREWWORM-2025", "SRC-AD-TAIMAKA-2025"]);
  expect(integration["SRC-AD-ALLFED-2026"]).toMatchObject({
    salary: null,
    reportedRange: { low: 60, high: 65 },
    reportedCurrency: "USD",
    reportedPayPeriod: "hour",
    cachedSource: "evidence/original/src-ad-allfed-2026.html",
  });
  expect(integration["SRC-AD-TAIMAKA-2025"].secondaryCachedSource)
    .toBe("evidence/original/src-ad-taimaka-2025-original.pdf");

  await page.locator("#stream-select").selectOption("jobAds");
  await expect(page.locator('#organization-table tr[data-id="SRC-AD-CAIF-2026"] .reported-salary-cell'))
    .toHaveText("£90K–140K");
  await expect(page.locator('#organization-table tr[data-id="SRC-AD-EAD-2026"] .reported-salary-cell'))
    .toHaveText("€60K–75K");
  await expect(page.locator('#organization-table tr[data-id="SRC-AD-ALLFED-2026"]')).toHaveCount(0);
  const caif = page.locator('#organization-table tr[data-id="SRC-AD-CAIF-2026"]');
  await caif.locator(".preview-button").click();
  await expect(page.locator("#dialog-cached")).toHaveAttribute("href", "evidence/original/src-ad-caif-2026.html");
  await page.locator("#dialog-category-provenance summary").click();
  await expect(page.getByRole("link", { name: "GoodStructures posting integration ↗" }))
    .toHaveAttribute("href", "benchmark/enrichment/goodstructures_job_ad_integration.md");
  await page.locator(".dialog-close").click();
  const taimaka = page.locator('#organization-table tr[data-id="SRC-AD-TAIMAKA-2025"]');
  await taimaka.locator(".preview-button").click();
  await expect(page.locator("#dialog-secondary-cached"))
    .toHaveAttribute("href", "evidence/original/src-ad-taimaka-2025-original.pdf");
  await page.locator(".dialog-close").click();
  expect(errors).toEqual([]);
});

test("table headers stack compact sort and filter controls at desktop and constrained widths", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  for (const { width, height, screenshot } of [
    { width: 1440, height: 900, screenshot: "tmp/app-table-header-controls-desktop.png" },
    { width: 900, height: 720, screenshot: "tmp/app-table-header-controls-constrained.png" },
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/ceo-salary-benchmark/?profile=RP");
    await page.locator(".table-panel").scrollIntoViewIfNeeded();

    const placements = await page.locator("thead th.filterable-column").evaluateAll((headers) => headers.map((header) => {
      const bounds = header.getBoundingClientRect();
      const controlsElement = header.querySelector(".header-controls");
      const controls = controlsElement.getBoundingClientRect();
      const sortButton = header.querySelector("button[data-sort]");
      const sort = sortButton.getBoundingClientRect();
      const sortIcon = getComputedStyle(sortButton, "::after");
      const filterSummary = header.querySelector(".header-filter-menu summary");
      const filterIcon = getComputedStyle(filterSummary, "::before");
      const filter = header.querySelector(".header-filter-menu").getBoundingClientRect();
      const labelRange = document.createRange();
      labelRange.selectNodeContents(sortButton);
      const labelRight = Math.max(...Array.from(labelRange.getClientRects(), rect => rect.right));
      const sortIconTop = controls.top + Number.parseFloat(sortIcon.top);
      const sortIconRight = controls.right - Number.parseFloat(sortIcon.right);
      const sortGlyphShift = new DOMMatrixReadOnly(sortIcon.transform).m42;
      const filterGlyphShift = new DOMMatrixReadOnly(filterIcon.transform).m42;
      const sortIconCenter = {
        x: sortIconRight - Number.parseFloat(sortIcon.width) / 2,
        y: sortIconTop + Number.parseFloat(sortIcon.height) / 2 + sortGlyphShift,
      };
      const filterIconCenter = {
        x: filter.left + filter.width / 2,
        y: filter.top + filter.height / 2 + filterGlyphShift,
      };
      const hitElement = document.elementFromPoint(sortIconCenter.x, sortIconCenter.y);
      const sortIconIsVisible = sortIconCenter.x >= 0 && sortIconCenter.x < innerWidth
        && sortIconCenter.y >= 0 && sortIconCenter.y < innerHeight;
      return {
        sortKey: sortButton.dataset.sort,
        headerHeight: bounds.height,
        filterWidth: filter.width,
        filterHeight: filter.height,
        verticalGap: filter.top - sortIconTop - Number.parseFloat(sortIcon.height),
        glyphCenterGap: filterIconCenter.y - sortIconCenter.y,
        labelToIconGap: sortIconCenter.x - sort.right,
        labelClearance: filter.left - labelRight,
        rightOffset: Math.abs(filter.right - sortIconRight),
        contained: controls.left >= bounds.left && controls.right <= bounds.right
          && filter.left >= controls.left && filter.right <= controls.right,
        sortTargetHeight: sort.height,
        controlHeight: controls.height,
        sortGlyphShift,
        filterGlyphShift,
        sortIconCenter,
        sortIconIsVisible,
        sortIconHit: hitElement?.closest?.("button[data-sort]") === sortButton,
        separatorRight: getComputedStyle(header).borderRightColor,
        separatorBottom: getComputedStyle(header).borderBottomColor,
      };
    }));
    expect(placements.length).toBeGreaterThan(0);
    expect(placements.every((placement) => (
      placement.filterWidth >= 24 && placement.filterWidth <= 24.5
      && placement.filterHeight >= 24 && placement.filterHeight <= 24.5
      && placement.headerHeight >= 48.5 && placement.headerHeight <= 49.5
      && Math.abs(placement.verticalGap) <= 0.5
      && placement.glyphCenterGap >= 11.5 && placement.glyphCenterGap <= 12.5
      && placement.labelToIconGap >= 10 && placement.labelToIconGap <= 12.5
      && placement.labelClearance >= -0.5
      && placement.rightOffset <= 0.5 && placement.contained
      && placement.sortTargetHeight >= 48 && placement.controlHeight >= 48
      && Math.abs(placement.sortGlyphShift - 6) <= 0.1
      && Math.abs(placement.filterGlyphShift + 6) <= 0.1
      && (!placement.sortIconIsVisible || placement.sortIconHit)
      && placement.separatorRight === "rgb(117, 204, 236)"
      && placement.separatorBottom === "rgb(117, 204, 236)"
    )), JSON.stringify(placements)).toBe(true);

    const titleSort = page.locator('thead button[data-sort="title"]');
    const titlePlacement = placements.find((placement) => placement.sortKey === "title");
    await page.mouse.move(titlePlacement.sortIconCenter.x, titlePlacement.sortIconCenter.y);
    await expect(titleSort).toHaveCSS("cursor", "pointer");
    expect(await titleSort.evaluate((element) => getComputedStyle(element, "::after").color)).toBe("rgb(45, 104, 133)");
    await page.mouse.click(titlePlacement.sortIconCenter.x, titlePlacement.sortIconCenter.y);
    await expect(titleSort.locator("xpath=ancestor::th")).toHaveAttribute("aria-sort", "ascending");
    await titleSort.focus();
    await page.keyboard.press("Enter");
    await expect(titleSort.locator("xpath=ancestor::th")).toHaveAttribute("aria-sort", "descending");
    expect(await titleSort.evaluate((element) => getComputedStyle(element, "::after").borderTopWidth)).toBe("0px");
    expect(await titleSort.evaluate((element) => getComputedStyle(element, "::after").backgroundColor)).toBe("rgba(0, 0, 0, 0)");

    const titleFilter = page.locator('[data-filter-menu="title"] summary');
    await titleFilter.focus();
    await expect(titleFilter).toHaveCSS("outline-style", "solid");
    await page.keyboard.press("Enter");
    await expect(titleFilter.locator("xpath=..")).toHaveAttribute("open", "");
    const firstOption = page.locator('[data-filter-menu="title"] .filter-options input').first();
    await firstOption.focus();
    await page.keyboard.press("Space");
    await expect(titleFilter).toHaveAttribute("data-active", "true");
    await expect(titleFilter).toHaveCSS("border-top-width", "0px");
    await expect(titleFilter).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await page.keyboard.press("Escape");
    await expect(titleFilter.locator("xpath=..")).not.toHaveAttribute("open", "");
    await expect(titleFilter).toBeFocused();

    await page.evaluate(() => document.activeElement?.blur());
    await page.locator(".table-panel").screenshot({ path: screenshot });
    await page.locator('thead button[data-sort="comparabilityScore"]').scrollIntoViewIfNeeded();
    await page.locator(".table-panel").screenshot({ path: screenshot.replace(".png", "-score.png") });
  }
  for (const zoom of [1.25, 1.5, 2]) {
    await page.evaluate(value => { document.body.style.zoom = String(value); }, zoom);
    const overlaps = await page.locator("thead th.filterable-column").evaluateAll(headers => headers.flatMap(header => {
      const button = header.querySelector("button[data-sort]");
      const range = document.createRange();
      range.selectNodeContents(button);
      const right = Math.max(...Array.from(range.getClientRects(), rect => rect.right));
      const filter = header.querySelector(".header-filter-menu").getBoundingClientRect();
      return right > filter.left + 0.5 || filter.right > header.getBoundingClientRect().right + 0.5
        ? [button.dataset.sort] : [];
    }));
    expect(overlaps, `Header overlap at ${zoom * 100}% zoom`).toEqual([]);
  }
  expect(errors).toEqual([]);
});

test("desktop and narrow layouts render", async ({ page }) => {
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  const scrollingPanel = page.locator(".settings-panel");
  const overflowPanel = await scrollingPanel.evaluate((element) => ({
    width: element.clientWidth, scrollWidth: element.scrollWidth,
    scrollHeight: element.scrollHeight, clientHeight: element.clientHeight,
    gutter: getComputedStyle(element).scrollbarGutter,
    overflowX: getComputedStyle(element).overflowX,
  }));
  expect(overflowPanel.scrollHeight).toBeGreaterThan(overflowPanel.clientHeight);
  expect(overflowPanel.gutter).toContain("stable");
  expect(overflowPanel.overflowX).toBe("hidden");
  expect(overflowPanel.scrollWidth).toBeLessThanOrEqual(overflowPanel.width + 1);
  const hiddenScrollbarWidth = await scrollingPanel.evaluate((element) => {
    element.style.overflowY = "hidden";
    const width = element.clientWidth;
    element.style.overflowY = "";
    return width;
  });
  expect(hiddenScrollbarWidth).toBe(overflowPanel.width);
  await page.getByRole("button", { name: "About pay sources" }).hover();
  await expect(page.locator("#help-tooltip")).toBeVisible();
  const desktopTooltip = await page.locator("#help-tooltip").boundingBox();
  expect(desktopTooltip.x + desktopTooltip.width).toBeLessThanOrEqual(1440);
  await page.screenshot({ path: "tmp/app-desktop.png", fullPage: true });
  await page.locator('[data-filter-menu="title"] summary').click();
  await page.screenshot({ path: "tmp/app-title-filter.png", fullPage: true });
  await page.locator('[data-filter-menu="title"] summary').click();
  await page.locator('#weighting-components input[value="size"]').check();
  await page.locator('#weighting-components input[value="staff"]').check();
  await page.screenshot({ path: "tmp/app-weighting.png", fullPage: true });
  await page.locator("#size-controls").screenshot({ path: "tmp/app-weighting-curves.png" });
  await page.locator('#weighting-components input[value="tier"]').check();
  await page.locator("#discrete-weight-editors").screenshot({ path: "tmp/app-discrete-weights.png" });
  await page.locator('#weighting-components input[value="eaAffinity"]').check();
  await page.locator('#weighting-components input[value="structure"]').check();
  expect(await scrollingPanel.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await expect(page.locator(".weighting-field")).toHaveCSS("position", "sticky");
  await scrollingPanel.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  const settingsBounds = await scrollingPanel.boundingBox();
  const stickyWeightBounds = await page.locator(".weighting-field").boundingBox();
  const stickyLegendBounds = await page.locator(".weighting-title").boundingBox();
  expect(stickyWeightBounds.y).toBeGreaterThanOrEqual(settingsBounds.y);
  expect(stickyWeightBounds.y).toBeLessThanOrEqual(settingsBounds.y + 3);
  expect(stickyLegendBounds.y - stickyWeightBounds.y).toBeGreaterThanOrEqual(10);
  await expect(page.locator(".weighting-field")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  expect(await page.locator("#weighting-description").evaluate((description) => description.closest(".weighting-field"))).toBeNull();
  expect(stickyWeightBounds.y + stickyWeightBounds.height).toBeLessThan(settingsBounds.y + settingsBounds.height);
  await scrollingPanel.screenshot({ path: "tmp/app-sticky-weight-components.png" });
  await page.locator("#reset-settings").click();
  await page.locator("#stream-select").selectOption("combined");
  await selectChartView(page, "scatter");
  await expect(page.locator(".point-size-legend")).toHaveCount(0);
  await page.locator("#chart-color").selectOption("sourceType");
  await page.screenshot({ path: "tmp/app-scatter.png", fullPage: true });
  await page.locator("#reset-settings").click();
  await page.setViewportSize({ width: 1024, height: 486 });
  const compactChartBounds = await page.locator(".chart-panel").boundingBox();
  expect(compactChartBounds.y + compactChartBounds.height).toBeLessThanOrEqual(486);
  const overflowingDistributionChoice = await page.locator('.choice-group').first().evaluate((group) =>
    [...group.querySelectorAll("label")].some((label) => label.scrollWidth > label.clientWidth));
  expect(overflowingDistributionChoice).toBe(false);
  await page.setViewportSize({ width: 1440, height: 900 });
  const restoredChartBounds = await page.locator(".chart-panel").boundingBox();
  expect(restoredChartBounds.height).toBeLessThan(700);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.locator(".info-tooltip").first().hover();
  const tooltipBox = await page.locator("#help-tooltip").boundingBox();
  expect(tooltipBox.x).toBeGreaterThanOrEqual(0);
  expect(tooltipBox.y).toBeGreaterThanOrEqual(0);
  expect(tooltipBox.x + tooltipBox.width).toBeLessThanOrEqual(390);
  expect(tooltipBox.y + tooltipBox.height).toBeLessThanOrEqual(844);
  await expect(page.locator("#salary-chart")).toBeVisible();
  await expect(page.locator("#organization-table")).toBeVisible();
  await page.locator(".bar-block").first().hover();
  const chartTooltipBox = await page.locator("#chart-tooltip").boundingBox();
  expect(chartTooltipBox.x).toBeGreaterThanOrEqual(0);
  expect(chartTooltipBox.y).toBeGreaterThanOrEqual(0);
  expect(chartTooltipBox.x + chartTooltipBox.width).toBeLessThanOrEqual(390);
  expect(chartTooltipBox.y + chartTooltipBox.height).toBeLessThanOrEqual(844);
  await page.screenshot({ path: "tmp/app-mobile.png", fullPage: true });
});

test("panel dividers resize, persist, and make charts reflow to their containers", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1800, height: 1000 });
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  const initialUrl = page.url();

  const settings = page.locator("#settings-panel");
  const table = page.locator("#evidence-table-panel");
  const chart = page.locator("#chart-panel");
  const settingsDivider = page.locator('#settings-panel-resizer[role="separator"]');
  const tableDivider = page.locator('#table-panel-resizer[role="separator"]');
  const resultsDivider = page.locator('#results-panel-resizer[role="separator"]');
  const chartChildrenAreContained = () => chart.evaluate((panel) => {
    const panelBox = panel.getBoundingClientRect();
    const children = [
      panel.querySelector(".chart-heading"),
      panel.querySelector(".scatter-controls:not([hidden])"),
      panel.querySelector("#chart-wrap"),
      panel.querySelector("#chart-legend"),
    ].filter(Boolean);
    const legend = panel.querySelector("#chart-legend");
    const wrap = panel.querySelector("#chart-wrap");
    return panel.scrollHeight <= panel.clientHeight + 1
      && children.every((child) => {
        const box = child.getBoundingClientRect();
        return box.top >= panelBox.top - 1 && box.bottom <= panelBox.bottom + 1;
      })
      && legend.offsetHeight >= 14
      && wrap.offsetHeight >= 80;
  });
  await expect(settingsDivider).toBeVisible();
  await expect(tableDivider).toBeVisible();
  await expect(resultsDivider).toBeVisible();
  const defaultResultsRatio = await page.evaluate(() => (
    document.querySelector("#results-panel").getBoundingClientRect().height
      / document.querySelector("#analysis-column").getBoundingClientRect().height
  ));
  expect(defaultResultsRatio).toBeGreaterThanOrEqual(0.24);
  expect(defaultResultsRatio).toBeLessThanOrEqual(0.26);

  const settingsBefore = await settings.boundingBox();
  const settingsHandle = await settingsDivider.boundingBox();
  await page.mouse.move(settingsHandle.x + settingsHandle.width / 2, settingsHandle.y + settingsHandle.height / 2);
  await page.mouse.down();
  await page.mouse.move(settingsHandle.x + settingsHandle.width / 2 + 72, settingsHandle.y + settingsHandle.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await settings.boundingBox()).width).toBeGreaterThan(settingsBefore.width + 55);

  const tableBefore = await table.boundingBox();
  const tableHandle = await tableDivider.boundingBox();
  await page.mouse.move(tableHandle.x + tableHandle.width / 2, tableHandle.y + tableHandle.height / 2);
  await page.mouse.down();
  await page.mouse.move(tableHandle.x + tableHandle.width / 2 - 64, tableHandle.y + tableHandle.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await table.boundingBox()).width).toBeGreaterThan(tableBefore.width + 48);

  const chartBefore = await chart.boundingBox();
  const resultsHandle = await resultsDivider.boundingBox();
  await page.mouse.move(resultsHandle.x + resultsHandle.width / 2, resultsHandle.y + resultsHandle.height / 2);
  await page.mouse.down();
  await page.mouse.move(resultsHandle.x + resultsHandle.width / 2, resultsHandle.y + resultsHandle.height / 2 + 70, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await chart.boundingBox()).height).toBeGreaterThan(chartBefore.height + 52);

  const chartGeometry = await page.locator("#salary-chart").evaluate((svg) => {
    const wrap = document.querySelector("#chart-wrap").getBoundingClientRect();
    const values = svg.getAttribute("viewBox").split(/\s+/).map(Number);
    return { wrapWidth: wrap.width, wrapHeight: wrap.height, viewWidth: values[2], viewHeight: values[3] };
  });
  expect(Math.abs(chartGeometry.wrapWidth - chartGeometry.viewWidth)).toBeLessThanOrEqual(2);
  expect(Math.abs(chartGeometry.wrapHeight - chartGeometry.viewHeight)).toBeLessThanOrEqual(2);
  expect(page.url()).toBe(initialUrl);

  const storedLayout = await page.evaluate(() => JSON.parse(localStorage.getItem("rp-salary-benchmark.layout.v1")));
  expect(storedLayout.version).toBe(1);
  const persistedWidth = (await settings.boundingBox()).width;
  const persistedTableWidth = (await table.boundingBox()).width;
  const persistedChartHeight = (await chart.boundingBox()).height;
  await page.reload();
  await expect.poll(async () => Math.abs((await settings.boundingBox()).width - persistedWidth)).toBeLessThanOrEqual(3);
  expect(Math.abs((await table.boundingBox()).width - persistedTableWidth)).toBeLessThanOrEqual(3);
  expect(Math.abs((await chart.boundingBox()).height - persistedChartHeight)).toBeLessThanOrEqual(3);
  expect(page.url()).toBe(initialUrl);

  for (const divider of [settingsDivider, tableDivider, resultsDivider]) {
    const aria = await divider.evaluate((element) => ({
      minimum: Number(element.getAttribute("aria-valuemin")),
      current: Number(element.getAttribute("aria-valuenow")),
      maximum: Number(element.getAttribute("aria-valuemax")),
    }));
    expect(aria.current).toBeGreaterThanOrEqual(aria.minimum);
    expect(aria.current).toBeLessThanOrEqual(aria.maximum);
  }

  const keyboardWidth = (await settings.boundingBox()).width;
  await settingsDivider.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await settings.boundingBox()).width).toBeGreaterThan(keyboardWidth + 10);
  await page.keyboard.press("Home");
  await expect.poll(async () => (await settings.boundingBox()).width).toBeLessThan(keyboardWidth - 20);

  await page.evaluate(() => {
    document.body.style.zoom = "1.5";
    window.dispatchEvent(new Event("resize"));
  });
  const zoomedSettingsBefore = await settings.boundingBox();
  const zoomedHandle = await settingsDivider.boundingBox();
  await page.mouse.move(zoomedHandle.x + zoomedHandle.width / 2, zoomedHandle.y + zoomedHandle.height / 2);
  await page.mouse.down();
  await page.mouse.move(zoomedHandle.x + zoomedHandle.width / 2 + 60, zoomedHandle.y + zoomedHandle.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await settings.boundingBox()).width).toBeGreaterThan(zoomedSettingsBefore.width + 45);
  await page.evaluate(() => {
    document.body.style.zoom = "1";
    window.dispatchEvent(new Event("resize"));
  });

  await selectChartView(page, "scatter");
  await page.locator("#chart-color").selectOption("topic");
  const desktopSettingsHandle = await settingsDivider.boundingBox();
  await page.mouse.move(desktopSettingsHandle.x + desktopSettingsHandle.width / 2, desktopSettingsHandle.y + desktopSettingsHandle.height / 2);
  await page.mouse.down();
  await page.mouse.move(1799, desktopSettingsHandle.y + desktopSettingsHandle.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await chart.boundingBox()).width).toBeLessThanOrEqual(365);
  const compactDesktopAnalysis = await page.locator("#analysis-column").boundingBox();
  const desktopResultsHandle = await resultsDivider.boundingBox();
  await page.mouse.move(desktopResultsHandle.x + desktopResultsHandle.width / 2, desktopResultsHandle.y + desktopResultsHandle.height / 2);
  await page.mouse.down();
  await page.mouse.move(desktopResultsHandle.x + desktopResultsHandle.width / 2, compactDesktopAnalysis.y + 1, { steps: 6 });
  await page.mouse.up();
  await expect.poll(chartChildrenAreContained).toBe(true);
  expect((await page.locator("#results-panel").boundingBox()).height).toBeGreaterThan(300);
  await settingsDivider.focus();
  await page.keyboard.press("Home");
  await resultsDivider.focus();
  await page.keyboard.press("Home");
  await selectChartView(page, "histogram");

  await page.setViewportSize({ width: 1024, height: 486 });
  await expect(settingsDivider).toBeVisible();
  await expect(resultsDivider).toBeVisible();
  await expect(tableDivider).toBeHidden();
  await resultsDivider.focus();
  await page.keyboard.press("Home");
  const compactChartHeight = (await chart.boundingBox()).height;
  const compactResultsHandle = await resultsDivider.boundingBox();
  await page.mouse.move(compactResultsHandle.x + compactResultsHandle.width / 2, compactResultsHandle.y + compactResultsHandle.height / 2);
  await page.mouse.down();
  await page.mouse.move(compactResultsHandle.x + compactResultsHandle.width / 2, compactResultsHandle.y + compactResultsHandle.height / 2 + 1);
  await page.mouse.up();
  await expect.poll(async () => Math.abs((await chart.boundingBox()).height - compactChartHeight)).toBeLessThan(10);
  await expect.poll(async () => page.locator("#salary-chart").evaluate((svg) => {
    const wrap = document.querySelector("#chart-wrap").getBoundingClientRect();
    const values = svg.getAttribute("viewBox").split(/\s+/).map(Number);
    return Math.abs(wrap.width - values[2]) <= 2 && Math.abs(wrap.height - values[3]) <= 2;
  })).toBe(true);

  const compactAnalysis = await page.locator("#analysis-column").boundingBox();
  const dragResultsDividerTo = async (clientY) => {
    const handle = await resultsDivider.boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle.x + handle.width / 2, clientY, { steps: 5 });
    await page.mouse.up();
  };
  await dragResultsDividerTo(compactAnalysis.y + 1);
  await expect.poll(chartChildrenAreContained).toBe(true);
  const expandedResultsHeight = (await page.locator("#results-panel").boundingBox()).height;
  await dragResultsDividerTo(compactAnalysis.y + compactAnalysis.height - 1);
  const compactResultsHeight = (await page.locator("#results-panel").boundingBox()).height;
  expect(expandedResultsHeight - compactResultsHeight).toBeGreaterThan(30);
  await dragResultsDividerTo(compactAnalysis.y + 1);
  await expect.poll(chartChildrenAreContained).toBe(true);

  await selectChartView(page, "scatter");
  await page.locator("#chart-color").selectOption("topic");
  await expect.poll(async () => page.locator("#salary-chart").evaluate((svg) => {
    const wrap = document.querySelector("#chart-wrap").getBoundingClientRect();
    const values = svg.getAttribute("viewBox").split(/\s+/).map(Number);
    return Math.abs(wrap.width - values[2]) <= 2 && Math.abs(wrap.height - values[3]) <= 2;
  })).toBe(true);
  await expect.poll(chartChildrenAreContained).toBe(true);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(settingsDivider).toBeHidden();
  await expect(resultsDivider).toBeHidden();
  await expect(tableDivider).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

test("clickable value and ratio axes drive plots, fits, quantiles, and correlations", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");

  const horizontalAxis = () => page.locator('.axis-variable-control[aria-label^="Change horizontal"]');
  const verticalAxis = () => page.locator('.axis-variable-control[aria-label^="Change vertical"]');
  await expect(horizontalAxis()).toHaveCount(1);
  await expect(page.locator('input[name="histogram-axis-mode"][value="value"]')).toBeChecked();
  await expect(page.locator('input[name="histogram-axis-scale"][value="linear"]')).toBeChecked();
  await expect(page.locator("#histogram-axis-settings")).not.toContainText("Horizontal axis");
  await expect(page.locator("#axis-settings-context")).toHaveCount(0);
  await expect(page.locator("#histogram-axis-settings")).toContainText("Axis Value");
  await expect(page.locator("#histogram-axis-settings")).toContainText("Axis Scale");
  await expect(page.locator("#histogram-axis-settings")).not.toContainText("Type");
  expect((await page.locator("#histogram-axis-settings label").allTextContents()).map((value) => value.trim()))
    .toEqual(["Measure", "Ratio", "Linear", "Log"]);
  await expect(horizontalAxis()).not.toContainText("log scale");
  const horizontalControlAlignment = await horizontalAxis().evaluate((control) => {
    const label = control.querySelector(".axis-variable-label");
    const triangle = control.querySelector(".axis-variable-triangle");
    const labelBox = label.getBBox();
    const triangleBox = triangle.getBBox();
    return {
      decoration: getComputedStyle(label).textDecorationLine,
      centerDifference: Math.abs((labelBox.y + labelBox.height / 2) - (triangleBox.y + triangleBox.height / 2)),
    };
  });
  expect(horizontalControlAlignment.decoration).toBe("none");
  expect(horizontalControlAlignment.centerDifference).toBeLessThan(2);
  await horizontalAxis().click();
  await expect(page.locator("#axis-selector-popover")).toBeVisible();
  await expect(page.locator("#axis-selector-title")).toHaveText("Histogram axis");
  await expect(page.locator("#axis-numerator-label")).toHaveText("Measure");
  await expect(page.locator("#axis-denominator-field")).toBeHidden();
  const positionOptionCount = await page.locator("#position-menu [data-position-key]").count();
  const payOptions = page.locator('#axis-numerator optgroup[label="Pay"] option');
  const organizationStatOptions = page.locator('#axis-numerator optgroup[label="Organization statistics"] option');
  await expect(payOptions).toHaveCount(positionOptionCount + 2);
  await expect(organizationStatOptions).toHaveCount(5);
  await expect(page.locator('#axis-numerator optgroup[label="Pay"] option[value="highestPaidOtherEmployee"]')).toHaveCount(1);
  await expect(page.locator("#axis-numerator option")).toHaveCount(positionOptionCount + 7);
  const [expectedCeoCooBasePairs, bandedCeoCooBasePairs] = await page.evaluate((operations) => {
    const data = window.CEO_BENCHMARK_DATA;
    const filingSourceId = (row) => row.sourceId || String(row.id || "").split("::", 1)[0];
    const coosBySource = new Map();
    operations
      .filter((row) => row.defaultIncluded && row.salary?.base > 0)
      .forEach((row) => {
        const sourceId = filingSourceId(row);
        coosBySource.set(sourceId, [...(coosBySource.get(sourceId) || []), row]);
      });
    const pairs = data.incumbents.filter((row) => (
      row.defaultIncluded
      && row.salary?.base > 0
      && (coosBySource.get(filingSourceId(row)) || []).length === 1
    ));
    return [pairs.length, pairs.filter((row) => row.expenses >= 3e6 && row.expenses <= 35e6).length];
  }, await pooledOperationsRows(page));
  expect(expectedCeoCooBasePairs).toBe(29);
  await expect(page.locator('#axis-numerator option[value="position:operations_leadership"]'))
    .toHaveText(`COO / Operations leadership pay · matching records: ${expectedCeoCooBasePairs}`);
  await page.locator("#axis-selector-close").click();
  await expect(page.locator('tbody tr[data-id][data-plot-eligible="false"]')).toHaveCount(0);
  await page.locator('input[name="histogram-axis-mode"][value="ratio"]').check();
  await horizontalAxis().click();
  await page.locator("#axis-denominator").selectOption("position:operations_leadership");
  await expect(page.locator("#stat-n")).toHaveText(String(bandedCeoCooBasePairs));
  await expect(page.locator("#salary-chart")).toContainText("CEO Salary / Operations leadership salary");
  const checkedCeoCooEligible = page.locator('tbody tr[data-id][data-plot-eligible="true"] .row-toggle:checked');
  await expect(checkedCeoCooEligible).toHaveCount(bandedCeoCooBasePairs);
  const checkedCeoCooIneligible = page.locator('tbody tr[data-id][data-plot-eligible="false"] .row-toggle:checked');
  await expect(checkedCeoCooIneligible).not.toHaveCount(0);
  await expect(checkedCeoCooEligible.first()).toHaveCSS("accent-color", "rgb(45, 104, 133)");
  await expect(checkedCeoCooIneligible.first()).toHaveCSS("accent-color", "rgb(123, 137, 143)");
  await expect(page.locator('thead button[data-sort="plotEligibility"]')).toHaveCount(0);
  const inclusionSort = page.locator('thead button[data-sort="inclusion"]');
  await expect(inclusionSort).toHaveCount(1);
  const eligibleUncheckedId = await checkedCeoCooEligible.first().locator("xpath=../..").getAttribute("data-id");
  const ineligibleUncheckedId = await checkedCeoCooIneligible.first().locator("xpath=../..").getAttribute("data-id");
  await page.locator(`tbody tr[data-id="${eligibleUncheckedId}"] .row-toggle`).uncheck();
  await page.locator(`tbody tr[data-id="${ineligibleUncheckedId}"] .row-toggle`).uncheck();
  await inclusionSort.click();
  await expect(inclusionSort.locator("xpath=..")).toHaveAttribute("aria-sort", "ascending");
  const inclusionRanks = async () => page.locator("tbody tr[data-id]").evaluateAll((tableRows) => tableRows.map((row) => {
    const checked = row.querySelector(".row-toggle").checked;
    const eligible = row.dataset.plotEligible === "true";
    return checked ? (eligible ? 0 : 1) : eligible ? 2 : 3;
  }));
  const ascendingInclusionRanks = await inclusionRanks();
  expect([...new Set(ascendingInclusionRanks)]).toEqual([0, 1, 2, 3]);
  expect(ascendingInclusionRanks).toEqual([...ascendingInclusionRanks].sort((a, b) => a - b));
  await expect(page.locator("#organization-table tbody tr").first()).toHaveClass(/rp-reference-row/);
  await inclusionSort.click();
  await expect(inclusionSort.locator("xpath=..")).toHaveAttribute("aria-sort", "descending");
  const descendingInclusionRanks = await inclusionRanks();
  expect(descendingInclusionRanks).toEqual([...descendingInclusionRanks].sort((a, b) => b - a));
  await page.locator(`tbody tr[data-id="${eligibleUncheckedId}"] .row-toggle`).check();
  await page.locator(`tbody tr[data-id="${ineligibleUncheckedId}"] .row-toggle`).check();
  await expect(page.locator(".plot-status-cell, .plot-status")).toHaveCount(0);
  await expect(page.locator('tbody tr[data-id][data-plot-eligible="false"] .organization-name').first()).toHaveCSS("color", "rgb(123, 137, 143)");
  await expect(page.locator('tbody tr[data-id][data-plot-eligible="false"] .weight-input').first()).toHaveValue("");
  expect(await page.locator("#organization-table thead th").count()).toBe(await page.locator("tbody tr[data-id]").first().locator("td").count());
  expect(await page.locator("#organization-table thead th").count()).toBe(await page.locator("tbody .rp-reference-row").first().locator("td").count());
  await page.locator(".table-panel").screenshot({ path: "tmp/app-plot-eligibility-table.png" });
  await page.locator(".chart-panel").screenshot({ path: "tmp/app-ceo-coo-ratio.png" });
  // Postings without reported expenses are listed only in a stream that includes postings;
  // the remaining fit checks use the pooled lognormal view.
  await page.locator("#stream-select").selectOption("combined");
  await page.locator('input[name="distribution"][value="lognormal"]').check();
  await horizontalAxis().click();
  await page.locator("#axis-denominator").selectOption("expenses");
  const leadersTrustRow = page.locator('tbody tr[data-id]:has(.organization-name:text-is("The LeadersTrust"))');
  await expect(leadersTrustRow.locator(".row-toggle")).toBeChecked();
  await expect(leadersTrustRow).toHaveAttribute("data-plot-eligible", "false");
  await expect(leadersTrustRow).toHaveAttribute("aria-label", /expenses are not reported/i);
  await page.locator('input[name="histogram-axis-mode"][value="value"]').check();
  await expect(leadersTrustRow).toHaveAttribute("data-plot-eligible", "true");
  await expect(leadersTrustRow.locator(".row-toggle")).toBeChecked();
  await horizontalAxis().click();
  await page.locator("#axis-numerator").selectOption("expenses");
  await expect(page.locator("#salary-chart")).toContainText("Annual expenses");
  await expect(horizontalAxis()).not.toContainText("log scale");
  await expect(page.locator('input[name="histogram-axis-scale"][value="log"]')).toBeChecked();
  await expect(page.locator("#quantile-basis")).toContainText("for Expenses");
  await expect(page.locator(".bar-block")).toHaveCount(Number(await page.locator("#stat-n").textContent()));

  await page.locator('input[name="histogram-axis-mode"][value="ratio"]').check();
  await horizontalAxis().click();
  await expect(page.locator("#axis-numerator-label")).toHaveText("Numerator");
  await expect(page.locator("#axis-denominator-field")).toBeVisible();
  await page.locator("#axis-numerator").selectOption("salary");
  await expect(page.locator("#salary-chart")).toContainText("CEO Salary / Expenses");
  await expect(horizontalAxis()).not.toContainText("log scale");
  await expect(page.locator('input[name="histogram-axis-scale"][value="log"]')).toBeChecked();
  await expect(page.locator("#quantile-basis")).toContainText("for CEO Salary / Expenses");
  await expect(page.locator(".density-line")).toHaveCount(1);
  await expect(page.locator(".quantile-cell strong").first()).not.toContainText("$");
  await expect(page.locator(".curve-quantile-tick")).toHaveCount(4);
  await expect(page.locator(".curve-quantile-label.amount").first()).not.toContainText("$");
  await page.locator('input[name="distribution"][value="gamma"]').check();
  await expect(page.locator(".density-line")).toHaveCount(1);
  expect(Number(await page.locator("#stat-n").textContent())).toBeGreaterThan(0);
  await page.locator('input[name="histogram-axis-scale"][value="linear"]').check();
  await expect(page.locator('input[name="histogram-axis-scale"][value="linear"]')).toBeChecked();
  await expect(horizontalAxis()).not.toContainText("log scale");
  await page.locator('input[name="histogram-axis-scale"][value="log"]').check();
  await expect(page.locator('input[name="histogram-axis-scale"][value="log"]')).toBeChecked();
  await page.locator(".chart-panel").screenshot({ path: "tmp/app-ratio-histogram-log.png" });

  await selectChartView(page, "scatter");
  await expect(page.locator("#axis-settings-context")).toHaveCount(0);
  await expect(horizontalAxis()).toHaveCount(1);
  await expect(verticalAxis()).toHaveCount(1);
  await expect(page.locator("#contour-field")).toBeVisible();
  await expect(page.locator("#histogram-axis-settings")).toBeHidden();
  await expect(page.locator("#scatter-axis-settings")).toBeVisible();
  await expect(page.locator('input[name="scatter-x-axis-mode"][value="value"]')).toBeChecked();
  await expect(page.locator('input[name="scatter-y-axis-mode"][value="value"]')).toBeChecked();
  await expect(page.locator('input[name="scatter-x-axis-scale"][value="log"]')).toBeChecked();
  await expect(page.locator('input[name="scatter-y-axis-scale"][value="linear"]')).toBeChecked();
  await expect(horizontalAxis()).toContainText("Annual expenses");
  await expect(horizontalAxis()).not.toContainText("log scale");
  await expect(verticalAxis()).toContainText("CEO Salary");
  await expect(verticalAxis()).not.toContainText("log scale");
  await expect(page.locator(".covariance-contour")).toHaveCount(3);
  await expect(page.locator("#scatter-correlations")).toHaveText(/Weighted r = -?\d\.\d{3}, ρ = -?\d\.\d{3}/);
  await page.locator('input[name="scatter-x-axis-mode"][value="ratio"]').check();
  await expect(horizontalAxis()).toContainText("Expenses / Staff");
  await expect(horizontalAxis()).not.toContainText("log scale");
  await expect(page.locator('input[name="scatter-x-axis-scale"][value="log"]')).toBeChecked();
  await verticalAxis().click();
  await expect(page.locator("#axis-selector-title")).toHaveText("Vertical axis");
  await expect(page.locator("#axis-numerator")).toHaveValue("salary");
  await expect(page.locator("#axis-denominator-field")).toBeHidden();
  await page.locator("#axis-selector-close").click();
  await page.locator('input[name="scatter-y-axis-mode"][value="ratio"]').check();
  await verticalAxis().click();
  await expect(page.locator("#axis-denominator-field")).toBeVisible();
  await expect(page.locator("#axis-denominator")).toHaveValue("expenses");
  await page.locator("#axis-denominator").selectOption("revenue");
  await expect(verticalAxis()).toContainText("CEO Salary / Revenue");
  await expect(verticalAxis()).not.toContainText("log scale");
  await expect(page.locator('input[name="scatter-y-axis-scale"][value="log"]')).toBeChecked();
  await page.locator('input[name="scatter-y-axis-scale"][value="linear"]').check();
  await expect(page.locator('input[name="scatter-y-axis-scale"][value="linear"]')).toBeChecked();
  await page.locator('input[name="scatter-y-axis-scale"][value="log"]').check();
  await horizontalAxis().click();
  await expect(page.locator("#axis-selector-title")).toHaveText("Horizontal axis");
  await expect(page.locator("#axis-numerator")).toHaveValue("expenses");
  await expect(page.locator("#axis-denominator")).toHaveValue("staff");
  await page.locator("#axis-selector-close").click();
  await page.locator(".chart-panel").screenshot({ path: "tmp/app-ratio-scatter.png" });

  await selectChartView(page, "histogram");
  await horizontalAxis().click();
  await page.locator("#axis-denominator").selectOption("staff");
  await expect(horizontalAxis()).toContainText("CEO Salary / Staff");

  await expect.poll(() => new URL(page.url()).searchParams.has("s")).toBe(true);
  const sharedUrl = page.url();
  expect(sharedUrl.length).toBeLessThan(500);
  await page.reload();
  await expect(page.locator('input[name="histogram-axis-mode"][value="ratio"]')).toBeChecked();
  await expect(page.locator('input[name="histogram-axis-scale"][value="log"]')).toBeChecked();
  await expect(horizontalAxis()).toContainText("CEO Salary / Staff");
  await expect(horizontalAxis()).not.toContainText("log scale");
  await selectChartView(page, "scatter");
  await expect(page.locator('input[name="scatter-x-axis-mode"][value="value"]')).toBeChecked();
  await expect(page.locator('input[name="scatter-y-axis-mode"][value="value"]')).toBeChecked();
  await expect(page.locator('input[name="scatter-x-axis-scale"][value="log"]')).toBeChecked();
  await expect(page.locator('input[name="scatter-y-axis-scale"][value="linear"]')).toBeChecked();
  await expect(horizontalAxis()).toContainText("Annual expenses");
  await expect(verticalAxis()).toContainText("CEO Salary");

  await page.locator('input[name="scatter-y-axis-mode"][value="ratio"]').check();
  await verticalAxis().click();
  await page.locator("#axis-denominator").selectOption("revenue");
  await expect.poll(() => new URL(page.url()).searchParams.has("s")).toBe(true);
  await page.waitForTimeout(100);
  const scatterShareUrl = page.url();
  await page.reload();
  expect(page.url()).toBe(scatterShareUrl);
  await expect(chartViewTab(page, "scatter")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('input[name="scatter-y-axis-mode"][value="ratio"]')).toBeChecked();
  await expect(page.locator('input[name="scatter-y-axis-scale"][value="log"]')).toBeChecked();
  await expect(verticalAxis()).toContainText("CEO Salary / Revenue");
  await expect(verticalAxis()).not.toContainText("log scale");
  await expect(page.locator('input[name="scatter-x-axis-mode"][value="value"]')).toBeChecked();
  expect(errors).toEqual([]);
});

test("highest-paid other employee ratios and reviewed position postings are usable", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await expect(page.locator("#chart-title")).toHaveText("Distribution of CEO Salary");

  const [allPairs, expectedPairs] = await page.evaluate(() => {
    const pairs = window.CEO_BENCHMARK_DATA.incumbents.filter((row) => (
      row.defaultIncluded && row.salary?.base > 0 && row.highestPaidOtherEmployee40h?.base?.adjusted > 0
    ));
    return [pairs.length, pairs.filter((row) => row.expenses >= 3e6 && row.expenses <= 35e6).length];
  });
  expect(allPairs).toBeGreaterThan(90);
  const organizationsWhereOtherEarnsMore = await page.evaluate(() => window.CEO_BENCHMARK_DATA.incumbents
    .filter((row) => row.defaultIncluded
      && row.salary?.base > 0
      && row.highestPaidOtherEmployee40h?.base?.adjusted > row.salary.base)
    .map((row) => row.organization));
  expect(organizationsWhereOtherEarnsMore).toContain("Project Healthy Children");
  const samePositionComparisons = await page.evaluate(() => {
    const data = window.CEO_BENCHMARK_DATA;
    const ceoMatches = data.incumbents.flatMap((row) => Object.values(row.highestPaidOtherEmployee40h || {}))
      .filter((observation) => observation.roleScope === "organization_wide");
    const otherMatches = Object.entries(data.positionObservations).flatMap(([position, rows]) => rows
      .flatMap((row) => Object.values(row.highestPaidOtherEmployee40h || {}))
      .filter((observation) => observation.benchmarkPosition === position));
    return ceoMatches.length + otherMatches.length;
  });
  expect(samePositionComparisons).toBe(0);
  const horizontalAxis = () => page.locator('.axis-variable-control[aria-label^="Change horizontal"]');
  await page.locator('input[name="histogram-axis-mode"][value="ratio"]').check();
  await horizontalAxis().click();
  await expect(page.locator('#axis-denominator option[value="highestPaidOtherEmployee"]'))
    .toHaveText(/Non-CEO highest-paid eligible employee in the same filing/);
  await page.locator("#axis-denominator").selectOption("highestPaidOtherEmployee");
  await expect(page.locator("#stat-n")).toHaveText(String(expectedPairs));
  await expect(horizontalAxis()).toContainText("CEO Salary / Non-CEO highest-paid employee");
  await expect(page.locator("#chart-title")).toHaveText("Distribution of CEO Salary / Non-CEO highest-paid employee (40h)");
  await page.locator(".bar-block").first().hover();
  await expect(page.locator("#chart-tooltip")).toContainText("Highest-paid disclosed employee outside the CEO position");
  await expect(page.locator("#chart-tooltip")).toContainText(/reported hours\/week.*reported →.*at 40h/);
  await expect(page.locator("#chart-tooltip")).toContainText(/#\d+ of \d+ eligible disclosures/);
  const sharedUrl = page.url();
  await page.reload();
  expect(page.url()).toBe(sharedUrl);
  await expect(horizontalAxis()).toContainText("CEO Salary / Non-CEO highest-paid employee");

  await page.goto("/coo-salary-benchmark/");
  await expect(page.locator("#chart-title")).toHaveText("Distribution of COO Salary");
  await page.locator('input[name="histogram-axis-mode"][value="ratio"]').check();
  await horizontalAxis().click();
  await page.locator("#axis-denominator").selectOption("highestPaidOtherEmployee");
  await expect(page.locator("#chart-title")).toHaveText("Distribution of COO Salary / Non-COO highest-paid employee (40h)");
  await page.locator('input[name="histogram-axis-mode"][value="value"]').check();
  await expect(page.locator("#stream-select")).toHaveValue("combined");
  await expect(page.locator("#stream-select")).toBeEnabled();
  const cooPosting = page.locator('tbody tr[data-id="SRC-AD-LAWAI-COO-2026"]');
  await expect(cooPosting).toBeVisible();
  await expect(cooPosting).toContainText("Director of Operations / Chief Operating Officer");
  await page.locator("#stream-select").selectOption("jobAds");
  await expect(page.locator("#stat-n")).toHaveText("1");
  await cooPosting.locator(".preview-button").click();
  await expect(page.locator("#dialog-evidence")).toContainText("$150,000");
  await expect(page.locator("#dialog-evidence")).toContainText("$280,000");
  await expect(page.locator("#dialog-cached")).toHaveAttribute(
    "href", "evidence/original/src-ad-lawai-coo-2026.html",
  );
  await page.locator(".dialog-close").click();

  await page.locator("#position-select").selectOption("chief_of_staff");
  await page.locator("#stream-select").selectOption("jobAds");
  await expect(page.locator("#stat-n")).toHaveText("3");
  await expect(page.locator('tbody tr[data-id="SRC-AD-LEEP-COS-2025"]')).toHaveCount(0);
  const postingIds = await page.locator("tbody tr[data-id]").evaluateAll((rows) => rows.map((row) => row.dataset.id).sort());
  expect(postingIds).toEqual([
    "SRC-AD-CAIS-COS-2026", "SRC-AD-LAWAI-COS-2026", "SRC-AD-NEWROOTS-COS-2026",
  ]);
  expect(errors).toEqual([]);
});

test("LEEP sensitivity rows preserve co-leader balance and same-filing ambiguity", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await page.locator("#stream-select").selectOption("incumbents");
  await page.locator("#measure-select").selectOption("cash");
  await page.locator("#sample-select").selectOption("sensitivity");

  const leepRows = page.locator('tbody tr[data-id]:has(.organization-name:text-is("Lead Exposure Elimination Project"))');
  await expect(leepRows).toHaveCount(2);
  await expect(leepRows.locator(".row-toggle:checked")).toHaveCount(2);
  const comparisonRow = page.locator('tbody tr[data-id]:has(.organization-name:text-is("Center for AI Safety"))');
  const numericWeight = async (row) => Number(await row.locator(".weight-input").inputValue());
  const leepWeights = await leepRows.locator(".weight-input").evaluateAll((inputs) => inputs.map((input) => Number(input.value)));
  expect(Math.abs(leepWeights.reduce((sum, value) => sum + value, 0) - await numericWeight(comparisonRow))).toBeLessThanOrEqual(0.02);

  await leepRows.first().locator(".row-toggle").uncheck();
  expect(Math.abs(await numericWeight(leepRows.nth(1)) - await numericWeight(comparisonRow))).toBeLessThanOrEqual(0.02);
  await leepRows.first().locator(".row-toggle").check();

  const horizontalAxis = () => page.locator('.axis-variable-control[aria-label^="Change horizontal"]');
  await page.locator('input[name="histogram-axis-mode"][value="ratio"]').check();
  await horizontalAxis().click();
  await page.locator("#axis-denominator").selectOption("position:operations_leadership");
  expect(await leepRows.evaluateAll((tableRows) => tableRows.every((row) => row.dataset.plotEligible === "true"))).toBe(true);
  const expectedSensitivityPairs = await page.evaluate((operations) => {
    const data = window.CEO_BENCHMARK_DATA;
    const selected = (row) => row.defaultIncluded
      || ["sensitivity_only", "structural_sensitivity"].includes(row.analysisStatus);
    // The default expense band filters the CEO filing rows, not their matched COO rows.
    const inBand = (row) => row.expenses >= 3e6 && row.expenses <= 35e6;
    const sourceId = (row) => row.sourceId || String(row.id || "").split("::", 1)[0];
    const coos = new Map();
    operations.filter((row) => selected(row) && row.salary?.cash > 0).forEach((row) => {
      const key = sourceId(row);
      coos.set(key, [...(coos.get(key) || []), row]);
    });
    return data.incumbents.filter((row) => (
      selected(row) && inBand(row) && row.salary?.cash > 0 && (coos.get(sourceId(row)) || []).length === 1
    )).length;
  }, await pooledOperationsRows(page));
  await expect(page.locator("#stat-n")).toHaveText(String(expectedSensitivityPairs));

  await page.goto("/coo-salary-benchmark/");
  await page.locator("#sample-select").selectOption("sensitivity");
  await page.locator('input[name="histogram-axis-mode"][value="ratio"]').check();
  await horizontalAxis().click();
  await page.locator("#axis-denominator").selectOption("position:ceo");
  const tomos = page.locator('tbody tr[data-id="SRC-990-RECOVERY-LEEP::tomos-davies"]');
  await expect(tomos).toHaveAttribute("data-plot-eligible", "false");
  await expect(tomos).toHaveAttribute("aria-label", /more than one CEO compensation row/i);
  expect(errors).toEqual([]);
});

test("default CEO view follows the protocol main analysis and earlier links keep their defaults", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  const counts = await page.evaluate(() => {
    const data = window.CEO_BENCHMARK_DATA;
    const base = data.incumbents.filter((row) => row.defaultIncluded && row.salary?.base > 0);
    return {
      main: base.filter((row) => row.expenses >= 3e6 && row.expenses <= 35e6).length,
      combined: base.length + data.jobAds.filter((row) => row.defaultIncluded && row.salary?.base > 0).length,
      nonUsdDefaultAds: data.jobAds.filter((row) => row.defaultIncluded && row.reportedCurrency !== "USD").length,
    };
  });
  expect(counts.nonUsdDefaultAds).toBe(0);
  await expect(page.locator("#stream-select")).toHaveValue("incumbents");
  await expect(page.locator('input[name="distribution"][value="empirical"]')).toBeChecked();
  await expect(page.locator("#expense-range-value")).toHaveText("$3.0M–$35M");
  await expect(page.locator("#stat-n")).toHaveText(String(counts.main));
  await expect(page.locator("#quantile-basis")).toContainText("weighted percentiles of the selected records");
  expect(new URL(page.url()).searchParams.has("s")).toBe(false);

  // A posting stream does not inherit the filing-scale band.
  await page.locator("#stream-select").selectOption("combined");
  await expect(page.locator("#expense-range-value")).toHaveText("All");
  await expect(page.locator("#stat-n")).toHaveText(String(counts.combined));
  await page.locator("#stream-select").selectOption("incumbents");
  await expect(page.locator("#expense-range-value")).toHaveText("$3.0M–$35M");

  // Widening the band is an explicit, shareable choice.
  await page.locator("#expense-range-min").evaluate((input) => {
    input.value = "0";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.locator("#expense-range-max").evaluate((input) => {
    input.value = "1000";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.locator("#expense-range-value")).toHaveText("All");
  await expect.poll(() => new URL(page.url()).searchParams.get("s")).not.toBeNull();
  await page.reload();
  await expect(page.locator("#expense-range-value")).toHaveText("All");
  await expect(page.locator("#stream-select")).toHaveValue("incumbents");

  // Version 9 links were written when the pooled, lognormal, full-range view was the default.
  const legacy = Buffer.from(JSON.stringify({ v: 9 })).toString("base64url");
  await page.goto(`/ceo-salary-benchmark/?s=${legacy}`);
  await expect(page.locator("#stream-select")).toHaveValue("combined");
  await expect(page.locator('input[name="distribution"][value="lognormal"]')).toBeChecked();
  await expect(page.locator("#expense-range-value")).toHaveText("All");
  await expect(page.locator("#stat-n")).toHaveText(String(counts.combined));

  await page.locator("#chart-tab-model").click();
  await expect(page.locator("#model-settings-note")).toContainText("core budget");
  await expect(page.locator("#model-expenses")).toHaveValue("7500000");
  await expect(page.locator("#model-staff")).toHaveValue("57");
  expect(errors).toEqual([]);
});

test("weights and compact shared URLs round-trip", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await selectChartView(page, "scatter");
  await page.locator("#chart-color").selectOption("structure");
  await page.locator("#mark-curve").uncheck();
  await page.waitForTimeout(100);
  // The scatter view analyses only rows with both axes, so it and its horizontal axis are
  // shared; colours and curve marking are presentation and are not.
  expect(Object.keys(JSON.parse(Buffer.from(new URL(page.url()).searchParams.get("s"), "base64url").toString())).sort())
    .toEqual(["j", "l", "v"]);
  await page.locator("#reset-settings").click();
  await page.locator("#sample-select").selectOption("sensitivity");
  await page.locator('input[name="dollar-basis"][value="nominal"]').check();
  const automaticWeightsBefore = await page.locator("tbody .weight-input:not(.is-user-modified)").evaluateAll((inputs) => inputs.map((input) => input.value));
  await page.locator('#weighting-components input[value="size"]').check();
  const automaticWeightsAfter = await page.locator("tbody tr:not(.is-excluded) .weight-input:not(.is-user-modified)").evaluateAll((inputs) => inputs.map((input) => Number(input.value)));
  expect(automaticWeightsAfter.some((value, index) => value !== Number(automaticWeightsBefore[index]))).toBe(true);
  expect(automaticWeightsAfter.reduce((sum, value) => sum + value, 0) / automaticWeightsAfter.length).toBeCloseTo(1, 1);

  const firstRow = page.locator("tbody tr[data-id]").first();
  const rowId = await firstRow.getAttribute("data-id");
  const rowWeight = firstRow.locator(".weight-input");
  expect(await rowWeight.evaluate((input) => input.scrollWidth <= input.clientWidth)).toBe(true);
  await rowWeight.fill("2");
  await rowWeight.blur();
  await expect(rowWeight).toHaveClass(/is-user-modified/);
  await firstRow.locator(".row-toggle").uncheck();
  await selectChartView(page, "scatter");
  await page.locator("#chart-color").selectOption("structure");
  await page.locator("#mark-curve").uncheck();
  await page.waitForTimeout(100);
  expect(new URL(page.url()).searchParams.has("s")).toBe(true);
  await page.locator('input[name="distribution"][value="gamma"]').check();
  await page.locator("#quantile-granularity").selectOption("custom");
  await page.locator("#custom-quantiles").fill("10, 50, 90");
  await page.locator("#match-score-filter-summary").click();
  await page.locator("#match-score-range-min").fill("50");
  await expect.poll(() => {
    const encoded = new URL(page.url()).searchParams.get("s");
    return encoded ? JSON.parse(Buffer.from(encoded, "base64url").toString()).r?.m : null;
  }).toEqual([50, 100]);
  const sharedUrl = page.url();
  expect(sharedUrl.length).toBeLessThan(500);

  await page.reload();
  await expect(page.locator('input[name="distribution"][value="gamma"]')).toBeChecked();
  await expect(chartViewTab(page, "scatter")).toHaveAttribute("aria-selected", "true"); // the view decides the rows analysed
  await expect(page.locator("#chart-color")).toHaveValue("tier");
  await expect(page.locator('#weighting-components input[value="size"]')).toBeChecked();
  await expect(page.locator("#sample-select")).toHaveValue("sensitivity");
  await expect(page.locator('input[name="dollar-basis"][value="nominal"]')).toBeChecked();
  await expect(page.locator("#price-basis-status")).toHaveText("Source-year USD");
  await expect(page.locator("#quantile-granularity")).toHaveValue("custom");
  await expect(page.locator("#custom-quantiles")).toHaveValue("10, 50, 90");
  await expect(page.locator("#match-score-range-min")).toHaveValue("50");
  await expect(page.locator("#match-score-filter-summary")).toHaveAttribute("data-active", "true");
  await expect(page.locator("#mark-curve")).toBeChecked();
  const restoredRow = page.locator(`tbody tr[data-id="${rowId}"]`);
  await expect(restoredRow.locator(".row-toggle")).not.toBeChecked();
  await expect(restoredRow.locator(".weight-input")).toHaveValue("2");
  await expect(restoredRow.locator(".weight-input")).toHaveClass(/is-user-modified/);
  await page.locator("#reset-settings").click();
  await expect(page.locator('input[name="dollar-basis"][value="adjusted"]')).toBeChecked();
  expect(new URL(page.url()).searchParams.has("s")).toBe(false);

  await page.locator('.auto-weight-rule input[value="comparability"]').check();
  await page.locator("#auto-target-ess").fill("45");
  await expect.poll(() => {
    const encoded = new URL(page.url()).searchParams.get("s");
    return encoded ? JSON.parse(Buffer.from(encoded, "base64url").toString()).x?.a : null;
  }).toBe(45);
  await page.reload();
  await expect(page.locator('.auto-weight-rule input[value="comparability"]')).toBeChecked();
  await expect(page.locator("#auto-target-ess")).toHaveValue("45");
  await expect(page.locator('.stream-balance-rule input[value="streamBalanced"]')).not.toBeChecked();
  await page.locator("#reset-settings").click();

  const conflictingAutoV7 = Buffer.from(JSON.stringify({ v: 7, w: "ceb" })).toString("base64url");
  await page.goto(`/ceo-salary-benchmark/?s=${conflictingAutoV7}`);
  await expect(page.locator('.auto-weight-rule input[value="comparability"]')).toBeChecked();
  await expect(page.locator('#weighting-components input[value="size"]')).not.toBeChecked();
  await expect(page.locator('.stream-balance-rule input[value="streamBalanced"]')).toBeChecked();
  const postingAutoV7 = Buffer.from(JSON.stringify({ v: 7, e: "j", w: "c" })).toString("base64url");
  await page.goto(`/ceo-salary-benchmark/?s=${postingAutoV7}`);
  await expect(page.locator("#stream-select")).toHaveValue("jobAds");
  await expect(page.locator('.auto-weight-rule input[value="comparability"]')).toBeChecked();
  await expect(page.locator('.auto-weight-rule input[value="comparability"]')).toBeEnabled();
  await expect(page.locator("#weight-profile-comparability")).toContainText("average similarity score");
  await expect(page.locator("#auto-target-ess-field")).toBeHidden();

  const defaultCounts = await page.evaluate(() => {
    const data = window.CEO_BENCHMARK_DATA;
    const base = data.incumbents.filter((row) => row.defaultIncluded && row.salary?.base > 0);
    return {
      incumbents: base.length,
      main: base.filter((row) => row.expenses >= 3e6 && row.expenses <= 35e6).length,
      combined: base.length + data.jobAds.filter((row) => row.defaultIncluded && row.salary?.base > 0).length,
    };
  });
  // Links written before version 10 keep their full expense range and pooled or filing-only stream.
  const legacyV2 = Buffer.from(JSON.stringify({ v: 2 })).toString("base64url");
  await page.goto(`/ceo-salary-benchmark/?s=${legacyV2}`);
  await expect(page.locator("#stream-select")).toHaveValue("incumbents");
  await expect(page.locator("#expense-range-value")).toHaveText("All");
  await expect(page.locator("#stat-n")).toHaveText(String(defaultCounts.incumbents));
  const legacyV3 = Buffer.from(JSON.stringify({ v: 3 })).toString("base64url");
  await page.goto(`/ceo-salary-benchmark/?s=${legacyV3}`);
  await expect(page.locator("#position-select")).toHaveValue("ceo");
  await expect(page.locator("#stream-select")).toHaveValue("combined");
  await expect(page.locator("#stat-n")).toHaveText(String(defaultCounts.combined));
  const legacyV4 = Buffer.from(JSON.stringify({ v: 4, a: 1 })).toString("base64url");
  await page.goto(`/ceo-salary-benchmark/?s=${legacyV4}`);
  await expect(page.locator('input[name="histogram-axis-mode"][value="ratio"]')).toBeChecked();
  await selectChartView(page, "scatter");
  await expect(page.locator('input[name="scatter-x-axis-mode"][value="ratio"]')).toBeChecked();
  await expect(page.locator('input[name="scatter-y-axis-mode"][value="ratio"]')).toBeChecked();
  const legacyV5 = Buffer.from(JSON.stringify({ v: 5 })).toString("base64url");
  await page.goto(`/ceo-salary-benchmark/?s=${legacyV5}`);
  await expect(page.locator("#position-select")).toHaveValue("ceo");
  await expect(page.locator("#stream-select")).toHaveValue("combined");
  const legacyV1 = Buffer.from(JSON.stringify({ v: 1, a: {} })).toString("base64url");
  await page.goto(`/ceo-salary-benchmark/?s=${legacyV1}`);
  await expect(page.locator("#position-select")).toHaveValue("ceo");
  await expect(page.locator("#stream-select")).toHaveValue("incumbents");
  await expect(page.locator("#expense-range-value")).toHaveText("All");
  await expect(page.locator("#stat-n")).toHaveText(String(defaultCounts.incumbents));

  await page.goto("/ceo-salary-benchmark/?s=not-valid-state");
  await expect(page.locator("#url-state-error")).toBeVisible();
  await expect(page.locator("#url-state-error")).toContainText("default settings");
  await expect(page.locator("#stream-select")).toHaveValue("incumbents");
  await expect(page.locator("#stat-n")).toHaveText(String(defaultCounts.main));
  expect(errors).toEqual([]);
});

test("Auto-weights remain explicit and stable for small filing samples and stream changes", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  const auto = page.locator('.auto-weight-rule input[value="comparability"]');
  const balance = page.locator('.stream-balance-rule input[value="streamBalanced"]');

  await page.locator("#stream-select").selectOption("combined");
  await auto.check();
  await expect(balance).not.toBeChecked();
  await expect(page.locator("#weight-profile-comparability")).toContainText("Form 990 records");
  await expect(page.locator("#weight-profile-comparability")).toContainText("job postings · effective sample size");
  await expect(page.locator("#weight-profile-comparability")).toContainText("Similarity weight (0–1)");
  const automaticWeights = await page.locator("tbody tr:not(.is-excluded) .weight-input:not(.is-user-modified)")
    .evaluateAll((inputs) => inputs.map((input) => Number(input.value)));
  expect(automaticWeights.reduce((sum, value) => sum + value, 0) / automaticWeights.length).toBeCloseTo(1, 1);
  expect(Math.max(...automaticWeights)).toBeLessThanOrEqual(6.01);
  const postingAutomaticWeights = await page.locator("tbody tr[data-id]:not(.is-excluded)").evaluateAll((tableRows) => (
    tableRows
      .filter((row) => row.querySelector(".evidence-cell")?.textContent.trim() === "Job posting")
      .map((row) => ({
        score: window.CEO_BENCHMARK_DATA.jobAds.find((item) => item.id === row.dataset.id).comparabilityScore,
        weight: Number(row.querySelector(".weight-input").value),
      }))
  ));
  expect(postingAutomaticWeights.length).toBeGreaterThan(1);
  const weightsByScore = Map.groupBy(postingAutomaticWeights, (item) => item.score);
  expect([...weightsByScore.keys()].sort((a, b) => b - a)).toEqual([100, 70]);
  const weight100 = weightsByScore.get(100)[0].weight;
  const weight70 = weightsByScore.get(70)[0].weight;
  expect(weight100).toBeGreaterThan(weight70);
  expect(weight100).toBeCloseTo(1.32, 2);
  expect(weight70).toBeCloseTo(0.92, 2);
  expect(weightsByScore.get(100).every((item) => item.weight === weight100)).toBe(true);
  expect(weightsByScore.get(70).every((item) => item.weight === weight70)).toBe(true);
  expect(postingAutomaticWeights.reduce((sum, item) => sum + item.weight, 0) / postingAutomaticWeights.length).toBeCloseTo(1, 2);
  expect(weight100).toBeLessThanOrEqual(1.5);
  expect(weight70).toBeGreaterThanOrEqual(0.5);

  await page.locator("#stream-select").selectOption("incumbents");
  await expect(page.locator("#expense-range-value")).toHaveText("$3.0M–$35M");
  const narrowSample = await page.evaluate(() => {
    const salaries = window.CEO_BENCHMARK_DATA.incumbents
      .filter((row) => row.defaultIncluded && row.salary?.base > 0 && row.expenses >= 3e6 && row.expenses <= 35e6)
      .map((row) => row.salary.base)
      .sort((a, b) => b - a);
    const cutoff = Math.floor(salaries[Math.min(4, salaries.length - 1)] / 5_000) * 5_000;
    return { cutoff, expected: salaries.filter((value) => value >= cutoff).length };
  });
  expect(narrowSample.expected).toBeGreaterThan(0);
  expect(narrowSample.expected).toBeLessThan(20);
  await page.locator("#salary-filter-summary").click();
  await page.locator("#salary-range-min").fill(String(narrowSample.cutoff));
  await expect(page.locator("#stat-n")).toHaveText(String(narrowSample.expected));
  await expect(page.locator("#weight-profile-comparability")).toContainText("equal weights");

  await page.locator("#stream-select").selectOption("combined");
  await balance.check();
  await page.locator("#stream-select").selectOption("incumbents");
  await expect(balance).toBeChecked();
  await expect(balance).toBeDisabled();
  await page.locator("#stream-select").selectOption("combined");
  await expect(balance).toBeChecked();
  await expect(balance).toBeEnabled();
  await page.locator("#stream-select").selectOption("jobAds");
  await expect(auto).toBeChecked();
  await expect(auto).toBeEnabled();
  await expect(balance).toBeChecked();
  await expect(balance).toBeDisabled();
  await expect(page.locator("#weight-profile-comparability")).toContainText("Job postings");
  await expect(page.locator("#weight-profile-comparability")).toContainText("Reviewed similarity score (0–100)");
  await expect(page.locator("#weight-profile-comparability")).toContainText("Automatic weight");
  await expect(page.locator("#auto-target-ess-field")).toBeHidden();
  const postingOnlyWeights = await page.locator("tbody tr[data-id]:not(.is-excluded) .weight-input:not(.is-user-modified)")
    .evaluateAll((inputs) => inputs.map((input) => Number(input.value)));
  expect(postingOnlyWeights.reduce((sum, value) => sum + value, 0) / postingOnlyWeights.length).toBeCloseTo(1, 2);
  await page.reload();
  await expect(page.locator("#stream-select")).toHaveValue("jobAds");
  await expect(auto).toBeChecked();
  await expect(auto).toBeEnabled();
  expect(errors).toEqual([]);
});

test("plot eligibility isolates weights while preserving row intent", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");

  const horizontalAxis = () => page.locator('.axis-variable-control[aria-label^="Change horizontal"]');
  await page.locator('input[name="histogram-axis-mode"][value="ratio"]').check();
  await horizontalAxis().click();
  await page.locator("#axis-denominator").selectOption("position:operations_leadership");

  const auto = page.locator('.auto-weight-rule input[value="comparability"]');
  await auto.check();
  const eligibleWeights = async () => page.locator('tbody tr[data-id][data-plot-eligible="true"]')
    .evaluateAll((tableRows) => Object.fromEntries(tableRows.map((row) => [
      row.dataset.id,
      row.querySelector(".weight-input").value,
    ])));
  const baseline = await eligibleWeights();
  // Within the default expense band, plot eligibility also covers two unchecked sensitivity records.
  expect(Object.keys(baseline).length).toBe(28);
  await expect(page.locator('tbody tr[data-plot-eligible="true"] .row-toggle:checked')).toHaveCount(26);
  await expect(page.locator("#stat-n")).toHaveText("26");

  const ineligibleRow = page.locator('tbody tr[data-id][data-plot-eligible="false"]:has(.row-toggle:checked)').first();
  const ineligibleId = await ineligibleRow.getAttribute("data-id");
  const pinnedIneligibleRow = page.locator(`tbody tr[data-id="${ineligibleId}"]`);
  await pinnedIneligibleRow.locator(".row-toggle").uncheck();
  expect(await eligibleWeights()).toEqual(baseline);
  await pinnedIneligibleRow.locator(".row-toggle").check();
  expect(await eligibleWeights()).toEqual(baseline);

  const savedMultiplier = page.locator(`tbody tr[data-id="${ineligibleId}"] .weight-input`);
  await savedMultiplier.fill("2");
  await savedMultiplier.blur();
  await expect(savedMultiplier).toHaveValue("2");
  await expect(savedMultiplier).toHaveClass(/is-user-modified/);
  expect(await eligibleWeights()).toEqual(baseline);

  await page.locator('input[name="histogram-axis-mode"][value="value"]').check();
  const restoredRow = page.locator(`tbody tr[data-id="${ineligibleId}"]`);
  await expect(restoredRow).toHaveAttribute("data-plot-eligible", "true");
  await expect(restoredRow.locator(".row-toggle")).toBeChecked();
  await expect(restoredRow.locator(".weight-input")).toHaveValue("2");
  await expect(restoredRow.locator(".weight-input")).toHaveClass(/is-user-modified/);

  // Postings without filing-comparable expenses stay selected but cannot enter the scatterplot.
  await page.locator("#stream-select").selectOption("combined");
  await selectChartView(page, "scatter");
  const checkedEligible = await page.locator('tbody tr[data-id][data-plot-eligible="true"] .row-toggle:checked').count();
  await expect(page.locator(".scatter-point")).toHaveCount(checkedEligible);
  await expect(page.locator('tbody tr[data-id][data-plot-eligible="false"] .row-toggle:checked')).not.toHaveCount(0);
  expect(errors).toEqual([]);
});

test("standardized positions switch evidence, labels, controls, and semantic shared state", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");

  const allCatalog = await page.evaluate(() => window.CEO_BENCHMARK_DATA.positionCatalog || []);
  const catalog = allCatalog.filter((position) => !position.expansion && !position.pooled);
  const positions = new Map(catalog.map((position) => [position.key, position]));
  expect([...positions.keys()]).toEqual([
    "ceo", "vice_president", "program_director", "managing_director", "coo",
    "senior_vice_president", "development_director", "policy_director",
    "communications_director", "senior_researcher", "cfo", "general_counsel",
    "chief_of_staff", "research_director", "finance_director",
  ]);
  expect(catalog.filter((position) => position.key !== "ceo")
    .every((position) => position.supportLevel === "primary")).toBe(true);
  expect(catalog.filter((position) => position.key !== "ceo")
    .every((position) => position.counts.defaultIncluded >= 15 && position.counts.organizations >= 12)).toBe(true);
  for (const staleFamilyKey of ["finance", "operations", "programs", "research"]) {
    expect([...positions.keys()]).not.toContain(staleFamilyKey);
  }
  for (const withheldKey of [
    "deputy_director", "executive_vice_president",
    "chief_development_officer", "chief_people_officer", "chief_economist",
  ]) expect([...positions.keys()]).not.toContain(withheldKey);
  const correctedPublicTitles = await page.evaluate(() => {
    const ids = [
      "SRC-990-EXT-BIPARTISAN-POLICY-CENTER::elenamuehlenbeckcfo",
      "SRC-990-EXT-BIPARTISAN-POLICY-CENTER::liselloyevpcoo",
      "SRC-990-EXT-CENTER-FOR-AI-SAFETY::oliverzhangmanagingdirector",
      "SRC-990-EXT-NEW-ROOTS-INSTITUTE::jessetandlermanaging",
      "SRC-990-EXT-RESEARCH-AMERICA::jenniferluraysrvp",
      "SRC-990-EXT-CENTER-FOR-DEMOCRACY-TECHNOLOGY::georgeslovergencounsel",
      "SRC-990-EXT-PROJECT-DRAWDOWN::reshmapattni",
      "SRC-990-EXT-PROJECT-DRAWDOWN::toodreubold",
    ];
    const rows = Object.entries(window.CEO_BENCHMARK_DATA.positionObservations)
      .flatMap(([position, observations]) => observations.map((row) => ({ ...row, position })));
    return ids.map((id) => {
      const row = rows.find((candidate) => candidate.id === id);
      return {
        id, position: row?.position, executive: row?.executive,
        rawExecutive: row?.rawExecutive, title: row?.title, rawTitle: row?.rawTitle,
        effectiveSource: row?.positionTaxonomy?.effectiveTitleSource,
        classificationSource: row?.positionTaxonomy?.classificationSource?.id || "",
      };
    });
  });
  expect(correctedPublicTitles).toEqual([
    { id: "SRC-990-EXT-BIPARTISAN-POLICY-CENTER::elenamuehlenbeckcfo", position: "cfo", executive: "ELENA MUEHLENBECK", rawExecutive: "ELENA MUEHLENBECK CFO", title: "CFO", rawTitle: "SECRETARY & TREASURER", effectiveSource: "part_vii_person_name_reviewed_spillover", classificationSource: "" },
    { id: "SRC-990-EXT-BIPARTISAN-POLICY-CENTER::liselloyevpcoo", position: "coo", executive: "LISEL LOY", rawExecutive: "LISEL LOY EVP COO", title: "EVP COO", rawTitle: "TREASURER", effectiveSource: "part_vii_person_name_reviewed_spillover", classificationSource: "" },
    { id: "SRC-990-EXT-CENTER-FOR-AI-SAFETY::oliverzhangmanagingdirector", position: "managing_director", executive: "Oliver Zhang", rawExecutive: "Oliver Zhang Managing Director", title: "Managing Director", rawTitle: "Director", effectiveSource: "part_vii_person_name_reviewed_spillover", classificationSource: "" },
    { id: "SRC-990-EXT-NEW-ROOTS-INSTITUTE::jessetandlermanaging", position: "managing_director", executive: "Jesse Tandler", rawExecutive: "Jesse Tandler Managing", title: "Managing Director", rawTitle: "Director", effectiveSource: "part_vii_person_name_reviewed_spillover", classificationSource: "SRC-POSITION-NEW-ROOTS-JESSE-TANDLER" },
    { id: "SRC-990-EXT-RESEARCH-AMERICA::jenniferluraysrvp", position: "senior_vice_president", executive: "JENNIFER LURAY", rawExecutive: "JENNIFER LURAY SR VP", title: "SR VP", rawTitle: "STRATEGY & PUBLIC ENGAGEMENT", effectiveSource: "part_vii_person_name_reviewed_spillover", classificationSource: "" },
    { id: "SRC-990-EXT-CENTER-FOR-DEMOCRACY-TECHNOLOGY::georgeslovergencounsel", position: "general_counsel", executive: "GEORGE SLOVER", rawExecutive: "GEORGE SLOVER - GEN COUNSEL", title: "GEN COUNSEL", rawTitle: "SR. COUNSEL COMP POL. & SECRETARY", effectiveSource: "part_vii_person_name_reviewed_spillover", classificationSource: "" },
    { id: "SRC-990-EXT-PROJECT-DRAWDOWN::reshmapattni", position: "finance_director", executive: "RESHMA PATTNI", rawExecutive: "RESHMA PATTNI", title: "FINANCE DIRECTOR", rawTitle: "FINANCE DIRE", effectiveSource: "schedule_j_reviewed_expansion", classificationSource: "" },
    { id: "SRC-990-EXT-PROJECT-DRAWDOWN::toodreubold", position: "communications_director", executive: "TOOD REUBOLD", rawExecutive: "TOOD REUBOLD", title: "MARKETING DIRECTOR", rawTitle: "MARKETING DI", effectiveSource: "schedule_j_reviewed_expansion", classificationSource: "" },
  ]);
  await expect(page.locator("#position-select option")).toHaveCount(allCatalog.length);
  await expect(page.locator("#position-selected-label")).toHaveText("CEO");
  const selectedPositionOverlay = await page.locator(".title-position-select").evaluate((shell) => {
    const trigger = shell.querySelector("#position-menu-trigger").getBoundingClientRect();
    const label = shell.querySelector("#position-selected-label").getBoundingClientRect();
    return {
      triggerCoversLabel: trigger.left <= label.left && trigger.right >= label.right
        && trigger.top <= label.top && trigger.bottom >= label.bottom,
      background: getComputedStyle(shell.querySelector("#position-menu-trigger")).backgroundColor,
      cursor: getComputedStyle(shell.querySelector("#position-menu-trigger")).cursor,
    };
  });
  expect(selectedPositionOverlay).toEqual({
    triggerCoversLabel: true, background: "rgba(0, 0, 0, 0)", cursor: "pointer",
  });
  for (const position of catalog) {
    await expect(page.locator(`#position-select option[value="${position.key}"]`))
      .toHaveText(`${position.label} (n = ${position.counts.defaultAvailable})`);
  }

  for (const key of ["coo", "program_director", "finance_director"]) {
    const position = positions.get(key);
    let customizedRowId = "";
    const expected = await page.evaluate((positionKey) => {
      const data = window.CEO_BENCHMARK_DATA;
      const observations = data.positionObservations[positionKey];
      const jobAds = data.positionJobAds?.[positionKey] || [];
      return {
        hasJobAds: jobAds.length > 0,
        jobAds: jobAds.length,
        observedCash: observations.filter((row) => row.salary.cash > 0).length
          + jobAds.filter((row) => row.salary.base > 0).length,
        defaultCash: observations.filter((row) => row.defaultIncluded && row.salary.cash != null).length
          + jobAds.filter((row) => row.defaultIncluded && row.salary.base != null).length,
        defaultBase: observations.filter((row) => row.defaultIncluded && row.salary.base != null).length,
        rpReferences: (data.rpReferencesByPosition[positionKey] || []).length,
      };
    }, key);
    await page.locator("#position-select").selectOption(key);
    await expect(page.locator("#position-select")).toHaveValue(key);
    await expect(page.locator("#position-selected-label")).toHaveText(position.pageLabel);
    await expect(page.locator("#app-title")).toHaveAttribute("aria-label", `${position.pageLabel} salary benchmark`);
    await expect(page).toHaveTitle(`${position.pageLabel} Salary Benchmark · vetr.dev`);
    await expect(page.locator("#position-description")).toContainText(position.description);
    await expect(page.locator("#position-description")).toContainText("equal total influence");
    await expect(page.locator("#evidence-table-panel")).toHaveAttribute(
      "aria-label", `${position.pageLabel} pay table`,
    );
    await expect(page.locator("#stream-select")).toHaveValue(expected.hasJobAds ? "combined" : "incumbents");
    if (expected.hasJobAds) {
      await expect(page.locator("#stream-select")).toBeEnabled();
      await expect(page.locator('#stream-select option[value="combined"]')).toBeEnabled();
      await expect(page.locator('#stream-select option[value="jobAds"]')).toBeEnabled();
      await expect(page.locator("#stream-description")).toHaveText("");
    } else {
      await expect(page.locator("#stream-select")).toBeDisabled();
      await expect(page.locator('#stream-select option[value="combined"]')).toHaveAttribute("disabled", "");
      await expect(page.locator('#stream-select option[value="jobAds"]')).toHaveAttribute("disabled", "");
      await expect(page.locator("#stream-description")).toContainText("only pay reported in Form 990 filings");
    }
    await expect(page.locator("#measure-select")).toHaveValue(position.defaultMeasure);
    await expect(page.locator("#adjusted-compensation-term")).toHaveText("Reported pay");
    await expect(page.locator("#reported-compensation-term")).toHaveText("Reported pay");
    await expect(page.locator("#chart-title")).toContainText(`${position.pageLabel} Salary`);
    await expect(page.locator("#stat-n-unit")).toHaveText("records");
    await expect(page.locator("#stat-n")).toHaveText(String(expected.defaultCash));
    await expect(page.locator("tbody tr[data-id]")).toHaveCount(expected.observedCash);
    await expect(page.locator("tbody .rp-reference-row")).toHaveCount(expected.rpReferences);
    await expect(page.locator("tbody tr[data-id] .role-holder").first()).not.toHaveText("");
    await expect(page.locator('.auto-weight-rule input[value="comparability"]')).toBeDisabled();
    await expect(page.locator("#auto-weight-note")).toContainText("Automatic CEO weighting only");
    const sourceTypeWeight = page.locator("#weighting-components input[value='sourceType']");
    if (expected.hasJobAds) await expect(sourceTypeWeight).toBeEnabled();
    else {
      await expect(sourceTypeWeight).toBeDisabled();
      await expect(sourceTypeWeight.locator("xpath=..")).toHaveAttribute(
        "title", /only Form 990 records/,
      );
    }
    await expect(page.locator('.stream-balance-rule input[value="streamBalanced"]')).toBeDisabled();
    await expect(page.locator("#weighting-description")).toContainText("equal total influence");
    await expect(page.locator("#weighting-description")).toContainText("Automatic CEO weighting has not yet been extended");
    await expect(page.locator('[data-filter-menu="title"] .filter-group')).not.toHaveCount(0);
    expect(await page.evaluate((positionKey) => {
      const data = window.CEO_BENCHMARK_DATA;
      return data.positionObservations[positionKey].every((row) => row.sourceType !== "Job posting");
    }, key)).toBe(true);
    await expect(page.locator('tbody tr[data-id^="SRC-AD-"]')).toHaveCount(expected.jobAds);
    if (expected.rpReferences) {
      await expect(page.locator(".rp-chart-marker")).toHaveCount(expected.rpReferences);
      await expect(page.locator("tbody .rp-reference-row input")).toHaveCount(0);
      await page.locator(".rp-chart-marker").first().focus();
      await expect(page.locator("#chart-tooltip")).toContainText("RP reference only");
    }

    if (key === "program_director") {
      const firstEvidenceRow = page.locator("tbody tr[data-id]").first();
      const firstEvidenceId = await firstEvidenceRow.getAttribute("data-id");
      const firstEvidence = await page.evaluate(({ positionKey, rowId }) => {
        const row = window.CEO_BENCHMARK_DATA.positionObservations[positionKey].find((item) => item.id === rowId);
        return { cachedSource: row.cachedSource, executive: row.executive, title: row.title };
      }, { positionKey: key, rowId: firstEvidenceId });
      await firstEvidenceRow.locator(".preview-button").click();
      await expect(page.locator("#dialog-meta")).toContainText(firstEvidence.executive);
      await expect(page.locator("#dialog-meta")).toContainText(firstEvidence.title);
      await expect(page.locator("#dialog-cached")).toHaveAttribute("href", firstEvidence.cachedSource);
      await expect(page.locator("#dialog-category-provenance")).toBeVisible();
      await page.locator(".dialog-close").click();

      const automaticOrganizationTotals = async () => page.locator("tbody tr[data-id]:not(.is-excluded)").evaluateAll((tableRows) => {
        const totals = {};
        tableRows.forEach((row) => {
          const organization = row.querySelector(".organization-name").textContent.trim();
          const title = row.querySelector(".weight-input").title;
          const weight = Number(title.match(/(?:Automatic weight|final weight in results): ([\d.]+)/i)?.[1]);
          totals[organization] = (totals[organization] || 0) + weight;
        });
        return totals;
      });
      const unweightedTotals = Object.values(await automaticOrganizationTotals());
      expect(unweightedTotals.length).toBeLessThan(expected.defaultCash);
      expect(Math.max(...unweightedTotals) - Math.min(...unweightedTotals)).toBeLessThanOrEqual(0.04);
      await page.locator('#weighting-components input[value="staff"]').check();
      const staffWeightedTotals = await automaticOrganizationTotals();
      expect(staffWeightedTotals["National Academy for State Health Policy"])
        .toBeGreaterThan(staffWeightedTotals["Brennan Center for Justice"]);
      // Equal staff sizes retain equal organization influence despite repeated roles.
      expect(Math.abs(staffWeightedTotals["Center for a New American Security"]
        - staffWeightedTotals["Environmental Law Institute"])).toBeLessThanOrEqual(0.04);
      await page.locator('#weighting-components input[value="staff"]').uncheck();
      await page.locator(".settings-panel").evaluate((panel) => { panel.scrollTop = 0; });
      await page.locator(".table-scroll").evaluate((panel) => { panel.scrollLeft = 0; });
      await page.screenshot({ path: "tmp/app-position-program-director.png", fullPage: true });

      const customTarget = await page.evaluate(() => {
        const rows = window.CEO_BENCHMARK_DATA.positionObservations.program_director
          .filter((row) => row.defaultIncluded && row.salary.cash > 0);
        const counts = rows.reduce((result, row) => ({ ...result, [row.organization]: (result[row.organization] || 0) + 1 }), {});
        const row = rows.find((candidate) => counts[candidate.organization] > 1);
        return { id: row.id, organization: row.organization };
      });
      customizedRowId = customTarget.id;
      const customWeight = page.locator(`tr[data-id="${customTarget.id}"] .weight-input`);
      await customWeight.fill("2");
      await customWeight.blur();
      await expect(page.locator(`tr[data-id="${customTarget.id}"] .weight-input`)).toHaveClass(/is-user-modified/);
      const customizedTotals = await automaticOrganizationTotals();
      const comparisonTotals = Object.entries(customizedTotals)
        .filter(([organization]) => organization !== customTarget.organization)
        .map(([, total]) => total);
      expect(customizedTotals[customTarget.organization]).toBeGreaterThan(Math.max(...comparisonTotals));
      expect(Math.max(...comparisonTotals) - Math.min(...comparisonTotals)).toBeLessThanOrEqual(0.04);
    }

    if (expected.hasJobAds) await page.locator("#stream-select").selectOption("incumbents");
    await page.locator("#measure-select").selectOption("base");
    await expect(page.locator("#stat-n")).toHaveText(String(expected.defaultBase));
    await expect(page.locator("#adjusted-compensation-term")).toHaveText("Base pay");
    await expect(page.locator("#reported-compensation-term")).toHaveText("Base pay");
    await page.locator("#measure-select").selectOption(position.defaultMeasure);
    const incumbentDefaultCash = expected.defaultCash - expected.jobAds;
    await expect(page.locator("#stat-n")).toHaveText(String(incumbentDefaultCash));
    if (expected.hasJobAds) {
      await page.locator("#stream-select").selectOption("combined");
      await expect(page.locator("#stat-n")).toHaveText(String(expected.defaultCash));
    }

    await expect.poll(() => new URL(page.url()).pathname).toBe(`/${key.replaceAll("_", "-")}-salary-benchmark/`);
    expect(new URL(page.url()).searchParams.has("position")).toBe(false);
    if (customizedRowId) await expect.poll(() => new URL(page.url()).searchParams.get("s")).not.toBeNull();
    else await expect.poll(() => new URL(page.url()).searchParams.has("s")).toBe(false);
    const sharedUrl = page.url();
    expect(sharedUrl.length).toBeLessThan(500);
    await page.reload();
    await expect(page.locator("#position-select")).toHaveValue(key);
    await expect(page.locator("#measure-select")).toHaveValue(position.defaultMeasure);
    await expect(page.locator("#app-title")).toHaveAttribute("aria-label", `${position.pageLabel} salary benchmark`);
    if (customizedRowId) {
      await expect(page.locator(`tr[data-id="${customizedRowId}"] .weight-input`)).toHaveValue("2");
      await expect(page.locator(`tr[data-id="${customizedRowId}"] .weight-input`)).toHaveClass(/is-user-modified/);
    }
  }

  await page.locator("#position-select").selectOption("policy_director");
  const supportedClassification = await page.evaluate(() => {
    const row = window.CEO_BENCHMARK_DATA.positionObservations.policy_director
      .find((item) => item.positionTaxonomy?.classificationSource);
    return {
      id: row.id,
      cachedSource: row.positionTaxonomy.classificationSource.cachedSource,
      sourceUrl: row.positionTaxonomy.classificationSource.url,
    };
  });
  const supportedRow = page.locator(`tr[data-id="${supportedClassification.id}"]`);
  await supportedRow.locator(".preview-button").click();
  await page.locator("#dialog-category-provenance").click();
  const titleProvenance = page.locator("#dialog-provenance-records section")
    .filter({ hasText: "Title" });
  await expect(titleProvenance.locator(`a[href="${supportedClassification.cachedSource}"]`)).toBeVisible();
  await expect(titleProvenance.locator(`a[href="${supportedClassification.sourceUrl}"]`)).toBeVisible();
  await page.locator(".dialog-close").click();

  await page.locator("#reset-settings").click();
  await expect(page.locator("#position-select")).toHaveValue("ceo");
  await expect(page.locator("#stream-select")).toHaveValue("incumbents");
  await expect(page.locator("#expense-range-value")).toHaveText("$3.0M–$35M");
  await expect(page.locator("#stream-select")).toBeEnabled();
  await expect(page.locator("#measure-select")).toHaveValue("base");
  await expect(page.locator("#app-title")).toHaveAttribute("aria-label", "CEO salary benchmark");
  expect(new URL(page.url()).searchParams.has("s")).toBe(false);
  expect(new URL(page.url()).searchParams.has("position")).toBe(false);
  expect(new URL(page.url()).pathname).toBe("/ceo-salary-benchmark/");

  await page.goto("/ceo-salary-benchmark/?position=coo");
  await expect(page.locator("#position-select")).toHaveValue("coo");
  await expect(page.locator("#measure-select")).toHaveValue("cash");
  await expect(page.locator("#stat-n")).toHaveText(String(positions.get("coo").counts.defaultAvailable));
  expect(new URL(page.url()).pathname).toBe("/coo-salary-benchmark/");
  expect(new URL(page.url()).searchParams.has("position")).toBe(false);
  expect(new URL(page.url()).searchParams.has("s")).toBe(false);
  expect(errors).toEqual([]);
});

test("empirical percentile labels remain separated at common browser zooms", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await page.evaluate(async () => {
    if (document.fonts) {
      await document.fonts.ready;
      await Promise.all([
        document.fonts.load('12px "Aspekta Variable"'),
        document.fonts.load('16px "Aspekta Variable"'),
      ]);
    }
    window.dispatchEvent(new Event("resize"));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await page.locator('input[name="distribution"][value="empirical"]').check();
  await page.locator("#quantile-granularity").selectOption("deciles");

  for (const zoom of [1, 1.25, 1.5, 1]) {
    await page.evaluate((value) => {
      document.body.style.zoom = String(value);
      window.dispatchEvent(new Event("resize"));
    }, zoom);
    await page.waitForTimeout(180);
    if (zoom === 1.5) {
      await page.locator(".chart-panel").screenshot({ path: "tmp/app-empirical-quantiles-zoom-150.png" });
    }
    const geometry = await page.locator("#salary-chart").evaluate((svg) => {
      const svgBox = svg.getBoundingClientRect();
      const guides = [...svg.querySelectorAll(".empirical-quantile-guide")]
        .map((guide) => guide.getBoundingClientRect());
      const labels = [...svg.querySelectorAll(".empirical-quantile-mark")]
        .map((mark) => {
          const box = mark.getBoundingClientRect();
          const percentile = mark.querySelector(".percentile").getBoundingClientRect();
          const amount = mark.querySelector(".amount").getBoundingClientRect();
          const center = box.left + box.width / 2;
          const guide = guides.reduce((nearest, candidate) => (
            !nearest || Math.abs(candidate.left - center) < Math.abs(nearest.left - center)
              ? candidate : nearest
          ), null);
          return {
            left: box.left,
            right: box.right,
            targetLineInset: Number(mark.dataset.lineInsetPx),
            percentileBottom: percentile.bottom,
            amountTop: amount.top,
            amountBottom: amount.bottom,
            guideTop: guide?.top ?? Number.NEGATIVE_INFINITY,
          };
        })
        .sort((first, second) => first.left - second.left);
      return { svgLeft: svgBox.left, svgRight: svgBox.right, labels };
    });
    expect(geometry.labels.length).toBeGreaterThan(1);
    geometry.labels.forEach((label, index) => {
      expect(label.left).toBeGreaterThanOrEqual(geometry.svgLeft + 1);
      expect(label.right).toBeLessThanOrEqual(geometry.svgRight - 1);
      const lineInset = label.percentileBottom - label.amountTop;
      expect(lineInset).toBeGreaterThanOrEqual(3.75);
      expect(lineInset).toBeLessThanOrEqual(6.25);
      expect(Math.abs(lineInset - label.targetLineInset)).toBeLessThanOrEqual(0.35);
      expect(label.guideTop - label.amountBottom).toBeGreaterThanOrEqual(-6);
      expect(label.guideTop - label.amountBottom).toBeLessThanOrEqual(0);
      if (index) {
        expect(label.left).toBeGreaterThanOrEqual(geometry.labels[index - 1].right + 5);
      }
    });
  }
  expect(errors).toEqual([]);
});

test("fitted percentile labels retain compact line spacing at common browser zooms", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await page.evaluate(() => document.fonts?.ready);

  for (const distribution of ["lognormal", "gamma"]) {
    await page.locator(`input[name="distribution"][value="${distribution}"]`).check();
    for (const zoom of [1, 1.25, 1.5, 1]) {
      await page.evaluate((value) => {
        document.body.style.zoom = String(value);
        window.dispatchEvent(new Event("resize"));
      }, zoom);
      // Wait for resize rendering, and query/measure atomically so replaced nodes cannot be measured.
      await expect(async () => {
        const spacing = await page.evaluate(() => [...document.querySelectorAll(".curve-quantile-mark")].map((mark) => {
          const percentile = mark.querySelector(".percentile");
          const amount = mark.querySelector(".amount");
          const percentileBox = percentile.getBBox();
          const amountBox = amount.getBBox();
          const matrix = mark.getScreenCTM();
          const scale = Math.hypot(matrix.c, matrix.d);
          return {
            actual: (percentileBox.y + percentileBox.height - amountBox.y) * scale,
            target: Number(mark.dataset.lineInsetPx),
            separation: Number(mark.dataset.lineSeparationPx),
            renderedLineHeight: Math.min(percentileBox.height, amountBox.height) * scale,
            transform: mark.getAttribute("transform"),
          };
        }));
        expect(spacing.length).toBeGreaterThan(1);
        spacing.forEach((label) => {
          expect(label.actual).toBeGreaterThanOrEqual(0.5);
          expect(label.actual).toBeLessThanOrEqual(3.25);
          expect(Math.abs(label.actual - label.target)).toBeLessThanOrEqual(0.35);
          expect(Math.abs(label.separation - label.renderedLineHeight * 0.25)).toBeLessThanOrEqual(0.35);
          expect(label.transform).toMatch(/translate\(.+\) rotate\(-?\d/);
        });
      }).toPass({ timeout: 10000 });
      if (distribution === "gamma" && zoom === 1.5) {
        await page.locator(".chart-panel").screenshot({ path: "tmp/app-gamma-quantiles-zoom-150.png" });
      }
    }
  }
  expect(errors).toEqual([]);
});

test("named scenarios preserve analytical snapshots and compare side by side", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await page.evaluate(() => localStorage.removeItem("rp-salary-benchmark.scenarios.v1"));
  await page.reload();

  const quantilesTab = page.getByRole("tab", { name: "Quantiles" });
  await quantilesTab.focus();
  await quantilesTab.press("End");
  await expect(page.getByRole("tab", { name: "Robustness" })).toBeFocused();
  await page.getByRole("tab", { name: "Robustness" }).press("Home");
  await expect(quantilesTab).toBeFocused();

  await page.getByRole("tab", { name: /Compare/ }).click();
  await page.locator("#scenario-name").fill("Recommended model");
  await page.getByRole("button", { name: "Save current" }).click();
  await expect(page.locator("#scenario-count")).toHaveText("1 / 4 saved");

  await page.locator("#sample-select").selectOption("sensitivity");
  await page.locator('input[name="distribution"][value="lognormal"]').check();
  await page.locator('.weighting-field input[value="comparability"]').check();
  await page.getByRole("tab", { name: /Compare/ }).click();
  await page.locator("#scenario-name").fill("Broader lognormal");
  await page.getByRole("button", { name: "Save current" }).click();

  await expect(page.locator(".scenario-name-input")).toHaveCount(2);
  await expect(page.locator("#scenario-count")).toHaveText("2 / 4 saved");
  const medianRow = page.locator(".scenario-table tbody tr").filter({ has: page.getByRole("rowheader", { name: "Median" }) });
  const medianValues = await medianRow.locator(".scenario-metric-value").allTextContents();
  expect(medianValues).toHaveLength(2);
  const storedScenarios = await page.evaluate(() => JSON.parse(
    localStorage.getItem("rp-salary-benchmark.scenarios.v1"),
  ).scenarios.map((scenario) => ({
    name: scenario.name,
    encodedState: scenario.encodedState,
    sample: scenario.summary.sample,
    distribution: scenario.summary.distribution,
    weighting: scenario.summary.weighting,
  })));
  expect(storedScenarios.map(({ name, sample, distribution }) => ({ name, sample, distribution }))).toEqual([
    { name: "Recommended model", sample: "Recommended peers", distribution: "Empirical" },
    { name: "Broader lognormal", sample: "Recommended + broader", distribution: "Lognormal" },
  ]);
  expect(storedScenarios[0].encodedState).not.toBe(storedScenarios[1].encodedState);
  expect(storedScenarios[0].weighting).not.toBe(storedScenarios[1].weighting);
  await expect(medianRow.locator("td").first().locator(".scenario-delta")).toHaveCount(0);
  await expect(medianRow.locator("td").nth(1)).toHaveAttribute("headers", /scenario-metric-\d+ scenario-column-1/);
  await expect(page.getByRole("button", { name: "Apply Recommended model" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Update with current Broader lognormal" })).toBeDisabled();
  await expect(page.locator(".scenario-table thead th").nth(2)).toContainText("Current analysis");
  await page.locator(".results-panel").screenshot({ path: "tmp/app-scenario-comparison.png" });

  await page.locator("#bin-count").fill("47");
  await page.locator("#chart-color").selectOption("topic");
  await expect(page.locator(".scenario-table thead th").nth(2)).toContainText("Current analysis");
  // The scatter view analyses only rows with both axes, so it is a different analysis.
  await selectChartView(page, "scatter");
  await expect(page.locator(".scenario-table thead th").nth(2)).toContainText("Edited from this scenario");

  await page.getByRole("button", { name: "Apply Recommended model" }).click();
  await expect(page.locator("#sample-select")).toHaveValue("primary");
  await expect(page.locator('input[name="distribution"][value="empirical"]')).toBeChecked();
  await expect(page.locator('.weighting-field input[value="comparability"]')).not.toBeChecked();
  await expect(chartViewTab(page, "histogram")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#bin-count")).toHaveValue("47");
  await expect(page.locator("#chart-color")).toHaveValue("topic");

  await page.reload();
  await page.getByRole("tab", { name: /Compare/ }).click();
  await expect(page.locator(".scenario-name-input")).toHaveCount(2);
  expect(errors).toEqual([]);
});

test("scenario deltas do not compare different pay definitions", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await page.evaluate(() => localStorage.removeItem("rp-salary-benchmark.scenarios.v1"));
  await page.reload();
  await page.locator("#stream-select").selectOption("incumbents");
  await page.getByRole("tab", { name: /Compare/ }).click();
  await page.locator("#scenario-name").fill("Base pay");
  await page.getByRole("button", { name: "Save current" }).click();
  await page.locator("#measure-select").selectOption("cash");
  await page.getByRole("tab", { name: /Compare/ }).click();
  await page.locator("#scenario-name").fill("Reported cash");
  await page.getByRole("button", { name: "Save current" }).click();
  const medianRow = page.locator(".scenario-table tbody tr").filter({ has: page.getByRole("rowheader", { name: "Median" }) });
  await expect(medianRow.locator("td").nth(1)).toContainText("Different quantity or pay definition");
  expect(errors).toEqual([]);
});

test("scatter analyses with different horizontal axes are told apart in links and saved scenarios", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await page.evaluate(() => localStorage.removeItem("rp-salary-benchmark.scenarios.v1"));
  await page.reload();
  const horizontalAxis = () => page.locator('.axis-variable-control[aria-label^="Change horizontal"]');
  const sharedState = () => {
    const encoded = new URL(page.url()).searchParams.get("s");
    return encoded ? JSON.parse(Buffer.from(encoded, "base64url").toString()) : null;
  };
  await selectChartView(page, "scatter");
  await expect.poll(() => sharedState()?.l).toBe(1);
  const expensesAxis = sharedState().j;
  const expensesN = await page.locator("#stat-n").textContent();
  await page.getByRole("tab", { name: /Compare/ }).click();
  await page.locator("#scenario-name").fill("Against expenses");
  await page.getByRole("button", { name: "Save current" }).click();

  // Staff is missing for some organizations, so the sample of rows with both axes changes.
  await horizontalAxis().click();
  await page.locator("#axis-numerator").selectOption("staff");
  await expect.poll(() => JSON.stringify(sharedState()?.j)).not.toBe(JSON.stringify(expensesAxis));
  const staffN = await page.locator("#stat-n").textContent();
  expect(staffN).not.toBe(expensesN);
  await page.getByRole("tab", { name: /Compare/ }).click();
  await expect(page.getByRole("button", { name: "Update with current Against expenses" })).toBeEnabled();

  await page.waitForTimeout(100);
  await page.reload();
  await expect(chartViewTab(page, "scatter")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#stat-n")).toHaveText(staffN);

  // Applying the saved scatter analysis brings back its horizontal axis and so its sample.
  await page.getByRole("tab", { name: /Compare/ }).click();
  await page.getByRole("button", { name: "Apply Against expenses" }).click();
  await expect(page.locator("#stat-n")).toHaveText(expensesN);
  await expect.poll(() => JSON.stringify(sharedState()?.j)).toBe(JSON.stringify(expensesAxis));
  await expect(page.getByRole("button", { name: "Update with current Against expenses" })).toBeDisabled();
  expect(errors).toEqual([]);
});

test("a shared non-CEO analysis keeps its pay-source weighting", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  const position = await page.evaluate(() => {
    const data = window.CEO_BENCHMARK_DATA;
    return data.positionCatalog.map((entry) => entry.key)
      .find((key) => key !== "ceo" && data.positionJobAds?.[key]?.length);
  });
  expect(position).toBeTruthy();
  await page.locator("#position-select").selectOption(position);
  const paySource = page.locator('#weighting-components input[value="sourceType"]');
  await expect(paySource).toBeEnabled();
  await paySource.check();
  await expect.poll(() => {
    const encoded = new URL(page.url()).searchParams.get("s");
    return encoded ? JSON.parse(Buffer.from(encoded, "base64url").toString()).w ?? "" : "";
  }).toContain("v");
  const weightedN = await page.locator("#stat-n").textContent();
  await page.waitForTimeout(100);
  await page.reload();
  await expect(page.locator("#position-select")).toHaveValue(position);
  await expect(paySource).toBeChecked();
  await expect(page.locator("#stat-n")).toHaveText(weightedN);
  expect(errors).toEqual([]);
});

test("invalid saved scenarios are skipped without changing the analysis", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  const median = await page.locator("#stat-center").textContent();
  await page.evaluate(() => localStorage.setItem("rp-salary-benchmark.scenarios.v1", JSON.stringify({
    version: 1,
    scenarios: [{
      id: "broken", name: "Broken", position: "ceo", encodedState: "not-valid-base64",
      summary: { p25: 1, p50: 2, p75: 3, effectiveN: 4, formatted: {} },
    }],
  })));
  await page.reload();
  await expect(page.locator("#stat-center")).toHaveText(median || "");
  await page.getByRole("tab", { name: /Compare/ }).click();
  await expect(page.locator("#scenario-status")).toContainText("invalid saved scenario was skipped");
  await expect(page.locator(".scenario-name-input")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("robustness dashboard evaluates comparable and separate sensitivity families", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  const before = {
    url: page.url(),
    median: await page.locator("#stat-center").textContent(),
    records: await page.locator("#stat-n").textContent(),
  };

  await page.getByRole("tab", { name: "Robustness" }).click();
  await expect(page.locator("#results-panel-robustness")).toContainText("not confidence intervals");
  await page.getByRole("button", { name: "Run check" }).click();
  await expect(page.locator("#robustness-status")).toContainText(/specifications produced usable results/);

  const rows = page.locator(".robustness-table tbody tr");
  await expect(rows).toHaveCount(36);
  await expect(rows.filter({ hasText: /^Core/ })).toHaveCount(24);
  await expect(rows.filter({ hasText: /^Pay source/ })).toHaveCount(4);
  await expect(rows.filter({ hasText: /^Pay measure/ })).toHaveCount(3);
  await expect(rows.filter({ hasText: /^Ad range/ })).toHaveCount(3);
  await expect(rows.filter({ hasText: /^Dollar basis/ })).toHaveCount(2);
  await expect(page.locator(".robustness-summary")).toContainText("Median range");
  const robustnessSvg = page.locator(".robustness-figure svg");
  await expect(robustnessSvg).toBeVisible();
  await expect(robustnessSvg).toHaveAttribute("aria-describedby", "robustness-chart-description");
  await expect(page.locator("#robustness-chart-description")).toContainText("current salary specification");
  await expect(page.locator("#robustness-results")).not.toHaveAttribute("aria-live", /.+/);
  await page.locator(".results-panel").screenshot({ path: "tmp/app-robustness-dashboard.png" });

  expect(page.url()).toBe(before.url);
  expect(await page.locator("#stat-center").textContent()).toBe(before.median);
  expect(await page.locator("#stat-n").textContent()).toBe(before.records);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("tab", { name: "Robustness" })).toBeVisible();
  await expect.poll(async () => page.locator(".robustness-label").first().evaluate((label) => {
    const transform = label.getScreenCTM();
    return Number.parseFloat(getComputedStyle(label).fontSize) * Math.abs(transform?.a || 0);
  })).toBeGreaterThanOrEqual(10.5);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.locator(".results-panel").screenshot({ path: "tmp/app-robustness-mobile.png" });
  expect(errors).toEqual([]);
});

test("each completed robustness check expands results once without overriding later manual resizing", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto("/ceo-salary-benchmark/?profile=RP");

  const results = page.locator("#results-panel");
  const divider = page.locator("#results-panel-resizer");
  const analysis = page.locator("#analysis-column");
  const defaultRatio = await page.evaluate(() => {
    const resultsPanel = document.querySelector("#results-panel");
    const analysisColumn = document.querySelector("#analysis-column");
    return resultsPanel.getBoundingClientRect().height / analysisColumn.getBoundingClientRect().height;
  });
  expect(defaultRatio).toBeGreaterThanOrEqual(0.24);
  expect(defaultRatio).toBeLessThanOrEqual(0.26);
  await analysis.screenshot({ path: "tmp/app-results-default-quarter.png" });

  await page.getByRole("tab", { name: "Robustness" }).click();
  await page.getByRole("button", { name: "Run check" }).click();
  await expect(page.locator("#robustness-status")).toContainText(/specifications produced usable results/);
  await expect(analysis).toHaveClass(/is-animating-results-size/);
  await expect.poll(async () => analysis.evaluate((column) => getComputedStyle(column).transitionDuration)).toBe("0.4s");
  await expect(analysis).not.toHaveClass(/is-animating-results-size/);
  await expect.poll(async () => (await results.boundingBox()).height).toBeGreaterThanOrEqual(485);
  expect((await results.boundingBox()).height).toBeLessThanOrEqual(505);
  await page.locator("#analysis-column").screenshot({ path: "tmp/app-robustness-auto-expanded.png" });

  const storedAfterRun = await page.evaluate(() => JSON.parse(localStorage.getItem("rp-salary-benchmark.layout.v1")));
  expect(storedAfterRun).toBeNull();
  await page.locator('#settings-panel-resizer').focus();
  await page.keyboard.press("ArrowRight");
  const storedAfterOtherResize = await page.evaluate(() => JSON.parse(localStorage.getItem("rp-salary-benchmark.layout.v1")));
  expect(storedAfterOtherResize.results).toBeGreaterThanOrEqual(0.24);
  expect(storedAfterOtherResize.results).toBeLessThanOrEqual(0.26);

  await divider.focus();
  await page.keyboard.press("ArrowDown");
  const manuallyResizedHeight = (await results.boundingBox()).height;
  expect(manuallyResizedHeight).toBeLessThan(490);
  const storedAfterResize = await page.evaluate(() => JSON.parse(localStorage.getItem("rp-salary-benchmark.layout.v1")));
  expect(storedAfterResize.results).toBeGreaterThan(0.2);

  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
  await expect.poll(async () => Math.abs((await results.boundingBox()).height - manuallyResizedHeight)).toBeLessThanOrEqual(2);

  const robustnessPoint = page.locator(
    '.robustness-spec-point[data-spec-id="core-clean-gamma-automatic"][data-quantile="q50"]',
  );
  await robustnessPoint.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#robustness-status")).toContainText(/^Applied /);
  await expect.poll(async () => Math.abs((await results.boundingBox()).height - manuallyResizedHeight)).toBeLessThanOrEqual(2);

  await page.getByRole("button", { name: "Run check" }).click();
  await expect(analysis).toHaveClass(/is-animating-results-size/);
  await divider.focus();
  await page.keyboard.press("ArrowDown");
  await expect(analysis).not.toHaveClass(/is-animating-results-size/);
  const interruptedManualHeight = (await results.boundingBox()).height;
  expect(interruptedManualHeight).toBeLessThan(495);

  await page.getByRole("button", { name: "Run check" }).click();
  await expect(analysis).toHaveClass(/is-animating-results-size/);
  await expect(analysis).not.toHaveClass(/is-animating-results-size/);
  await expect.poll(async () => (await results.boundingBox()).height).toBeGreaterThanOrEqual(485);
  expect((await results.boundingBox()).height).toBeLessThanOrEqual(505);

  await page.reload();
  await expect.poll(async () => Math.abs((await results.boundingBox()).height - interruptedManualHeight)).toBeLessThanOrEqual(3);
  expect(errors).toEqual([]);
});

test("robustness auto-expansion is immediate when reduced motion is requested", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await page.getByRole("tab", { name: "Robustness" }).click();
  await page.getByRole("button", { name: "Run check" }).click();
  await expect(page.locator("#robustness-status")).toContainText(/specifications produced usable results/);
  await expect(page.locator("#analysis-column")).not.toHaveClass(/is-animating-results-size/);
  const resultsHeight = (await page.locator("#results-panel").boundingBox()).height;
  expect(resultsHeight).toBeGreaterThanOrEqual(485);
  expect(resultsHeight).toBeLessThanOrEqual(505);
  expect(errors).toEqual([]);
});

test("robustness points explain and apply their salary specifications", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  // The pooled view places several specifications close together, which exercises point disambiguation.
  await page.locator("#stream-select").selectOption("combined");
  await page.locator('input[name="histogram-axis-mode"][value="ratio"]').check();
  await expect(page.locator("#chart-title")).toContainText("CEO Salary / Expenses");

  await page.getByRole("tab", { name: "Robustness" }).click();
  await page.getByRole("button", { name: "Run check" }).click();
  await expect(page.locator("#robustness-status")).toContainText(/specifications produced usable results/);

  const audit = page.locator(".robustness-audit");
  const auditSummary = audit.locator("summary");
  const auditTableWrap = audit.locator(".robustness-table-wrap");
  await expect(audit).not.toHaveAttribute("open", "");
  await auditSummary.focus();
  await page.keyboard.press("Enter");
  await expect(audit).toHaveAttribute("open", "");
  await expect(auditSummary).toHaveAttribute("aria-expanded", "true");
  await expect(auditSummary).toContainText(/^Hide all \d+ specifications$/);
  await expect(auditTableWrap).toBeVisible();
  await expect(audit.locator("tbody tr")).toHaveCount(36);
  await expect.poll(() => auditTableWrap.evaluate((node) => {
    const bounds = node.getBoundingClientRect();
    return Math.max(0, Math.min(bounds.bottom, innerHeight) - Math.max(bounds.top, 0));
  })).toBeGreaterThan(100);
  await page.locator(".results-panel").screenshot({ path: "tmp/app-robustness-audit-open.png" });
  await expect(auditSummary).toBeFocused();
  await page.setViewportSize({ width: 1320, height: 860 });
  await expect(audit).toHaveAttribute("open", "");
  await expect(auditSummary).toBeFocused();
  await auditTableWrap.focus();
  await expect(auditTableWrap).toBeFocused();
  await page.keyboard.press("PageDown");
  await expect.poll(() => auditTableWrap.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  await auditTableWrap.evaluate((node) => { node.scrollLeft = 120; });
  await expect.poll(() => auditTableWrap.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);
  const auditScroll = await auditTableWrap.evaluate((node) => ({ top: node.scrollTop, left: node.scrollLeft }));
  await page.setViewportSize({ width: 1180, height: 820 });
  await expect(audit).toHaveAttribute("open", "");
  await expect(auditSummary).toHaveAttribute("aria-expanded", "true");
  await expect(auditTableWrap).toBeFocused();
  const resizedAuditMaximums = await auditTableWrap.evaluate((node) => ({
    top: node.scrollHeight - node.clientHeight,
    left: node.scrollWidth - node.clientWidth,
  }));
  await expect.poll(() => auditTableWrap.evaluate((node) => node.scrollTop))
    .toBeGreaterThanOrEqual(Math.min(auditScroll.top, resizedAuditMaximums.top));
  await expect.poll(() => auditTableWrap.evaluate((node) => node.scrollLeft))
    .toBeGreaterThanOrEqual(Math.min(auditScroll.left, resizedAuditMaximums.left));
  await auditSummary.click();
  await expect(audit).not.toHaveAttribute("open", "");
  await expect(auditSummary).toHaveAttribute("aria-expanded", "false");
  await expect(auditSummary).toContainText(/^View all \d+ specifications$/);
  await expect(auditTableWrap).not.toBeVisible();

  const target = page.locator(
    '.robustness-spec-point[data-spec-id="core-clean-gamma-automatic"][data-quantile="q50"]',
  );
  const expectedMedian = await page.locator(".robustness-table tbody tr")
    .filter({ hasText: "Similar organization types · Gamma · Automatic" })
    .locator("td").nth(2).textContent();
  await expect(target).toHaveAttribute("role", "button");
  await expect(target).toHaveAttribute("aria-label", /Median \$[\d,]+.*records from .*organizations.*Select to apply/);
  await expect(page.locator('.robustness-spec-point[tabindex="0"], .robustness-current-point[tabindex="0"]')).toHaveCount(3);
  const nearbyPointCount = await page.locator('.robustness-spec-point[data-quantile="q50"]').evaluateAll((groups, id) => {
    const points = groups.map((group) => {
      const circle = group.querySelector(".robustness-point");
      return { id: group.dataset.specId, x: Number(circle?.getAttribute("cx")), y: Number(circle?.getAttribute("cy")) };
    });
    const selected = points.find((point) => point.id === id);
    return points.filter((point) => point !== selected && Math.hypot(point.x - selected.x, point.y - selected.y) < 18).length;
  }, "core-clean-gamma-automatic");
  expect(nearbyPointCount).toBeGreaterThan(0);

  const overlay = page.locator(".robustness-pointer-overlay");
  const pointBox = await target.locator(".robustness-point").boundingBox();
  const overlayBox = await overlay.boundingBox();
  expect(pointBox).not.toBeNull();
  expect(overlayBox).not.toBeNull();
  const targetPosition = {
    x: pointBox.x + pointBox.width / 2 - overlayBox.x,
    y: pointBox.y + pointBox.height / 2 - overlayBox.y,
  };
  await overlay.hover({ position: targetPosition });
  const tooltip = page.locator("#robustness-tooltip");
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText("Similar organization types");
  await expect(tooltip).toContainText("Gamma");
  await expect(tooltip).toContainText("Automatic");
  await expect(tooltip).toContainText(/\d+ records · \d+ organizations · effective n/);
  await expect(tooltip.locator('[data-setting="sample"]')).toHaveAttribute("data-changed", "true");
  await expect(tooltip.locator('[data-setting="distribution"]')).toHaveAttribute("data-changed", "true");
  await expect(tooltip.locator('[data-setting="weighting"]')).toHaveAttribute("data-changed", "true");
  await expect(tooltip.locator('[data-setting="source"]')).toHaveAttribute("data-changed", "false");
  await expect(tooltip.locator('[data-setting="measure"]')).toHaveAttribute("data-changed", "false");
  await expect(tooltip.locator('[data-setting="basis"]')).toHaveAttribute("data-changed", "false");
  await expect(tooltip.locator('[data-setting="filters"]')).toHaveAttribute("data-changed", "false");
  await expect(tooltip.locator(".robustness-change-tag")).toHaveCount(3);
  await expect(tooltip.locator(".robustness-change-tag")).toHaveText(["Δ", "Δ", "Δ"]);
  await expect(tooltip.locator(".robustness-change-tag").first()).toHaveAttribute(
    "aria-label", "Changed from the current view",
  );
  await expect(tooltip.locator('[data-setting="sample"] dt')).toHaveText("Sample Δ");
  await expect(tooltip.locator('[data-setting="sample"] dd del')).toHaveText("Recommended peers");
  await expect(tooltip.locator('[data-setting="sample"] dd strong')).toHaveText("Similar organization types");
  await expect(tooltip.locator('[data-setting="sample"] .robustness-diff-arrow')).toHaveText("→");
  await expect(tooltip.locator('[data-setting="sample"] .robustness-diff-arrow')).toHaveAttribute("aria-hidden", "true");
  await expect(tooltip.locator('[data-setting="sample"] dd')).toHaveAttribute(
    "aria-label", "Current: Recommended peers. Selected: Similar organization types.",
  );
  await expect(tooltip.locator('[data-setting="source"] dd del')).toHaveCount(0);
  await expect(tooltip).toContainText("Δ marks settings that differ");
  await page.screenshot({ path: "tmp/app-robustness-tooltip.png" });
  await page.locator(".robustness-current-point").nth(1).focus();
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText("This is the current analysis");
  await expect(tooltip.locator('[data-changed="true"]')).toHaveCount(0);
  await target.focus();
  await page.keyboard.press("ArrowRight");
  await expect(target).not.toBeFocused();
  await target.focus();
  await page.keyboard.press("Escape");
  await expect(tooltip).toBeHidden();

  await overlay.click({ position: targetPosition });
  await expect(page.locator("#sample-select")).toHaveValue("clean");
  await expect(page.locator('input[name="distribution"][value="gamma"]')).toBeChecked();
  await expect(page.locator('.weighting-field input[value="comparability"]')).toBeChecked();
  await expect(page.locator('input[name="histogram-axis-mode"][value="value"]')).toBeChecked();
  await expect(page.locator("#chart-title")).toContainText("Distribution of CEO Salary");
  await expect(page.locator("#stat-center")).toHaveText(expectedMedian || "");
  await expect(page.locator("#robustness-status")).toContainText("Applied Similar organization types");

  const keyboardTarget = page.locator(
    '.robustness-spec-point[data-spec-id="core-primary-empirical-equal"][data-quantile="q50"]',
  );
  await keyboardTarget.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#sample-select")).toHaveValue("primary");
  await expect(page.locator('input[name="distribution"][value="empirical"]')).toBeChecked();
  await expect(page.locator('.weighting-field input[value="comparability"]')).not.toBeChecked();
  await expect(keyboardTarget).toBeFocused();
  await page.keyboard.press("Control+z");
  await expect(page.locator("#sample-select")).toHaveValue("clean");
  await expect(page.locator('input[name="distribution"][value="gamma"]')).toBeChecked();
  await expect(page.locator('.weighting-field input[value="comparability"]')).toBeChecked();
  await page.keyboard.press("Control+Shift+z");
  await expect(page.locator("#sample-select")).toHaveValue("primary");
  await expect(page.locator('input[name="distribution"][value="empirical"]')).toBeChecked();
  await expect(page.locator('.weighting-field input[value="comparability"]')).not.toBeChecked();
  expect(errors).toEqual([]);
});

test("robustness change markers follow live filters and row choices", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");

  const tierSummary = page.locator('[data-filter-menu="tier"] summary');
  const tierOptions = page.locator('[data-filter-menu="tier"] .filter-options input');
  expect(await tierOptions.count()).toBeGreaterThan(1);
  await tierSummary.click();
  await tierOptions.nth(0).uncheck();
  await tierSummary.click();

  await page.getByRole("tab", { name: "Robustness" }).click();
  await page.getByRole("button", { name: "Run check" }).click();
  const tooltip = page.locator("#robustness-tooltip");
  const matchingTarget = page.locator(
    '.robustness-spec-point[data-spec-id="core-primary-empirical-equal"][data-quantile="q50"]',
  );
  await matchingTarget.focus();
  await expect(tooltip.locator('[data-setting="sample"]')).toHaveAttribute("data-changed", "false");
  await expect(tooltip.locator('[data-setting="filters"]')).toHaveAttribute("data-changed", "false");
  const initialCurrentLabel = await page.locator(".robustness-current-point").nth(1).getAttribute("aria-label");
  await page.locator('input[name="distribution"][value="gamma"]').check();
  await expect(page.locator(".robustness-current-point").nth(1))
    .not.toHaveAttribute("aria-label", initialCurrentLabel || "");
  await page.locator('input[name="distribution"][value="empirical"]').check();
  await expect(page.locator(".robustness-current-point").nth(1))
    .toHaveAttribute("aria-label", initialCurrentLabel || "");
  await expect(page.locator("#robustness-status")).toContainText(/specifications produced usable results/);

  await tierSummary.click();
  await tierOptions.nth(0).check();
  await tierOptions.nth(1).uncheck();
  await tierSummary.click();
  await matchingTarget.focus();
  await expect(tooltip.locator('[data-setting="filters"]')).toHaveAttribute("data-changed", "true");
  await expect(tooltip.locator('[data-setting="sample"]')).toHaveAttribute("data-changed", "false");
  const filterDiff = tooltip.locator('[data-setting="filters"] dd');
  await expect(filterDiff.locator("del")).toBeVisible();
  await expect(filterDiff.locator("strong")).toBeVisible();
  const filterValues = await filterDiff.locator("del, strong").allTextContents();
  expect(filterValues[0]).not.toBe(filterValues[1]);

  await page.locator('.weighting-field input[value="comparability"]').check();
  await page.locator("#auto-target-ess").fill("45");
  const automaticTarget = page.locator(
    '.robustness-spec-point[data-spec-id="core-primary-empirical-automatic"][data-quantile="q50"]',
  );
  await automaticTarget.focus();
  await expect(tooltip.locator('[data-setting="weighting"] dd del')).toContainText("target eff. n 45");
  await expect(tooltip.locator('[data-setting="weighting"] dd strong')).toContainText("target eff. n 35");
  await page.locator('.weighting-field input[value="comparability"]').uncheck();

  const selectedRow = page.locator('tbody tr[data-id][data-plot-eligible="true"] .row-toggle:checked').first();
  const selectedRowId = await selectedRow.locator("xpath=ancestor::tr").getAttribute("data-id");
  await page.locator(`tbody tr[data-id="${selectedRowId}"] .row-toggle`).uncheck();
  await matchingTarget.focus();
  await expect(tooltip.locator('[data-setting="sample"]')).toHaveAttribute("data-changed", "true");
  await expect(tooltip.locator('[data-setting="sample"] dd del')).toContainText("row choice");
  await expect(tooltip.locator('[data-setting="sample"] dd strong')).toHaveText("Recommended peers");

  const currentMedianPoint = page.locator(".robustness-current-point").nth(1);
  const defaultCurrentLabel = await currentMedianPoint.getAttribute("aria-label");
  await page.locator('input[name="distribution"][value="gamma"]').check();
  const liveGammaTarget = page.locator(
    '.robustness-spec-point[data-spec-id="core-primary-gamma-equal"][data-quantile="q50"]',
  );
  await liveGammaTarget.focus();
  await expect(tooltip.locator('[data-setting="distribution"]')).toHaveAttribute("data-changed", "false");
  await expect(currentMedianPoint).toHaveAttribute("aria-label", /current salary specification/i);
  await expect(currentMedianPoint).not.toHaveAttribute("aria-label", defaultCurrentLabel || "");
  await currentMedianPoint.focus();
  await expect(tooltip).toContainText("This is the current analysis");
  await expect(tooltip.locator('[data-changed="true"]')).toHaveCount(0);
  await page.locator("#position-select").selectOption("coo");
  await expect(page.locator("#robustness-results")).toBeEmpty();
  await expect(page.locator("#robustness-status")).toHaveText(
    "Run the check to compare the selected alternatives for the current position.",
  );
  expect(errors).toEqual([]);
});

test("robustness current marker honors row choices and pay-source checks ignore the pay-source filter", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await page.locator("#stream-select").selectOption("combined");
  const eligibleRows = page.locator('tbody tr[data-id][data-plot-eligible="true"] .row-toggle:checked');
  await expect(eligibleRows).not.toHaveCount(0);
  const selectedRowId = await eligibleRows.first().locator("xpath=../..").getAttribute("data-id");
  await page.locator(`tbody tr[data-id="${selectedRowId}"] .row-toggle`).uncheck();

  await page.locator('[data-filter-menu="sourceType"] summary').click();
  await page.locator('[data-filter-menu="sourceType"] .filter-options label').filter({ hasText: /^Job posting$/ }).locator("input").uncheck();
  const currentRecordCount = Number(await page.locator("#stat-n").textContent());
  await page.getByRole("tab", { name: "Robustness" }).click();
  await page.getByRole("button", { name: "Run check" }).click();
  await expect(page.locator("#robustness-status")).toContainText(/specifications produced usable results/);
  await expect(page.locator("#robustness-chart-description")).toContainText("based on " + currentRecordCount + " records");
  const postingSourceRow = page.locator(".robustness-table tbody tr").filter({ hasText: "Job-posting midpoint" });
  await expect(postingSourceRow.locator("td").nth(2)).not.toHaveText("—");
  await expect(page.locator(".robustness-table tbody")).toContainText("Automatic (target eff. n 35)");
  expect(errors).toEqual([]);
});

test("benchmark changes can be undone and redone without replacing native field undo", async ({ page }) => {
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  const undo = () => page.keyboard.press("Control+z");
  const redo = () => page.keyboard.press("Control+Shift+z");

  const selectedRow = page.locator('tbody tr[data-id][data-plot-eligible="true"] .row-toggle:checked').first();
  const selectedRowId = await selectedRow.locator("xpath=ancestor::tr").getAttribute("data-id");
  const selectedRowToggle = () => page.locator(`tbody tr[data-id="${selectedRowId}"] .row-toggle`);

  await page.locator('input[name="distribution"][value="gamma"]').check();
  await selectChartView(page, "scatter");
  await page.locator('thead button[data-sort="expenses"]').click();
  await selectedRowToggle().uncheck();
  await expect(selectedRowToggle()).not.toBeChecked();

  await undo();
  await expect(selectedRowToggle()).toBeChecked();
  await undo();
  await expect(page.locator('thead button[data-sort="tier"]').locator("xpath=ancestor::th"))
    .toHaveAttribute("aria-sort", "ascending");
  await undo();
  await expect(chartViewTab(page, "histogram")).toHaveAttribute("aria-selected", "true");
  await undo();
  await expect(page.locator('input[name="distribution"][value="empirical"]')).toBeChecked();

  await redo();
  await expect(page.locator('input[name="distribution"][value="gamma"]')).toBeChecked();
  await redo();
  await expect(chartViewTab(page, "scatter")).toHaveAttribute("aria-selected", "true");
  await redo();
  await expect(page.locator('thead button[data-sort="expenses"]').locator("xpath=ancestor::th"))
    .toHaveAttribute("aria-sort", "ascending");
  await redo();
  await expect(selectedRowToggle()).not.toBeChecked();

  await undo();
  await expect(selectedRowToggle()).toBeChecked();
  await page.locator("#sample-select").selectOption("clean");
  await redo();
  await expect(page.locator("#sample-select")).toHaveValue("clean");
  await expect(selectedRowToggle()).toBeChecked();

  await selectChartView(page, "histogram");
  const originalBins = await page.locator("#bin-count").inputValue();
  await page.locator("#bin-count").evaluate((input) => {
    [41, 42, 43].forEach((value) => {
      input.value = String(value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(page.locator("#bin-count")).toHaveValue("43");
  await undo();
  await expect(page.locator("#bin-count")).toHaveValue(originalBins);
  await undo();
  await expect(chartViewTab(page, "scatter")).toHaveAttribute("aria-selected", "true");

  const editableWeight = page.locator("tbody .weight-input:not(:disabled)").first();
  const weightBefore = await editableWeight.inputValue();
  await editableWeight.fill("2");
  await page.keyboard.press("Control+z");
  await expect(editableWeight).toHaveValue(weightBefore);
  await expect(page.locator("#sample-select")).toHaveValue("clean");

  await page.locator("#sample-select").focus();
  await page.keyboard.press("Control+y");
  await expect(chartViewTab(page, "histogram")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Meta+z");
  await expect(chartViewTab(page, "scatter")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Meta+Shift+z");
  await expect(chartViewTab(page, "histogram")).toHaveAttribute("aria-selected", "true");

  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await page.locator("#quantile-granularity").selectOption("custom");
  const customQuantiles = page.locator("#custom-quantiles");
  const originalCustomQuantiles = await customQuantiles.inputValue();
  await customQuantiles.focus();
  await page.keyboard.press("End");
  await page.keyboard.type(", 90");
  await expect(customQuantiles).not.toHaveValue(originalCustomQuantiles);
  for (let attempt = 0; attempt < 8 && await customQuantiles.inputValue() !== originalCustomQuantiles; attempt += 1) {
    await page.keyboard.press("Control+z");
  }
  await expect(customQuantiles).toHaveValue(originalCustomQuantiles);
  await customQuantiles.focus();
  await page.keyboard.press("End");
  await page.keyboard.type(", 80");
  await expect(customQuantiles).not.toHaveValue(originalCustomQuantiles);
  await page.locator("#quantile-granularity").focus();
  await page.keyboard.press("Control+z");
  await expect(customQuantiles).toHaveValue(originalCustomQuantiles);
  await expect(page.locator("#quantile-granularity")).toHaveValue("custom");
  await page.locator("#quantile-granularity").focus();
  await page.keyboard.press("Control+z");
  await expect(page.locator("#quantile-granularity")).toHaveValue("quintiles");
});

test("non-CEO robustness omits unsupported source and automatic-weight alternatives", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/finance-director-salary-benchmark/");
  await page.getByRole("tab", { name: "Robustness" }).click();
  await expect(page.locator('#robustness-weighting-option input')).toBeDisabled();
  await expect(page.locator('#robustness-source-option input')).toBeDisabled();
  await expect(page.locator('#robustness-posting-option input')).toBeDisabled();
  await page.getByRole("button", { name: "Run check" }).click();
  await expect(page.locator("#robustness-status")).toContainText(/specifications produced usable results/);
  const rows = page.locator(".robustness-table tbody tr");
  await expect(rows).toHaveCount(17);
  await expect(rows.filter({ hasText: /^Core/ })).toHaveCount(12);
  await expect(rows.filter({ hasText: /^Pay measure/ })).toHaveCount(3);
  await expect(rows.filter({ hasText: /^Dollar basis/ })).toHaveCount(2);
  await expect(rows.filter({ hasText: /^Pay source|^Ad range/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a scenario change that browser storage refuses is reported as lasting only until the page closes", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", (dialog) => dialog.accept());
  await page.addInitScript(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (String(key).includes("scenarios")) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      return setItem.call(this, key, value);
    };
  });
  await page.goto("/ceo-salary-benchmark/?profile=RP");
  await page.getByRole("tab", { name: /Compare/ }).click();
  const status = page.locator("#scenario-status");
  const unsaved = "Browser storage is unavailable, so this change lasts only until this page closes.";

  await page.locator("#scenario-name").fill("Unsaved");
  await page.getByRole("button", { name: "Save current" }).click();
  await expect(status).toHaveText("Unsaved saved. " + unsaved);
  await expect(page.locator("#scenario-count")).toHaveText("1 / 4 saved");

  const name = page.locator(".scenario-name-input");
  await name.fill("Renamed");
  await name.press("Tab");
  await expect(status).toHaveText("Scenario renamed to Renamed. " + unsaved);

  await page.locator('input[name="distribution"][value="lognormal"]').check();
  await page.getByRole("tab", { name: /Compare/ }).click();
  await page.locator('[data-scenario-action="update"]').click();
  await expect(status).toHaveText("Renamed updated. " + unsaved);

  await page.locator('[data-scenario-action="remove"]').click();
  await expect(status).toHaveText("Renamed removed. " + unsaved);
  expect(errors).toEqual([]);
});
