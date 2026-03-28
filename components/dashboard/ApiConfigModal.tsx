
import React, { useState, useEffect, useRef } from 'react';
import { Modal } from './BaseUI';
import { LlmProvider, ApiPreset } from '../../types';
import { GROQ_MODELS, GEMINI_MODELS } from '../../constants';
import { Zap, Box, Key, Cpu, Sliders, Save, Plus, ChevronDown, Check, Trash2, Code, Server, Lock, Power } from 'lucide-react';
import { configureGlobalApi } from '../../services/geminiService';

interface ApiConfigModalProps {
    onClose: () => void;
}

export const ApiConfigModal: React.FC<ApiConfigModalProps> = ({ onClose }) => {
    // --- STATE ---
    const [provider, setProvider] = useState<LlmProvider>('GEMINI');
    const [presets, setPresets] = useState<ApiPreset[]>(() => {
        const saved = localStorage.getItem('focus_api_presets');
        return saved ? JSON.parse(saved) : [];
    });
    
    // Active Preset ID
    const [activePresetId, setActivePresetId] = useState<string | null>(() => {
        return localStorage.getItem('focus_active_preset_id');
    });
    
    // Form State
    const [name, setName] = useState('');
    const [apiKey, setApiKey] = useState('');
    const [model, setModel] = useState('');
    const [baseUrl, setBaseUrl] = useState('https://api.groq.com/openai/v1');
    const [temperature, setTemperature] = useState(0.7);
    const [maxTokens, setMaxTokens] = useState(2048);
    const [topP, setTopP] = useState(0.9);

    const [isPresetDropdownOpen, setIsPresetDropdownOpen] = useState(false);
    const [showAdvanced, setShowAdvanced] = useState(false);

    // Save Presets to LocalStorage
    useEffect(() => {
        localStorage.setItem('focus_api_presets', JSON.stringify(presets));
    }, [presets]);

    // Handle Provider Change
    const handleProviderChange = (p: LlmProvider) => {
        setProvider(p);
        if (p === 'GROQ') {
            setBaseUrl('https://api.groq.com/openai/v1');
        } else {
            setBaseUrl('');
        }
    };

    // Load Preset into Form
    const loadPreset = (preset: ApiPreset) => {
        setName(preset.name);
        setProvider(preset.provider);
        setApiKey(preset.apiKey);
        setModel(preset.model);
        if (preset.baseUrl) setBaseUrl(preset.baseUrl);
        if (preset.temperature) setTemperature(preset.temperature);
        if (preset.maxTokens) setMaxTokens(preset.maxTokens);
        if (preset.topP) setTopP(preset.topP);
        setIsPresetDropdownOpen(false);
    };

    // Save Preset
    const savePreset = () => {
        if (!name.trim()) return;
        
        const newPreset: ApiPreset = {
            id: Date.now().toString(),
            name,
            provider,
            apiKey,
            model,
            baseUrl: provider === 'GROQ' ? baseUrl : undefined,
            temperature,
            maxTokens,
            topP
        };

        // Check if name exists, if so update
        const existingIndex = presets.findIndex(p => p.name === name && p.provider === provider);
        
        if (existingIndex >= 0) {
            const updated = [...presets];
            updated[existingIndex] = newPreset;
            setPresets(updated);
        } else {
            setPresets([...presets, newPreset]);
        }
    };

    const deletePreset = (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        setPresets(presets.filter(p => p.id !== id));
        if (activePresetId === id) {
            setActivePresetId(null);
            localStorage.removeItem('focus_active_preset_id');
            configureGlobalApi(null); // Reset to default
        }
    };

    // ACTIVATE PRESET LOGIC
    const activatePreset = (preset: ApiPreset) => {
        setActivePresetId(preset.id);
        localStorage.setItem('focus_active_preset_id', preset.id);
        configureGlobalApi(preset);
    };

    const deactivatePreset = () => {
        setActivePresetId(null);
        localStorage.removeItem('focus_active_preset_id');
        configureGlobalApi(null); // Back to env default
    };

    // Filter presets by active provider for the dropdown
    const availablePresets = presets.filter(p => p.provider === provider);
    const availableModels = provider === 'GROQ' ? GROQ_MODELS : GEMINI_MODELS;

    return (
        <Modal title="Neural Interface Config" onClose={onClose}>
            <div className="space-y-6">
                
                {/* Active Status Banner */}
                <div className="bg-black/20 p-3 rounded-xl border border-white/10 flex items-center justify-between">
                    <div>
                        <p className="text-[10px] font-bold text-secondary uppercase tracking-widest">Active Link</p>
                        {activePresetId ? (
                            <p className="text-sm font-bold text-green-400 flex items-center gap-1.5">
                                <Zap size={14} fill="currentColor" />
                                {presets.find(p => p.id === activePresetId)?.name || 'Unknown Preset'}
                            </p>
                        ) : (
                            <p className="text-sm font-bold text-blue-400 flex items-center gap-1.5">
                                <Box size={14} />
                                Default (Env)
                            </p>
                        )}
                    </div>
                    {activePresetId && (
                        <button onClick={deactivatePreset} className="text-xs bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg text-white transition-colors">
                            Reset
                        </button>
                    )}
                </div>

                {/* Provider Tabs */}
                <div className="bg-highlight p-1 rounded-xl flex gap-1 border border-border">
                    <button 
                        onClick={() => handleProviderChange('GEMINI')}
                        className={`flex-1 py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all font-serif uppercase tracking-wide ${provider === 'GEMINI' ? 'bg-blue-500 text-white shadow-md' : 'text-secondary hover:text-main'}`}
                    >
                        <Box size={14} /> Gemini
                    </button>
                    <button 
                        onClick={() => handleProviderChange('GROQ')}
                        className={`flex-1 py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all font-serif uppercase tracking-wide ${provider === 'GROQ' ? 'bg-orange-600 text-white shadow-md' : 'text-secondary hover:text-main'}`}
                    >
                        <Zap size={14} /> Groq
                    </button>
                </div>

                {/* API Key Input */}
                <div className="space-y-2">
                    <label className="text-[10px] font-bold text-secondary uppercase tracking-wider flex items-center gap-1.5">
                        <Key size={12} /> API Key
                    </label>
                    <div className="bg-highlight rounded-xl border border-border px-3 py-3 flex items-center transition-colors focus-within:border-main/50">
                        <input 
                            type="password" 
                            placeholder={`Enter ${provider === 'GEMINI' ? 'Google AI' : 'Groq'} Key`}
                            value={apiKey}
                            onChange={(e) => setApiKey(e.target.value)}
                            className="bg-transparent border-none outline-none text-main text-sm w-full font-mono placeholder-secondary/50"
                        />
                    </div>
                    <p className="text-[9px] text-secondary opacity-70 flex items-center gap-1">
                        <Lock size={8} />
                        Keys stored locally in browser.
                    </p>
                </div>

                {/* Model Selection */}
                <div className="space-y-2">
                    <label className="text-[10px] font-bold text-secondary uppercase tracking-wider flex items-center gap-1.5">
                        <Cpu size={12} /> Model Name
                    </label>
                    
                    <div className="relative">
                        <div className="bg-highlight rounded-xl border border-border px-3 py-3 flex items-center transition-colors focus-within:border-main/50">
                            <input 
                                type="text" 
                                placeholder="Select or type model ID..."
                                value={model}
                                onChange={(e) => setModel(e.target.value)}
                                className="bg-transparent border-none outline-none text-main text-sm w-full font-mono placeholder-secondary/50"
                                list="model-suggestions"
                            />
                            <ChevronDown size={14} className="text-secondary pointer-events-none" />
                        </div>
                        <datalist id="model-suggestions">
                            {availableModels.map(m => (
                                <option key={m.id} value={m.id}>{m.name}</option>
                            ))}
                        </datalist>
                    </div>
                </div>

                {/* Base URL (Visible for Groq/Custom) */}
                {provider === 'GROQ' && (
                    <div className="space-y-2 animate-fade-in">
                        <label className="text-[10px] font-bold text-secondary uppercase tracking-wider flex items-center gap-1.5">
                            <Server size={12} /> Base URL
                        </label>
                        <div className="bg-highlight rounded-xl border border-border px-3 py-3">
                            <input 
                                type="text" 
                                value={baseUrl}
                                onChange={(e) => setBaseUrl(e.target.value)}
                                className="bg-transparent border-none outline-none text-main text-xs w-full font-mono text-secondary"
                            />
                        </div>
                    </div>
                )}

                {/* Advanced Settings Toggle */}
                <div className="pt-2">
                    <button 
                        onClick={() => setShowAdvanced(!showAdvanced)}
                        className="flex items-center gap-2 text-[10px] font-bold text-secondary uppercase tracking-widest hover:text-main transition-colors"
                    >
                        <Sliders size={12} /> Advanced Params {showAdvanced ? <ChevronDown size={10} className="rotate-180"/> : <ChevronDown size={10} />}
                    </button>
                    
                    {showAdvanced && (
                        <div className="mt-4 grid grid-cols-2 gap-4 bg-highlight/30 p-4 rounded-xl border border-border animate-slide-up">
                            <div className="space-y-2">
                                <label className="text-[9px] uppercase font-bold text-secondary block">Temperature ({temperature})</label>
                                <input 
                                    type="range" min="0" max="2" step="0.1" 
                                    value={temperature} onChange={(e) => setTemperature(parseFloat(e.target.value))}
                                    className="w-full h-1 bg-black/20 dark:bg-white/20 rounded-lg appearance-none cursor-pointer accent-main"
                                />
                            </div>
                            <div className="space-y-2">
                                <label className="text-[9px] uppercase font-bold text-secondary block">Top P ({topP})</label>
                                <input 
                                    type="range" min="0" max="1" step="0.05" 
                                    value={topP} onChange={(e) => setTopP(parseFloat(e.target.value))}
                                    className="w-full h-1 bg-black/20 dark:bg-white/20 rounded-lg appearance-none cursor-pointer accent-main"
                                />
                            </div>
                            <div className="col-span-2 space-y-1">
                                <label className="text-[9px] uppercase font-bold text-secondary block">Max Tokens</label>
                                <input 
                                    type="number" 
                                    value={maxTokens} 
                                    onChange={(e) => setMaxTokens(parseInt(e.target.value))}
                                    className="w-full bg-surface border border-border rounded-lg px-3 py-2 text-xs font-mono text-main outline-none focus:border-main/50"
                                />
                            </div>
                        </div>
                    )}
                </div>

                {/* Preset Save Area */}
                <div className="pt-4 border-t border-border">
                    <div className="relative">
                        <label className="text-[9px] font-bold text-secondary uppercase tracking-wider mb-2 block">Save Configuration</label>
                        <div className="flex gap-2">
                            <div className="relative flex-1">
                                <input 
                                    type="text" 
                                    placeholder="Preset Name (e.g. 'My Groq Setup')"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    onFocus={() => setIsPresetDropdownOpen(true)}
                                    onBlur={() => setTimeout(() => setIsPresetDropdownOpen(false), 200)}
                                    className="w-full bg-surface border border-border rounded-xl px-4 py-3 text-main text-sm focus:outline-none focus:border-main/50 font-bold placeholder-secondary/40 shadow-sm"
                                />
                                
                                {/* Presets Dropdown */}
                                {isPresetDropdownOpen && availablePresets.length > 0 && (
                                    <div className="absolute bottom-full left-0 right-0 mb-2 bg-surface border border-border rounded-xl shadow-xl max-h-48 overflow-y-auto z-50 animate-slide-up">
                                        <div className="p-2 space-y-1">
                                            <p className="text-[9px] uppercase text-secondary font-bold px-2 py-1 sticky top-0 bg-surface z-10">Saved Presets ({provider})</p>
                                            {availablePresets.map(preset => {
                                                const isActive = activePresetId === preset.id;
                                                return (
                                                    <div 
                                                        key={preset.id} 
                                                        onClick={() => loadPreset(preset)}
                                                        className={`flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer group transition-colors ${isActive ? 'bg-green-500/10 border border-green-500/20' : 'hover:bg-highlight'}`}
                                                    >
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${isActive ? 'bg-green-500 animate-pulse' : (preset.provider === 'GEMINI' ? 'bg-blue-500' : 'bg-orange-500')}`}></div>
                                                            <div className="flex flex-col min-w-0">
                                                                <span className={`text-xs font-bold truncate ${isActive ? 'text-green-500' : ''}`}>{preset.name}</span>
                                                                <span className="text-[9px] font-mono text-secondary opacity-70 truncate">{preset.model}</span>
                                                            </div>
                                                        </div>
                                                        <div className="flex gap-1">
                                                            <button 
                                                                onClick={(e) => { e.stopPropagation(); activatePreset(preset); }}
                                                                title="Activate"
                                                                className={`p-1.5 rounded-md transition-colors ${isActive ? 'text-green-500 bg-green-500/10' : 'text-secondary hover:text-green-500 hover:bg-green-500/10'}`}
                                                            >
                                                                <Power size={12} />
                                                            </button>
                                                            <button 
                                                                onClick={(e) => deletePreset(e, preset.id)}
                                                                className="text-secondary hover:text-red-500 p-1.5 rounded-md hover:bg-red-500/10 transition-colors"
                                                            >
                                                                <Trash2 size={12} />
                                                            </button>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </div>
                            
                            <button 
                                onClick={savePreset}
                                disabled={!name.trim()}
                                className="w-12 bg-main text-surface rounded-xl flex items-center justify-center hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed shadow-md"
                            >
                                <Plus size={20} strokeWidth={3} />
                            </button>
                        </div>
                    </div>
                </div>

            </div>
        </Modal>
    );
};
