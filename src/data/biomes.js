// Biome definitions. Adding a biome = adding one object here.
// weight: relative chance of being picked (only the ratios matter).
// luckMultiplier: multiplies Luck while the biome is active.
export const BIOMES = [
  { id: 'normal',     name: 'Normal',     description: 'A calm, ordinary sky.',           weight: 50, luckMultiplier: 1 },
  { id: 'windy',      name: 'Windy',      description: 'Strong gusts sweep the land.',    weight: 15, luckMultiplier: 1.5 },
  { id: 'rainy',      name: 'Rainy',      description: 'Steady rain falls.',              weight: 15, luckMultiplier: 1.5 },
  { id: 'starfall',   name: 'Starfall',   description: 'Stars streak across the night.',  weight: 10, luckMultiplier: 2 },
  { id: 'corruption', name: 'Corruption', description: 'The world twists and darkens.',   weight: 10, luckMultiplier: 3 },
];

// Every biome lasts a random whole number of steps between min and max (2 to 5 minutes).
// fallbackId is the biome the game starts in, and the one used if an id is ever unknown.
export const BIOME_ROTATION = {
  fallbackId: 'normal',
  minDurationMs: 120000,
  maxDurationMs: 300000,
  stepMs: 1000,
};