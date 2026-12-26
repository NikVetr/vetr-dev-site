data {
  int<lower=2> J;
  int<lower=1> n;
  vector[J] ybar;
  real<lower=0> s;
}
transformed data {
  real mu0 = 70;
  real sigma = 12;
  if (s == 0)
    reject("The population prior SD must be positive.");
}
parameters {
  real<lower=0> tau;
  real theta;
  sum_to_zero_vector[J] z;
}
transformed parameters {
  real v = square(tau) / J;
  real W = square(s) + v;
  vector[J] c = tau * z;
}
model {
  tau ~ normal(0, 10);
  z ~ std_normal();
  theta ~ normal(mu0, sqrt(W));
  ybar ~ normal(theta + c, sigma / sqrt(n));
}
generated quantities {
  // Use the variance components from this same posterior draw.
  real m = normal_rng(v / W * (theta - mu0), s * sqrt(v / W));
  real alpha = theta - m;
  vector[J] a = c + m;
  real new_school = normal_rng(alpha, tau);
  real new_pupil = normal_rng(new_school, sigma);
}
