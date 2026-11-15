// The sample readings of the Individual tab. Kept apart from their texts so the app can list them light.
export const EXAMPLE_SLUGS = ["personal", "pair", "year", "child"] as const;
export type ExampleSlug = typeof EXAMPLE_SLUGS[number];
