
export type MessageRole = 'user' | 'assistant';

export interface FileData {
  id: string;
  data?: string;
  mimeType: string;
  name: string;
  status: 'loading' | 'ready' | 'error';
  progress: number;
}

export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  timestamp: Date;
  imageUrl?: string;
  audioUrl?: string;
  isGenerating?: boolean;
  groundingUrls?: Array<{title: string, uri: string}>;
}

export enum AppMode {
  CHAT = 'chat',
  CURRICULUM_SOLVER = 'solver',
  LIBRARY = 'library',
  IMAGE = 'image',
  TTS = 'tts',
  LIVE = 'live'
}
