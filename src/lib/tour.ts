/** The words of the tour. Each page's points match the numbers on its picture (see TourPictures). */

export interface TourPage {
  /** The tab it is about. */
  tab: 'index' | 'train' | 'repertoires' | 'spar' | 'progress';
  name: string;
  title: string;
  points: [string, string, string];
}

export const WELCOME = {
  title: 'Welcome to OpeningForge',
  text: 'Learn your chess openings and remember them in real games.',
};

export const TOUR: TourPage[] = [
  {
    tab: 'index',
    name: 'Home',
    title: 'Start here each day',
    points: ['Your plan for today. Tap Start and it takes you through it.', 'What needs work: trouble spots, gaps, your games and your next tournament.', 'Settings, such as your daily time limit and board colours.'],
  },
  {
    tab: 'train',
    name: 'Drill',
    title: 'Practise your openings',
    points: ['Drill every line that is due in one go.', 'Or choose: drill lines, punish common blunders, or race the clock.', 'Then pick one opening, or all of them at random.'],
  },
  {
    tab: 'repertoires',
    name: 'Repertoires',
    title: 'Build your openings',
    points: ['Switch between your White and Black openings.', 'Add a line of your own. Ready-made openings are further down the page.', 'Tap an opening to see or change its lines.'],
  },
  {
    tab: 'spar',
    name: 'Play',
    title: 'Test them in a game',
    points: ['Play a typical player, or copy someone specific from Lichess.', 'Choose the opening you want to practise.', 'Set how strong your opponent is.'],
  },
  {
    tab: 'progress',
    name: 'Progress',
    title: 'See how you are doing',
    points: ['Your time this week.', 'What you did, from drills to games and puzzles.', 'Add games and puzzles from elsewhere. Goals and tournaments are further down.'],
  },
];

export const FINISH = {
  title: "You're ready",
  text: 'Tap the question mark on any page to see how that page works. This tour is there too.',
};
