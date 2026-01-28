
import React from 'react';
import { AppMode } from '../types';

interface SidebarProps {
  currentMode: AppMode;
  setMode: (mode: AppMode) => void;
}

const Sidebar: React.FC<SidebarProps> = ({ currentMode, setMode }) => {
  const modes = [
    { id: AppMode.CHAT, label: 'محادثة البروفيسور', icon: '💬', desc: 'دردشة أكاديمية ذكية' },
    { id: AppMode.LIVE, label: 'محادثة حية', icon: '🎙️', desc: 'تحدث مع عمر مباشرة' },
    { id: AppMode.CURRICULUM_SOLVER, label: 'محلل المناهج', icon: '🎓', desc: 'حل وتدقيق حرفي' },
    { id: AppMode.LIBRARY, label: 'مكتبة البروفيسور', icon: '📚', desc: 'كتبك ومناهجك المحفوظة' },
    { id: AppMode.IMAGE, label: 'توليد الصور', icon: '🎨', desc: 'تحويل الخيال لواقع' }
  ];

  return (
    <div className="w-full md:w-72 bg-white border-l border-slate-100 h-full flex flex-col transition-all duration-300">
      <div className="p-8 border-b border-slate-50 flex items-center gap-4">
        <div className="w-12 h-12 bg-indigo-700 rounded-2xl flex items-center justify-center text-white text-2xl font-black shadow-xl shadow-indigo-100">O</div>
        <div>
          <h1 className="font-black text-slate-800 text-lg leading-none mb-1">Professor: omer</h1>
          <p className="text-[9px] text-indigo-600 font-black tracking-widest uppercase">Academic Expert</p>
        </div>
      </div>

      <nav className="flex-1 p-5 space-y-3 overflow-y-auto">
        {modes.map((mode) => (
          <button
            key={mode.id}
            onClick={() => setMode(mode.id)}
            className={`w-full flex items-center gap-4 p-4 rounded-[1.5rem] transition-all duration-300 text-right group ${
              currentMode === mode.id
                ? 'bg-indigo-50 text-indigo-700 shadow-sm border border-indigo-100'
                : 'text-slate-500 hover:bg-slate-50'
            }`}
          >
            <span className={`text-2xl transition-transform duration-300 group-hover:scale-110 ${currentMode === mode.id ? 'scale-110' : ''}`}>{mode.icon}</span>
            <div className="flex-1">
              <div className="font-black text-xs uppercase tracking-tight">{mode.label}</div>
              <div className="text-[10px] opacity-60 font-medium">{mode.desc}</div>
            </div>
          </button>
        ))}
      </nav>

      <div className="p-6 mt-auto">
        <div className="bg-gradient-to-br from-indigo-900 to-slate-900 p-5 rounded-3xl text-white shadow-2xl relative overflow-hidden">
          <div className="absolute -bottom-4 -left-4 w-16 h-16 bg-white/5 rounded-full"></div>
          <p className="text-[9px] font-black opacity-60 mb-1 uppercase tracking-widest">النظام الأكاديمي</p>
          <p className="text-xs font-black">V 2.5 Pro Edition 🧠</p>
          <div className="mt-4 flex items-center gap-2">
            <div className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse"></div>
            <span className="text-[8px] font-bold text-emerald-400">بروتوكول التدقيق فعال</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Sidebar;
