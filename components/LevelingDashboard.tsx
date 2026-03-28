
import React, { useState, useRef, useEffect } from 'react';
import { UserProfile, PlayerClass, ShopItem, Quest, Difficulty, Rank, AppTheme, AppAssets, QuestStatus, SubClass, DossierEntry } from '../types';
import { getExpForLevel, calculateItemCost } from '../gameUtils';
import { Camera, Image as ImageIcon, Trash2, RotateCcw } from 'lucide-react';
import { QuestDetailView } from './QuestDetail';
import { compressImage, DEFAULT_ASSETS as UTILS_DEFAULT_ASSETS } from '../utils';
import { processSystemCommand } from '../services/geminiService';
import { useGeminiLive } from '../hooks/useGeminiLive';

// Import New Sub-Components
import { Modal, InputField, SelectField } from './SharedUI'; 
import { HunterLicenseEdit } from './dashboard/HunterLicenseEdit';
import { PlayerProfileView } from './dashboard/PlayerProfileView';
import { DashboardHeader } from './dashboard/DashboardHeader';
import { PlayerWidget } from './dashboard/PlayerWidget';
import { ClassesWidget } from './dashboard/ClassesWidget';
import { ActiveQuestsWidget } from './dashboard/ActiveQuestsWidget';
import { BlackMarketView } from './dashboard/BlackMarketView';
import { AiTerminal, TerminalMode } from './dashboard/AiTerminal';
import { SettingsModal } from './dashboard/SettingsModal';
import { LiveSessionOverlay } from './dashboard/LiveSession';

interface LevelingDashboardProps {
  profile: UserProfile;
  classes: PlayerClass[];
  shopItems: ShopItem[];
  quests: Quest[];
  currentTheme: AppTheme;
  setTheme: (theme: AppTheme) => void;
  onUpdateProfile: (updates: Partial<UserProfile>) => void;
  onAddQuest: (quest: Quest) => void;
  onUpdateQuest: (id: string, updates: Partial<Quest>) => void;
  onAddClass: (cls: PlayerClass) => void;
  onUpdateClass: (id: string, updates: Partial<PlayerClass>) => void; // New Prop
  onAddSubClass: (classId: string, title: string) => void;
  onDeleteClass: (classId: string) => void;
  onDeleteSubClass: (classId: string, subClassId: string) => void;
  onAddShopItem: (item: ShopItem) => void;
  onCompleteQuest: (id: string) => void;
  onFailQuest: (id: string) => void;
  onCancelQuest: (id: string) => void;
  onBuyItem: (id: string) => void;
  onDeleteQuest: (id: string) => void;
  onDeleteItem: (id: string) => void;
}

// HELPER: Extract images from Markdown content
const extractImagesMap = (content: string): Record<string, string> => {
    const imageMap: Record<string, string> = {};
    // Match ![Label|Ratio](Base64) OR ![Label](Base64)
    const regex = /!\[(.*?)(?:\|.*?)?\]\((.*?)\)/g;
    let match;
    while ((match = regex.exec(content)) !== null) {
        const label = match[1].trim(); // "Katze" or "Erfassungsfoto"
        const url = match[2];
        if (url && url.length > 100) { // Assume valid image data is long
            imageMap[label] = url;
        }
    }
    return imageMap;
};

