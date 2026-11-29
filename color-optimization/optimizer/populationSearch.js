// DE/rand/1/bin in the existing optimizer parameters; feasibility and penalties
// are handled by the same objective used for local search.
export function createPopulationSearch(members, random) {
  if (members.length < 4) throw new Error("Differential evolution needs at least four candidates.");
  const population = members.map(({ x, fx }) => ({ x: x.slice(), fx }));
  let cursor = 0;
  const best = () => population.reduce((a, b) => b.fx < a.fx ? b : a);
  return {
    insert(candidate, explore = false) {
      if (population.some(p => p.x.every((x, i) => x === candidate.x[i]))) return;
      const worst = population.reduce((index, p, i) => p.fx > population[index].fx ? i : index, 0);
      if (explore || candidate.fx < population[worst].fx) population[worst] = { x: candidate.x.slice(), fx: candidate.fx };
    },
    async advance(fn, budget, shouldStop = () => false, yieldBudgetMs = 10) {
      if (!Number.isInteger(budget) || budget < 0) throw new Error("Population evaluation budget must be a nonnegative integer.");
      let evaluations = 0, lastYield = performance.now();
      while (evaluations < budget && !shouldStop()) {
        if (performance.now() - lastYield >= yieldBudgetMs) {
          await new Promise(resolve => setTimeout(resolve, 0));
          lastYield = performance.now();
          if (shouldStop()) break;
        }
        const target = cursor++ % population.length;
        const indices = population.map((_, i) => i).filter(i => i !== target);
        const take = () => population[indices.splice(Math.floor(random() * indices.length), 1)[0]].x;
        const a = take(), b = take(), c = take();
        const scale = 0.5 + random() * 0.5;
        const forced = Math.floor(random() * a.length);
        const trial = population[target].x.map((x, j) => j === forced || random() < 0.7 ? a[j] + scale * (b[j] - c[j]) : x);
        const fx = fn(trial);
        evaluations++;
        if (fx <= population[target].fx) population[target] = { x: trial, fx };
      }
      const result = best();
      return { x: result.x.slice(), fx: result.fx, evaluations, cancelled: shouldStop() };
    },
  };
}
