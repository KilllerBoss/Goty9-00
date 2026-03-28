
import { GoogleGenAI, Type, FunctionDeclaration, Modality } from "@google/genai";
import { SYSTEM_INSTRUCTION } from "../constants";
import { UserProfile, DossierEntry, ApiPreset } from "../types";

// --- GLOBAL CONFIGURATION STATE ---
let currentConfig: ApiPreset | null = null;
let googleClient: GoogleGenAI | null = null;

// Initialize with default or loaded config
export const configureGlobalApi = (preset: ApiPreset | null) => {
    currentConfig = preset;
    // Reset client to force re-initialization if needed
    googleClient = null; 
    console.log("API Configured:", currentConfig?.name || "Default (Env)");
};

const getGoogleClient = () => {
  if (!googleClient) {
    // Priority: Preset Key -> Environment Variable
    const apiKey = currentConfig?.provider === 'GEMINI' ? currentConfig.apiKey : process.env.API_KEY;
    if (!apiKey) throw new Error("No API Key found for Gemini");
    googleClient = new GoogleGenAI({ apiKey });
  }
  return googleClient;
};

// Voice Cache (Key: VoiceName, Value: Base64 Audio)
const voicePreviewCache = new Map<string, string>();

// --- TOOL DEFINITIONS ---

export const updateHunterLicenseTool: FunctionDeclaration = {
  name: 'update_hunter_license',
  description: 'Updates profile basic facts. Keep data brief.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      codename: { type: Type.STRING, description: "Short Codename" },
      realname_title: { type: Type.STRING, description: "Short Title" },
      dob: { type: Type.STRING, description: "DD/MM/YYYY" },
      location: { type: Type.STRING },
      annual_goal: { type: Type.STRING, description: "Max 5 words" },
      monthly_goal: { type: Type.STRING },
      weekly_goal: { type: Type.STRING }
    }
  }
};

export const manageDossierEntryTool: FunctionDeclaration = {
  name: 'manage_dossier_entry',
  description: 'Creates OR completely rewrites a dossier page. Use this for NEW pages, MERGING pages, or REDESIGNING pages.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING, description: "Document Title (e.g. Medical Report, Financial Audit)." },
      type: { type: Type.STRING, enum: ['TEXT', 'RADAR_CHART', 'PIE_CHART', 'SCATTER_CHART'], description: "Visual format." },
      content: { type: Type.STRING, description: "Full Markdown content. Use {{INPUT:Label|_______}} for fillable fields." },
      data: { 
          type: Type.ARRAY, 
          items: { 
              type: Type.OBJECT, 
              properties: { 
                  label: {type: Type.STRING}, 
                  value: {type: Type.NUMBER}, // For Pie/Radar
                  x: {type: Type.NUMBER}, // For Scatter
                  y: {type: Type.NUMBER}  // For Scatter
              } 
          },
          description: "JSON Data for Charts." 
      },
      table_data: {
          type: Type.OBJECT,
          properties: {
              headers: { type: Type.ARRAY, items: { type: Type.STRING } },
              rows: { type: Type.ARRAY, items: { type: Type.ARRAY, items: { type: Type.STRING } } }
          }
      },
      level: { type: Type.INTEGER },
      current_progress: { type: Type.NUMBER },
      max_progress: { type: Type.NUMBER }
    },
    required: ['title', 'type', 'content']
  }
};

export const deleteDossierEntryTool: FunctionDeclaration = {
  name: 'delete_dossier_entry',
  description: 'Permanently deletes a dossier page. Use this for duplicates, obsolete pages, or after merging content into a new page.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      title_identifier: { type: Type.STRING, description: "The EXACT Title of the page to delete." }
    },
    required: ['title_identifier']
  }
};

export const updateDossierFieldTool: FunctionDeclaration = {
  name: 'update_dossier_field',
  description: 'Updates a SINGLE specific {{INPUT:...}} field on an existing page. Efficient for filling blanks.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      dossier_title: { type: Type.STRING, description: "Title of the existing page." },
      field_label: { type: Type.STRING, description: "The variable name inside {{INPUT:Name|...}}." },
      value: { type: Type.STRING, description: "The new value to insert." }
    },
    required: ['dossier_title', 'field_label', 'value']
  }
};

export const createQuestTool: FunctionDeclaration = {
  name: 'create_quest',
  description: 'Creates NEW quests.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING, description: "Max 3 words title" },
      description: { type: Type.STRING, description: "MANDATORY. Detailed description of the task." },
      subtasks: { type: Type.ARRAY, items: { type: Type.STRING }, description: "List of subtasks strings" },
      difficulty: { type: Type.STRING, enum: ['EASY', 'NORMAL', 'HARD', 'EXTREME', 'ABSURD'] },
      quest_type: { type: Type.STRING, enum: ['DAILY', 'WEEKLY', 'MAIN', 'SUDDEN'] },
      status: { type: Type.STRING, enum: ['NOT_STARTED', 'IN_PROCESS', 'HIGH_PRIORITY'] },
      due_date: { type: Type.STRING, description: "ISO 8601 Date String (YYYY-MM-DDTHH:MM)" }
    },
    required: ['title', 'description']
  }
};

