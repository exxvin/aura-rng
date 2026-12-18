// Tunable game numbers. Change values here, not in logic code.
export const BASE_LUCK = 1;

export const INVENTORY_CAPACITY = 20;

// Bonus rolls. A bonus fires on the roll right AFTER every `every`-th roll
// (every: 10 -> rolls 11, 21, 31...). Add a new bonus = add one object here.
// If several fire on the same roll, the highest multiplier wins (they do not stack).
export const BONUS_ROLLS = [
  { id: 'gold',    name: 'Gold Roll',    every: 10,  multiplier: 2 },
  { id: 'diamond', name: 'Diamond Roll', every: 100, multiplier: 5 },
  { id: 'void', name: 'Void Roll', every: 1000, multiplier: 10 },
];