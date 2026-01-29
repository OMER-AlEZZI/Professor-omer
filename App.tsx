
import React, { useState, useRef, useEffect } from 'react';
import { AppMode, ChatMessage as ChatMessageType, FileData } from './types';
import { geminiService } from './services/geminiService';
import { storageService } from './services/storageService';
import Sidebar from './components/Sidebar';
import ChatMessage from './components/ChatMessage';
import { GoogleGenAI, Modality } from '@google/genai';

const decodeBase64 = (base64: string) => {
  try {
    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
  } catch (e) {
    console.error("Base64 decode failed", e);
    return new Uint8Array();
  }
};

const encodeBase64 = (bytes: Uint8Array) => {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
};

const createAudioBuffer = async (
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number = 24000
): Promise<AudioBuffer> => {
  const int16View = new Int16Array(data.buffer, data.byteOffset, data.byteLength / 2);
  const buffer = ctx.createBuffer(1, int16View.length, sampleRate);
  const channelData = buffer.getChannelData(0);
  for (let i = 0; i < int16View.length; i++) {
    channelData[i] = int16View[i] / 32768.0;
  }
  return buffer;
};

const App: React.FC = () => {
  const [mode, setMode] = useState<AppMode>(AppMode.CHAT);
  const [input, setInput] = useState('');
  const [curriculumLinks, setCurriculumLinks] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessageType[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [curriculumFiles, setCurriculumFiles] = useState<FileData[]>([]);
  const [questionFile, setQuestionFile] = useState<FileData | null>(null);
  const [libraryBooks, setLibraryBooks] = useState<FileData[]>([]);
  const [solvingStep, setSolvingStep] = useState<string>('');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  
  const [isLiveActive, setIsLiveActive] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState({ input: '', output: '' });
  
  const scrollRef = useRef<HTMLDivElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const currentSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const liveSessionRef = useRef<any>(null);

  useEffect(() => {
    if (messages.length === 0) {
      setMessages([{
        id: 'welcome',
        role: 'assistant',
        content: 'أهلاً بك في فضاء البروفيسور عمر. \nلقد قمت بتحديث النظام ليدعم روابط Google Drive بشكل أفضل. \nبماذا نستهل جلستنا الأكاديمية اليوم؟',
        timestamp: new Date()
      }]);
    }
    loadLibrary();
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); setDeferredPrompt(e); });
    return () => {
      stopCurrentAudio();
      if (audioContextRef.current) audioContextRef.current.close();
      if (liveSessionRef.current) liveSessionRef.current.close();
    };
  }, []);

  const stopCurrentAudio = () => {
    if (currentSourceRef.current) {
      try {
        currentSourceRef.current.stop();
        currentSourceRef.current.disconnect();
      } catch (e) {}
      currentSourceRef.current = null;
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: 'Prof: Omer AI', text: 'ادخل إلى فضاء البروفيسور عمر لحل المناهج.', url: window.location.href }); } catch (err) {}
    } else {
      navigator.clipboard.writeText(window.location.href);
      alert('تم نسخ الرابط بنجاح!');
    }
  };

  const handleInstallClick = async () => {
    if (!deferredPrompt) { setShowInstallGuide(true); return; }
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
  };

  const loadLibrary = async () => {
    try { const books = await storageService.getAllBooks(); setLibraryBooks(books); } catch (err) {}
  };

  const startVoiceSearch = async () => {
    if (isListening) { mediaRecorderRef.current?.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      const chunks: Blob[] = [];
      mediaRecorder.ondataavailable = (e) => chunks.push(e.data);
      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(chunks, { type: 'audio/webm' });
        setIsListening(false);
        setIsLoading(true);
        const reader = new FileReader();
        reader.onloadend = async () => {
          const base64 = (reader.result as string).split(',')[1];
          try {
            const text = await geminiService.transcribeAudio(base64, 'audio/webm');
            if (text) setInput(prev => prev + (prev ? ' ' : '') + text);
          } catch (e) {}
          setIsLoading(false);
        };
        reader.readAsDataURL(audioBlob);
        stream.getTracks().forEach(track => track.stop());
      };
      mediaRecorder.start();
      setIsListening(true);
      setTimeout(() => { if (mediaRecorder.state === 'recording') mediaRecorder.stop(); }, 8000);
    } catch (err) { alert("يرجى تفعيل الميكروفون للبحث الصوتي."); }
  };

  const handleSpeak = async (text: string) => {
    try {
      stopCurrentAudio();
      const base64Audio = await geminiService.textToSpeech(text);
      if (base64Audio) {
        if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
          audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
        }
        const ctx = audioContextRef.current;
        if (ctx.state === 'suspended') await ctx.resume();
        const audioData = decodeBase64(base64Audio);
        const audioBuffer = await createAudioBuffer(audioData, ctx, 24000);
        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(ctx.destination);
        currentSourceRef.current = source;
        source.start(0);
      }
    } catch (err) { console.error("Speech error", err); }
  };

  const startLiveMode = async () => {
    if (isLiveActive) { liveSessionRef.current?.close(); setIsLiveActive(false); return; }
    try {
      setIsLoading(true);
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const outCtx = new AudioContext({ sampleRate: 24000 });
      const inCtx = new AudioContext({ sampleRate: 16000 });
      let nextStartTime = 0;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-12-2025',
        callbacks: {
          onopen: () => {
            setIsLiveActive(true);
            setIsLoading(false);
            const source = inCtx.createMediaStreamSource(stream);
            const scriptProcessor = inCtx.createScriptProcessor(4096, 1, 1);
            scriptProcessor.onaudioprocess = (e) => {
              const inputData = e.inputBuffer.getChannelData(0);
              const int16 = new Int16Array(inputData.length);
              for (let i = 0; i < inputData.length; i++) int16[i] = inputData[i] * 32768;
              sessionPromise.then(s => s.sendRealtimeInput({ media: { data: encodeBase64(new Uint8Array(int16.buffer)), mimeType: 'audio/pcm;rate=16000' } }));
            };
            source.connect(scriptProcessor);
            scriptProcessor.connect(inCtx.destination);
          },
          onmessage: async (msg) => {
            const audioBase64 = msg.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (audioBase64) {
              nextStartTime = Math.max(nextStartTime, outCtx.currentTime);
              const buffer = await createAudioBuffer(decodeBase64(audioBase64), outCtx, 24000);
              const source = outCtx.createBufferSource();
              source.buffer = buffer;
              source.connect(outCtx.destination);
              source.start(nextStartTime);
              nextStartTime += buffer.duration;
            }
          },
          onclose: () => setIsLiveActive(false),
          onerror: () => { setIsLiveActive(false); setIsLoading(false); }
        },
        config: { responseModalities: [Modality.AUDIO] }
      });
      liveSessionRef.current = await sessionPromise;
    } catch (e) { setIsLoading(false); setIsLiveActive(false); }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, type: 'curriculum' | 'question') => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach((file: File) => {
      const fileId = Math.random().toString(36).substr(2, 9);
      const initialFile: FileData = { id: fileId, name: file.name, mimeType: file.type || 'application/pdf', status: 'loading', progress: 0 };
      if (type === 'curriculum') setCurriculumFiles(prev => [...prev, initialFile]);
      else setQuestionFile(initialFile);
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64 = reader.result as string;
        if (type === 'curriculum') setCurriculumFiles(prev => prev.map(f => f.id === fileId ? { ...f, data: base64, status: 'ready', progress: 100 } : f));
        else setQuestionFile(prev => prev?.id === fileId ? { ...prev, data: base64, status: 'ready', progress: 100 } : prev);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const handleSolve = async () => {
    if (!questionFile || isLoading) return;
    setIsLoading(true);
    setSolvingStep('بدء التدقيق الخماسي...');
    const assistantId = Date.now().toString();
    setMessages(prev => [...prev, { id: assistantId, role: 'assistant', content: 'البروفيسور عمر يراجع المنهج الآن بأقصى دقة... 🔍', timestamp: new Date(), isGenerating: true }]);
    
    try {
      const links = curriculumLinks.split('\n').filter(l => l.trim().length > 5);
      const result = await geminiService.solveCurriculumQuestions(curriculumFiles, questionFile, links);
      setMessages(prev => prev.map(m => m.id === assistantId ? { ...m, content: result || "عذراً بروفيسور، فشلت عملية التحليل.", isGenerating: false } : m));
      setQuestionFile(null);
    } catch (error) {
      setMessages(prev => prev.map(m => m.id === assistantId ? { ...m, content: "حدث خطأ غير متوقع أثناء التدقيق.", isGenerating: false } : m));
    } finally { setIsLoading(false); setSolvingStep(''); }
  };

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;
    const currentInput = input.trim();
    const userMsg = { id: Date.now().toString(), role: 'user' as const, content: currentInput, timestamp: new Date() };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);
    const assistantId = (Date.now() + 1).toString();
    setMessages(prev => [...prev, { id: assistantId, role: 'assistant', content: 'جاري التفكير...', timestamp: new Date(), isGenerating: true }]);
    
    try {
      const res = await geminiService.chat(currentInput, messages.slice(-10).map(m => ({ role: m.role, content: m.content })), mode === AppMode.IMAGE);
      setMessages(prev => prev.map(m => m.id === assistantId ? { ...m, content: res.text, imageUrl: res.imageUrl, isGenerating: false, groundingUrls: res.groundingChunks } : m));
    } catch (e) {
      setMessages(prev => prev.map(m => m.id === assistantId ? { ...m, content: "عذراً، تعذر الاتصال بالخادم الأكاديمي.", isGenerating: false } : m));
    } finally { setIsLoading(false); }
  };

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
    }
  }, [messages, isLoading, liveTranscript]);

  return (
    <div className="flex flex-col md:flex-row h-screen w-full bg-[#FAFAFA] overflow-hidden text-right font-['Noto_Sans_Arabic']" dir="rtl">
      {/* Mobile Top Bar */}
      <div className="md:hidden flex items-center justify-between p-3 bg-white border-b border-slate-100 z-30 shadow-sm">
        <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="p-2 text-indigo-600 active:scale-95 transition-all"><svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16m-7 6h7" /></svg></button>
        <span className="font-black text-slate-800 text-[10px] uppercase tracking-tighter">Professor: omer AI</span>
        <button onClick={() => setIsFocusMode(!isFocusMode)} className={`p-2 rounded-lg transition-colors ${isFocusMode ? 'text-indigo-600 bg-indigo-50' : 'text-slate-300'}`}><svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M3 4a1 1 0 011-1h4a1 1 0 010 2H6.414l2.293 2.293a1 1 0 11-1.414 1.414L5 6.414V8a1 1 0 01-2 0V4zm9 1a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-2 0V6.414l-2.293 2.293a1 1 0 11-1.414-1.414L13.586 5H12zm-9 7a1 1 0 011 1v1.586l2.293-2.293a1 1 0 111.414 1.414L6.414 15H8a1 1 0 010 2H4a1 1 0 01-1-1v-4a1 1 0 011-1zm13-1a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 010-2h1.586l-2.293-2.293a1 1 0 111.414-1.414L15 13.586V12a1 1 0 011-1z" clipRule="evenodd" /></svg></button>
      </div>

      <div className={`${isSidebarOpen ? 'fixed inset-0 z-50' : (isFocusMode ? 'hidden' : 'hidden md:flex')} md:relative transition-all duration-300`}>
        <Sidebar currentMode={mode} setMode={(m) => { setMode(m); setIsSidebarOpen(false); }} />
        {isSidebarOpen && <div onClick={() => setIsSidebarOpen(false)} className="fixed inset-0 bg-black/30 backdrop-blur-sm -z-10 animate-in fade-in"></div>}
      </div>

      <main className="flex-1 flex flex-col relative bg-white h-full transition-all duration-500 overflow-hidden">
        <header className="hidden md:flex h-16 items-center justify-between px-8 border-b border-slate-50 shrink-0">
          <div className="flex items-center gap-4">
            <span className="text-xs font-black text-slate-900 uppercase tracking-widest">{mode}</span>
            <button onClick={() => setIsFocusMode(!isFocusMode)} className={`text-[9px] font-black px-3 py-1.5 rounded-lg border transition-all ${isFocusMode ? 'bg-indigo-600 text-white border-indigo-600 shadow-lg' : 'bg-white text-slate-400 border-slate-100 hover:border-indigo-200'}`}>وضع التركيز 🎯</button>
          </div>
          <div className="flex gap-2">
            <button onClick={handleShare} className="text-[9px] font-black px-4 py-1.5 bg-slate-50 text-slate-600 rounded-lg hover:bg-slate-100 active:scale-95">مشاركة 🔗</button>
            <button onClick={handleInstallClick} className="text-[9px] font-black px-4 py-1.5 bg-emerald-500 text-white rounded-lg shadow-lg shadow-emerald-50 active:scale-95">تثبيت 📲</button>
          </div>
        </header>

        <div ref={scrollRef} className={`flex-1 overflow-y-auto p-4 md:p-10 pb-32 transition-all duration-500 ${isFocusMode ? 'max-w-5xl mx-auto w-full' : ''}`}>
          <div className="max-w-3xl mx-auto space-y-6">
            {mode === AppMode.CURRICULUM_SOLVER ? (
              <div className="space-y-6 animate-in slide-in-from-bottom-2 duration-500">
                <div className="bg-gradient-to-br from-indigo-50/60 to-white p-6 md:p-10 rounded-[2.5rem] border border-indigo-100/50 text-center shadow-sm">
                  <h3 className="text-lg font-black text-indigo-950 mb-1">مختبر البروفيسور عمر الأكاديمي</h3>
                  <p className="text-[9px] text-indigo-600/70 font-bold mb-8 uppercase tracking-widest">تفعيل بروتوكول التدقيق الخماسي</p>
                  
                  <div className="grid md:grid-cols-2 gap-4 text-right mb-4">
                    <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm hover:border-indigo-200 transition-all">
                      <p className="font-black text-slate-800 mb-3 text-[10px] uppercase">1. المناهج (ملفات)</p>
                      <input type="file" multiple id="curr-upload" className="hidden" onChange={(e) => handleFileUpload(e, 'curriculum')} />
                      <label htmlFor="curr-upload" className="w-full flex items-center justify-center py-4 bg-slate-50 border-2 border-dashed border-slate-200 rounded-xl cursor-pointer hover:bg-slate-100 transition-all text-[11px] font-bold text-slate-500">اسحب الملفات هنا +</label>
                      <div className="flex flex-wrap gap-1.5 mt-3">
                        {curriculumFiles.map(f => (
                          <div key={f.id} className="relative p-2 bg-slate-50 rounded-lg text-[8px] font-bold border border-slate-100 truncate max-w-[140px]">
                            {f.name} <button onClick={() => setCurriculumFiles(prev => prev.filter(x => x.id !== f.id))} className="text-rose-500 px-1 font-black">×</button>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm hover:border-indigo-200 transition-all">
                      <p className="font-black text-slate-800 mb-3 text-[10px] uppercase">2. ورقة الأسئلة</p>
                      <input type="file" id="q-upload" className="hidden" onChange={(e) => handleFileUpload(e, 'question')} />
                      <label htmlFor="q-upload" className="w-full flex items-center justify-center py-4 bg-indigo-50 border-2 border-dashed border-indigo-200 rounded-xl cursor-pointer hover:bg-indigo-100 transition-all text-[11px] font-bold text-indigo-600">ارفع ورقة الأسئلة +</label>
                      {questionFile && <div className="mt-3 p-2 bg-indigo-600 text-white rounded-lg text-[9px] font-bold truncate text-center">{questionFile.name}</div>}
                    </div>
                  </div>

                  <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm text-right mb-6">
                    <div className="flex justify-between items-center mb-3">
                      <p className="font-black text-slate-800 text-[10px] uppercase">3. روابط المناهج الذكية</p>
                      <span className="text-[8px] font-bold text-indigo-500 px-2 py-1 bg-indigo-50 rounded-full">Google Drive / Web</span>
                    </div>
                    <textarea 
                      value={curriculumLinks}
                      onChange={(e) => setCurriculumLinks(e.target.value)}
                      placeholder="ضع روابط المناهج هنا (رابط في كل سطر)..."
                      className="w-full bg-slate-50 border border-slate-100 rounded-xl p-4 text-[11px] outline-none h-24 resize-none font-medium focus:ring-2 focus:ring-indigo-100 transition-all"
                    />
                    <div className="flex items-start gap-2 mt-3 px-1">
                      <span className="mt-0.5 text-[10px]">💡</span>
                      <p className="text-[8px] text-slate-400 italic font-bold leading-relaxed">تأكد أن الروابط مفتوحة للجميع (Anyone with link) ليتمكن البروفيسور من الوصول للمحتوى بدقة.</p>
                    </div>
                  </div>

                  <button 
                    disabled={isLoading || !questionFile} 
                    onClick={handleSolve} 
                    className="w-full py-5 bg-indigo-950 text-white rounded-2xl font-black shadow-xl shadow-indigo-100 disabled:opacity-30 active:scale-95 transition-all text-xs uppercase tracking-widest hover:bg-indigo-900"
                  >
                    {isLoading ? (
                      <div className="flex items-center justify-center gap-3">
                        <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin"></div>
                        {solvingStep || 'جاري التحليل الأكاديمي...'}
                      </div>
                    ) : 'إطلاق بروتوكول التدقيق الخماسي 🚀'}
                  </button>
                </div>
                {messages.filter(m => m.id !== 'welcome').map(msg => <ChatMessage key={msg.id} message={msg} onSpeak={handleSpeak} />)}
              </div>
            ) : mode === AppMode.LIVE ? (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-8 py-20 animate-in zoom-in-95 duration-500">
                 <div className={`w-44 h-44 rounded-full flex items-center justify-center border-4 transition-all duration-700 ${isLiveActive ? 'border-indigo-600 scale-110 shadow-[0_0_50px_rgba(79,70,229,0.3)] animate-pulse' : 'border-slate-50 shadow-sm bg-slate-50'}`}>
                  <div className={`text-5xl transition-transform duration-500 ${isLiveActive ? 'scale-125' : ''}`}>🎙️</div>
                </div>
                <div className="space-y-2">
                  <h2 className="text-xl font-black text-slate-800 tracking-tight">{isLiveActive ? 'البروفيسور عمر يستمع إليك...' : 'بدء محادثة صوتية فورية'}</h2>
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">ميزة التواصل المباشر (Native Audio)</p>
                </div>
                <button 
                  onClick={startLiveMode} 
                  disabled={isLoading} 
                  className={`px-12 py-5 rounded-[2rem] font-black shadow-2xl transition-all text-xs tracking-widest active:scale-95 ${isLiveActive ? 'bg-rose-500 text-white shadow-rose-100' : 'bg-indigo-700 text-white shadow-indigo-100 hover:bg-indigo-800'}`}
                >
                  {isLoading ? 'جاري التحميل...' : isLiveActive ? 'إنهاء الجلسة الأكاديمية ⏹️' : 'بدء الجلسة الحية 🚀'}
                </button>
              </div>
            ) : (
              <div className="animate-in fade-in duration-500">
                {messages.map((msg) => <ChatMessage key={msg.id} message={msg} onSpeak={handleSpeak} />)}
                {isLoading && (
                  <div className="flex justify-start mb-6 animate-pulse">
                    <div className="bg-slate-50 px-4 py-2 rounded-2xl text-[10px] text-slate-400 font-bold">البروفيسور يكتب...</div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {mode !== AppMode.CURRICULUM_SOLVER && mode !== AppMode.LIVE && (
          <div className="fixed bottom-0 left-0 right-0 p-4 md:p-8 bg-gradient-to-t from-white via-white/95 to-transparent z-40">
            <div className="max-w-2xl mx-auto flex items-center gap-3 bg-slate-900 p-2 rounded-[2rem] shadow-2xl border border-white/5 transition-all focus-within:ring-4 focus-within:ring-indigo-500/10">
              <button onClick={startVoiceSearch} className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all active:scale-90 ${isListening ? 'bg-rose-500 animate-pulse text-white shadow-lg shadow-rose-200' : 'bg-slate-800 text-slate-400 hover:text-white'}`}>
                {isListening ? '⏹️' : '🎙️'}
              </button>
              <textarea 
                value={input} 
                onChange={(e) => setInput(e.target.value)} 
                placeholder={isListening ? "استمع إليك الآن..." : "اسأل البروفيسور عمر..."} 
                className="flex-1 bg-transparent text-white p-3 text-[13px] resize-none outline-none h-12 leading-relaxed placeholder:text-slate-500 font-medium" 
                rows={1} 
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }} 
              />
              <button 
                onClick={handleSend} 
                disabled={isLoading || !input.trim()} 
                className="w-12 h-12 bg-indigo-600 text-white rounded-2xl flex items-center justify-center hover:bg-indigo-500 transition-all active:scale-90 disabled:opacity-20 shadow-lg shadow-indigo-200"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 transform rotate-180" fill="currentColor" viewBox="0 0 20 20"><path d="M10.894 2.553a1 1 0 00-1.788 0l-7 14a1 1 0 001.169 1.409l5-1.429A1 1 0 009 15.571V11a1 1 0 112 0v4.571a1 1 0 00.725.962l5 1.428a1 1 0 001.17-1.408l-7-14z" /></svg>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;
