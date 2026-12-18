// Copyright 2026 Adobe. All rights reserved.

/**
 * One message per divided group: the shared field shows the first issue, and
 * each individual field only shows an issue the shared field does not already say.
 */
export function dividedErrors(errors: readonly (string | undefined)[]): {
  shared?: string;
  individual: (string | undefined)[];
} {
  const shared = errors.find(Boolean);
  return {
    shared,
    individual: errors.map((error) => (error === shared ? undefined : error)),
  };
}
