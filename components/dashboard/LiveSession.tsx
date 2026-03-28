
import React from 'react';
import { Mic, MicOff, X, Zap } from 'lucide-react';

interface LiveSessionProps {
    onClose: () => void;
    volume: number;
    isMuted: boolean;
    toggleMute: () => void;
    status: 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'ERROR';
}

export const LiveSessionOverlay: React.FC<LiveSessionProps> = ({ 
    onClose, volume, isMuted, toggleMute, status
}) => {
    return (
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/90 backdrop-blur-xl animate-fade-in">
            
            {/* Close Button */}
            <button onClick={onClose} className="absolute top-6 right-6 p-4 rounded-full bg-white/10 hover:bg-white/20 text-white transition-all">
                <X size={24} />
            </button>

            {/* Status & Visuals */}
            <div className="flex flex-col items-center gap-8">
                {status === 'CONNECTING' && (
                    <div className="animate-pulse text-blue-400 font-mono text-sm tracking-widest">ESTABLISHING LINK...</div>
                )}
                
                {status === 'ERROR' && (
                    <div className="text-red-500 font-mono font-bold">CONNECTION FAILED</div>
                )}

                {status === 'CONNECTED' && (
                    <div className="relative">
                        {/* Gemini Glow Visualizer */}
                        <div 
                            className="w-48 h-48 rounded-full blur-3xl transition-all duration-75"
                            style={{
                                background: 'conic-gradient(from 0deg, #3b82f6, #a855f7, #ef4444, #3b82f6)',
                                transform: `scale(${1 + volume / 40})`,
                                opacity: 0.6 + volume / 100
                            }}
                        ></div>
                        <div className="absolute inset-0 flex items-center justify-center">
                            <div className="w-32 h-32 bg-black rounded-full flex items-center justify-center border border-white/10 shadow-2xl">
                                <Zap className={`text-white fill-white ${volume > 5 ? 'animate-pulse' : ''}`} size={48} />
                            </div>
                        </div>
                    </div>
                )}
                
                <h2 className="text-3xl font-bold text-white tracking-tighter font-serif">Hunter OS Live</h2>
                
                {/* Controls */}
                <div className="flex gap-6 mt-8">
                     <button 
                        onClick={toggleMute}
                        className={`p-6 rounded-full transition-all duration-300 transform hover:scale-110 ${isMuted ? 'bg-red-600 text-white shadow-lg shadow-red-600/30' : 'bg-white text-black'}`}
                     >
                        {isMuted ? <MicOff size={32} /> : <Mic size={32} />}
                     </button>
                </div>
                
                <p className="text-white/50 text-xs font-mono mt-4 tracking-widest uppercase">
                    {isMuted ? "Audio Input Disabled" : "Listening..."}
                </p>
            </div>
        </div>
    );
};
