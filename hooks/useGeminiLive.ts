
import { useState, useRef, useEffect, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { UserProfile, Quest, PlayerClass, Rank, Difficulty } from '../types';
import { tools } from '../services/geminiService';
import { TerminalMode } from '../components/dashboard/AiTerminal';
import { getExpForLevel, calculateItemCost } from '../gameUtils';

// Helpers for Audio
const encode = (bytes: Uint8Array) => {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
};

const decode = (base64: string) => {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
};

async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

// Date Parsing Helper
const parseAiDate = (dateStr: string): number | undefined => {
    if (!dateStr) return undefined;
    const ts = Date.parse(dateStr);
    if (!isNaN(ts)) return ts;
    return undefined;
};

interface UseGeminiLiveProps {
    profile: UserProfile;
    quests: Quest[];
    classes: PlayerClass[];
    mode: TerminalMode;
    
    // Actions
    onUpdateProfile: (updates: Partial<UserProfile>) => void;
    onAddQuest: (quest: Quest) => void;
    onUpdateQuest: (id: string, updates: Partial<Quest>) => void;
    onDeleteQuest: (id: string) => void;
    onAddClass: (cls: PlayerClass) => void;
    onAddSubClass: (classId: string, title: string) => void;
    onDeleteClass: (classId: string) => void;
    onDeleteSubClass: (classId: string, subClassId: string) => void;
    onAddShopItem: (item: any) => void;
}

export const useGeminiLive = ({ 
    profile, quests, classes, mode,
    onUpdateProfile, onAddQuest, onUpdateQuest, onDeleteQuest,
    onAddClass, onAddSubClass, onDeleteClass, onDeleteSubClass, onAddShopItem
}: UseGeminiLiveProps) => {
    
    const [isActive, setIsActive] = useState(false);
    const [isMuted, setIsMuted] = useState(false);
    const [volume, setVolume] = useState(0);
    const [status, setStatus] = useState<'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'ERROR'>('DISCONNECTED');

    const inputAudioContext = useRef<AudioContext | null>(null);
    const outputAudioContext = useRef<AudioContext | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
    const nextStartTime = useRef<number>(0);
    const sources = useRef<Set<AudioBufferSourceNode>>(new Set());
    const sessionRef = useRef<any>(null);

    // Track latest state in refs for callbacks
    const profileRef = useRef(profile);
    const questsRef = useRef(quests);
    const classesRef = useRef(classes);

    useEffect(() => {
        profileRef.current = profile;
        questsRef.current = quests;
        classesRef.current = classes;
    }, [profile, quests, classes]);

    const disconnect = useCallback(() => {
        if (inputAudioContext.current && inputAudioContext.current.state !== 'closed') inputAudioContext.current.close();
        if (outputAudioContext.current && outputAudioContext.current.state !== 'closed') outputAudioContext.current.close();
        if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop());
        sources.current.forEach(s => s.stop());
        sources.current.clear();
        sessionRef.current = null;
        setIsActive(false);
        setStatus('DISCONNECTED');
        setVolume(0);
    }, []);

    const toggleMute = useCallback(() => setIsMuted(prev => !prev), []);

    const connect = useCallback(async () => {
        if (isActive) return;
        setStatus('CONNECTING');

        try {
            inputAudioContext.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
            outputAudioContext.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
            
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            streamRef.current = stream;

            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            
            // Generate Context
            const now = new Date();
            const contextData = {
                profile: { 
                    name: profileRef.current.name, 
                    dossier_index: profileRef.current.dossier?.map(d => d.title) || []
                },
                active_quests: questsRef.current.filter(q => q.status !== 'ARCHIVED').map(q => ({
                    id: q.id, title: q.title, status: q.status
                })),
                classes: classesRef.current.map(c => ({ id: c.id, title: c.title })),
                time: {
                    iso: now.toISOString(),
                    local: now.toLocaleString()
                }
            };

            const systemInstruction = `
            You are 'Hunter OS', the system managing this user's RPG life.
            CURRENT DATE/TIME: ${now.toLocaleString()}
            
            CRITICAL RULES:
            1. DOSSIER: Create diagrams (RADAR_CHART, BAR_CHART) or TABLE if useful.
            2. PLACEHOLDERS: Use {{IMAGE_FRAME: Label | Ratio}} for evidence. Ratios: '16:9', '1:1', '3:4'.
            3. QUESTS: Always provide a short, punchy 'description'.
            
            CURRENT DATA:
            ${JSON.stringify(contextData)}
            `;

            const sessionPromise = ai.live.connect({
                model: 'gemini-2.5-flash-native-audio-preview-12-2025',
                callbacks: {
                    onopen: async () => {
                        setStatus('CONNECTED');
                        setIsActive(true);
                        if (outputAudioContext.current?.state === 'suspended') await outputAudioContext.current.resume();
                        if (inputAudioContext.current?.state === 'suspended') await inputAudioContext.current.resume();

                        if (!inputAudioContext.current) return;
                        const source = inputAudioContext.current.createMediaStreamSource(stream);
                        const processor = inputAudioContext.current.createScriptProcessor(4096, 1, 1);
                        scriptProcessorRef.current = processor;
                        
                        processor.onaudioprocess = (e) => {
                            if (!isActive && status === 'DISCONNECTED') return; 
                            if (isMuted) return;

                            const inputData = e.inputBuffer.getChannelData(0);
                            let sum = 0;
                            for (let i = 0; i < inputData.length; i++) sum += inputData[i] * inputData[i];
                            setVolume(Math.sqrt(sum / inputData.length) * 100);

                            const l = inputData.length;
                            const int16 = new Int16Array(l);
                            for (let i = 0; i < l; i++) {
                                int16[i] = inputData[i] * 32768;
                            }
                            
                            sessionPromise.then(session => {
                                session.sendRealtimeInput({ media: { mimeType: 'audio/pcm;rate=16000', data: encode(new Uint8Array(int16.buffer)) } });
                            });
                        };
                        source.connect(processor);
                        processor.connect(inputAudioContext.current.destination);
                    },
                    onmessage: async (msg: LiveServerMessage) => {
                        const audioData = msg.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
                        if (audioData && outputAudioContext.current) {
                            const ctx = outputAudioContext.current;
                            const audioBuffer = await decodeAudioData(decode(audioData), ctx, 24000, 1);
                            nextStartTime.current = Math.max(nextStartTime.current, ctx.currentTime);
                            const source = ctx.createBufferSource();
                            source.buffer = audioBuffer;
                            source.connect(ctx.destination);
                            source.start(nextStartTime.current);
                            nextStartTime.current += audioBuffer.duration;
                            sources.current.add(source);
                            source.onended = () => sources.current.delete(source);
                        }

                        if (msg.toolCall) {
                            for (const fc of msg.toolCall.functionCalls) {
                                console.log("Live Tool:", fc.name, fc.args);
                                const args = fc.args as any;
                                let resultMsg = "Executed";

                                try {
                                    // --- 1. DOSSIER ---
                                    if (fc.name === 'manage_dossier_entry') {
                                        const currentDossier = [...(profileRef.current.dossier || [])];
                                        const idx = currentDossier.findIndex(d => d.title.toLowerCase() === args.title.toLowerCase());
                                        const entry: any = {
                                            id: idx >= 0 ? currentDossier[idx].id : Date.now().toString(),
                                            title: args.title,
                                            type: args.type || 'TEXT',
                                            content: args.content,
                                            level: args.level,
                                            currentProgress: args.current_progress,
                                            maxProgress: args.max_progress,
                                            // Ensure data is passed correctly for charts/tables
                                            data: args.data, 
                                            tableData: args.table_data // Map to correct field if using new tool def
                                        };
                                        if (idx >= 0) currentDossier[idx] = { ...currentDossier[idx], ...entry };
                                        else currentDossier.push(entry);
                                        onUpdateProfile({ dossier: currentDossier });
                                        resultMsg = `Dossier '${args.title}' updated.`;
                                    }

                                    // --- 2. CREATE QUEST ---
                                    if (fc.name === 'create_quest') {
                                        // PARSE SUBTASKS (String[] -> Object[])
                                        const subtasks = Array.isArray(args.subtasks) 
                                            ? args.subtasks.map((t: string) => ({ id: Math.random().toString(), text: t, done: false })) 
                                            : [];
                                        
                                        // PARSE DATE
                                        const dueDate = parseAiDate(args.due_date);
                                        const timeConfig = dueDate ? { mode: 'DEADLINE', dueDate } : { mode: 'NONE' };

                                        onAddQuest({
                                            id: Date.now().toString(),
                                            title: args.title,
                                            description: args.description || '', // Ensure description is passed
                                            difficulty: args.difficulty || Difficulty.NORMAL,
                                            type: args.quest_type || 'MAIN',
                                            status: args.status || 'NOT_STARTED',
                                            expReward: 50, goldReward: 20, isCompleted: false, failed: false,
                                            subtasks: subtasks,
                                            timeConfig: timeConfig as any,
                                            deadline: dueDate
                                        });
                                        resultMsg = `Quest '${args.title}' created.`;
                                    }

                                    // --- 3. UPDATE QUEST ---
                                    if (fc.name === 'update_quest') {
                                        const target = questsRef.current.find(q => q.id === args.identifier || q.title.toLowerCase().includes(args.identifier.toLowerCase()));
                                        if (target) {
                                            const updates: any = {};
                                            if (args.title) updates.title = args.title;
                                            if (args.description) updates.description = args.description;
                                            if (args.status) updates.status = args.status;
                                            if (args.due_date) {
                                                const d = parseAiDate(args.due_date);
                                                if (d) {
                                                    updates.timeConfig = { mode: 'DEADLINE', dueDate: d };
                                                    updates.deadline = d;
                                                }
                                            }
                                            if (args.subtasks) {
                                                updates.subtasks = args.subtasks.map((t: string) => ({ id: Math.random().toString(), text: t, done: false }));
                                            }
                                            onUpdateQuest(target.id, updates);
                                            resultMsg = "Quest updated.";
                                        } else {
                                            resultMsg = "Quest not found.";
                                        }
                                    }

                                    // --- 4. SUBCLASS ---
                                    if (fc.name === 'create_subclass') {
                                        const pClass = classesRef.current.find(c => c.id === args.parent_class_id || c.title.toLowerCase() === args.parent_class_id.toLowerCase());
                                        if (pClass) {
                                            onAddSubClass(pClass.id, args.title);
                                            resultMsg = `Subclass created for ${pClass.title}`;
                                        }
                                    }

                                    // --- 5. CLASS ---
                                    if (fc.name === 'create_class') {
                                        onAddClass({
                                            id: Date.now().toString(), title: args.title, subtitle: args.subtitle || '',
                                            level: 1, progress: 0, status: 'In progress', totalExp: 0, currentExp: 0, expToNextLevel: 100, subClasses: []
                                        });
                                        resultMsg = "Class created.";
                                    }

                                } catch (err) {
                                    console.error("Live Tool Error", err);
                                    resultMsg = "Error executing tool.";
                                }

                                sessionPromise.then(session => {
                                    session.sendToolResponse({
                                        functionResponses: {
                                            id: fc.id,
                                            name: fc.name,
                                            response: { result: { outcome: resultMsg } } 
                                        }
                                    });
                                });
                            }
                        }
                    },
                    onclose: () => disconnect(),
                    onerror: () => disconnect()
                },
                config: {
                    responseModalities: [Modality.AUDIO],
                    speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: profile.settings?.voice || 'Zephyr' } } },
                    systemInstruction: systemInstruction,
                    tools: [{ functionDeclarations: tools }]
                }
            });
            sessionRef.current = sessionPromise;
        } catch (e) {
            console.error("Connection failed", e);
            setStatus('ERROR');
            setIsActive(false);
        }
    }, [isActive, profile, quests, classes, mode, isMuted]);

    return { isActive, status, volume, isMuted, toggleMute, connect, disconnect };
};
