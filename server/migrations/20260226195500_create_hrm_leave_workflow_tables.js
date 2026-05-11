export const up = function(_knex) {
  // Already applied and tables managed by later migrations
  return Promise.resolve();
};

export const down = function(_knex) {
  return Promise.resolve();
};
