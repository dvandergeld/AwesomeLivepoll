import { Hand, ChartBar, Cloud, MessageSquareText, SlidersHorizontal, Type } from 'lucide-react';

export const SLIDE_META = {
  welcome: { icon: Hand, color: '#F59E0B' },
  multiple_choice: { icon: ChartBar, color: '#4F46E5' },
  wordcloud: { icon: Cloud, color: '#06B6D4' },
  open: { icon: MessageSquareText, color: '#EC4899' },
  scale: { icon: SlidersHorizontal, color: '#10B981' },
  content: { icon: Type, color: '#64748B' },
};
export const TYPE_ORDER = ['multiple_choice', 'wordcloud', 'open', 'scale', 'content', 'welcome'];
