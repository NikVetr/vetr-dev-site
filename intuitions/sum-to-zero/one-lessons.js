import { fmt } from './figure.js';
import {
  sweepFigure, ridgeFigure, contrastsFigure, recoverFigure, schoolFitFigure, togetherFigure,
  scalesFigure, informationFigure, centeringFigure,
} from './one-figures.js';

const stanRecipe = String.raw`
      <details><summary>Read the model and run it with CmdStan</summary>
        <p>Declare an unconstrained grand mean and a zero-sum vector of standardized deviations. The data supply $\tau$ and $s$. The program computes $v=\tau^2/J$ and $W=s^2+v$ in transformed data.</p>
        <pre><code>parameters {
  real theta;
  sum_to_zero_vector[J] z;
}
transformed parameters {
  vector[J] c = tau * z;
}
model {
  z ~ std_normal();
  theta ~ normal(mu0, sqrt(W));
  ybar ~ normal(theta + c, sigma / sqrt(n));
}</code></pre>
        <p>The free coordinates of $z$ have unit scale. The group SD belongs in the transformation to $c$. This also avoids counting an extra normalizing factor if $\tau$ becomes a parameter. The scale in the prior for <code>theta</code> depends on inputs, so a pedantic compiler check may flag that prior as missing.</p>
        <p>In generated quantities draw one shared shift, undo the sweep, then simulate a school and a pupil in that school.</p>
        <pre><code>real m = normal_rng(v / W * (theta - mu0),
                    s * sqrt(v / W));
real alpha = theta - m;
vector[J] a = c + m;
real new_school = normal_rng(alpha, tau);
real new_pupil = normal_rng(new_school, sigma);</code></pre>
        <p>Create <code>examples/schools/</code> inside your CmdStan directory and put both files there. From the CmdStan directory run the following commands. The example was tested with CmdStan 2.38.</p>
        <pre><code>make examples/schools/schools
cd examples/schools
./schools sample data file=schools.json</code></pre>
        <p>Check $\alpha+a_j=\theta+c_j$ within each draw. Across draws, compare the mean and SD of <code>alpha</code> to the direct calculation at the initial settings. Agreement in one short run is a check of the recipe. Use multiple chains and inspect diagnostics for inference.</p>
      </details>
      <details><summary>What if we estimate the school SD?</summary>
        <p>The fixed SD of 6 was a guess. The <a href="schools-estimated.stan" download>estimated-scale Stan model</a> uses a half-normal prior of scale 10 for $\tau$. Copy <a href="schools.json" download>the same data</a> and remove the line containing <code>"tau"</code>. Build and run <code>schools-estimated</code> as above. In each draw, $\tau$ determines the prior on the fitted mean, the missing shift and the new school’s deviation.</p>
        <pre><code>real v = square(tau) / J;
real W = square(s) + v;
vector[J] c = tau * z;</code></pre>
        <p>Those lines now belong in transformed parameters. Keep the random draw of $m$ in generated quantities. With ten pupils per school the predictive interval should approach 47.7 to 94.2 as the simulation grows. Using the posterior mean of $\tau$ for every draw would miss part of this uncertainty.</p>
      </details>`;

