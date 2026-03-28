
import React, { useRef } from 'react';
import { Terminal, Send, Sparkles, Leaf, Lightbulb, Zap, Mic, Brain } from 'lucide-react';

export type TerminalMode = 'CLI' | 'GARDENER' | 'COLLECTOR' | 'COACH';

interface AiTerminalProps {
    isShopOpen: boolean;
    aiInput: string;
    setAiInput: (val: string) => void;
    handleAiSubmit: () => void;
    isProcessingAi: boolean;
    mode: TerminalMode;
    setMode: (mode: TerminalMode) => void;
    className?: string;
    lockedMode?: boolean;
    variant?: 'default' | 'paper';
    onSwipeUp?: () => void;
    onSwipeDown?: () => void;
    
    isLiveActive?: boolean;
    onToggleLive?: () => void;
}

export const AiTerminal: React.FC<AiTerminalProps> = ({ 
    isShopOpen, 
    aiInput, 
    setAiInput, 
    handleAiSubmit, 
    isProcessingAi, 
    mode,
    setMode,
    className = '',
    lockedMode = false,
    variant = 'default',
    onSwipeUp,
    onSwipeDown,
    isLiveActive,
    onToggleLive
}) => {
    const touchStartY = useRef<number | null>(null);
    const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    if (isShopOpen && !className) return null;

    const toggleMode = () => {
        // --- MODE SEQUENCE LOGIC ---
        const isPaperLive = variant === 'paper' && isLiveActive;

        // If locked and NOT in the special Paper+Live state, do nothing.
        if (lockedMode && !isPaperLive) return;
        
        let sequence: TerminalMode[] = [];

        if (variant === 'paper') {
            if (isLiveActive) {
                // Paper + Live: Toggle strictly between COLLECTOR and COACH
                sequence = ['COLLECTOR', 'COACH'];
            } else {
                // Paper Normal: Locked to COLLECTOR
                sequence = ['COLLECTOR'];
            }
        } else {
            // Default Dashboard Logic
            if (isLiveActive) sequence = ['CLI', 'GARDENER', 'COLLECTOR', 'COACH'];
            else sequence = ['CLI', 'GARDENER', 'COLLECTOR'];
        }

        // Safety: If current mode isn't in sequence (e.g. switching context), reset to first
        if (!sequence.includes(mode)) {
            setMode(sequence[0]);
            return;
        }

        const currentIndex = sequence.indexOf(mode);
        const nextIndex = (currentIndex + 1) % sequence.length;
        setMode(sequence[nextIndex]);
    };

    const getModeStyles = () => {
        // --- PAPER VARIANT (Dossier) ---
        if (variant === 'paper') {
            // LIVE MODE OVERRIDES FOR PAPER
            if (isLiveActive) {
                switch (mode) {
                    case 'COACH': return { 
                        icon: Brain, 
                        color: 'text-gray-700', // Dark Grey Icon
                        placeholder: 'Live Coaching...',
                        placeholderColor: 'placeholder-gray-600/50',
                        inputText: 'text-gray-900',
                        glowColor: 'rgba(80, 80, 80, 0.9)', // Strong Dark Grey Glow
                        borderColor: 'from-gray-700 via-gray-500 to-gray-700' // Dark Gradient Border
                    };
                    // Default to Collector for Paper Live
                    default: return { 
                        icon: Lightbulb, 
                        color: 'text-gray-400', // Light Grey Icon
                        placeholder: 'Dossier Analysis...',
                        placeholderColor: 'placeholder-gray-400/50',
                        inputText: 'text-gray-600',
                        glowColor: 'rgba(255, 255, 255, 0.6)', // Bright White/Silver Glow
                        borderColor: 'from-gray-300 via-white to-gray-300' // Light Gradient Border
                    };
                }
            }

            // NORMAL PAPER MODE (No Live)
            return {
                icon: Lightbulb, 
                color: 'text-[#4a4a4a]', 
                placeholder: 'Notiz oder leer für Auto-Sort...',
                placeholderColor: 'placeholder-[#4a4a4a]/50',
                inputText: 'text-[#2c2c2c]',
                borderStyle: { border: '1px solid #b0a896', backgroundColor: '#e8e2d2' },
                containerShadow: 'none'
            };
        }

        // --- STANDARD DASHBOARD LIVE MODE ---
        if (isLiveActive) {
            switch (mode) {
                case 'GARDENER': return { 
                    icon: Leaf, 
                    color: 'text-green-400', 
                    placeholder: 'Maintenance Mode...',
                    placeholderColor: 'placeholder-green-200/30',
                    inputText: 'text-green-100',
                    glowColor: 'rgba(74, 222, 128, 0.6)'
                };
                case 'COLLECTOR': return { 
                    icon: Lightbulb, 
                    color: 'text-yellow-400', 
                    placeholder: 'Analysis Mode...',
                    placeholderColor: 'placeholder-yellow-200/30',
                    inputText: 'text-yellow-100',
                    glowColor: 'rgba(250, 204, 21, 0.6)'
                };
                case 'COACH': return { 
                    icon: Brain, 
                    color: 'text-gray-300',
                    placeholder: 'Live Coaching...',
                    placeholderColor: 'placeholder-gray-400/30',
                    inputText: 'text-gray-100',
                    glowColor: 'rgba(255, 255, 255, 0.5)'
                };
                default: return { // CLI
                    icon: Terminal, 
                    color: 'text-blue-400', 
                    placeholder: 'Command Line Interface...',
                    placeholderColor: 'placeholder-blue-200/30',
                    inputText: 'text-blue-50',
                    glowColor: 'rgba(96, 165, 250, 0.6)'
                };
            }
        }

        // --- STANDARD DASHBOARD NORMAL MODE ---
        switch (mode) {
            case 'GARDENER': return { 
                icon: Leaf, 
                color: 'text-green-400', 
                placeholder: 'Aufräumen & Sortieren...',
                placeholderColor: 'placeholder-green-200/30',
                inputText: 'text-green-100',
                borderStyle: { 
                    border: '1px solid #1a3c2a', 
                    boxShadow: '0 0 10px rgba(26, 60, 42, 0.6)' 
                }
            };
            case 'COLLECTOR': return { 
                icon: Lightbulb, 
                color: 'text-yellow-400', 
                placeholder: 'Infos sammeln & Akte...',
                placeholderColor: 'placeholder-yellow-200/30',
                inputText: 'text-yellow-100',
                borderStyle: { 
                    border: '1px solid #4d4218', 
                    boxShadow: '0 0 10px rgba(77, 66, 24, 0.6)' 
                }
            };
            case 'COACH': return { 
                icon: Brain, 
                color: 'text-gray-300', 
                placeholder: 'Coaching...',
                placeholderColor: 'placeholder-gray-400/30',
                inputText: 'text-gray-100',
                borderStyle: { border: '1px solid #374151', boxShadow: 'none' }
            };
            default: return { // CLI
                icon: Terminal, 
                color: 'text-blue-400', 
                placeholder: 'Thinking & Planning...',
                placeholderColor: 'placeholder-blue-200/30',
                inputText: 'text-blue-50',
                borderStyle: { 
                    border: '1px solid #1a263c', 
                    boxShadow: '0 0 10px rgba(26, 38, 60, 0.6)' 
                }
            };
        }
    };

    const style = getModeStyles();
    const Icon = style.icon;
    const canSendEmpty = mode === 'GARDENER' || (mode === 'COLLECTOR' && variant === 'paper') || isLiveActive;
    const isSendDisabled = isProcessingAi || (!canSendEmpty && !aiInput.trim());

    // wrapper classes
    const wrapperBaseClass = variant === 'paper' 
        ? `pointer-events-none z-50 ${className}` 
        : `fixed bottom-0 left-0 right-0 p-4 z-40 bg-gradient-to-t from-background via-background/90 to-transparent pb-6 pt-8 pointer-events-none ${className}`;

    // Helper: Determine the background class for the border
    // Standard Live = Rainbow. Paper Live = Monochrome Gradient. Normal = None.
    const isPaperLive = variant === 'paper' && isLiveActive;
    let containerClass = `relative rounded-full transition-all duration-500 `;
    
    if (isPaperLive) {
        // Monochrome Gradient for Paper Live
        containerClass += `p-[2px] bg-gradient-to-r ${style.borderColor || 'from-gray-400 via-gray-100 to-gray-400'} animate-liquid bg-[length:200%_200%]`;
    } else if (isLiveActive) {
        // Rainbow Gradient for Standard Live
        containerClass += 'p-[2px] bg-gradient-to-r from-[#1e3a8a] via-[#7e22ce] to-[#0d9488] animate-liquid bg-[length:200%_200%]';
    }

    // --- GESTURES ---
    const onTouchStart = (e: React.TouchEvent) => {
        touchStartY.current = e.touches[0].clientY;
    };

    const onTouchEnd = (e: React.TouchEvent) => {
        if (touchStartY.current === null) return;
        const endY = e.changedTouches[0].clientY;
        const diff = touchStartY.current - endY;
        if (diff > 40 && onSwipeUp) onSwipeUp(); 
        else if (diff < -40 && onSwipeDown) onSwipeDown();
        touchStartY.current = null;
    };

    const handlePressStart = () => {
        if (!aiInput.trim()) {
            pressTimer.current = setTimeout(() => {
                if (navigator.vibrate) navigator.vibrate(100);
                if (onToggleLive) onToggleLive();
            }, 600);
        }
    };

    const handlePressEnd = () => {
        if (pressTimer.current) clearTimeout(pressTimer.current);
    };

    const handleButtonClick = () => {
        if (isLiveActive && onToggleLive) {
            onToggleLive();
        } else {
            handleAiSubmit();
        }
    };

    // --- RENDER ---
    return (
        <div className={wrapperBaseClass}>
            <div 
                className={`relative w-full max-w-xl mx-auto pointer-events-auto transition-all duration-300`}
                onTouchStart={onTouchStart}
                onTouchEnd={onTouchEnd}
            >
                {/* OUTER CONTAINER (Border & Glow) */}
                <div 
                    className={containerClass}
                    style={isLiveActive 
                        ? { boxShadow: `0 0 25px ${style.glowColor}` } 
                        : style.borderStyle
                    }
                >
                    
                    {/* Inner Container */}
                    <div className={`relative rounded-full flex items-center p-1 h-14 ${
                        variant === 'default' 
                        ? 'bg-[#0f0f0f]/95 backdrop-blur-xl' // Dark inner for terminal
                        : 'bg-[#e8e2d2]' // Paper inner
                    }`}>
                        
                        {/* LEFT BUTTON: Mode Toggle */}
                        <button 
                            onClick={toggleMode}
                            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ml-1 transition-colors group ${
                                variant === 'paper' 
                                ? 'bg-[#d6cfbd] hover:bg-[#c4bdae] cursor-pointer' 
                                : 'bg-white/5 hover:bg-white/10 cursor-pointer'
                            } ${(lockedMode && !isPaperLive) ? 'cursor-default opacity-80' : ''}`}
                            disabled={lockedMode && !isPaperLive}
                        >
                            <Icon size={18} className={`${style.color} ${isProcessingAi ? 'animate-pulse' : ''} transition-all duration-300 group-hover:scale-110`} />
                        </button>

                        <div className="flex-1 relative h-full flex items-center px-4 overflow-hidden">
                            <input 
                                type="text" 
                                value={aiInput}
                                onChange={(e) => setAiInput(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && !isSendDisabled && handleAiSubmit()}
                                placeholder={style.placeholder}
                                className={`w-full bg-transparent border-none focus:outline-none text-sm font-mono h-full ${style.inputText} ${style.placeholderColor}`}
                                disabled={isProcessingAi || isLiveActive}
                            />
                        </div>

                        {/* RIGHT BUTTON: Send / Mic */}
                        <button 
                            onClick={handleButtonClick}
                            onPointerDown={handlePressStart}
                            onPointerUp={handlePressEnd}
                            onPointerLeave={handlePressEnd}
                            disabled={(isSendDisabled && !isLiveActive && !onToggleLive)} 
                            className={`w-10 h-10 rounded-full flex items-center justify-center transition-all shrink-0 bg-[#F9F5EB] border border-[#e5e7eb] shadow-sm hover:scale-105 active:scale-95 mr-1 ${isSendDisabled && !isLiveActive ? 'opacity-50 cursor-not-allowed' : ''}`}
                            title={!aiInput.trim() ? "Hold for Live Mode" : "Send Command"}
                        >
                            {isProcessingAi ? (
                                <Sparkles size={18} className="animate-spin text-[#3E91FF]" />
                            ) : isLiveActive ? (
                                <Mic size={20} className="animate-pulse text-red-500 fill-red-500/20" />
                            ) : (
                                <Send size={18} className="text-[#2D2A26]" />
                            )}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};