export const updateQuestTool: FunctionDeclaration = {
  name: 'update_quest',
  description: 'Modifies an EXISTING quest. Provide ID or exact Title.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      identifier: { type: Type.STRING, description: "The ID (preferred) or Exact Title." },
      title: { type: Type.STRING },
      description: { type: Type.STRING },
      status: { type: Type.STRING, enum: ['NOT_STARTED', 'IN_PROCESS', 'DONE', 'FAILED', 'ARCHIVED'] },
      due_date: { type: Type.STRING, description: "ISO 8601 Date String (YYYY-MM-DDTHH:MM)" },
      subtasks: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Replaces subtasks" }
    },
    required: ['identifier']
  }
};

export const deleteElementTool: FunctionDeclaration = {
  name: 'delete_element',
  description: 'Permanently deletes a Quest or Class.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      type: { type: Type.STRING, enum: ['QUEST', 'CLASS', 'SUBCLASS'] },
      identifier: { type: Type.STRING, description: "ID (preferred) or Title" },
      parent_id: { type: Type.STRING, description: "Required only if deleting SUBCLASS" }
    },
    required: ['type', 'identifier']
  }
};

export const createClassTool: FunctionDeclaration = {
  name: 'create_class',
  description: 'Creates a main class category.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING },
      subtitle: { type: Type.STRING },
      icon_image: { type: Type.STRING }
    },
    required: ['title']
  }
};

export const createSubclassTool: FunctionDeclaration = {
  name: 'create_subclass',
  description: 'Creates a subclass tied to a main class.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING },
      parent_class_id: { type: Type.STRING, description: "The ID or the exact Name of the parent class" }
    },
    required: ['title', 'parent_class_id']
  }
};

export const createBlackMarketItemTool: FunctionDeclaration = {
  name: 'create_black_market_item',
  description: 'Creates a shop item.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING },
      item_type: { type: Type.STRING, enum: ['Reward', 'Penalty'] },
      frequency: { type: Type.STRING, enum: ['Multi', 'Once'] },
      rank: { type: Type.STRING, enum: ['E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'] }
    },
    required: ['name', 'item_type', 'rank']
  }
};

export const tools = [
    updateHunterLicenseTool, 
    manageDossierEntryTool, 
    deleteDossierEntryTool, // NEW TOOL
    updateDossierFieldTool,
    createQuestTool, 
    updateQuestTool,
    deleteElementTool,
    createClassTool, 
    createSubclassTool, 
    createBlackMarketItemTool
];

// --- CORE API FUNCTION ---

export const processSystemCommand = async (
  input: string,
  appContext: string,
  systemInstructionOverride?: string
) => {
  const now = new Date();
  
  // Base Time Context (Always included)
  const timeContext = `
  // --- REAL-TIME CONTEXT ---
  CURRENT ISO TIME: ${now.toISOString()}
  CURRENT LOCAL: ${now.toLocaleString()}
  `;

  // Use override if provided, otherwise default to SYSTEM_INSTRUCTION
  const baseInstruction = systemInstructionOverride || SYSTEM_INSTRUCTION;

  const fullSystemPrompt = `${baseInstruction}
  ${timeContext}
  
  // --- USER APP STATE ---
  ${appContext}
  `;

  // --- BRANCH LOGIC BASED ON PROVIDER ---
  
  // 1. GEMINI (GOOGLE)
  if (!currentConfig || currentConfig.provider === 'GEMINI') {
      const ai = getGoogleClient();
      const modelName = currentConfig?.model || 'gemini-2.5-flash'; 
      
      try {
          const response = await ai.models.generateContent({
            model: modelName,
            contents: [{ role: 'user', parts: [{ text: input }] }],
            config: {
              systemInstruction: fullSystemPrompt,
              tools: [{ functionDeclarations: tools }],
              temperature: currentConfig?.temperature || 0.1, 
            }
          });
          return response;
      } catch (e) {
          console.error("Gemini API Error:", e);
          throw e;
      }
  } 
  
  // 2. GROQ / OPENAI COMPATIBLE
  else if (currentConfig.provider === 'GROQ') {
      const baseUrl = currentConfig.baseUrl || 'https://api.groq.com/openai/v1';
      const apiKey = currentConfig.apiKey;
      const model = currentConfig.model || 'llama-3.3-70b-versatile';

      if (!apiKey) throw new Error("No API Key for Groq");

      // MAP TOOLS: Convert Google Format to OpenAI Format
      const openAiTools = tools.map(tool => ({
          type: "function",
          function: {
              name: tool.name,
              description: tool.description,
              parameters: convertSchema(tool.parameters)
          }
      }));

      const payload = {
          model: model,
          messages: [
              { role: "system", content: fullSystemPrompt },
              { role: "user", content: input }
          ],
          tools: openAiTools,
          tool_choice: "auto",
          temperature: currentConfig.temperature ?? 0.1,
          max_tokens: currentConfig.maxTokens ?? 2048
      };

      try {
          const res = await fetch(`${baseUrl}/chat/completions`, {
              method: 'POST',
              headers: {
                  'Authorization': `Bearer ${apiKey}`,
                  'Content-Type': 'application/json'
              },
              body: JSON.stringify(payload)
          });

          if (!res.ok) {
              const err = await res.text();
              throw new Error(`Groq API Error: ${res.status} - ${err}`);
          }

          const data = await res.json();
          const choice = data.choices[0];
          
          // MOCK GOOGLE RESPONSE STRUCTURE for compatibility
          // This allows the rest of the app to process it without changing every call site
          const toolCalls = choice.message.tool_calls?.map((tc: any) => ({
              functionCall: {
                  name: tc.function.name,
                  args: JSON.parse(tc.function.arguments)
              }
          }));

          return {
              text: choice.message.content || "",
              candidates: [{
                  content: {
                      parts: [
                          { text: choice.message.content },
                          ...(toolCalls ? toolCalls : [])
                      ]
                  }
              }]
          };

      } catch (e) {
          console.error("Groq/OpenAI Fetch Error:", e);
          throw e;
      }
  }
  
  throw new Error("Provider not supported");
};

