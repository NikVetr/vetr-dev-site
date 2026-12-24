data {
  int<lower=2> J;
  int<lower=1> n;
  vector[J] ybar;
  real<lower=0> tau;
  real<lower=0> s;
}
transformed data {
  real mu0 = 70;
  real sigma = 12;
  real v = square(tau) / J;
  real W = square(s) + v;
  if (s == 0 || tau == 0)
    reject("Both prior SDs must be positive.");
}
parameters {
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
}
generated quantities {
  // One shift for the whole draw.
  real m = normal_rng(v / W * (theta - mu0),
                      s * sqrt(v / W));
  real alpha = theta - m;
  vector[J] a = c + m;
  real new_school = normal_rng(alpha, tau);
  real new_pupil = normal_rng(new_school, sigma);
}
