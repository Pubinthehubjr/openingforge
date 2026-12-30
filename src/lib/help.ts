/** The explainer for each page, opened by its help icon: a few short points, each on what to do or what something means. */

export interface HelpTopic {
  title: string;
  points: string[];
}

/** By route, as Expo Router names it. */
export const HELP = {
  index: {
    title: 'Home',
    points: [
      "Today's plan has up to three things to do. Tasks tick themselves off as you do them.",
      'Its length follows what is due and how you have been doing, never over your limit. Settings can change the limit or keep it the same every day.',
      'Trouble spots are moves you keep missing in drills.',
      'A gap is a common reply you have no answer to yet.',
      'The gear opens Settings.',
    ],
  },
  train: {
    title: 'Drill',
    points: [
      'The big play button drills every line that is due. Each move comes back just before you would forget it.',
      'Or choose Drill, Punish or Race, then tap an opening, or All openings for a random mix. The ring shows how much of it you have learned.',
      'Punish plays mistakes that real people make in an opening, for you to punish.',
      'Race gives you 60 seconds to find your move in as many positions as you can.',
      'The list icon beside an opening drills just one of its variations.',
    ],
  },
  repertoires: {
    title: 'Repertoires',
    points: [
      'Switch between White and Black at the top. Tap an opening to see or change its lines, and swipe it left to remove it.',
      'Tap + to add a line of your own, or pick a recommended opening further down.',
      'Gaps shows common replies you have no answer to.',
      'The mistake check has Stockfish look over your moves.',
    ],
  },
  spar: {
    title: 'Play',
    points: [
      'Play a game that starts in one of your openings.',
      'While you are in your lines, the opponent plays what real people play. After that it is Stockfish, at the strength you choose.',
      'Someone specific copies a real player: enter their Lichess username to face the openings they play.',
      'Strength is shown as a FIDE rating, with rough Lichess and Chess.com blitz equivalents below. FIDE ratings start at 1400.',
      'Afterwards you can review where you left your lines and what went wrong.',
    ],
  },
  game: {
    title: 'Playing a game',
    points: [
      'Play your moves as you would in a real game. The opponent answers by itself.',
      'Below the board you can see whether you are still in your lines.',
      'When it ends, review it to see where you left your lines and any mistakes, or copy it as a PGN.',
    ],
  },
  review: {
    title: 'Game review',
    points: [
      'Step through the game with the arrows, or go straight to a moment that mattered.',
      'Red arrows are what you played. Green ones are what you had prepared, or what Stockfish prefers.',
      'Drill this practises the move you missed.',
    ],
  },
  progress: {
    title: 'Progress',
    points: [
      'Time in the app is counted for you, and stops when you put the phone down.',
      'Add your Lichess username to count those games and puzzles too. Tap + to add any others.',
      'Add a tournament and your daily plan gets you ready for it.',
      'Weekly goals follow how you have been doing, unless your daily goal is set to stay the same.',
      'A streak is days in a row with at least one line drilled.',
    ],
  },
  'rep/[id]': {
    title: 'Editing lines',
    points: [
      'Play moves on the board, then tap Save. Green arrows are moves you have saved.',
      'The opening book shows what people play here. Tap a move to play it.',
      'Autocomplete carries the line on for you, against the most common replies.',
      'Turn Stockfish on to see how good a position is.',
      'Tap any move in the list to jump to it.',
    ],
  },
  'drill/[id]': {
    title: 'Drilling',
    points: [
      "Play your move from memory. The opponent's moves are played for you.",
      'Hint shows which piece to move, and Show answer shows the move. Either way, the move comes back sooner.',
      'Once a line is finished, Analyse opens a board with Stockfish.',
    ],
  },
  'race/[id]': {
    title: '60-second race',
    points: [
      'You get one position after another from your lines. Play your move, and the next position comes up by itself.',
      'Any move you have saved in that position is right. Anything else is a cross, and you move on.',
      'Afterwards, tap a tick or a cross to go back to that position, with a hint or the answer if you need it.',
      'Racing does not change when your lines are due, so go as fast as you like.',
    ],
  },
  'variations/[id]': {
    title: 'Variations',
    points: ['Tap Drill to practise every line of a variation.', 'Tap its name to see the lines in it, then tap a line to drill only that one.'],
  },
  'punish/[id]': {
    title: 'Punish',
    points: [
      'The computer plays a blunder that real people make in this opening. Find the move that punishes it.',
      'Any good move counts. If there is an even better one, you will be shown it.',
      'Some blunders come after your saved lines end, so you may see moves you have not learned.',
      'Tap Analyse afterwards to see why it was a blunder.',
    ],
  },
  opponent: {
    title: 'Opponents',
    points: [
      "Enter anyone's Lichess username to see the openings they play. Only the username is sent to Lichess.",
      'Their moves you have no answer to are listed, the most repeated first. Tap one to add an answer.',
      'Spar against them plays a game where they choose the moves they really play.',
    ],
  },
  analyse: {
    title: 'Analyse',
    points: [
      'Play any move for either side. Nothing here is saved.',
      'The bar shows who is better. +1.00 means White is ahead by about a pawn, and -1.00 means Black is.',
      "Stockfish's best moves are listed first. Tap one to play it.",
      'Use the arrows, or tap a move in the list, to step through.',
    ],
  },
  'recommended/[id]': {
    title: 'Recommended openings',
    points: [
      'A ready-made set of lines, built from what people play and checked by Stockfish.',
      'Essentials covers the most common replies. Full and Deep add rarer ones.',
      'Moves you have already saved are kept.',
    ],
  },
  'gaps/[id]': {
    title: 'Gaps',
    points: [
      'These are replies you may well meet but have no answer to, most common first.',
      'Add saves the suggested move. Tap the gap itself to choose your own.',
    ],
  },
  mistakes: {
    title: 'Mistake check',
    points: [
      'Stockfish checks the moves you have saved and lists the doubtful ones, worst first.',
      'Remove deletes a move and what follows it. Keep stops it being flagged.',
      'Gambits are often marked Risky. That is fine if you like playing them.',
    ],
  },
  games: {
    title: 'Your games',
    points: [
      'See where your recent Lichess games left your lines.',
      'Drill the moves you missed, and add answers to replies you were not ready for.',
      'It only needs your username, never a password.',
    ],
  },
  settings: {
    title: 'Settings',
    points: [
      'Back up now and then: your lines are only on this phone.',
      'Daily goal sets the most time your plan can take. Turn off adapting to have the same goal every day.',
      'The daily reminder comes on days when you have lines to review.',
    ],
  },
  backup: {
    title: 'Backup and restore',
    points: [
      'A backup is a file with your lines, drill progress and training record. Keep it somewhere safe, away from this phone.',
      "Add to what's here keeps your current lines. Replace everything swaps them for the backup's.",
      'You can undo your last restore.',
    ],
  },
  'board-colours': {
    title: 'Board colours',
    points: ['Tap a set of colours to use it on every board.'],
  },
  feedback: {
    title: 'Send feedback',
    points: ['Say what you were doing, what you expected and what happened instead.'],
  },
  book: {
    title: 'Opening book',
    points: [
      'The book holds what people played in millions of Lichess games. The app needs it to suggest moves and find gaps.',
      'Once downloaded, it works without the internet.',
    ],
  },
  licenses: {
    title: 'About and licences',
    points: ['OpeningForge is open source. This page lists the software it is built with, and links to its source code.'],
  },
} satisfies Record<string, HelpTopic>;

export type HelpPage = keyof typeof HELP;

export const helpFor = (page: string): HelpTopic | undefined => (HELP as Record<string, HelpTopic>)[page];
