
import React, { useRef, useState, useEffect, useMemo } from 'react';
import { Camera, Crown, Check, X, BookOpen, Loader2, ImagePlus, RotateCcw } from 'lucide-react';
import { Modal } from './BaseUI';
import { AppAssets, DossierEntry } from '../../types';
import { AiTerminal, TerminalMode } from './AiTerminal';
import { ResponsiveContainer, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar, PieChart, Pie, Cell, ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { generateProfilingQuestion } from '../../services/geminiService';
import { compressImage } from '../../utils';

// --- STANDARDIZED PAPER STYLE ---
const DOSSIER_PAPER_STYLE = {
    backgroundColor: '#fdf6e3', // Warm aged paper base
    backgroundImage: `
        linear-gradient(90deg, transparent 95%, rgba(0,0,0,0.02) 95%),
        linear-gradient(transparent 95%, rgba(0,0,0,0.02) 95%),
        url("https://www.transparenttextures.com/patterns/cream-paper.png")
    `,
    backgroundSize: '20px 20px, 20px 20px, auto',
    boxShadow: 'inset 0 0 60px rgba(0,0,0,0.05)'
};

// HELPER: Convert old Markdown/Bracket widgets to new HTML tags on the fly
const convertLegacyWidgetsToHtml = (text: string): string => {
    if (!text) return '';
    
    let html = text;

    // 1. INPUTS: {{INPUT:Label|Value}} -> <d-input label="Label">Value</d-input>
    html = html.replace(/\{\{INPUT:\s*(.*?)\|(.*?)\}\}/gi, (match, label, value) => {
        return `<d-input label="${label.trim()}">${value.trim()}</d-input>`;
    });

    // 2. IMAGE FRAMES: {{IMAGE_FRAME:Label|Ratio}} -> <d-img label="Label" ratio="Ratio"></d-img>
    html = html.replace(/\{\{IMAGE_FRAME:\s*(.*?)(?:\|\s*(.*?))?\}\}/gi, (match, label, ratio) => {
        return `<d-img label="${label.trim()}" ratio="${ratio ? ratio.trim() : '1:1'}"></d-img>`;
    });

    // 3. GALLERIES: {{GALLERY:Layout|A,B,C}} -> <d-gallery labels="A,B,C"></d-gallery>
    html = html.replace(/\{\{GALLERY:\s*.*?\s*\|\s*(.*?)\}\}/gi, (match, labels) => {
        return `<d-gallery labels="${labels.trim()}"></d-gallery>`;
    });

    // 4. SPLITS: {{SPLIT:Mode|A|B}} -> <div class="split">A B</div> (Simplified)
    html = html.replace(/\{\{SPLIT:.*?\s*\|\s*(.*?)\s*\|\s*(.*?)\}\}/gi, (match, a, b) => {
        return `<div class="split"><div>${a}</div><div>${b}</div></div>`;
    });

    // 5. Cleanup artifacts like stray }} or {{
    html = html.replace(/\}\}/g, '').replace(/\{\{/g, '');

    // --- DUPLICATE PREVENTION LOGIC ---
    // Collect labels used in Widgets (<d-img>, <d-gallery>) to prevent rendering them again as standard Markdown images
    const usedLabels = new Set<string>();
    
    // Scan for d-img labels
    const dImgRegex = /<d-img[^>]+label=["']([^"']+)["']/g;
    let match;
    while ((match = dImgRegex.exec(html)) !== null) {
        usedLabels.add(match[1].trim().toLowerCase());
    }

    // Scan for d-gallery labels
    const dGalleryRegex = /<d-gallery[^>]+labels=["']([^"']+)["']/g;
    while ((match = dGalleryRegex.exec(html)) !== null) {
        const labels = match[1].split(',');
        labels.forEach(l => usedLabels.add(l.trim().toLowerCase()));
    }

    // 6. Markdown Images to HTML if needed (WITH DUPLICATE CHECK)
    html = html.replace(/!\[(.*?)\]\((.*?)\)/g, (fullMatch, labelRaw, url) => {
        const label = labelRaw.split('|')[0].trim();
        // If this image is already displayed by a Widget, hide this instance (it's just data storage)
        if (usedLabels.has(label.toLowerCase())) {
            return ''; 
        }
        return `<img src="${url}" alt="${label}" style="max-width:100%; border:4px solid white; box-shadow: 0 4px 6px rgba(0,0,0,0.1); transform: rotate(1deg);" />`;
    });

    // 6b. Catch malformed images (Missing '!') e.g. "PHOTO[3:4](data:...)" which appears in legacy data or hallucinations
    // This removes the ugly text dump at the bottom of pages
    html = html.replace(/([^\n\!\[]+?)\[(\d+:\d+)\]\s*\((data:image\/.*?;base64,.*?)\)/gi, (fullMatch, labelRaw, ratio, url) => {
         const label = labelRaw.trim();
         if (usedLabels.has(label.toLowerCase())) return '';
         
         // If not used elsewhere, render it as a d-img so it's not lost
         return `<d-img label="${label}" ratio="${ratio}"></d-img>`; 
    });

    // 7. Markdown Headers
    html = html.replace(/^# (.*$)/gm, '<h1>$1</h1>');
    html = html.replace(/^## (.*$)/gm, '<h2>$1</h2>');
    html = html.replace(/^### (.*$)/gm, '<h3>$1</h3>');
    html = html.replace(/^\* (.*$)/gm, '<li>$1</li>');
    html = html.replace(/^---$/gm, '<hr>');

    return html;
};

// HELPER: Normalize HTML
const normalizeHtml = (html: string): string => {
    if (!html) return '';
    // First remove code blocks
    let clean = html.replace(/```html/g, '').replace(/```/g, '').trim();
    // Then run the legacy converter to fix any "old style" widgets the AI generated or that exist in DB
    return convertLegacyWidgetsToHtml(clean);
};

// HELPER: Extract images from content (supports both MD and HTML source patterns)
const extractImagesMap = (content: string): Record<string, string> => {
    const imageMap: Record<string, string> = {};
    
    // 1. Regex for Markdown style: ![Label|Ratio](Url)
    let regex = /!\[(.*?)(?:\|.*?)?\]\((.*?)\)/g;
    let match;
    while ((match = regex.exec(content)) !== null) {
        const label = match[1].trim(); 
        const url = match[2];
        if (url && url.length > 100) imageMap[label] = url;
    }

    // 2. Regex for Malformed style (Missing !): Label[Ratio](Url)
    regex = /([^\n\!\[]+?)\[\d+:\d+\]\s*\((data:image\/.*?;base64,.*?)\)/gi;
    while ((match = regex.exec(content)) !== null) {
        const label = match[1].trim(); 
        const url = match[2];
        if (url && url.length > 100) imageMap[label] = url;
    }

    return imageMap;
};

interface HunterLicenseEditProps {
    editProfile: any;
    setEditProfile: any;
    onSave: () => void;
    onAvatarUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onBannerUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onCardBannerUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onCardAvatarUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
    assets: AppAssets;
    aiInput?: string;
    setAiInput?: (val: string) => void;
    handleAiSubmit?: () => void;
    isProcessingAi?: boolean;
    aiMode?: TerminalMode;
    setAiMode?: (mode: TerminalMode) => void;
    undoAvailable?: boolean;
    onUndo?: () => void;
}

export const HunterLicenseEdit: React.FC<HunterLicenseEditProps> = ({ 
    editProfile, setEditProfile, onSave, onAvatarUpload, onBannerUpload, onCardBannerUpload, onCardAvatarUpload, assets,
    aiInput, setAiInput, handleAiSubmit, isProcessingAi, aiMode, setAiMode, undoAvailable, onUndo
}) => {
    
    const bannerInputRef = useRef<HTMLInputElement>(null);
    const cardBannerInputRef = useRef<HTMLInputElement>(null);
    const dossierImageInputRef = useRef<HTMLInputElement>(null);
    const [activeDossierImageFrame, setActiveDossierImageFrame] = useState<{entryId: string, label: string, ratio?: string} | null>(null);

    const handleDateChange = (val: string) => {
        let v = val.replace(/\D/g, '');
        if (v.length > 8) v = v.slice(0, 8);
        if (v.length > 4) v = `${v.slice(0, 2)}/${v.slice(2, 4)}/${v.slice(4)}`;
        else if (v.length > 2) v = `${v.slice(0, 2)}/${v.slice(2)}`;
        setEditProfile({...editProfile, birthDate: v});
    };

    const [isFlipped, setIsFlipped] = useState(false);
    const touchStartY = useRef<number | null>(null);
    const [showSecretDossier, setShowSecretDossier] = useState(false);
    const [profilingQuestion, setProfilingQuestion] = useState<string | null>(null);
    const [isLoadingQuestion, setIsLoadingQuestion] = useState(false);
    const [flippedCount, setFlippedCount] = useState(0); 
    const bookTouchStartX = useRef<number | null>(null);
    const pageEntryMappingRef = useRef<(DossierEntry | null)[]>([]);

    useEffect(() => {
        if (showSecretDossier && setAiMode) setAiMode('COLLECTOR');
    }, [showSecretDossier, setAiMode]);

    useEffect(() => {
        if (showSecretDossier) document.body.classList.add('no-glow');
        else document.body.classList.remove('no-glow');
        return () => document.body.classList.remove('no-glow');
    }, [showSecretDossier]);

    const onTouchStart = (e: React.TouchEvent) => { touchStartY.current = e.touches[0].clientY; };
    const onTouchEnd = (e: React.TouchEvent) => {
        if (touchStartY.current === null) return;
        const diff = touchStartY.current - e.changedTouches[0].clientY;
        if (Math.abs(diff) > 40) setIsFlipped(!isFlipped);
        touchStartY.current = null;
    };

    // --- DOSSIER UPDATE ---
    const updateDossierContent = (entryId: string, newContent: string) => {
        const currentDossier = [...(editProfile.dossier || [])];
        const entryIndex = currentDossier.findIndex((d: any) => d.id === entryId);
        if (entryIndex >= 0) {
            currentDossier[entryIndex] = { ...currentDossier[entryIndex], content: newContent };
            setEditProfile({ ...editProfile, dossier: currentDossier });
        }
    };

    const handleDossierImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file && activeDossierImageFrame) {
            try {
                const compressed = await compressImage(file);
                const currentDossier = [...(editProfile.dossier || [])];
                const entryIndex = currentDossier.findIndex((d: any) => d.id === activeDossierImageFrame.entryId);
                
                if (entryIndex >= 0) {
                    const entry = currentDossier[entryIndex];
                    let newContent = entry.content;
                    
                    const label = activeDossierImageFrame.label;
                    const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    
                    // Regex to find existing markdown image
                    const mdRegex = new RegExp(`!\\[${escapedLabel}(?:\\|.*?)?\\]\\(.*?\\)`, 'g');
                    
                    if (newContent.match(mdRegex)) {
                        newContent = newContent.replace(mdRegex, `![${label}|${activeDossierImageFrame.ratio || '1:1'}](${compressed})`);
                    } else {
                        // Append to end if not found
                        newContent = newContent + `\n\n![${label}|${activeDossierImageFrame.ratio || '1:1'}](${compressed})`;
                    }

                    currentDossier[entryIndex] = { ...entry, content: newContent };
                    setEditProfile({ ...editProfile, dossier: currentDossier });
                }
            } catch (err) { console.error(err); }
        }
        setActiveDossierImageFrame(null);
        if (dossierImageInputRef.current) dossierImageInputRef.current.value = '';
    };

    const triggerDossierImageUpload = (entryId: string, label: string, ratio?: string) => {
        setActiveDossierImageFrame({ entryId, label, ratio });
        dossierImageInputRef.current?.click();
    };

    // --- HTML RENDERER ---
    const HtmlRenderer = ({ html, entryId, imageMap }: { html: string, entryId: string, imageMap: Record<string, string> }) => {
        const containerRef = useRef<HTMLDivElement>(null);
        const [nodes, setNodes] = useState<React.ReactNode[]>([]);

        useEffect(() => {
            const parser = new DOMParser();
            const doc = parser.parseFromString(html, 'text/html');
            const newNodes = Array.from(doc.body.childNodes).map((node, index) => convertNode(node, index));
            setNodes(newNodes);
        }, [html, imageMap]);

        const convertNode = (node: Node, index: number): React.ReactNode => {
            if (node.nodeType === Node.TEXT_NODE) {
                return node.textContent;
            }
            if (node.nodeType !== Node.ELEMENT_NODE) return null;

            const el = node as HTMLElement;
            const tagName = el.tagName.toLowerCase();
            const children = Array.from(el.childNodes).map((c, i) => convertNode(c, i));
            const key = `${index}-${tagName}`;

            // --- CUSTOM WIDGETS ---
            if (tagName === 'd-input') {
                const label = el.getAttribute('label') || 'Field';
                const value = el.textContent || '';
                const isMissing = value.includes('_______') || value.trim() === '?' || !value;
                
                return (
                    <div key={key} className="my-3 inline-block mr-4">
                        <span className="font-serif text-[#2c2c2c] text-xs font-bold mr-2 uppercase tracking-wide">{label}:</span>
                        <input 
                            type="text" 
                            defaultValue={isMissing ? '' : value}
                            onBlur={(e) => {
                                const newVal = e.target.value || '_______';
                                
                                // UPDATE STRATEGY:
                                // We need to update the source string.
                                // If the source was already HTML, we replace the d-input.
                                // If the source was Markdown {{INPUT...}}, we replace that.
                                const currentEntry = editProfile.dossier.find((d: any) => d.id === entryId);
                                if (currentEntry) {
                                    let newContent = currentEntry.content;
                                    
                                    // Try updating HTML style first
                                    const htmlRegex = new RegExp(`<d-input[^>]*label=["']${label}["'][^>]*>.*?</d-input>`, 'i');
                                    if (newContent.match(htmlRegex)) {
                                        newContent = newContent.replace(htmlRegex, `<d-input label="${label}">${newVal}</d-input>`);
                                    } 
                                    // Try updating Markdown style
                                    else {
                                        const mdRegex = new RegExp(`\\{\\{INPUT:\\s*${label}\\s*\\|.*?\\}\\}`, 'i');
                                        if (newContent.match(mdRegex)) {
                                            newContent = newContent.replace(mdRegex, `{{INPUT:${label}|${newVal}}}`);
                                        }
                                    }
                                    
                                    updateDossierContent(entryId, newContent);
                                }
                            }}
                            className="bg-transparent border-b border-[#2c2c2c] border-dashed font-mono text-sm text-[#2c2c2c] focus:outline-none min-w-[100px] placeholder-[#2c2c2c]/30" 
                            placeholder="_______"
                        />
                    </div>
                );
            }

            if (tagName === 'd-img') {
                const label = el.getAttribute('label') || 'Image';
                const ratio = el.getAttribute('ratio') || '1:1';
                const cssRatio = ratio.replace(':', '/');
                const imgUrl = imageMap[label];

                return (
                    <div 
                        key={key} 
                        onClick={() => triggerDossierImageUpload(entryId, label, ratio)} 
                        className="my-4 inline-block bg-white p-2 shadow-md rotate-1 border border-[#eee] cursor-pointer hover:scale-105 transition-transform"
                    >
                        <div className="bg-[#f0f0f0] flex items-center justify-center overflow-hidden border border-[#ddd] relative" style={{ aspectRatio: cssRatio, minWidth: '150px' }}>
                            {imgUrl ? (
                                <img src={imgUrl} className="w-full h-full object-cover grayscale contrast-125" />
                            ) : (
                                <Camera size={24} className="text-[#bbb]" />
                            )}
                        </div>
                        <p className="text-center font-mono text-[10px] mt-1 uppercase tracking-widest text-[#2c2c2c]/80">{label}</p>
                    </div>
                );
            }

            if (tagName === 'd-gallery') {
                const labels = (el.getAttribute('labels') || '').split(',');
                return (
                    <div key={key} className="grid grid-cols-2 gap-4 my-4">
                        {labels.map((lbl, idx) => {
                            const label = lbl.trim();
                            const imgUrl = imageMap[label];
                            return (
                                <div key={idx} onClick={() => triggerDossierImageUpload(entryId, label, '1:1')} className="bg-white p-2 shadow-sm border border-[#eee] aspect-square cursor-pointer relative group">
                                    <div className="w-full h-full bg-[#f0f0f0] overflow-hidden flex items-center justify-center">
                                        {imgUrl ? <img src={imgUrl} className="w-full h-full object-cover grayscale" /> : <ImagePlus className="text-gray-300" />}
                                    </div>
                                    <div className="absolute bottom-0 left-0 right-0 bg-white/90 text-[8px] text-center py-1 font-mono uppercase">{label}</div>
                                </div>
                            )
                        })}
                    </div>
                );
            }

            // --- STANDARD TAGS ---
            if (tagName === 'h1') return <h1 key={key} className="font-black font-serif uppercase text-xl mb-4 mt-6 text-[#2c2c2c] text-center tracking-widest border-b-2 border-[#2c2c2c] pb-2">{children}</h1>;
            if (tagName === 'h2') return <h2 key={key} className="font-bold font-serif uppercase text-lg mb-3 mt-5 text-[#2c2c2c] tracking-wide">{children}</h2>;
            if (tagName === 'h3') return <h3 key={key} className="font-bold uppercase tracking-widest text-xs mb-2 mt-4 text-[#2c2c2c] border-b border-[#2c2c2c]/50 inline-block">{children}</h3>;
            if (tagName === 'p') return <p key={key} className="mb-2 text-sm font-serif leading-relaxed opacity-90 text-justify">{children}</p>;
            if (tagName === 'ul') return <ul key={key} className="list-disc ml-4 mb-4 space-y-1">{children}</ul>;
            if (tagName === 'li') return <li key={key} className="text-sm font-serif opacity-90 marker:text-[#2c2c2c] pl-1">{children}</li>;
            if (tagName === 'b' || tagName === 'strong') return <strong key={key} className="font-bold text-[#2c2c2c]">{children}</strong>;
            if (tagName === 'i' || tagName === 'em') return <em key={key} className="italic">{children}</em>;
            if (tagName === 'br') return <br key={key} />;
            if (tagName === 'hr') return <hr key={key} className="my-6 border-t border-[#2c2c2c]/30" />;
            if (tagName === 'img') {
                const src = el.getAttribute('src') || '';
                return (
                    <div key={key} className="my-4 p-2 bg-white shadow-md rotate-1 border border-[#eee] inline-block">
                        <img src={src} className="max-w-full h-auto grayscale contrast-125" />
                    </div>
                );
            }
            
            // Layout Helpers
            if (el.className.includes('split')) {
                return <div key={key} className="flex gap-4 items-start my-4">{children}</div>;
            }
            if (el.className.includes('center')) {
                return <div key={key} className="text-center">{children}</div>;
            }
            if (tagName === 'div') return <div key={key} className={el.className}>{children}</div>;

            // Tables
            if (tagName === 'table') return <table key={key} className="w-full text-sm border-collapse my-4">{children}</table>;
            if (tagName === 'tr') return <tr key={key} className="border-b border-[#2c2c2c]/20">{children}</tr>;
            if (tagName === 'td') return <td key={key} className="py-1 px-2">{children}</td>;
            if (tagName === 'th') return <th key={key} className="py-1 px-2 text-left font-bold uppercase text-xs">{children}</th>;

            return <span key={key}>{children}</span>;
        };

        return <div ref={containerRef}>{nodes}</div>;
    };

    // --- RENDERING HELPERS ---
    const renderCover = () => (
        <div className="h-full w-full flex flex-col justify-between p-8 bg-[#2c2c2c] text-[#fdf6e3] relative overflow-hidden border-r-4 border-[#1a1a1a]">
             <div className="absolute inset-0 opacity-10" style={{ backgroundImage: `url(https://www.transparenttextures.com/patterns/leather.png)` }}></div>
             <div className="absolute inset-0 border-4 border-[#4a4a4a] m-4 pointer-events-none"></div>
             <div className="mt-12 text-center relative z-10">
                 <div className="w-24 h-24 mx-auto mb-6 opacity-80 border-4 border-[#fdf6e3] rounded-full flex items-center justify-center"><Crown size={48} /></div>
                 <h1 className="text-4xl font-black uppercase tracking-tighter leading-none mb-2">Secret<br/>Dossier</h1>
                 <p className="text-xs tracking-[0.4em] font-mono text-[#fdf6e3]/60">CLASSIFIED // EYES ONLY</p>
             </div>
             <div className="text-center relative z-10 opacity-50 font-mono text-[10px]">PROPERTY OF HUNTER ASSOCIATION<br/>ID: {Math.random().toString(36).substr(2, 9).toUpperCase()}</div>
        </div>
    );

    const renderIdentityPage = () => (
        <div className="h-full w-full p-8 font-serif text-[#3d3d3d] flex flex-col relative bg-[#fdf6e3]">
            <h2 className="text-2xl font-black uppercase tracking-tighter border-b-2 border-[#2c2c2c] pb-4 mb-6">Subject Identity</h2>
            <div className="flex gap-4 mb-6">
                <div className="w-20 h-24 bg-black/10 border border-[#2c2c2c] shrink-0 overflow-hidden grayscale">{editProfile.avatar ? <img src={editProfile.avatar} className="w-full h-full object-cover" /> : null}</div>
                <div className="space-y-2 flex-1">
                    <div><span className="text-[10px] uppercase tracking-widest block opacity-60">Codename</span><span className="font-bold text-lg">{editProfile.name || "UNKNOWN"}</span></div>
                    <div><span className="text-[10px] uppercase tracking-widest block opacity-60">Real Identity</span><span className="font-mono text-xs">{editProfile.title || "REDACTED"}</span></div>
                </div>
            </div>
            <div className="space-y-4">
                <div className="bg-[#f0eadd] p-3 border-l-2 border-[#2c2c2c]"><span className="text-[10px] uppercase tracking-widest block opacity-60 mb-1">Primary Objective</span><p className="italic font-medium leading-tight">"{editProfile.mainGoal || "No objective set."}"</p></div>
                <div className="grid grid-cols-2 gap-4">
                    <div><span className="text-[10px] uppercase tracking-widest block opacity-60">Current Focus</span><span className="font-bold border-b border-[#2c2c2c]/20 block pb-1">{editProfile.dailyFocus || "---"}</span></div>
                    <div><span className="text-[10px] uppercase tracking-widest block opacity-60">Income Target</span><span className="font-bold border-b border-[#2c2c2c]/20 block pb-1">{editProfile.monthlyIncome || "---"}</span></div>
                </div>
            </div>
        </div>
    );

    const renderDynamicEntry = (entry: DossierEntry, pageHtml: string, partIndex: number, totalParts: number) => {
        const imageMap = extractImagesMap(entry.content); 

        return (
            <div 
                className="h-full w-full p-8 font-serif text-[#3d3d3d] flex flex-col"
                style={DOSSIER_PAPER_STYLE}
            >
                {/* DOCUMENT HEADER */}
                <div className="flex flex-col items-center justify-center mb-6 relative z-10 opacity-90 shrink-0">
                    <div className="border-4 border-[#2c2c2c] px-4 py-2 rotate-[-2deg] mask-rough-edges">
                        <h2 className="text-xl font-black uppercase tracking-widest text-[#2c2c2c] text-center">{entry.title}</h2>
                    </div>
                    <span className="text-[8px] font-bold uppercase tracking-[0.5em] mt-2 opacity-60">Official Record // Hunter Assn.</span>
                </div>

                {partIndex === 1 && entry.level && (
                    <div className="mb-6 flex justify-between items-center border-b border-[#2c2c2c]/20 pb-2 shrink-0">
                        <span className="text-xs font-bold uppercase tracking-wider opacity-70">Security Clearance</span>
                        <span className="text-lg font-black font-mono">Level {entry.level}</span>
                    </div>
                )}

                {/* SCROLLABLE CONTENT AREA */}
                <div className="flex-1 overflow-y-auto pr-2 relative no-scrollbar">
                    <HtmlRenderer html={pageHtml} entryId={entry.id} imageMap={imageMap} />
                </div>
                
                {totalParts > 1 && (
                    <div className="mt-auto pt-4 flex justify-center items-center border-t border-[#2c2c2c]/10 shrink-0">
                        <span className="text-[10px] font-mono text-[#2c2c2c]/60">Seite {partIndex} von {totalParts}</span>
                    </div>
                )}
            </div>
        );
    };

    const renderBackCover = () => (
        <div className="h-full w-full flex flex-col items-center justify-center p-8 bg-[#2c2c2c] text-[#fdf6e3]/30 relative overflow-hidden border-l-4 border-[#1a1a1a]">
             <div className="absolute inset-0 opacity-10" style={{ backgroundImage: `url(https://www.transparenttextures.com/patterns/leather.png)` }}></div>
             <Crown size={64} className="mb-4" />
             <p className="text-[10px] tracking-[0.5em] font-mono uppercase">End of Record</p>
        </div>
    );

    const buildPages = () => {
        const pages: { render: () => React.ReactElement, entry: DossierEntry | null }[] = [];
        pages.push({ render: renderCover, entry: null });
        pages.push({ render: renderIdentityPage, entry: null });
        if (editProfile.dossier) {
            editProfile.dossier.forEach((entry: DossierEntry) => {
                // Normalize content (Convert legacy widgets to HTML)
                const content = normalizeHtml(entry.content);
                const chunks = content.split('<hr>').map(c => c.trim()).filter(c => c);
                
                if (chunks.length === 0) {
                     pages.push({ render: () => renderDynamicEntry(entry, content, 1, 1), entry });
                } else {
                    chunks.forEach((chunk, idx) => {
                        pages.push({ render: () => renderDynamicEntry(entry, chunk, idx + 1, chunks.length), entry });
                    });
                }
            });
        }
        pages.push({ render: renderBackCover, entry: null });
        return pages;
    };

    const pageData = buildPages();
    const pagesContent = pageData.map(p => p.render);
    pageEntryMappingRef.current = pageData.map(p => p.entry);

    const onBookTouchStart = (e: React.TouchEvent) => { bookTouchStartX.current = e.touches[0].clientX; };
    const onBookTouchEnd = (e: React.TouchEvent) => {
        if (bookTouchStartX.current === null) return;
        const diff = bookTouchStartX.current - e.changedTouches[0].clientX;
        if (diff > 50) { if (flippedCount < pagesContent.length - 1) setFlippedCount(prev => prev + 1); } 
        else if (diff < -50) { if (flippedCount > 0) setFlippedCount(prev => prev - 1); }
        bookTouchStartX.current = null;
    };

    const handleSwipeUpTerminal = async () => {
        if (isLoadingQuestion) return;
        setIsLoadingQuestion(true);
        try {
            let activeEntry: DossierEntry | null = null;
            if (flippedCount < pageEntryMappingRef.current.length) activeEntry = pageEntryMappingRef.current[flippedCount];
            const question = await generateProfilingQuestion(editProfile, activeEntry);
            setProfilingQuestion(question);
        } catch (e) { console.error(e); } 
        finally { setIsLoadingQuestion(false); }
    };

    const handleSwipeDownTerminal = () => setProfilingQuestion(null);

    if (showSecretDossier) {
        return (
             <div className="fixed inset-0 z-[70] bg-black/95 flex items-center justify-center overflow-hidden">
                 <input ref={dossierImageInputRef} type="file" accept="image/*" className="hidden" onChange={handleDossierImageUpload} />
                 
                 {/* Top Right Controls */}
                 <div className="absolute top-4 right-4 z-50 flex gap-4 items-center">
                     {undoAvailable && onUndo && (
                         <button 
                            onClick={onUndo} 
                            className="text-white/50 hover:text-white p-2 rounded-full hover:bg-white/10 transition-colors flex items-center justify-center"
                            title="Undo AI Change"
                         >
                             <RotateCcw size={20} />
                         </button>
                     )}
                     <button onClick={() => setShowSecretDossier(false)} className="text-white/50 hover:text-white p-2"><X size={24} /></button>
                 </div>

                 <div className="book-scene relative w-full max-w-md aspect-[3/4] md:aspect-[4/3] max-h-[85vh]" onTouchStart={onBookTouchStart} onTouchEnd={onBookTouchEnd}>
                    {pagesContent.map((RenderContent, index) => {
                        const isFlipped = index < flippedCount;
                        let zIndex = isFlipped ? index : pagesContent.length - index;
                        return (
                            <div key={index} className={`book-page ${isFlipped ? 'flipped' : ''}`} style={{ zIndex }}>
                                <div className="page-face page-front shadow-lg">
                                    <RenderContent />
                                    <div className="absolute bottom-3 right-4 text-[8px] font-mono opacity-40 text-[#2c2c2c]">{index > 0 && index < pagesContent.length - 1 ? `p.${index}` : ''}</div>
                                    <div className="absolute inset-0 pointer-events-none opacity-30 mix-blend-multiply" style={{ backgroundImage: `url(https://www.transparenttextures.com/patterns/aged-paper.png)` }}></div>
                                </div>
                                <div className="page-face page-back shadow-lg flex items-center justify-center bg-[#f4ecd8]">
                                    <div className="opacity-10 grayscale"><Crown size={48} /></div>
                                    <div className="absolute inset-0 pointer-events-none opacity-30 mix-blend-multiply" style={{ backgroundImage: `url(https://www.transparenttextures.com/patterns/aged-paper.png)` }}></div>
                                </div>
                            </div>
                        );
                    })}
                 </div>
                 <div className="absolute bottom-24 md:bottom-10 left-0 right-0 flex justify-center gap-8 pointer-events-none text-white/30 text-xs font-mono">
                     <div className={`transition-opacity ${flippedCount > 0 ? 'opacity-100' : 'opacity-0'}`}>&lt; SWIPE BACK</div>
                     <div className={`transition-opacity ${flippedCount < pagesContent.length - 1 ? 'opacity-100' : 'opacity-0'}`}>SWIPE NEXT &gt;</div>
                 </div>
                 {(profilingQuestion || isLoadingQuestion) && (
                     <div className="fixed bottom-24 left-1/2 -translate-x-1/2 w-[90%] max-w-md z-[90] animate-slide-up">
                         <div className="bg-[#2c2c2c] text-[#fdf6e3] p-4 rounded-xl shadow-2xl border border-[#4a4a4a] relative">
                             <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-4 h-4 bg-[#2c2c2c] rotate-45 border-b border-r border-[#4a4a4a]"></div>
                             {isLoadingQuestion ? (
                                 <div className="flex items-center justify-center gap-2 text-sm font-mono opacity-70"><Loader2 className="animate-spin" size={16} /><span>Analysiere Akte...</span></div>
                             ) : (
                                 <div className="text-center font-serif italic text-sm leading-relaxed">"{profilingQuestion}"</div>
                             )}
                         </div>
                     </div>
                 )}
                 {setAiInput && handleAiSubmit && setAiMode && (
                     <AiTerminal 
                        isShopOpen={false} aiInput={aiInput || ''} setAiInput={setAiInput} handleAiSubmit={handleAiSubmit}
                        isProcessingAi={isProcessingAi || false} mode={aiMode || 'COLLECTOR'} setMode={setAiMode}
                        className="z-[80] fixed bottom-6 w-[90%] max-w-md left-1/2 -translate-x-1/2 bg-transparent"
                        lockedMode={true} variant="paper" onSwipeUp={handleSwipeUpTerminal} onSwipeDown={handleSwipeDownTerminal}
                     />
                 )}
             </div>
        );
    }

    return (
        <Modal title="Hunter License" onClose={onSave} hideHeader={true}>
             {/* Same Card Logic (Unchanged from original) */}
             <div className="relative w-full max-w-sm mx-auto perspective-1000 group">
                <div 
                    className="relative w-full aspect-[1.586] transition-transform duration-700 [transform-style:preserve-3d]"
                    style={{ transform: isFlipped ? 'rotateX(180deg)' : 'rotateX(0deg)' }}
                    onTouchStart={onTouchStart}
                    onTouchEnd={(e) => { if(touchStartY.current) { if(Math.abs(touchStartY.current - e.changedTouches[0].clientY) > 40) setIsFlipped(!isFlipped); touchStartY.current = null; }}}
                >
                    {/* FRONT */}
                    <div 
                        className={`absolute inset-0 rounded-2xl overflow-hidden shadow-2xl border border-white/20 [backface-visibility:hidden] cursor-pointer ${isFlipped ? 'pointer-events-none' : 'pointer-events-auto'}`}
                        style={{ backgroundImage: `url(${editProfile.banner || assets.bannerLight})`, backgroundSize: 'cover', backgroundPosition: 'center', zIndex: isFlipped ? 0 : 10 }}
                        onClick={(e) => { if (!isFlipped && !(e.target as HTMLElement).closest('input, button, label, .header-trigger')) bannerInputRef.current?.click(); }}
                    >
                         <input type="file" ref={bannerInputRef} className="hidden" accept="image/*" onChange={onBannerUpload} />
                        <div className="absolute inset-0 bg-black/30 backdrop-blur-[2px]"></div>
                        <div className="absolute inset-0 bg-gradient-to-br from-white/10 via-transparent to-black/60"></div>
                        <div className="absolute inset-0 p-5 flex flex-col z-20 font-sans text-white pointer-events-none">
                            <div className="flex justify-between items-start mb-4 pointer-events-auto">
                                <div className="header-trigger cursor-pointer hover:opacity-80 transition-opacity" onClick={(e) => { e.stopPropagation(); setShowSecretDossier(true); }} title="View Classified Dossier">
                                    <h1 className="font-serif font-black text-2xl tracking-tighter leading-none text-white drop-shadow-md">HUNTER</h1>
                                    <p className="text-[8px] uppercase tracking-[0.3em] font-bold opacity-80">License Card</p>
                                </div>
                                <label className="w-8 h-8 border-2 border-white/50 rounded-full flex items-center justify-center opacity-80 hover:opacity-100 hover:bg-white/10 transition-all cursor-pointer z-30 overflow-hidden bg-black/20">
                                    {editProfile.cardAvatar ? <img src={editProfile.cardAvatar} className="w-full h-full object-cover" /> : <Crown size={14} className="text-white" />}
                                    <input type="file" className="hidden" accept="image/*" onChange={onCardAvatarUpload} />
                                </label>
                            </div>
                            <div className="flex gap-4 items-center flex-1 pointer-events-auto">
                                <div className="relative group/avatar">
                                    <div className="w-24 h-24 rounded-xl overflow-hidden border-2 border-white/30 shadow-lg bg-black/50">
                                        <img src={editProfile.avatar || assets.defaultAvatar} className="w-full h-full object-cover" />
                                    </div>
                                    <label className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 group-hover/avatar:opacity-100 transition-opacity cursor-pointer rounded-xl">
                                        <Camera size={20} className="text-white" /><input type="file" className="hidden" accept="image/*" onChange={onAvatarUpload} />
                                    </label>
                                </div>
                                <div className="flex-1 space-y-2">
                                    <div className="relative border-b border-white/30 pb-1">
                                        <input type="text" value={editProfile.name} onChange={(e) => setEditProfile({...editProfile, name: e.target.value})} className="bg-transparent border-none w-full text-lg font-bold text-white placeholder-white/50 focus:outline-none p-0 drop-shadow-sm font-serif uppercase tracking-wide" placeholder="CODENAME" />
                                        <span className="absolute -bottom-2 right-0 text-[6px] uppercase tracking-widest opacity-60">Codename</span>
                                    </div>
                                    <div className="relative border-b border-white/30 pb-1">
                                        <input type="text" value={editProfile.title} onChange={(e) => setEditProfile({...editProfile, title: e.target.value})} className="bg-transparent border-none w-full text-xs font-medium text-white placeholder-white/50 focus:outline-none p-0 drop-shadow-sm uppercase" placeholder="REAL NAME" />
                                        <span className="absolute -bottom-2 right-0 text-[6px] uppercase tracking-widest opacity-60">Realname</span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2 mt-2">
                                        <div><label className="text-[6px] uppercase tracking-wider opacity-60 block">DOB</label><input type="text" value={editProfile.birthDate} onChange={(e) => handleDateChange(e.target.value)} className="bg-transparent border-none w-full text-[10px] font-mono font-bold text-white focus:outline-none p-0" placeholder="DD/MM/YYYY" /></div>
                                        <div><label className="text-[6px] uppercase tracking-wider opacity-60 block">Location</label><input type="text" value={editProfile.location} onChange={(e) => setEditProfile({...editProfile, location: e.target.value})} className="bg-transparent border-none w-full text-[10px] font-mono font-bold text-white focus:outline-none p-0 truncate" placeholder="CITY" /></div>
                                    </div>
                                </div>
                            </div>
                            <div className="mt-auto pt-2 flex justify-between items-end border-t border-white/10 pointer-events-auto">
                                <span className="font-mono text-[8px] opacity-60 tracking-widest">ID: {Math.random().toString(36).substr(2, 9).toUpperCase()}</span>
                                <span className="font-mono text-[8px] opacity-60 tracking-widest">RANK: {editProfile.rank || 'E'}</span>
                            </div>
                        </div>
                    </div>
                    {/* BACK */}
                    <div 
                        className={`absolute inset-0 rounded-2xl overflow-hidden shadow-2xl border border-white/20 bg-[#121212] [backface-visibility:hidden] flex flex-col cursor-pointer ${isFlipped ? 'pointer-events-auto' : 'pointer-events-none'}`}
                        style={{ transform: 'rotateX(180deg)', backgroundImage: editProfile.cardBanner ? `url(${editProfile.cardBanner})` : undefined, backgroundSize: 'cover', backgroundPosition: 'center', zIndex: isFlipped ? 10 : 0 }}
                        onClick={(e) => { if (isFlipped) { e.stopPropagation(); cardBannerInputRef.current?.click(); }}}
                    >
                         <input type="file" ref={cardBannerInputRef} className="hidden" accept="image/*" onChange={onCardBannerUpload} />
                         {editProfile.cardBanner && <div className="absolute inset-0 bg-black/60 pointer-events-none"></div>}
                         <div className="w-full h-12 bg-black mt-8 border-y border-white/5 relative z-10 pointer-events-none"></div>
                         <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4 relative z-10 pointer-events-none">
                            <div className="w-12 h-12 border border-white/20 rounded-full flex items-center justify-center"><Crown size={24} className="text-white/20" /></div>
                            <div className="space-y-2 max-w-[80%]">
                                <h3 className="text-white text-[10px] font-serif uppercase tracking-[0.2em] font-bold">Hunter Association</h3>
                                <p className="text-[8px] text-justify text-white/40 font-mono leading-tight">This card is the property of the Hunter Association. It is issued to the licensee named on the face.</p>
                            </div>
                         </div>
                    </div>
                </div>
                <div className="mt-6 flex justify-center">
                    <button onClick={onSave} className="bg-white text-black px-8 py-3 rounded-full font-bold shadow-lg hover:scale-105 transition-transform flex items-center gap-2"><Check size={18} /> Save Identity</button>
                </div>
             </div>
        </Modal>
    );
};
