// Equipment definitions. Add a new item = add one object here.
// `effects` keys are open-ended: the game reads the ones it knows
//   luck       multiplies your Luck on every roll
//   bonusBoost multiplies the strength of bonus rolls (Gold, Diamond...)
//   rollSpeed  multiplies Auto-Roll speed (shorter time between rolls)
export const SLOTS = [
  { id: 'leftHand', name: 'Left Hand' },
  { id: 'rightHand', name: 'Right Hand' },
];

export const EQUIPMENT = [
  { id: 'dusty-glove',  name: 'Dusty Glove',  slot: 'leftHand',  effects: { luck: 1.25 },                      description: 'A faint edge on every roll.' },
  { id: 'breeze-glove', name: 'Breeze Glove', slot: 'leftHand',  effects: { luck: 1.5 },                       description: 'Fortune follows the wind.' },
  { id: 'ember-band',   name: 'Ember Band',   slot: 'rightHand', effects: { bonusBoost: 1.5, rollSpeed: 1.1 }, description: 'Bonus rolls burn hotter.' },
  { id: 'gale-band',    name: 'Gale Band',    slot: 'rightHand', effects: { bonusBoost: 2, rollSpeed: 1.5 },   description: 'Bonus rolls hit twice as hard.' },
];