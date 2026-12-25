/** The made-up diary a visitor gets. daysAgo keeps it looking recent. */
export const DEMO_PEOPLE = [
  {
    name: 'Maya',
    relationship: 'sister',
    facts: [
      'Maya is moving to Lisbon in the spring.',
      'Maya is training for her first half marathon.',
    ],
    daysAgo: 2,
  },
  {
    name: 'Tobi',
    relationship: 'best friend',
    facts: [
      'Tobi started a small bakery.',
      'Tobi always calls on Sunday evenings.',
    ],
    daysAgo: 4,
  },
  {
    name: 'Priya',
    relationship: 'manager',
    facts: ['Priya asked me to lead the next project demo.'],
    daysAgo: 6,
  },
];

export const DEMO_MEMORIES = [
  {
    content: 'I like writing in the early morning with coffee.',
    category: 'preference',
    daysAgo: 12,
  },
  {
    content: 'I started learning to cook properly this year.',
    category: 'fact',
    daysAgo: 9,
  },
  {
    content: 'I get nervous before presenting to the whole team.',
    category: 'emotion',
    daysAgo: 6,
  },
  {
    content: 'I want to run 5km without stopping by summer.',
    category: 'fact',
    daysAgo: 3,
  },
];

export const DEMO_CONVERSATIONS = [
  {
    title: 'A nervous week at work',
    daysAgo: 6,
    messages: [
      [
        'user',
        'Priya, my manager, asked me to lead the next project demo. I am excited but nervous.',
      ],
      [
        'assistant',
        'Leading the demo is a real vote of confidence. What part makes you most nervous?',
      ],
      [
        'user',
        'Mostly the questions at the end. I always think of the good answer an hour later.',
      ],
      [
        'assistant',
        'You could write down three likely questions tonight and answer them on paper first.',
      ],
    ],
  },
  {
    title: 'Sunday with Tobi',
    daysAgo: 4,
    messages: [
      [
        'user',
        'My best friend Tobi called tonight. The bakery had its best weekend so far.',
      ],
      [
        'assistant',
        "That's lovely news. It sounds like those Sunday calls matter to you.",
      ],
    ],
  },
  {
    title: 'Running with Maya',
    daysAgo: 2,
    messages: [
      [
        'user',
        'I went for a run with my sister Maya. She is moving to Lisbon in the spring and I will miss these mornings.',
      ],
      [
        'assistant',
        "That's a lot to feel at once: a good run, and a goodbye on the horizon. Have you told her you'll miss it?",
      ],
    ],
  },
] as const;
