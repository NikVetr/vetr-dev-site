import { fmt } from './figure.js';
import { cloud, histogram, intervals, attempts, rates, traces, modes, rotations } from './computing-figures.js';

/** @type {import('./lesson.js').Lesson[]} */
export const lessons = [
  {
    id: 'check-draw', title: 'Testing a joint draw',
    scenes: [
      { label: 'Shared draw', params: {}, note: 'A high value of A always comes with an equally large drop in B.' },
      { label: 'Separate draws', params: { mode: 'separate' }, note: 'Each axis keeps its original spread, but the sum now varies from point to point.' },
      { label: 'More variable B', params: { variance: 4 }, note: 'B now accounts for four fifths of the fixed total on average.' },
    ],
    brief: String.raw`
      <p>If $A+B=1$ is fixed, every upward move in $A$ requires an equal downward move in $B$. Draw one and calculate the other. The negative covariance makes the variance of the sum zero.</p>
      <p>Independent draws from the two correct marginal distributions break this identity. Check a combination such as the sum, as well as each component.</p>`,
    question: 'Can every marginal be right while every draw is wrong?',
    source: 'Paper 2 · Fig. 1, Fig. 2d–e, Notes 2.4 and 2.8, Table S3',
    intro: String.raw`Fix a single fitted contrast at $A+B=1$. Its two sources start out independent with $A\sim N(0,1)$ and $B\sim N(0,v)$. Each point below is one attempt to put the two contributions back together. We can test this step before fitting anything.`,
    tryIt: 'Switch from joint to independent recovery. Look at the spread along each axis, then at the sum.',
    gesture: p => p.mode === 'joint' ? 'Tap the plot to draw A and B independently.' : 'Tap the plot to restore the joint draw.',
    figure: cloud,
    sum(p, r) {
      const [a, b] = r.points[0];
      return [['First draw of A', a], ['First draw of B', b], ['First sum', a + b]];
    },
    caption(p, r) {
      return `Both methods give the same conditional means (${fmt(r.means[0])}, ${fmt(r.means[1])}) and each marginal has variance ${fmt(r.variance)}. ${p.mode === 'joint'
        ? 'Negative covariance cancels both variances. All 96 points lie on the line.'
        : 'Independent draws lose that cancellation. The sum has SD ' + fmt(r.sumSD) + ' even though the fit fixed it exactly.'}`;
    },
    body: String.raw`
      <h3>One random number is enough</h3>
      <p>Substitute $B=1-A$ into the log prior. Up to a constant, twice the negative log density becomes</p>
      $$\begin{aligned} &A^2+(1-A)^2/v\\ &=(1+1/v)(A-1/(1+v))^2+\text{const}.\end{aligned}$$
      <p>Set $s^2=v/(1+v)$. Draw $A=1/(1+v)+sZ$ with $Z$ standard Normal and take $B=1-A$. The same fluctuation enters the second term with opposite sign. Replacing it by another independent standard Normal gives perfectly plausible one-dimensional checks. The variance of the sum exposes the error.</p>
      $$\operatorname{Var}(A+B)=2s^2+2\operatorname{Cov}(A,B).$$
      <h3>How much disagreement should we expect?</h3>
      <p>At fixed coordinates and variances the <a href="#tensor">three-factor example</a> has an analytic Gaussian conditional covariance $C$. The authors generated 30,000 independent reconstructions and compared all 60 means and $60·61/2=1{,}830$ distinct covariance entries. Dividing deviations by their standard errors puts them on a common scale.</p>
      $$\mathrm{SE}(\bar X_i)=\sqrt{C_{ii}/n},$$
      $$
        \mathrm{SE}(\hat C_{ij})=\sqrt{\frac{C_{ii}C_{jj}+C_{ij}^2}{n-1}}.$$
      <p>For centered Gaussian variables, pair the four factors in $E[X_i^2 X_j^2]$ in all three ways. One pairing gives $C_{ii}C_{jj}$ and the other two each give $C_{ij}^2$. Subtracting the squared mean of $X_i X_j$ leaves one copy. Estimating the sample mean removes one independent direction across the $n$ draws, hence $n-1$ for the sample covariance.</p>
      <p>Allow a 1% chance of any false alarm. Splitting that budget across 1,890 two-sided checks gives a Bonferroni threshold of 4.55 standard errors, using a Normal approximation for the covariances. The largest observed discrepancies were 3.11 for means and 3.57 for covariances. Separately, averaging and subtracting margins reproduced the basis decomposition within $10^{-10}$ per cell.</p>
      <details><summary>Checking the sparse model before sampling</summary>
        <p>Changing scale introduces a <a href="../jacobian-adjustment/">Jacobian</a>. A useful unit test compares the two log densities at corresponding points including that term, then checks the directional derivative against $[f(x+hu)-f(x-hu)]/(2h)$ for a unit direction $u$. Across 105 comparisons covering three parameterizations, absolute log density discrepancies were below $3·10^{-11}$ and derivative discrepancies below $6.3·10^{-7}(1+|D|)$ for finite difference $D$.</p>
        <p>Equal densities can have very different geometries in the sampled variables. On 800 tables with the matched sparse prior, 76 direct population fits, 780 augmented fits and 784 constrained fits passed the expanded checks. Ten population retries timed out. Among 776 paired constrained fits, the median augmented to ordinary constrained rate ratio was 0.976 per chain-second. Extra independent coordinates alone explain little of the gap here.</p>
      </details>`,
    prediction: {
      options: ['No, the error is in their dependence', 'Yes, the marginal variances eventually separate'], correct: 0,
      hint: 'Look along each axis and then along the diagonal A + B.',
    },
    check: ['Could you detect the bug by simulating more marginal draws?', 'No. Each marginal is exactly correct under either construction. Test a cross-product or the sum within each draw.'],
  },
  {
    id: 'ranks', title: 'Calibration by ranks',
    scenes: [
      { label: 'Exact posterior', params: {}, note: 'Even an exact sampler gives an uneven histogram over just 200 experiments.' },
      { label: 'Prior only', params: { sampler: 'prior' }, note: 'Ranking the effect alone gives a plausible histogram even when the sampler ignores the measurement.' },
      { label: 'Rank likelihood', params: { sampler: 'prior', statistic: 'likelihood' }, note: 'High ranks reveal how much better the truth predicts its own measurement than the prior draws do.' },
      { label: 'Too narrow', params: { sampler: 'narrow' }, note: 'The truth often falls outside all 20 draws, piling up counts at both ends.' },
    ],
    brief: String.raw`
      <p>Simulate a truth and data from the model. Given those data, the truth and exact independent posterior draws are exchangeable. The truth should be equally likely to occupy each rank from $0$ to the number of draws.</p>
      <p>Even an algorithm that ignores the data can reproduce the prior ranks of a coefficient. Ranking the log likelihood asks whether each draw fits its <em>own</em> data as well as the simulated truth does.</p>`,
    question: 'Could a sampler ignore the data and still pass?',
    source: 'Paper 2 · Fig. 1, Note 2.5, Supplementary Figs. 10 and 14',
    intro: String.raw`In each of 200 new experiments, draw an effect $x\sim N(0,1)$ and a measurement $y\sim N(x,1/4)$. Count how many of 20 candidate draws fall below the truth. The resulting rank runs from 0 to 20. This is a small simulation-based calibration experiment.`,
    tryIt: 'Choose prior-only draws. Rank the effect first, then the log likelihood. Where does the truth land?',
    gesture: p => p.statistic === 'effect' ? 'Tap the histogram to rank the log likelihood.' : 'Tap the histogram to rank the effect.',
    figure: histogram,
    caption(p, r) {
      const interpretation = p.sampler === 'prior'
        ? (p.statistic === 'effect' ? 'The generating effect and the prior draws share a marginal distribution.' :
          'The generating effect tends to explain its own data better than independent prior draws. High ranks pile up.')
        : p.sampler === 'narrow' ? 'A distribution that is too narrow misrepresents the extremes.' : 'The bars fluctuate even for the exact posterior.';
      return `${interpretation} The largest gap between the cumulative rank fractions and a uniform reference is <strong>${fmt(r.distance, 3)}</strong>. Under independent uniform ranks, the probability of a gap this large or larger is ${r.probability < 0.001 ? r.probability.toExponential(2) : fmt(r.probability, 3)}.`;
    },
    body: String.raw`
      <h3>Condition on what the sampler knows</h3>
      <p>Once $y$ is given, the generating $x$ has the posterior distribution by Bayes’ rule. Here the precisions 1 and 4 add, so $x\mid y\sim N(0.8y,0.2)$. Place the truth among 20 independent draws from this same law. Exchangeability makes each of 21 positions equally probable. The argument still works after applying the same continuous, tie-free statistic to each value, with $y$ held fixed.</p>
      <p>There is a loophole. Ignore $y$ and draw from the prior. Averaged over new datasets, the generating $x$ is itself a prior draw, so the effect ranks still look uniform. Rank $\log p(y\mid x)=\text{const}-2(y-x)^2$ instead. The generating value and its measurement are related. Independent prior draws have lost that link.</p>
      <h3>Get the reference distribution right</h3>
      <p>Compare the empirical cumulative fraction through bin $b$ with $b/K$ for $K$ possible ranks, taking the largest absolute gap. The discrete grid matters. Given $j$ ranks already assigned to the first $b-1$ bins, the next count has law</p>
      $$N_b\mid j\sim\operatorname{Binomial}\left(200-j,\frac{1}{K-b+1}\right).$$
      <p>Start with probability one at $j=0$. At each bin distribute each surviving probability among the possible new counts. Collect paths the first time their gap reaches the observed one. The collected probability is the two-sided tail shown above. There is no further Monte Carlo simulation in that calculation.</p>
      <h3>Why thousands of checks need more resolution</h3>
      <p>The paper ranked truth among 100 draws, using 25 spaced draws from each of four chains with randomized offsets. Holm’s multiple-testing rule compares the smallest of $M$ p-values to $0.05/M$, the next to $0.05/(M-1)$ and continues until a test fails to reject. With 2,750 tests, even zero exceedances in 20,000 reference simulations gives $1/20{,}001$, too coarse for that first threshold.</p>
      <details><summary>What the three studies checked</summary>
        <p>For each of three priors, 200 two-factor tables of 1,000 counts checked Gaussian population effects, a Gaussian contrast model and a restricted regularized horseshoe. For the last, cap each local variance $h_i$ at a slab scale using $D_{ii}=c^2h_i/(c^2+h_i)$ with $c=1.5$. The conditional precision on the free coordinates is $U^\top D^{-1}U$ for zero-margin basis $U$. Independent Cholesky generation checks the fitted implementation. The smallest adjusted p-value among 240 tests was 0.432.</p>
        <p>Another 200 Gaussian-prior tables checked all 60 recovered coefficients, scales, fitted quantities, log likelihood and a product of sources of the same contrast. Across 641 tests the smallest adjusted p-value was 0.353 by simulation and 0.444 by recursion. Mean coverage of 95% population intervals was 94.63% for S2Z, 94.55% for POP and 94.62% for refreshed POP. The latter two share chains.</p>
        <p>Finally, 200 three-factor tables under the restricted generalized double Pareto prior tested 583 recovered population effects among 2,750 quantities. The smallest adjusted p-value was 0.618 by recursion. Approximate Gibbs generation, autocorrelated draws and limited power remain concerns. All seven diagnostic failures stayed in the analysis.</p>
        <p>Intervals covered 94.92% of constrained interactions. Pick the eight largest true magnitudes in each table and coverage fell to 61.1%. Pick eight by the estimated interval bounds and coverage was 94.6%. Only 553 of 1,600 cells overlapped. <a href="#coverage">Selection changes what coverage means.</a></p>
      </details>`,
    prediction: {
      options: ['They rule out all sampling errors', 'They can miss incorrect pairing of coefficients'], correct: 1,
      hint: 'Try ranking a joint quantity that depends on how the terms fit together.',
    },
    check: ['What can uniform ranks of individual coefficients miss?', 'A sampler could pair coefficients incorrectly. Include joint products, predictive quantities or the data log likelihood. Even correct-looking ranks have limited power with 200 datasets.'],
  },
  {
    id: 'agreement', title: 'Agreement and precision',
    scenes: [
      { label: 'Small errors', params: {}, note: 'The orange interval excludes zero yet fits inside the precision band.' },
      { label: 'More uncertainty', params: { recovered: 0.035 }, note: 'The interval now includes zero and stays entirely inside the band.' },
      { label: 'Low precision', params: { recovered: 0.09 }, note: 'The same difference looks compatible with zero, but its upper limit exceeds the tolerance.' },
    ],
    brief: String.raw`
      <p>For two independent runs, the standard error of their difference is $\sqrt{e_1^2+e_2^2}$, where the $e_i$ are Monte Carlo standard errors. The interval shows how much of the observed gap could be simulation noise.</p>
      <p>Containing zero and fitting inside the tolerance answer different questions. A very precise interval can miss zero yet rule out any important discrepancy. A very wide interval can include zero and settle little.</p>`,
    question: 'How small a difference could two fits detect?',
    source: 'Paper 2 · Fig. 1e, Extended Data Fig. 1, Notes 2.6–2.8, Table S2',
    intro: 'Hold the observations fixed. Compare the same posterior quantile estimated by two independent fits, S2Z and POP. The difference is measured in pooled posterior SDs. Each estimate also has a Monte Carlo standard error (MCSE) from using a finite number of correlated draws.',
    tryIt: 'Keep the difference fixed and increase just one MCSE. Watch the interval cross zero and then escape the blue band.',
    gesture: 'Drag the orange dot to change the quantile difference.',
    figure: intervals,
    caption(p, r) {
      return `Gray spans show ±1.96 MCSE for each estimate. The orange interval for S2Z minus POP is <strong>[${fmt(r.low, 3)}, ${fmt(r.high, 3)}]</strong>. It ${r.inside ? 'includes' : 'excludes'} zero (z = ${fmt(r.z)}) and ${r.precise ? 'fits inside' : 'extends outside'} the ±0.15 tolerance.`;
    },
    body: String.raw`
      <h3>Two uncertainties, two questions</h3>
      <p>Posterior spread describes uncertainty in a parameter. Monte Carlo error describes uncertainty in our numerical estimate of a posterior summary. Running longer can reduce the latter while leaving the former unchanged. Autocorrelation makes iteration order important for estimating each MCSE.</p>
      <p>Let $\Delta=\hat Q_p^S-\hat Q_p^P$. Independent simulations give zero covariance between estimates, so the variances add even though we subtract.</p>
      $$s=\sqrt{s_S^2+s_P^2},\qquad Z=\Delta/s.$$
      <p>If the estimators agree in expectation and the Normal approximation works, roughly 95% of these standardized differences should lie between −1.96 and 1.96. The paper repeated each pair 100 times for eight model and dataset combinations, cycling through the 5th, 50th and 95th percentiles and preassigning coefficients. This included Gaussian regression, Poisson, binomial, negative binomial and four multinomial fits. Of 800 differences, 757 were inside. Of the 90 pairs with divergences, 84 were inside too. Agreement on one quantile cannot clear a sampler warning.</p>
      <h3>Require enough precision to notice a problem</h3>
      <p>Inflating $s$ makes $|Z|$ smaller. A separate precision check asks whether even the larger absolute endpoint is small.</p>
      $$|\Delta|+1.96s\leq\epsilon.$$
      <p>The display uses $\epsilon=0.15$ pooled posterior SD for quantiles. The reference study also required 0.10 for means and SDs and 0.15 standardized units for products, alongside a simultaneous 1% Bonferroni discrepancy check. All 5,777 Gaussian-prior comparisons passed. The pointwise interval in the diagram illustrates the precision calculation.</p>
      <details><summary>How to compare heavy tails without a variance</summary>
        <p>Use quantiles, scale their differences by the mean of the two empirical interquartile ranges, and compare bounded moments and cross-products after transforming standardized values by $2\arctan(x)/\pi$. Reference quantiles for an unobserved intercept can also be checked by evaluating empirical probabilities there.</p>
        <p>For a term of $n$ entries with one Student mixture variance, removing its unobserved mean leaves $n-1$ Gaussian dimensions. Its density contributes $v^{-(n-1)/2}\exp(-\|c\|^2/(2v))$ for centered values $c$. Multiply by the inverse-gamma prior with shape $\nu/2$ and scale $\nu m\sigma^2/2$, where $m$ adjusts the multiplier’s median to one. The updated shape and scale are</p>
        $$\frac{\nu+n-1}{2},\qquad\frac{\nu m\sigma^2+\|c\|^2}{2}.$$
        <p>For a sum of variances, condition on all but the largest-weight summand, evaluate its conditional CDF, average over iterations and invert. For the constant term the authors integrated the intercept variance over its prior and averaged 16 conditional draws of the others per iteration. Subtract opposite endpoints of the two 97.5% intervals to bound the difference with at least 95% joint coverage under valid marginal intervals.</p>
        <p>At 64,000 draws per chain the Cauchy comparison missed 24 precision checks. A fresh experiment at 128,000 missed none with integration and four using raw quantiles alone. Integration can reduce noise in a summary while leaving poor exploration untouched.</p>
      </details>
      <p>Even successful fits need available summaries. In a separate comparison of 800 continuous tables, only 665 pairs had both sets of interaction means and variances. A curve ending early there represents missing comparisons.</p>`,
    prediction: {
      options: ['Yes, matching decimals establish equivalence', 'No, I need the scale and Monte Carlo uncertainty'], correct: 1,
      hint: 'Keep the gap fixed and vary the two Monte Carlo errors.',
    },
    check: ['Two estimates agree to five decimal places. Is that enough?', 'You need the scale of the quantity, the precision of each estimate and evidence that both samplers explored the target. A shared implementation error could also make them agree.'],
  },
  {
    id: 'retries', title: 'Choosing a passing fit',
    scenes: [
      { label: 'Passing run', params: {}, note: 'Only seven seconds count toward the POP rate even though the first attempt took another three.' },
      { label: 'Include retries', params: { clock: 'cumulative' }, note: 'Charging POP for the failed attempt increases the ratio without changing either winner.' },
      { label: 'Full checks', params: { checks: 'full', clock: 'cumulative' }, note: 'Both centered fits now need another attempt, so partial centering wins on each side.' },
      { label: 'Entire search', params: { checks: 'full', clock: 'all' }, note: 'Both partial fits still win, but their rates now include every centered attempt.' },
    ],
    brief: String.raw`
      <p>Compare fits only after checking their draws. A fast failed attempt still costs time. Changing what you check or which attempts you charge can change the winner.</p>
      <p>The rate is effective draws divided by cost. Taking the minimum over parameters asks which quantity limits precision. Expanding the list can lower that minimum, even with identical draws. A rate ratio above $1$ here favors S2Z.</p>`,
    question: 'Which fit would you keep, and what did it cost?',
    source: 'Paper 2 · Online Methods, Note 3.1 and 3.3, Tables S4–S5, Supplementary Figs. 1–4, 6 and 16–17',
    intro: 'A fit can finish quickly and produce poor draws. Here are four illustrative runs of one model. POP and S2Z each offer two scaling choices. A failed run costs time, a passing run provides draws, and the fastest route to a pass can involve both.',
    tryIt: 'Charge for earlier attempts. Now require full checks. Which scaling choice wins each time?',
    gesture: 'Tap a run to charge the smallest set of attempts that includes it.',
    figure: attempts,
    caption(p, r) {
      const [s, pop] = r.winners;
      return `S2Z chooses ${s.choice.toLowerCase()} and charges ${s.seconds} seconds. POP chooses ${pop.choice.toLowerCase()} and charges ${pop.seconds}. The S2Z/POP rate ratio is <strong>${fmt(r.ratio)}</strong>. ${r.ratio > 1 ? 'S2Z leads' : r.ratio === 1 ? 'The two tie' : 'POP leads'} on this measure. Selection always uses time through the first pass.`;
    },
    body: String.raw`
      <h3>Separate the search from the yield</h3>
      <p>For each centering, add the chain times, including warmup, through its first passing attempt. Pick the least costly such centering on each side. The paper usually computes rates using only the attempt that produced the retained draws. This avoids picking a fit because its measured effective sample size happened to fluctuate upward. It also leaves a real search cost outside the rate.</p>
      <details><summary>Inspect the effective sample sizes behind the example</summary>
      <p>In this example the three common bulk effective sample sizes are 1,600, 1,100 and 800 for centered S2Z, and 2,800, 2,000 and 1,400 for partial S2Z. POP gives 820, 2,200 and 1,600 when centered, or 1,800, 1,700 and 1,500 when partial. The minimum over additional sampling coordinates is 940, 1,200, 670 or 500, respectively. We hold those values fixed across retries to isolate the accounting.</p></details>
      <h3>What counts as a pass?</h3>
      <p><a href="../samplers/">Hamiltonian Monte Carlo (HMC)</a> gives the parameters a random momentum and follows a trajectory through the posterior. A leapfrog step alternates updates to momentum and position. A No-U-Turn sampler builds a trajectory in both directions and stops expanding it when it begins to double back. A narrow ridge can force many small steps on each draw.</p>
      <p>The timing experiments generally used four No-U-Turn chains, 1,000 warmup and 1,000 retained draws each. A divergence indicates numerical trouble along a Hamiltonian trajectory. The trials required none. Each chain also needed an energy Bayesian fraction of missing information of at least 0.3. Small values indicate that successive energy changes are small compared with the energy distribution the chain needs to explore.</p>
      <p>Rank-normalized $\widehat R$ compares within-chain and between-chain variation. The cutoff was 1.01. Both bulk and tail ESS had to reach 400 across chains per checked scalar. ESS translates Monte Carlo precision to the number of independent draws giving similar precision. Bulk ESS uses ranks, while tail ESS focuses on extreme quantiles. Reaching maximum tree depth was a warning in the reported timing comparisons. A pass is evidence against particular failures, never proof of convergence.</p>
      <p>Here a basic failure represents a failed sampling diagnostic. A basic-only pass fails on an added effect. In the four-factor experiment the full checks extended sampled coordinates, scales and cell predictors to contrast coordinates, identified effects and population coefficients. Two of 348 pairs needed replacements. In a separate comparison, a single partially centered S2Z attempt beat the highest observed passing POP rate on all 335 four-factor pairs, excluding search costs. The data collection rules had already limited which retries were available.</p>
      <details><summary>Retries, timeouts and unit costs</summary>
        <p>For factorial models, fresh attempts raised the target acceptance and depth from (0.80, 10) to (0.95, 10) and then (0.99, 12). A slower step can avoid a divergence at the cost of more leapfrog steps. During collection, depth hits could trigger retries. A choice already dominated in time and estimated work could be stopped, with exceptions for prespecified comparisons. Non-Gaussian designs also used pilot-based time limits. Timeouts count against success and give no rate.</p>
        <p>Chain-seconds sum work across chains including warmup. They differ from elapsed time when chains run concurrently. Retained leapfrogs count integrator steps after warmup and omit the time per step. Compilation, offline recovery and diagnostics need separate accounting.</p>
      </details>
      <h3>Which estimate do we care about?</h3>
      <p>Divide each ESS by its cost to obtain a rate $r_j$. The minimum can be set by a nuisance coordinate unique to a method. Restrict both minima to common outputs to compare the same reporting task. For typical performance compare medians. Only a median of <em>paired ratios</em> matches the very same coefficient in each division.</p>
      $$\frac{\operatorname{med}_j r_{Sj}}{\operatorname{med}_j r_{Pj}}
        \quad\text{versus}\quad \operatorname{med}_j\frac{r_{Sj}}{r_{Pj}}.$$
      <p>Across datasets, average log ratios and exponentiate. Gains of 2 and ½ cancel. This gives each dataset one vote. Pooling every scalar would give extra weight to models with more coefficients.</p>
      <details><summary>Why shared seeds change the error bar</summary>
        <p>Repeated use of the same simulated innovations across designs induces dependence. For $n$ paired log ratios $x_i$, add their centered values within each of $B$ independent seed blocks to get $d_b=\sum_{i\in b}(x_i-\bar x)$. Estimate the uncertainty of the sum from these block totals, apply the sample variance correction and divide by $n$ for the mean.</p>
        $$\widehat{\mathrm{SE}}(\bar x)=\frac1n\sqrt{\frac{B}{B-1}\sum_b d_b^2}.$$
        <p>Use a $t$ critical value with $B-1$ degrees of freedom, then exponentiate both endpoints. This interval measures uncertainty about the average across simulated datasets. It does not give the spread for an individual future fit.</p>
      </details>`,
    prediction: {
      options: ['One method can take cheaper steps', 'A higher step count always implies higher efficiency'], correct: 0,
      hint: 'What happens when the same number of steps takes half as long?',
    },
    check: ['Why can a lower ESS per leapfrog still mean a higher ESS per second?', 'A leapfrog can be cheaper in one parameterization. Time also includes costs such as warmup and generating quantities, which retained leapfrog counts omit.'],
  },
  {
    id: 'benchmarks', title: 'Reading the experiments',
    scenes: [
      { label: 'Multilevel', params: {}, note: 'Compare the five choices with the partial-only row to see how the available centerings affect the ratio.' },
      { label: 'Factorial', params: { design: 'tables' }, note: 'The largest gain comes from the four-factor comparison, where 52 tables lack a passing pair.' },
      { label: 'Multinomial', params: { design: 'counts' }, note: 'Adding the hybrids narrows the advantage of S2Z and raises the number of passing pairs.' },
      { label: 'Surveys', params: { design: 'applications' }, note: 'In the six-factor survey S2Z passed in every block. Can you calculate a speed ratio when POP never passed?' },
    ],
    brief: String.raw`
      <p>Read the point and the pass count together. Each point averages paired rate ratios on a log scale. A ratio of $2$ means twice the effective draws per unit of work for the slowest checked quantity, on that comparison.</p>
      <p>The average can hide a reversal. For the slowest quantity, the population parameterization (POP) led in seven of the 70 regression settings.</p>
      <p>A method can look fast on the subset where it passes. Check which fits qualified, what each side was allowed to try and whether the cost includes every attempt. Try <a href="#retries">charging for retries</a> on one example.</p>`,
    question: 'When does removing redundant directions pay off?',
    source: 'Paper 2 · Figs. 3–4 and 6, Notes 2.8, 3.1–3.4 and 5.3–5.5, Tables S4–S5, Supplementary Figs. 7, 11–12 and 16–21',
    intro: 'Which fit gave more information for the work spent? Effective sample size (ESS) estimates how many independent draws would give similar precision. The chart compares the slowest checked quantity on each side. Values above one favor S2Z.',
    tryIt: 'Compare factorial models with multinomial tables. Switch from time to leapfrog steps to remove differences in the cost of a step.',
    figure: rates,
    gesture: p => p.unit === 'time' ? 'Tap a row to compare per leapfrog instead.' : 'Tap a row to compare per second instead.',
    caption(p, r, brief) {
      if (brief && p.design === 'slopes') return 'The first row uses the full study. The other rows use a subset. For all seven choices, the ratios use <strong>1,188 of the 1,388 passing pairs</strong> timed together.';
      return {
        slopes: 'The first row uses 7,000 datasets. The other comparisons use a 1,400-dataset subset. For all seven choices, 1,388 pairs passed and the plotted ratios use the <strong>1,188 pairs timed in the same job</strong>.',
        tables: 'The first two rows hold selected fits fixed across orders 2–4. ¹ The last row restricts to <strong>four factors</strong> and selects again under full checks. Several aspects of the design change with order.',
        counts: 'Allowing hybrids expands the POP search. ² The final row is a separate sparse study comparing <strong>different priors</strong> with extra POP retries. Its ratio cannot isolate the effect of changing coordinates.',
        applications: 'Each comparison holds the prior fixed. Both methods had to pass on the same split or seed. In the Cooperative Election Study (CES), only S2Z passed in all five blocks. This establishes feasibility for S2Z but leaves <strong>no estimate of the paired rate ratio</strong>.',
      }[/** @type {'slopes' | 'tables' | 'counts' | 'applications'} */ (p.design)];
    },
    body: String.raw`
      <h3>Read a row from left to right</h3>
      <p>Compare fits on the same datasets. Each plotted point is a geometric mean of S2Z divided by POP minimum bulk ESS rates. The horizontal scale doubles at each step. Check how many pairs passed before interpreting the rate. The <a href="#retries">fit selection experiment</a> lets you change the diagnostics and the cost charged for retries.</p>
      <details><summary>Why is the six-factor survey missing a dot?</summary>
      <p>The Cooperative Election Study cross-classifies 59,446 respondents by party, education, race, age, income and gender. Multiplying the numbers of levels gives $3\cdot4\cdot4\cdot4\cdot5\cdot2=1{,}920$ cells, including 91 empty ones. The model puts <a href="#sparse-cells">sparse priors</a> on the 16 terms involving party and at least three other factors.</p>
      <p>For each of five seeds the authors tried three centerings on each side. S2Z qualified every time with either non-centered or partially centered coefficients. All 15 matched population fits reached six chain-hours without qualifying. A timeout tells us how long the attempt ran. It does not tell us what its effective sample size per second would have been at a pass.</p>
      <p>One population fit with <a href="#independent-cells">independent cell priors</a> did qualify in the fourth block. The other 14 of 15 searches with this alternative prior ran out of time at six chain-hours. Using it to fill the empty row would change the model. In contrast, the paired ratios for <a href="#shed">household finances</a> and <a href="#nhanes">blood pressure</a> hold each model fixed.</p></details>
      <h3>Which regression fits enter each race?</h3>
      <p>For the minimum rate, POP led in seven of the 70 combinations of regression design and effect distribution. S2Z led in all 70 when each fit was summarized by the median over matched population coefficients and scales. The choice of summary can change the conclusion.</p>
      <p><strong>Two choices each</strong> lets POP and S2Z each try centered and non-centered coefficients. <strong>Five choices</strong> adds one POP version that absorbs the overall intercept and slopes into the first factor’s group coefficients. <strong>Partial only</strong> uses partial centering on each side. <strong>All seven</strong> combines the five choices with both partial fits. The number of options can change which method wins even when the statistical model stays fixed.</p>
      <h3>What changes between experiments?</h3>
      <p>In the multilevel study a group can change both the baseline and a slope. For predictor $\ell$ and factor $k$, observation $i$ uses level $g_{ik}$. Set $x_{i0}=1$ for the intercept. Conditional on the effects, the Gaussian response has mean</p>
      $$\eta_i=\sum_{\ell=0}^L x_{i\ell}\left(\beta_\ell+\sum_k u_{k,g_{ik},\ell}\right).$$
      <details><summary>Which regressions did the authors simulate?</summary>
      <p>The reference design had 500 observations, three factors with six groups each and three slopes. The authors varied one feature at a time, including assignment dependence and effect size. Fourteen designs crossed with five effect distributions and 100 replicates give 7,000 datasets. Among 1,832 paired fits favoring POP by the overall minimum per second, 1,636 favored S2Z by the median of matched population ratios.</p></details>
      <details><summary>Two ways for coefficients to be related</summary>
        <p>At fixed base scale $s$, draw each deviation from $N(0,vs^2)$. A fixed multiplier of one gives Normal effects, an exponential of rate ½ gives Laplace, and inverse-gamma with equal shape and scale 1 or ½ gives Student $t_2$ or Cauchy. A Lomax multiplier with survival $(1+v)^{-2}$ gives a normal–exponential–gamma mixture. Each factor shares one intercept multiplier. For a slope, one multiplier spans factors. This shares uncertainty about spread even if conditional covariances are zero.</p>
        <p>Assigning groups using correlated latent scores also leaves the conditional coefficient covariance unchanged. In a separate experiment group intercepts and slopes had covariance $D_kR_kD_k$, with diagonal SDs and an LKJ(2) prior favoring correlations away from the extremes. Per-second gains were 1.34 and 1.35 at true correlations zero and 0.8. In a smaller single-slope pilot, centered S2Z was fastest among S2Z options on all ten large datasets and only two of nine small passing pairs.</p>
      </details>
      <h3>Why the four-factor result is so large</h3>
      <p>Every subset of factors contributes an independent Gaussian term to the predictor. At order $p$ a cell includes an intercept of variance 1 and $2^p-1$ other terms of variance ¼ in the simulation. With sizes $G_j$, the full population model has $\prod_j(1+G_j)$ coefficients because each axis is either absent or specifies one level. There are only $\prod_j G_j$ cell predictors.</p>
      <p>The grids $12^2$, $6^3$ and $3^4$ use 192 observations per cell. At four factors 256 coefficients feed 81 predictors. Redundancy rises from about 15% to 68%, while shape, total sample size and predictor variance also change. The experiment cannot ascribe the gain to interaction order alone.</p>
      <details><summary>Could one slow parameter explain the difference?</summary>
      <p>Now score the same 256 population coefficients on both sides of the four-factor comparison. Across response families S2Z improved the minimum rate by factors of 23 to 104 and the median by 13 to 53. The result changes on $12\times12$ Gaussian tables. Comparing cell predictors and scales, S2Z led at the minimum and POP at the median.</p>
      <p>Figure 3c asks what finished within six chain-seconds. All 100 four-factor Gaussian tables passed with S2Z, 99 with centered effects alone. No POP fit passed that quickly. In the wider non-Gaussian study, median time to a passing fit favored S2Z in 43 of 48 designs.</p></details>
      <details><summary>How did the likelihood affect the result?</summary>
      <p>The same predictor enters Gaussian means directly, Bernoulli probabilities through the inverse logit and Poisson or negative binomial means through exponentiation. Negative binomial variance is $\mu+\mu^2/\phi$. The simulations used $\phi=4$ and Gaussian residual SD 1. Among four-factor paired passes the per-second gain ranged from 21.6 for Poisson to 199.6 for Gaussian data. The missing 52 POP passes remain part of the result.</p></details>
      <details><summary>What was included in those timings?</summary>
        <p>S2Z offered centered, non-centered and partial scaling plus a mixed version whitening the highest order. POP also had three hierarchical choices that absorb lower-order predictors into higher orders or standardize one set. Choosing the fastest cumulative pass excludes the time spent trying other choices. The main timing used M4 machines and the original checks. In a paired replay on 347 tables the per-second ratio changed from 68.35 to 64.05 when reconstruction was charged. The median cost to draw 256 population effects at every iteration was 0.134 seconds per S2Z fit. Computing the expanded summaries took a median 5.31 seconds.</p>
        <p>In a separate rerun both Stan programs wrote population effects. All 348 selected POP fits and 336 S2Z fits passed. Of the other twelve S2Z fits, seven missed the $\widehat R$ threshold, four had low tail ESS and one had divergences. Across the 336 passing pairs, ratios were 66.00 per chain-second and 47.52 per leapfrog. Machines, trajectories and eligible pairs changed, so this rerun cannot isolate the cost of producing those effects.</p>
        <p>Table S5 treats reaching the tree depth limit as a warning about work. Neither method reached it in the two-factor comparison. On four-factor tables 110 of 348 paired POP fits reached it. S2Z hit it just twice, on two Poisson tables. A warning here can coexist with passing diagnostics.</p>
      </details>
      <h3>Take out just the common logit shift</h3>
      <p>In the multinomial experiment a hybrid retains lower-order population coefficients while integrating the <a href="#softmax-shift">common shift</a> out of the logits. The first 19 settings drew new effects for each table with half-Normal scale priors in the fit. The other seven fixed probabilities within setting and fitted lognormal scales. The number of counts, shape, effect sizes and sparsity varied.</p>
      <details><summary>Do more observations solve the sampling problem?</summary>
        <p>Extended Data Fig. 4a increased the total count by factors of ten from 500 to 5,000,000. It used 100 tables at each size for each of two shapes, $4\times5$ and $2\times2\times6$. The work totals included unsuccessful fits. Hierarchically centered POP in original units with the common shift integrated out passed on 399 of 1,000 tables. Both centering and the treatment of the shift change in this comparison.</p>
      </details>
      <details><summary>What changes when we charge for the search?</summary>
      <p>On the same 2,559 direct pairs, allowing three hybrids reduced the per-second ratio from 7.70 to 2.99. Charging every attempted centering instead gave 6.45 and 8.46. On a shared 2,437-table subset fixed partial centering gave 8.63, direct POP 7.83 and the expanded choice 3.06. Holding the tables fixed can even reveal a reversal. On the same 91 four-by-six tables the centered ratio was 9.20 and the non-centered ratio was 0.58.</p></details>
      <p>Local scales can reverse the result even with matched priors. On 424 other tables the population cells had independent Gaussian priors given regularized horseshoe scales. Unequal variances coupled the contrasts, requiring a 19 by 19 covariance factorization per S2Z gradient. After retries the ratio was 0.296 per leapfrog across 413 pairs for 23 available outputs. The archived set excluded local scales, and only 112 pairs ran on the same machine. This is distinct from the <a href="#independent-cells">different-prior comparison</a> in the figure.</p>`,
    prediction: {
      options: ['Yes, the ratio is a guaranteed speedup', 'No, it summarizes the pairs that passed'], correct: 1,
      hint: 'Check how many runs qualified and which choices were timed.',
    },
    check: ['In the Factorial view, can 74 times the minimum ESS rate be read as a 74-fold saving on the next dataset?', 'No. It is a geometric mean among the 348 four-factor pairs that passed, under a specific centering search, hardware and set of outputs. It omits some costs and hides variation across datasets.'],
  },
  {
    id: 'refresh', title: 'Refreshing population effects',
    scenes: [
      { label: 'Mixed variation', params: {}, note: 'Fresh draws look noisier than their conditional means, but the slow movement survives.' },
      { label: 'Hidden persistence', params: { rho: 0.99, share: 0.05 }, note: 'With just 5% of the variance in a persistent mean, long-run variance reaches 10.9 times the independent value.' },
      { label: 'All fresh noise', params: { rho: 0.99, share: 0 }, note: 'A constant conditional mean leaves the refreshed series independent across iterations.' },
    ],
    brief: String.raw`
      <p>Write a population effect as a conditional mean plus a random residual. A fresh residual at each step removes dependence from that piece while the retained coordinates follow the original chain.</p>
      <p>If the slow mean carries fraction $f$ of the variance and has lag-one correlation $\rho$, the refreshed effect has correlation $f\rho$. The retained scales still move just as slowly as before.</p>`,
    question: 'Can a smoother-looking diagnostic hide a slow chain?',
    source: 'Paper 2 · Fig. 4c, Note 3.5, Table S6, Supplementary Figs. 5 and 20',
    intro: 'Suppose we already have population draws. At each iteration keep the fitted contrasts and scales, then draw the population effects again conditional on them. This refresh can change the autocorrelation of a coefficient without changing a single retained scale.',
    tryIt: 'Raise persistence to 0.99. Reduce the share of variance in the conditional mean. Follow the slow movement underneath the new noise.',
    gesture: 'Drag the divider to change how much variance comes from the conditional mean.',
    figure: traces,
    caption(p, r) {
      return `The refreshed series has variance 1 and theoretical lag-one correlation <strong>${fmt(r.lagOne, 3)}</strong>. Long-run variance of its sample mean is ${fmt(r.inflation)} times the independent-draw value. ${p.share === 0 ? 'The conditional mean is constant here.' : 'Averaging the conditional means removes the fresh noise.'}`;
    },
    body: String.raw`
      <h3>Follow the part that survives</h3>
      <p>Let $R_t$ contain the retained state. First sweep a POP draw into the fitted coordinates. Redraw every source jointly, including the common logit shift for multinomial models. Recompute sampling coordinates and all quantities derived from them. If $R_t$ already has its target marginal, multiplying that marginal by the correct conditional restores the posterior. A missing region of the retained state stays missing.</p>
      <p>Write the new coefficient as $u_t=m(R_t)+e_t$, where $m$ is its conditional expectation. Given the whole retained path, the fresh errors have zero expectation and are independent over time. Expand the covariance for $k>0$. Terms involving errors vanish, leaving</p>
      $$\operatorname{Cov}(u_t,u_{t+k})=\operatorname{Cov}(m_t,m_{t+k}).$$
      $$\operatorname{Var}(u_t)=\operatorname{Var}(m_t)+E[e_t^2].$$
      <p>The numerator of a lag correlation retains the slow movement. Its denominator also includes the conditional variation. In the example the retained state is a stationary Gaussian autoregression with persistence $\rho$. If the mean carries fraction $f$ of the unit variance, refreshed correlations are $f\rho^k$. Sum both sides of the autocorrelation sequence to obtain</p>
      $$1+2\sum_{k\ge1}f\rho^k=1+\frac{2f\rho}{1-\rho}.$$
      <p>This is an ordinary moment calculation for estimating the mean. The paper’s bulk ESS uses ranks. Averaging $m_t$ directly is Rao–Blackwellization and saves the added simulation variance for that estimate. Reporting those means as full posterior draws would discard $E[e_t^2]$.</p>
      <h3>Refresh the same fit or choose again?</h3>
      <p>All five POP choices were refreshed on 58 multinomial tables. On the 20 half-Normal scale tables the S2Z/POP rate ratio went from 2.96 to 2.13 after redrawing the selected fit, then to 0.99 after selecting again. The 95% interval of 0.80 to 1.23 spans equal efficiency. Under lognormal scales the reselected ratios were 5.48 and 6.56 on the two grids. The selected POP choice changed on 49 of 58 tables. Charging for the extra draws on both sides changed the three reselected ratios to 0.99, 5.49 and 6.57.</p>
      <p>A divergence or poor energy diagnostic still disqualified a fit. A failure confined to a replaced coordinate could go away. On two-factor Gaussian tables refresh improved the overall minimum in 14 of 36 fits. In the four-factor comparison, refresh raised the minimum over population coefficients for 192 of 348 POP fits. A retained scale limited every one, so the overall minimum never improved within a fit. Reselecting changed just one four-factor POP choice. In the multilevel study only 35 of 1,188 fits had all refreshed coordinates available. Their S2Z/POP ratio after refresh was 3.63 per second. For fixed pairs, checking more POP coordinates could only lower its minimum, so the reported 2.63 per-second ratio across all 1,188 pairs is a lower bound.</p>`,
    prediction: {
      options: ['No, every retained scale draw stays the same', 'Yes, fresh residuals make the whole chain independent'], correct: 0,
      hint: 'Trace what the refresh actually redraws.',
    },
    check: ['Can refreshing rescue a minimum ESS of 300 set by a retained scale?', 'No. The scale sequence is identical after refresh. Every minimum including it is still at most 300.'],
  },
  {
    id: 'metric', title: 'The HMC metric',
    scenes: [
      { label: 'Partial match', params: {}, note: 'The sum oscillates faster than the difference, even with some correlation in the mass matrix.' },
      { label: 'Diagonal', params: { n: 192, fraction: 0 }, note: 'With 192 replicates the sum oscillates nearly twenty times as fast as the difference.' },
      { label: 'Exact match', params: { n: 192, fraction: 1 }, note: 'At the same replication both directions now follow the dashed reference.' },
    ],
    brief: String.raw`
      <p>In coordinates aligned with the sum and difference, the posterior precisions are $1+2n$ and $1$. A unit mass makes the well-measured sum oscillate much faster. That forces small integration steps in both directions.</p>
      <p>A mass matrix matching the precision equalizes these frequencies. Here one matrix works everywhere. Estimating scales can change the local shape as a sampler moves, and dense matrix operations also take time.</p>`,
    question: 'Could the sampler learn the ridge for itself?',
    source: 'Paper 2 · Fig. 4b, Note 3.6, Table S4',
    intro: String.raw`Give $a$ and $b$ independent standard Normal priors. Each of $n$ measurements of their sum has unit noise variance. The sum gets tightly pinned down while the difference stays free. Hamiltonian Monte Carlo (HMC) must move along both directions with one integration step size.`,
    tryIt: 'Raise the number of measurements. Set the off-diagonal fraction to 0 and then to 1. Watch the two oscillations.',
    gesture: p => p.fraction === 1 ? 'Tap the exact metric key to return to a diagonal matrix.' : 'Tap the exact metric key to match the two frequencies.',
    figure: modes,
    caption(p, r) {
      return `The correlation of the coefficients is ${fmt(r.correlation, 3)}. The sum oscillates <strong>${fmt(r.frequencyRatio)} times</strong> as fast as the difference. The colored curves show exact continuous motion from unit displacement at rest. The dashed curves show perfect matching.`;
    },
    body: String.raw`
      <h3>Two clocks in the same trajectory</h3>
      <p>Work relative to the posterior mean. Write the Gaussian potential as $U(x)=x^\top P x/2$ and the kinetic energy as $p^\top M^{-1}p/2$. Hamilton’s equations give $\dot x=M^{-1}p$ and $\dot p=-Px$, hence</p>
      $$\ddot x=-M^{-1}Px.$$
      <p>Each eigenvalue of $M^{-1}P$ is a squared angular frequency. Following a fast oscillation accurately requires small steps. Traversing a slow one requires a long trajectory. The two demands together can consume many <a href="../samplers/">leapfrog steps</a>.</p>
      <p>Each measurement adds the outer product of $(1,1)$ to the prior precision. For this demonstration keep fraction $f$ of the off-diagonal in the mass matrix.</p>
      $$P=\begin{pmatrix}1+n&n\\ n&1+n\end{pmatrix},$$
      $$
        M=\begin{pmatrix}1+n&fn\\ fn&1+n\end{pmatrix}.$$
      <p>Apply both matrices to $(1,1)$ and $(1,-1)$. Divide the corresponding eigenvalues. The sum and difference have squared frequencies</p>
      $$\frac{1+2n}{1+n+fn},\qquad\frac{1}{1+n-fn}.$$
      <p>At $f=1$ both equal one. For design $X$, known prior covariance $D$ and error variance $1/n$, the exact inverse metric is $(D^{-1}+nX^\top X)^{-1}$. It whitens this Gaussian target. The slider interpolates analytically. Actual dense adaptation estimates a whole matrix from warmup draws.</p>
      <h3>Matching the metric has a cost</h3>
      <p>With known scales a single matrix can describe the whole Gaussian target. With unknown scales the best local matrix changes as the chain moves. A dense matrix also needs quadratic storage and work per multiplication. That can buy shorter trajectories and still cost more time.</p>
      <details><summary>Compare the diagonal, dense and exact metrics in the paper</summary>
      <p>The paper varied replication and grid size in 12 Gaussian tables, comparing the grand mean and one cell difference with reference moments. With known scales, median POP/S2Z cumulative leapfrogs fell from 11.75 with diagonal adaptation to 1.19 with dense adaptation and 1.001 with the exact metric. Additional checks on individual effects raised the first number to 17.47 through retries.</p>
      <p>When estimating scales, dense adaptation reduced the analogous ratio from 17.57 to 1.92. Across 2,190 other tables with both S2Z metrics passing, diagonal S2Z delivered 0.78 times the minimum ESS per leapfrog of dense S2Z but 3.91 times as much per second. Choice of clock matters even within one parameterization.</p>
      <p>Across 2,200 Gaussian and Poisson tables, diagonal partially centered S2Z passed on every table, dense POP with two centering options on 1,452. The paired S2Z/POP ratios were 32.87 per second and 8.59 per retained leapfrog. Those figures combine the effects of coordinates, scaling options, and metric.</p></details>`,
    prediction: {
      options: ['A dense metric always removes the advantage', 'The example has a fixed shape that can be matched everywhere'], correct: 1,
      hint: 'Ask whether one matrix can describe a posterior whose scale changes from draw to draw.',
    },
    check: ['Why can perfect matching here coexist with a large S2Z advantage elsewhere?', 'The example has one known, constant precision. Learning a large covariance takes work and a single metric may poorly describe regions with different scales.'],
  },
  {
    id: 'integrate', title: 'Integrating Gaussian effects',
    scenes: [
      { label: 'Balanced cells', params: {}, note: 'Equal cell sizes align the rotated ellipse with the axes, making sum and difference independent.' },
      { label: 'Sparse first cell', params: { n: 1, m: 40 }, note: 'The noisier first cell contributes with the same sign to both coordinates, tilting the ellipse upward.' },
      { label: 'Sparse second cell', params: { n: 40, m: 1 }, note: 'Swapping the counts reverses the tilt because cell two enters the difference with a minus sign.' },
    ],
    brief: String.raw`
      <p>The shared row effect points along the sum. In the difference it cancels. With equal cell sizes the measurement errors also give zero covariance between the sum and difference, making the two Gaussian coordinates independent.</p>
      <p>With unequal sizes the leftover covariance is half the difference in error variances for $(y_1+y_2)/\sqrt 2$ and $(y_1-y_2)/\sqrt 2$. We can still integrate the Gaussian effects by keeping that covariance.</p>`,
    question: 'When can we skip sampling the effects altogether?',
    source: 'Paper 2 · Fig. 4d–e, Extended Data Fig. 5c–d, Note 3.6',
    intro: 'Subtract the known column effects and intercept from two cell means in one row. The residual means share a random row effect. On the left, the horizontal and vertical coordinates are cells 1 and 2. On the right they are the normalized sum and difference. The ellipses describe the same Gaussian distribution in two coordinate systems.',
    tryIt: 'Make the two cell sizes very different, then equal again. Which rotation separates the two sources of variation?',
    figure: rotations,
    gesture: 'Drag either sample size to tilt the blue ellipse.',
    caption(p, r) {
      return `The rotated correlation is <strong>${fmt(r.correlation, 3)}</strong>. ${r.contrastWeight === null
        ? 'Unequal measurement variances couple the sum and the contrast, even after the shared row deviation cancels out of the difference.'
        : 'With equal sizes the two coordinates are independent. The posterior mean of the latent contrast is ' + fmt(r.contrastWeight) + ' times the measured difference in residual means, in the same normalized units.'}`;
    },
    body: String.raw`
      <h3>Remove cells, then rows</h3>
      <p>Condition on the intercept, column effects and scales. Subtract the intercept and columns from the observed cell means. Each residual is a shared row deviation with variance $\tau_A^2$, plus a cell deviation of variance $\tau_{AB}^2$, plus noise of variance $\sigma^2/n_{ij}$. Independent Normal terms add in variance. Here $\tau_A=0.5$ and $\sigma=1$.</p>
      $$\begin{aligned}
        d_{ij}&=\sigma^2/n_{ij}+\tau_{AB}^2,\\
        D_i&=\operatorname{diag}_j(d_{ij}).
      \end{aligned}$$
      <p>Integrate the cell effects, then the shared row. The row covariance becomes $D_i+\tau_A^2\mathbf1\mathbf1^\top$. Only observed columns enter. Rows are conditionally independent, and the within-cell sum of squares still carries information about $\sigma$.</p>
      <details><summary>Evaluate each row without a large inverse</summary>
        <p>For row residual vector $r$, put $a=\mathbf1^\top D^{-1}\mathbf1$ and $b=\mathbf1^\top D^{-1}r$. Completing the square in the common row effect gives conditional variance $v=(\tau_A^{-2}+a)^{-1}$ and mean $vb$. Integrating this one-dimensional kernel leaves the quadratic form and determinant</p>
        $$r^\top D^{-1}r-vb^2,\qquad |D|(1+\tau_A^2a).$$
        <p>Every ingredient is a sum or product over the observed cells. This is why a grouped calculation can still work on an incomplete grid. After fitting, draw the row effect from that conditional and recover the individual cells given the row.</p>
      </details>
      <h3>When the whole table separates</h3>
      <p>For the two cells, the sum and difference use weights $(1,1)/\sqrt2$ and $(1,-1)/\sqrt2$. Multiply through the row covariance. The cross term is $(d_1-d_2)/2$, exactly zero for equal cell sizes. On a complete balanced grid with independent homoskedastic errors and independent Gaussian coefficients of equal variance within each term, the same <a href="#tensor">orthonormal table basis</a> diagonalizes every component.</p>
      <p>Write $z=B^\top\bar y$ for the transformed cell means and $V_h$ for the prior variance of latent coordinate $q_h$. Set $e=\sigma^2/n$. Independent marginal terms leave only scales to sample. Gaussian conditioning then supplies a draw of every effect.</p>
      $$\begin{gathered}
        z_h\sim N(0,V_h+e),\\
        w_h=V_h/(V_h+e),\\
        q_h\mid z_h\sim N(w_h z_h,w_h e).
      \end{gathered}$$
      <p>Take $q_h=0$ for an omitted block with zero variance. Multiply the joint draw by $B$ to return to the table, then allocate population sources conditionally. The original choice between POP and S2Z has disappeared from the scale sampler.</p>
      <h3>What remains of the efficiency gain?</h3>
      <p>After integrating rows and cells, Lai’s grouped method sampled columns and an intercept in POP or their grand mean and contrasts in S2Z. It used NumPyro on 1,000 tables, including unequal and missing cells. The minimum over common observed predictors and scales gave 1.17 times the ESS per second for S2Z on 992 paired passes. Including recovery and just-in-time compilation brought the ratio to 0.99.</p>
      <p>Changing software changes the comparison. On 967 paired tables, median time for grouped NumPyro divided by time for ordinary S2Z in Stan was 0.326 for sampling and predictor recovery. Counting NumPyro compilation raised the ratio to 3.024 with Stan compiled in advance. The end-to-end ratio from launch through reading draws was 2.262. A single new fit and many fits reusing one compiled program can favor different choices.</p>
      <p>On complete balanced grids full integration took less cumulative chain time than the fastest passing S2Z alternative on 352 of 360 tables. Comparing only final attempts gave 360 of 360. The Gaussian assumptions buy that shortcut. Count likelihoods usually leave an integral that no longer factors this way.</p>`,
    prediction: {
      options: ['No, keep the covariance in the calculation', 'Yes, the tilted ellipse rules it out'], correct: 0,
      hint: 'A correlated Gaussian can still be integrated. What did equal cell sizes simplify?',
    },
    check: ['With unequal cell sizes, is Gaussian marginalization impossible?', 'No. The simple common eigenbasis generally fails. Row-wise integration still works in this design, and a full Gaussian covariance calculation is possible at greater cost.'],
  },
];
