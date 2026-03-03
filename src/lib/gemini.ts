import { GoogleGenAI, Type } from "@google/genai";

import { NoteTag } from "../types";

const getApiKey = () => {
  try {
    return process.env.GEMINI_API_KEY || '';
  } catch (e) {
    // In some environments, process might not be defined
    return (import.meta as any).env?.VITE_GEMINI_API_KEY || '';
  }
};

const ai = new GoogleGenAI({ apiKey: getApiKey() });

async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (error) => reject(error);
  });
}

export async function categorizeNote(content: string, currentTime: string, imageFile?: File | null): Promise<{ tags: NoteTag[], deadline: string | null }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("GEMINI_API_KEY is missing from environment variables.");
    return { tags: ['Personal'], deadline: null };
  }

  const parts: any[] = [
    { text: `Analyze the following note and image ( if provided). 
    1. Categorize it into one or more of these categories: 'Math', 'Science', 'Daughter', 'Personal', 'Home', '3rd Grade'.
    2. Extract a deadline if mentioned (e.g., "tomorrow", "Friday", "March 10th"). 
    
    Current Time: ${currentTime}
    Note text: ${content}` }
  ];

  if (imageFile) {
    try {
      const base64Data = await fileToBase64(imageFile);
      parts.push({
        inlineData: {
          data: base64Data.split(',')[1],
          mimeType: imageFile.type
        }
      });
    } catch (e) {
      console.error("Failed to convert image to base64 for AI:", e);
    }
  }

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: { parts },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            tags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "List of applicable categories"
            },
            deadline: {
              type: Type.STRING,
              nullable: true,
              description: "ISO 8601 formatted date string if a deadline is found, otherwise null"
            }
          },
          required: ["tags", "deadline"]
        }
      }
    });

    const result = JSON.parse(response.text || '{}');
    return {
      tags: result.tags || ['Personal'],
      deadline: result.deadline || null
    };
  } catch (e: any) {
    console.error("Gemini API Error:", e);
    if (e.message?.includes('fetch')) {
      console.error("This 'Failed to fetch' error often means the API key is invalid or the request was blocked.");
    }
    return { tags: ['Personal'], deadline: null };
  }
}

export async function smartSearch(query: string, notes: { content: string, created_at: string }[]): Promise<string> {
  const notesContext = notes.map(n => `[${n.created_at}] ${n.content}`).join('\n---\n');
  
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `You are a helpful assistant searching through a user's private notes. 
    Based on the notes below, answer the user's question: "${query}"
    If the answer isn't in the notes, say you couldn't find that information.
    
    Notes:
    ${notesContext}`,
  });

  return response.text || "I couldn't find an answer to that in your notes.";
}

export async function summarizeNotes(notes: { content: string, tags: string[], created_at: string }[]): Promise<string> {
  if (notes.length === 0) return "No notes to summarize.";
  
  const notesContext = notes.map(n => `[${n.created_at}] ${n.content}`).join('\n---\n');
  const category = notes[0].tags[0] || "General";

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `You are a helpful assistant. Summarize the following notes from the category "${category}". 
    Provide a concise, bulleted recap of the main points, tasks, or events mentioned.
    Keep it clear and easy to read on a mobile device.
    
    Notes:
    ${notesContext}`,
  });

  return response.text || "I couldn't generate a summary for these notes.";
}