/** @type {import('./lesson.js').Lesson[]} */
export const lessons = [
  {
    id: 'sweep',
    scenes: [
      { label: 'A seven-point gap', params: {}, note: 'The schools average seven points above the population baseline.' },
      { label: 'Equal enrollment', params: { shift: 0, pupils: 10 }, note: 'Equal enrollment gives every school the same weight in the pupil average.' },
      { label: 'One large school', params: { shift: 0, pupils: 100 }, note: 'School E pulls the pupil average upward while the school average stays at 73.' },
    ],
    gesture: 'Drag the orange line or tap a score in rows B–D.',
    brief: String.raw`
      <p>Every fitted score is a baseline plus a school effect. In the population model (POP), we draw school effects independently from a distribution centered at zero. Their actual average $m$ will almost never be zero. If we force the effects to sum to zero, have we lost the population mean and the ability to predict a sixth school?</p>
      <p>The deviations from <em>these schools’ average</em> automatically sum to zero. In the constrained fit (S2Z), we fold $m$ into the intercept and widen its prior. We can <a href="#recover">draw the shift back out</a> to predict a new school.</p>`,
    title: 'Two meanings of the intercept',
    question: 'How can the average move if every score stays put?',
    source: 'Paper 1 · §§1.1–1.2, 2–5',
    intro: 'Five schools report test scores. The dots show their fitted means. Imagine these schools came from a larger population. How much of each score belongs to the population baseline, and how much is particular to that school?',
    tryIt: 'Move the mean deviation to zero. Then give school E more pupils. Which average changes?',
    figure: sweepFigure,
    sum: (p, r) => [['Population mean', r.alpha], ['Mean deviation', p.shift], ['School average', r.theta]],
    caption(p, r, brief) {
      if (brief) return 'The schools average <strong>73</strong>. Counting each pupil instead gives <strong>'
        + fmt(r.pupilMean, 1) + '</strong>. Moving the orange baseline changes neither average.';
      return 'Each orange segment runs from the population mean <strong>' + fmt(r.alpha, 1)
        + '</strong> to a school score. The five deviations average ' + fmt(p.shift, 1)
        + '. Giving each school one vote yields <strong>73</strong>, while weighting by pupil counts gives <strong>'
        + fmt(r.pupilMean, 1) + '</strong>.';
    },
    body: String.raw`
      <h3>One score, many explanations</h3>
      <p>Suppose pupil $i$ in school $j$ scores $y_{ij}$ points. A simple model gives the school a mean $\mu_j$ and the pupil some independent noise of variance $\sigma^2$.</p>
      $$y_{ij}\sim N(\mu_j,\sigma^2),\qquad \mu_j=\alpha+a_j.$$
      <p>School A’s mean of 58 could come from a population mean $\alpha=66$ and a school effect $a_A=-8$. It could equally come from $73-15$. Add 7 to the baseline and subtract 7 from <em>every</em> effect. Every pupil keeps exactly the same likelihood.</p>
      <p>This flat direction is a <strong>shift ridge</strong>. With observations in each school the likelihood identifies the school means, up to sampling uncertainty. Even infinite data within those schools would leave the split between $\alpha$ and the $a_j$ unresolved.</p>
      <p>Vines, Gilks and Wild (1996) called moving the realized average out of the effects and into the baseline <em>sweeping</em>. Paper 1 assumes every retained level is observed. With a proper prior, one can still carry an unobserved level through this change of variables. Its mean then has no likelihood term of its own.</p>
      <h3>Three possible baselines</h3>
      <p>In a classical one-way regression, <strong>reference coding</strong> sets school A’s coefficient to zero. The intercept would be 58 and the effect of B would be $67-58=9$. With <strong>effects coding</strong> the deviations sum to zero. The intercept becomes 73 and the effect of B is $67-73=-6$. The same fitted score has two descriptions.</p>
      <p>In a Bayesian hierarchy, the <strong>population mean</strong> has a further job. It predicts the center of a new school’s distribution. A proper prior can identify a posterior for this baseline even when the likelihood is flat along the shift. Forcing the realized deviations around it to sum to zero would change the model.</p>
      <p>Here is the apparent problem. If effects coding makes the intercept the average of these five schools, have we lost the population mean and the ability to predict a sixth school? We can keep both. The key is to let the fitted intercept carry an extra source of variation, then <a href="#recover">draw the missing shift</a> after fitting.</p>
      <h3>Give the intercept a concrete job</h3>
      <p>Average the realized effects over the $J$ schools. Call this shift $m$. Move it into the intercept and measure each effect from the new baseline.</p>
      $$m=\frac{1}{J}\sum_j a_j,\quad \theta=\alpha+m,\quad c_j=a_j-m.$$
      <p>This operation is called <strong>sweeping</strong>. The contrasts $c_j$ sum to zero, so averaging $\mu_j=\theta+c_j$ gives $\theta$. The blue line is exactly this finite-population grand mean. The number of pupils affects how precisely we can estimate each mean. Here we hold those fitted means fixed to isolate the choice of weights.</p>
      <h3>Where the population enters</h3>
      <p>A hierarchical model treats school effects as independent $N(0,\tau^2)$ draws given a shared standard deviation $\tau$. The expected effect of a fresh school is zero. The five realized effects almost surely average to something else. Their average has variance $\tau^2/J$, which shrinks as we sample more schools.</p>
      <p>The distinction matters for partial pooling. Given $\alpha,\tau,\sigma$, a school’s posterior mean combines its data average $\bar y_j$ with $\alpha$. Multiplying the two Gaussian densities adds their precisions.</p>
      $$E[\mu_j\mid\cdots]=
        \frac{(n_j/\sigma^2)\bar y_j+\tau^{-2}\alpha}
             {n_j/\sigma^2+\tau^{-2}}.$$
      <p>Small samples pull less strongly against the shared mean. This pooling comes from the hierarchy. We can express the very same hierarchy in zero-sum coordinates if we carry its prior through the change of variables. We’ll call sampling the original population effects <strong>POP</strong> and sampling the grand mean and sum-to-zero contrasts <strong>S2Z</strong>. The next lessons explain why sampling can slow down, build the contrast coordinates and show how to get population draws back.</p>`,
    prediction: {
      options: ['It rises toward school E', 'It stays at 73', 'It falls toward school A'], correct: 1,
      hint: 'Give every school one vote. Which weights changed?',
    },
    check: [
      'If school E doubles in size and all fitted school means stay fixed, what happens to the zero-sum intercept?',
      'It stays at 73. Each modeled school contributes once. Refitting with more observations could of course change the estimates.',
    ],
  },
  {
    id: 'ridge',
    scenes: [
      { label: '40 pupils', params: {}, note: 'The population contours stretch along the line of equal predictions.' },
      { label: 'One pupil', params: { pupils: 1 }, note: 'With noisy school means the two frequency ratios are nearly identical.' },
      { label: '200 pupils', params: { pupils: 200 }, note: 'The fastest oscillation in POP now runs almost twelve times as fast as the slowest.' },
    ],
    brief: String.raw`
      <p>More pupils pin down the sum $\alpha+m$, while the priors still govern how we split it. Hamiltonian Monte Carlo has to take steps small enough for the tight direction. A fixed number of those steps barely takes it along the ridge.</p>
      <p>S2Z fits the sum and a scaled difference. Both tighten together. Start the two paths at their centers and watch for the first turn along the broad axis. That measures progress within each posterior, even though the two panels have different scales.</p>`,
    title: 'Why sampling slows down',
    question: 'How can clearer data make a sampler work harder?',
    source: 'Paper 1 · §§1.2, 5 and Appendix F.1 · Paper 2 · Notes 1.4 and 3.6',
    intro: 'Suppose every school now has the same number of pupils. The dashed line shows splits of 73 into a population mean and an average school deviation. The likelihood is flat along the line. The priors determine how far along it we can plausibly go.',
    tryIt: 'Raise the pupil count to 200 and play both paths from the center. Which one reverses along its broad direction first? Compare the turn times below the axes. Each panel has its own scale.',
    figure: ridgeFigure,
    gesture: 'Drag the step marker to trace both paths.',
    caption(p, r, brief) {
      if (brief) return 'Along the broad axis the first turn takes about <strong>' + fmt(r.pop.quarterSteps, 1) + ' steps</strong> in POP and <strong>' + fmt(r.s2z.quarterSteps, 1) + ' in S2Z</strong>. The fastest oscillation is <strong>' + fmt(r.pop.frequencyRatio)
        + ' times</strong> as fast as the slowest in POP and <strong>' + fmt(r.s2z.frequencyRatio) + ' times</strong> in S2Z.';
      return 'Blue contours show the posterior around its center, at radii one and two in standardized coordinates. Each panel has its own zoom. The fastest oscillation is <strong>'
        + fmt(r.pop.frequencyRatio) + ' times</strong> as fast as the slowest in POP and <strong>'
        + fmt(r.s2z.frequencyRatio) + ' times</strong> in S2Z. Orange traces ' + p.steps
        + (p.steps === 1 ? ' step' : ' steps') + ' from the black dot. Each path is one numerical trajectory.';
    },
    body: String.raw`
      <h3>Why the left ellipse becomes a long strip</h3>
      <p>We observe five school averages with mean 73. Give the population mean $\alpha$ a prior with center 70 and SD 4. School deviations have SD 6. Individual scores have residual SD 12. Use independent Gaussian terms throughout.</p>
      <p>For $n$ pupils in each school, the variance of the average deviation $m$ is $v=6^2/5$. The measurement variance of the observed average is $e=12^2/(5n)$. Twice the negative log posterior, up to a constant, is</p>
      $$\frac{(\alpha-70)^2}{16}+\frac{m^2}{v}
        +\frac{(73-\alpha-m)^2}{e}.$$
      <p>Moving one point right and one down leaves the last term fixed. Moving up and right changes it quickly when $e$ is small. More pupils squeeze the cloud across the ridge. Only the prior penalizes motion along it.</p>
      <h3>Which directions does a sampler have to cross?</h3>
      <p><a href="../samplers/">Hamiltonian Monte Carlo</a> gives the parameters an initial push and follows a path through the posterior. The negative log density acts like a potential. In a Gaussian distribution each principal direction behaves like a spring. The narrow direction oscillates rapidly and limits the step size. Moving across the broad direction then takes many small steps.</p>
      <p>The right panel integrates out the uncertain split. We keep $\theta=\alpha+m$ and display one measured contrast $(a_B-a_A)/\sqrt{10}$ on the vertical axis. This scaling gives the contrast the same measurement variance $e$ as the average. The two measurements are independent. As more pupils arrive the ellipse shrinks in both directions together.</p>
      <details><summary>Reproduce the contours and the leapfrog steps</summary>
        <p>Differentiate the quadratic above twice, remembering the factor of one half. On the right, the two independent prior variances are $16+v$ and $v$. The posterior precision matrices are</p>
        $$P_\mathrm{POP}=\begin{pmatrix}
        1/16+1/e&1/e\\1/e&1/v+1/e\end{pmatrix},$$
        $$P_\mathrm{S2Z}=\operatorname{diag}\left(
        \frac1{16+v}+\frac1e,\frac1v+\frac1e\right).$$
        <p>Write $q$ for an offset from the posterior mode. The contours satisfy $q^\top Pq=1$ and $4$. With unit mass, $\ddot q=-Pq$, so the frequency ratio shown is $\sqrt{\lambda_{\max}/\lambda_{\min}}$. In each panel use a fixed step $h=0.75/\sqrt{\lambda_{\max}}$ and initial momentum $p=(1.5,-0.45)$. Each leapfrog step is</p>
        $$\begin{aligned}
          p&\leftarrow p-hPq/2,\\
          q&\leftarrow q+hp,\\
          p&\leftarrow p-hPq/2.
        \end{aligned}$$
        <p>Starting from the center, the first turn along the broad axis takes a quarter of a slow oscillation. Divide that time by $h$ to get about $(\pi/2)\sqrt{\lambda_{\max}/\lambda_{\min}}/0.75$ steps. The figure uses the exact leapfrog phase per step, $2\arcsin(h\sqrt{\lambda_{\min}}/2)$, so the answer can fall between frames. A path can travel out and back before the other one has turned once.</p>
        <p>A diagonal mass matrix can rescale the axes. To rotate into the long diagonal valley you would need off-diagonal terms or a change of coordinates. A different scaling of the displayed contrast also changes the numerical ratio.</p>
        <p>We start at the mode to compare motion. These points are dependent steps along a path. An HMC chain also refreshes momenta and accepts or rejects proposals. The <a href="#metric">metric lesson</a> shows why changing the mass matrix can change the comparison.</p>
      </details>
      <h3>Where did the population mean go?</h3>
      <p>The right panel describes the measured quantities. The omitted split still has uncertainty. We will <a href="#recover">draw it conditionally</a> and then <a href="#school-fit">compare the recovered distribution</a> with the direct fit. This is why we can remove a difficult sampling direction without giving up population inference.</p>`,
    prediction: {
      options: ['No, the ridge stays open', 'Yes, the data close both ends'], correct: 0,
      hint: 'Move the baseline and the deviations by opposite amounts. What happens to the likelihood?',
    },
    check: ['Would removing the prior leave a finite ellipse on the left?', 'No. Without either prior the likelihood still allows every shift along the line. More pupils can tighten the strip but never close its ends.'],
  },
  {
    id: 'contrasts',
    scenes: [
      { label: 'Equal variances', params: {}, note: 'Perpendicular unit arrows keep the circle round and all three variances equal.' },
      { label: 'Negative sum', params: { basis: 'negative' }, note: 'The ellipse stretches toward C, whose variance is twice that of A or B.' },
      { label: 'Two margins', params: { shape: 'tensor', groups: 4 }, note: 'Every row and every column cancels to zero before rounding.' },
    ],
    gesture: 'Tap the left matrix to change basis or the right matrix to switch between Gaussian and Student priors.',
    brief: String.raw`
      <p>Give two free effects independent priors with unit variance. Setting the last effect to the negative of their sum gives it variance $2$. The school listed last gets twice as much prior variance as either of the others.</p>
      <p>An orthonormal basis $Q$ keeps lengths intact. For spherical inputs, $QQ^\top=I-\mathbf1\mathbf1^\top/J$ gives every school the same variance. Apply a basis along each axis of a table and the two covariance signs multiply.</p>`,
    title: 'Symmetric contrasts',
    question: 'Does a sum of zero treat every group equally?',
    source: 'Paper 1 · §1.2, Appendices A.1 and B.1–B.2',
    intro: 'Look straight down the shared mean direction at the plane where three deviations sum to zero. The two orange arrows map a pair of free numbers into that plane. The blue outline traces all pairs of length one.',
    tryIt: 'Switch to Negative sum. Which group gets more variance as the circle stretches? Compare Helmert and Householder, then add a second factor.',
    figure: contrastsFigure,
    caption(p, r) {
      const last = r.covariance.at(-1).at(-1);
      const scale = p.law === 'gaussian' ? 'Gaussian covariance equals scatter.' : 'The multivariate t₄ doubles the covariance at fixed scatter.';
      if (r.interaction) {
        return 'An example with ' + r.dimension + ' free numbers has zero row and column totals before rounding. Each entry on the right gives covariance with the bottom-right cell, whose variance is <strong>' + fmt(last) + '</strong>. ' + scale;
      }
      return 'Each column on the left sums to zero before rounding. The first and last variances are <strong>'
        + fmt(r.covariance[0][0]) + ' and ' + fmt(last) + '</strong>. ' + scale;
    },
    body: String.raw`
      <h3>Why the last group can get more variance</h3>
      <p>For three groups the shared direction is $(1,1,1)$. A point in the plane has the form $(a,b,-a-b)$. The dotted rays point toward increasing A, B and C. Under Negative sum the two input axes become $(1,0,-1)$ and $(0,1,-1)$. Each has length $\sqrt2$ and they share a positive inner product. Moving along both at once stretches the last component most.</p>
      <p>Take $J-1$ independent variables $u_k$ of variance one. Append $-\sum_k u_k$ and the last variance is $J-1$. Its covariance with each earlier entry is $-1$, while earlier pairs have covariance zero. With three independent uniforms on $[-1,1]$, even the shape changes. Their negative sum is concentrated near zero and ranges from $-3$ to $3$.</p>
      <h3>Preserve lengths instead</h3>
      <p>Picture the plane $c_1+c_2+c_3=0$. Choose two mutually perpendicular unit arrows in the plane. In general stack $J-1$ such arrows into a matrix $Q$. Then $c=Qu$ and</p>
      $$\begin{gathered}
        Q^\top Q=I,\quad Q^\top\mathbf1=0,\\
        QQ^\top=P=I-\mathbf1\mathbf1^\top/J.
      \end{gathered}$$
      <p>The first identity preserves length. The last follows because projecting onto the plane simply subtracts the mean. With $u\sim N(0,\tau^2 I)$ the covariance becomes $\tau^2P$. Every group has variance $\tau^2(1-1/J)$ and every distinct pair has correlation $-1/(J-1)$. Permuting group names leaves this Gaussian law unchanged.</p>
      <details><summary>Build the two orthonormal bases by hand</summary>
      <p><strong>Helmert.</strong> Column $k$ begins with $k$ ones, then $-k$, then zeros. Divide by $\sqrt{k(k+1)}$ for unit length. A later column is constant over the earlier column’s support, so their dot product vanishes. Compute $w_k=u_k/\sqrt{k(k+1)}$ and backward sums $S_j=\sum_{k\ge j}w_k$. Then $c_j=S_j-(j-1)w_{j-1}$ with missing terms zero. This takes linear time.</p>
      <p><strong>Householder.</strong> Reflect in the hyperplane normal to $v=e_J+\mathbf1/\sqrt J$ using $I-2vv^\top/(v^\top v)$. The last unit vector lands on $-\mathbf1/\sqrt J$. The first $J-1$ reflected axes must therefore span the contrast plane. For $s=\sum u_k$, subtract $s/(J+\sqrt J)$ from each free entry and append $-s/\sqrt J$.</p>
      <p>For two such bases, $O=Q_1^\top Q_2$ is orthogonal since $Q_1Q_1^\top Q_2=Q_2$. Thus $Q_2=Q_1O$. Rotating a spherical draw preserves its law. For directional scatter $\Sigma$ in basis 1, use $O^\top\Sigma O$ in basis 2. Independence and equal variances alone need not imply rotational symmetry.</p></details>
      <h3>What survives heavier tails?</h3>
      <p>An elliptical draw starts with a uniform direction $U$ in $d$ dimensions and an independent random radius $R$. Stretch with a matrix $C$ to get $X=RCU$. The scatter $\Sigma=CC^\top$ describes shape. Symmetry and $\|U\|=1$ give $E[UU^\top]=I/d$, hence</p>
      $$\operatorname{Cov}(X)=\kappa\Sigma,\qquad \kappa=E[R^2]/d.$$
      <p>This requires a finite second moment. The Student option uses <em>one shared radius</em> for the whole free vector. Its four degrees of freedom give $\kappa=4/(4-2)=2$. For a target constrained SD $s$, use free scatter $s^2 I/[\kappa(1-1/J)]$. Matching an existing Gaussian hierarchy instead requires its original free variance $\tau^2$.</p>
      <details><summary>Prove closure even when the map loses rank</summary>
      <p>The characteristic function of a centered elliptical law has the form $\varphi_X(t)=\psi(t^\top\Sigma t)$. Applying a linear map $A$ just changes the argument.</p>
      $$\varphi_{AX}(t)=\varphi_X(A^\top t)=\psi(t^\top A\Sigma A^\top t).$$
      <p>This proves closure with scatter $A\Sigma A^\top$ even if that matrix has no inverse. When a density exists, use volume on the image subspace. Some <a href="#elliptical">elliptical distributions</a> concentrate on a sphere or a point. When a full-dimensional whitened density has radial generator $g(r^2)$, a shell at radius $r$ contributes volume proportional to $r^{d-1}dr$. Thus</p>
      $$E[R^2]=\frac{\int_0^\infty r^{d+1}g(r^2)\,dr}{\int_0^\infty r^{d-1}g(r^2)\,dr}.$$
      </details>
      <h3>Make every margin vanish</h3>
      <p>For a two-way interaction form $Z=Q_1 X Q_2^\top$ from a free rectangle $X$. Multiplying on the left by $\mathbf1^\top$ or on the right by $\mathbf1$ gives zero. The diagram holds $X$ fixed across bases, so individual entries can move while the prior covariance stays the same under orthonormal choices.</p>
      <p>For any number of factors apply one basis along each axis. Stacking columns turns this into $A=Q_D\otimes\cdots\otimes Q_1$, with $\prod_k(n_k-1)$ free entries. For spherical scatter $s^2I$ and orthonormal bases, multiply the projector entries.</p>
      $$\operatorname{Cov}(Z_i,Z_j)=\kappa s^2\prod_k
        \left(\mathbf1\{i_k=j_k\}-\frac{1}{n_k}\right).$$
      <p>With separable scatter replace each projector by $Q_k\Sigma_k Q_k^\top$. This constructs one pure interaction. Decomposing an entire table also sends variation into its lower-order effects.</p>`,
    prediction: {
      options: ['Negative', 'Zero', 'Positive'], correct: 2,
      hint: 'Look at the off-diagonal entry in each projector, then multiply their signs.',
    },
    check: [
      'With orthonormal bases and a spherical prior of finite positive variance, what is the covariance sign for cells in different rows and columns?',
      'Positive. Both projector entries are negative. Sharing just one index gives one negative factor and one positive factor.',
    ],
  },
  {
    id: 'recover',
    scenes: [
      { label: 'Five schools', params: {}, note: 'At the center of the conditional curve, the three-point gap splits into 2.07 for the population and 0.93 for the schools.' },
      { label: 'Wide prior', params: { prior: 12 }, note: 'The shift stays uncertain even as its conditional density approaches the dashed prior.' },
      { label: 'Forty schools', params: { groups: 40 }, note: 'Averaging over more schools concentrates both densities in a smaller range of shifts.' },
      { label: 'School SD 10', params: { tau: 10 }, note: 'With more variation between schools, more of the same three points go to the schools.' },
    ],
    gesture: 'Drag the orange dot along the density to choose another shift draw.',
    brief: String.raw`
      <p>The zero-sum fit can still predict a sixth school. Its intercept $\theta$ combines a population mean of prior variance $s^2$ and the observed schools’ shift of variance $v=\tau^2/J$. Fit it with the wider variance $W=s^2+v$.</p>
      <p>For each draw, sample $m\mid\theta\sim N(v(\theta-70)/W,s^2v/W)$ at the current scales. Use the SDs from that same draw. Subtract the shift from $\theta$ to recover the population mean and add it to every contrast. The shift cancels for existing schools. A new school gets a fresh deviation around the recovered mean.</p>`,
    title: 'Recovering the population',
    question: 'How do we put back a shift we never fitted?',
    source: 'Paper 1 · §§2–4, Appendix A.2, Theorem A.1',
    intro: 'The five schools average 73. Our prior for the population mean is centered at 70. How should we split the extra three points between the population and these particular schools? The dashed curve shows what we expected of their average deviation before seeing 73.',
    tryIt: 'Drag the orange dot. Notice that every split gives the same fitted mean. Now compare a wider population prior with a larger school SD. Which moves the peak toward zero?',
    figure: recoverFigure,
    sum: (p, r) => [['Population draw', 70 + r.alpha], ['Recovered shift', r.shift], ['Fitted mean', 70 + p.theta]],
    caption(p, r, brief) {
      if (brief) return 'At these scales the average split assigns <strong>' + fmt(r.conditionalMean) + ' points</strong> to the schools. This draw gives a population mean of <strong>' + fmt(70 + r.alpha)
        + '</strong> and a shared shift of <strong>' + fmt(r.shift) + '</strong>.';
      return 'The shift takes <strong>' + fmt(100 * r.weight, 1) + '%</strong> of the gap from 70 in expectation. The conditional SD is '
        + fmt(r.conditionalSD) + '. This draw splits ' + fmt(70 + p.theta) + ' into population mean <strong>' + fmt(70 + r.alpha)
        + '</strong> and shift <strong>' + fmt(r.shift) + '</strong>.';
    },
    body: String.raw`
      <h3>Start with the right constrained fit</h3>
      <p>Recall the <a href="#sweep">five schools</a>. For a sixth school, we need the population mean. We kept the five-school average instead. Its prior carries the uncertainty of both the population mean and the particular schools we observed. We can separate those two contributions in each posterior draw.</p>
      <p>For the algebra only, subtract 70 from every score. Thus $\theta=3$ here means a fitted average of 73 and $\alpha=2$ means a population mean of 72. Hold the scales fixed within each draw. Let $\alpha\sim N(0,s^2)$ independently of $a\sim N(0,\tau^2 I_J)$. Rotate $a$ into its mean direction and its contrast plane with the orthogonal matrix $[\mathbf1/\sqrt J,Q]$. This gives coordinates $\sqrt J\,m$ and $u=Q^\top a$. Spherical Gaussian coordinates are independent. Write $v=\tau^2/J$ for the variance of the average. Then</p>
      $$m\sim N(0,v),\qquad u\sim N(0,\tau^2I).$$
      <p>Consequently the fitted intercept $\theta=\alpha+m$ needs variance $W=s^2+v$. Fit $\theta\sim N(0,W)$ independently of $u$ given the scales, with $c=Qu$. Keep the original priors on $\tau,\sigma$ and use $\theta+c_j$ for school $j$. Reusing $s^2$ alone would give a different model. Two Stan Forums posts by aseyboldt describe the induced prior and give recovery code for a gamma model with a log link.</p>
      <details><summary>Check the Jacobian and the density on the plane</summary>
      <p>Rotation has absolute determinant one. Replacing $\sqrt J\,m$ by $m$ contributes $1/\sqrt J$. Adding $m$ to $\alpha$ is a shear with determinant one. Thus the inverse map contributes $\sqrt J$, exactly the factor that converts the rotated normal into the density of the ordinary average.</p>
      <p>Because $Q$ preserves lengths and volume on its image, the density of $c$ per unit $(J-1)$-dimensional volume is</p>
      $$p(c\mid\tau)=\frac{\exp[-\|c\|^2/(2\tau^2)]}{(2\pi\tau^2)^{(J-1)/2}}.$$
      <p>Evaluating $J$ ordinary normal log densities on the constrained entries counts one extra scale factor. Add $\log\tau$ up to a constant if $\tau$ varies. Alternatively take $z\sim N(0,I_{J-1})$ and use $c=\tau Qz$.</p></details>
      <h3>Complete the square for the missing piece</h3>
      <p>The likelihood uses $\theta,c,\sigma$ exclusively. At fixed $\theta$ and scales, only two prior terms depend on $m$. Their combined quadratic is</p>
      $$\frac{(\theta-m)^2}{s^2}+\frac{m^2}{v}
        =\frac{\theta^2}{W}+\frac{(m-w\theta)^2}{v_c},$$
      $$w=\frac vW,\qquad v_c=\frac{s^2v}{W}.$$
      <p>Integrating over $m$ leaves the assumed $N(0,W)$ law. Reading the other square as a conditional density gives $m\mid\theta,\tau\sim N(w\theta,v_c)$. With prior mean $\mu_0$ replace $\theta$ in the conditional mean by $\theta-\mu_0$ and center its fitted prior at $\mu_0$.</p>
      <h3>One random number per posterior draw</h3>
      <p>Take a fresh standard normal $z$. The slider selects one illustrative value. Set</p>
      $$\begin{gathered}
        m=w\theta+\sqrt{v_c}\,z,\\
        \alpha=\theta-m,\quad a_j=c_j+m.
      \end{gathered}$$
      <p>Use that <em>same</em> $m$ everywhere. The constrained posterior times the missing conditional is the full transformed joint posterior by the chain rule. The inverse map therefore recovers its original distribution. Plugging in only the conditional mean would discard $v_c$ of uncertainty.</p>
      <h3>Predict a sixth school</h3>
      <p>An existing school keeps mean $\theta+c_j$. A new one needs a fresh $N(0,\tau^2)$ effect around the recovered $\alpha$. For one new pupil add independent residual noise too. Conditional on the retained draw and averaging over recovery, the new score has mean $(1-w)\theta$ and variance $v_c+\tau^2+\sigma^2$.</p>
      <p>As $J$ grows, both $w$ and $v_c$ vanish. A diffuse intercept prior also drives $w$ to zero, yet leaves $v_c$ near $\tau^2/J$. A shift centered on zero can still matter greatly for prediction.</p>`,
    prediction: {
      options: ['Yes, if the shifts have the same distribution', 'No, we need one shared shift'], correct: 1,
      hint: 'Write the fitted mean as the sum of the two recovered terms. Which random draws cancel?',
    },
    check: [
      'Would separate draws of the shift for the intercept and the effects give the right answer?',
      'No. Each fitted mean would pick up the difference between two draws. A common shift cancels exactly and preserves the joint distribution.',
    ],
  },
  {
    id: 'school-fit',
    scenes: [
      { label: 'Five schools', params: {}, note: 'Using only the conditional mean gives the right center but loses most of the population variance.' },
      { label: 'More pupils', params: { pupils: 200 }, note: 'The fitted school average becomes precise while the population interval stays broad.' },
      { label: 'More schools', params: { pupils: 200, groups: 50 }, note: 'With fifty schools the two population intervals shrink together and still coincide.' },
      { label: 'New school', params: { view: 'school' }, note: 'The population mean and the next school have the same center. Why does one curve spread farther?' },
      { label: 'Priors', params: { view: 'priors', pupils: 1 }, note: 'If the school average inherits the population prior unchanged, it loses one source of variation.' },
      { label: 'Check SD', params: { view: 'check' }, note: 'Are the observed schools unusually far apart? Use all five scores to question the assumed school SD.' },
    ],
    gesture: (p, r) => p.view === 'priors' ? 'Tap Compare posterior intervals to return to the fitted model.'
      : p.view === 'check' ? (r.check ? 'Choose Try SD 6 or Try SD 10 below the intervals.' : 'Choose Return to five schools to use their scores.')
      : p.view === 'school' || p.view === 'pupil'
      ? 'Choose New school mean or One pupil in the table to change the prediction.'
      : p.view === 'draws'
      ? 'Tap either curve label to return to the exact intervals.'
      : 'Tap Direct POP or Recovered POP to compare simulated draws.',
    brief: String.raw`
      <p>With $J$ schools and $n$ pupils each, averaging leaves two sources of noise. The variance of the average pupil error falls by a factor of $Jn$. The variance of the average school effect falls by a factor of $J$. Only adding schools reduces both.</p>
      <p>Try <strong>Check SD</strong>. With ten pupils per school, only 4.39% of samples from the starting model have this much spread or more. The four contrasts tell us about the school SD. Allowing for uncertainty in that SD widens the prediction for a sixth school.</p>
      <p>The two population curves agree because we restore the random shift <em>including its uncertainty</em>. Keeping its conditional mean alone makes the interval too narrow. Try the <a href="schools.stan" download>Stan model</a> with the <a href="schools.json" download>example data</a> at the original settings.</p>` + stanRecipe,
    title: 'Two fits, one posterior',
    question: 'Can more pupils tell us what more schools would?',
    source: 'Paper 1 · §§2–4 and Appendix A.2, Theorem A.1',
    intro: 'Return to the five schools. This time 73 is the observed average, so the true means are uncertain. Every school has the same number of pupils. Fit the population mean directly, then reconstruct it from a sum-to-zero fit. In the Intervals view, the first two rows should agree for any settings.',
    tryIt: 'Raise pupils per school to 200, then add schools. Which interval narrows most? Choose New school to see what stays uncertain.',
    figure: schoolFitFigure,
    sum: (p, r) => {
      if (p.view === 'check') return [['School variance', p.tau ** 2], ['Sampling variance', 144 / p.pupils], ['Observed mean variance', p.tau ** 2 + 144 / p.pupils]];
      if (p.view === 'priors') return [['Population variance', p.prior ** 2], ['Mean effect variance', r.shift], ['Fitted prior variance', p.prior ** 2 + r.shift]];
      if (p.view === 'school') return [['Population variance', r.recovered.variance], ['Between schools', p.tau ** 2], ['New school variance', r.prediction.school]];
      if (p.view === 'pupil') return [['New school variance', r.prediction.school], ['Within schools', r.prediction.pupil - r.prediction.school], ['Pupil variance', r.prediction.pupil]];
      return [['Plug-in variance', r.plugIn.variance], ['Conditional variance', r.conditional], ['Total variance', r.recovered.variance]];
    },
    caption(p, r, brief) {
      if (p.view === 'priors') return 'Reusing the population prior gives the fitted mean an SD of <strong>' + fmt(p.prior)
        + '</strong>. Including the average school effect gives <strong>' + fmt(Math.sqrt(p.prior ** 2 + r.shift))
        + '</strong>. After seeing 73 the two posterior means are ' + fmt(r.reused.mean) + ' and ' + fmt(r.fitted.mean) + ' respectively.';
      if (p.view === 'check') {
        if (!r.check) return 'The grand mean alone is insufficient to check the spread. Go back to the five schools with individual scores.';
        const percent = 100 * r.check.tail;
        return 'For five schools with ' + p.pupils + (p.pupils === 1 ? ' pupil' : ' pupils') + ' each and school SD ' + fmt(p.tau, 1)
          + ', the chance of a sample SD of at least 11.1 is <strong>' + (percent < 0.01 ? 'below 0.01' : fmt(percent, 2))
          + '%</strong>. Estimating the SD with a half-normal prior of scale 10 gives a 95% interval of <strong>'
          + fmt(r.check.lower, 1) + ' to ' + fmt(r.check.upper, 1) + '</strong> for a new school mean. Dots mark predictive means.';
      }
      if (p.view === 'school' || p.view === 'pupil') {
        const target = p.view === 'school' ? 'a new school mean' : 'one pupil at a new school';
        return 'For ' + target + ', the predictive mean is <strong>' + fmt(r.recovered.mean) + '</strong> points with SD '
          + fmt(Math.sqrt(r.prediction[p.view])) + '. If we knew the ' + p.groups + ' school means exactly and they still averaged 73, the prediction would center on '
          + fmt(r.prediction.exact.mean) + ' with SD <strong>' + fmt(Math.sqrt(r.prediction.exact[p.view])) + '</strong>.';
      }
      if (brief) return p.view === 'draws'
        ? 'Each curve shows the fraction of 2,000 draws below each score. Direct and recovered draws target the same distribution. Small gaps are simulation noise.'
        : 'The posterior SD of the population mean is <strong>' + fmt(Math.sqrt(r.direct.variance)) + '</strong> in both fits. Using only the conditional mean reduces it to <strong>' + fmt(Math.sqrt(r.plugIn.variance)) + '</strong>.';
      if (p.view === 'draws') {
        return 'Each curve gives the fraction of 2,000 simulated population means at or below each score. The labels show sample medians. Blue draws come directly from the posterior. Orange draws start with fitted means and put back the missing shift. Both target a mean of <strong>' + fmt(r.direct.mean) + '</strong>. The small gaps are Monte Carlo noise.';
      }
      return 'Both routes give a population mean of <strong>' + fmt(r.direct.mean) + '</strong> with SD <strong>'
        + fmt(Math.sqrt(r.direct.variance)) + '</strong>. Keeping only the conditional means gives the same center with SD '
        + fmt(Math.sqrt(r.plugIn.variance)) + '. The last row estimates a different quantity, the average true score of these '
        + p.groups + ' schools. Its posterior mean is ' + fmt(r.fitted.mean) + '.';
    },
    body: String.raw`
      <h3>Reduce the data to one number</h3>
      <p>In this worked example the prior for the population mean is $N(70,s^2)$. Each school adds an independent deviation with SD $\tau$. Each pupil adds independent noise with SD 12. Hold these scales fixed. We vary the design while keeping the observed average at 73.</p>
      <p>With $J$ schools and $n$ pupils in each, the school deviations average to $m$ and the pupil errors to $\bar\epsilon$. These averages are independent. Write</p>
      $$\bar y=\underbrace{\alpha+m}_{\theta}+\bar\epsilon,\qquad
        v=\frac{\tau^2}{J},\quad e=\frac{12^2}{Jn}.$$
      <p>Here $v$ is the variance of $m$ and $e$ is the variance of $\bar\epsilon$. Equal enrollment makes the remaining contrasts independent of the grand mean under this Gaussian model. With unequal enrollments, the unweighted average alone would generally lose information.</p>
      <h3>Route 1 · Fit the population mean</h3>
      <p>Viewed from $\alpha$, both $m$ and $\bar\epsilon$ are noise. Their sum has variance $v+e$. Updating the prior with this one measurement gives the first row.</p>
      $$\begin{aligned}
       E(\alpha\mid y)&=70+\frac{s^2(73-70)}{s^2+v+e},\\
       V(\alpha\mid y)&=\frac{s^2(v+e)}{s^2+v+e}.
      \end{aligned}$$
      <h3>Route 2 · Fit the schools, then recover</h3>
      <p>Viewed from $\theta$, only the pupil noise remains. Put $W=s^2+v$. The last row updates the induced prior $N(70,W)$ with measurement variance $e$.</p>
      $$\begin{aligned}
       E(\theta\mid y)&=70+\frac{W(73-70)}{W+e},\\
       V(\theta\mid y)&=\frac{We}{W+e}.
      \end{aligned}$$
      <p>Put $b=s^2/W$. By <a href="#recover">conditional recovery</a>, the expected population mean given $\theta$ is $70+b(\theta-70)$. Substituting the fitted posterior mean gives the center from Route 1. For uncertainty, apply the law of total variance.</p>
      $$V(\alpha\mid y)=
        \underbrace{b^2V(\theta\mid y)}_{\text{across draws}}
        +\underbrace{bv}_{\text{within a draw}}.$$
      <p>The blue segment tracks variation in the conditional mean across draws of $\theta$. Orange accounts for uncertainty about the split within each draw. The third row discards orange. You can keep both terms by calculation here or by sampling a common shift for each draw.</p>
      <details><summary>Check that the variances match</summary>
        <p>Substitute the expression for $V(\theta\mid y)$ and collect the two terms over one denominator.</p>
        $$\begin{aligned}
          b^2\frac{We}{W+e}+bv
          &=\frac{s^2}{W}\frac{s^2e+v(W+e)}{W+e}\\
          &=\frac{s^2(v+e)}{W+e}.
        \end{aligned}$$
        <p>Both posteriors are Gaussian, so matching means and variances proves equality for this target. The general proof in the previous lesson also covers the joint draw of all effects.</p>
      </details>
      <h3>Which sample size matters?</h3>
      <p>Taking more pupils in the same schools drives $e$ toward zero. We then know $\theta$ almost exactly and still have variance $bv$ about $\alpha$. Adding independent schools drives both $e$ and $v$ down. That distinction is why the two intervals behave differently.</p>
      <h3>What happens at the sixth school?</h3>
      <p>Suppose the five school means are known exactly, with school SD 6 and population prior SD 4. Set $e=0$. The three points between 70 and 73 split in proportion to $16$ and $36/5$. The posterior mean of $\alpha$ is $70+3(16/23.2)=72.07$ and its SD is $2.23$. A new school has its own independent deviation, so its mean has SD $\sqrt{16(7.2)/23.2+36}=6.40$. One pupil there adds another $12^2$ of variance.</p>
      <p>The New school view shows this limit beside the prediction for a finite sample. More pupils tell us the existing schools’ means more precisely. Even learning the population mean exactly would leave the variation between schools.</p>
      <h3>Should we believe an SD of six?</h3>
      <p>The five scores are 58, 67, 73, 81 and 86. Their sample SD is 11.1. Does that seem high? The Check SD view uses the four contrasts that were irrelevant for splitting 73 at a fixed scale. They become evidence about the scale itself.</p>
      <p>The squared deviations from 73 sum to 494. A school average has independent noise variance $12^2/n$ on top of its school variance. Rotating to four orthogonal contrasts and dividing by their common SD gives four independent standard normals. The sum of their squares has a known law,</p>
      $$Q=\frac{494}{\tau^2+12^2/n}\sim\chi^2_4.$$
      <p>At $\tau=6$, ten pupils per school give an upper-tail probability of 4.39%. With exact school means it falls to 0.82%. This checks the assumed spread in both fits. The population mean cancels. Trying 10 after seeing the data illustrates sensitivity and cannot independently validate that value.</p>
      <details><summary>How to reproduce the interval without sampling</summary>
        <p>For the example with prior center 70 and average 73, let $D=\tau^2+12^2/n$ and $B=s^2+D/5$. Multiply the half-normal prior by the density of the four contrasts and the average. Dropping constants leaves</p>
        $$L=\frac{\tau^2}{100}+\frac{494}{D}+\frac{9}{B},$$
        $$p(\tau\mid y)\propto\frac{e^{-L/2}}{D^2\sqrt B}.$$
        <p>The chart averages predictive CDFs with these weights at 800 equally spaced midpoints between 0 and 80, then solves for the 2.5% and 97.5% quantiles. For the film’s exact means, the interval is 46.4 to 95.5. Varying the half-normal prior scale to 6 or 20 gives 50.4 to 92.0 or 41.7 to 99.7. Five schools leave considerable uncertainty about the population spread.</p>
      </details>
      <h3>Fit, recover and predict in Stan</h3>
      <p>The Draws view uses independent Gaussian samples from the formulas above. To try the same model with HMC, download the <a href="schools.stan" download>Stan program</a> and its <a href="schools.json" download>five-school data</a>. The files use the initial settings, including ten observations per school. The five observed school averages are 58, 67, 73, 81 and 86.</p>
      ` + stanRecipe,
    prediction: {
      options: ['No, the schools are still a sample', 'Yes, the pupil errors vanish'], correct: 0,
      hint: 'Try More pupils and then More schools. Which source of variation survives perfect measurement?',
    },
    check: [
      'If you can measure all pupils perfectly, will the reported population interval have zero width?',
      'No. We would know this set of schools exactly. Their average deviation from the population is still unknown. A sample of new schools provides information about that difference.',
    ],
  },
  {
    id: 'together',
    scenes: [
      { label: 'Shared intercept', params: {}, note: 'The downward tilt shows how a larger shift for schools leaves less room for teachers.' },
      { label: 'A different draw', params: { innovation: -1.5 }, note: 'Changing only the initial school shift moves the corrected teacher shift above zero.' },
      { label: 'Reversed tilt', params: { xbar: -2, rho: 0.9 }, note: 'A correlated teacher slope and a shifted predictor origin can make the intercept shifts positively correlated.' },
    ],
    gesture: 'Drag the open dot horizontally to change the initial school shift.',
    brief: String.raw`
      <p>Both factors contribute to one fitted line. If a school shift accounts for more of the intercept, less is left for the teachers and the population baseline. Draw the pieces together, conditioning their sum on that line.</p>
      <p>Match the predictors before adding slopes. Since $x=(x-3)+3$, a slope on $x$ contributes to both the slope and the intercept in the centered model.</p>`,
    title: 'Joint shifts and slopes',
    question: 'Why must we recover the shifts together?',
    source: 'Paper 1 · §5, Appendices C.1–C.2 and D.1–D.2',
    intro: 'Let schools (factor A) change the intercept and teachers (factor B) change both intercept and slope. Both factors help explain the same fitted line, so learning one shift changes the plausible values of the others.',
    tryIt: 'Move the initial shift for A. Watch the corrected shift for B. Then change the predictor average.',
    figure: togetherFigure,
    caption(p, r, brief) {
      if (brief) return 'The two intercept shifts have conditional covariance <strong>' + fmt(r.covariance[0][1])
        + '</strong>. Their joint adjustment keeps the fitted line fixed.';
      return 'The ellipses sit one and two Mahalanobis units from the conditional center. The intercept shifts have conditional covariance <strong>'
        + fmt(r.covariance[0][1]) + '</strong>. The recovered population coefficients (' + fmt(r.beta[0]) + ', ' + fmt(r.beta[1])
        + ') combine with the three shifts to give the fitted line (' + fmt(p.theta) + ', 0.50).';
    },
    body: String.raw`
      <h3>Sweep a line, one coefficient at a time</h3>
      <p>Let each group have an intercept and slope deviation $u_j\sim N(0,\Sigma)$, independent across groups. Define $m=\sum_j u_j/J$ and $c_j=u_j-m$. Even if intercepts and slopes correlate, $\operatorname{Cov}(m,u_j)=\Sigma/J=\operatorname{Var}(m)$. The covariance with $c_j$ cancels. Joint normality gives independence.</p>
      <p>With $K$ coefficients, put $C=[c_1,\ldots,c_J]$. For $\Sigma=LL^\top$ one can generate $C=LZQ^\top$ from $K(J-1)$ independent standard normals. Since multiplying on the right by $Q^\top$ preserves each row’s norm, the log density on the contrast space is, up to a constant,</p>
      $$-(J-1)\log|L|-\tfrac12\|L^{-1}C\|_F^2.$$
      <p>Here the squared Frobenius norm sums all squared entries. Evaluating $J$ multivariate normals would require adding $\log|L|$ to restore the scale term.</p>
      <h3>Match the predictor before moving a slope</h3>
      <p>Suppose the population line uses $x-\bar x$ and the varying slope multiplies raw $x$. A shift of one unit in slope adds $\bar x$ units at the population line’s origin. The example stacks the school intercept, teacher intercept and teacher slope shifts into $m$. Check the design identity</p>
      $$H=\begin{pmatrix}1&1&\bar x\\0&0&1\end{pmatrix},\quad
        (1,x-\bar x)H=(1,1,x).$$
      <p>Thus $\theta=\beta+Hm$ absorbs all three shifts without changing any fitted value. If both designs center the slope, drop the $\bar x$ entry. With several factors stack their matching maps side by side. Crossed and nested labels both work with unique level IDs. Other likelihood aliases can remain, for instance moving all children of one parent against that parent.</p>
      <h3>Condition on a shared sum</h3>
      <p>Independently take $\beta\sim N(\beta_0,V_0)$ and $m\sim N(0,S)$ with one block $\Sigma_f/G_f$ per factor of $G_f$ levels. Here $V_0=I$, $\beta_0=0$, all shift variances are one and only the teacher pair correlates. The fitted slope is 0.5. Define</p>
      $$W=V_0+HSH^\top,\qquad K_m=SH^\top W^{-1}.$$
      <p>The induced prior is $\theta\sim N(\beta_0,W)$. Subtract $K_m(\theta-\beta_0)$ from $m$. The residual has zero covariance with $\theta$ and is therefore independent of it. Expanding its variance gives</p>
      $$\begin{aligned}
        E[m\mid\theta]&=K_m(\theta-\beta_0),\\
        \operatorname{Var}(m\mid\theta)&=S-K_mHS.
      \end{aligned}$$
      <p>For scalar factors sharing a single intercept, the off-diagonal covariance is $-S_f S_g/W$. With slopes the blocks become matrix products and individual entries can have either sign.</p>
      <h3>Matheron’s correction</h3>
      <p>Simulate independent prior draws $\beta^*,m^*$ and compute their implied sum $\theta^*$. The open dot shows the two intercept shifts from one example draw. Reuse its independent residual and replace only the fitted sum. Solve $W\delta=\theta-\theta^*$ and set</p>
      $$\beta=\beta^*+V_0\delta,\qquad m=m^*+SH^\top\delta.$$
      <p>The changes add to $W\delta$, exactly the discrepancy. Adding each shift to every contrast of its factor finishes recovery. The solve here has dimension two even if dozens of factors contribute shifts.</p>
      <details><summary>Choose the smaller Gaussian solve</summary>
      <p>With independent population priors, solve only on proper rows touched by $H$. Flat rows supply no prior precision. Recover $\beta=\theta-Hm$ afterward, assuming a proper posterior. A fixed-only row can still inform shifts through prior correlations. If its prior is independent of the matched coefficients, it can retain a Laplace, horseshoe or R2D2 prior without changing this recovery calculation.</p>
      <p>Alternatively whiten shifts as $m_f=L_f r_f$ where $L_f L_f^\top=\Sigma_f$. Let $T$ be the square root of diagonal population precision and concatenate $F=[TH_fL_f]_f$. Expanding $\|T(\theta-\beta_0)-Fr\|^2$ gives the precision and linear term</p>
      $$\begin{aligned}
        P&=F^\top F+\operatorname{blockdiag}(\gamma_f I),\\
        h&=F^\top T(\theta-\beta_0)+h_{\rm grp}.
      \end{aligned}$$
      <p>Gaussian factors give $\gamma_f=G_f$ and zero group term. With level precisions $\lambda_{fg}$ use $\gamma_f=\sum_g\lambda_{fg}$ and $h_{{\rm grp},f}=-\sum_g\lambda_{fg}L_f^{-1}c_g^{(f)}$. Solve for $P^{-1}h$ and use the Cholesky factor for a draw of covariance $P^{-1}$. This route is useful when shifts are fewer than active rows.</p></details>
      <details><summary>Independent slopes give a rank-one shortcut</summary>
      <p>With independent slopes and diagonal population precision the only shared row may be the intercept. Write that row as $v^\top$ with precision $q$. The shift precision is $D^{-1}+qvv^\top$, with diagonal $D_{kk}=\tau_k^2/(\gamma+\tau_k^2 q_k)$ and $q_k$ the matched non-intercept precision or zero. Set $a=Dv$ and $\rho=qv^\top a$.</p>
      <p>Multiplying out verifies the Sherman–Morrison inverse $D-qaa^\top/(1+\rho)$. The determinant gains a factor $1+\rho$ over $|D^{-1}|$. For a zero-mean draw take $\xi\sim N(0,D)$ and subtract</p>
      $$\frac{q\,a(v^\top\xi)}{\sqrt{1+\rho}(1+\sqrt{1+\rho})}.$$
      <p>Expanding the variance gives the same inverse. Add the conditional mean. Each step needs just vector operations.</p></details>
      <details><summary>What if the prior is elliptical?</summary>
      <p>The exact induced density follows by substituting $\beta=\theta-Hm$ and $u_g^{(f)}=c_g^{(f)}+m_f$ into the independent priors. For fixed contrasts, collect the group terms into one function of the shifts.</p>
      $$h_c(m)=\prod_{f,g}p_f(c_g^{(f)}+m_f).$$
      <p>Each of the $K_f$ coefficients for factor $f$ contributes $\sqrt{G_f}$ to the inverse Jacobian. Multiply by those factors and integrate out the shifts.</p>
      $$\left(\prod_f G_f^{K_f/2}\right)
        \int p_\beta(\theta-Hm)h_c(m)\,dm.$$
      <p>The conditional density of $m$ is proportional to the integrand. Writing $m_f=L_fr_f$ cancels one determinant per factor, leaving $|L_f|^{-(G_f-1)}$. Gaussian log densities separate because $\sum_g c_g^{(f)}=0$ cancels the cross term. General radial generators can still couple shifts and contrasts. One may retain the shifts, expose scale mixtures or tackle the integral directly. Gaussian correction also requires a Gaussian population law on the conditioned rows.</p></details>`,
    prediction: {
      options: ['Add 2 to the slope alone', 'Add 2 to the slope and subtract 6 from the intercept', 'Add 2 to the slope and 6 to the intercept'], correct: 2,
      hint: 'Expand 2(x − 3) and find what you must add to get 2x.',
    },
    check: [
      'If the fixed slope multiplies x − 3 and the group slope multiplies x, where does a mean slope of two go?',
      'Add two to the population slope and six to its centered intercept. Together they contribute exactly 2x.',
    ],
  },
  {
    id: 'scales',
    scenes: [
      { label: 'Unequal precision', params: {}, note: 'The positive contrast of the more precise group favors a negative shift.' },
      { label: 'Equal precision', params: { precision: 1 }, note: 'All three groups carry equal weight, so their contrasts cancel from the shift density.' },
      { label: 'Precise group 3', params: { precision: 8, contrast: -1.5 }, note: 'A negative contrast pulls the shift above zero to keep the third effect near its prior center.' },
    ],
    gesture: 'Drag the group 3 contrast and watch the other two compensate.',
    brief: String.raw`
      <p>Each effect has to equal its fitted contrast plus the same shift $m$. A precise prior on one group pulls $m$ toward the negative of that group’s contrast. Equal precisions make these pulls cancel.</p>
      <p>Changing a contrast moves the center of the Gaussian conditional. Its curvature depends on the precisions, which we held fixed. The fitted probabilities also stay fixed when we redistribute the shift.</p>`,
    title: 'Unequal scales and heavy tails',
    question: 'When does a contrast tell us about the missing mean?',
    source: 'Paper 1 · §5, Appendices E.1–E.3 and F.2',
    intro: 'Three groups have a grand mean of one. The first two have unit prior precision. The last can be tightly concentrated or free to wander. When that group is usually near zero, a large positive contrast favors a negative shift.',
    tryIt: 'Set precision to one and move the contrast. Repeat at eight. Watch the density and the information matrix separately.',
    figure: scalesFigure,
    caption(p, r) {
      return 'The conditional shift has mean <strong>' + fmt(r.conditionalMean) + '</strong> and SD ' + fmt(r.conditionalSD)
        + '. The matrix entries sum to ' + fmt(r.commonInformation) + ' units of information about a common change in log SD. A logit model gives group 3 probability ' + fmt(r.probability, 3) + ' for every possible shift.';
    },
    body: String.raw`
      <h3>Different prior spreads break independence</h3>
      <p>Let independent deviations have covariances $\Sigma_j$ and write $m$ for their unweighted average. Then</p>
      $$\operatorname{Cov}(m,c_j)=\Sigma_j/J-\sum_k\Sigma_k/J^2.$$
      <p>If the covariances differ, at least one of these terms survives. A group with very low variance needs $a_j=c_j+m$ near zero. It pulls the shift toward $-c_j$. The example sets the first two contrasts to $-c_3/2$.</p>
      <h3>Integrate the shift anyway</h3>
      <p>Let $Q_j=\Sigma_j^{-1}$ and $Q_0$ be the population precision. Substitute $\alpha=\theta-m$ and $a_j=c_j+m$ into the normalized Gaussian log priors. Their sum has the form $\ell(0)+m^\top h-m^\top Pm/2$ with</p>
      $$\begin{aligned}
        P&=Q_0+\sum_jQ_j,\\
        h&=Q_0(\theta-\mu_0)-\sum_jQ_jc_j.
      \end{aligned}$$
      <p>Completing the square gives $m\mid\theta,C\sim N(\hat m,P^{-1})$ with $\hat m=P^{-1}h$. Integrating the centered Gaussian kernel in $K$ dimensions gives the joint log prior of the fitted coordinates</p>
      $$\ell(\hat m)+\tfrac K2\log(2\pi J)-\tfrac12\log|P|.$$
      <p>The $J$ comes from changing ordinary averages into unit mean coordinates. Keep the determinant when learning scales. It changes with them. Here $\mu_0=0$, $\theta=1$ and $q_1=q_2=1$, so the conditional mean is especially simple.</p>
      $$\hat m=\frac{q_0-(q_3-1)c_3}{q_0+2+q_3}.$$
      <p>This is why moving the contrast has no effect when $q_3=1$. And when $q_3$ is very large, $\hat m$ approaches $-c_3$.</p>
      <h3>Turn heavy tails into unequal precisions</h3>
      <p>Give every level its own independent $\lambda_j\sim\operatorname{Gamma}(\nu/2,\nu/2)$ in shape–rate form. Conditional on it use $N(0,\Sigma_t/\lambda_j)$. Integrating $\lambda_j$ gives a multivariate Student distribution. A small precision allows an unusually large effect. Substituting $Q_j=\lambda_j\Sigma_t^{-1}$ above gives the exact conditional update. Include the gamma densities in the fit.</p>
      <p>For $\nu>2$ the marginal covariance is $\nu\Sigma_t/(\nu-2)$, so multiply a desired covariance by $(\nu-2)/\nu$ to obtain scatter. A Student population coefficient can likewise use a single mixing variable per coefficient, including the Cauchy case $\nu=1$ where variance is undefined.</p>
      <details><summary>Why does the mixture give a Student law?</summary>
      <p>For a $d$-vector $a$ write $r^2=a^\top\Sigma_t^{-1}a$. Multiplying the normal and gamma kernels leaves a gamma integral in the precision, with shape $k=(\nu+d)/2$ and rate $b=(\nu+r^2)/2$.</p>
      $$\int_0^\infty \lambda^{k-1}e^{-b\lambda}\,d\lambda = \Gamma(k)b^{-k}.$$
      <p>Only $b$ depends on $a$. Factor $\nu/2$ out of $b$ to get a density proportional to $(1+r^2/\nu)^{-(\nu+d)/2}$.</p>
      <p>This is the Student kernel. One shared precision, as in <a href="#contrasts">the spherical example</a>, keeps the mean and contrasts independent conditional on that precision. Level-specific precisions generally destroy that separation.</p></details>
      <h3>Changing the likelihood is easier</h3>
      <p>For a Bernoulli response, $p_j=\operatorname{logit}^{-1}(\theta+c_j)$ is unchanged by recovery. The same argument works whenever the full likelihood depends on these parameters only through preserved predictors. A missing level can be supplied by its prior. Shared predictors, correlated levels or ordered parameters need separate checks of the mapping and prior.</p>
      <p>With a logistic <em>population prior</em>, retain an auxiliary shift $m=Lz/\sqrt J$ for homogeneous Gaussian groups. Give $z$ a standard normal density and evaluate the exact population prior at $\theta-Hm$. Its likelihood derivative in $z$ is zero. For a standard logistic prior with $p=\operatorname{logit}^{-1}(\alpha)$ the density is $p(1-p)$, so negative log curvature is $2p(1-p)\le1/2$. A single Bernoulli observation contributes at most $1/4$.</p>
      <h3>What do the retained locations tell us about scale?</h3>
      <p>For scalar deviations write $\ell_j=\log s_j$, $q_j=e^{-2\ell_j}$ and $\pi_j=q_j/P$. The matrix above measures expected information about the log SDs in the <em>latent</em> locations $(\theta,c)$ conditional on those scales. Each group provides one latent draw, regardless of pupil counts.</p>
      $$\mathcal I=2I-4\operatorname{diag}(\pi)+2\pi\pi^\top.$$
      <details><summary>Derive the missing information with Louis’s identity</summary>
      <p>The complete score is $S_j=q_ja_j^2-1$. Independent squared standard normals give complete information $2I$. Differentiating under the integral makes the marginal score the conditional expectation of this score. Total variance says to subtract the expected conditional score covariance.</p>
      <p>Write $a_j=r_j+\epsilon$ where $r_j=c_j+\hat m$ and the same $\epsilon\sim N(0,1/P)$ appears in every group. Since $\epsilon$ and its square are uncorrelated and $\operatorname{Var}(\epsilon^2)=2/P^2$, expansion gives</p>
      $$\operatorname{Cov}(S_j,S_k\mid\theta,c)
        =q_jq_k\left(\frac{4r_jr_k}{P}+\frac{2}{P^2}\right).$$
      <p>The conditional mean is orthogonal to the residual, so $E[r_jr_k]=\mathbf1\{j=k\}/q_j-1/P$. Substitute to get missing information $4\operatorname{diag}(\pi)-2\pi\pi^\top$. Subtraction proves the formula. One can also differentiate the Gaussian covariance $V$ of $(\theta,Q^\top c)$ and compute $\tfrac12\operatorname{tr}(V^{-1}V_j'V^{-1}V_k')$.</p></details>
      <details><summary>Why sweep the log scales too?</summary>
      <p>Model $\ell_j=\gamma+b_j$ with independent $N(0,\omega^2)$ deviations. Sweep again, adding $\omega^2/J$ to the intercept prior variance. At equal scales $\tau$, the information is an identity multiple plus a constant matrix. Mean and contrast directions diagonalize it. For population SD $s_0$ the common direction carries</p>
      $$\mathbf1^\top\mathcal I\mathbf1
        =2(J-1)+2\tau^4/(Js_0^2+\tau^2)^2.$$
      <p>Integrating out the mean reduces the negative log prior quadratic by $h^2/(2P)$ in the scalar case. Collect coefficients of $\theta^2$, $\theta c_j$ and $c_jc_k$. With group likelihood precisions $w$ the resulting precision for $\theta$ at fixed contrasts is $\sum_j w_j+q_0\sum_j q_j/P$. The cross block between $\theta$ and free contrasts is $(w+q_0q/P)^\top Q$, and the contrast precision is</p>
      $$Q^\top[\operatorname{diag}(w+q)-qq^\top/P]Q.$$
      <p>The extra cross term shrinks with a diffuse intercept prior or as $J$ grows with group precisions bounded above and away from zero. For Gaussian <em>residual</em> log SDs every observation contributes two information units, so equal group counts give orthogonality there.</p></details>`,
    prediction: {
      options: ['The shift ignores the group precisions', 'Recovery conditions on a contrast while information averages over locations'], correct: 1,
      hint: 'Set precision to eight, move only the contrast and watch the density’s center.',
    },
    check: [
      'Why can moving a contrast move the recovered shift without changing the information matrix?',
      'Recovery conditions on a particular contrast. The information calculation averages over all possible locations at the chosen scales.',
    ],
  },
  {
    id: 'information',
    scenes: [
      { label: 'Unequal counts', params: {}, note: 'Both bars shrink after sweeping, but some coupling remains.' },
      { label: 'Balanced counts', params: { second: 8 }, note: 'Equal counts make the two contributions to the cross term cancel exactly.' },
      { label: 'Tight prior', params: { first: 1, second: 0, prior: 0.1 }, note: 'The absolute loss falls while the fraction of starting precision lost rises.' },
    ],
    gesture: 'Drag either group count to see what happens as the counts meet.',
    brief: String.raw`
      <p>Allowing group effects to adjust takes some precision away from the intercept. Sweeping removes a shared direction, so that absolute loss can only shrink at fixed scales. With balanced counts the contrast directions are orthogonal to the intercept.</p>
      <p>The fractional loss divides by a starting precision that also changes. A tight population prior can make this fraction grow even as the absolute loss shrinks. If the group SD $\tau$ is unknown, it can still couple to the contrasts.</p>`,
    title: 'What sweeping removes',
    question: 'Can less coupling mean more correlation?',
    source: 'Paper 1 · §5 and Appendix F.1',
    intro: 'Take two schools, unit noise variance and fixed scales. How much intercept precision disappears when we let the school effects adjust? The top bars show that loss. The bottom bars divide each loss by its own starting precision.',
    tryIt: 'Match the counts. Then try counts of 1 and 0, a population prior SD of 0.1 and group SD of 1.',
    figure: informationFigure,
    caption(p, r) {
      const comparison = r.sweptR2 > r.conventionalR2 ? 'rises' : r.sweptR2 < r.conventionalR2 ? 'falls' : 'stays unchanged';
      return 'Sweeping removes <strong>' + fmt(r.gap, 3) + '</strong> from the cross term. The squared multiple correlation '
        + comparison + ' as the starting precision changes from ' + fmt(r.A) + ' to ' + fmt(r.inducedA)
        + '. The upper scale runs to the original cross term and the lower scale runs to one.';
    },
    body: String.raw`
      <h3>Let the group effects respond</h3>
      <p>Partition a precision matrix into intercept block $A$, cross block $B$ and group block $D$. Move the intercept by $v$. Minimizing the resulting quadratic over group changes $b$ gives $Db=-B^\top v$. Substitution leaves the Schur complement</p>
      $$A-BD^{-1}B^\top.$$
      <p>For a scalar intercept and Gaussian posterior the fraction $BD^{-1}B^\top/A$ is the squared multiple correlation. Indeed the intercept variance given groups is $1/A$, while its marginal variance is the reciprocal of the Schur complement.</p>
      <h3>See the cancellation for two groups</h3>
      <p>Write $N=n_1+n_2$, $q=\tau^{-2}$ and $s$ for the population prior SD. Originally $B=(n_1,n_2)$ and $D$ has diagonal $n_j+q$. Restricting to the contrast $(1,-1)/\sqrt2$ gives $B_c=(n_1-n_2)/\sqrt2$ and $D_c=N/2+q$. The gap between the cross terms is</p>
      $$\begin{aligned}
        \Delta&=\sum_j\frac{n_j^2}{n_j+q}-\frac{(n_1-n_2)^2}{N+2q}\\
        &=\frac{(Nq+2n_1n_2)^2}{(n_1+q)(n_2+q)(N+2q)}.
      \end{aligned}$$
      <p>Equal counts give zero cross block after sweeping. This is Cox–Reid orthogonality in the likelihood, meaning the expected cross derivative vanishes. With slopes, equal weighted design Gram matrices give the same cancellation because the contrast columns sum to zero.</p>
      <h3>The denominator can fall faster</h3>
      <p>The original intercept precision is $A=N+s^{-2}$. The grand mean has $A_c=N+(s^2+\tau^2/2)^{-1}$. For counts $(1,0)$, $\tau=1$ and $s=0.1$, the loss decreases from $1/2$ to $1/3$, yet $A$ falls from 101 to about 2.96. The squared correlation rises from about 0.005 to 0.113. One prior already held the population intercept very tightly.</p>
      <p>These two precisions concern different intercepts. A smaller cross term alone gives no ordering of posterior uncertainty for a common target and no guarantee of faster sampling.</p>
      <details><summary>Prove the matrix inequality for many factors</summary>
      <p>Stack the orthonormal contrast maps into a block diagonal matrix $E$ and let $U$ span the complementary mean directions. Assume $D$ is positive definite and use compressed blocks $BE$ and $E^\top DE$. The columns of $R=D^{1/2}E$ and $V=D^{-1/2}U$ span complementary orthogonal spaces since $R^\top V=0$. Their projectors add to the identity.</p>
      $$I-R(R^\top R)^{-1}R^\top=V(V^\top V)^{-1}V^\top.$$
      <p>Multiply on the left by $BD^{-1/2}$ and on the right by its transpose. The left side becomes the difference of the two cross terms. The right becomes</p>
      $$M(U^\top D^{-1}U)^{-1}M^\top,\quad M=BD^{-1}U.$$
      <p>Every quadratic form of this matrix is nonnegative. This is the Loewner ordering. With a common $A$ it also orders the profiled precisions. A changed prior can alter $A$ or even invalidate compression of the other blocks.</p></details>
      <details><summary>Handle singular designs and unequal Fisher weights</summary>
      <p>In a crossed design both sets of indicator columns sum to ones. Their combined likelihood Gram matrix is singular. At the same fitted predictor and positive semidefinite weights $W$, profile the likelihood in a direction $v$ by minimizing</p>
      $$\|W^{1/2}(Xv+Zb)\|^2.$$
      <p>Here $X$ is the population design and $Z$ the group design. Restricting $b$ to contrasts reduces the choices, so the minimum can only increase. This argument needs no inverse.</p>
      <p>The cross block between two factors is $Q_1^\top C Q_2$ with $C$ the table of summed cell Fisher weights. If $C_{ij}=a_i+b_j$ it vanishes. Equal counts alone can fail. For one logistic observation per cell with logits $(0,1,1,2)$, weights $p(1-p)$ give a cross entry about $-0.019$ for aligned unit contrasts.</p></details>`,
    prediction: {
      options: ['Yes, the group SD still controls their spread', 'No, balance makes every parameter independent'], correct: 0,
      hint: 'Check which two directions are orthogonal. Does the claim also cover the scale?',
    },
    check: [
      'Can an exactly balanced Gaussian design still have dependence between contrasts and the unknown group SD?',
      'Yes. Orthogonality here concerns the intercept and contrasts at fixed scales. The spread of the contrasts still depends on the group SD.',
    ],
  },
  {
    id: 'centering',
    scenes: [
      { label: 'Partial scaling', params: {}, note: 'Unequal scaling changes the average, so recentering moves all three groups together.' },
      { label: 'Physical units', params: { mode: 'physical' }, note: 'Each input already has its final value and every line runs flat.' },
      { label: 'Unit coordinates', params: { mode: 'unit' }, note: 'Multiplying every input by the same group SD preserves the zero sum.' },
    ],
    gesture: 'Tap the scaled points to cycle through the three scaling rules.',
    brief: String.raw`
      <p>Writing a contrast as $c=\tau z$ moves its dependence on the group SD from the prior into the likelihood. Standardized coordinates often help with weak data, while physical units can suit strong data.</p>
      <p>Partial scaling lets the groups differ. Scaling can spoil the zero sum, so project back onto the contrast plane and include the volume change in the density. Two maps that coincide at one SD can behave differently everywhere else.</p>`,
    title: 'How to scale a contrast',
    question: 'Which coordinates stay easy to sample as the scale changes?',
    source: 'Paper 1 · §5, Appendix F.3 and Table 1',
    intro: 'We have removed the common shift. We can still express the remaining contrasts in score points, in units of their SD, or somewhere between. Here group 2 has data precision one and the outer groups can differ greatly.',
    tryIt: 'Compare all three modes at a small group SD. In Partial mode, increase group 3 precision and watch the other two contrasts.',
    figure: centeringFigure,
    caption(p, r) {
      return 'The dashed line marks zero. Scaling first leaves an average of <strong>'
        + fmt((r.scaled[0] + r.scaled[1] + r.scaled[2]) / 3) + '</strong>, then recentering removes it. Along the unit contrast between groups 1 and 3, physical precision is '
        + fmt(r.physicalPrecision) + ' and standardized precision is ' + fmt(r.unitPrecision)
        + '. The selected map has log determinant <strong>' + fmt(r.logJacobian) + '</strong>.';
    },
    body: String.raw`
      <h3>Separate the two decisions</h3>
      <p>Sweeping removes the average effect. Scaling chooses how the remaining effects move when $\tau$ changes. Suppose observed group averages have precisions $w_j$ and set $W=\operatorname{diag}(w)$. Consider the same physical contrast in two coordinate systems.</p>
      <p><strong>Physical.</strong> Write $c=Qh$ with $h\sim N(0,\tau^2 I)$. The likelihood contributes $Q^\top W Q$ to precision, the prior adds $\tau^{-2}I$. As $\tau$ approaches zero the allowed range of $h$ collapses. A sampler moving between wide and narrow regions encounters a <a href="../samplers/#funnel">funnel</a>.</p>
      <p><strong>Standardized.</strong> Write $c=\tau Qz$ with $z\sim N(0,I)$. The precision becomes $I+\tau^2Q^\top WQ$. With weak data it stays near one in each direction. With strong data the product $\tau(Qz)_j$ is pinned near $\bar y_j-\theta$. Increasing $\tau$ forces a compensating decrease in magnitude, tracing a curved path.</p>
      <p>For $\eta=\log\tau$ the likelihood Fisher cross term is $\tau^2 z^\top Q^\top WQ$. Its prior average vanishes by symmetry even when it is large at individual draws. This helps explain why physical coordinates may suit strong data.</p>
      <p>There is another direction to check. How sharply does the density bend as we change $\eta$ itself? With standardized effects, changing $\eta$ moves the predictor at rate $\tau Qz$. The resulting information goes to zero like $\tau^2$ for fixed $z$ and design. This removes one source of steep curvature near zero. The prior on $\eta$ still contributes its own curvature and can be steep there.</p>
      <details><summary>Derive all six location and scale blocks</summary>
      <p>Cross three choices of group coordinates with keeping or sweeping the shift. In each case the location precision is design transpose times $W$ times design, plus prior precision. Put $q=\tau^{-2}$, $s$ the population prior SD, $V=s^2+\tau^2/J$, and $P=QQ^\top$.</p>
      <p><strong>Centered group means.</strong> Keep $\alpha$ and the actual means $\mu$. The prior penalty $\|\mu-\alpha\mathbf1\|^2/(2\tau^2)$ gives blocks $s^{-2}+Jq$, $-q\mathbf1^\top$, $W+qI$. After integrating the intercept, the mean component of $\mu$ has variance $V$ for its ordinary average. Its precision matrix becomes</p>
      $$W+qP+\mathbf1\mathbf1^\top/(J^2V).$$
      <p>Off-diagonals remain negative even with equal weights. Rotating to mean and contrast coordinates diagonalizes this balanced block.</p>
      <p><strong>Physical or unit deviations.</strong> Use $B=I$ and $T=s^2$ for conventional effects, $B=Q$ and $T=V$ for swept effects. The predictor is intercept plus $bBu$ with $b=1$ in physical units or $b=\tau$ in standardized units. The four remaining location matrices follow at once.</p>
      $$\begin{pmatrix}
       T^{-1}+\sum_j w_j & b w^\top B\\
       b B^\top w & b^2(B^\top W B+qI)
      \end{pmatrix}$$
      <p><strong>Expected log-scale curvature.</strong> Start with the negative second derivative of the log prior on $\eta$. For centered or physical coordinates add two units per Gaussian deviation, giving $2J$ or $2(J-1)$ after sweeping. For standardized coordinates the likelihood derivative of the predictor is $\tau Bu$. Its expected squared weighted norm gives $\tau^2\operatorname{tr}(B^\top WB)$, equal to $\tau^2\sum_j w_j$ times 1 or $(J-1)/J$.</p>
      <p>In all swept cases add the contribution of $\theta\sim N(0,V)$. With $v=\tau^2/J$, twice differentiating $(\log V+\theta^2/V)/2$ in $\eta$ gives</p>
      $$\frac{2vs^2}{V^2}-\frac{2\theta^2v(s^2-v)}{V^3}.$$
      <p>Substitute $E[\theta^2]=V$ to get $2v^2/V^2$, exactly the extra term in the common log-SD information. Location–scale cross terms average to zero under the conditional prior.</p></details>
      <h3>Let sparse and dense groups use different scales</h3>
      <p>Choose fixed fractions $f_j=1/(1+\hat\tau^2w_j)$ with a pilot SD $\hat\tau$ of one here. Sparse groups get fractions near one, dense groups near zero. Take $u=Qz_{\rm raw}$ and compute</p>
      $$\begin{gathered}
        d_j=\tau(1-f_j)+f_j,\\
        t_j=\tau u_j/d_j,\qquad c_j=t_j-\bar t.
      \end{gathered}$$
      <p>Physical mode sets every fraction to zero. Unit mode sets them all to one. With mixed fractions subtracting the average is essential. A change to one group can move every other group.</p>
      <details><summary>Invert the map and account for its volume</summary>
      <p>Undo the scaling with an unknown constant added to $c$. Enforce $\sum u_j=0$ to solve for that constant, yielding</p>
      $$u_j=\frac{d_j}{\tau}
        \left(c_j-\frac{\sum_r d_rc_r}{\sum_r d_r}\right).$$
      <p>Project back onto the basis to recover $z_{\rm raw}=Q^\top u$.</p>
      <p>For $A=\operatorname{diag}(\tau/d_j)$ the raw-to-physical map is $h=Q^\top A Qz_{\rm raw}$. Complete $Q$ with $\mathbf1/\sqrt J$ to an orthogonal matrix $R$. The last diagonal entry of $(R^\top AR)^{-1}$ is $\bar d/\tau$. By the cofactor formula this is the determinant of the leading block divided by $\det A$, so</p>
      $$\det(Q^\top AQ)=\tau^{J-1}\bar d/\prod_j d_j.$$
      <p>The first power cancels the physical prior normalizer. The log density of the raw coordinates up to constants is</p>
      $$-\tfrac12\|c/\tau\|^2-\sum_j\log d_j+\log\bar d.$$
      <p>Only the two log terms reduce to $-(J-1)\log\tau$ or zero at the endpoints. The quadratic always remains.</p></details>
      <details><summary>Choose a pilot from data</summary>
      <p>One option is the DerSimonian–Laird moment estimate. Let $S=\sum_jw_j$, $\bar y_w=\sum_j w_j\bar y_j/S$ and $C=\sum_jw_j(\bar y_j-\bar y_w)^2$. The weighted spread has expectation $J-1+\tau^2(S-\sum_j w_j^2/S)$ under independent normal means. Solve for the variance and impose a small positive floor.</p>
      $$\hat\tau^2=\max\left(\tau_{\min}^2,
        \frac{C-(J-1)}{S-\sum_j w_j^2/S}\right).$$
      <p>Freeze the pilot before sampling. It sets the coordinates while the posterior still learns $\tau$. Extending this scalar rule to coupled slopes, several factors or predictor-dependent GLM weights needs further derivation and testing.</p></details>
      <details><summary>Which parameterization should I try first?</summary>
      <p>Paper 1, Table 1 suggests starting with non-centered zero-sum coordinates for weak data and physical zero-sum effects when observations pin down individual effects. Try partial centering when some groups are sparse and others dense. With crossed factors or correlated slopes, sweep each factor and recover their omitted averages <a href="#together">jointly</a>. If each level has its own SD, consider sweeping the log SDs as well.</p>
      <p>One exception is a very tight population prior with sparse, unbalanced data. When $s^2\ll\tau^2/J$, the prior already pins the baseline down. Sweeping moves the average school variance into the fitted mean. Try conventional non-centered population effects too and compare diagnostics and effective draws per second. See <a href="#information">what the tight prior changes</a>.</p></details>
      <p>These calculations guide a choice of coordinates. Check the resulting sampler on the actual model, especially with a tight population prior. Local curvature alone cannot predict computation time or approximation error.</p>`,
    prediction: {
      options: ['Yes, the maps agree everywhere', 'No, they respond differently as the SD changes'], correct: 1,
      hint: 'Compare the same two scaling choices at a group SD below one.',
    },
    check: [
      'At group SD one all three diagrams coincide. Are the parameterizations interchangeable across the whole posterior?',
      'They describe the same target with the right Jacobian, but respond differently to changes in scale. A single slice can hide very different geometry.',
    ],
  },
];