export const LevelingDashboard: React.FC<LevelingDashboardProps> = ({ 
    profile, classes, shopItems, quests, currentTheme, setTheme,
    onUpdateProfile, onAddQuest, onUpdateQuest, onAddClass, onUpdateClass, onAddSubClass, onDeleteClass, onDeleteSubClass, onAddShopItem, 
    onCompleteQuest, onFailQuest, onCancelQuest, onBuyItem, onDeleteQuest, onDeleteItem 
}) => {
  
  const containerRef = useRef<HTMLDivElement>(null);
  const [isShopOpen, setIsShopOpen] = useState(false);
  const [layoutShopOpen, setLayoutShopOpen] = useState(false);
  
  // Section Visibility State
  const [sections, setSections] = useState({ classes: false, quests: true });
  
  // Settings & Modal State
  const [showSettings, setShowSettings] = useState(false);
  const [activeModal, setActiveModal] = useState<'NONE' | 'PROFILE_VIEW' | 'PROFILE_EDIT' | 'QUEST_CREATE' | 'QUEST_VIEW' | 'CLASS' | 'SUBCLASS_CREATE' | 'CLASS_MANAGE' | 'ITEM'>('NONE');
  const [selectedQuest, setSelectedQuest] = useState<Quest | null>(null);
  
  // Ai Terminal State
  const [aiInput, setAiInput] = useState('');
  const [isProcessingAi, setIsProcessingAi] = useState(false);
  const [aiMode, setAiMode] = useState<TerminalMode>('CLI');
  
  // UNDO SYSTEM STATE
  const [undoAvailable, setUndoAvailable] = useState(false);
  const previousProfileRef = useRef<UserProfile | null>(null);
  
  // Class Management State
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [newSubClassTitle, setNewSubClassTitle] = useState('');

  // Form State
  const [newQuest, setNewQuest] = useState({ title: '', desc: '', diff: Difficulty.EASY, type: 'DAILY', rewardExp: '50', rewardGold: '20', image: '', penalty: '', relatedClassId: '' });
  const [newClass, setNewClass] = useState({ title: '', subtitle: '', icon: '' });
  const [newItem, setNewItem] = useState({ name: '', cost: '0', type: 'REWARD', rank: Rank.E, singleUse: false, image: '' });
  const [editProfile, setEditProfile] = useState<UserProfile>(profile);

  const classImageInputRef = useRef<HTMLInputElement>(null);
  const editClassImageInputRef = useRef<HTMLInputElement>(null); // New Ref for editing
  const itemImageInputRef = useRef<HTMLInputElement>(null);

  // --- USE GEMINI LIVE HOOK ---
  const { 
      isActive: isLiveActive, 
      connect: connectLive, 
      disconnect: disconnectLive,
      volume,
      isMuted,
      toggleMute,
      status: liveStatus
  } = useGeminiLive({
      profile, quests, classes,
      mode: aiMode, // Pass current mode (CLI, Gardener, Collector)
      onUpdateProfile, onAddQuest, onUpdateQuest, onDeleteQuest,
      onAddClass, onAddSubClass, onDeleteClass, onDeleteSubClass, onAddShopItem
  });

  const toggleLiveSession = () => {
      if (isLiveActive) {
          disconnectLive();
      } else {
          connectLive();
      }
  };

  // Sync editProfile with profile when it changes
  useEffect(() => {
     setEditProfile(profile);
  }, [profile]);

  // ASSETS STATE
  const [assets, setAssets] = useState<AppAssets>(() => {
      const saved = localStorage.getItem('focus_app_assets');
      return saved ? JSON.parse(saved) : UTILS_DEFAULT_ASSETS;
  });

  useEffect(() => {
      try {
        localStorage.setItem('focus_app_assets', JSON.stringify(assets));
      } catch (e) {
        console.error("Storage limit reached", e);
      }
  }, [assets]);

  const handleAssetChange = (key: keyof AppAssets, value: string) => {
      setAssets(prev => ({ ...prev, [key]: value }));
  };

  const handleAssetUpload = async (key: keyof AppAssets, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
        try {
            const compressed = await compressImage(file);
            handleAssetChange(key, compressed);
        } catch (err) {
            console.error("Compression failed", err);
        }
    }
  };

  // --- UNDO ACTION ---
  const handleUndo = () => {
      if (previousProfileRef.current) {
          onUpdateProfile(previousProfileRef.current);
          setUndoAvailable(false);
          // Also revert editProfile to show changes immediately in open modals
          setEditProfile(previousProfileRef.current);
          previousProfileRef.current = null;
      }
  };

  // --- AI LOGIC: SEPARATE ROLES ---
  const handleAiSubmit = async () => {
      if (isProcessingAi) return;
      if (aiMode !== 'GARDENER' && aiMode !== 'COLLECTOR' && !aiInput.trim()) return;
      
      // BACKUP STATE BEFORE ACTION
      previousProfileRef.current = JSON.parse(JSON.stringify(profile));
      setUndoAvailable(false);

      setIsProcessingAi(true);
      
      let effectiveInput = aiInput;
      
      // CONTEXT INJECTION FOR DOSSIER EDITING
      if (activeModal === 'PROFILE_EDIT') {
          const userCommand = aiInput.trim();
          
          if (!userCommand) {
             // AUTO-CLEANUP TRIGGER: User pressed send with empty input on Dossier
             effectiveInput = `
             CRITICAL INSTRUCTION: AUTOMATIC DOSSIER MAINTENANCE
             1. Scan the provided 'FULL DOSSIER CONTENT'.
             2. Identify duplicates, overlapping topics, or poorly formatted pages.
             3. MERGE related content into single, high-quality documents (e.g. Combine 'Diet' and 'Food' into 'Nutrition Log').
             4. DELETE obsolete or duplicate pages (use 'delete_dossier_entry').
             5. REDESIGN text-heavy pages to use {{SPLIT:...}} or {{GALLERY:...}} where appropriate.
             6. If everything is perfect, just respond with "Dossier is clean.".
             `;
          } else {
             // Normal flow
             effectiveInput = `
             CONTEXT: User is currently viewing the 'Secret Dossier'.
             USER COMMAND: "${userCommand}"
             INSTRUCTION:
             1. Act as a BUREAUCRAT.
             2. If the user mentions a new entity (Cat, Friend, Car), use 'manage_dossier_entry' to create a FORM.
             3. Use underscores '_______' or '?' for missing data fields.
             4. Always include an image placeholder {{IMAGE_FRAME: Title | Ratio}}.
             5. If user provides details for an existing blank, fill it in using 'update_dossier_field' if possible.
             6. PAGE LAYOUT RULE: A page has 100% capacity. An Image takes 50%. A Header takes 10%. Don't overload one entry.
             `;
          }
      } else if (!aiInput.trim()) {
          // Auto-Prompts for other modes
          if (aiMode === 'GARDENER') {
              effectiveInput = "Scanne alle Quests. Entferne Duplikate. Korrigiere Zeiten wenn nötig.";
          } else if (aiMode === 'COLLECTOR') {
              effectiveInput = "ANALYSE: Update Charts & Levels based on stats. Keep titles short. Fill in any '?' fields if info is available.";
          }
      }

      const questStats = {
          totalCompleted: quests.filter(q => q.status === 'ARCHIVED' && q.isCompleted).length,
          totalFailed: quests.filter(q => q.status === 'ARCHIVED' && q.failed).length,
          byDifficulty: {} as Record<string, number>,
          byClass: {} as Record<string, number>
      };

      quests.forEach(q => {
          if (q.status === 'ARCHIVED' && q.isCompleted) {
              questStats.byDifficulty[q.difficulty] = (questStats.byDifficulty[q.difficulty] || 0) + 1;
              if (q.relatedClassIds) {
                  q.relatedClassIds.forEach(cId => {
                      const cls = classes.find(c => c.id === cId);
                      if (cls) questStats.byClass[cls.title] = (questStats.byClass[cls.title] || 0) + 1;
                  });
              }
          }
      });

      const dossierContext = activeModal === 'PROFILE_EDIT'
          ? `FULL DOSSIER CONTENT:\n${JSON.stringify(profile.dossier, null, 2)}`
          : `DOSSIER INDEX: [${profile.dossier && profile.dossier.length > 0 ? profile.dossier.map(d => `"${d.title}"`).join(', ') : "EMPTY"}]`;

      const context = `
      STATS:
      ${JSON.stringify(questStats, null, 2)}
      CLASSES:
      ${JSON.stringify(classes.map(c => ({ id: c.id, title: c.title })), null, 2)}
      QUESTS (ID is crucial for updates):
      ${JSON.stringify(quests.filter(q => q.status !== 'ARCHIVED').slice(0, 25).map(q => ({ 
          id: q.id, title: q.title, status: q.status
      })), null, 2)}
      PROFILE: Name: ${profile.name}
      ${dossierContext}
      `;

      try {
          const response = await processSystemCommand(effectiveInput, context);
          const toolCalls = response.candidates?.[0]?.content?.parts?.filter((p: any) => p.functionCall);
          
          if (toolCalls && toolCalls.length > 0) {
              const actions = toolCalls.map((tc: any) => tc.functionCall);
              executeActions(actions);
              setUndoAvailable(true); // Enable Undo after successful execution
          } else {
              if (response.text) console.log("AI Response:", response.text);
          }
      } catch (e) {
          console.error("AI Error", e);
      } finally {
          setIsProcessingAi(false);
          setAiInput('');
      }
  };

  const parseAiDate = (dateStr: string): number | undefined => {
    if (!dateStr) return undefined;
    const ts = Date.parse(dateStr);
    if (!isNaN(ts)) return ts;
    return undefined;
  };

  const executeActions = (actions: any[]) => {
      // Local copy of dossier to handle multiple create/update/delete operations in one batch
      let currentDossier = [...(profile.dossier || [])];
      let dossierModified = false;

      actions.forEach(action => {
          const args = action.args;
          
          if (action.name === 'create_quest') {
             const dueDate = parseAiDate(args.due_date);
             const subtasks = Array.isArray(args.subtasks) 
                ? args.subtasks.map((t: string) => ({ id: Math.random().toString(), text: t, done: false })) 
                : [];

             onAddQuest({ 
                 id: Date.now().toString(), 
                 title: args.title || 'New Quest', 
                 description: args.description || '', // Ensure description is captured
                 difficulty: args.difficulty || 'NORMAL', 
                 status: args.status || 'NOT_STARTED', 
                 expReward: 50, goldReward: 20, 
                 subtasks,
                 timeConfig: dueDate ? { mode: 'DEADLINE', dueDate } : { mode: 'NONE' },
                 deadline: dueDate,
                 isCompleted: false, failed: false,
                 type: args.quest_type || 'MAIN'
             });
          }
          
          if (action.name === 'update_quest') {
              const target = quests.find(q => q.id === args.identifier || q.title.toLowerCase().includes(args.identifier.toLowerCase()));
              if(target) {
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
              }
          }

          if (action.name === 'update_dossier_field') {
              const idx = currentDossier.findIndex(d => d.title.toLowerCase() === args.dossier_title.toLowerCase());
              
              if (idx >= 0) {
                  const entry = currentDossier[idx];
                  const fieldRegex = new RegExp(`\\{\\{INPUT:\\s*${args.field_label}\\s*\\|.*?\\}\\}`, 'i');
                  
                  if (entry.content.match(fieldRegex)) {
                      const newContent = entry.content.replace(fieldRegex, `{{INPUT:${args.field_label}|${args.value}}}`);
                      currentDossier[idx] = { ...entry, content: newContent };
                      dossierModified = true;
                  }
              }
          }

          if (action.name === 'manage_dossier_entry') {
                const idx = currentDossier.findIndex(d => d.title.toLowerCase() === args.title.toLowerCase());
                
                // IMAGE PRESERVATION LOGIC
                let preservedContent = args.content;
                
                if (idx >= 0) {
                    const oldEntry = currentDossier[idx];
                    const existingImages = extractImagesMap(oldEntry.content);
                    
                    Object.entries(existingImages).forEach(([label, url]) => {
                        const placeholderRegex = new RegExp(`\\{\\{IMAGE_FRAME:\\s*${label}(?:\\s*\\|\\s*(.*?))?\\s*\\}\\}`, 'i');
                        const match = preservedContent.match(placeholderRegex);
                        if (match) {
                            const ratio = match[1] || '16:9'; 
                            preservedContent = preservedContent.replace(placeholderRegex, `![${label}|${ratio}](${url})`);
                        }
                    });
                }

                const entry: any = {
                    id: idx >= 0 ? currentDossier[idx].id : Date.now().toString(),
                    title: args.title,
                    type: args.type || 'TEXT',
                    content: preservedContent, 
                    level: args.level,
                    currentProgress: args.current_progress,
                    maxProgress: args.max_progress,
                    data: args.data,
                    tableData: args.table_data 
                };
                if (idx >= 0) currentDossier[idx] = { ...currentDossier[idx], ...entry };
                else currentDossier.push(entry);
                dossierModified = true;
          }

          if (action.name === 'delete_dossier_entry') {
              const initialLen = currentDossier.length;
              currentDossier = currentDossier.filter(d => d.title.toLowerCase() !== args.title_identifier.toLowerCase());
              if (currentDossier.length !== initialLen) dossierModified = true;
          }

          if (action.name === 'create_class') {
              onAddClass({ id: Date.now().toString(), title: args.title, subtitle: '', level: 1, progress: 0, status: 'In progress', totalExp: 0, currentExp: 0, expToNextLevel: 100, subClasses: [] });
          }
          
          if (action.name === 'create_subclass') {
              const pClass = classes.find(c => c.id === args.parent_class_id || c.title.toLowerCase() === args.parent_class_id.toLowerCase());
              if (pClass) {
                  onAddSubClass(pClass.id, args.title);
              }
          }
      });

      // Apply accumulated dossier changes
      if (dossierModified) {
          onUpdateProfile({ dossier: currentDossier });
      }
  };
  
  // Long Press Logic
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLongPress = useRef(false);

  // Touch Handling for Layout
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const [touchEnd, setTouchEnd] = useState<number | null>(null);

  const handlePressStart = () => {
    isLongPress.current = false;
    pressTimer.current = setTimeout(() => {
        isLongPress.current = true;
        setShowSettings(true);
        if (navigator.vibrate) navigator.vibrate(50);
    }, 500);
  };

  const handlePressEnd = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    if (!isLongPress.current) {
        setIsShopOpen(!isShopOpen);
    }
  };

  useEffect(() => {
    const handleScroll = () => {
        if (!containerRef.current) return;
        const scrollTop = containerRef.current.scrollTop;
        const progress = Math.min(1, Math.max(0, scrollTop / 20));
        containerRef.current.style.setProperty('--scroll-p', progress.toString());
    };
    const ref = containerRef.current;
    ref?.addEventListener('scroll', handleScroll);
    handleScroll(); 
    return () => ref?.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (isShopOpen) {
        if (containerRef.current) containerRef.current.scrollTo({ top: 0, behavior: 'instant' });
        const timer = setTimeout(() => setLayoutShopOpen(true), 550);
        return () => clearTimeout(timer);
    } else {
        setLayoutShopOpen(false);
    }
  }, [isShopOpen]);

  const onTouchStart = (e: React.TouchEvent) => {
    setTouchEnd(null);
    setTouchStart(e.targetTouches[0].clientY);
  };
  const onTouchMove = (e: React.TouchEvent) => setTouchEnd(e.targetTouches[0].clientY);
  const onTouchEnd = () => {
    if (!touchStart) return;
    if (touchEnd === null) {
        setActiveModal('PROFILE_VIEW');
        setTouchStart(null);
        return;
    }
    const distance = touchStart - touchEnd;
    if (distance > 50) setSections(prev => ({ ...prev, classes: false }));
    else if (distance < -50) setSections(prev => ({ ...prev, classes: true }));
    else if (Math.abs(distance) < 10) setActiveModal('PROFILE_VIEW');
    setTouchStart(null);
    setTouchEnd(null);
  };

  const saveNewQuest = (q: Quest) => {
      onAddQuest({ 
          ...q, 
          id: Date.now().toString() + Math.random().toString(36).substr(2, 9), 
          isCompleted: false, 
          failed: false 
      });
      setActiveModal('NONE');
  };

  const submitClass = () => {
      onAddClass({
          id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
          title: newClass.title, subtitle: newClass.subtitle,
          level: 1, progress: 0, status: 'In progress', totalExp: 0, currentExp: 0,
          expToNextLevel: getExpForLevel(1), icon: newClass.icon, subClasses: []
      });
      setActiveModal('NONE');
      setNewClass({ title: '', subtitle: '', icon: '' });
  };

  const submitSubClass = () => {
      if (selectedClassId && newSubClassTitle) {
          onAddSubClass(selectedClassId, newSubClassTitle);
          setNewSubClassTitle('');
          setActiveModal('NONE');
      }
  };

  const submitItem = () => {
      const id = Date.now().toString() + Math.random().toString(36).substr(2, 9);
      const calculatedCost = calculateItemCost(newItem.rank as Rank, newItem.type as any, id);

      onAddShopItem({
          id: id, 
          name: newItem.name, 
          type: newItem.type as 'REWARD' | 'PENALTY',
          cost: calculatedCost,
          rank: newItem.rank as Rank, 
          description: '',
          purchased: false,
          singleUse: newItem.singleUse,
          image: newItem.image
      });
      setActiveModal('NONE');
      setNewItem({ name: '', cost: '0', type: 'REWARD', rank: Rank.E, singleUse: false, image: '' });
  };

  const submitProfile = () => {
      onUpdateProfile(editProfile);
      setActiveModal('PROFILE_VIEW');
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) {
          try {
              const compressed = await compressImage(file);
              setEditProfile(prev => ({ ...prev, avatar: compressed }));
          } catch(err) { console.error(err); }
      }
  };
  
  const handleEditCardAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
        try {
            const compressed = await compressImage(file);
            setEditProfile(prev => ({ ...prev, cardAvatar: compressed }));
        } catch(err) { console.error(err); }
    }
  };

  const handleCardAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
        try {
            const compressed = await compressImage(file);
            onUpdateProfile({ cardAvatar: compressed });
        } catch(err) { console.error(err); }
    }
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
        try {
            const compressed = await compressImage(file);
            setEditProfile(prev => ({ ...prev, banner: compressed }));
        } catch(err) { console.error(err); }
    }
  };

  const handleCardBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
        try {
            const compressed = await compressImage(file);
            setEditProfile(prev => ({ ...prev, cardBanner: compressed }));
        } catch(err) { console.error(err); }
    }
  };

  const handleClassImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
        try {
            const compressed = await compressImage(file);
            setNewClass(prev => ({ ...prev, icon: compressed }));
        } catch(err) { console.error(err); }
    }
  };

  const handleEditClassImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file && selectedClassId) {
          try {
              const compressed = await compressImage(file);
              onUpdateClass(selectedClassId, { icon: compressed });
          } catch (err) { console.error(err); }
      }
  };

  const handleItemImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
        try {
            const compressed = await compressImage(file);
            setNewItem(prev => ({ ...prev, image: compressed }));
        } catch(err) { console.error(err); }
    }
  };

  const openClassManager = (classId: string) => {
      setSelectedClassId(classId);
      setActiveModal('CLASS_MANAGE');
  }

  const openSubClassCreator = (classId: string) => {
      setSelectedClassId(classId);
      setActiveModal('SUBCLASS_CREATE');
  }

  const selectedClassForManage = classes.find(c => c.id === selectedClassId);

  return (
    <div 
        ref={containerRef}
        className="bg-background h-full text-main font-sans overflow-y-auto no-scrollbar relative perspective-1000 transition-colors duration-300"
        style={{ '--scroll-p': '0' } as React.CSSProperties}
    >
      
      {/* --- LIVE OVERLAY --- */}
      {isLiveActive && (
          <LiveSessionOverlay 
              status={liveStatus}
              volume={volume}
              isMuted={isMuted}
              toggleMute={toggleMute}
              onClose={disconnectLive}
          />
      )}

      {/* --- HEADER --- */}
      <DashboardHeader 
         isShopOpen={isShopOpen} 
         profile={profile} 
         assets={assets} 
         onToggleShop={() => setIsShopOpen(!isShopOpen)}
         onPressStart={handlePressStart}
         onPressEnd={handlePressEnd}
      />

      <div className="relative min-h-screen">
        <div className={`w-full pointer-events-none transition-all duration-500 ease-[cubic-bezier(0.33,1,0.68,1)] ${isShopOpen ? 'h-20' : 'h-52'}`} />

        {/* --- MAIN DASHBOARD VIEW --- */}
        <div className={`transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] transform will-change-transform ${isShopOpen ? 'translate-y-[120vh] opacity-0 blur-md pointer-events-none' : 'translate-y-0 opacity-100 blur-0 pointer-events-auto'} ${layoutShopOpen ? 'hidden' : 'block'}`}>
            <div className="min-h-[calc(100vh+6rem)]">
                
                {/* PLAYER WIDGET (Swipe Area) */}
                <div 
                    className="px-4 pb-2 transition-transform select-none touch-none"
                    onTouchStart={onTouchStart}
                    onTouchMove={onTouchMove}
                    onTouchEnd={onTouchEnd}
                >
                    <PlayerWidget 
                        profile={profile} 
                        assets={assets} 
                        onEdit={() => {
                            setEditProfile(profile);
                            setActiveModal('PROFILE_VIEW');
                        }}
                        onCardAvatarUpload={handleCardAvatarUpload}
                    />
                </div>

                {/* CLASSES WIDGET */}
                <ClassesWidget 
                    classes={classes} 
                    isOpen={sections.classes} 
                    onAddClass={() => setActiveModal('CLASS')} 
                    onAddSubClass={openSubClassCreator}
                    onManageClass={openClassManager}
                />

                {/* ACTIVE QUESTS WIDGET */}
                <ActiveQuestsWidget 
                    quests={quests} 
                    isOpen={sections.quests} 
                    onToggle={() => setSections(prev => ({ ...prev, quests: !prev.quests }))}
                    onAddQuest={() => {
                        setSelectedQuest({
                            id: 'new', title: '', difficulty: Difficulty.EASY, type: 'DAILY',
                            goldReward: 20, expReward: 50, isCompleted: false, failed: false, status: 'NOT_STARTED'
                        });
                        setActiveModal('QUEST_CREATE');
                    }}
                    onSelectQuest={(quest) => { setSelectedQuest(quest); setActiveModal('QUEST_VIEW'); }}
                    onUpdateQuest={onUpdateQuest}
                    onComplete={onCompleteQuest}
                    onFail={onFailQuest}
                    onCancel={onCancelQuest}
                />
            </div>
        </div>

        {/* --- BLACK MARKET SHOP VIEW --- */}
        <BlackMarketView 
            shopItems={shopItems} 
            isVisible={layoutShopOpen} 
            onBuyItem={onBuyItem} 
            onDeleteItem={onDeleteItem}
            onAddItem={(type) => { 
                setNewItem(prev => ({ ...prev, type: type })); 
                setActiveModal('ITEM'); 
            }}
            currentPenaltyPoints={profile.penaltyPoints || 0}
        />

        {/* --- SYSTEM TERMINAL --- */}
        <AiTerminal 
            isShopOpen={isShopOpen}
            aiInput={aiInput}
            setAiInput={setAiInput}
            handleAiSubmit={handleAiSubmit}
            isProcessingAi={isProcessingAi}
            mode={aiMode}
            setMode={setAiMode}
            isLiveActive={isLiveActive}
            onToggleLive={toggleLiveSession}
        />

      </div>

      {/* --- MODALS --- */}
      
      {activeModal === 'PROFILE_VIEW' && (
          <PlayerProfileView 
            profile={profile} classes={classes} shopItems={shopItems} quests={quests}
            onClose={() => setActiveModal('NONE')}
            assets={assets}
            onEdit={() => { 
                setEditProfile(profile);
                setActiveModal('PROFILE_EDIT');
            }}
          />
      )}

      {/* ... Other Modals ... */}
      {activeModal === 'QUEST_VIEW' && selectedQuest && (
          <QuestDetailView 
             quest={selectedQuest} onClose={() => setActiveModal('NONE')}
             onComplete={onCompleteQuest} onFail={onFailQuest} onDelete={onDeleteQuest} onCancel={onCancelQuest}
             onUpdateQuest={onUpdateQuest} assets={assets} classes={classes}
          />
      )}

      {activeModal === 'QUEST_CREATE' && selectedQuest && (
          <QuestDetailView 
             quest={selectedQuest} onClose={() => setActiveModal('NONE')}
             onComplete={onCompleteQuest} onFail={onFailQuest} onDelete={onDeleteQuest} onCancel={onCancelQuest}
             assets={assets} classes={classes} isCreating={true} onSave={saveNewQuest}
          />
      )}

      {showSettings && (
          <SettingsModal 
            onClose={() => setShowSettings(false)}
            currentTheme={currentTheme}
            setTheme={setTheme}
            profile={profile}
            assets={assets}
            onUpdateProfile={onUpdateProfile}
            onAssetChange={handleAssetChange}
            onAssetUpload={handleAssetUpload}
          />
      )}

      {activeModal === 'PROFILE_EDIT' && (
        <HunterLicenseEdit 
            editProfile={editProfile} 
            setEditProfile={setEditProfile} 
            onSave={submitProfile}
            onAvatarUpload={handleAvatarUpload} 
            onBannerUpload={handleBannerUpload}
            onCardBannerUpload={handleCardBannerUpload} 
            onCardAvatarUpload={handleEditCardAvatarUpload}
            assets={assets}
            aiInput={aiInput} setAiInput={setAiInput} handleAiSubmit={handleAiSubmit}
            isProcessingAi={isProcessingAi} aiMode={aiMode} setAiMode={setAiMode}
            undoAvailable={undoAvailable} // Passed to HunterLicenseEdit
            onUndo={handleUndo} // Passed to HunterLicenseEdit
        />
      )}

      {activeModal === 'CLASS' && (
          <Modal title="Add Class" onClose={() => setActiveModal('NONE')}>
              <InputField label="Name" value={newClass.title} onChange={(v: string) => setNewClass({...newClass, title: v})} />
              <InputField label="Sub" value={newClass.subtitle} onChange={(v: string) => setNewClass({...newClass, subtitle: v})} />
              <div className="mb-4">
                <label className="block text-xs font-bold text-secondary uppercase tracking-wider mb-2 font-serif">Img</label>
                <div onClick={() => classImageInputRef.current?.click()} className="h-32 w-full bg-highlight border border-border border-dashed rounded-xl flex flex-col items-center justify-center cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-all overflow-hidden relative group">
                    {newClass.icon ? <img src={newClass.icon} className="w-full h-full object-cover" /> : <div className="flex flex-col items-center text-secondary group-hover:text-main"><ImageIcon size={32} className="mb-2" /><span className="text-xs font-bold font-serif">Select</span></div>}
                     <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"><Camera className="text-white" size={24} /></div>
                </div>
                <input ref={classImageInputRef} type="file" className="hidden" accept="image/*" onChange={handleClassImageUpload} />
              </div>
              <button onClick={submitClass} className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-3 rounded-xl mt-4 font-sans">Unlock</button>
          </Modal>
      )}

      {activeModal === 'SUBCLASS_CREATE' && (
          <Modal title="Add Sub" onClose={() => setActiveModal('NONE')}>
              <InputField label="Name" value={newSubClassTitle} onChange={setNewSubClassTitle} placeholder="e.g. Pyromancer" />
              <button onClick={submitSubClass} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl mt-4 font-sans">Unlock</button>
          </Modal>
      )}

      {/* --- UPDATED CLASS MANAGE MODAL --- */}
      {activeModal === 'CLASS_MANAGE' && selectedClassForManage && (
          <Modal title={`Manage ${selectedClassForManage.title}`} onClose={() => setActiveModal('NONE')}>
              <div className="space-y-4">
                  {/* Updated Header with Image Edit */}
                  <div className="p-4 bg-highlight rounded-xl border border-border flex items-center gap-4">
                      
                      {/* Interactive Image */}
                      <div 
                        onClick={() => editClassImageInputRef.current?.click()}
                        className="w-16 h-16 rounded-xl bg-black/20 overflow-hidden border border-border shrink-0 relative group cursor-pointer"
                      >
                          {selectedClassForManage.icon && (selectedClassForManage.icon.startsWith('data:') || selectedClassForManage.icon.startsWith('http')) ? (
                              <img src={selectedClassForManage.icon} className="w-full h-full object-cover" />
                          ) : (
                              <div className="w-full h-full flex items-center justify-center text-2xl">{selectedClassForManage.icon || '🛡️'}</div>
                          )}
                          {/* Hover Overlay */}
                          <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                              <Camera size={20} className="text-white" />
                          </div>
                      </div>
                      {/* Hidden Input for updating class image */}
                      <input ref={editClassImageInputRef} type="file" className="hidden" accept="image/*" onChange={handleEditClassImageUpload} />

                      <div className="flex-1 min-w-0">
                          <h4 className="font-bold text-main truncate">{selectedClassForManage.title}</h4>
                          <p className="text-xs text-secondary truncate">{selectedClassForManage.subtitle || 'Main Class'} • Lvl {selectedClassForManage.level}</p>
                      </div>
                      
                      <button 
                        onClick={() => { onDeleteClass(selectedClassForManage.id); setActiveModal('NONE'); }} 
                        className="text-red-500 bg-red-500/10 p-2 rounded-full hover:bg-red-500/20 shrink-0"
                      >
                          <Trash2 size={18} />
                      </button>
                  </div>

                  {selectedClassForManage.subClasses && selectedClassForManage.subClasses.length > 0 && (
                      <div className="space-y-2">
                          <label className="text-xs font-bold text-secondary uppercase tracking-wider">Subclasses</label>
                          {selectedClassForManage.subClasses.map(sub => (
                              <div key={sub.id} className="p-3 bg-highlight/50 rounded-lg flex justify-between items-center border border-border">
                                  <div>
                                      <h5 className="font-medium text-sm text-main">{sub.title}</h5>
                                      <p className="text-[10px] text-secondary">Lvl {sub.level}</p>
                                  </div>
                                  <button 
                                    onClick={() => onDeleteSubClass(selectedClassForManage.id, sub.id)}
                                    className="text-secondary hover:text-red-500 p-1.5"
                                  >
                                      <Trash2 size={14} />
                                  </button>
                              </div>
                          ))}
                      </div>
                  )}
              </div>
          </Modal>
      )}

      {activeModal === 'ITEM' && (
          <Modal title={newItem.type === 'REWARD' ? "Add Reward" : "Add Penalty"} onClose={() => setActiveModal('NONE')}>
              {/* Item Modal Content (unchanged) */}
              <InputField label="Name" value={newItem.name} onChange={(v: string) => setNewItem({...newItem, name: v})} />
              <div className="grid grid-cols-2 gap-4">
                 <SelectField label="Freq" value={newItem.singleUse ? 'ONCE' : 'MAIN'} onChange={(v: string) => setNewItem({...newItem, singleUse: v === 'ONCE'})} options={[{ value: 'MAIN', label: 'Multi' }, { value: 'ONCE', label: 'Once' }]} />
                 <SelectField label="Rank" value={newItem.rank} onChange={(v: string) => setNewItem({...newItem, rank: v as Rank})} options={[Rank.E, Rank.D, Rank.C, Rank.B, Rank.A, Rank.S, Rank.SS, Rank.SSS]} />
              </div>
              <div className="mb-4 mt-2">
                <label className="block text-xs font-bold text-secondary uppercase tracking-wider mb-2 font-serif">Img (Opt)</label>
                <div onClick={() => itemImageInputRef.current?.click()} className="h-24 w-full bg-highlight border border-border border-dashed rounded-xl flex flex-col items-center justify-center cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-all overflow-hidden relative group">
                    {newItem.image ? <img src={newItem.image} className="w-full h-full object-cover" /> : <div className="flex flex-col items-center text-secondary group-hover:text-main"><ImageIcon size={24} className="mb-1" /><span className="text-[10px] font-bold font-serif">Select</span></div>}
                     <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"><Camera className="text-white" size={24} /></div>
                </div>
                <input ref={itemImageInputRef} type="file" className="hidden" accept="image/*" onChange={handleItemImageUpload} />
              </div>
              <div className="bg-highlight rounded-xl p-4 flex flex-col items-center justify-center border border-border mt-2">
                 <div className="flex items-center gap-2 text-xl font-mono font-bold justify-center">
                    <span>{calculateItemCost(newItem.rank as Rank, newItem.type as any, newItem.name || 'preview').toLocaleString()} {newItem.type === 'REWARD' ? ' G' : ' pts'}</span>
                 </div>
              </div>
              <button onClick={submitItem} className={`w-full font-bold py-3 rounded-xl mt-4 text-white font-sans ${newItem.type === 'REWARD' ? 'bg-yellow-600 hover:bg-yellow-700' : 'bg-red-600 hover:bg-red-700'}`}>Add</button>
          </Modal>
      )}
    </div>
  );
};
