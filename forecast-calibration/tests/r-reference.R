# R reference values for tests/core.test.mjs, from the original analysis code of
# minor_scripts/grad_school/playingPreds.R (2019) and postdoc/2021-SA-predictions.R.
# Each p-value is computed twice from the same simulated worlds: with the 2019 rule,
# sum(obs < test) / length(test), and with the tool's rule, ties included,
# (1 + sum(test >= obs)) / (1 + n_sims), with the same 1e-9 relative tie tolerance.
# Run from the repository root: Rscript forecast-calibration/tests/r-reference.R

library(jsonlite)
n_sims <- 1e5
seed <- 2019

datasets <- list(
  # playingPreds.R line 2, verbatim: columns are stated probability, count, hits.
  playingPreds2019 = matrix(nrow = 7, ncol = 3, data = c(.5,.6,.7,.8,.9,.95,.99,8,22,13,18,25,9,4,5,14,8,16,24,8,4)),
  synthetic = local({
    d <- read.csv("forecast-calibration/examples/synthetic.csv")
    p <- sort(unique(d$probability))
    cbind(p, sapply(p, function(x) sum(d$probability == x)), sapply(p, function(x) sum(d$outcome[d$probability == x])))
  })
)

p_values <- function(obs, test) {
  list(strict = sum(obs < test) / length(test),
       inclusive = (1 + sum(test >= obs - 1e-9 * abs(obs))) / (1 + length(test)))
}

run <- function(preds) {
  k <- nrow(preds)
  out <- list()

  # playingPreds.R lines 12-14 (weighted), with the weights inside sum() so that each
  # world gives one number, as obs does.
  set.seed(seed + 1)
  test <- sapply(1:n_sims, function(c) sum(((sapply(1:k, function(x) rbinom(n = 1, size = preds[x,2], prob = preds[x,1]))/preds[,2] - preds[,1])^2)*(preds[,2]/sum(preds[,2]))))
  obs <- sum(((preds[,1] - preds[,3]/preds[,2])^2)*(preds[,2]/sum(preds[,2])))
  out$weighted <- c(list(statistic = obs), p_values(obs, test))

  # Lines 20-22, verbatim (unweighted).
  set.seed(seed + 2)
  test <- sapply(1:n_sims, function(c) mean((sapply(1:k, function(x) rbinom(n = 1, size = preds[x,2], prob = preds[x,1]))/preds[,2] - preds[,1])^2))
  obs <- mean(((preds[,1] - preds[,3]/preds[,2])^2))
  out$unweighted <- c(list(statistic = obs), p_values(obs, test))

  # 2021-SA-predictions.R lines 10-16 on the item-level form of the same data, with
  # outcomes simulated as Bernoulli(stated p).
  probs <- rep(preds[,1], preds[,2])
  happened <- unlist(lapply(1:k, function(x) if (preds[x,3] > 0) sum(preds[seq_len(x - 1),2]) + seq_len(preds[x,3])))
  obs <- -(sum(log(probs[happened])) + sum(log(1-probs[-happened])))
  set.seed(seed + 3)
  test <- replicate(n_sims, { y <- rbinom(length(probs), 1, probs); -sum(y*log(probs) + (1-y)*log(1-probs)) })
  out$logLoss <- c(list(statistic = obs), p_values(obs, test))

  # Exact central 95% bounds of each bin's hits.
  out$low <- qbinom(0.025, preds[,2], preds[,1])
  out$high <- qbinom(0.975, preds[,2], preds[,1])
  out
}

reference <- list(r_version = R.version.string, n_sims = n_sims, seed = seed, datasets = lapply(datasets, run))
cat(toJSON(reference, digits = NA, auto_unbox = TRUE, pretty = TRUE), "\n")
