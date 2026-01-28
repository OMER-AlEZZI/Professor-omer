
import React, { useState, useRef, useEffect } from 'react';
import { AppMode, ChatMessage as ChatMessageType, FileData } from './types';
import { geminiService } from './services/geminiService';
import { storageService } from './services/storageService';
import Sidebar from './components/Sidebar';
import ChatMessage from './components/ChatMessage';

// دوال معالجة الصوت الاحترافية
const decodeBase64 = (base64: string) => {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
};

const createAudioBuffer = async (
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number = 24000
): Promise<AudioBuffer> => {
  const dataInt16 = new Int16Array(data.buffer);
  const buffer = ctx.createBuffer(1, dataInt16.length, sampleRate);
  const channelData = buffer.getChannelData(0);
  for (let i = 0; i < dataInt16.length; i++) {
    channelData[i] = dataInt16[i] / 32768.0;
  }
  return buffer;
};

const App: React.FC = () => {
  const [mode, setMode] = useState<AppMode>(AppMode.CHAT);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessageType[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [curriculumFiles, setCurriculumFiles] = useState<FileData[]>([]);
  const [questionFile, setQuestionFile] = useState<FileData | null>(null);
  const [libraryBooks, setLibraryBooks] = useState<FileData[]>([]);
  const [solvingStep, setSolvingStep] = useState<string>('');
  
  const activeReaders = useRef<Map<string, FileReader>>(new Map());
  const scrollRef = useRef<HTMLDivElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const currentSourceRef = useRef<AudioBufferSourceNode | null>(null);

  useEffect(() => {
    if (messages.length === 0) {
      setMessages([{
        id: 'welcome',
        role: 'assistant',
        content: 'أهلاً بك في فضاء البروفيسور عمر (Professor: omer). \nلقد تم تفعيل نظام التدقيق الخماسي فائق الدقة. يمكنك البدء بمناقشة أكاديمية، أو رفع مناهجك لحلها وتدقيقها "حرفاً بحرف". \nبماذا نستهل جلستنا الأكاديمية اليوم؟',
        timestamp: new Date()
      }]);
    }
    loadLibrary();
    return () => {
      if (audioContextRef.current) audioContextRef.current.close();
    };
  }, []);

  const loadLibrary = async () => {
    try {
      const books = await storageService.getAllBooks();
      setLibraryBooks(books);
    } catch (err) {
      console.error("Failed to load library", err);
    }
  };

  const handleSpeak = async (text: string) => {
    try {
      // 1. إيقاف أي صوت حالي لمنع التكرار والتداخل
      if (currentSourceRef.current) {
        currentSourceRef.current.stop();
        currentSourceRef.current = null;
      }

      const base64Audio = await geminiService.textToSpeech(text);
      if (base64Audio) {
        if (!audioContextRef.current) {
          audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
        }
        
        const ctx = audioContextRef.current;
        if (ctx.state === 'suspended') await ctx.resume();

        const audioData = decodeBase64(base64Audio);
        const audioBuffer = await createAudioBuffer(audioData, ctx);
        
        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(ctx.destination);
        
        currentSourceRef.current = source;
        source.onended = () => {
          if (currentSourceRef.current === source) currentSourceRef.current = null;
        };
        
        source.start();
      }
    } catch (err) {
      console.error("Audio Engine Error:", err);
    }
  };

  const saveToLibrary = async (file: FileData) => {
    if (file.status !== 'ready' || !file.data) return;
    try {
      await storageService.saveBook({ ...file });
      await loadLibrary();
    } catch (err) {
      alert("فشل الحفظ في المكتبة.");
    }
  };

  const deleteFromLibrary = async (id: string) => {
    if (!confirm("هل تريد إزالة هذا المرجع؟")) return;
    try {
      await storageService.deleteBook(id);
      await loadLibrary();
      setCurriculumFiles(prev => prev.filter(f => f.id !== id));
    } catch (err) {
      alert("فشل الحذف.");
    }
  };

  const addToSolverFromLibrary = (book: FileData) => {
    if (!curriculumFiles.find(f => f.id === book.id)) {
      setCurriculumFiles(prev => [...prev, book]);
    }
    setMode(AppMode.CURRICULUM_SOLVER);
  };

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, solvingStep]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, type: 'curriculum' | 'question') => {
    const files = e.target.files;
    if (!files) return;

    Array.from(files).forEach(file => {
      const fileId = Math.random().toString(36).substr(2, 9);
      const initialFile: FileData = {
        id: fileId,
        name: file.name,
        mimeType: file.type || (file.name.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
        status: 'loading',
        progress: 0
      };

      if (type === 'curriculum') setCurriculumFiles(prev => [...prev, initialFile]);
      else setQuestionFile(initialFile);

      const reader = new FileReader();
      activeReaders.current.set(fileId, reader);

      reader.onprogress = (ev) => {
        if (ev.lengthComputable) {
          const progress = Math.round((ev.loaded / ev.total) * 100);
          if (type === 'curriculum') setCurriculumFiles(prev => prev.map(f => f.id === fileId ? { ...f, progress } : f));
          else setQuestionFile(prev => prev?.id === fileId ? { ...prev, progress } : prev);
        }
      };

      reader.onloadend = () => {
        const base64 = reader.result as string;
        activeReaders.current.delete(fileId);
        if (type === 'curriculum') setCurriculumFiles(prev => prev.map(f => f.id === fileId ? { ...f, data: base64, status: 'ready', progress: 100 } : f));
        else setQuestionFile(prev => prev?.id === fileId ? { ...prev, data: base64, status: 'ready', progress: 100 } : prev);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const handleSolve = async () => {
    if (!questionFile || curriculumFiles.length === 0 || isLoading) return;
    setIsLoading(true);
    setSolvingStep('تفعيل بروتوكول التدقيق...');
    
    const assistantId = Date.now().toString();
    setMessages(prev => [...prev, { 
      id: assistantId, 
      role: 'assistant', 
      content: 'البروفيسور عمر يطبق الآن بروتوكول التدقيق الخماسي فائق الدقة. يرجى الانتظار للمراجعة الحرفية... 🔍', 
      timestamp: new Date(), 
      isGenerating: true 
    }]);

    const steps = [
      '[المرحلة الأولى]: جاري التلخيص الشامل...', 
      '[المرحلة الثانية]: صياغة الحل الأكاديمي...', 
      '[المرحلة الثالثة]: التحقق من القواعد العلمية...', 
      '[المرحلة الرابعة]: التدقيق الحرفي المتناهي...'
    ];
    let stepIdx = 0;
    const interval = setInterval(() => {
      if (stepIdx < steps.length) {
        setSolvingStep(steps[stepIdx]);
        stepIdx++;
      } else clearInterval(interval);
    }, 4500);

    try {
      const result = await geminiService.solveCurriculumQuestions(curriculumFiles, questionFile);
      setMessages(prev => prev.map(m => m.id === assistantId ? { ...m, content: result || "عذراً، لم نتمكن من الوصول لنتيجة قطعية في هذا الملف.", isGenerating: false } : m));
      setQuestionFile(null);
    } catch (error: any) {
      setMessages(prev => prev.map(m => m.id === assistantId ? { ...m, content: "تنبيه أكاديمي: حدث تعارض أثناء معالجة البيانات، يرجى إعادة الرفع.", isGenerating: false } : m));
    } finally { 
      setIsLoading(false); 
      setSolvingStep('');
      clearInterval(interval);
    }
  };

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;
    const userMsg = { id: Date.now().toString(), role: 'user' as const, content: input, timestamp: new Date() };
    setMessages(prev => [...prev, userMsg]);
    const currentInput = input;
    setInput('');
    setIsLoading(true);
    const assistantId = (Date.now() + 1).toString();
    setMessages(prev => [...prev, { id: assistantId, role: 'assistant', content: 'البروفيسور عمر يصيغ رداً أكاديمياً بموجب البروتوكول...', timestamp: new Date(), isGenerating: true }]);

    try {
      const res = await geminiService.chat(currentInput, messages.slice(-6).map(m => ({ role: m.role, content: m.content })), mode === AppMode.IMAGE);
      setMessages(prev => prev.map(m => m.id === assistantId ? { ...m, content: res.text, imageUrl: res.imageUrl, isGenerating: false, groundingUrls: res.groundingChunks } : m));
    } catch (e: any) {
      setMessages(prev => prev.map(m => m.id === assistantId ? { ...m, content: "فشل التواصل مع الخادم الأكاديمي.", isGenerating: false } : m));
    } finally { setIsLoading(false); }
  };

  const renderFilePreview = (file: FileData, type: 'curriculum' | 'question') => {
    const isPdf = file.mimeType === 'application/pdf';
    return (
      <div className="flex flex-col items-center p-3 bg-white rounded-2xl border border-slate-100 min-w-[120px] group relative shadow-sm hover:shadow-md transition-all">
        {file.status === 'loading' ? (
          <div className="w-full flex flex-col items-center py-2">
            <div className="w-6 h-6 border-2 border-indigo-100 border-t-indigo-600 rounded-full animate-spin mb-2"></div>
            <div className="w-full h-1 bg-slate-50 rounded-full overflow-hidden">
               <div className="h-full bg-indigo-600 transition-all duration-300" style={{ width: `${file.progress}%` }}></div>
            </div>
          </div>
        ) : (
          <>
            <div className="text-3xl mb-1">{isPdf ? '📕' : '🖼️'}</div>
            <span className="text-[10px] font-black text-slate-500 truncate w-24 text-center mb-1">{file.name}</span>
            {file.status === 'ready' && type === 'curriculum' && !libraryBooks.find(b => b.id === file.id) && (
              <button onClick={() => saveToLibrary(file)} className="text-[8px] font-black bg-indigo-50 text-indigo-700 px-2.5 py-1 rounded-lg border border-indigo-100">حفظ بالمكتبة</button>
            )}
          </>
        )}
        <button onClick={() => type === 'curriculum' ? setCurriculumFiles(prev => prev.filter(f => f.id !== file.id)) : setQuestionFile(null)} className="absolute -top-1.5 -right-1.5 bg-rose-500 text-white rounded-full w-5 h-5 flex items-center justify-center text-[10px] shadow-lg opacity-0 group-hover:opacity-100 transition-opacity">×</button>
      </div>
    );
  };

  return (
    <div className="flex flex-col md:flex-row h-screen w-full bg-[#FAFAFA] overflow-hidden text-right font-['Noto_Sans_Arabic']" dir="rtl">
      <Sidebar currentMode={mode} setMode={setMode} />
      <main className="flex-1 flex flex-col relative bg-white/40 overflow-hidden">
        <header className="h-20 flex items-center justify-between px-10 bg-white/80 backdrop-blur-2xl border-b border-slate-50 z-10">
          <div className="flex items-center gap-5">
            <div className="flex flex-col">
              <span className="text-lg font-black text-slate-900 tracking-tight">
                {mode === AppMode.LIBRARY ? 'المكتبة الأكاديمية' : 
                 mode === AppMode.CURRICULUM_SOLVER ? 'مختبر التدقيق الخماسي' : 
                 mode === AppMode.IMAGE ? 'توليد الصور العلمية' : 'البروفيسور عمر'}
              </span>
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Professor Omer System</span>
            </div>
            {isLoading && (
              <div className="flex items-center gap-3 bg-indigo-50/50 px-4 py-1.5 rounded-full border border-indigo-100 animate-pulse">
                <div className="w-2 h-2 bg-indigo-600 rounded-full"></div>
                <span className="text-[10px] font-black text-indigo-700">{solvingStep || 'جاري المعالجة...'}</span>
              </div>
            )}
          </div>
        </header>

        <div ref={scrollRef} className="flex-1 overflow-y-auto p-5 md:p-12 scroll-smooth">
          <div className="max-w-4xl mx-auto space-y-8">
            {mode === AppMode.LIBRARY ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-6">
                {libraryBooks.length === 0 ? (
                  <div className="col-span-full py-48 text-center bg-white/50 rounded-[3rem] border border-dashed border-slate-200">
                    <div className="text-7xl mb-6 grayscale opacity-20">📚</div>
                    <h3 className="text-lg font-black text-slate-400 uppercase tracking-widest">المكتبة فارغة حالياً</h3>
                  </div>
                ) : (
                  libraryBooks.map((book) => (
                    <div key={book.id} className="group bg-white p-6 rounded-[2.5rem] border border-slate-100 shadow-sm hover:shadow-2xl hover:-translate-y-2 transition-all">
                      <div className="aspect-square bg-slate-50 rounded-3xl flex items-center justify-center text-5xl mb-4 shadow-inner">
                        {book.mimeType.includes('pdf') ? '📕' : '🖼️'}
                      </div>
                      <h4 className="text-[11px] font-black text-slate-800 text-center mb-5 line-clamp-1 h-4">{book.name}</h4>
                      <button onClick={() => addToSolverFromLibrary(book)} className="w-full py-3 bg-indigo-700 text-white text-[10px] rounded-2xl font-black shadow-xl hover:brightness-110 active:scale-95 transition-all mb-2 uppercase tracking-tighter">🚀 استخدام الآن</button>
                      <button onClick={() => deleteFromLibrary(book.id)} className="w-full py-2 text-rose-400 text-[9px] font-bold hover:text-rose-600 transition-all">إزالة المرجع</button>
                    </div>
                  ))
                )}
              </div>
            ) : (
              messages.map((msg) => <ChatMessage key={msg.id} message={msg} onSpeak={handleSpeak} />)
            )}
          </div>
        </div>

        {mode === AppMode.CURRICULUM_SOLVER && (
          <div className="p-8 bg-white border-t border-slate-50 shadow-[0_-20px_60px_-15px_rgba(0,0,0,0.03)]">
            <div className="max-w-4xl mx-auto space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-indigo-50/20 p-5 rounded-[2rem] border border-indigo-50/50">
                  <h3 className="text-[11px] font-black text-indigo-900 mb-4 flex items-center gap-2 uppercase tracking-widest"><span>📚</span> مراجع المنهج</h3>
                  <div className="flex gap-3 mb-4">
                    <input type="file" multiple accept="image/*,application/pdf" onChange={(e) => handleFileUpload(e, 'curriculum')} className="hidden" id="cur-upload" />
                    <label htmlFor="cur-upload" className="flex-1 py-3 bg-white border-2 border-dashed border-indigo-100 rounded-2xl cursor-pointer text-center text-[11px] font-black text-indigo-600 hover:bg-indigo-50 transition-all">📂 ارفع المناهج</label>
                  </div>
                  <div className="flex gap-3 overflow-x-auto pb-2 min-h-[90px] scrollbar-hide">
                    {curriculumFiles.map((file) => <div key={file.id}>{renderFilePreview(file, 'curriculum')}</div>)}
                  </div>
                </div>
                <div className="bg-amber-50/20 p-5 rounded-[2rem] border border-amber-50/50">
                  <h3 className="text-[11px] font-black text-amber-900 mb-4 flex items-center gap-2 uppercase tracking-widest"><span>❓</span> ورقة الأسئلة</h3>
                  <input type="file" accept="image/*,application/pdf" onChange={(e) => handleFileUpload(e, 'question')} className="hidden" id="q-upload" />
                  <label htmlFor="q-upload" className={`block w-full py-3 rounded-2xl border-2 border-dashed text-center text-[11px] font-black transition-all ${questionFile ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-white border-amber-100 text-amber-600 cursor-pointer hover:bg-amber-50'}`}>
                    {questionFile ? (questionFile.status === 'loading' ? 'جاري التحميل...' : '✅ تم رصد الأسئلة') : '📄 ارفع الأسئلة'}
                  </label>
                  <div className="mt-4 flex justify-center min-h-[90px]">{questionFile && renderFilePreview(questionFile, 'question')}</div>
                </div>
              </div>
              <button onClick={handleSolve} disabled={isLoading || !questionFile || curriculumFiles.length === 0} className={`w-full py-5 rounded-[1.5rem] font-black text-white text-lg shadow-2xl transition-all flex items-center justify-center gap-4 ${!isLoading && questionFile && curriculumFiles.length > 0 ? 'bg-gradient-to-r from-indigo-800 via-indigo-950 to-slate-900 hover:scale-[1.01] active:scale-[0.98]' : 'bg-slate-100 text-slate-300 cursor-not-allowed shadow-none'}`}>
                {isLoading ? 'البروفيسور عمر يباشر التدقيق الخماسي...' : 'تنفيذ بروتوكول الحل والتدقيق ✨'}
              </button>
            </div>
          </div>
        )}

        {(mode === AppMode.CHAT || mode === AppMode.IMAGE) && (
          <div className="p-8 bg-white/90 backdrop-blur-md border-t border-slate-50">
            <div className="max-w-4xl mx-auto relative group">
              <textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), handleSend())} placeholder={mode === AppMode.IMAGE ? "صف الصورة الأكاديمية التي ترغب بها..." : "اسأل البروفيسور عمر عن أي تفصيل علمي..."} className="w-full bg-slate-50 border border-slate-100 p-6 pr-20 rounded-[2.5rem] shadow-inner outline-none focus:ring-4 focus:ring-indigo-500/10 text-slate-800 resize-none transition-all placeholder:text-slate-300 font-medium" rows={1} />
              <button onClick={handleSend} disabled={!input.trim() || isLoading} className={`absolute right-4 bottom-4 w-14 h-14 rounded-[1.5rem] flex items-center justify-center transition-all ${input.trim() && !isLoading ? 'bg-indigo-900 text-white shadow-2xl hover:-translate-y-1' : 'bg-slate-200 text-slate-400'}`}>
                <svg xmlns="http://www.w3.org/2000/svg" className="h-7 w-7 transform rotate-180" viewBox="0 0 20 20" fill="currentColor"><path d="M10.894 2.553a1 1 0 00-1.788 0l-7 14a1 1 0 001.169 1.409l5-1.429A1 1 0 009 15.571V11a1 1 0 112 0v4.571a1 1 0 00.725.962l5 1.428a1 1 0 001.17-1.408l-7-14z" /></svg>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;
