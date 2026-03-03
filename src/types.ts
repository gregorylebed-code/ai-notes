export type NoteTag = 'Math' | 'Science' | 'Daughter' | 'Personal' | 'Home' | '3rd Grade' | string;

export interface Note {
  id: string;
  user_id: string;
  content: string;
  tags: NoteTag[];
  deadline?: string | null;
  image_url?: string | null;
  is_pinned: boolean;
  is_checklist?: boolean;
  checklist_data?: number[];
  created_at: string;
}
