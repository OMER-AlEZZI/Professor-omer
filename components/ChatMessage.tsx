
import React from 'react';
import { ChatMessage as ChatMessageType } from '../types';

interface Props {
  message: ChatMessageType;
  onSpeak?: (text: string) => void;
}

const ChatMessage: React.FC<Props> = ({ message, onSpeak }) => {
  const isAssistant = message.role === 'assistant';

  const formatContent = (content: string) => {
    const steps = [
      { key: '[المرحلة الأولى]', label: '🔬 المسح الشامل', color: 'bg-blue-100 text-blue-800 border-blue-200' },
      { key: '[المرحلة الثانية]', label: '📖 استخراج المادة', color: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
      { key: '[المرحلة الثالثة]', label: '🧠 الصياغة المنطقية', color: 'bg-amber-100 text-amber-800 border-amber-200' },
      { key: '[المرحلة الرابعة]', label: '⚖️ المراجعة الحرفية', color: 'bg-rose-100 text-rose-800 border-rose-200' },
      { key: '[المرحلة الخامسة]', label: '✅ النتيجة القطعية', color: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
    ];

    let formatted = content;
    steps.forEach(step => {
      const escapedKey = step.key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escapedKey, 'g');
      formatted = formatted.replace(regex, `<div class="inline-flex items-center px-2 py-1 rounded-lg text-[9px] font-black ${step.color} my-2 border shadow-sm w-full md:w-auto uppercase tracking-tighter">${step.label}</div>`);
    });

    return <div className="leading-relaxed text-slate-700 space-y-3" dangerouslySetInnerHTML={{ __html: formatted.replace(/\n/g, '<br/>') }} />;
  };

  return (
    <div className={`flex w-full mb-6 ${isAssistant ? 'justify-start' : 'justify-end'} animate-in fade-in slide-in-from-bottom-2 duration-300`}>
      <div className={`flex flex-col max-w-[94%] md:max-w-[85%] ${isAssistant ? 'items-start' : 'items-end'}`}>
        <div className="flex items-center gap-2 mb-1 px-2">
           <span className={`text-[8px] font-black uppercase tracking-widest ${isAssistant ? 'text-indigo-600' : 'text-slate-400'}`}>
            {isAssistant ? 'Professor: omer' : 'أنت'}
          </span>
        </div>
        
        <div
          className={`px-4 py-4 rounded-2xl shadow-sm text-[13px] border transition-all ${
            isAssistant
              ? 'bg-white text-slate-800 border-slate-100 rounded-tr-none'
              : 'bg-indigo-800 text-white border-indigo-700 rounded-tl-none shadow-indigo-100/30'
          }`}
        >
          {isAssistant ? formatContent(message.content) : <p className="leading-relaxed">{message.content}</p>}
          
          {message.imageUrl && (
            <div className="mt-4 rounded-2xl overflow-hidden border-4 border-white shadow-xl bg-slate-50">
              <img src={message.imageUrl} alt="Generated" className="w-full h-auto object-cover max-h-96" loading="lazy" />
            </div>
          )}

          {message.groundingUrls && message.groundingUrls.length > 0 && (
            <div className="mt-4 pt-4 border-t border-slate-50 space-y-2">
              <p className="text-[7px] font-black text-indigo-400 uppercase tracking-[0.2em]">المصادر الموثقة:</p>
              <div className="flex flex-wrap gap-1.5">
                {message.groundingUrls.map((link, idx) => (
                  <a 
                    key={idx} 
                    href={link.uri} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-2 py-1 bg-slate-50 text-[9px] text-slate-500 rounded-lg hover:bg-indigo-600 hover:text-white transition-all border border-slate-100"
                  >
                    🔗 {link.title}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="mt-1.5 flex items-center gap-3 px-2">
           <span className="text-[8px] font-bold text-slate-300">
            {message.timestamp.toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' })}
          </span>
          {isAssistant && !message.isGenerating && onSpeak && (
            <button 
              onClick={() => onSpeak(message.content)}
              className="flex items-center gap-1 text-slate-300 hover:text-indigo-600 transition-all p-1 active:scale-90"
              title="استماع"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
              </svg>
              <span className="text-[8px] font-black uppercase">استماع</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default ChatMessage;
