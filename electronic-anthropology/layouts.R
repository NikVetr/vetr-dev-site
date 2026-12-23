# Run from electronic-anthropology with Rscript layouts.R. Layouts stay fixed during playback.
data <- jsonlite::read_json("data/network.json")
wide <- "--all" %in% commandArgs(trailingOnly = TRUE)
raw <- matrix(unlist(data$links), ncol = 5L, byrow = TRUE)
if (!wide) {
  catalog <- jsonlite::read_json("data/catalog.json")
  # Reviewed exclusions and unresolved identities are visible only in All.
  catalog <- Filter(function(entry) entry$tier %in%
    c("explicit", "origin", "comparison", "institutional", "specialist"), catalog)
  ids <- which(vapply(data$nodes, `[[`, "", 1L) %in% names(catalog))
  stopifnot(length(ids) == length(catalog))
  data$nodes <- data$nodes[ids]
  raw[, 1:2] <- match(raw[, 1:2] + 1L, ids) - 1L
  raw <- raw[complete.cases(raw), ]
}
pairs <- aggregate(raw[, 5], list(a = raw[, 1]+1L, b = raw[, 2]+1L), sum)
sizes <- vapply(data$nodes, function(n) {
  v <- unlist(n[[5]])
  sum(v[seq(2L, length(v), by = 2L)])
}, numeric(1))

# Cosine similarity between binary organization rosters. For sparse rows, all
# remaining organizations with zero overlap are equally far away. Break ties
# reproducibly without making a dense family-by-family matrix.
roster_neighbors <- function(edges, n, k) {
  ids <- split(c(edges$b, edges$a), factor(c(edges$a, edges$b), levels = seq_len(n)))
  weights <- split(rep(edges$x, 2), factor(c(edges$a, edges$b), levels = seq_len(n)))
  index <- matrix(0L, n, k)
  distance <- matrix(1, n, k)
  for (i in seq_len(n)) {
    linked <- ids[[i]]
    cosine <- weights[[i]] / sqrt(sizes[i] * sizes[linked])
    stopifnot(all(cosine > 0 & cosine <= 1))
    order_i <- head(order(-cosine, runif(length(linked))), k)
    chosen <- linked[order_i]
    if (length(chosen) < k) {
      pool <- setdiff(seq_len(n), c(i, chosen))
      chosen <- c(chosen, pool[sample.int(length(pool), k - length(chosen))])
    }
    index[i, ] <- chosen
    distance[i, seq_along(order_i)] <- sqrt(pmax(0, 1 - cosine[order_i]))
  }
  list(index = index, distance = distance)
}

normalize <- function(x) {
  centered <- sweep(x, 2, apply(x, 2, function(z) mean(range(z))))
  span <- if (ncol(x) == 3L) max(sqrt(rowSums(centered^2))) else max(abs(centered))
  stopifnot(is.finite(span), span > 0)
  round(centered * (0.70 / span), 6)
}

# Keep disconnected groups out of the force simulation for the main component.
# Give each small group a separate spot along the right edge, in size order.
spring <- function(graph, weights, dim) {
  graph <- igraph::set_edge_attr(graph, "weight", value = weights)
  groups <- igraph::components(graph)
  ids <- order(groups$csize, decreasing = TRUE)
  result <- matrix(0, igraph::vcount(graph), dim)
  for (j in seq_along(ids)) {
    rows <- which(groups$membership == ids[j])
    sub <- igraph::induced_subgraph(graph, rows)
    points <- if (length(rows) == 1L) matrix(0, 1, dim) else normalize(igraph::layout_with_fr(sub, dim = dim,
      niter = if (length(rows) > 1000L) 160L else 500L, grid = "nogrid"))
    if (j > 1L) {
      points <- points * 0.075
      points[, 1] <- points[, 1] + 0.70
      points[, 2] <- points[, 2] + seq(-0.48, 0.48, length.out = length(ids) - 1L)[j-1L]
    } else if (length(ids) > 1L) {
      points <- points * 0.92
      points[, 1] <- points[, 1] - 0.065
    }
    result[rows, ] <- points
  }
  round(result, 6)
}

layouts <- function(n) {
  edges <- subset(pairs, b <= n)
  g <- igraph::make_empty_graph(n, directed = FALSE)
  g <- igraph::add_edges(g, as.vector(rbind(edges$a, edges$b)))
  message(n, " nodes, ", nrow(edges), " links, ", igraph::components(g)$no, " components")
  set.seed(908 + n)
  perplexity <- if (wide) 15L else 5L
  local <- roster_neighbors(edges, n, 3L * perplexity)
  out <- list()
  for (dim in 2:3) {
    set.seed(615 + dim + n)
    message("Force ", dim, "D")
    out[[paste0("force", dim)]] <- spring(g, edges$x, dim)
    message("t-SNE ", dim, "D")
    set.seed(117 + dim + n)
    out[[paste0("tsne", dim)]] <- normalize(Rtsne::Rtsne_neighbors(
      local$index, local$distance, dims = dim, perplexity = perplexity,
      theta = 0.5, max_iter = 1000L, num_threads = 1L)$Y)
  }
  out
}

fit <- layouts(length(data$nodes))
result <- if (wide) list(dataset = data$dataset, all = fit) else
  list(dataset = data$dataset, ids = ids - 1L, focus = fit)
jsonlite::write_json(result, if (wide) "data/layouts.json" else "data/focus.json", digits = 6, auto_unbox = TRUE)
