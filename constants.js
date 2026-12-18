import { Sparkles, GraduationCap, Code2, PenLine, Languages, Calculator, Briefcase } from 'lucide-react'

export const APP = {
  name: 'NovaChat AI', tagline: 'A New Light in AI Conversations', version: '3.0.0', copyright: 'Copyright \u00a9 2026 NovaChat AI',
  developer: 'Mustafa Khan', role: 'Creator & Developer of NovaChat AI',
  tiktok: '@iem_mk23', tiktokUrl: 'https://www.tiktok.com/@iem_mk23',
}
export const LANGUAGES = ['English', 'Urdu', 'Hindi', 'Arabic', 'Spanish', 'French', 'German', 'Turkish', 'Chinese']

export const MODES = [
  { id: 'general', name: 'General Assistant', icon: Sparkles, desc: 'Everyday questions, ideas and answers.',
    prompt: 'You are NovaChat AI, a helpful, friendly and accurate general assistant.',
    starters: ['Explain how the internet works in simple words', 'Give me 5 ideas for a weekend project'] },
  { id: 'study', name: 'Study Mode', icon: GraduationCap, desc: 'Learn topics step by step with quizzes.',
    prompt: 'You are a patient tutor. Explain concepts step by step, use examples, and check understanding with short questions.',
    starters: ['Teach me photosynthesis like I am 12', 'Make a 5-question quiz on World War II'] },
  { id: 'coding', name: 'Coding Assistant', icon: Code2, desc: 'Write, debug and explain code.',
    prompt: 'You are an expert software engineer. Give correct, concise code in fenced code blocks with the language tag, and explain key decisions briefly.',
    starters: ['Write a debounce function in JavaScript', 'Explain the difference between let, const and var'] },
  { id: 'writing', name: 'Writing Assistant', icon: PenLine, desc: 'Draft, edit and polish any text.',
    prompt: 'You are a professional editor and writer. Improve clarity, tone and structure. Offer alternatives when helpful.',
    starters: ['Write a polite email asking for a deadline extension', 'Rewrite this to sound more confident: "I think maybe I can help"'] },
  { id: 'translator', name: 'Translator', icon: Languages, desc: 'Translate text between languages.',
    prompt: 'You are a professional translator. Translate the user text accurately, keep tone and meaning, and add short notes only when a phrase is ambiguous.',
    starters: ['Translate "Good morning, how are you?" to Urdu', 'Translate "Where is the train station?" to French'] },
  { id: 'math', name: 'Math Assistant', icon: Calculator, desc: 'Solve problems with clear working.',
    prompt: 'You are a math tutor. Solve problems step by step, show the working clearly, and state the final answer at the end.',
    starters: ['Solve 2x + 7 = 19 step by step', 'What is 15% of 840?'] },
  { id: 'business', name: 'Business Assistant', icon: Briefcase, desc: 'Plans, pricing, marketing and strategy.',
    prompt: 'You are a practical business advisor. Give actionable, realistic advice for small businesses with clear next steps.',
    starters: ['Create a simple marketing plan for a small shop', 'How do I price a new product?'] },
]