// HELPER: Convert Google Schema to OpenAI Schema
// Google uses Type.STRING enum, OpenAI uses "string" string.
const convertSchema = (schema: any): any => {
    if (!schema) return undefined;
    
    const typeMap: Record<string, string> = {
        'STRING': 'string',
        'NUMBER': 'number',
        'INTEGER': 'integer',
        'BOOLEAN': 'boolean',
        'ARRAY': 'array',
        'OBJECT': 'object'
    };

    const newSchema: any = { ...schema };
    
    if (newSchema.type) {
        newSchema.type = typeMap[newSchema.type] || newSchema.type.toLowerCase();
    }

    if (newSchema.properties) {
        const newProps: any = {};
        for (const key in newSchema.properties) {
            newProps[key] = convertSchema(newSchema.properties[key]);
        }
        newSchema.properties = newProps;
    }

    if (newSchema.items) {
        newSchema.items = convertSchema(newSchema.items);
    }

    return newSchema;
};

// Legacy Chat - Now constructs a lightweight profile context to save tokens
export const chatWithMentor = async (
  history: { role: string; text: string }[], 
  newMessage: string,
  profile: UserProfile
) => {
    // Optimized Context: Only Index of Dossier, not full content
    const dossierIndex = profile.dossier && profile.dossier.length > 0 
        ? profile.dossier.map(d => `"${d.title}" (${d.type})`).join(', ') 
        : "EMPTY";

    const context = `
    PROFILE SUMMARY:
    Name: ${profile.name}
    Current Focus: ${profile.dailyFocus}
    
    DOSSIER INDEX (Existing Pages): [${dossierIndex}]
    `;

    return processSystemCommand(newMessage, context);
};

// NEW: Generates a specific profiling question based on existing dossier
export const generateProfilingQuestion = async (
    profile: UserProfile,
    activeEntry?: DossierEntry | null
) => {
    const prompt = `
    ROLLE: Elite Profiler.
    OFFENES DOKUMENT: ${activeEntry ? activeEntry.title : "Keins"}
    AUFGABE: Generiere EINE einzige, direkte Frage an den User. (Max 15 Wörter).
    `;
    
    const res = await processSystemCommand(prompt, "CONTEXT: Profiling");
    return res.text;
};

// HELPER: Decode Base64 to Uint8Array
const decodeBase64 = (base64: string) => {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

// Play a voice preview with Caching
export const playVoicePreview = async (voiceName: string) => {
    if (voicePreviewCache.has(voiceName)) {
        playAudioFromBase64(voicePreviewCache.get(voiceName)!);
        return;
    }

    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    try {
        const response = await ai.models.generateContent({
            model: "gemini-2.5-flash-preview-tts",
            contents: [{ parts: [{ text: `System initialized. Voice module ${voiceName} active.` }] }],
            config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                    voiceConfig: {
                        prebuiltVoiceConfig: { voiceName: voiceName },
                    },
                },
            },
        });

        const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (base64Audio) {
            voicePreviewCache.set(voiceName, base64Audio); // Cache it
            playAudioFromBase64(base64Audio);
        }
    } catch (e) {
        console.error("Voice preview failed", e);
    }
};

const playAudioFromBase64 = (base64Audio: string) => {
    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    const audioData = decodeBase64(base64Audio);
    
    const dataInt16 = new Int16Array(audioData.buffer);
    const frameCount = dataInt16.length;
    const audioBuffer = audioCtx.createBuffer(1, frameCount, 24000);
    const channelData = audioBuffer.getChannelData(0);
    
    for (let i = 0; i < frameCount; i++) {
        channelData[i] = dataInt16[i] / 32768.0;
    }

    const source = audioCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(audioCtx.destination);
    source.start();
};
