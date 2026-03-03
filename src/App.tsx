import React, { useState, useEffect, useRef } from 'react';
import { supabase, isConfigured } from './lib/supabase';
import { categorizeNote, smartSearch, summarizeNotes } from './lib/gemini';
import { Note } from './types';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import imageCompression from 'browser-image-compression';
import { 
  Search, 
  Plus, 
  LogOut, 
  Tag, 
  Calendar, 
  Loader2, 
  MessageSquare,
  Shield,
  User,
  Lock,
  ChevronRight,
  Mic,
  MicOff,
  Pin,
  Trash2,
  Undo,
  Download,
  Filter,
  AlertCircle,
  ExternalLink,
  CheckSquare,
  Square,
  Sparkles,
  X,
  Clock,
  RotateCcw,
  Image as ImageIcon
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Speech Recognition Types
declare global {
  interface Window {
    SpeechRecognition: any;
    webkitSpeechRecognition: any;
  }
}

const AVAILABLE_TAGS = ['Math', 'Science', 'Daughter', 'Personal', 'Home', '3rd Grade'];

export default function App() {
  const [session, setSession] = useState<any>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [newNote, setNewNote] = useState('');
  const [newNoteDeadline, setNewNoteDeadline] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [isChecklistMode, setIsChecklistMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResult, setSearchResult] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSearchListening, setIsSearchListening] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');
  const [editingDeadline, setEditingDeadline] = useState<string>('');
  const [editingTagsNoteId, setEditingTagsNoteId] = useState<string | null>(null);
  const [editingTags, setEditingTags] = useState<string[]>([]);
  const [isUpdating, setIsUpdating] = useState(false);
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [lastDeletedNote, setLastDeletedNote] = useState<Note | null>(null);
  const [showUndoToast, setShowUndoToast] = useState(false);
  const [filterTag, setFilterTag] = useState<string>('All');
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [summaryResult, setSummaryResult] = useState<string | null>(null);
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);
  const [isDeletingBulk, setIsDeletingBulk] = useState(false);
  const [showBulkConfirm, setShowBulkConfirm] = useState(false);

  // Auth State
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!isConfigured) {
      setLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) fetchNotes(session.user.id);
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session) fetchNotes(session.user.id);
      else setNotes([]);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // Voice Recognition Logic
  const toggleListening = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    
    if (!SpeechRecognition) {
      alert("Your browser doesn't support voice recognition. Try Chrome or Safari!");
      return;
    }

    if (isListening) {
      setIsListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onerror = (event: any) => {
      console.error('Speech recognition error:', event.error);
      setIsListening(false);
    };

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setNewNote(prev => prev ? `${prev} ${transcript}` : transcript);
    };

    recognition.start();
  };

  const toggleSearchListening = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    
    if (!SpeechRecognition) {
      alert("Your browser doesn't support voice recognition. Try Chrome or Safari!");
      return;
    }

    if (isSearchListening) {
      setIsSearchListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onstart = () => setIsSearchListening(true);
    recognition.onend = () => setIsSearchListening(false);
    recognition.onerror = (event: any) => {
      console.error('Speech recognition error:', event.error);
      setIsSearchListening(false);
    };

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setSearchQuery(prev => prev ? `${prev} ${transcript}` : transcript);
    };

    recognition.start();
  };

  async function fetchNotes(userId: string) {
    if (!isConfigured) return;
    const { data, error } = await supabase
      .from('notes')
      .select('*')
      .eq('user_id', userId)
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) console.error('Error fetching notes:', error);
    else setNotes(data || []);
  }

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    if (!isConfigured) return;
    setAuthError(null);
    setAuthSuccess(null);
    setLoading(true);

    try {
      if (authMode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          if (error.message === 'Invalid login credentials') {
            throw new Error('Invalid email or password. If you haven\'t created an account yet, please switch to Sign Up.');
          }
          throw error;
        }
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        if (data.user && data.session) {
          setAuthSuccess('Account created successfully!');
        } else if (data.user) {
          setAuthSuccess('Signup successful! Please check your email for a confirmation link.');
        }
      }
    } catch (err: any) {
      let msg = err.message;
      if (msg.includes('fetch')) {
        msg = "Network error (Failed to fetch). This usually means your Supabase URL is incorrect, your internet is down, or the request was blocked by a firewall/CORS.";
      }
      setAuthError(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleImageSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    // Compression options
    const options = {
      maxSizeMB: 0.2, // Max 200KB
      maxWidthOrHeight: 1200,
      useWebWorker: true,
      fileType: 'image/webp' as any
    };

    try {
      const compressedFile = await imageCompression(file, options);
      setSelectedImage(compressedFile);
      setImagePreview(URL.createObjectURL(compressedFile));
    } catch (error) {
      console.error('Error compressing image:', error);
    }
  }

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    const hasContent = newNote.trim() || selectedImage;
    if (!hasContent || !session || !isConfigured) return;

    setIsSaving(true);
    try {
      console.log('Starting note save process...', { hasText: !!newNote.trim(), hasImage: !!selectedImage });
      let imageUrl = null;
      if (selectedImage) {
        console.log('Uploading image to Supabase storage...');
        const fileExt = 'webp';
        const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}.${fileExt}`;
        const filePath = `${session.user.id}/${fileName}`;

        const { error: uploadError } = await supabase.storage
          .from('note-images')
          .upload(filePath, selectedImage);

        if (uploadError) {
          console.error('Supabase Storage Upload Error:', uploadError);
          throw new Error(`Image upload failed: ${uploadError.message}. Make sure the 'note-images' bucket exists and is public.`);
        }

        const { data: { publicUrl } } = supabase.storage
          .from('note-images')
          .getPublicUrl(filePath);
        
        imageUrl = publicUrl;
        console.log('Image uploaded successfully:', imageUrl);
      }

      const currentTime = new Date().toLocaleString();
      console.log('Categorizing note with AI...');
      const { tags, deadline: aiDeadline } = await categorizeNote(newNote, currentTime, selectedImage);
      console.log('AI Categorization complete:', { tags, aiDeadline });
      
      // Use manual deadline if set, otherwise use AI suggested one
      const finalDeadline = newNoteDeadline || aiDeadline;

      console.log('Inserting note into database...');
      const { data, error } = await supabase
        .from('notes')
        .insert([
          { 
            content: newNote, 
            user_id: session.user.id,
            tags,
            deadline: finalDeadline,
            image_url: imageUrl,
            is_pinned: false,
            is_checklist: isChecklistMode,
            checklist_data: []
          }
        ])
        .select();

      if (error) {
        console.error('Supabase Database Insert Error:', error);
        throw error;
      }
      
      console.log('Note saved successfully!');
      setNotes([data[0], ...notes]);
      setNewNote('');
      setNewNoteDeadline('');
      setSelectedImage(null);
      setImagePreview(null);
      setIsChecklistMode(false);
    } catch (err: any) {
      console.error('Error saving note:', err);
      let msg = err.message || 'Unknown error';
      
      if (msg.includes('row-level security policy')) {
        msg = "Supabase Storage Permission Error: You need to add a storage policy to allow uploads.\n\n" +
              "FIX: Go to Supabase -> SQL Editor and run:\n\n" +
              "CREATE POLICY \"Allow authenticated uploads\" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'note-images' AND auth.role() = 'authenticated');";
      } else if (msg.includes('fetch')) {
        msg = "Network error (Failed to fetch). This usually means your Supabase URL is incorrect, your internet is down, or the request was blocked by a firewall/CORS.";
      }
      
      alert(`Failed to save note: ${msg}`);
    } finally {
      setIsSaving(false);
    }
  }

  async function handleSuggestDeadline() {
    if (!newNote.trim()) return;
    
    setIsSaving(true); // Reusing saving state for loading indicator
    try {
      const currentTime = new Date().toLocaleString();
      const { deadline } = await categorizeNote(newNote, currentTime, selectedImage);
      if (deadline) {
        // Convert ISO to YYYY-MM-DD for input[type="date"]
        const date = new Date(deadline).toISOString().split('T')[0];
        setNewNoteDeadline(date);
      }
    } catch (err) {
      console.error('Error suggesting deadline:', err);
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteNote(id: string) {
    if (!isConfigured) return;
    const noteToDelete = notes.find(n => n.id === id);
    if (!noteToDelete) return;

    // Cleanup image from storage if it exists
    if (noteToDelete.image_url) {
      try {
        // Extract path from public URL
        // URL format: https://[project].supabase.co/storage/v1/object/public/note-images/[path]
        const urlParts = noteToDelete.image_url.split('/note-images/');
        if (urlParts.length > 1) {
          const filePath = urlParts[1];
          await supabase.storage.from('note-images').remove([filePath]);
        }
      } catch (err) {
        console.error('Error deleting image from storage:', err);
      }
    }

    const { error } = await supabase
      .from('notes')
      .delete()
      .eq('id', id);

    if (error) {
      console.error('Error deleting note:', error);
    } else {
      setLastDeletedNote(noteToDelete);
      setShowUndoToast(true);
      setNotes(notes.filter(n => n.id !== id));
      
      // Auto-hide toast after 6 seconds
      setTimeout(() => {
        setShowUndoToast(prev => {
          // Only hide if it's the same note we're talking about
          // (This is a simple version, could be more robust)
          return false;
        });
      }, 6000);
    }
  }

  async function handleUndoDelete() {
    if (!lastDeletedNote || !isConfigured) return;

    const { data, error } = await supabase
      .from('notes')
      .insert([
        { 
          id: lastDeletedNote.id,
          content: lastDeletedNote.content, 
          user_id: lastDeletedNote.user_id,
          tags: lastDeletedNote.tags,
          deadline: lastDeletedNote.deadline,
          image_url: lastDeletedNote.image_url,
          is_pinned: lastDeletedNote.is_pinned,
          is_checklist: lastDeletedNote.is_checklist,
          checklist_data: lastDeletedNote.checklist_data,
          created_at: lastDeletedNote.created_at
        }
      ])
      .select();

    if (error) {
      console.error('Error undoing delete:', error);
    } else {
      if (data) {
        setNotes(prev => {
          const updated = [...prev, data[0] as Note];
          return updated.sort((a, b) => {
            if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
            return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
          });
        });
      }
      setShowUndoToast(false);
      setLastDeletedNote(null);
    }
  }

  async function handleToggleChecklistItem(note: Note, index: number) {
    if (!isConfigured) return;
    
    const currentChecked = note.checklist_data || [];
    const newChecked = currentChecked.includes(index)
      ? currentChecked.filter(i => i !== index)
      : [...currentChecked, index];

    const { error } = await supabase
      .from('notes')
      .update({ checklist_data: newChecked })
      .eq('id', note.id);

    if (error) {
      console.error('Error updating checklist item:', error);
      alert(`Failed to update checklist: ${error.message}`);
    } else {
      setNotes(prev => prev.map(n => n.id === note.id ? { ...n, checklist_data: newChecked } : n));
    }
  }

  async function handleUpdateNote(id: string) {
    if (!isConfigured || !editingContent.trim()) return;
    setIsUpdating(true);
    
    try {
      const { error } = await supabase
        .from('notes')
        .update({ 
          content: editingContent,
          deadline: editingDeadline || null
        })
        .eq('id', id);

      if (error) throw error;
      
      setNotes(notes.map(n => n.id === id ? { ...n, content: editingContent, deadline: editingDeadline || null } : n));
      setEditingNoteId(null);
      setEditingDeadline('');
    } catch (err) {
      console.error('Error updating note:', err);
    } finally {
      setIsUpdating(false);
    }
  }

  async function handleBulkDelete() {
    if (!isConfigured || selectedNoteIds.length === 0) return;
    setIsDeletingBulk(true);
    
    try {
      const notesToDelete = notes.filter(n => selectedNoteIds.includes(n.id));
      
      // Cleanup images from storage
      for (const note of notesToDelete) {
        if (note.image_url) {
          try {
            const urlParts = note.image_url.split('/note-images/');
            if (urlParts.length > 1) {
              const filePath = urlParts[1];
              await supabase.storage.from('note-images').remove([filePath]);
            }
          } catch (err) {
            console.error('Error deleting image from storage:', err);
          }
        }
      }

      const { error } = await supabase
        .from('notes')
        .delete()
        .in('id', selectedNoteIds);

      if (error) throw error;

      setNotes(notes.filter(n => !selectedNoteIds.includes(n.id)));
      setSelectedNoteIds([]);
      setShowBulkConfirm(false);
    } catch (err) {
      console.error('Error bulk deleting notes:', err);
      alert('Failed to delete some notes. Please try again.');
    } finally {
      setIsDeletingBulk(false);
    }
  }

  async function handleUpdateTags(id: string, newTags: string[]) {
    if (!isConfigured) return;
    setIsUpdating(true);
    try {
      const { error } = await supabase
        .from('notes')
        .update({ tags: newTags })
        .eq('id', id);

      if (error) throw error;
      setNotes(notes.map(n => n.id === id ? { ...n, tags: newTags as any } : n));
      setEditingTagsNoteId(null);
    } catch (err) {
      console.error('Error updating tags:', err);
    } finally {
      setIsUpdating(false);
    }
  }

  const handleExportPDF = () => {
    const doc = new jsPDF();
    const filteredNotes = filterTag === 'All' 
      ? notes 
      : notes.filter(n => n.tags.includes(filterTag));

    // Add Title
    doc.setFontSize(20);
    doc.setTextColor(40);
    doc.text('Smart Notes Export', 14, 22);
    
    doc.setFontSize(11);
    doc.setTextColor(100);
    doc.text(`Generated on: ${new Date().toLocaleString()}`, 14, 30);
    doc.text(`Category Filter: ${filterTag}`, 14, 36);

    const tableData = filteredNotes.map(note => [
      note.tags.join(', '),
      note.content,
      note.deadline ? new Date(note.deadline).toLocaleDateString() : '-',
      new Date(note.created_at).toLocaleString(),
      note.is_pinned ? 'Yes' : 'No'
    ]);

    autoTable(doc, {
      startY: 45,
      head: [['Category', 'Content', 'Deadline', 'Date Created', 'Pinned']],
      body: tableData,
      theme: 'striped',
      headStyles: { fillColor: [24, 24, 27] }, // zinc-900
      styles: { fontSize: 9, cellPadding: 5 },
      columnStyles: {
        0: { cellWidth: 25 },
        1: { cellWidth: 'auto' },
        2: { cellWidth: 25 },
        3: { cellWidth: 35 },
        4: { cellWidth: 15 }
      }
    });

    doc.save(`smart-notes-${filterTag.toLowerCase()}-${new Date().toISOString().split('T')[0]}.pdf`);
  };

  async function handleTogglePin(note: Note) {
    if (!isConfigured) return;
    const newPinnedStatus = !note.is_pinned;
    
    const { error } = await supabase
      .from('notes')
      .update({ is_pinned: newPinnedStatus })
      .eq('id', note.id);

    if (error) {
      console.error('Error toggling pin:', error);
    } else {
      setNotes(prev => {
        const updated = prev.map(n => n.id === note.id ? { ...n, is_pinned: newPinnedStatus } : n);
        // Re-sort: Pinned first, then by date
        return updated.sort((a, b) => {
          if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        });
      });
    }
  }

  async function handleSmartSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    setIsSearching(true);
    try {
      const result = await smartSearch(searchQuery, notes);
      setSearchResult(result);
      setSearchQuery(''); // Clear the input after success
    } catch (err) {
      console.error('Search error:', err);
    } finally {
      setIsSearching(false);
    }
  }

  async function handleSummarize() {
    if (filterTag === 'All') return;
    
    setIsSummarizing(true);
    try {
      const filteredNotes = notes.filter(n => n.tags.includes(filterTag));
      const summary = await summarizeNotes(filteredNotes);
      setSummaryResult(summary);
    } catch (err) {
      console.error('Summarization error:', err);
    } finally {
      setIsSummarizing(false);
    }
  }

  const getCategoryColor = (tag: string) => {
    switch (tag) {
      case 'Math':
        return {
          bg: 'bg-emerald-50/50',
          border: 'border-emerald-100',
          tagBg: 'bg-emerald-100 text-emerald-700',
          stripe: 'bg-emerald-500'
        };
      case 'Science':
        return {
          bg: 'bg-blue-50/50',
          border: 'border-blue-100',
          tagBg: 'bg-blue-100 text-blue-700',
          stripe: 'bg-blue-500'
        };
      case 'Daughter':
        return {
          bg: 'bg-purple-50/50',
          border: 'border-purple-100',
          tagBg: 'bg-purple-100 text-purple-700',
          stripe: 'bg-purple-500'
        };
      case 'Personal':
        return {
          bg: 'bg-orange-50/50',
          border: 'border-orange-100',
          tagBg: 'bg-orange-100 text-orange-700',
          stripe: 'bg-orange-500'
        };
      case 'Home':
        return {
          bg: 'bg-amber-50/50',
          border: 'border-amber-100',
          tagBg: 'bg-amber-100 text-amber-700',
          stripe: 'bg-amber-500'
        };
      case '3rd Grade':
        return {
          bg: 'bg-indigo-50/50',
          border: 'border-indigo-100',
          tagBg: 'bg-indigo-100 text-indigo-700',
          stripe: 'bg-indigo-500'
        };
      default:
        return {
          bg: 'bg-zinc-50/50',
          border: 'border-zinc-100',
          tagBg: 'bg-zinc-100 text-zinc-700',
          stripe: 'bg-zinc-400'
        };
    }
  };

  if (!isConfigured) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 p-4">
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-lg bg-white rounded-3xl shadow-xl shadow-zinc-200/50 border border-zinc-100 p-8"
        >
          <div className="flex flex-col items-center mb-8">
            <div className="w-16 h-16 bg-amber-50 rounded-2xl flex items-center justify-center mb-4">
              <AlertCircle className="text-amber-500 w-8 h-8" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">Configuration Required</h1>
            <p className="text-zinc-500 text-center mt-2">
              To use QuickNotes AI, you need to connect your Supabase project.
            </p>
          </div>

          <div className="space-y-6">
            <div className="bg-zinc-50 rounded-2xl p-6 border border-zinc-100">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400 mb-4">Steps to Setup</h2>
              <ol className="space-y-4 text-sm text-zinc-600">
                <li className="flex gap-3">
                  <span className="flex-shrink-0 w-6 h-6 bg-zinc-900 text-white rounded-full flex items-center justify-center text-[10px] font-bold">1</span>
                  <span>Open the <b>Secrets</b> panel in the AI Studio sidebar.</span>
                </li>
                <li className="flex gap-3">
                  <span className="flex-shrink-0 w-6 h-6 bg-zinc-900 text-white rounded-full flex items-center justify-center text-[10px] font-bold">2</span>
                  <span>Add <b>VITE_SUPABASE_URL</b> and <b>VITE_SUPABASE_ANON_KEY</b>.</span>
                </li>
                <li className="flex gap-3">
                  <span className="flex-shrink-0 w-6 h-6 bg-zinc-900 text-white rounded-full flex items-center justify-center text-[10px] font-bold">3</span>
                  <span>Refresh this page once the secrets are saved.</span>
                </li>
                <li className="flex gap-3">
                  <span className="flex-shrink-0 w-6 h-6 bg-zinc-900 text-white rounded-full flex items-center justify-center text-[10px] font-bold">4</span>
                  <span>Run the SQL in Supabase SQL Editor to allow image uploads (see documentation or error alerts).</span>
                </li>
              </ol>
            </div>

            <a 
              href="https://supabase.com" 
              target="_blank" 
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 w-full py-3 text-zinc-500 hover:text-zinc-900 transition-colors text-sm font-medium"
            >
              Go to Supabase Dashboard <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        </motion.div>
      </div>
    );
  }

  if (loading && !session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50">
        <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 p-4">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md bg-white rounded-3xl shadow-xl shadow-zinc-200/50 border border-zinc-100 p-8"
        >
          <div className="flex flex-col items-center mb-8">
            <div className="w-12 h-12 bg-zinc-900 rounded-2xl flex items-center justify-center mb-4">
              <Shield className="text-white w-6 h-6" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">QuickNotes AI</h1>
            <p className="text-zinc-500 text-sm mt-1">Secure, private, and intelligent.</p>
          </div>

          <form onSubmit={handleAuth} className="space-y-4">
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400 ml-1">Email</label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
                <input 
                  type="email" 
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-zinc-900/5 focus:border-zinc-900 transition-all"
                  placeholder="name@example.com"
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400 ml-1">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
                <input 
                  type="password" 
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-zinc-900/5 focus:border-zinc-900 transition-all"
                  placeholder="••••••••"
                  required
                />
              </div>
            </div>

            {authError && (
              <div className="p-3 bg-red-50 border border-red-100 rounded-xl">
                <p className="text-red-600 text-xs text-center font-medium">{authError}</p>
              </div>
            )}

            {authSuccess && (
              <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl">
                <p className="text-emerald-600 text-xs text-center font-medium">{authSuccess}</p>
              </div>
            )}

            <button 
              type="submit"
              disabled={loading}
              className="w-full bg-zinc-900 text-white py-3 rounded-xl font-medium hover:bg-zinc-800 transition-colors flex items-center justify-center gap-2"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : (authMode === 'login' ? 'Sign In' : 'Create Account')}
            </button>
          </form>

          <div className="mt-6 text-center">
            <button 
              onClick={() => {
                setAuthMode(authMode === 'login' ? 'signup' : 'login');
                setAuthError(null);
                setAuthSuccess(null);
              }}
              className="text-sm text-zinc-500 hover:text-zinc-900 transition-colors"
            >
              {authMode === 'login' ? "Don't have an account? Sign up" : "Already have an account? Sign in"}
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 pb-20">
      {/* Header */}
      <header className="sticky top-0 z-10 bg-white/80 backdrop-blur-md border-bottom border-zinc-100">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-zinc-900 rounded-lg flex items-center justify-center">
              <Shield className="text-white w-4 h-4" />
            </div>
            <span className="font-semibold tracking-tight">QuickNotes AI</span>
          </div>
          <button 
            onClick={() => supabase.auth.signOut()}
            className="p-2 text-zinc-400 hover:text-zinc-900 transition-colors"
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8 space-y-8">
        {/* Smart Search */}
        <section className="bg-white rounded-3xl p-6 shadow-sm border border-zinc-100">
          <form onSubmit={handleSmartSearch} className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-zinc-400" />
            <input 
              type="text" 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ask AI: 'When is the math test?'"
              className="w-full pl-12 pr-28 py-4 bg-zinc-50 border border-zinc-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-zinc-900/5 focus:border-zinc-900 transition-all"
            />
            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
              <button 
                type="button"
                onClick={toggleSearchListening}
                className={cn(
                  "p-2 rounded-xl transition-all flex items-center justify-center",
                  isSearchListening 
                    ? "bg-red-500 text-white animate-pulse" 
                    : "text-zinc-400 hover:text-zinc-600 hover:bg-zinc-100"
                )}
                title={isSearchListening ? "Stop Listening" : "Start Voice Search"}
              >
                {isSearchListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <button 
                type="submit"
                disabled={isSearching || !searchQuery.trim()}
                className="bg-zinc-900 text-white px-4 py-2 rounded-xl text-sm font-medium disabled:opacity-50"
              >
                {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Ask'}
              </button>
            </div>
          </form>

          <AnimatePresence>
            {searchResult && (
              <motion.div 
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="mt-4 p-6 bg-zinc-900 text-zinc-100 rounded-[24px] text-sm leading-relaxed relative shadow-xl border border-white/5"
              >
                <div className="flex items-start gap-4">
                  <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center flex-shrink-0">
                    <Sparkles className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="flex-1 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">AI Response</span>
                      <button 
                        onClick={() => setSearchResult(null)}
                        className="p-1 hover:bg-white/10 rounded-lg transition-colors"
                      >
                        <X className="w-4 h-4 text-zinc-500" />
                      </button>
                    </div>
                    <p className="text-zinc-200">{searchResult}</p>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* Add Note */}
        <section>
          <form onSubmit={handleAddNote} className="bg-white border border-zinc-200 rounded-3xl shadow-sm overflow-hidden relative">
            {imagePreview && (
              <div className="p-4 border-b border-zinc-100 bg-zinc-50/50 flex items-center gap-4 group">
                <div className="relative">
                  <img 
                    src={imagePreview} 
                    alt="Preview" 
                    className="w-16 h-16 object-cover rounded-xl border border-zinc-200 shadow-sm"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedImage(null);
                      setImagePreview(null);
                    }}
                    className="absolute -top-2 -right-2 bg-red-500 text-white p-1 rounded-full shadow-sm hover:bg-red-600 transition-colors"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
                <div className="flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">Image Attached</p>
                  <p className="text-xs text-zinc-500 truncate max-w-[200px]">{selectedImage?.name}</p>
                </div>
              </div>
            )}
            <div className="relative">
              <textarea 
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="Type a new note..."
                className="w-full p-6 bg-transparent focus:outline-none min-h-[140px] resize-none text-zinc-800"
              />
              <div className="absolute bottom-4 right-4 flex items-center gap-2">
              <div className="flex items-center gap-1 bg-zinc-100 p-1 rounded-xl border border-zinc-200">
                <input 
                  type="date"
                  value={newNoteDeadline}
                  onChange={(e) => setNewNoteDeadline(e.target.value)}
                  className="bg-transparent text-[10px] font-bold uppercase tracking-widest text-zinc-600 focus:outline-none px-2 py-1"
                />
                <button 
                  type="button"
                  onClick={handleSuggestDeadline}
                  disabled={isSaving || !newNote.trim()}
                  className="p-1.5 hover:bg-zinc-200 rounded-lg text-zinc-500 transition-colors disabled:opacity-50"
                  title="AI Suggest Deadline"
                >
                  <Sparkles className="w-3 h-3" />
                </button>
              </div>
              <button 
                type="button"
                onClick={() => setIsChecklistMode(!isChecklistMode)}
                className={cn(
                  "p-2 rounded-xl transition-all flex items-center justify-center",
                  isChecklistMode 
                    ? "bg-zinc-900 text-white shadow-lg shadow-zinc-900/20" 
                    : "bg-zinc-100 text-zinc-500 hover:bg-zinc-200"
                )}
                title={isChecklistMode ? "Disable Checklist Mode" : "Enable Checklist Mode"}
              >
                <CheckSquare className={cn("w-4 h-4", isChecklistMode && "animate-pulse")} />
              </button>
              <button 
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={cn(
                  "p-2 rounded-xl transition-all flex items-center justify-center",
                  imagePreview 
                    ? "bg-emerald-500 text-white shadow-lg shadow-emerald-500/20" 
                    : "bg-zinc-100 text-zinc-500 hover:bg-zinc-200"
                )}
                title="Add Image"
              >
                <ImageIcon className="w-4 h-4" />
              </button>
              <input 
                type="file"
                ref={fileInputRef}
                onChange={handleImageSelect}
                accept="image/*"
                className="hidden"
              />
              <button 
                type="button"
                onClick={toggleListening}
                className={cn(
                  "p-2 rounded-xl transition-all flex items-center justify-center",
                  isListening 
                    ? "bg-red-500 text-white animate-pulse" 
                    : "bg-zinc-100 text-zinc-500 hover:bg-zinc-200"
                )}
                title={isListening ? "Stop Listening" : "Start Voice Typing"}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <button 
                type="button"
                onClick={() => {
                  setNewNote('');
                  setNewNoteDeadline('');
                  setIsChecklistMode(false);
                }}
                className="p-2 rounded-xl bg-zinc-100 text-zinc-500 hover:bg-zinc-200 transition-all flex items-center justify-center"
                title="Clear Note"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button 
                type="submit"
                disabled={isSaving || (!newNote.trim() && !selectedImage)}
                className="bg-zinc-900 text-white px-6 py-2 rounded-xl font-medium flex items-center gap-2 hover:bg-zinc-800 transition-colors disabled:opacity-50"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Plus className="w-4 h-4" /> Save</>}
              </button>
            </div>
          </div>
        </form>
      </section>

        {/* Note List */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-2">
            <div className="flex items-center gap-3">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">Recent Notes</h2>
              <span className="text-[10px] font-bold bg-zinc-100 text-zinc-500 px-2 py-0.5 rounded-full uppercase tracking-widest">
                {notes.length} total
              </span>
              {selectedNoteIds.length > 0 && (
                <div className="flex items-center gap-2 ml-4 animate-in fade-in slide-in-from-left-2">
                  <span className="text-[10px] font-bold text-zinc-900 uppercase tracking-widest">
                    {selectedNoteIds.length} selected
                  </span>
                  <button 
                    onClick={() => setShowBulkConfirm(true)}
                    className="flex items-center gap-2 bg-red-50 text-red-600 px-3 py-1 rounded-lg text-[10px] font-bold uppercase tracking-widest hover:bg-red-100 transition-all border border-red-100"
                  >
                    <Trash2 className="w-3 h-3" />
                    Delete Selected
                  </button>
                  <button 
                    onClick={() => setSelectedNoteIds([])}
                    className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest hover:text-zinc-600 px-2"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
            
            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:flex-none">
                <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400" />
                <select 
                  value={filterTag}
                  onChange={(e) => setFilterTag(e.target.value)}
                  className="pl-9 pr-8 py-2 bg-white border border-zinc-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-zinc-900/5 focus:border-zinc-900 appearance-none cursor-pointer"
                >
                  <option value="All">All Categories</option>
                  <option value="Math">Math</option>
                  <option value="Science">Science</option>
                  <option value="Daughter">Daughter</option>
                  <option value="Personal">Personal</option>
                  <option value="Home">Home</option>
                  <option value="3rd Grade">3rd Grade</option>
                </select>
                <ChevronRight className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400 rotate-90 pointer-events-none" />
              </div>

              <button 
                onClick={handleExportPDF}
                className="flex items-center gap-2 bg-zinc-900 text-white px-4 py-2 rounded-xl text-xs font-semibold hover:bg-zinc-800 transition-all shadow-sm"
              >
                <Download className="w-3.5 h-3.5" />
                Export PDF
              </button>

              {filterTag !== 'All' && (
                <button 
                  onClick={handleSummarize}
                  disabled={isSummarizing || notes.filter(n => n.tags.includes(filterTag)).length === 0}
                  className="flex items-center gap-2 bg-emerald-600 text-white px-4 py-2 rounded-xl text-xs font-semibold hover:bg-emerald-700 transition-all shadow-sm disabled:opacity-50"
                >
                  {isSummarizing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  Summarize
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AnimatePresence mode="popLayout">
              {notes
                .filter(note => filterTag === 'All' || note.tags.includes(filterTag))
                .map((note) => {
                const colors = getCategoryColor(note.tags[0] || 'Personal');
                return (
                  <motion.div 
                    key={note.id}
                    layout
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className={cn(
                      "group rounded-3xl border transition-all relative overflow-hidden",
                      colors.bg,
                      note.is_checklist ? "border-zinc-900/20 border-dashed" : colors.border,
                      note.is_pinned ? "shadow-md ring-1 ring-zinc-900/10" : "shadow-sm hover:shadow-md",
                      selectedNoteIds.includes(note.id) && "ring-2 ring-zinc-900 ring-offset-2"
                    )}
                  >
                    {/* Checkbox */}
                    <div className="absolute top-4 left-4 z-20">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (selectedNoteIds.includes(note.id)) {
                            setSelectedNoteIds(selectedNoteIds.filter(id => id !== note.id));
                          } else {
                            setSelectedNoteIds([...selectedNoteIds, note.id]);
                          }
                        }}
                        className={cn(
                          "w-5 h-5 rounded-lg border-2 transition-all flex items-center justify-center",
                          selectedNoteIds.includes(note.id) 
                            ? "bg-zinc-900 border-zinc-900 text-white" 
                            : "bg-white/50 border-zinc-200 opacity-0 group-hover:opacity-100"
                        )}
                      >
                        {selectedNoteIds.includes(note.id) && <CheckSquare className="w-3 h-3" />}
                      </button>
                    </div>

                    {/* Sidebar Stripe */}
                    <div className={cn("absolute left-0 top-0 bottom-0 w-1.5", colors.stripe)} />
                    
                    <div className="p-6">
                      <div className="flex items-start justify-between mb-4">
                        <div className="flex items-center gap-2 flex-wrap flex-1">
                          {editingTagsNoteId === note.id ? (
                            <div className="flex items-center gap-2 flex-wrap bg-white/50 p-2 rounded-2xl border border-zinc-200/50 backdrop-blur-sm w-full">
                              {AVAILABLE_TAGS.map((tag) => {
                                const isSelected = editingTags.includes(tag);
                                const tagColors = getCategoryColor(tag);
                                return (
                                  <button
                                    key={tag}
                                    onClick={() => {
                                      if (isSelected) {
                                        setEditingTags(editingTags.filter(t => t !== tag));
                                      } else {
                                        setEditingTags([...editingTags, tag]);
                                      }
                                    }}
                                    className={cn(
                                      "px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all",
                                      isSelected ? tagColors.tagBg : "bg-zinc-100 text-zinc-400 hover:bg-zinc-200"
                                    )}
                                  >
                                    {tag}
                                  </button>
                                );
                              })}
                              <div className="flex items-center gap-1 ml-auto">
                                <button 
                                  onClick={() => handleUpdateTags(note.id, editingTags)}
                                  className="p-1 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                                  title="Save Tags"
                                >
                                  <CheckSquare className="w-4 h-4" />
                                </button>
                                <button 
                                  onClick={() => setEditingTagsNoteId(null)}
                                  className="p-1 text-zinc-400 hover:bg-zinc-100 rounded-lg transition-colors"
                                  title="Cancel"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              {note.tags.map((tag, tIdx) => {
                                const tagColors = getCategoryColor(tag);
                                return (
                                  <div key={tIdx} className={cn(
                                    "px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest",
                                    tagColors.tagBg
                                  )}>
                                    {tag}
                                  </div>
                                );
                              })}
                              {note.is_pinned && (
                                <div className="flex items-center gap-1 text-[10px] font-bold text-zinc-900 uppercase tracking-widest bg-white/50 px-2 py-1 rounded-full border border-zinc-200/50 backdrop-blur-sm">
                                  <Pin className="w-3 h-3 fill-current" />
                                  Pinned
                                </div>
                              )}
                            </>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <button 
                            onClick={() => {
                              setEditingTagsNoteId(note.id);
                              setEditingTags(note.tags);
                            }}
                            className="opacity-0 group-hover:opacity-100 p-1 text-zinc-300 hover:text-zinc-900 transition-all"
                            title="Edit Categories"
                          >
                            <Tag className="w-4 h-4" />
                          </button>
                          <button 
                            onClick={() => handleTogglePin(note)}
                            className={cn(
                              "p-1 transition-all",
                              note.is_pinned ? "text-zinc-900" : "opacity-0 group-hover:opacity-100 text-zinc-300 hover:text-zinc-900"
                            )}
                            title={note.is_pinned ? "Unpin Note" : "Pin Note"}
                          >
                            <Pin className={cn("w-4 h-4", note.is_pinned && "fill-current")} />
                          </button>
                          <button 
                            onClick={() => handleDeleteNote(note.id)}
                            className="opacity-0 group-hover:opacity-100 p-1 text-zinc-300 hover:text-red-500 transition-all"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                    
                    {note.image_url && (
                      <div className="px-6 mb-4">
                        <div className="rounded-2xl overflow-hidden border border-black/5">
                          <img 
                            src={note.image_url} 
                            alt="Note attachment" 
                            className="w-full h-48 object-cover hover:scale-105 transition-transform duration-500 cursor-pointer"
                            onClick={() => window.open(note.image_url!, '_blank')}
                            referrerPolicy="no-referrer"
                          />
                        </div>
                      </div>
                    )}
                    
                    <div className="px-6 pb-6">
                      {editingNoteId === note.id ? (
                        <div className="space-y-3 mb-6">
                          <textarea
                            autoFocus
                            value={editingContent}
                            onChange={(e) => setEditingContent(e.target.value)}
                            className="w-full p-4 bg-white/50 border border-zinc-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-zinc-900/5 focus:border-zinc-900 transition-all min-h-[100px] text-sm leading-relaxed resize-none"
                          />
                          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                            <div className="flex items-center gap-2 bg-white/50 p-1.5 rounded-xl border border-zinc-200/50 backdrop-blur-sm">
                              <Calendar className="w-3.5 h-3.5 text-zinc-400 ml-1" />
                              <input 
                                type="date"
                                value={editingDeadline}
                                onChange={(e) => setEditingDeadline(e.target.value)}
                                className="bg-transparent text-[10px] font-bold uppercase tracking-widest text-zinc-600 focus:outline-none px-2 py-0.5"
                              />
                            </div>
                            <div className="flex items-center gap-2 ml-auto">
                              <button
                                onClick={() => handleUpdateNote(note.id)}
                                disabled={isUpdating || !editingContent.trim()}
                                className="bg-zinc-900 text-white px-4 py-1.5 rounded-xl text-xs font-medium hover:bg-zinc-800 transition-colors disabled:opacity-50 flex items-center gap-2"
                              >
                                {isUpdating ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Save Changes'}
                              </button>
                              <button
                                onClick={() => {
                                  setEditingNoteId(null);
                                  setEditingDeadline('');
                                }}
                                disabled={isUpdating}
                                className="text-zinc-500 px-4 py-1.5 rounded-xl text-xs font-medium hover:bg-zinc-100 transition-colors"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : note.is_checklist ? (
                        <div className="space-y-2 mb-6">
                          {note.content.split('\n').map((line, idx) => {
                            if (!line.trim()) return null;
                            const isChecked = note.checklist_data?.includes(idx);
                            return (
                              <div 
                                key={idx} 
                                className="flex items-center gap-3 group/item cursor-pointer"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleChecklistItem(note, idx);
                                }}
                              >
                                {isChecked ? (
                                  <CheckSquare className="w-4 h-4 text-zinc-900" />
                                ) : (
                                  <Square className="w-4 h-4 text-zinc-300 group-hover/item:text-zinc-400" />
                                )}
                                <span className={cn(
                                  "text-sm transition-all",
                                  isChecked ? "text-zinc-400 line-through" : "text-zinc-800"
                                )}>
                                  {line}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p 
                          onClick={() => {
                            setEditingNoteId(note.id);
                            setEditingContent(note.content);
                            setEditingDeadline(note.deadline || '');
                          }}
                          className="text-zinc-800 text-sm leading-relaxed whitespace-pre-wrap mb-6 cursor-pointer hover:bg-black/5 p-2 -m-2 rounded-xl transition-colors"
                          title="Click to edit"
                        >
                          {note.content}
                        </p>
                      )}
    
                      <div className="flex items-center gap-4 text-[10px] text-zinc-400 font-medium uppercase tracking-wider">
                        <div className="flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {new Date(note.created_at).toLocaleDateString()} • {new Date(note.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </div>
                        {note.deadline && (
                          <div className={cn(
                            "flex items-center gap-1 px-2 py-0.5 rounded-full",
                            new Date(note.deadline) < new Date() 
                              ? "bg-red-100 text-red-600" 
                              : "bg-emerald-100 text-emerald-600"
                          )}>
                            <Clock className="w-3 h-3" />
                            Due: {new Date(note.deadline).toLocaleDateString()}
                          </div>
                        )}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>

          {notes.length === 0 && !loading && (
            <div className="text-center py-20 bg-zinc-100/50 rounded-3xl border border-dashed border-zinc-200">
              <p className="text-zinc-400 text-sm">No notes yet. Start typing above!</p>
            </div>
          )}
        </section>
      </main>

      {/* Undo Toast */}
      <AnimatePresence>
        {showUndoToast && (
          <motion.div
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 50 }}
            className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50"
          >
            <div className="bg-zinc-900 text-white px-6 py-4 rounded-2xl shadow-2xl flex items-center gap-4 border border-white/10 backdrop-blur-xl">
              <div className="flex flex-col max-w-[200px] sm:max-w-xs">
                <span className="text-sm font-medium truncate">
                  "{lastDeletedNote?.content}" deleted
                </span>
                <span className="text-[10px] text-zinc-400 uppercase tracking-widest">Available for 6 seconds</span>
              </div>
              <div className="w-px h-8 bg-white/10" />
              <button
                onClick={handleUndoDelete}
                className="flex items-center gap-2 text-emerald-400 hover:text-emerald-300 transition-colors font-semibold text-sm"
              >
                <Undo className="w-4 h-4" />
                Undo
              </button>
              <button
                onClick={() => setShowUndoToast(false)}
                className="text-zinc-500 hover:text-white transition-colors p-1"
              >
                <ChevronRight className="w-4 h-4 rotate-90" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Bulk Delete Confirmation */}
      <AnimatePresence>
        {showBulkConfirm && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-zinc-900/40 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-white w-full max-w-sm rounded-[32px] shadow-2xl overflow-hidden border border-zinc-100 p-8 text-center"
            >
              <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center mx-auto mb-6">
                <Trash2 className="text-red-500 w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-zinc-900 mb-2">Delete {selectedNoteIds.length} Notes?</h3>
              <p className="text-zinc-500 text-sm mb-8">
                This action cannot be undone. All selected notes and their attachments will be permanently removed.
              </p>
              <div className="flex flex-col gap-3">
                <button
                  onClick={handleBulkDelete}
                  disabled={isDeletingBulk}
                  className="w-full bg-red-500 text-white py-4 rounded-2xl font-bold hover:bg-red-600 transition-all shadow-lg shadow-red-500/20 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isDeletingBulk ? <Loader2 className="w-5 h-5 animate-spin" /> : "Yes, Delete All"}
                </button>
                <button
                  onClick={() => setShowBulkConfirm(false)}
                  disabled={isDeletingBulk}
                  className="w-full bg-zinc-100 text-zinc-600 py-4 rounded-2xl font-bold hover:bg-zinc-200 transition-all"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Summary Modal */}
      <AnimatePresence>
        {summaryResult && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-900/40 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-white w-full max-w-lg rounded-[32px] shadow-2xl overflow-hidden border border-zinc-100"
            >
              <div className="p-6 border-b border-zinc-50 flex items-center justify-between bg-zinc-50/50">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-emerald-600" />
                  <h3 className="font-bold text-zinc-900">AI Summary: {filterTag}</h3>
                </div>
                <button 
                  onClick={() => setSummaryResult(null)}
                  className="p-2 hover:bg-zinc-200 rounded-full transition-colors"
                >
                  <X className="w-5 h-5 text-zinc-400" />
                </button>
              </div>
              <div className="p-8 max-h-[70vh] overflow-y-auto">
                <div className="prose prose-zinc prose-sm max-w-none">
                  <div className="text-zinc-800 leading-relaxed whitespace-pre-wrap">
                    {summaryResult}
                  </div>
                </div>
              </div>
              <div className="p-6 border-t border-zinc-50 bg-zinc-50/50 flex justify-end">
                <button 
                  onClick={() => setSummaryResult(null)}
                  className="bg-zinc-900 text-white px-6 py-2 rounded-xl font-semibold hover:bg-zinc-800 transition-colors"
                >
                  Got it
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
