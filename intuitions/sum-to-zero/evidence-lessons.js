import { svg, text, line, dot, dragX, pick, rect, path, fmt } from './figure.js';

const blue = 'var(--a)', orange = 'var(--b)', ink = 'var(--ink)', muted = 'var(--muted)';
const sky = 'var(--a-soft)', peach = 'var(--b-soft)', grid = 'var(--grid)';

/** @param {number} x */
const percent = (x, digits = 1) => fmt(100 * x, digits) + '%';
/** @param {number} x @param {number} y @param {string} label */
const label = (x, y, label, anchor = 'start') => text(x, y, label, anchor, ink, 15, 650);

/** @type {import('./lesson.js').Lesson[]} */
export const lessons = [
  {
    id: 'signals',
    scenes: [
      { label: 'Two cubes', params: {}, note: 'Across consecutive slices, the signs reverse and the lower-order logit contrasts stay fixed.' },
      { label: 'More counts', params: { counts: 'many' }, note: 'The standard error falls below half its original value while the two signal sizes stay fixed.' },
      { label: 'Twelve cubes', params: { pattern: 'dense' }, note: 'Six times as many cells are active, yet each occupied line still balances to zero.' },
    ],
    brief: String.raw`
      <p>Pick two levels per axis and flip the sign whenever you cross an edge of the cube. Each effect now has a partner that cancels it along every axis. In three dimensions this takes at least $2^3$ entries.</p>
      <p>The paper holds these planted effects fixed as the counts change. Standard errors shrink roughly like $1/\sqrt n$, so the same signal becomes easier to distinguish from noise.</p>`,
    title: 'Planting a pure interaction',
    question: 'How few cells can carry a three-way interaction?',
    source: 'Paper 2 · Figs. 2 and 5, Note 4.1–4.2 and 4.6, Table S9',
    intro: 'Imagine adding a surprise to one cell of a table. That changes the averages along three axes. Can we add other surprises that cancel all those changes while leaving a pattern visible in the individual cells?',
    tryIt: 'Follow one square into the next slice. Increase the count and watch which quantities change.',
    gesture: p => 'Tap the grid to switch to ' + (p.pattern === 'sparse' ? 'twelve cubes.' : 'two cubes.'),
    figure(p, r) {
      let marks = '';
      for (const [k, cells] of r.slices.entries()) {
        const left = 51 + 153 * (k % 3), top = 45 + 96 * Math.floor(k / 3);
        marks += text(left - 10, top + 40, String(k + 1), 'end', muted);
        for (const [i, row] of cells.entries()) for (const [j, value] of row.entries()) {
          const x = left + j * 12, y = top + i * 12;
          marks += rect(x, y, 11, 11, value > 0 ? sky : value < 0 ? peach : grid, 2);
          if (!value) continue;
          const d = Math.abs(value) > 2 * r.reference.delta ? 4 : 2.5;
          marks += line(x + 5.5 - d, y + 5.5, x + 5.5 + d, y + 5.5, value > 0 ? blue : orange, 2);
          if (value > 0) marks += line(x + 5.5, y + 5.5 - d, x + 5.5, y + 5.5 + d, blue, 2);
        }
      }
      const scale = 174;
      const bars = [[1.5 * r.reference.delta, 'Weak', blue], [4 * r.reference.delta, 'Strong', blue], [r.medianSE, 'Median SE', orange]];
      for (const [i, [value, name, color]] of bars.entries()) {
        const y = 345 + i * 25;
        marks += text(13, y + 5, name) + rect(106, y - 5, value * scale, 10, color, 3)
          + text(465, y + 5, fmt(value, 3), 'end');
      }
      let cube = label(10, 32, 'First cube') + text(10, 57, 'Two levels') + text(10, 77, 'on each axis');
      for (let k = 0; k < 2; k++) {
        const left = 142 + 168 * k;
        cube += label(left + 70, 18, 'Slice ' + (k + 1), 'middle');
        for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
          const x = left + 72 * j, y = 26 + 36 * i, value = r.slices[k][i][j];
          cube += rect(x, y, 67, 31, value > 0 ? sky : peach, 4)
            + label(x + 33.5, y + 21, (value > 0 ? '+' : '') + fmt(value, 3), 'middle');
        }
      }
      return svg(525, `Nine slices of the interaction. ${r.active / 8} alternating cubes, half weak and half strong. Median standard error ${fmt(r.medianSE, 3)}.`,
        cube + '<g transform="translate(0,109)">' + label(13, 21, '6 × 8 slices') + text(187, 21, '+ positive', 'start', blue, 15, 650)
        + text(295, 21, '− negative', 'start', orange, 15, 650) + rect(406, 9, 13, 13, grid, 2) + text(465, 21, 'zero', 'end', muted)
        + pick('pattern', p.pattern === 'sparse' ? 'dense' : 'sparse', rect(5, 32, 470, 374, 'transparent') + marks)
        + line(13, 320, 466, 320) + '</g>');
    },
    caption(p, r, brief) {
      if (brief) return 'The signs mark <strong>' + r.active + '</strong> planted cells. The larger signs show stronger signals. The median baseline standard error is <strong>' + fmt(r.medianSE, 3) + '</strong> logits.';
      const { popPasses, gdpPower, ebPower } = r.reported;
      return `One example placement with ${r.active} active cells. Larger signs mark stronger effects. At ${r.sampleSize} observations the median baseline standard error is ${fmt(r.medianSE, 3)} logits. In the paper’s 100 simulated tables at this setting, signed power was <strong>${fmt(gdpPower)}%</strong> for restricted GDP and ${fmt(ebPower)}% for mixed-model empirical Bayes. The same GDP model passed sampling checks on 100 tables in S2Z and ${popPasses} in POP.`;
    },
    body: String.raw`
      <h3>A cube is the smallest possible change</h3>
      <p>The <a href="#sparse-cells">shrinkage experiment</a> asked how much prior density different cell patterns receive. Now we choose the true pattern ourselves and simulate observations. That lets us count how often an analysis finds a real effect and how often it gets the sign wrong.</p>
      <p>Pick two levels on each axis. Put $+a$ at one corner and flip the sign each time you cross an edge. The eight entries are $a(1,-1)^{\otimes 3}$. Each line sums to zero, so every lower-order logit contrast stays fixed. Taking three successive differences gives $8a$. The same operation on the full logits gives the same answer because every lower-order term drops out along at least one axis. Exponentiating the logits breaks that cancellation in general. Probability margins can change.</p>
      <p>Could seven cells work? A nonzero vector summing to zero needs at least two entries. A nonzero matrix with zero margins needs at least two nonzero rows, each with two entries. A third axis requires two such slices. Induction gives a minimum of $2^p$ entries for order $p$.</p>
      <p>Starting with one exceptional population coefficient and projecting is quite different. Each centering matrix has nonzero diagonal and off-diagonal entries, so the projected impulse $Pe_i$ touches all 432 cells. Its squared norm is $e_i^\top P^2 e_i=P_{ii}$. The share at its starting cell is $P_{ii}^2/P_{ii}=280/432$.</p>
      <h3>A fixed yardstick for unequal cells</h3>
      <p>The study added three linear gradients from $-1$ to $1$, rescaled their sum to root mean square $0.75$, and used softmax to get baseline probabilities $p$. Write $\mu_j=np_j$. A first-order expansion of log proportions has covariance $\operatorname{diag}(1/\mu_j)-\mathbf 1\mathbf 1^\top/n$. A projector row $h^\top$ sums to zero, so</p>
      $$\operatorname{SE}(h^\top\log \hat p)\approx
        \sqrt{\sum_j h_j^2/\mu_j}.$$
      <p>At $n=2160$ the standard errors range from 0.197 to 0.994. Their median $\delta=0.430$ fixes the weak and strong magnitudes at $1.5\delta$ and $4\delta$. The paper permuted levels, paired them, randomized each cube’s overall sign and chose half the cubes to be strong. It kept these effects fixed when drawing independent multinomial counts at each sample size. The display uses one ordered placement. The published powers come from all placements using <a href="#calls">cutoffs learned from simulated tables</a>.</p>
      <details><summary>Drawing from the restricted prior instead</summary>
      <p>Another experiment drew 100 sets of effects and scales from the model and generated two tables per set. For a standardized interaction $x=\gamma/s$, require $W^\top x=0$, where $W$ spans the lower orders and constant. The shape-two generalized double Pareto (GDP) density factors into Normal mixtures restricted to this plane. Using rates, start with</p>
      $$\lambda_i\sim\mathrm{Gamma}(2,2),$$
      $$\psi_i\mid\lambda_i\sim\mathrm{Exp}(\lambda_i^2/2),$$
      $$x_i\mid\psi_i\sim N(0,\psi_i).$$
      <p>Integrating out the variance gives a Laplace kernel $\lambda_i e^{-\lambda_i|x_i|}$. Multiplying by the Gamma prior gives $\lambda_i\mid x_i\sim\mathrm{Gamma}(3,2+|x_i|)$. Draw $\psi_i$ with density proportional to $\psi_i^{-1/2}\exp[-(x_i^2/\psi_i+\lambda_i^2\psi_i)/2]$. Given $D=\operatorname{diag}(\psi)$ and $z\sim N(0,D)$, use</p>
      $$x=z-DW(W^\top DW)^{-1}W^\top z.$$
      <p>Multiplying by $W^\top$ gives zero. The residual is uncorrelated with $W^\top z$ and hence independent under this Normal law. This is the conditional draw. Ordinary centering omits the variance weights. Four Gibbs chains each contributed 25 draws spaced 200 iterations apart after 2,000 discarded iterations.</p>
      <p>How concentrated is the interaction? Set $w_i=x_i^2/\sum_j x_j^2$. For $k$ equal contributions, $1/\sum_i w_i^2=k$. The median effective count was 91.4 for the retained restricted draws and 112.1 after adding random margins. Projected Normal and projected independent GDP draws gave 145.9 and 19.2. All these continuous priors assign probability zero to an exact zero.</p></details>`,
    prediction: {
      options: ['Standard errors fall to one quarter', 'Standard errors stay fixed', 'Standard errors fall to half'], correct: 2,
      hint: 'How does the standard error scale with the square root of the sample size?',
    },
    check: ['What happens if you quadruple the sample size at fixed baseline probabilities?', 'Every expected count quadruples, halving the reference standard errors at that sample size. The planted effects still use the original five-count reference.'],
  },
  {
    id: 'calls',
    scenes: [
      { label: 'Minimum size', params: {}, note: 'B is almost certainly negative but has the highest risk of falling short of the required magnitude.' },
      { label: 'Sign only', params: { threshold: 0 }, note: 'B rises to third place and all six calls fit the same average risk budget.' },
      { label: 'Wider budget', params: { budget: 16 }, note: 'E joins the list because the first three calls keep the average below 16%.' },
    ],
    brief: String.raw`
      <p>Choose the more probable direction beyond the requested magnitude. The remaining probability is the risk of a mistaken call. Sort by risk and take the longest list whose average risk fits the budget. Expectations add even when the cells are dependent.</p>
      <p>The planted experiment grades a call as false if the sign is wrong or the true size is below $\delta/2$. A tiny effect with an unmistakable sign can still fail that test.</p>`,
    title: 'Which signs would you report?',
    question: 'Can a confident sign still be a false discovery?',
    source: 'Paper 2 · Fig. 5a,b, Note 4.3, Table S7, Supplementary Figs. 14–15',
    intro: 'A tiny effect can be almost certainly negative. Calling it negative may still mislead someone who cares only about changes larger than half a reference standard error. Here are six illustrative Normal posteriors in units of that reference, δ.',
    tryIt: 'Set the minimum magnitude to zero, then raise it to 0.5. Track cell B in the ranking.',
    gesture: 'Drag the budget until the next row qualifies.',
    figure(p, r) {
      let marks = label(12, 21, 'Cell') + label(66, 21, 'Mean ± SD') + label(205, 21, 'Risk')
        + label(348, 21, 'Mean risk', 'end') + label(464, 21, 'Decision', 'end');
      for (const [i, row] of r.ranked.entries()) {
        const y = 53 + i * 39;
        if (row.call) marks += rect(4, y - 19, 472, 36, sky, 5);
        marks += label(20, y + 5, row.cell)
          + text(57, y + 5, `${fmt(row.mean)} ± ${fmt(row.sd)}`)
          + text(239, y + 5, percent(row.risk), 'end')
          + text(344, y + 5, percent(row.average), 'end')
          + text(460, y + 5, row.call ? (row.mean > 0 ? 'Report +' : 'Report −') : 'Skip', 'end', row.call ? ink : muted, 15, 600);
        marks += rect(255, y + 10, 90, 3, grid) + rect(255, y + 10, row.average * 90, 3, row.call ? blue : orange);
      }
      const x = 155 + 12.5 * (p.budget - 1);
      marks += label(12, 299, 'Budget ' + p.budget + '%') + line(155, 294, 455, 294, grid, 4)
        + line(155, 294, x, 294, blue, 4) + dot(x, 294, 5, blue) + dragX('budget', 155, 455, x, 294, 18);
      return svg(315, `Cells ranked by error risk. Report ${r.count} at ${percent(r.expectedFDP)} posterior expected false discovery proportion.`, marks);
    },
    caption(p, r) {
      const next = r.ranked[r.count];
      return `${r.count === 0 ? 'Making no calls gives' : r.count === 1 ? 'One call gives' : 'The first ' + r.count + ' calls give'} an expected false discovery proportion of <strong>${percent(r.expectedFDP)}</strong>. ${next ? `Adding ${next.cell} would give ${percent(next.average)}, above the ${p.budget}% budget.` : 'All six qualify together.'}`;
    },
    body: String.raw`
      <h3>Define an error before ranking</h3>
      <p>For a sign alone, the posterior error probability is one minus the larger of $\Pr(\gamma_i>0\mid y)$ and $\Pr(\gamma_i<0\mid y)$. A point mass at zero counts against both. For a required magnitude $t>0$, replace the two tails and report the direction with the larger probability.</p>
      $$p_+=\Pr(\gamma_i\ge t\mid y),$$
      $$p_-=\Pr(\gamma_i\le-t\mid y),$$
      $$r_i^*=1-\max\{p_+,p_-\}.$$
      <p>For $N(m,s^2)$ this reduces to $\Phi((t-|m|)/s)$. For B, a mean of $-0.36$ with SD $0.13$ gives about 0.3% risk of a wrong sign, but 86% risk of falling short of a negative effect of magnitude 0.5.</p>
      <h3>Why a running mean works</h3>
      <p>Keep the rule for making a call separate from the rule for grading it. In the planted experiment a call was <strong>false</strong> if its sign was wrong or the true magnitude was below $\delta/2$. Here $\delta$ is a fixed reference standard error from the <a href="#signals">signal design</a>. A positive call on a tiny positive effect can therefore be false even when the sign is right.</p>
      <p>Let $C$ be the reported set after looking at the data, $R$ its size, and $V$ the number of errors. Define the false discovery proportion as $\mathrm{FDP}=V/\max(1,R)$. Conditional on the data, the chosen list is fixed. For $R>0$, add the expectations of its error indicators.</p>
      $$E[\mathrm{FDP}\mid y]=\frac1R\sum_{i\in C} r_i^*.$$
      <p>This identity holds even when the errors are dependent. The mean risk column includes every row through the current one. For any fixed length, the lowest risks give the smallest sum. Their running mean can only increase, so take the longest list within budget. This controls a posterior expectation under the model. In the planted experiment 416 of 432 effects were exactly zero, impossible under the continuous prior. A 10% mean sign-risk budget gave restricted GDP a mean FDP of <strong>61.1%</strong>. Counting effects smaller than $\delta/2$ as errors in the posterior rule lowered that to 14.2%. The practical threshold came from the simulation. Real use needs a scientifically meaningful threshold.</p>
      <h3>What if we know the truth on training tables?</h3>
      <p>In five-fold calibration, assign replicate tables cyclically to folds. Pool finite scores from four folds, using negative sign risk or a <a href="#screening">likelihood ratio score</a>. Try the 400 empirical quantiles at $j/399$ for $j=0,\ldots,399$. Find the lowest cutoff giving a mean training FDP at most 10%. Call scores <em>strictly above</em> it on the remaining fold. Rotate and average the held-out FDPs to estimate the false discovery rate (FDR). Tables with no scores make no calls and contribute zero FDP. With no finite training scores, make no calls.</p>
      <p>Signed power averages the fraction of signals called with the correct sign over tables containing signals. All planted effects count. On Normal-generated tables only $|\gamma_i|\ge2\delta$ enters power. A correctly signed effect of size $\delta$ can dilute the FDP without helping power.</p>
      <p>With this calibration, restricted GDP reached a mean FDP of 7.3% on the sparse tables at five observations per cell. <a href="#power">Compare the seven procedures</a> to see why pooling calls can tell a different story.</p>
      <details><summary>Isolate the prior and account for retries</summary>
      <p>The original hierarchical Normal model pools all 432 population cells under one three-way scale, changing the lower-order prior as well. Its signed power was 34.0%. To isolate shrinkage, the paper refit restricted GDP and a Normal prior on the 280 interaction coordinates with the same lower-order priors and matched expected log interaction norm. The log scale priors had unit variance and means $-0.76744$ and $-0.62730$, respectively.</p>
      <p>With broader diagnostics, 78 GDP and 92 matched Normal fits passed immediately. All 30 retries passed. Labelled calibration gave power of 42.5% versus 33.3% initially, then 51.9% versus 36.6%. The paired gain after retries was 15.38 percentage points (95% interval 13.19 to 18.69). A failed fit counts as zero for both power and FDP. A separate post hoc rule required the central 90% interval to clear the practical threshold. Each exact interval then implies at most 5% risk per call. GDP found 678 of 1,600 with no observed errors.</p>
      <p>Independent GDP on population cells changes both the prior and fitting procedure. Project its draws to score the same interaction. Of 100 fits, 82 passed initially and 99 after a retry. With the practical mean-risk rule after retries, restricted versus independent GDP had power 55.4% versus 47.1% and mean FDP 14.2% versus 9.8%. The power gain came with more errors.</p></details>`,
    prediction: {
      options: ['Yes, other calls can bring down the average', 'No, each risk must be at most 10%'], correct: 0,
      hint: 'Inspect the individual and running risks in the last selected row.',
    },
    check: ['Can a reported cell have a risk above 10% under a 10% budget?', 'Yes. The budget applies to the average. At the default settings C has about 12% risk, but A and D bring the average below 10%.'],
  },
  {
    id: 'screening',
    scenes: [
      { label: 'Test zero', params: {}, note: 'Forcing the interaction to zero moves both diagonal counts down by the same amount.' },
      { label: 'Near the estimate', params: { target: 0.38 }, note: 'The two tables nearly match at the bottom of the deviance curve.' },
      { label: 'Empty first cell', params: { count: 0 }, note: 'The half-count keeps the estimate finite and the fitted changes now run in the opposite direction.' },
    ],
    brief: String.raw`
      <p>Give every cell half an extra count to keep logarithms finite. To reach a particular log odds ratio with the least loss in likelihood, move the adjusted counts along the pattern $(+1,-1,-1,+1)$. This keeps all the margins fixed.</p>
      <p>The farther the best restricted fit falls below the unrestricted likelihood, the stronger the evidence against that restriction. The study first screened whole tables, then ranked cells by the loss at zero.</p>`,
    title: 'Screening with likelihood ratios',
    question: 'How far must the counts move to erase an interaction?',
    source: 'Paper 2 · Fig. 5a, Note 4.3 and 4.5, Extended Data Fig. 7, Supplementary Fig. 13',
    intro: 'A likelihood ratio compares the best fit to the best fit under a restriction. Try a two-by-two table where a single interaction is one quarter of the log odds ratio. The paper uses the same calculation on larger tables.',
    tryIt: 'Move the hypothesized interaction toward the estimate. Then set the upper left count to zero and look at the half-count correction.',
    gesture: 'Drag the orange dot along the curve or tap an axis value.',
    figure(p, r) {
      const peak = Math.max(r.curve[0].deviance, r.curve[100].deviance);
      /** @param {number} b */
      const x = b => 254 + b * 198;
      /** @param {number} d */
      const y = d => 269 - 126 * d / peak;
      let marks = label(110, 20, 'Counts + ½', 'middle') + label(362, 20, 'Constrained fit', 'middle');
      for (const [i, value] of r.adjusted.entries()) {
        const left = 20 + (i % 2) * 90, top = 29 + Math.floor(i / 2) * 35;
        const fitted = r.profile.fitted[i];
        marks += rect(left, top, 86, 31, grid, 4) + text(left + 43, top + 21, fmt(value, 1), 'middle')
          + rect(left + 252, top, 86, 31, fitted >= value ? sky : peach, 4)
          + text(left + 295, top + 21, fmt(fitted), 'middle');
      }
      marks += label(238, 70, '→', 'middle') + label(13, 126, 'Deviance')
        + text(465, 126, `At hypothesis  ${fmt(r.profile.deviance)}`, 'end');
      for (const d of [0, peak / 2, peak]) {
        marks += line(56, y(d), 452, y(d)) + text(45, y(d) + 5, fmt(d, 0), 'end', muted);
      }
      for (const v of [-1, -0.5, 0, 0.5, 1]) {
        marks += pick('target', v, rect(x(v) - 30, 281, 60, 32, 'transparent') + text(x(v), 301, fmt(v, 1), 'middle', muted));
      }
      let curve = '';
      for (const {b, deviance} of r.curve) curve += `${curve ? 'L' : 'M'}${x(b)},${y(deviance)} `;
      marks += path(curve, blue, 2.5) + line(x(p.target), y(0), x(p.target), y(r.profile.deviance), orange, 2, '4 3')
        + dot(x(p.target), y(r.profile.deviance), 5, orange) + dragX('target', x(-1), x(1), x(p.target), y(r.profile.deviance), 18)
        + label(254, 332, 'Hypothesized interaction', 'middle');
      return svg(341, `Adjusted estimate ${fmt(r.estimate)}. Deviance at ${fmt(p.target)} is ${fmt(r.profile.deviance)}.`, marks);
    },
    caption(p, r) {
      return `The curve reaches zero at the estimated interaction <strong>${fmt(r.estimate)}</strong>. The dot tests ${fmt(p.target)}. At the null of zero the square root of deviance is ${fmt(r.nullScore)}, the ranking score used in the paper.`;
    },
    body: String.raw`
      <h3>One constraint leaves one equation</h3>
      <p>Add half a count per cell so every logarithm is finite. Call these counts $a$ and the fitted counts $m$. Here $h=(1,-1,-1,1)/4$. For a larger table use the projector row for the cell of interest. We want $h^\top\log m=b$. Because $h$ sums to zero this is also a restriction on log probabilities.</p>
      <p>Maximize $\sum_i a_i\log m_i$ at fixed total and fixed contrast. Differentiating with multipliers $\alpha,\lambda$ gives $(a_i+\lambda h_i)/m_i=\alpha$. Sum after multiplying by $m_i$. Equal totals and $\sum_i h_i=0$ force $\alpha=1$, so $m=a+\lambda h$. The contrast increases strictly over the interval of positive fitted counts.</p>
      $$\frac{d}{d\lambda}h^\top\log(a+\lambda h)
        =\sum_i\frac{h_i^2}{a_i+\lambda h_i}>0.$$
      <p>Bisection finds the unique solution. Compare twice the log likelihood loss $D(b)=2\sum_i a_i\log(a_i/m_i)$ to a $\chi^2_1$ cutoff for an approximate profile interval. For ranking, use $\sqrt{D(0)}$ and take the sign of $h^\top\log a$.</p>
      <h3>Two decisions with different denominators</h3>
      <p>First the paper used raw counts to test all three-way interactions together. The pairwise model omits $(6-1)(8-1)(9-1)=280$ directions relative to a saturated fit. A 5% omnibus deviance test admitted 98 of 100 sparse five-count tables to cell testing. After calibration, screened likelihood ratio tests gave 30.4% signed power. A fixed screen can only remove calls at a fixed cutoff. Relearning the cutoff can reverse that effect. Screening GDP increased calls from 909 to 946.</p>
      <p>Another simulation tested each pairwise term by dropping it from the model containing all pairs. A threshold of $0.05/3$ determined which terms kept their absolute Wald scores. All 174 cells still entered evaluation. With one active pair and two counts per cell, power rose from 23.2% to 74.2%. The five-count comparison also changed three-way heterogeneity.</p>
      <details><summary>Which alternatives share information?</summary>
      <p>Mixed-model empirical Bayes estimated interaction variances by Laplace approximation in a Poisson log-linear model. An inverse Hessian supplied a Normal approximation around the mode. Joint empirical Bayes used orthonormal interaction coefficients $B^\top\log a$ and kept their sampling covariance $B^\top\operatorname{diag}(1/a_i)B$. Mixture empirical Bayes treated the projected estimates as independent, estimating weights for a point mass at zero and 17 centered Normal components with SDs from $2^{-4}$ to $2^4$ times the median standard error in half powers of two. Their respective signed powers in Table S7 were 36.3%, 28.4% and 26.6%.</p>
      <p>The regularized horseshoe instead multiplies independent standard Normal population cells by</p>
      $$\frac{c\tau\ell_i}{\sqrt{c^2+\tau^2\ell_i^2}}.$$
      <p>The shared and local scales have independent half-Cauchy priors with scales $0.1\delta$ and 1. The factor approaches $c=10\delta$ for large local scales. These cells enter lower orders too. Projecting them for the same comparison gave 39.0% signed power.</p></details>
      <details><summary>What if there are no labelled training tables?</summary>
      <p>With 12 observations per cell and Student $t_5$ errors on a $6^3$ grid, GDP at 5% per-cell sign risk had 42.1% power and 6.6% mean FDP. Likelihood-matched Wald tests with Benjamini–Hochberg at 10% gave 39.9% and 15.6%. That procedure sorts the 216 two-sided p-values and retains ranks through the largest $k$ with $p_{(k)}\le0.1k/216$. The paper also used least-squares tests with pooled error variance. The GDP cutoff and likelihood-matched tests were chosen post hoc.</p>
      <p>A separate calibration sorted $Z$ training scores for exact zeros from largest to smallest and used rank $\lfloor 0.1Z\rfloor+1$ as the cutoff. A 10% false-positive rate means about 20 false calls among 200 nulls, already more than all 16 signals. The mean FDP was 60.7% for the GDP rule and 65.0% for the Student $t_5$ cell-means Wald tests under this calibration.</p>
      <p>On $18\times24$ tables, a balanced $4\times4$ signal had magnitude $4\delta$, with $\delta$ recomputed at each count. At 2.5% per-cell risk and one count per cell, GDP found 786 of 1,600 signals and horseshoe found 842. At five counts only 11 of 100 partially centered GDP fits passed initially. Longer retries increased correct calls from 105 to 1,004, versus 1,114 for horseshoe.</p></details>`,
    prediction: {
      options: ['They must have equal observed counts', 'They have the same sign in the contrast'], correct: 1,
      hint: 'Trace the four signs around the rectangle and check each margin.',
    },
    check: ['Why do opposite corners change together in the fitted table?', 'The contrast has the same sign on both corners. Moving along that direction preserves the row and column totals, so the fitted counts can meet the new contrast without changing those totals.'],
  },
  {
    id: 'power',
    scenes: [
      { label: 'GDP at 10%', params: {}, note: 'Restricted GDP finds just over half of all signals with the correct sign.' },
      { label: 'GDP at 5%', params: { target: 'five' }, note: 'Halving the target costs restricted GDP 3.5 percentage points of signed power.' },
      { label: 'Mixture EB at 10%', params: { method: 'Mixture EB' }, note: 'The smallest average error fraction across tables hides a large fraction of errors among pooled calls.' },
    ],
    brief: String.raw`
      <p>Signed power asks how often the method found a real signal in the right direction. The false discovery proportion (FDP) asks what fraction of its calls were errors. The two fractions have different denominators.</p>
      <p>At the $10\%$ target, restricted GDP gained 15.6 percentage points of signed power over mixed-model empirical Bayes here. That was the largest gain across six settings. With more signals and 25 observations per cell, the gain was 0.7 points.</p>
      <p>The mean FDP gives each table a vote and counts zero calls as zero errors. Pooling gives each call a vote. For mixture empirical Bayes (Mixture EB) at the $10\%$ target, a few tables with many wrong calls drive the pooled fraction far above the mean.</p>`,
    title: 'Power and false discoveries',
    question: 'Which procedure found the most signals with the right sign?',
    source: 'Paper 2 · Fig. 5a, Note 4.3, Tables S7 and S9, Extended Data Fig. 7a',
    intro: 'In each of 100 simulated tables, 16 of 432 interactions were active. The authors trained each decision rule on other tables with known truth. These are the reported results on held-out tables, at five observations per cell on average.',
    tryIt: 'Lower the target from 10% to 5%. Compare the power each method gives up. At 10%, inspect Mixture EB and compare the two ways to count errors.',
    gesture: 'Tap a row to inspect that method’s discoveries.',
    figure(p, r) {
      let marks = label(8, 21, 'Procedure') + label(220, 21, 'Signed power', 'middle')
        + label(397, 21, 'Mean FDP', 'middle');
      const end = 44 + r.rows.length * 37;
      for (const [i, row] of r.rows.entries()) {
        const y = 51 + 37 * i;
        const highlight = i === r.selected ? rect(2, y - 17, 476, 34, 'var(--surface-2)', 4) + rect(1, y - 17, 4, 34, ink, 2) : '';
        marks += pick('method', row.name, rect(1, y - 18, 478, 37, 'transparent') + highlight
          + text(10, y + 5, row.name, 'start', ink, 14, i === r.selected ? 700 : 500)
          + rect(160, y - 6, 1.6 * row.power, 12, blue, 2)
          + text(308, y + 5, fmt(row.power, 1) + '%', 'end')
          + rect(327, y - 6, 9 * row.meanFDP, 12, orange, 2)
          + text(472, y + 5, fmt(row.meanFDP, 1) + '%', 'end'));
      }
      const target = 327 + 9 * r.limit;
      marks += '<g pointer-events="none">' + line(target, 30, target, end - 10, ink, 1.5, '4 4') + '</g>'
        + text(160, end + 9, '0', 'middle', muted) + text(256, end + 9, '60%', 'middle', muted)
        + text(327, end + 9, '0', 'middle', muted) + text(417, end + 9, '10%', 'middle', muted)
        + line(160, end - 8, 256, end - 8, muted) + line(327, end - 8, 417, end - 8, muted);
      return svg(end + 23, 'Reported percent power and mean false discovery proportion at a ' + r.limit
        + '% target. ' + r.rows.map((/** @type {any} */ row) => row.name + ' ' + row.power + ' and ' + row.meanFDP).join('. '), marks);
    },
    caption(p, r, brief) {
      const row = r.rows[r.selected], counts = row.counts;
      if (brief) return '<strong>' + row.name + '</strong> has ' + fmt(row.power, 1) + '% signed power and '
        + fmt(row.meanFDP, 1) + '% mean FDP.' + (counts
          ? ' Pooling calls gives <strong>' + percent(counts.errors / counts.calls) + '</strong> FDP.'
          : ' The paper reports pooled counts only for the 10% target.');
      return '<strong>' + row.name + '</strong> detected ' + fmt(row.power, 1) + '% of signals with the correct sign. Its mean FDP was '
        + fmt(row.meanFDP, 1) + '%. ' + (counts
          ? 'It found ' + counts.weak + ' of 800 weak and ' + counts.strong + ' of 800 strong signals. Pooling all calls gives '
            + counts.errors.toLocaleString('en-US') + ' errors in ' + counts.calls.toLocaleString('en-US') + ' calls, or <strong>' + percent(counts.errors / counts.calls) + '</strong>.'
          : 'The dashed line marks the 5% training target. Table S7 gives counts by signal strength only at the 10% target.');
    },
    body: String.raw`
      <h3>Two questions, two denominators</h3>
      <p>Start with restricted generalized double Pareto (GDP) at the 10% target. Each table has eight weak and eight strong effects. Correctly calling 90 weak and 740 strong effects out of 1,600 gives signed power $(90+740)/1600$, or 51.9%. An error is a wrong sign or a call on an effect smaller than half the reference standard error in magnitude.</p>
      <p>This is the setting with the largest advantage for full Bayes. Among 800 strong effects it recovered the correct sign for 740 (92.5%), compared with 508 (63.5%) for mixed-model empirical Bayes. The signed power advantage persisted across six combinations of sample size and signal density, narrowing to 0.7 percentage points in the closest comparison. More observations make the task easier for both methods.</p>
      <p>Write $F_t$ for false calls and $R_t$ for all calls on table $t$. The paper <a href="#calls">calibrates the cutoff</a> using an average over tables. A table with no calls contributes zero.</p>
      $$\begin{aligned}
        \text{Mean FDP}&=\frac{1}{100}\sum_t\frac{F_t}{\max(1,R_t)},\\
        \text{Pooled FDP}&=\frac{\sum_t F_t}{\sum_t R_t}.
      \end{aligned}$$
      <p>The first describes the average error fraction on a randomly chosen table. The second describes a randomly chosen call. If more mistakes occur on tables with many calls, pooling gives those tables much more weight.</p>
      <h3>Why the mixture row looks surprising</h3>
      <p>Mixture empirical Bayes (EB) had 26.6% signed power and called every cell on three tables in the same held-out fold. Each such table supplies only one hundredth of the mean, yet those three tables supply $3\times432=1{,}296$ of the 2,094 pooled calls. There were 1,669 false calls in all. That explains how a mean FDP of 5.8% can coexist with a pooled FDP of 79.7%.</p>
      <details><summary>What differs between the seven rows?</summary>
        <p>Restricted GDP directly shrinks cells subject to zero margins. The Normal model shares one scale among population cells. The horseshoe permits some effects to escape strong global shrinkage through local scales. Mixed-model EB estimates variance components in a Poisson regression. Joint EB uses the sampling covariance of estimated log contrasts. Mixture EB fits a mixture to individual contrasts. Screened LR uses <a href="#screening">cell-wise likelihood ratios</a> after a global test.</p>
        <p>These are different models and decision rules. A change in detection power here cannot be attributed to a change of sampling coordinates. The matched-prior comparison in the <a href="#calls">preceding decision example</a> holds the lower-order priors fixed.</p>
        <p>For the regularized horseshoe, adding checks on sampled coordinates and individual effects left 96 of 100 tables eligible for calls. Recalibrating and scoring all 100 changed power from 39.0% to 38.9% and mean false discovery proportion from 7.0% to 7.1%. The four ineligible tables contributed no calls.</p>
      </details>
      <p>Power concerns direction. Even a procedure that finds a strong effect can shrink its size too far. The next experiment checks whether intervals cover the true magnitudes.</p>`,
    prediction: {
      options: ['Every table has the same number of signals', 'Every table makes the same number of calls'], correct: 0,
      hint: 'Distinguish the planted signals from the cells a procedure chooses to report.',
    },
    check: ['Why can the signed power calculation pool the numerators across these tables?', 'Every table has the same 16 signals. Averaging 100 fractions with equal denominators agrees with pooling them. The numbers of calls can vary greatly.'],
  },
  {
    id: 'coverage',
    scenes: [
      { label: 'Before selection', params: {}, note: 'Before selection the GDP intervals cover 496 of 800 strong effects.' },
      { label: 'Own calls', params: { selection: 'own' }, note: 'GDP keeps all 496 covered effects while dropping 60 misses.' },
      { label: 'Same cells', params: { selection: 'common' }, note: 'All six procedures now face the same 477 effects, so the denominators agree.' },
    ],
    brief: String.raw`
      <p>A nominal $90\%$ interval can miss many strong effects if shrinkage pulls them too far toward zero. Counting the many near-zero effects can hide those misses.</p>
      <p>Different methods also select different cells. To separate the effect of selection from the quality of the intervals, give every method the same subset and compare coverage again.</p>`,
    title: 'Whose intervals cover?',
    question: 'How can selecting discoveries raise interval coverage?',
    source: 'Paper 2 · Fig. 5c–f, Note 4.4 and 4.6, Table S8',
    intro: 'A method can identify the direction of a strong interaction while underestimating its size. These are reported counts from 100 simulated tables with 16 planted effects and five observations per cell on average. Eight effects per table were strong.',
    tryIt: 'Compare restricted GDP before and after selecting its discoveries. Then require everyone to estimate the same set.',
    gesture: p => p.selection === 'before' ? 'Tap a bar to keep only each method’s discoveries.' : 'Tap a bar to restore the original evaluation set.',
    figure(p, r) {
      let marks = label(10, 21, 'Interval') + label(135, 21, 'Coverage') + label(464, 21, 'Covered', 'end');
      for (const [i, row] of r.rows.entries()) {
        const y = 65 + i * 42;
        marks += pick('selection', p.selection === 'before' ? 'own' : 'before', rect(4, y - 18, 470, 36, 'transparent')
          + text(10, y + 5, row.method) + rect(135, y - 6, 180, 12, grid, 3)
          + rect(135, y - 6, 180 * row.rate, 12, i ? muted : blue, 2)
          + text(375, y + 5, percent(row.rate), 'end') + text(465, y + 5, `${row.covered}/${row.total}`, 'end'));
      }
      marks += line(297, 45, 297, 296, ink, 1.5, '4 3') + text(297, 39, '90%', 'middle');
      return svg(306, `Strong effects covered by nominal 90% intervals. GDP covers ${r.rows[0].covered} of ${r.rows[0].total}.`, marks);
    },
    caption(p, r) {
      const gdp = r.rows[0];
      const note = p.selection === 'before' ? 'The Normal fit missed one table, so eight strong effects lack intervals.'
        : p.selection === 'own' ? 'All 60 strong effects missed by the GDP decision rule also fell outside their intervals.'
          : 'Each procedure now faces the same 477 strong effects called by the Normal model.';
      return `Restricted GDP covers <strong>${percent(gdp.rate)}</strong> of the strong effects in this set. ${note} The dashed line marks nominal coverage.`;
    },
    body: String.raw`
      <h3>How can almost every interval miss?</h3>
      <p>The tiny counts are real. Before selection, Normal intervals covered two of 792 strong effects, mixed-model EB covered nine of 800, and joint EB covered none. Most cells are null. Estimating a common variance from this table can pull even a true $4\delta$ effect strongly toward zero. An interval around that smaller estimate can sit entirely on the right side of zero and still fall short of the truth.</p>
      <h3>Follow the missing sixty</h3>
      <p>Of 800 strong effects, 496 fell inside their GDP intervals. Of the 304 misses, 303 fell short of the true magnitude. Orienting estimates to the true sign, the posterior mean averaged $2.91\delta$ for a truth of $4\delta$. Dropping 60 undetected effects removes only misses. The numerator stays at 496 while the denominator falls to 740.</p>
      <p>The middle choice uses each method’s own discoveries among strong effects, regardless of sign. That changes the difficulty of the estimation task. The last choice fixes the cells at the Normal model’s discoveries. Wald intervals use half-count adjustments and are available even on tables excluded by the likelihood ratio screen.</p>
      <h3>When does 95% mean 95%?</h3>
      <p>Generate $\gamma$ from the prior and data $Y$ from its likelihood. Let $A$ be the event that $\gamma$ falls inside $I(Y)$. If that interval contains exactly 95% posterior mass, averaging over the joint model gives</p>
      $$\Pr(A)
      =E_Y[\Pr(A\mid Y)]=0.95.$$
      <p>Conditioning on an unusually large <em>true</em> magnitude changes the inner probability. Selecting by observed data alone leaves it intact under the exact model. In 200 restricted GDP simulations, 95% intervals covered 94.9% overall, 61.1% for the eight largest true effects per table, and 94.6% for eight selected using fitted endpoints. Those rankings pick different cells.</p>
      <p>In a separate experiment the paper generated independent Normal population effects given scales, projected their logits, and sampled counts without the additive gradient. On 182 passing tables, full Bayes covered 74,388 of 78,624 interactions (94.6%), compared with 86.7% for mixed-model empirical Bayes. Among the 15,532 strong effects, full Bayes covered 13,561 (87.3%) and mixed-model empirical Bayes covered 13,080 (84.2%). Stricter checks left 179 tables with similar overall coverage.</p>
      <details><summary>How failed fits and uncertainty enter the comparison</summary>
      <p>The median generating scale was 0.197 on the 18 failed tables and 0.607 on the passes. Mixed-model coverage fell to 83.5% including them. Full Bayes coverage is unknown there. For detection the paper instead kept all 200 tables in calibration and assigned zero discoveries to failed fits. Of 131 tables with strong signals, six therefore contributed zero power for full Bayes. Its signed power was 22.7% versus 19.3%, with a paired gain of 3.39 points (95% interval 1.67 to 5.68).</p>
      <p>The original planted comparison checked reported interactions and scales. Checking sampled coordinates too left S2Z GDP fits on all 600 tables and matched POP on 40. At 16 active cells and five counts, POP used 47.5 chain-hours versus 6.4 for S2Z, with zero POP passes. This measures total cost, so it cannot estimate the rate per successful POP fit. In a separate prior comparison at 96 active cells and 25 counts, restricted minus independent GDP power went from −8.67 points on all tables to +9.65 on the 41 jointly scored. Both eligibility and calibration changed.</p>
      <p>Bootstrap the unit that was independently generated. The paper resampled whole tables in pairs across methods, keeping decisions fixed for 2,000 pointwise draws. For paired power differences it resampled within folds and relearned cutoffs on the original grids, with 1,000 draws for the original analyses and 2,000 for the refits. The central 95% of estimates gives the reported interval. No models were refitted inside these resamples.</p></details>`,
    prediction: {
      options: ['Yes, the guarantee transfers to any subset', 'No, the largest effects can be missed more often'], correct: 1,
      hint: 'Which subset is chosen using the observed data, and which requires knowing the truth?',
    },
    check: ['Does 90% interval coverage among all detected effects imply 90% among the largest true effects?', 'No. The second calculation uses information unavailable at selection time. Strong shrinkage can leave the largest effects outside their intervals.'],
  },
  {
    id: 'laboratory',
    scenes: [
      { label: 'Three labs', params: {}, note: 'The two means have the same center, yet the new lab has a much wider interval.' },
      { label: 'Twenty labs', params: { labs: 20 }, note: 'The population interval clears zero while uncertainty about a new lab remains substantial.' },
      { label: 'Dissimilar labs', params: { heterogeneity: 1.25 }, note: 'More variation between labs pulls both centers closer to zero and widens both intervals.' },
    ],
    brief: String.raw`
      <p>The observed contrast averages over the labs in this study. Recover the population contrast by allowing for the average lab effect. For a new lab, add a fresh effect with variance $v_L$. This is the same step we used to <a href="#recover">predict a sixth school</a>.</p>
      <p>In the full Bayesian analysis, the probability of a positive average in the observed labs exceeded 99.9%. For the population mean it was 91.3% and for a new lab it was 77%. The sliders illustrate the mechanism at fixed scales. The study averaged over uncertain scales.</p>`,
    title: 'A fourth laboratory',
    question: 'Will a strain difference travel to another laboratory?',
    source: 'Paper 2 · Fig. 6a–c, Note 5.1, Tables S10–11, Supplementary Fig. 9',
    intro: 'In the mouse study, a genetic knockout increased average fitted activity across three laboratories. A fourth lab could behave differently. Treat the observed average as known for a moment and vary the amount of lab-to-lab variation.',
    tryIt: 'Increase the number of laboratories. Compare how much the two 95% intervals narrow.',
    gesture: 'Drag the observed average to shift both distributions.',
    sum: (p, r) => [
      ['Variance of mean', r.populationMean.sd ** 2], ['Between labs', p.heterogeneity ** 2],
      ['New lab variance', r.newLab.sd ** 2],
    ],
    figure(p, r) {
      const bound = Math.ceil(r.weight + 2 * r.newLab.sd);
      /** @param {number} v */
      const x = v => 240 + 205 * v / bound;
      let marks = line(240, 40, 240, 273, muted, 1.5, '4 4')
        + label(12, 22, 'Observed average') + text(464, 22, fmt(p.difference), 'end')
        + line(35, 47, 445, 47) + line(x(-1), 47, x(1), 47, muted, 3)
        + dot(x(p.difference), 47, 5, ink) + dragX('difference', x(-1), x(1), x(p.difference), 47, 19);
      const rows = [[r.populationMean, blue, 'Population mean'], [r.newLab, orange, 'New lab mean']];
      for (const [i, [d, color, name]] of rows.entries()) {
        const y = 142 + i * 110;
        marks += label(12, y - 55, name) + text(464, y - 55, `P(positive)  ${percent(d.positive)}`, 'end');
        let curve = '';
        for (let j = -80; j <= 80; j++) {
          const z = j / 25;
          if (Math.abs(r.mean + z * d.sd) <= bound) curve += `${curve ? 'L' : 'M'}${x(r.mean + z * d.sd)},${y - 40 * Math.exp(-z * z / 2)} `;
        }
        marks += line(35, y, 445, y) + path(curve, color, 2.5) + line(x(d.lower), y + 8, x(d.upper), y + 8, color, 5)
          + dot(x(r.mean), y + 8, 5, ink);
      }
      for (const tick of [-bound, -bound / 2, 0, bound / 2, bound]) marks += text(x(tick), 292, fmt(tick, 1), 'middle');
      return svg(329, `At fixed scales the population and new lab means share center ${fmt(r.mean)}. Standard deviations are ${fmt(r.populationMean.sd)} and ${fmt(r.newLab.sd)}.`,
        marks + label(240, 318, 'Knockout minus wild type in SD units', 'middle'));
    },
    caption(p, r, brief) {
      const contrast = ' The sliders hold the scales fixed. The paper’s 77% for a new lab averages over their uncertainty and over the fitted contrast.';
      if (brief) return 'The SD is <strong>' + fmt(r.populationMean.sd) + '</strong> for the population contrast and <strong>'
        + fmt(r.newLab.sd) + '</strong> for a fresh lab. The dashed line marks zero.' + contrast;
      return `Both centers are ${fmt(r.mean)}, or ${percent(r.weight)} of the observed average. The bars span <strong>${fmt(r.populationMean.lower)} to ${fmt(r.populationMean.upper)}</strong> for the population mean and <strong>${fmt(r.newLab.lower)} to ${fmt(r.newLab.upper)}</strong> for another lab. Curves use equal peak heights. The dashed line marks zero.` + contrast;
    },
    body: String.raw`
      <h3>Decide which mean you want</h3>
      <p>Crabbe, Wahlsten and Dudek measured log distance travelled by 379 mice in the first 15 minutes of a baseline activity test. The 96 cells cross strain $G$, lab $L$, sex $S$ and shipping $H$. Within each lab, subtract wild type from 5HT1B knockout and average equally over the four sex and shipping combinations. Omitting lab terms in S2Z averages the three observed contrasts. Omitting them after population recovery gives the mean over exchangeable laboratories.</p>
      <p>Write the contrast in lab $j$ as $r+b_j$. At fixed scales let $r\sim N(0,v_0)$ and $b_j\sim N(0,v_L)$ independently. Main effects common to the two strains cancel. Differencing independent strain coefficients doubles variance. Averaging over each binary factor cuts it in half. Thus</p>
      $$v_L=2\tau_{GL}^2+\tau_{GLS}^2+\tau_{GLH}^2
        +\tfrac12\tau_{GLSH}^2.$$
      <p>Delete $L$ from each subscript for $v_0$. The average $d=r+\bar b$ has variance $v_0+v_L/J$ over $J$ labs and covariance $v_0$ with $r$. Other orthogonal contrasts add no information about $r$ at these scales under the Normal prior. Normal conditioning gives</p>
      $$w=\frac{v_0}{v_0+v_L/J},$$
      $$r\mid d,\tau\sim N(wd,wv_L/J).$$
      <p>A new lab adds an independent $b_{J+1}$, increasing variance by $v_L$. For the fitted model, full Bayes (FB) averages over posterior draws of $d$ and scales. Plug-in empirical Bayes (EB) holds scales and intercept fixed at estimates. The display illustrates one conditioning step.</p>
      <h3>Three targets, three answers</h3>
      <p>Both methods assigned over 99.9% probability to a positive observed average. For the population mean, FB and EB gave 91.3% and 98.8%. For a new lab, they gave <strong>77.0% and 89.6%</strong>. Conditional integration, recovery and direct POP sampling agreed within 0.2 percentage points for FB. Halving or doubling prior scales for lab interactions gave 78.3% or 76.9%.</p>
      <details><summary>What if one laboratory behaves differently?</summary>
      <p>A positive average also differs from a positive contrast in <em>every</em> lab. The within-draw minimum was nonpositive in 1,225 of 10,000 FB draws and 1,669 of 20,000 EB Gibbs draws. Leaving out Albany, Edmonton or Portland gave FB probabilities of a positive underlying difference of 86.3%, 67.8% and 59.5%. To predict a measured difference the paper also added individual mouse errors before averaging. Both methods missed the sign in Edmonton but covered all three measured differences. Three labs offer little evidence about long-run calibration.</p></details>
      <details><summary>Predicting another mouse in a familiar cell</summary>
      <p>For mice and <a href="#prism">PRISM</a>, each test observation had a training replicate in its cell. The ten folds used training means and standard deviations to avoid letting test outcomes affect standardized priors. A factorial model with Student $t_5$ errors allows individual outliers. FB averages predictions over effects and scales. EB fixes the intercept and scales by Laplace marginal likelihood and approximates the cell predictor by $N(m,v)$ around the conditional mode. Let $Z$ be a standard normal draw, $s$ the residual scale and $F_5$ the Student CDF. The 40-point Gauss–Hermite rule averages over the uncertainty in the predictor.</p>
      $$\Pr(Y\le y)=E_Z
        F_5\!\left(\frac{y-m-\sqrt v Z}{s}\right).$$
      <p>EB mode sets $v=0$, retaining the mean while narrowing intervals. FB and EB each covered 340 mice with nominal 95% intervals, 335 in common. Root mean squared errors were 0.623 and 0.654 in log distance. Removing eight locally bred 129/SvEvTac mice in Albany from scoring reversed the comparison to 0.556 and 0.549. The log score also reversed. FB led by 9.46 nats for all mice, while EB led by 6.55 nats among the remaining 371. The subgroup was identified after examining errors. One EB fold retained an outer Hessian warning.</p>
      <p>The four applications were chosen after exploration. Table S10 gives the central 95% of score differences across 5,000 paired bootstrap resamples with the fitted predictions held fixed. Repeated timing fits on the full data answer a separate question. No short POP fit passed in 180 attempts. Comparing short S2Z to long POP in ten matched blocks gave 12.97 times the minimum bulk ESS per chain-second. A separate equal-length experiment gave 18.58 on different hardware, with longer runs spreading warmup costs over more draws.</p></details>`,
    prediction: {
      options: ['Yes, the three means would be known', 'No, a new lab adds its own variation'], correct: 1,
      hint: 'Try reducing measurement error without collecting data from another lab.',
    },
    check: ['Would infinitely many mice in these same three labs remove uncertainty about a fourth lab?', 'No. Even if the three contrasts were known exactly, the population mean and the new laboratory deviation would still be uncertain.'],
  },
  {
    id: 'prism',
    scenes: [
      { label: 'Two replicates', params: {}, note: 'Pooling pulls line D below zero despite its positive raw mean.' },
      { label: 'Twice the noise', params: { noise: 2 }, note: 'With noisier measurements the four pooled estimates crowd around the shared mean.' },
      { label: 'Ten replicates', params: { replicates: 10 }, note: 'The extra measurements give line D enough weight to keep its positive sign.' },
    ],
    brief: String.raw`
      <p>A noisy line average gets pulled toward the shared response. With $n$ independent replicates the variance of measurement noise in that average falls to $\sigma^2/n$, so the line’s own data carry more weight.</p>
      <p>A test replicate from a known line benefits from previous measurements of that line. To evaluate predictions for an unseen line, leave all its measurements out together.</p>`,
    title: 'Predicting drug response',
    question: 'How much should a noisy cell line borrow from its neighbors?',
    source: 'Paper 2 · Fig. 6d–f, Notes 5.2 and 5.6, Tables S10 and S12, Extended Data Fig. 9d–e',
    intro: 'For one drug and dose, imagine four cell lines with different average responses. Repeating the experiment can help distinguish measurement noise from real differences between lines.',
    tryIt: 'Increase measurement noise and then add replicates. Watch which line changes sign when the estimates pool.',
    gesture: 'Choose a replicate count to move the pooled estimates.',
    figure(p, r) {
      /** @param {number} v */
      const x = v => 67 + (v + 3) * 90;
      let marks = dot(22, 18, 5, orange) + text(34, 23, 'Raw mean') + dot(151, 18, 5, blue)
        + text(163, 23, 'Pooled') + line(270, 18, 300, 18, ink, 1.5, '4 3') + text(310, 23, 'Shared mean');
      for (const tick of [-3, -2, -1, 0, 1]) marks += line(x(tick), 43, x(tick), 218, tick === 0 ? muted : grid)
        + text(x(tick), 239, fmt(tick, 0), 'middle', muted);
      marks += line(x(r.mean), 43, x(r.mean), 218, ink, 1.5, '4 3');
      for (const [i, value] of r.raw.entries()) {
        const y = 64 + 44 * i;
        marks += label(18, y + 5, String.fromCharCode(65 + i)) + line(x(value), y, x(r.pooled[i]), y, muted, 2)
          + dot(x(value), y, 7, orange) + dot(x(r.pooled[i]), y, 5, blue);
      }
      marks += text(6, 308, 'Replicates', 'start', muted);
      for (let n = 1; n <= 10; n++) {
        const x = 104 + (n - 1) * 39;
        marks += pick('replicates', n, rect(x - 17, 284, 35, 37, p.replicates === n ? ink : grid, 5)
          + text(x, 308, n, 'middle', p.replicates === n ? 'var(--surface)' : ink));
      }
      return svg(328, `Four example cell lines. Weight on each raw mean ${percent(r.weight)}. Pooled estimates ${r.pooled.map((/** @type {number} */ y) => fmt(y)).join(', ')}.`,
        marks + label(240, 266, 'Response in log₂ fold change', 'middle'));
    },
    caption(p, r) {
      return `Each estimate keeps <strong>${percent(r.weight)}</strong> of its own mean and puts ${percent(1 - r.weight)} on the shared estimate of ${fmt(r.mean)}. Line D moves from +0.40 to ${fmt(r.pooled[3])}.`;
    },
    body: String.raw`
      <h3>Combine two precisions</h3>
      <p>In the simpler Gaussian model, a line has true response $m_i\sim N(\mu,\tau^2)$ and its average over $n_i$ measurements has distribution $N(m_i,s^2/n_i)$. Completing the square in $m_i$ adds prior precision $1/\tau^2$ and data precision $n_i/s^2$. The fraction from data is</p>
      $$w_i=\frac{\tau^2}{\tau^2+s^2/n_i},$$
      $$E[m_i\mid\bar y_i,\mu]=w_i\bar y_i+(1-w_i)\mu.$$
      <p>The example fixes both scales and uses $\mu\sim N(0,25)$. Each raw mean has variance $\tau^2+s^2/n$ around $\mu$. With four equally replicated lines, replace $\mu$ above by the grand mean multiplied by $25/[25+(\tau^2+s^2/n)/4]$. The paper integrates both scales by Gauss–Legendre quadrature after integrating the means analytically.</p>
      <h3>What does a test observation test?</h3>
      <p>PRISM supplied 11,670 measurements of 15 cyclin-dependent kinase inhibitors in 36 lines at eight dose ranks. Every drug–line–dose combination had two or three measurements. The <a href="#laboratory">factorial Student models</a> used all seven terms, allowing nonmonotone dose responses. Gaussian full Bayes (FB) pooled lines separately within each drug and dose. This changes both the error distribution and what gets pooled.</p>
      <p>All ten folds favored the simpler Gaussian model by root mean squared error. Overall it gave 0.719 versus 0.736 for Student FB, 0.739 for Student empirical Bayes (EB) and 0.814 for cell means. Student FB and EB both covered about 94.1% of observations. Fixing the EB effects at their modes reduced coverage to 92.28% without moving the mean.</p>
      <p>Every test cell had a training replicate. Even holding out each of 38 detection plates allowed related plates in training. The released ComBat corrections could couple folds. These checks address replication within a processed screen. The paired bootstrap kept each drug–line pair together but ignored further dependence through shared drugs, lines and plates.</p>
      <h3>Does an unusual response recur?</h3>
      <p>Project training estimates onto the three-way interaction. For each call with at most 5% posterior sign risk and a test measurement, subtract a training regression prediction using only main effects and pairs from that measurement. Does the residual agree in sign with the call? Of 3,560 FB calls only 567 were checkable. Matching FB and EB within fold by sign certainty, sharing tied places fractionally, gave <strong>77.59% and 76.27%</strong> agreement on 531 calls each. Even a correct call can disagree with a noisy residual. The unpooled alternative used pooled-error t tests with Benjamini–Hochberg at 10%.</p>
      <details><summary>Separate prediction gains from timing gains</summary>
      <p>Full-data timing gave S2Z 17.4 times the minimum effective sample size per chain-second and 32.4 times per leapfrog in five passing PRISM pairs. Rerunning and checking individual effects left two pairs with gains of 16.81 and 35.09.</p>
      <p>In another comparison the paper replaced Normal interactions of order three and above with restricted GDP, matching expected log norms. This changes five mouse terms and one genotype by location by year term for 1,544 Iowa oat plots in 510 cells. The rapeseed trial contributes 288 yields in 72 cells. Six genotypes were grown in four locations over three years with four replicates per cell. Only the three-way interaction receives the sparse prior in each crop. Higher-order variance still contributes to each lower-order scale. The <a href="#shed">conditional recovery argument</a> still applies.</p>
      <p>Changing just the interaction prior from Normal to restricted GDP gave small gains in held-out log score under Student errors. The gains were +1.98 (SE 2.88) for mice, +1.18 (SE 1.40) for oats and +0.74 (SE 0.90) for rapeseed. Each gain was smaller than its estimated standard error. In these comparisons test observations contributed to standardization. Keeping the interaction model fixed and switching from Gaussian to Student errors improved log score on all three datasets, drug response and <a href="#nhanes">blood pressure</a>.</p>
      <p>The comparison model matters. For oat yields with Student errors, sparse full Bayes gained 65.37 log score units (SE 10.64) over the best fixed-effects alternative scored in every fold, but just 2.22 (SE 2.07) over empirical Bayes. For mice these differences were −1.31 (SE 11.80) and +11.26 (SE 8.57).</p>
      <p>Now hold the model fixed and change coordinates. With the same restricted GDP prior and Student errors, minimum bulk ESS per retained leapfrog improved by factors of 4.71, 1.66 and 52.75 for mice, oats and rapeseed. Against POP with independent GDP cells the corresponding ratios were 3.84, 1.61 and 29.64. That second comparison changes the model. Faster sampling alone says little about prediction.</p></details>`,
    prediction: {
      options: ['Hold out one well from each line', 'Repeat measurements in every line', 'Hold out every measurement of the test line'], correct: 2,
      hint: 'Would a training replicate tell the model something about the supposedly unseen line?',
    },
    check: ['What would be needed to evaluate prediction for a previously unseen cell line?', 'Withhold every measurement for that line, prevent leakage through preprocessing and predict its new line effects. The within-cell folds cannot answer that question.'],
  },
  {
    id: 'shed',
    scenes: [
      { label: 'Income gap', params: {}, note: 'The two conditional bars show a gap of about 15 percentage points.' },
      { label: 'Common shift', params: { shift: 2 }, note: 'The low-income group now dominates the joint table while both conditional bars stay fixed.' },
      { label: 'Equal odds', params: { shift: 2, interaction: 0 }, note: 'The conditional risks now agree even though the groups have very different shares of the joint table.' },
    ],
    brief: String.raw`
      <p>Within one income group, dividing the probability of being unable to pay by the probability of that income group cancels any common multiplier. Adding the same shift to both logits therefore leaves the conditional risk unchanged.</p>
      <p>An income-by-response interaction changes the odds within a group. To predict the measured gap in a new survey, allow for sampling noise on both sides. Its standard deviation falls like $1/\sqrt n$ for equal group sizes.</p>`,
    title: 'A gap in household finances',
    question: 'Which parts of a joint model matter for a conditional prediction?',
    source: 'Paper 2 · Fig. 6g–i, Note 5.3, Table S10, Supplementary Fig. 8',
    intro: 'The SHED survey asked whether people could cover an emergency expense of 400 dollars. In this simplified example each income group has two outcomes. A joint model assigns probability to all four combinations. We want the risk of being unable to pay within each group.',
    tryIt: 'Shift both low-income logits together. Then change only the log odds of being unable to pay.',
    gesture: 'Tap the upper bars to shift income shares or the lower bars to change the odds.',
    figure(p, r) {
      let marks = rect(13, 10, 14, 14, blue, 3) + text(35, 23, 'Can pay')
        + rect(145, 10, 14, 14, orange, 3) + text(167, 23, 'Unable to pay')
        + label(13, 58, 'Joint share of all respondents')
        + label(13, 181, 'Conditional on income');
      for (const [i, g] of r.groups.entries()) {
        for (const j of [0, 1]) {
          const y = 85 + 38 * i + 123 * j;
          const [no, yes] = j ? [1 - g.unable, g.unable] : g.joint;
          marks += pick(j ? 'interaction' : 'shift', j ? (p.interaction === 0 ? 1 : 0) : (p.shift === 0 ? 2 : 0),
            rect(4, y - 18, 470, 36, 'transparent') + text(13, y + 5, i ? 'High' : 'Low') + rect(66, y - 10, 266, 20, grid)
            + rect(66, y - 10, no * 266, 20, blue) + rect(66 + no * 266, y - 10, yes * 266, 20, orange)
            + text(465, y + 5, j ? `${percent(yes)} unable` : `${percent(no + yes)} total`, 'end'));
        }
      }
      return svg(269, `Low and high income groups. Unable to pay within group ${percent(r.groups[0].unable)} versus ${percent(r.groups[1].unable)}.`, marks);
    },
    caption(p, r) {
      return `Each full track represents 100%. Low income accounts for ${percent(r.groups[0].joint[0] + r.groups[0].joint[1])} of the joint table. Low minus high gives a gap of <strong>${fmt(100 * r.gap, 1)} percentage points</strong>. For ${p.respondents} new responses per group the gap’s sampling SD is ${fmt(100 * r.sd, 1)} points, holding probabilities fixed.`;
    },
    body: String.raw`
      <h3>Cancel the common terms</h3>
      <p>For covariate combination $x$, let 1 mean unable to pay. Divide the joint probability of $(1,x)$ by the sum for the two outcomes. The softmax normalizer cancels, leaving</p>
      $$p_x=\Pr(1\mid x)=
        \frac{1}{1+\exp(\eta_{0,x}-\eta_{1,x})}.$$
      <p>Any term omitting the response appears in both logits and disappears from this difference. The example starts the high-income logits at $(0,-2)$. The low-income pair is $(a,a-2+b)$. Only $b$ changes the conditional gap. With $m$ people per group, independent binomial responses give the gap variance $\sum_g p_g(1-p_g)/m$. The study simulated a response table per posterior draw at the actual held-out covariate totals, carrying fitted uncertainty too.</p>
      <h3>Change five priors and keep recovery</h3>
      <p>The 2024 survey supplied 12,226 responses after exclusions. The $2\times7\times5\times3\times4$ response, income, education, tenure and age table had 256 empty cells. All 31 nonconstant terms entered the joint model. Five blocks involve the response and at least three covariates, with 324 contrast coordinates altogether.</p>
      <p>At fixed scales $v$, let $p_0(u\mid v)$ be the Gaussian population prior. Its contrast blocks $q_S=(Hu)_S$ are independent with densities $f_S$. To replace five with restricted GDP densities $g_S$, use</p>
      $$p(u\mid v)=p_0(u\mid v)
        \prod_{S\in\mathcal G}\frac{g_S(q_S\mid v)}{f_S(q_S\mid v)}.$$
      <p>Integrating first over omitted directions leaves the product of the $f_S$ and the displayed ratios. Each replaced factor becomes a normalized $g_S$, proving the joint prior integrates to one. Conditional on the contrasts and scales those ratios are constant, so they cancel from the conditional density. Gaussian recovery, including restoration of the common shift, still works.</p>
      <details><summary>How did the authors match the five prior scales?</summary>
      <p>Each GDP scale $c_S\sqrt{\omega_S}$ incorporates supersets through the Gaussian contrast variance $\omega_S$. Matching the conditional expected log norm gives $c_S$ of 2.083, 1.917, 2.187, 2.317 and 2.522 when omitting age, tenure, education, income or nothing, respectively. Independent GDP population cells would specify a different prior.</p></details>
      <h3>Score a gap, then inspect who drives it</h3>
      <p>Within education and tenure groups, subtract the percentage unable to pay at incomes of at least 100,000 dollars from that below 25,000 dollars. Across 100 splits with 3,000 training respondents, 1,444 gaps had both extremes represented. GDP full Bayes (FB) and plug-in empirical Bayes (EB) covered 94.18% and 90.37% with 95% predictive intervals. Root mean squared error using medians from fitted joint probabilities favored EB, 15.09 versus 17.17 points. EB also had the better individual log score. It fixed estimated interaction variances and sampled effects at those values.</p>
      <p>A 95% interval score adds 40 times the distance outside the interval to its width. Lower is better. A single subgroup with frequent, large misses can outweigh modest gains across the others. Here, excluding one group after seeing the results reversed the ranking.</p>
      <details><summary>Which subgroup changed the score?</summary>
      <p>Among graduate degree holders living rent-free, observed gaps averaged −18.1 points across 96 splits, versus predictive medians averaging +17.8 for FB and +12.1 for EB. FB covered 82 gaps and EB 45. Excluding this subgroup post hoc changed the overall FB minus EB score difference from −4.47 to +6.81. These unweighted, exploratory comparisons describe respondents. Resampling overlapping splits measures variation from splitting one survey.</p></details>
      <details><summary>Check sensitivity and computational cost</summary>
      <p>At 6,000 training respondents, 1,384 gaps were defined. GDP FB and EB coverage rose to 95.01% and 92.85%. Gaussian priors with lognormal scales performed similarly to GDP, while half-Normal scales with the same median narrowed intervals. Across four gap families and two training sizes the paper also compared raw proportions and logistic alternatives. Requiring near-nominal coverage and improved score relative to split Monte Carlo error favored GDP in nine of 24 comparisons, including one of eight against EB.</p>
      <p>Matched GDP timing used the first five splits per size. S2Z and POP passed on five and three splits at 3,000, then three and two at 6,000. Minimum ESS per chain-second favored S2Z by 10.01 and 5.74 on the paired splits. One empty cell differed by −4.11 combined Monte Carlo standard errors, then +0.71 on longer independent runs. Original timings were retained. In a separate rerun both Stan programs wrote all population effects. After one S2Z fit diverged, the ratios were 9.49 at 3,000 and 7.08 at 6,000 on two remaining pairs per size. A separate comparison changed the prior to independent GDP population cells on the POP side. At least one implementation passed on only two of ten splits, versus nine for restricted GDP in S2Z. On one pair per training size, the ratios per chain-second were 6.77 and 7.70. These comparisons change both the model and the coordinates. The <a href="#benchmarks">six-factor survey</a> shows what happens when no matched pair passes.</p></details>`,
    prediction: {
      options: ['No, the common factor cancels', 'Yes, changing income shares must change both odds'], correct: 0,
      hint: 'Move both low-income logits together and inspect the conditional bars.',
    },
    check: ['Does a term for income alone directly change the fitted conditional odds at fixed coefficients?', 'No. It shifts both outcome logits equally. It can still influence the fitted joint distribution and the composition of a pooled subgroup.'],
  },
  {
    id: 'nhanes',
    scenes: [
      { label: '60% older', params: {}, note: 'The older group gets enough weight to make the gradient more negative for women than for men.' },
      { label: '20% older', params: { older: 20 }, note: 'The weighted gradients coincide even though the two age groups show opposite differences.' },
      { label: 'All younger', params: { older: 0 }, note: 'Giving all the weight to younger adults reverses the sign of the original comparison.' },
    ],
    brief: String.raw`
      <p>First calculate the education gradient within each age group. Then give women and men the same age weights. A difference that reverses across ages can change sign as the common weight $w$ changes.</p>
      <p>Compute the difference within each joint draw to keep the dependence among estimates. Individual prediction also includes person-to-person noise, which can mask uncertainty in this group contrast. As in the <a href="#sweep">five schools</a>, decide whose average you want first.</p>`,
    title: 'Comparing blood pressure gradients',
    question: 'What can an accurate prediction for one adult miss?',
    source: 'Paper 2 · Fig. 6j–l, Note 5.5, Table S10, Extended Data Fig. 9',
    intro: 'Consider a difference of differences. Within each sex, subtract mean blood pressure at less than high school from the college mean. Then compare those two education gradients. These illustrative means use two age strata and one survey cycle.',
    tryIt: 'Move from an entirely younger to an entirely older reference population. Find the mix where the two gradients agree.',
    gesture: 'Drag the blue dot for older women or tap an age group to give it all the weight.',
    figure(p, r) {
      let marks = label(13, 20, 'College minus less than high school (mmHg)');
      /** @param {number} value */
      const x = value => 405 + value * 24;
      for (const tick of [-10, -8, -6, -4, -2, 0, 2]) marks += line(x(tick), 47, x(tick), 232, tick ? grid : muted)
        + text(x(tick), 254, fmt(tick, 0), 'middle', muted);
      for (const [i, name] of ['Younger', 'Older', 'Weighted'].entries()) {
        const top = 62 + i * 68;
        const w = i === 2 ? r.women.gradient : r.means.women[i][1] - r.means.women[i][0];
        const m = i === 2 ? r.men.gradient : r.means.men[i][1] - r.means.men[i][0];
        const row = label(10, top + 16, name) + line(x(w), top, x(m), top + 22, muted, 2)
          + dot(x(w), top, 6, blue) + rect(x(m) - 5, top + 17, 10, 10, orange);
        marks += i < 2 ? pick('older', i * 100, rect(4, top - 15, 470, 52, 'transparent') + row) : row;
        if (i === 1) marks += dragX('change', x(-11), x(-1), x(w), top, 17);
      }
      return svg(302, `Weighted gradients of ${fmt(r.women.gradient)} mmHg in women and ${fmt(r.men.gradient)} in men.`,
        marks + dot(133, 282, 6, blue) + text(146, 287, 'Women') + rect(274, 277, 10, 10, orange) + text(292, 287, 'Men'));
    },
    caption(p, r) {
      return `With ${p.older}% weight on older adults, the education gradient is ${fmt(r.women.gradient)} mmHg for women and ${fmt(r.men.gradient)} for men. Women minus men gives <strong>${fmt(r.contrast)} mmHg</strong>.`;
    },
    body: String.raw`
      <h3>Use the same weights on both sides</h3>
      <p>For each sex $s$ and race and ethnicity group $g$, take the difference between college and less than high school cell means within age $a$ and cycle $c$. Average those differences using a common distribution with $\sum_{a,c}w_{ac}=1$.</p>
      $$\begin{gathered}
        \Delta_{asgc}=\mu_{asg,\mathrm{college},c}-\mu_{asg,\mathrm{low},c},\\
        D_{sg}=\sum_{a,c}w_{ac}\Delta_{asgc}.
      \end{gathered}$$
      <p>Compute $D_{\mathrm{women},g}-D_{\mathrm{men},g}$ within each posterior draw. At the default settings, the younger difference is $(-2)-(-3)=1$ and the older difference is $(-6)-(-2)=-4$. The common mix gives $0.4(1)+0.6(-4)=-2$ mmHg. Terms without both sex and education cancel. For a linear contrast $a^\top\mu$, uncertainty depends on $a^\top\Sigma a$, including covariance among cell means. Separate intervals for the cells cannot tell you that covariance.</p>
      <h3>Prediction for survey participants</h3>
      <p>NHANES 2011–2018 supplied one to four readings per adult, averaged for 20,762 adults. Splitting each of 512 cells across two halves gave each training sample 10,381 people. To ensure direct means and representation in both halves, the analysis pooled non-Hispanic Asian adults with other or multiracial adults, losing the distinction between those gradients. The model itself permits empty cells.</p>
      <p>The main analysis used Student $t_5$ errors to allow unusually high or low pressures. Full Bayes (FB) and plug-in empirical Bayes (EB) both had root mean squared error 16.48 mmHg. Their 95% predictive intervals covered 94.90% and 94.89% of adults. That apparent agreement hides an asymmetry. For FB, 891 adults were above the upper limit and only 167 were below the lower limit.</p>
      <details><summary>How can a model with larger squared errors predict better?</summary>
      <p>Squared error scores the center of a prediction. Log score rewards putting probability density where the measurements land. With Gaussian errors the root mean squared error fell to 16.42 mmHg for both approaches. But the heavier Student tails helped FB gain 389 and 362 log units on the two held-out halves, holding the interaction model fixed.</p>
      <p>Each training half supplied the center and scale. FB averaged the $t_5$ CDF over 4,000 posterior draws before inverting it. Plug-in EB estimated scales by Laplace-approximated marginal likelihood. It held those scales fixed and integrated the CDF over a Normal approximation to the cell means with 48-point Gauss–Hermite quadrature. The optimizer warned about the scale Hessians, which these conditional intervals do not use. The separate Gaussian analysis used restricted maximum likelihood (REML) for EB.</p></details>
      <h3>Inference about groups</h3>
      <p>Similar predictions for individuals can mask differences in uncertainty about groups. In two of four groups, the 95% interval for the education gradient in women minus the gradient in men lay entirely below zero. Interpreting these unweighted fits beyond the sample requires assumptions about who participates and whose measurements are missing.</p>
      <details><summary>Compare the fitted gradients with a direct survey analysis</summary>
      <p>The authors pooled 20,000 draws across five Student $t_5$ fits. They fitted cell means without weights, then used the examination-weighted age and cycle frequencies of 21,622 adults with recorded education. FB estimated the difference in gradients at −2.18 mmHg (95% interval −4.18 to −0.34) for Hispanic adults and −2.80 (−4.75 to −1.02) for non-Hispanic White adults. The other two intervals included zero.</p>
      <p>A direct survey analysis used weighted cell means and estimated variance from contributions grouped by sampling unit and centered within strata. Its corresponding estimates were −4.19 and −3.67. Both approaches hold standardizing weights fixed and assume ignorable nonresponse within cells. Generalizing the unweighted fits also requires ignorable selection for mean pressure within cells. These gradients describe exploratory associations.</p></details>
      <h3>Check coverage where the answer is known</h3>
      <p>For this separate experiment, the authors used Gaussian errors and simulated 200 datasets per scale setting using observed cell sizes. At each cell, simulate the mean and within-cell sum of squares independently.</p>
      $$\begin{aligned}
        \bar Y_c&\sim N(\eta_c,\sigma^2/n_c),\\
        \mathrm{SS}_c&\sim\sigma^2\chi^2_{n_c-1}.
      \end{aligned}$$
      <p>Standardize and refit each dataset, then average the fraction of four group intervals containing their true contrasts. At REML generating scales FB covered 96.88% versus 91.38% for plug-in REML. At posterior median scales coverage was 95.75% versus 88.75%. In one replicate per setting REML set every variance involving both sex and education to zero. All four intervals collapsed to zero width and missed. The simulations assess parameter coverage under the Gaussian model, a different question from predicting observed adults.</p>
      <details><summary>Which fits entered timing?</summary>
      <p>With Student errors, S2Z passed in all five seed blocks and POP in two. On those <a href="#benchmarks">two qualifying pairs</a>, S2Z yielded 55.76 times the minimum bulk ESS per chain-second and 68.42 times as much per leapfrog. Adding the 1,875 population effects and the four differences in gradients to the checks left the minimum unchanged.</p>
      <p><a href="#refresh">Refreshing</a> all POP attempts before selection admitted a third pair. The ratios rose to 60.14 and 69.96 entirely because the set of pairs changed. With Gaussian errors four pairs passed, giving ratios of 176.43 and 136.01. Only compare coordinates within a given error model.</p></details>
      <h3>From five schools to 512 cells</h3>
      <p>In the <a href="#sweep">first experiment</a>, changing the number of pupils changed the pupil average while the fitted school means stayed put. Here the age weights play the same role. You can change the answer simply by changing whom the question is about.</p>
      <p>For a contrast of fitted cells, apply the chosen weights to each joint draw. For a <a href="#laboratory">new laboratory</a> or a <a href="#recover">new school</a>, go one step further. Recover the shared population effects conditional on the fit, then draw the variation unique to the new setting. The zero-sum constraint gives us convenient coordinates. The target of prediction tells us which uncertainty to put back.</p>`,
    prediction: {
      options: ['Individual coverage guarantees contrast coverage', 'Individual noise can hide uncertainty in the group means'], correct: 1,
      hint: 'Which sources of noise disappear when you take the difference of two fitted averages?',
    },
    check: ['Why can a model predict individual pressure well but give intervals for a contrast that are too narrow?', 'A new observation includes residual noise. A contrast of group means cancels many shared effects and depends on a few variance components. Treating those uncertain scales as fixed can matter far more for the contrast.'],
  },
];
