/** Fictional sides for the demo match. Any resemblance to real players is coincidental. */
export interface Team {
  name: string;
  short: string;
  /** batting order, 11 players */
  players: readonly string[];
  /** player indices who bowl (6, so a 20-over innings never runs out of legal bowlers) */
  bowlers: readonly number[];
  keeper: number;
}

export const TEAMS: readonly [Team, Team] = [
  {
    name: 'Konkan Cyclones',
    short: 'KON',
    players: [
      'Aarav Mehta',
      'Kabir Rao',
      'Ishaan Kulkarni',
      'Vihaan Desai',
      'Rohan Pillai',
      'Arjun Nair',
      'Dev Malhotra',
      'Siddharth Iyer',
      'Yash Patil',
      'Neel Joshi',
      'Aditya Shetty',
    ],
    bowlers: [5, 6, 7, 8, 9, 10],
    keeper: 4,
  },
  {
    name: 'Thar Falcons',
    short: 'THR',
    players: [
      'Karan Rathore',
      'Manav Bhati',
      'Pranav Choudhary',
      'Tejas Solanki',
      'Harsh Vyas',
      'Ayaan Sheikh',
      'Parth Gehlot',
      'Laksh Chauhan',
      'Om Pareek',
      'Veer Bishnoi',
      'Rudra Meena',
    ],
    bowlers: [5, 6, 7, 8, 9, 10],
    keeper: 4,
  },
];

export const ALL_PLAYERS: ReadonlySet<string> = new Set(TEAMS.flatMap((t) => t.players));
