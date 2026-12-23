// Coordinates are in the court's 800 × 654 viewBox. Only Vale's trait changes.
export function possession(rimProtection) {
  return {
    clock: 6.4,
    score: [18, 18],
    players: [
      { id: 7, name: 'Remy Cole', team: 'offense', role: 'Ball handler', x: 426, y: 272 },
      { id: 11, name: 'Ari Lin', team: 'offense', role: 'Corner shooter', x: 61, y: 130 },
      { id: 22, name: 'Kit Ellis', team: 'offense', role: 'Weak-side wing', x: 665, y: 467 },
      { id: 4, name: 'Noa Wynn', team: 'defense', role: 'Trailing guard', x: 528, y: 327 },
      { id: 15, name: 'Drew Bell', team: 'defense', role: 'Wing defender', x: 603, y: 405 },
      { id: 32, name: 'Jules Vale', team: 'defense', role: 'Rim protector', x: 343, y: 142, rimProtection },
    ],
  };
}
