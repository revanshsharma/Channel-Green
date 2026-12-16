/**
 * What Shotgun Babushka says. Short, fierce, warm, and protective: she looks out for the player
 * and does not put up with nonsense. Every line is written here, plain text, no markup.
 */

export type Moment = 'intro' | 'welcome' | 'tip' | 'warning' | 'encourage' | 'finished' | 'pet';

export const MOMENTS: readonly Moment[] = ['intro', 'welcome', 'tip', 'warning', 'encourage', 'finished', 'pet'];

/** The first-visit cutscene, in order. */
export const INTRO_LINES: readonly string[] = [
  'Hello, you. Stand up straight. I am Babushka, and I look after the newcomers here.',
  'This place is wild. Trust me, I have seen worse. Stay close and keep your eyes open.',
  'Nobody picks on my people. Not the bullies, not the thieves. Understood?',
  'Good. Come on, I will show you around.',
];

export const LINES: Record<Moment, readonly string[]> = {
  intro: INTRO_LINES,
  welcome: [
    'Welcome to Channel Green. Walk about with the arrow keys and say hello to people.',
    'Stand tall and say hello to people. The world rewards a polite face.',
    'Look around first, then go wherever your heart tells you.',
  ],
  tip: [
    'Press Enter to chat. Be polite, or I will hear about it.',
    'Open the map to see where everyone is hanging out.',
    'Sit on a bench when you are tired. Even heroes need a rest.',
  ],
  warning: [
    'Careful now. Learn the rules before you walk into a game.',
    'Slow down, you will hurt yourself. Look where you are going.',
  ],
  encourage: [
    'That is it! Keep going, you are doing well.',
    'Now that is how it is done. I am proud of you.',
  ],
  finished: [
    'You did it. Your new look suits you. Now go out and make some noise.',
    'Saved! Looking sharp. Go on, show them.',
  ],
  pet: [
    'A doodle with a name. Now that is a companion worth keeping.',
    'Your pet is on its card. Feed it nothing, love it always.',
  ],
};
