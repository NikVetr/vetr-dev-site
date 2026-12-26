import { fmt } from './figure.js';
import * as figures from './theory-figures.js';

/** @type {import('./lesson.js').Lesson[]} */
export const lessons = [
  {
    id: 'margins',
    scenes: [
      { label: 'One gain', params: {}, note: 'Two of the six points remain in A1 after accounting for the treatment and site.' },
      { label: 'One loss', params: { cell: 'B3', change: -6 }, note: 'A six-point loss for B gives A a positive interaction at the same site without changing its score.' },
      { label: 'Four corners', params: { pattern: 'balanced' }, note: 'The other three changes cancel both margins, so all six points survive in A1.' },
    ],
    gesture: 'Select a cell in either table to move the change.',
    brief: String.raw`
      <p>An interaction is what is left after accounting for the treatment and the site. Subtract both averages from a cell and put the grand average back once, since we subtracted it twice.</p>
      <p>The result $y_{ij}-\bar y_{i\cdot}-\bar y_{\cdot j}+\bar y$ sums to zero along either axis. An alternating rectangle already has zero margins, so the entire change survives.</p>`,
    title: 'Finding the interaction',
    source: 'Paper 2 · Fig. 1c, Notes 1.1–1.2 and 4.1',
    question: 'If one cell changes, how much is interaction?',
    intro: 'Two treatments, A and B, are tested at three sites. Suppose the score for A at site 1 rises by six points. That also raises the average for A, the average for site 1 and the overall average. How much of the six is unique to their pairing?',
    tryIt: 'Move the change to another cell. Then choose Four corners. Watch the row and column averages as you vary the score.',
    figure: figures.margins,
    sum(p, r) {
      const { row, column } = r;
      return [
        ['Additive prediction', r.rowMeans[row] + r.columnMeans[column] - r.grand],
        ['Interaction', r.interaction[row][column]], ['Cell ' + p.cell, r.cells[row][column]],
      ];
    },
    caption(p, r) {
      const v = r.interaction[r.row][r.column];
      if (!p.change) return 'All scores are unchanged. Choose a nonzero change to see which parts of the table move.';
      const message = p.pattern === 'single'
        ? 'Only a third of the change remains in that cell after removing the averages. The other five interaction entries move too.'
        : 'Opposite changes at the other corners cancel each row and column average. The entire change is interaction.';
      return 'In cell <strong>' + p.cell + '</strong> the interaction changes by <strong>' + fmt(v) + '</strong>. '
        + message + ' The outlined cells show the same treatment and site in both tables.';
    },
    body: String.raw`
      <h3>Rebuild one cell</h3>
      <p>Each number in the left table is a change from an earlier score. At the initial settings the row average for A increases by $6/3=2$, the average for site 1 by $6/2=3$ and the grand mean by $6/6=1$. Measure each main effect relative to that grand mean. The row contributes $2-1=1$, the site contributes $3-1=2$, and the remaining $6-1-1-2=2$ is the interaction.</p>
      <p>Now look at B at site 1. Its score never moved. The additive prediction for its change is $1+(-1)+2=2$. Its interaction must contribute $-2$ to keep the total at zero. That is how a change in one cell can affect a whole table of interactions.</p>
      <h3>Subtract each margin once</h3>
      <p>For an $R$ by $C$ matrix $Y$ of fitted means, put $g=\bar Y_{\cdot\cdot}$. Let $a_i=\bar Y_{i\cdot}-g$ and $b_j=\bar Y_{\cdot j}-g$. The residual after subtracting these additive terms is</p>
      $$\begin{aligned}
        D_{ij}&=Y_{ij}-g-a_i-b_j\\
              &=Y_{ij}-\bar Y_{i\cdot}-\bar Y_{\cdot j}+g.
      \end{aligned}$$
      <p>The last $+g$ restores the mean subtracted twice. Averaging over any row or column gives zero. Because the operation is linear, it works just as well on changes in scores. Every average here gives equal weight to each level, even if some cells have more observations.</p>
      <details><summary>Why this is an orthogonal projection</summary>
        <p>Write $P_k=I_k-\mathbf1\mathbf1^\top/k$. Multiplying on the left subtracts the mean of each column, and multiplying on the right subtracts the mean of each row. Thus $D=P_R Y P_C$. Both factors are symmetric and idempotent. Repeating the operation leaves $D$ unchanged.</p>
        <p>The inner product of $D$ with any additive table is zero. Group the products first by row and then by column.</p>
        $$\begin{gathered}
          \sum_{ij}D_{ij}(u_i+v_j)\\
          =\sum_i u_i\sum_jD_{ij}+\sum_j v_j\sum_iD_{ij}=0.
        \end{gathered}$$
        <p>For a change $h$ in a single cell the projected change at that cell is $h(1-1/R)(1-1/C)$. In our table that is $h/3$. There are only $(R-1)(C-1)=2$ independent interaction coordinates among six entries.</p>
      </details>
      <h3>Make an interaction without moving any averages</h3>
      <p>Four corners adds $h$ to the selected cell and subtracts $h$ from the other treatment at the same site. The next site, wrapping from 3 to 1, takes the opposite pair. Both sets of margins stay fixed. This is the two-dimensional version of the <a href="#signals">alternating cube</a>.</p>
      <p>The table tells us exactly how to decompose the fitted grid. A separate question remains. Would A still outperform B at a <a href="#row-split">new site</a>?</p>`,
    prediction: {
      options: ['Three points at each site', 'None', 'Six points at each site'], correct: 1,
      hint: 'An interaction measures how a treatment difference changes across sites.',
    },
    check: [
      'If A improves by the same six points at every site and B stays put, how much interaction is left?',
      'None. The grand mean rises by three, the row effects move by plus and minus three, and the site effects stay fixed. Together these reproduce every change.',
    ],
  },
  {
    id: 'row-split',
    scenes: [
      { label: 'Five settings', params: {}, note: 'The expected population contrast is just over half the observed difference.' },
      { label: 'One setting', params: { columns: 1 }, note: 'With only one setting, its interaction can explain most of the difference.' },
      { label: 'Thirty settings', params: { columns: 30 }, note: 'The population interval tightens, but a fresh interaction keeps the predictive interval wide.' },
    ],
    gesture: 'Drag either of the two dots to divide the fixed contrast.',
    brief: String.raw`
      <p>The observed treatment contrast is the population contrast plus the average interaction across the settings we happened to use. If individual interactions have variance $v$, averaging over $J$ independent settings leaves variance $v/J$.</p>
      <p>More measurements in the same settings help estimate the sum. More settings help separate the pieces. Predicting a fresh setting adds back a whole new interaction.</p>`,
    title: 'A new setting',
    source: 'Paper 2 · Fig. 1c, Note 1.1',
    question: 'How much of an observed difference will travel to a new setting?',
    intro: 'In the starting example with five settings, the difference between two treatment means divided by $\\sqrt 2$ is 1.3. Even with perfect measurements, the settings themselves might happen to favor one treatment. Which part of that difference will persist?',
    tryIt: 'Move the row effect and watch its partner. Then increase the number of settings while keeping the observed contrast fixed.',
    figure: figures.rowSplit,
    sum: (p, r) => [['Row effect', r.row], ['Mean interaction', r.interaction], ['Fitted contrast', r.d]],
    caption(p, r) {
      return 'The dots split 1.30 between the treatments and their interactions with these settings. Bars show central 95% intervals around the marked means. A new setting has mean ' + fmt(r.mean, 3) + ' and a <strong>' + fmt(100 * r.probabilityPositive, 1) + '%</strong> chance of a positive contrast.';
    },
    body: String.raw`
      <h3>What did the table identify?</h3>
      <p>In the <a href="#sweep">five schools</a>, the average school effect could masquerade as the population intercept. In a table the same ambiguity occurs in every row and column. An interaction describes how a treatment difference changes across settings. Its average over the settings we happened to observe can look like a treatment effect.</p>
      <p>Write a cell mean as $\eta_{ij}=\mu+\alpha_i+\beta_j+\xi_{ij}$ for treatment $i$ and setting $j$. Subtract the row and column means and add back the grand mean. Only the doubly centered part of the interaction survives,</p>
      $$\xi_{ij}-\bar\xi_{i\cdot}-\bar\xi_{\cdot j}+\bar\xi_{\cdot\cdot}.$$
      <p>The row averages of $\xi$ have gone into the fitted row effects. Take a unit contrast $w$, for instance $(1,-1)/\sqrt 2$. Its entries sum to zero, so the intercept and setting terms drop out of the contrast of row means.</p>
      $$d=\sum_i w_i\bar\eta_{i\cdot}
          =\underbrace{w^\top\alpha}_{r}
          +\underbrace{\sum_iw_i\bar\xi_{i\cdot}}_{h}.$$
      <h3>Allocate the observed sum</h3>
      <p>Suppose the row and interaction entries have independent zero-mean Normal priors with variances $v_r$ and $v_i$. Since $\sum_i w_i^2=1$, the population contrast $r$ has variance $v_r$. The average over $C$ independent settings gives $h$ variance $v_i/C$. Knowing $d$ fixes $h=d-r$. Twice the negative log density, up to a constant, becomes</p>
      $$\frac{r^2}{v_r}+\frac{C(d-r)^2}{v_i}
        =\frac{(r-m)^2}{v}+\text{constant},$$
      $$m=\frac{Cv_r d}{Cv_r+v_i},\qquad v=\frac{v_rv_i}{Cv_r+v_i}.$$
      <p>Thus $r\mid d$ is Normal with mean $m$ and variance $v$. Its covariance with $h$ is $-v$. Independent draws from the two conditional marginals would give their sum variance $2v$, even though its value is known exactly.</p>
      <h3>Predict one more setting</h3>
      <p>Keep $r$ and draw a fresh interaction contrast of variance $v_i$. With $C=5$, $v_r=0.4$ and $v_i=1.8$, the predictive mean is 0.684 and variance $0.189+1.8$. This is a prediction of a mean contrast. Predicting an individual observation would also require its measurement noise.</p>
      <p>With noisy data or unknown scales, repeat at each posterior draw. The total variance of $r$ is $E(v\mid Y)+\operatorname{Var}(m\mid Y)$. Keeping only the means loses the first term. Average the Normal predictive CDFs to get a full prediction, or transform simulated draws through a nonlinear link before averaging responses.</p>`,
    prediction: {
      options: ['Yes, exact measurements fix every contribution', 'No, the same settings can still favor one treatment'], correct: 1,
      hint: 'Think of the sum of two uncertain quantities. Knowing the sum fixes how many of them separately?',
    },
    check: ['Would infinitely many observations in the same five settings make the two upper bars collapse?', 'Even exact cell means leave the split uncertain. Sampling additional exchangeable settings reduces the variance of the average interaction.'],
  },
  {
    id: 'tensor',
    scenes: [
      { label: 'First axis', params: {}, note: 'Twelve copies give the main effect 60% of the correction even though the source variances are equal.' },
      { label: 'Grand mean', params: { block: 'mean' }, note: 'All eight sources contribute to the constant, including the highest-order interaction.' },
      { label: 'Three-way contrast', params: { block: '123' }, note: 'Only the three-way source can vary along every axis, so the fitted coordinate fixes its contribution exactly.' },
    ],
    gesture: 'Choose a block to see which sources contribute to it.',
    brief: String.raw`
      <p>The $2\times3\times4=24$ cells each get one prediction. For population coefficients each axis can also be absent, so there are $3\times4\times5=60$ coefficients. A main effect on axis 1 repeats across $3\times4=12$ cells. These are the “copies” in the chart. At equal source variances it takes $12/(12+4+3+1)=60\%$ of the correction.</p>
      <p>Rotate each axis into an average and a set of differences. An effect can contribute to a fitted difference only if it contains all the axes of that difference. Averaging across its other axes can hide where it came from.</p>
      <p>To recover the Gaussian sources at fixed scales, draw each one from its prior. Find the gap between their sum and the fitted value $q$. Give each source its share of the gap in proportion to its variance. The corrected sum is exact, and the random starting values keep the remaining uncertainty.</p>`,
    title: 'Sources of a contrast',
    source: 'Paper 2 · Eqs. 1–3, Notes 1.2–1.3, 1.5 and 2.1, Table S1',
    question: 'How can 24 fitted coordinates recover 60 population coefficients?',
    intro: 'In a 2 × 3 × 4 table, a contrast on axis 1 can arise from the main effect, two pairwise interactions and the three-way interaction. Each row below contributes to one selected coordinate. A fresh prior draw rarely adds up to the fitted value.',
    tryIt: 'Change the draw number. Then switch from axis 1 to axes 123 and see which sources can still contribute.',
    figure: figures.tensor,
    sum: (p, r) => [['Prior sum', p.q - r.discrepancy], ['Correction', r.discrepancy], ['Fitted coordinate', p.q]],
    caption(p, r) {
      return (r.dimensions === 1 ? 'The one coordinate in this block has variance ' : 'Each of the ' + r.dimensions + ' coordinates in this block has variance ') + '<strong>' + fmt(r.omega) + '</strong>. ' + (r.contributions.length === 1 ? 'One source takes the entire correction.' : 'The prior variance shares divide up the correction, so all the adjusted values together give ' + fmt(p.q) + ' before rounding.');
    },
    body: String.raw`
      <h3>Expand, then rotate</h3>
      <p>A <strong>source</strong> $u_T$ assigns a population effect to each combination of levels on axes in $T$. The intercept uses no axes. Each axis offers one more choice than it has levels, since a source may omit it. This gives $3\times4\times5=60$ population entries but only $2\times3\times4=24$ cells. For example, each entry of the first main effect has $3\times4=12$ copies. Collect these arrays into $u$. The matrix $A$ repeats each array over its missing axes and adds the contributions to give all cell predictors $\eta=Au$.</p>
      <p>On each axis $j$, use the unit constant $e_j=\mathbf1/\sqrt{n_j}$ and orthonormal contrasts $Q_j$ perpendicular to it. Multiply these basis vectors across axes, using contrasts on a subset $S$ and constants elsewhere. The resulting block $B_S$ has $k_S=\prod_{j\in S}(n_j-1)$ columns. Each fitted block $B_Sq_S$ sums to zero along <em>every</em> axis in $S$ with all other indices fixed.</p>
      <p>A contrast on any missing axis annihilates a repeated entry. Its inner product with the constant instead multiplies it by $\sqrt{n_j}$. So rotate source $T$ on its own grid into blocks $x_{T,S}$ indexed by all $S\subseteq T$. With $R_T=\prod_{j\notin T}n_j$ copies,</p>
      $$q_S=\sum_{T\supseteq S}\sqrt{R_T}\,x_{T,S}.$$
      <p>Each source rotation uses all its coordinates because $\sum_{S\subseteq T}k_S=\prod_{j\in T}n_j$. Any of these blocks can vary separately. Collecting all reachable blocks in $B$ therefore spans exactly the columns of $A$, even with missing terms. A two-factor source alone can still supply both main contrasts.</p>
      <h3>From independent sources to a joint draw</h3>
      <p>Under independent $N(0,v_T I)$ priors at fixed scales, the rotations preserve independence. Each grid coordinate uses disjoint rotated variables. For one coordinate write $y_T=\sqrt{R_T}\,x_{T,S,k}$, with variance $a_T=R_Tv_T$. Its sum $q$ has variance $\omega_S=\sum_{T\supseteq S}a_T$. For a contrast of <em>means</em> divide $q$ by $\sqrt{R_S}$ and its variance by $R_S$. For the <a href="#row-split">treatment contrast</a> across $C$ settings, $q=\sqrt C\,d$ and $\omega=Cv_r+v_i$.</p>
      <p>Draw independent $y_T^0$ at the current variances. Adjust each by its variance share times the discrepancy,</p>
      $$y_T^*=y_T^0+\frac{a_T}{\omega_S}\left(q-\sum_U y_U^0\right).$$
      <p>The corrections add to the discrepancy. The conditional mean is $a_T q/\omega_S$ and covariance is $\delta_{TU}a_T-a_Ta_U/\omega_S$. Divide by $\sqrt{R_T}$, collect the blocks of each source, then undo its rotation. Use the same joint draw for every derived quantity.</p>
      <h3>Which terms would persist?</h3>
      <p>The complete table has $3\times4\times5=60$ source entries. The grid uses a constant, six main, eleven pairwise and six three-way coordinates. At unit variances axis 1 receives shares $(12,4,3,1)/20$. Replace the levels of axis 2. Only sources 1 and 13 persist, so the expected new contrast is $15/20$ of the old one. Replacing both other axes leaves $12/20$.</p>
      <details><summary>Why the correction gives the full conditional law</summary>
      <p>Let $\theta$ contain the scales and $u\mid\theta\sim N(b,D)$, allowing correlations. Put $H=B^\top A$, $q=Hu$ and $\Omega=HDH^\top$. Fit $q$ under $N(Hb,\Omega)$ with its scale-dependent normalization. If the likelihood uses $u$ only through $Bq$, then $p(u\mid q,\theta,Y)=p(u\mid q,\theta)$. Averaging this conditional law over posterior draws of $(q,\theta)$ returns the population posterior.</p>
      <p>For a prior draw $u^0$ at these scales, Matheron’s rule is</p>
      $$K=DH^\top\Omega^+,\; u^*=u^0+K(q-Hu^0).$$
      <p>The pseudoinverse acts only on the range of $\Omega$. On the prior support, $HK$ preserves the discrepancy, hence $Hu^*=q$. The residual $(I-KH)(u^0-b)$ has zero covariance with $Hu^0$ since $K\Omega=DH^\top$. Joint Normality makes it independent. The update adds this residual to $b+K(q-Hb)$, giving covariance $D-KHD$. Singular priors must also be fitted on their support.</p></details>
      <details><summary>Implementation, projection and storage</summary>
      <p>The reference stacks the first index fastest, intercept first, then terms by order. Form $H$ once and sum squared entries of row $k$ over each source $T$ to get $V_{kT}$. It equals $R_T$ when $S\subseteq T$ and zero otherwise. Recompute $\omega=Vv$ at each evaluation. The reference $V$ is $24\times8$. Form $Bq$ for the likelihood. For multinomial probabilities omit the constant, then <a href="#softmax-shift">restore it</a> before recovering absolute logits.</p>
      <p>With $P$ cells, $M$ population entries and $N_T$ sources, dense $A,H,B,V$ store $2PM+P^2+PN_T$ numbers in a complete model. Fitting uses order $PN_T+P^2$ work per evaluation. Recovery uses order $PM$ per retained draw and divides by the nonzero variances. Axis-by-axis rotations save storage, though returning every effect still requires $M$ values per draw.</p>
      <p>For the highest-order basis $U$, the projector $UU^\top$ applies $I-e_je_j^\top$ on each axis. Thus for $\gamma=Uz$ and $\operatorname{Cov}(z)=\lambda I$,</p>
      $$\operatorname{Cov}(\gamma_i,\gamma_l)
        =\lambda\prod_j(\mathbf1\{i_j=l_j\}-1/n_j).$$
      <p>To obtain cell variance $v$, take $\lambda=v\prod_j n_j/(n_j-1)$. This covariance statement needs finite second moments.</p></details>`,
    prediction: {
      options: ['No, the number of copies also matters', 'Yes, the two raw variances determine the shares'], correct: 0,
      hint: 'Count how often each source appears along the axes we averaged over.',
    },
    check: ['If two sources have the same variance, must their shares be equal?', 'No. A repeated source contributes its variance times its number of copies. Axis 1 appears twelve times per level here, while each three-way cell appears once.'],
  },
  {
    id: 'softmax-shift',
    scenes: [
      { label: 'Unequal variances', params: {}, note: 'A positive contrast predicts a positive common coordinate because the first logit varies more.' },
      { label: 'Raise both logits', params: { shift: 1.6 }, note: 'Adding two to both logits leaves the first probability at about 83%.' },
      { label: 'Equal variances', params: { first: 2, second: 2 }, note: 'The ellipse becomes a circle and the conditional mean stays at zero for every contrast.' },
    ],
    gesture: 'Drag the dot vertically to shift both logits or slide the dashed line sideways to change their difference.',
    brief: String.raw`
      <p>Adding the same amount to both logits multiplies the numerator and denominator of each probability by the same factor. The observations can teach us only about the difference $d$.</p>
      <p>Unequal prior variances tilt the ellipse. Learning $d$ then tells us about the common shift through the prior. Fit the marginal law of the difference and sample the shift along the slice. Fixing it at zero would use a narrower slice.</p>`,
    title: 'The common logit shift',
    source: 'Paper 2 · Online Methods, Notes 1.6 and 2.1',
    question: 'Can we discard a coordinate that the likelihood cannot see?',
    intro: 'Two logits determine two probabilities through their difference alone. Their independent Normal priors may have unequal variances. The blue ellipse marks two standardized units from the prior center, after rotating to common and contrast coordinates.',
    tryIt: 'Change both logits by the same amount. Then make their variances equal and watch the tilt disappear.',
    figure: figures.shift,
    caption(p, r) {
      return 'The dashed slice fixes the contrast. Recover its common coordinate from a Normal with mean ' + fmt(r.conditionalMean) + ' and SD ' + fmt(Math.sqrt(r.conditionalVariance)) + '. The contrast has marginal variance ' + fmt(r.variance) + ', compared with ' + fmt(r.conditionalVariance) + ' if the common coordinate were fixed at zero.';
    },
    body: String.raw`
      <h3>Cancel a factor in every probability</h3>
      <p>For $P$ cells write $e=\mathbf1/\sqrt P$, $q_0=e^\top\eta$ and $\eta=e q_0+B_-q_-$. Every exponential in the softmax contains the same multiplier $\exp(q_0/\sqrt P)$. It cancels between numerator and denominator. A 24-cell multinomial model therefore needs only 23 contrasts. In a Gaussian model of absolute responses, keep the grand mean.</p>
      <p>These contrasts always use the whole grid with equal cell weights. A regression observation matrix can repeat rows or omit unobserved cells, potentially leaving extra unidentified directions. A zero count in a multinomial table still contributes its exponential to the denominator.</p>
      <h3>Integrate over the shift during fitting</h3>
      <p>With independent logit variances $a,b$, take the sum and difference divided by $\sqrt2$. Both have variance $v=(a+b)/2$ and their covariance is $c=(a-b)/2$. The fitted contrast uses variance $v$. Subtracting $c q_-/v$ from the common coordinate gives a Gaussian residual independent of the contrast, so</p>
      $$q_0\mid q_-\sim N(cq_-/v,\ v-c^2/v).$$
      <p>Fixing $q_0=0$ in the prior would give the contrast the smaller variance $v-c^2/v$ whenever $c\ne0$. Evaluating the likelihood at shift zero is safe because its value is invariant. It also avoids subtracting very large, nearly equal numbers.</p>
      <details><summary>General covariance and scale mixtures</summary>
      <p>Partition the prior mean $\zeta=Hb$ and covariance $\Omega$ as $(0,-)$ for common and remaining coordinates. Fit with $\Omega_{--}$ and restore the constant conditionally with</p>
      $$\begin{aligned}
        F&=\Omega_{0-}\Omega_{--}^+,\\
        m_0&=\zeta_0+F(q_--\zeta_-),\\
        v_0&=\Omega_{00}-F\Omega_{-0}.
      \end{aligned}$$
      <p>Then recover all sources jointly. Alternatively, use only the contrast rows of $H$ in the conditional draw. For independent spherical zero-mean Gaussian sources, $q_0$ is independent at fixed scales. An independent intercept and its scale are untouched by the data, though other sources contributing to the constant can have their scales learned through contrasts.</p>
      <p>The reference uses independent $\log\sigma_T\sim N(\log 0.5,0.5^2)$ and either $v_T=\sigma_T^2$ or $v_T=\sigma_T^2\lambda_T$. Each source shares one Lomax multiplier with $\Pr(\lambda_T>x)=(1+x)^{-5}$ for $x\ge0$. This couples its blocks after integration. Reuse each posterior multiplier during recovery. A fresh prior draw loses the information learned about that source. Separate cell scales can couple blocks even conditionally, as the tilt shows.</p></details>`,
    prediction: {
      options: ['Yes, data can never inform the shift', 'Only with suitable prior independence'], correct: 1,
      hint: 'Change just one prior variance. Does a vertical slice through the ellipse have the same center everywhere?',
    },
    check: ['Does an invariant likelihood imply that the posterior of the shift equals its prior?', 'Only with suitable independence. Learning a correlated contrast or a shared variance can also change what we know about the shift.'],
  },
  {
    id: 'conditioning',
    scenes: [
      { label: '192 per cell', params: {}, note: 'The grid ratio is nearly one while the population bound exceeds 5,400.' },
      { label: 'One per cell', params: { replicates: 1 }, note: 'With one observation per cell the grid still reflects large differences in prior precision.' },
      { label: '500 per cell', params: { replicates: 500 }, note: 'Replication keeps raising the population bound even after the grid curve looks flat.' },
    ],
    gesture: 'Drag the point on the orange curve to vary replication.',
    brief: String.raw`
      <p>Look for a population coefficient that affects a measurement yet stays uncertain even if every cell mean is known. Its conditional precision grows with replication while its marginal variance stays positive. Their product bounds the condition number $\kappa$ from below, even after diagonal rescaling.</p>
      <p>In this balanced Gaussian example each fitted coordinate instead gains the same precision. As that common contribution dominates the prior, the ratio of the largest to smallest precision $\kappa$ approaches one.</p>`,
    title: 'Posterior conditioning',
    source: 'Paper 2 · Fig. 1b,d and Note 1.4',
    question: 'Why can more data make sampling harder?',
    intro: 'Take all 81 cells of a four-factor Gaussian table with three levels on each axis. Each extra observation pins down a cell mean, yet many combinations of population effects still give that mean. The spectral condition number compares the tightest and loosest directions of posterior precision.',
    tryIt: 'Increase replication with all variances fixed. Compare how close each curve gets to one.',
    figure: figures.conditioning,
    caption(p, r) {
      return 'At ' + p.replicates + (p.replicates === 1 ? ' observation' : ' observations') + ' per cell, the lower bound on the condition number of POP precision under any diagonal rescaling is about <strong>' + fmt(r.popBound, 1) + '</strong>. The exact ratio in unscaled grid coordinates is ' + fmt(r.s2zCondition, 3) + '. Both axes are logarithmic.';
    },
    body: String.raw`
      <h3>How narrow can the posterior get?</h3>
      <p>For $m$ independent observations per cell with residual variance $\sigma^2$, put $c=m/\sigma^2$. The likelihood contributes curvature $cA^\top A$ to population coordinates. The grid basis has $B^\top B=I$, so it adds $c$ to every grid precision. Assume independent spherical Gaussian sources within each term, with joint covariance $D$ at fixed positive variances. In the <a href="#tensor">table basis</a>, $H=B^\top A$ maps the sources to grid coordinates with covariance $\Omega=HDH^\top$. Then</p>
      $$\begin{aligned}
        J_u&=D^{-1}+cA^\top A,\\
        (J_q)_{kk}&=\omega_k^{-1}+c.
      \end{aligned}$$
      <p>The latter matrix is diagonal. Its largest and smallest entries become almost equal as $c$ grows. For the former, consider any nonsingular diagonal scaling $L$ and write $J=LJ_uL$. Each diagonal entry of $J$ is at most its largest eigenvalue. Apply that fact to $J$ and $J^{-1}$ at the same index. The scaling cancels,</p>
      $$\kappa_2(J)\ge J_{jj}(J^{-1})_{jj}
         =(J_u)_{jj}(J_u^{-1})_{jj}.$$
      <p>If the corresponding design column is nonzero, the first factor grows linearly in $c$. The second is posterior variance. Conditioning on noisy means gives</p>
      $$J_u^{-1}=D-DH^\top(\Omega+c^{-1}I)^{-1}HD.$$
      <p>Its limit is the covariance given exact means. If even one such coefficient remains uncertain, the bound diverges. This explains why merely changing units cannot resolve a ridge of this kind.</p>
      <h3>Reproduce the curves</h3>
      <p>Here the residual and intercept variances are one. The normalized constant sees the intercept 81 times in variance units. The other sources contribute $(4^4-81)v$ for common entry variance $v$. Write $\omega_0=81+175v$. The intercept has covariance 9 with that constant alone, so its remaining variance is $1-81/(\omega_0+1/c)$. Multiply this by $1+81c$ for the orange bound. The smallest grid variance is $v$, giving the blue ratio $(c+1/v)/(c+1/\omega_0)$.</p>
      <p>At $v=1/4$ and $c=192$ the bound rounds to 5,455, versus 1.021. These are fixed-scale Gaussian location results. They give no timing ratio or guarantee about dense metrics, a change of basis or joint sampling of scales.</p>
      <details><summary>Fisher information about log scales</summary>
      <p>Let $\ell_T=\log\sigma_T$. For each block let $w_S$ collect the variance shares, zero for absent sources. Since $\nabla_\ell\log\omega_S=2w_S$, the score is $w_S(\|q_S\|^2/\omega_S-k_S)$. The centered chi-squared variable has variance $2k_S$. Independent blocks give</p>
      $$\mathcal I_q=2\sum_{S\ \mathrm{retained}}k_S w_Sw_S^\top,$$
      $$\mathcal I_u=2\operatorname{diag}_T\!\left(\prod_{j\in T}n_j\right).$$
      <p>Use only estimated scales and omit an integrated constant. Differentiating the marginal density makes the reduced score the conditional mean of the full score. The difference in information is the expected conditional covariance of that score, hence positive semidefinite. This measures information in the unstandardized latent effects. The posterior of the scales given the observations stays identical, and mixing rates still need measurement.</p></details>`,
    prediction: {
      options: ['No, a zero column adds no precision', 'Yes, residual variance is sufficient'], correct: 0,
      hint: 'The bound is a product. Think about what makes the precision factor grow.',
    },
    check: ['Would uncertainty in a coefficient with an all-zero design column prove this bound diverges?', 'No. Its diagonal precision would lack the growing likelihood term. The proof needs both a nonzero column and nonzero residual variance.'],
  },
  {
    id: 'elliptical',
    scenes: [
      { label: 'Inside the ball', params: {}, note: 'A slice through the solid ball leaves a disk of compatible residuals.' },
      { label: 'Near the edge', params: { fitted: 0.98 }, note: 'The fitted coordinate uses almost all the available squared radius, shrinking the disk.' },
      { label: 'On the sphere', params: { law: 'sphere', fitted: 0.98 }, note: 'The same slice now leaves only a circle, so every residual has the same length.' },
      { label: 'Gaussian', params: { law: 'gaussian', fitted: 0.98 }, note: 'Moving the fitted coordinate leaves the entire distribution of the other two coordinates unchanged.' },
    ],
    gesture: 'Drag the point on the left curve and watch the available radius on the right.',
    brief: String.raw`
      <p>After scaling to spherical coordinates, fixing the fitted part uses up some squared length. If its length is $r$, the remaining coordinates in the unit ball must fit within radius $\sqrt{1-r^2}$.</p>
      <p>Sample a length from that slice and a direction uniformly around it. A sphere fixes the residual length exactly. A standard Gaussian leaves it independent of the fitted part.</p>`,
    title: 'Elliptical priors',
    source: 'Paper 2 · Online Methods and Note 1.7',
    question: 'How much room is left for the omitted coordinates?',
    intro: 'Fix the first coordinate of a point in three dimensions. A uniform solid ball leaves a disk of possibilities. A uniform sphere leaves only its rim. For a standard Gaussian the other two coordinates stay independent of the first.',
    tryIt: 'Move toward the edge of the ball, then switch laws. Turn the residual direction while holding the fitted value fixed.',
    figure: figures.elliptical,
    caption(p, r) {
      return 'At ' + fmt(p.fitted) + ' the omitted coordinates at the median radius and chosen angle are (' + r.residual.map((/** @type {number} */ t) => fmt(t)).join(', ') + '). ' + (p.law === 'gaussian' ? 'The Normal density extends beyond the displayed range.' : p.law === 'sphere' ? 'The fitted density stays flat even as the available circle shrinks.' : 'A thinner slice gives the fitted value less probability density.');
    },
    body: String.raw`
      <h3>Slice before stretching</h3>
      <p>Write a jointly elliptical vector as $u=b+Lz$, where $z$ is spherical in $d$ dimensions and $L$ has full column rank. Its scatter $LL^\top$ need not be a covariance. Given $q=Hu$, put $M=HL$, $r=\operatorname{rank}(M)$, $m=d-r$ and $x=M^+(q-Hb)$. This shortest solution lies in the row space of $M$. For orthonormal columns $V$ spanning its null space, every feasible solution is</p>
      $$u=b+L(x+Vw).$$
      <p>The row space and null space are perpendicular. Pythagoras separates the squared radius into a fixed part $t=\|x\|^2$ and a free part.</p>
      $$\|x+Vw\|^2=t+\|w\|^2.$$
      <p>The fit fixes $x$. Symmetry leaves a uniform direction for $w$ and, when the mean exists, conditional mean $b+Lx$ for $u$. The remaining radius may still depend on $t$.</p>
      <h3>Fit the correct marginal</h3>
      <p>Suppose $0\lt r\lt d$ and $z$ has normalized density $g(\|z\|^2)$. Integrate over $w$ in polar coordinates, substituting $a=\|w\|^2$. The spherical area and radial differential give</p>
      $$J_m(t)=\frac{\pi^{m/2}}{\Gamma(m/2)}
          \int_0^\infty a^{m/2-1}g(t+a)\,da.$$
      <p>Divide by $D_M=\sqrt{\det^+(MM^\top)}$, the product of nonzero singular values, for the induced density of $q$ on its support. This factor measures how $M$ stretches row-space volume. Both factors can depend on unknown scales. Where $0\lt J_m(t)\lt \infty$, the conditional density of $w$ is $g(t+\|w\|^2)/J_m(t)$.</p>
      <p>For recovery draw $a$ proportional in density to the integrand, then multiply a uniform unit direction by $\sqrt a$. In one omitted dimension choose a fair sign. A Gaussian generator factors as $e^{-t/2}e^{-a/2}$, leaving $a\sim\chi_m^2$. For the uniform ball shown here $m=2$, so $a$ is uniform on $[0,1-t]$. Its median is half that available squared radius.</p>
      <details><summary>Fixed radii, mixtures of spheres and atoms</summary>
      <p>For radius $R=\rho>0$, normalize a standard Gaussian to get a uniform direction. The row-space and omitted sums of squares are independent chi-squares, so their fraction $t/\rho^2$ is $\operatorname{Beta}(r/2,m/2)$. The two directions are independent of each other and of this fraction. Dividing the radial density by row-space surface area and the volume factor gives, for $t\lt \rho^2$,</p>
      $$p(q\mid\rho)=
        \frac{\Gamma(d/2)\rho^{-r}(1-t/\rho^2)^{m/2-1}}
             {\pi^{r/2}\Gamma(m/2)D_M}.$$
      <p>It vanishes outside. Average over the positive-radius law to fit. For recovery, weight that law by the same density, draw $\rho$, then use omitted radius $\sqrt{\rho^2-t}$. A mass at radius zero puts an atom at $q=Hb$ with $u=b$. At rank zero retain the full prior. At rank $d$ the solution is unique.</p></details>
      <details><summary>When each source has its own ellipse</summary>
      <p>Independent elliptical sources need not form one ellipse. With block-diagonal $L$, integrate $\prod_T g_T(\|[x+Vw]_T\|^2)$ over the omitted coordinates. Its normalized integrand is the conditional law and generally depends on direction. Alternatively draw each source’s fitted contribution conditional on their sum, then recover each source separately. That first step can be as difficult as the original fit.</p>
      <p>Where a Gaussian scale mixture exists, keep every latent scale and use conditional Gaussian recovery. Elliptical symmetry alone gives no such guarantee. The paper does not benchmark general radial integration, and moving support boundaries or atoms may require different samplers.</p></details>`,
    prediction: {
      options: ['It would force all draws onto the rim', 'It can exceed the remaining radius'], correct: 1,
      hint: 'Try Near the edge. How far could an omitted coordinate still extend?',
    },
    check: ['Why would an independent Gaussian residual fail for a uniform ball?', 'It would place positive probability outside the ball. The fitted component has already used part of the squared radius.'],
  },
  {
    id: 'sparse-cells',
    scenes: [
      { label: 'One cube', params: {}, note: 'Concentrating the same length in eight cells gives about 121 times the density of an even split.' },
      { label: 'Even split', params: { angle: 45 }, note: 'Sixteen smaller entries have the same sum of squares as the eight original ones.' },
      { label: 'Rotate the basis', params: { rotation: 45 }, note: 'Rotating the basis reverses the preference of the coordinate kernels while every cell stays fixed.' },
    ],
    gesture: 'Select either cube to move the whole interaction into it.',
    brief: String.raw`
      <p>An orthogonal rotation preserves $\sum_i x_i^2$. A spherical prior treats the two cubes alike at fixed total length. The paper instead multiplies generalized double Pareto (GDP) densities over cells with zero margins. This heavy-tailed prior can favor concentrating the signal in a few cells.</p>
      <p>Put those densities on the cells whose patterns matter. Using independent densities on arbitrary contrast coordinates can make the answer depend on the basis. The volume scales with the number of free directions even when we evaluate a density factor for every cell.</p>`,
    title: 'Shrinkage on cells',
    source: 'Paper 2 · Fig. 2a–c, Eqs. 4–5 and Note 1.8',
    question: 'Can two patterns of equal size receive different shrinkage?',
    intro: 'Each small cube alternates signs along every axis. Its margins vanish. Move a fixed sum of squares between two disjoint cubes. A spherical prior sees only their combined size. A cell-wise prior can favor the pattern concentrated in one cube.',
    tryIt: 'At unit amplitude compare 0° and 45°. Return to 0° and rotate the coordinate basis without touching a cell.',
    figure: figures.sparseCells,
    caption(p, r) {
      return 'The array has length ' + fmt(r.length) + ' in units of the kernel scale. Its density relative to the equal split is ' + fmt(r.densityRatio) + ' under cell kernels and ' + fmt(r.coefficientRatio) + ' under independent kernels on the rotated coefficients. These ratios compare density heights at points. Probabilities require integration.';
    },
    body: String.raw`
      <h3>What does shrinkage mean for one coefficient?</h3>
      <p>Measure a single effect with unit noise, $Y\mid b\sim N(b,1)$, and start with $b\mid V\sim N(0,V)$. Completing the square gives</p>
      $$E[b\mid y,V]=\frac{V}{1+V}y=(1-\kappa)y.$$
      <p>The fraction pulled toward zero is $\kappa=1/(1+V)$. At $V=1/9$ the estimate loses 90% of the observed value. At $V=9$ it loses only 10%. Mixing over $V$ lets a large observation put more posterior weight on large variances. That is the intuition behind Figure 2c. In the cubes above the cells have to balance, so they cannot each shrink in isolation.</p>
      <h3>Replace one part of the prior</h3>
      <p>Suppose a baseline population model induces a law on contrasts $q$ at scales $\theta$. Choose a proper replacement $G$ that gives zero mass to each set of zero mass under the original law. Define the new joint prior by</p>
      $$p(du,dq\mid\theta)=p_0(du\mid q,\theta)\,G(dq\mid\theta).$$
      <p>The fitted distribution changes. On conditioning on $q,\theta$, the replacement cancels and the old recovery law still applies. This specifies a new population prior. Different ways to complete it can give the same fitted cells.</p>
      <h3>Put a kernel on every cell</h3>
      <p>The $6\times8\times9$ table has 432 cells but only $K=5\times7\times8=280$ independent three-way contrasts. Let the columns of $U$ be an orthonormal basis for that interaction, $\gamma=Uq$. Apply a shape-two generalized double Pareto (GDP) kernel $g(t)=(1+|t|/2)^{-3}$ at scale $s>0$. With respect to volume in the $K$ coordinates,</p>
      $$p(q\mid s)=\frac{1}{Z_U s^K}\prod_{i=1}^{432}g(\gamma_i/s).$$
      <p>Each factor is at most one. Keep only $K$ linearly independent rows of $U$ to bound the integral from above. Changing to those coordinates gives a finite multiple of $(\int g)^K$. Positivity near zero gives a positive integral. Substituting $q/s$ supplies the power $K$. Using 432 instead would spuriously reweight the scale prior by $s^{-152}$.</p>
      <p>For cube amplitudes $x,y$ in scale units, the squared length is $8(x^2+y^2)$ and the density is proportional to $[g(x)g(y)]^8$. Dividing the value at $(1,0)$ by that at $(1/\sqrt2,1/\sqrt2)$ gives 121.5. In the example, take the normalized cubes as the first two basis columns. Rotate them together and apply the inverse rotation to their coefficients. This preserves every cell and volume. Independent GDP coefficients generally change their density under the same rotation. The absolute value also creates a kink at each cell’s sign change.</p>
      <details><summary>Why restriction changes the tails</summary>
      <p>Complete $U$ with an orthogonal complement $W$. Projecting independent GDP cells integrates $\prod_i g((Uq+Wz)_i)$ over every margin $z$ at unit scale. Restricting the product to zero margins evaluates it at $z=0$. In a Gaussian mixture, conditioning at fixed local scales gives the restricted law only if the mixing distribution also receives the density of the omitted coordinates at zero as a weight.</p>
      <p>Independent shape-two GDP variables have infinite variance. Condition on all but one variable with nonzero coefficient and any nonzero linear combination has infinite second moment. For the restricted law remove row $i$ of $U$. The remaining rows still span the coordinates, or a nonzero interaction could live in one cell and violate its zero margins. Bound $t^2g(t)$ in cell $i$ by its finite supremum, then repeat the integrability proof on the remaining rows. Every restricted cell has finite second moment. Its marginal distribution need not itself be GDP.</p></details>
      <details><summary>How the paper matched overall size</summary>
      <p>To compare priors at five counts per cell, match expected log length. For a unit Gaussian its value is $(\psi(K/2)+\log2)/2=2.81561$ by the chi-squared law, with $\psi$ the digamma function. The unit restricted estimate was 2.95575 with Monte Carlo standard error 0.00084. Thus the log-scale location moves from $-0.62730$ to $-0.76744$ at unit log SD. The projected estimate 4.38675 led to $-2.19845$ in a separate comparison.</p>
      <p>This calibration leaves shape free to differ. In the paper’s prior draws, median effective counts of contributing cells were 146 for Gaussian, 91 for restricted GDP and 19 for projected GDP. The density comparison above alone could not establish those medians.</p></details>`,
    prediction: {
      options: ['Yes, each cell supplies another dimension', 'No, it depends on the number of free directions'], correct: 1,
      hint: 'Count dimensions after imposing all the margin constraints.',
    },
    check: ['Would doubling the number of kernel evaluations automatically double the scale exponent?', 'The exponent follows the dimension of the volume being rescaled. Redundant cells can change the shape without supplying another independent coordinate.'],
  },
  {
    id: 'completion',
    scenes: [
      { label: 'Free margins', params: {}, note: 'The population cells have different margins, yet both sets of logits imply identical probabilities.' },
      { label: 'Reverse the row', params: { h: -1.3 }, note: 'The row coefficient absorbs the change to the interaction, leaving every total logit unchanged.' },
      { label: 'Raise the constant', params: { shift: 1.4 }, note: 'Each population logit rises by 0.9 from the starting example, preserving all four probabilities.' },
    ],
    gesture: 'Drag the row contribution to move it between the two parts of the model.',
    brief: String.raw`
      <p>Start with the pure interaction $\gamma$. Add a random row effect, then subtract the same row effect from the lower-order part of the model. Do the same for columns. The new interaction entries now have uncertain margins.</p>
      <p>Only a common logit shift survives in the total. It cancels when probabilities are normalized. This defines a matching population prior whose cells can be dependent even when the extra draws are independent.</p>`,
    title: 'A matching population model',
    source: 'Paper 2 · Fig. 2d–e, Online Methods and Note 1.9',
    question: 'How can every population cell move while the probabilities stay fixed?',
    intro: 'Start with a constrained interaction. Add random margins to free its cells. If the lower-order effects compensate, the only change to the logits is a common shift. This miniature 2 × 2 table uses the same construction as the paper’s 432 cells.',
    tryIt: 'Change the auxiliary row coordinate, then the auxiliary constant. Compare the interaction entries, total logits and final probabilities.',
    figure: figures.completion,
    caption(p, r) {
      return 'Every logit moves by ' + fmt(p.scale * p.shift / 2, 3) + ' relative to the fitted table. The population row coefficient becomes ' + fmt(r.populationLower[0]) + ' while the recovered interaction coordinate remains ' + fmt(r.recovered.contrast) + '.';
    },
    body: String.raw`
      <h3>Cancel a margin</h3>
      <p>Let $U$ span the highest-order contrasts, $L$ the lower-order contrasts and $e$ the unit constant. Together they form an orthonormal basis. In the example, cells run down the first column and then the second. The fitted row and column coefficients are $a=(0.5,-1)$ and the two auxiliary margins are $h=(h_1,0.4)$. All basis entries have magnitude $1/2$.</p>
      <p>In general the sum-to-zero (S2Z) predictor is $La+Uq$. Draw standard Normal auxiliaries $h,c$ independently of each other and all fitted quantities. At kernel scale $s$ set</p>
      $$b=Uq+sLh+sc e,\qquad a_{\rm pop}=a-sh.$$
      <p>Adding $La_{\rm pop}$ to $b$ cancels $sLh$, leaving only $sc e$ extra. Softmax probabilities agree. With absolute responses the intercept would need compensation too. The population interaction $b$ and lower orders are now dependent since $\operatorname{Cov}(a_{\rm pop},L^\top b\mid s,\sigma)=-s^2I$.</p>
      <h3>Prove the posteriors agree</h3>
      <p>Project $b$ onto the three mutually orthogonal blocks to invert the construction,</p>
      $$q=U^\top b,\quad h=L^\top b/s,\quad c=e^\top b/s,$$
      $$a=a_{\rm pop}+L^\top b.$$
      <p>In the full table there are 151 lower-order contrasts plus one constant. Scaling these auxiliary directions gives absolute determinant $s^{152}$. The rotation and the shear that subtracts the margins both preserve volume. With $W=[L,e]$ and $\phi$ denoting Normal densities, the resulting population density is</p>
      $$\begin{gathered}
        \frac{\phi_\sigma(a_{\rm pop}+L^\top b)\,\phi(W^\top b/s)}{Z_U s^{432}}\\
        {}\times\prod_{i=1}^{432}g((UU^\top b)_i/s).
      \end{gathered}$$
      <p>The exponent is now $280+152$. Changing back integrates the auxiliary Normal densities to one, even after multiplying by the likelihood. This proves equality of the posteriors for $a,q$ and all scales under these matched priors.</p>
      <h3>Which uncertainty is a modeling choice?</h3>
      <p>The diagonal of $UU^\top$ equals $280/432$ by symmetry and rank. Thus $b_i$ given $\gamma=Uq,s$ and the data is Normal with mean $\gamma_i$ and variance $(152/432)s^2$. The miniature example uses $3s^2/4$. Different auxiliary variances could change this uncertainty without changing a fitted probability. Adding another level requires additional modeling since old margins may cease to sum to zero.</p>
      <details><summary>Dimension versus dependence</summary>
      <p>The paper uses six lower-order SDs with independent $N(\log 0.5,1)$ log priors. These lower orders differ from those induced by sweeping all independent Gaussian population sources. Count the six SDs and the GDP scale. S2Z uses $280+151+7=438$ scalars. Matched population sampling (POP) uses $432+151+7=590$. Only the top order is expanded. Expanding all orders would give 630 coefficients before scales.</p>
      <p>Augmented S2Z retains 152 independent auxiliaries outside the likelihood, matching the 590 dimensions. On 800 tables, 780 augmented fits and 784 ordinary S2Z fits passed the paper’s diagnostics, compared with 76 matched POP fits. In these runs, adding independent coordinates cost little compared with coupling margins and lower orders.</p></details>`,
    prediction: {
      options: ['No, random margins still contribute', 'Yes, the fitted value fixes the whole entry'], correct: 0,
      hint: 'Change the row contribution with the interaction coordinate held at zero.',
    },
    check: ['Does a fitted interaction of zero imply the corresponding population entry is zero?', 'Its conditional mean is zero here. Random margins still give the population entry positive variance.'],
  },
  {
    id: 'independent-cells',
    scenes: [
      { label: 'Empty cell', params: {}, note: 'The blue curve is still climbing as the cell becomes less and less probable.' },
      { label: 'Farther out', params: { distance: 100 }, note: 'Each extra log interval contributes nearly the same amount, so the second moment cannot converge.' },
      { label: 'One observation', params: { count: 1, distance: 100 }, note: 'Even a single observation makes this far end of the negative tail contribute almost nothing.' },
    ],
    gesture: 'Drag the dot along the curve or select a count in the legend.',
    brief: String.raw`
      <p>With no observations in a cell, its logit can go far below zero with little cost to the likelihood. The shape-two prior density decays like $t^{-3}$. Multiplying by $t^2$ for the second moment leaves a tail like $1/t$, whose integral diverges.</p>
      <p>Projecting to zero margins spreads that cell into every projected entry. One count damps this particular tail exponentially. Other empty cells can still cause the same problem.</p>`,
    title: 'Independent population cells',
    source: 'Paper 2 · Notes 1.10 and 2.8, Supplementary Figs. 11 and 15',
    question: 'Why can one zero count give every projected cell infinite variance?',
    intro: 'Give independent population cells a shape-two generalized double Pareto prior at a shared scale. In this example one cell has logit −t, the other exponentials sum to one, and ten observations are distributed across the table. Examine the contribution of its negative tail to the second moment.',
    tryIt: 'Follow the dot farther into the tail with zero counts, then give the cell a single observation.',
    figure: figures.independentCells,
    caption(p, r) {
      const value = r.weight / (2 * p.scale) ** 3;
      return 'At distance ' + p.distance + ' the scaled contribution per log unit is ' + (value < 0.001 ? 'below 0.001' : fmt(value, 3)) + '. ' + (p.count ? 'A positive count forces this tail toward zero exponentially.' : 'The blue curve tends to one, so adding infinitely many log intervals gives infinite area.');
    },
    body: String.raw`
      <h3>Follow one negative tail</h3>
      <p>Hold the other cells, lower orders and scale $s$ fixed. Integrating out the local scales gives a prior kernel $(1+t/(2s))^{-3}$ at $b_i=-t$. With count $y$ the likelihood in this example is proportional to</p>
      $$L(t)=e^{-yt}(1+e^{-t})^{-10}.$$
      <p>For $y=0$ the likelihood tends to one. The posterior density still falls like $t^{-3}$. Its first moment exists, but the second integrates a multiple of $1/t$ in this tail. To display that slow divergence, use $dt=t\,d\log t$. The plotted, unnormalized contribution per log unit is</p>
      $$L(t)\,\frac{t^3}{(2s+t)^3}.$$
      <p>For an ordinary multinomial sampling zero the same argument holds up to a positive constant. Every entry of the three-way projector $P_3\otimes P_2\otimes P_1$ is nonzero because each $P_j=I-\mathbf1\mathbf1^\top/n_j$ has no zero entries. Conditional on all other cells, every projected cell therefore inherits this infinite second moment.</p>
      <p>Of 800 tables, 760 had a zero, including 556 of 596 passing pairs in the comparison. Rank diagnostics, quantiles and sign probabilities remain useful. The usual Monte Carlo standard error for a posterior mean relies on finite variance. The <a href="#sparse-cells">restricted prior</a> has finite second moments, preserved by a bounded likelihood.</p>
      <h3>When the population fit wins</h3>
      <p>One can integrate out the local scales and shift the remaining logits to reduce dependence on the global scale. In a small follow-up at five counts per cell, this POP implementation gave more effective samples per second and per leapfrog on <strong>all eight passing pairs</strong>. The earlier S2Z lead with 96 active cells disappeared.</p>
      <p>The priors also changed. POP used independent population cells, while S2Z used restricted GDP. These comparisons show the value of trying a different implementation. They cannot tell us how much of the speed difference comes from the constraint alone.</p>
      <details><summary>Read the eight paired comparisons</summary>
        <p>Of six tables at each signal density, three pairs passed with 16 active cells and five with 96. For the minimum bulk ESS rate across sampled parameters and projected interactions, the geometric mean S2Z/POP ratios were 0.124 and 0.294 per chain-second, respectively. Per retained leapfrog they were 0.091 and 0.200. All three sparse pairs ran POP first. The clock included regenerating POP local scales within Stan and excluded later S2Z margin recovery.</p>
      </details>
      <details><summary>Remove redundant directions at fixed local scales</summary>
      <p>Given local scales, write $b\sim N(0,D)$ with diagonal $D$, independent of population lower orders. The fitted lower coordinates $a=a_{\rm pop}+L^\top b$ and top coordinates $q=U^\top b$ have cross-covariance $L^\top DU$, generally nonzero. A reduction must preserve it.</p>
      <p>Write logits as $D^{1/2}v+Gw$ with independent standard Normals and $G$ the scaled lower-order design. A Householder reflection aligns one axis of $v$ with $D^{-1/2}\mathbf1$, which produces only a common shift. Let $H_*$ contain the remaining columns. Choose</p>
      $$A=-H_*^\top D^{-1/2}G,\qquad R^\top R=I+A^\top A,$$
      <p>with upper triangular Cholesky factor $R$. The columns of $D^{1/2}H_*A+G$ are constant because projecting off $H_*$ leaves only the shift. Orthonormalize these directions and complete the basis,</p>
      $$Q=\binom A I R^{-1},\quad Y=(I+R^\top)^{-1}A^\top,$$
      $$M=\binom I{-Y}-QY.$$
      <p>Indeed $Q^\top Q=I$ and $Q^\top\binom I{-Y}=Y$, so $Q^\top M=0$ and $M^\top M=I+Y^\top Y-Y^\top Y=I$. Thus $Mx+Qu$ for fresh independent standard Normal vectors gives the original reflected coordinates and $w$. Only $(D^{1/2}H_*-GY)x$ enters the likelihood up to a constant. Recover $u$ and the omitted scalar, then undo the reflection.</p>
      <p>On four pilot tables this reduction refactored a changing $151\times151$ matrix at each evaluation. All eight non-centered fits diverged. Only one partially centered POP fit passed scalar checks, leaving no passing pair for a rate comparison. An exact reduction can be expensive.</p></details>
      <details><summary>Integrate out the local scales instead</summary>
      <p>Another POP fit retains 432 cells while integrating out 864 mixture variables. For standard logistic $z$, let $a=2$ and set</p>
      $$x=\operatorname{sign}(z)\,a\left[
        \left(\frac{1+\exp|z|}{2}\right)^{1/a}-1\right].$$
      <p>Scale the result to get $b=sx$. Since $\Pr(|z|>u)=2/(1+e^u)$, the transformed survival is $(1+t/a)^{-a}$ for $|x|>t$. Recover the local rate $\lambda$ from a gamma with shape $a+1$ and rate $a+|x|$. The other auxiliary variable $e>0$ has density proportional to $e^{-1/2}\exp[-e-(\lambda x)^2/(4e)]$, a reciprocal inverse Gaussian with a gamma limit at zero.</p>
      <p>For large positive $z$, holding $b$ fixed suggests $dz/d\log s\approx-a$. The paper used $z_i=u_i-a w_i(\log s-g_0)$, with $g_0$ the prior mean log scale. The weight ramps linearly from zero to one as the following residual goes from 3 to 6, clipping outside that range,</p>
      $$r_i=\sqrt{y_i+1/2}\log\frac{y_i+1/2}{\mu_i+1/2},$$
      <p>where $\mu_i$ is the count expected under independence from one-way margins. The triangular shift has unit determinant, so evaluate the logistic density at $z_i$. After development divergences the authors used target acceptance 0.95 with fresh seeds. In a balanced comparison of 24 fits per method at five counts per cell on average, 5 mixture, 18 unshifted and 20 shifted fits passed. Across ten passing 96-signal pairs the geometric mean shifted-to-unshifted ratio of minimum bulk effective sample size per chain-second was 1.99, falling to 0.98 over population cells alone. The global log scale limited all ten unshifted fits. All three methods used the same independent-cell model. Comparison to restricted GDP also changes the prior.</p></details>`,
    prediction: {
      options: ['Yes, that one count fixes the projection', 'Another empty cell can still make the variance infinite'], correct: 1,
      hint: 'A column of the interaction projector can touch every entry. Consider a different empty cell.',
    },
    check: ['If this cell has one observation, is every projected variance now finite?', 'That removes this particular negative tail. A different cell with zero counts still affects every projected cell.'],
  },
  {
    id: 'partial-scaling',
    scenes: [
      { label: 'One sparse group', params: {}, note: 'The slanted edge shows that weighting the groups mixes the two contrasts.' },
      { label: 'Equal sizes', params: { n: 12 }, note: 'Equal group information restores two axis-aligned squares of different sizes.' },
      { label: 'Unit group SD', params: { tau: 1 }, note: 'At unit SD the group transformation leaves the raw square intact even with unequal weights.' },
    ],
    gesture: 'Drag the first group’s size past 12 to reverse the tilt.',
    brief: String.raw`
      <p>Scaling a contrast changes its length. Scaling individual groups can also change the direction of the contrast once we recenter. With unequal information, the two operations can give quite different sampling coordinates.</p>
      <p>To keep the same model, include the area change $|\det A|$ of the map from raw to fitted coordinates. The pilot scale then affects efficiency while leaving the intended posterior intact.</p>`,
    title: 'Partial centering',
    source: 'Paper 2 · Notes 2.1–2.3 and Supplementary Fig. 1',
    question: 'Should information change the scale of groups or contrasts?',
    intro: 'Three group means give two orthogonal contrasts. A sampler may scale the two contrasts separately, or weight each group before recentering. Here each outline shows what happens to the same square of raw coordinates. Its area change belongs in the density.',
    tryIt: 'Make all sample sizes 12. Then reduce the first group to one and move the current SD away from one.',
    figure: figures.partialScaling,
    caption(p, r) {
      return 'The two contrast multipliers are ' + r.multipliers.map((/** @type {number} */ m) => fmt(m, 3)).join(' and ') + '. Group weighting sends a unit step on the first axis to (' + fmt(r.groupMatrix[0][0], 3) + ', ' + fmt(r.groupMatrix[1][0], 3) + '). Both maps must preserve the same prior after changing variables.';
    },
    body: String.raw`
      <h3>Centering and constraints are separate decisions</h3>
      <p>For $b=\mu\mathbf1+\tau z$, multiplying by $Q^\top$ removes the common mean. A nonconstant location vector would require subtracting its projection. A centered fit samples a unit contrast $q_k$ in original units. A non-centered fit samples $q_k/s_k$ for its conditional prior SD $s_k$. Both represent zero-sum effects. In Gaussian S2Z, $s_k^2$ is the induced variance $\omega_k$ from all contributing terms. In POP it is the source variance for the sampled effect. Compare <a href="#centering">Paper 1’s group scaling</a>.</p>
      <p>Write $q_k=m_kz_k$ for the raw sampling variable $z_k$. With fixed reference information $I_k\ge0$, the centered, non-centered and partial multipliers respectively are</p>
      $$1,\qquad s_k,\qquad\frac{s_k}{\sqrt{1+s_k^2I_k}}.$$
      <p>The last is the SD obtained by adding reference information to prior precision. Its derivative $\partial\log m_k/\partial\log s_k$ is $1/(1+s_k^2I_k)$. The partial multiplier equals the non-centered multiplier at zero information and approaches a fixed $1/\sqrt{I_k}$ when information dominates. In a Gaussian model the raw SD must be $s_k/m_k$. Leaving it at one would generally change the prior.</p>
      <h3>Weight groups before recentering</h3>
      <p>The example uses Helmert columns $(1,-1,0)/\sqrt2$ and $(1,1,-2)/\sqrt6$, unit observation variance, $s_k=\tau$ and $I_k=\sum_j n_j Q_{jk}^2$. For group weighting, fix $w_j=1/(1+n_j\widehat\tau^2)$ using a pilot SD and set $d_j=\tau(1-w_j)+w_j$. Scale group $j$ of $Qz$ by $\tau/d_j$, then subtract the resulting average. Since $Q^\top$ removes that average,</p>
      $$q=\tau Q^\top\operatorname{diag}(1/d_j)Qz,$$
      $$|J_z|=\tau^{J-1}\frac{\bar d}{\prod_j d_j}.$$
      <p>For the determinant, rotate $\operatorname{diag}(1/d_j)$ by $[Q,\mathbf1/\sqrt J]$. The last diagonal entry of its inverse is $\bar d$. By cofactors it is the determinant of the upper-left block divided by the full determinant $\prod_j 1/d_j$. Scaling $J-1$ directions by $\tau$ gives the formula. Unequal weights can mix contrasts.</p>
      <details><summary>Multinomial information and sparse Jacobians</summary>
      <p>For a design column $x$ and fixed reference counts $\mu_i$ summing to $N$, multinomial curvature is $N$ times the probability-weighted variance of the column,</p>
      $$I(x)=\sum_i\mu_i x_i^2-\frac{(\sum_i\mu_i x_i)^2}{N}.$$
      <p>The paper used additive probabilities before signals were planted, or products of observed one-way proportions for prior-generated tables. Use lower-order columns of $L$, interaction columns of $U$, or individual unit vectors for population cells. Different references can change efficiency.</p>
      <p>For GDP use the kernel scale $s$ in place of the SD. With $M=\operatorname{diag}(m_k)$ the restricted raw log density includes</p>
      $$-3\sum_i\log(1+|(UMz)_i|/(2s))$$
      $$ -K\log s+\sum_k\log m_k.$$
      <p>In matched POP, standardizing $b/s$ cancels the $s^{-432}$ factor. Then $(b/s)_k=(m_k/s)z_k$ contributes $\sum_k\log(m_k/s)$. Evaluate the Normal density on the compensated lower effects $a_{\rm pop}+L^\top b$, using their term SDs as divisors. The extra augmented coordinates stay standard Normal. Retaining the scales keeps the change triangular even when they are unknown.</p></details>
      <details><summary>What the one-factor check found</summary>
      <p>For 12 groups, the paper set the pilot variance to the larger of $0.01^2$ and</p>
      $$\frac{\sum_j n_j(y_j-\bar y_n)^2-(J-1)}
          {\sum_j n_j-\sum_j n_j^2/\sum_j n_j},$$
      <p>where $\bar y_n$ is the size-weighted mean. Only this estimate was fixed. The current $\tau$ remained unknown. With a standard Normal intercept, the realized grand mean has variance $1+\tau^2/12$.</p>
      <p>Ten sets of innovations were reused at SDs 0.15 and 0.8 with equal group sizes 16 or uneven sizes 1, 3, 12 and 48. Independent integration gave scale and intercept means within 2.50 Monte Carlo standard errors. One uneven small-SD group-weight fit diverged. Across 39 remaining pairs, geometric mean ratios of minimum bulk effective sample size per retained leapfrog, group over contrast scaling, were 0.636 and 0.719 at the smaller SD, 1.001 and 1.146 at the larger, with equal sizes first. This one-factor check gives no universal winner.</p></details>`,
    prediction: {
      options: ['Yes, the pilot acts as another observation', 'No, the Jacobian accounts for the new coordinates'], correct: 1,
      hint: 'Does the pilot change a likelihood term, or the coordinates used to evaluate it?',
    },
    check: ['If the pilot SD changes while the data stay fixed, should the target posterior change?', 'No. With a valid invertible transformation and its Jacobian, only the sampling coordinates and potentially their efficiency change.'],
  },
];
