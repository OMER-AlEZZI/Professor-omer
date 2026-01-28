
import React, { useState, useRef, useEffect } from 'react';
import { AppMode, ChatMessage as ChatMessageType, FileData } from './types';
import { geminiService } from './services/geminiService';
import { storageService } from './services/storageService';
import Sidebar from './components/Sidebar';
import ChatMessage from './components/ChatMessage';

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
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showInstallBtn, setShowInstallBtn] = useState(false);
  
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

    // رصد طلب التثبيت
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowInstallBtn(true);
    });

    return () => {
      if (currentSourceRef.current) currentSourceRef.current.stop();
      if (audioContextRef.current) audioContextRef.current.close();
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setShowInstallBtn(false);
    }
    setDeferredPrompt(null);
  };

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
      if (currentSourceRef.current) {
        try { currentSourceRef.current.stop(); } catch(e) {}
        currentSourceRef.current = null;
      }
      const base64Audio = await geminiService.textToSpeech(text);
      if (base64Audio) {
        if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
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
        source.onended = () => { if (currentSourceRef.current === source) currentSourceRef.current = null; };
        source.start(0);
      }
    } catch (err) { console.error("Audio Engine Error:", err); }
  };

  const saveToLibrary = async (file: FileData) => {
    if (file.status !== 'ready' || !file.data) return;
    try {
      await storageService.saveBook({ ...file });
      await loadLibrary();
    } catch (err) { alert("فشل الحفظ في المكتبة."); }
  };

  const deleteFromLibrary = async (id: string) => {
    if (!confirm("هل تريد إزالة هذا المرجع؟")) return;
    try {
      await storageService.deleteBook(id);
      await loadLibrary();
      setCurriculumFiles(prev => prev.filter(f => f.id !== id));
    } catch (err) { alert("فشل الحذف."); }
  };

  const addToSolverFromLibrary = (book: FileData) => {
    if (!curriculumFiles.find(f => f.id === book.id)) {
      setCurriculumFiles(prev => [...prev, book]);
    }
    setMode(AppMode.CURRICULUM_SOLVER);
    setIsSidebarOpen(false);
  };

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
    }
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
    const steps = ['[المرحلة الأولى]: جاري التلخيص...', '[المرحلة الثانية]: صياغة الحل...', '[المرحلة الثالثة]: التحقق المنطقي...', '[المرحلة الرابعة]: التدقيق الحرفي...'];
    let stepIdx = 0;
    const interval = setInterval(() => {
      if (stepIdx < steps.length) { setSolvingStep(steps[stepIdx]); stepIdx++; } else clearInterval(interval);
    }, 4500);
    try {
      const result = await geminiService.solveCurriculumQuestions(curriculumFiles, questionFile);
      setMessages(prev => prev.map(m => m.id === assistantId ? { ...m, content: result || "عذراً، فشل الحل.", isGenerating: false } : m));
      setQuestionFile(null);
    } catch (error: any) {
      setMessages(prev => prev.map(m => m.id === assistantId ? { ...m, content: "تنبيه: حدث خطأ أكاديمي.", isGenerating: false } : m));
    } finally { setIsLoading(false); setSolvingStep(''); clearInterval(interval); }
  };

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;
    const userMsg = { id: Date.now().toString(), role: 'user' as const, content: input, timestamp: new Date() };
    setMessages(prev => [...prev, userMsg]);
    const currentInput = input;
    setInput('');
    setIsLoading(true);
    const assistantId = (Date.now() + 1).toString();
    setMessages(prev => [...prev, { id: assistantId, role: 'assistant', content: 'جاري التفكير...', timestamp: new Date(), isGenerating: true }]);
    try {
      const res = await geminiService.chat(currentInput, messages.slice(-6).map(m => ({ role: m.role, content: m.content })), mode === AppMode.IMAGE);
      setMessages(prev => prev.map(m => m.id === assistantId ? { ...m, content: res.text, imageUrl: res.imageUrl, isGenerating: false, groundingUrls: res.groundingChunks } : m));
    } catch (e: any) {
      setMessages(prev => prev.map(m => m.id === assistantId ? { ...m, content: "فشل التواصل.", isGenerating: false } : m));
    } finally { setIsLoading(false); }
  };

  const renderFilePreview = (file: FileData, type: 'curriculum' | 'question') => {
    const isPdf = file.mimeType === 'application/pdf';
    return (
      <div className="flex flex-col items-center p-3 bg-white rounded-2xl border border-slate-100 min-w-[120px] group relative shadow-sm transition-all">
        {file.status === 'loading' ? (
          <div className="w-full flex flex-col items-center py-2">
            <div className="w-6 h-6 border-2 border-indigo-100 border-t-indigo-600 rounded-full animate-spin mb-2"></div>
          </div>
        ) : (
          <>
            <div className="text-3xl mb-1">{isPdf ? '📕' : '🖼️'}</div>
            <span className="text-[10px] font-black text-slate-500 truncate w-24 text-center mb-1">{file.name}</span>
            {file.status === 'ready' && type === 'curriculum' && !libraryBooks.find(b => b.id === file.id) && (
              <button onClick={() => saveToLibrary(file)} className="text-[8px] font-black bg-indigo-50 text-indigo-700 px-2.5 py-1 rounded-lg">حفظ</button>
            )}
          </>
        )}
        <button onClick={() => type === 'curriculum' ? setCurriculumFiles(prev => prev.filter(f => f.id !== file.id)) : setQuestionFile(null)} className="absolute -top-1.5 -right-1.5 bg-rose-500 text-white rounded-full w-5 h-5 flex items-center justify-center text-[10px]">×</button>
      </div>
    );
  };

  return (
    <div className="flex flex-col md:flex-row h-screen w-full bg-[#FAFAFA] overflow-hidden text-right font-['Noto_Sans_Arabic']" dir="rtl">
      {/* Mobile Top Bar */}
      <div className="md:hidden flex items-center justify-between p-4 bg-white border-b border-slate-50 shadow-sm z-30">
        <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="p-2 bg-slate-50 rounded-xl">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-indigo-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16m-7 6h7" /></svg>
        </button>
        <span className="font-black text-slate-800 tracking-tighter">Professor: omer</span>
        {showInstallBtn && (
          <button onClick={handleInstallClick} className="bg-emerald-500 text-white text-[10px] font-black px-3 py-1.5 rounded-lg animate-pulse shadow-lg shadow-emerald-100">تثبيت التطبيق 📲</button>
        )}
      </div>

      <div className={`${isSidebarOpen ? 'fixed inset-0 z-50 translate-x-0' : 'hidden md:flex -translate-x-full md:translate-x-0'} transition-transform duration-300 ease-in-out`}>
        <div className="h-full flex relative">
           <Sidebar currentMode={mode} setMode={(m) => { setMode(m); setIsSidebarOpen(false); }} />
           {isSidebarOpen && <button onClick={() => setIsSidebarOpen(false)} className="fixed inset-0 bg-black/40 backdrop-blur-sm -z-10"></button>}
        </div>
      </div>

      <main className="flex-1 flex flex-col relative bg-white/40 overflow-hidden h-full">
        {/* Desktop Header */}
        <header className="hidden md:flex h-20 items-center justify-between px-10 bg-white/80 backdrop-blur-2xl border-b border-slate-50 z-10">
          <div className="flex items-center gap-5">
            <span className="text-lg font-black text-slate-900">{mode}</span>
            {showInstallBtn && (
              <button onClick={handleInstallClick} className="bg-emerald-500 text-white text-xs font-black px-5 py-2 rounded-xl hover:bg-emerald-600 transition-all shadow-xl shadow-emerald-100">تحميل نسخة الهاتف APK 📲</button>
            )}
          </div>
        </header>

        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 md:p-12 scroll-smooth pb-32">
          <div className="max-w-4xl mx-auto space-y-6">
            {mode === AppMode.LIBRARY ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {libraryBooks.map((book) => (
                  <div key={book.id} className="bg-white p-4 rounded-[2rem] border border-slate-100 shadow-sm hover:shadow-xl transition-all">
                    <div className="aspect-square bg-slate-50 rounded-2xl flex items-center justify-center text-4xl mb-4">{book.mimeType.includes('pdf') ? '📕' : '🖼️'}</div>
                    <h4 className="text-[10px] font-black text-slate-800 text-center mb-4 line-clamp-1">{book.name}</h4>
                    <button onClick={() => addToSolverFromLibrary(book)} className="w-full py-2.5 bg-indigo-700 text-white text-[9px] rounded-xl font-black">🚀 استخدام</button>
                  </div>
                ))}
              </div>
            ) : (
              messages.map((msg) => <ChatMessage key={msg.id} message={msg} onSpeak={handleSpeak} />)
            )}
          </div>
        </div>

        {/* Input Area */}
        <div className="fixed bottom-0 left-0 right-0 md:relative p-4 bg-white/95 backdrop-blur-xl border-t border-slate-50 z-20">
          <div className="max-w-4xl mx-auto relative flex items-center gap-3">
            <textarea value={input} onChange={(e) => setInput(e.target.value)} placeholder="اسأل البروفيسور..." className="flex-1 bg-slate-50 border border-slate-100 p-4 rounded-2xl text-sm resize-none" rows={1} />
            <button onClick={handleSend} className="w-12 h-12 bg-indigo-900 text-white rounded-xl flex items-center justify-center"><svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 transform rotate-180" fill="currentColor" viewBox="0 0 20 20"><path d="M10.894 2.553a1 1 0 00-1.788 0l-7 14a1 1 0 001.169 1.409l5-1.429A1 1 0 009 15.571V11a1 1 0 112 0v4.571a1 1 0 00.725.962l5 1.428a1 1 0 001.17-1.408l-7-14z" /></svg></button>
          </div>
        </div>
      </main>
    </div>
  );
};

export default App;
