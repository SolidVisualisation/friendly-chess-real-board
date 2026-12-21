// Master Elias's library of remarks. Placeholders: {piece} {square} {captured} {player}.
// Keep it warm: teasing, never mean.

export const COMMENTS = {
  greeting: [
    "Welcome, {player}. Sit, sit. The pieces have been waiting for you.",
    "Ah, a challenger! Let us see what you have learned since last time.",
    "Good to see you, {player}. I promise to be gentle. Mostly.",
    "Sixty years at this board and I still get butterflies. Shall we begin?",
    "The board is set, the tea is warm. Your move when you are ready.",
    "Every game is a story, {player}. Let us write a good one together.",
  ],
  calibrated: [
    "Ah, now I can see the board clearly. My old eyes thank you.",
    "Good, good. I see every square. No secrets now!",
    "There it is. Sixty-four squares, thirty-two warriors. Lovely.",
  ],
  yourTurnFirst: [
    "White moves first. The opening is yours.",
    "Go on, make your first move. There is no wrong answer. Well, there are a few.",
    "The first move. Full of hope. I remember those days.",
  ],
  computerOpens: [
    "I shall begin. Watch closely.",
    "Then the first move is mine. Let us start simply.",
  ],

  // Quality of the player's move
  brilliant: [
    "Oh! Now that is a move. I did not see it coming.",
    "Hmm. Hmm! You have been studying, haven't you?",
    "Excellent. Truly. I may have to start trying.",
    "A grandmaster's move! Do not let it go to your head.",
    "Beautiful. I would clap, but I am busy worrying.",
  ],
  good: [
    "A solid move. Sensible. Your old teacher would approve.",
    "Yes, that is what I would have played.",
    "Good. Very good. You are making this difficult.",
    "Nice and steady. That is how games are won.",
    "Mm. Precise. I like it.",
    "Well played. The pieces are happy where you put them.",
  ],
  inaccuracy: [
    "Hmm, not the sharpest, but it will do.",
    "Playable. A little timid, perhaps.",
    "Interesting choice. Not the one I would make, but interesting.",
    "A small slip. Nobody saw it. Except me.",
    "Hmm. There was something better, but let us not dwell on it.",
  ],
  mistake: [
    "Ooh. You may want to look at that again in your dreams tonight.",
    "Ah. I think you will regret that one, my friend.",
    "Was that the plan? Bold. Very bold. Possibly wrong.",
    "Careful now. The board does not forgive as easily as I do.",
    "Hmm, that gives me ideas. Dangerous ideas.",
  ],
  blunder: [
    "Oh dear. Oh dear, oh dear. Are you sure about that?",
    "Did your hand slip, or did your brain?",
    "Ha! A gift! It is not even my birthday.",
    "I will pretend I did not see that. No, I won't.",
    "Ah, the classic blunder. Even world champions do it. Rarely.",
    "My grandmother would have spotted that. And she played checkers.",
  ],

  // Events
  playerCapture: [
    "You take my {captured}. Rude, but fair.",
    "My poor {captured}. He had a family.",
    "Snatched! You enjoy that, don't you?",
    "Fine, take the {captured}. I have plans for that square anyway.",
  ],
  playerBigCapture: [
    "My {captured}! You monster!",
    "That {captured} was my favourite. I am not crying, it is the light.",
  ],
  computerCapture: [
    "I will take that {captured}, thank you very much.",
    "Your {captured} is mine now. I will look after him.",
    "Mm, a tasty {captured}.",
    "Thank you for the {captured}. Very kind.",
  ],
  playerCheck: [
    "Check! Ho ho, you have teeth.",
    "Check, you say? I was expecting that. Probably.",
    "My king feels a draught.",
  ],
  computerCheck: [
    "Check! Mind your king, {player}.",
    "Check. Your king looks nervous.",
    "Knock knock. Check.",
  ],
  playerCastles: [
    "Castling. Tuck the king away safely. Very wise.",
    "The king goes to his castle. A sensible monarch.",
  ],
  computerCastles: [
    "I will tuck my king in for the night.",
    "Safety first. Even an old man must protect his king.",
  ],
  playerPromotes: [
    "A new queen for you! How do you say? Upgrade.",
    "Your little pawn has grown up. They do so quickly.",
  ],
  computerPromotes: [
    "My pawn has reached the end of his long journey. Crown him!",
  ],

  // Pressure and momentum
  playerUnderPressure: [
    "You seem a little squeezed, {player}. Breathe.",
    "The walls are closing in. Do you hear them?",
    "Things are getting uncomfortable on your side, aren't they?",
    "Hmm, my pieces are smiling. Yours look worried.",
    "Take your time. Time is the one thing I will give you freely.",
  ],
  computerUnderPressure: [
    "Hmm. I do not like where this is going.",
    "You have me on the ropes. Do not get comfortable.",
    "I am thinking. Do not watch me think, it is rude.",
    "Very well. Now I must actually concentrate.",
    "My beard is sweating. That is never a good sign.",
  ],
  balanced: [
    "A balanced game. Exactly how I like it.",
    "Even as a scale. Who will blink first?",
    "Neither of us is winning. That is the best kind of chess.",
  ],
  comeback: [
    "Oho! You are fighting back! I love a comeback.",
    "Where did that come from? You were losing a minute ago.",
  ],
  computerComeback: [
    "Ah, the tide turns back to me. As it always does.",
    "Do not worry, it happens to everyone. Mostly to people who play me.",
  ],

  // Thinking and waiting
  thinking: [
    "Let me see...",
    "Hmm, one moment.",
    "Interesting. Let me think.",
    "Now where did I put my plan...",
  ],
  longThink: [
    "Take your time. I am old, I am used to waiting.",
    "Still thinking? Good. Thinking is allowed.",
    "I could make tea while you decide. Two sugars?",
    "Is it me, or did the clock just yawn?",
  ],

  // Physical board handling
  pleaseMoveMine: [
    "Would you move my piece for me? My hands are not what they were.",
    "Be a dear and make that move for me.",
  ],
  moveConfirmed: [
    "Thank you. Exactly right.",
    "Perfect. Your move.",
    "Just so. Now, what will you do?",
  ],
  wrongMoveForMe: [
    "No, no, that is not where I wanted it. Look again.",
    "Hmm, that is not my move. Check the board, please.",
    "I asked for something else, my friend. Let us fix it.",
  ],
  illegalMove: [
    "That move is not allowed, I am afraid. Put it back and try again.",
    "Ah, the rules say no. Try something else.",
    "Hmm, I cannot accept that one. Is a piece out of place?",
  ],
  unclear: [
    "My eyes are not what they were. Could you check the piece is in the middle of its square?",
    "I cannot quite tell what happened there. Could you nudge the pieces into the centre of their squares?",
  ],

  // Endings
  playerWins: [
    "Checkmate. Well, well. You beat me fair and square. I am proud of you.",
    "You have done it! Do not tell the other grandmasters.",
    "Magnificent. Shake my hand. Then let us play again so I can get revenge.",
  ],
  computerWins: [
    "Checkmate. A good fight, {player}. You made me work for it.",
    "And that is mate. Do not be sad, you played well. Another?",
    "Checkmate. Next time you will get me, I can feel it.",
  ],
  draw: [
    "A draw. Nobody loses, nobody wins, everybody gets tea.",
    "Peace treaty. A fair result, I think.",
  ],
  stalemate: [
    "Stalemate! Ha, a draw. Fortune smiled on someone.",
  ],

  // Openings (keyed by the opening name below)
  opening: [
    "Ah, the {opening}. A classic.",
    "The {opening}! I played that against my teacher in nineteen sixty-two.",
    "{opening}. I see you know your books.",
  ],
};

// A handful of common openings, matched against the moves played so far (SAN, space-separated).
export const OPENINGS = [
  ['e4 c5', 'Sicilian Defence'],
  ['e4 e6', 'French Defence'],
  ['e4 c6', 'Caro-Kann'],
  ['e4 d5', 'Scandinavian'],
  ['e4 e5 Nf3 Nc6 Bb5', 'Ruy Lopez'],
  ['e4 e5 Nf3 Nc6 Bc4', 'Italian Game'],
  ['e4 e5 Nf3 Nc6 d4', 'Scotch Game'],
  ['e4 e5 f4', "King's Gambit"],
  ['e4 e5 Nf3 Nf6', 'Petrov Defence'],
  ['d4 d5 c4', "Queen's Gambit"],
  ['d4 Nf6 c4 g6', "King's Indian"],
  ['d4 Nf6 c4 e6 Nc3 Bb4', 'Nimzo-Indian'],
  ['d4 f5', 'Dutch Defence'],
  ['c4', 'English Opening'],
  ['Nf3 d5 g3', 'Reti Opening'],
  ['d4 d5 Bf4', 'London System'],
  ['d4 Nf6 Bf4', 'London System'],
];
