
import React from 'react';
import { ChatMessage as ChatMessageType } from '../types';

interface Props {
  message: ChatMessageType;
  onSpeak?: (text: string) => void;
}

const ChatMessage: React.FC<Props> = ({ message, onSpeak }) => {
  const isAssistant = message.role === 'assistant';

  // دالة لتنسيق مراحل البروتوكول الخماسي بصرياً
  const formatContent = (content: string) => {
    const steps = [
      { key: '[المرحلة الأولى]', label: 'التلخيص الشامل', color: 'bg-blue-100 text-blue-700' },
      { key: '[المرحلة الثانية]', label: 'خطوات الحل الأكاديمي', color: 'bg-purple-100 text-purple-700' },
      { key: '[المرحلة الثالثة]', label: 'التحقق المنطقي', color: 'bg-amber-100 text-amber-700' },
      { key: '[المرحلة الرابعة]', label: 'التدقيق الحرفي المتناهي', color: 'bg-rose-100 text-rose-700' },
      { key: '[المرحلة الخامسة]', label: 'النتيجة القطعية', color: 'bg-emerald-100 text-emerald-700' },
    ];

    let formatted = content;
    steps.forEach(step => {
      const regex = new RegExp(`\\${step.key}`, 'g');
      formatted = formatted.replace(regex, `<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-black ${step.color} mb-2 ml-2 shadow-sm border border-current opacity-90">${step.label}</span>`);
    });

    return <div dangerouslySetInnerHTML={{ __html: formatted.replace(/\n/g, '<br/>') }} />;
  };

  return (
    <div className={`flex w-full mb-8 ${isAssistant ? 'justify-start' : 'justify-end'} animate-in fade-in slide-in-from-bottom-2 duration-300`}>
      <div className={`flex flex-col max-w-[90%] md:max-w-[80%] ${isAssistant ? 'items-start' : 'items-end'}`}>
        <div className="flex items-center gap-2 mb-1 px-2">
           <span className={`text-[10px] font-black uppercase tracking-tighter ${isAssistant ? 'text-indigo-600' : 'text-gray-400'}`}>
            {isAssistant ? 'Professor: omer' : 'أنت'}
          </span>
        </div>
        
        <div
          className={`px-6 py-5 rounded-[2rem] shadow-sm text-sm leading-relaxed ${
            isAssistant
              ? 'bg-white text-slate-800 border border-slate-100 rounded-tr-none'
              : 'bg-indigo-700 text-white rounded-tl-none shadow-indigo-100'
          }`}
        >
          {isAssistant ? formatContent(message.content) : message.content}
          
          {message.imageUrl && (
            <div className="mt-5 rounded-3xl overflow-hidden border-4 border-white shadow-xl">
              <img src={message.imageUrl} alt="Generated" className="w-full h-auto object-cover" />
            </div>
          )}

          {message.groundingUrls && message.groundingUrls.length > 0 && (
            <div className="mt-5 pt-5 border-t border-slate-100 space-y-2">
              <p className="text-[10px] font-black text-indigo-500 uppercase tracking-widest">المصادر الأكاديمية المختارة:</p>
              <div className="flex flex-wrap gap-2">
                {message.groundingUrls.map((link, idx) => (
                  <a 
                    key={idx} 
                    href={link.uri} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-50 text-[10px] text-slate-600 rounded-xl hover:bg-indigo-50 hover:text-indigo-600 transition-all border border-slate-100"
                  >
                    <span className="opacity-50">🔗</span> {link.title}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="mt-2 flex items-center gap-4 px-4">
           <span className="text-[9px] font-bold text-slate-300">
            {message.timestamp.toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' })}
          </span>
          {isAssistant && !message.isGenerating && onSpeak && (
            <button 
              onClick={() => onSpeak(message.content)}
              className="group flex items-center gap-1.5 text-slate-400 hover:text-indigo-600 transition-all"
              title="نطق أكاديمي"
            >
              <div className="p-1.5 rounded-full group-hover:bg-indigo-50 transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                </svg>
              </div>
              <span className="text-[9px] font-black opacity-0 group-hover:opacity-100 transition-opacity">استماع</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default ChatMessage;
