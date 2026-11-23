export interface Student {
  id: string;
  nis: string;
  name: string;
  className: string;
  group: string; // e.g. 'Kelompok 1'
  attendanceNo?: string; // No Absen (1..40)
  gender?: string; // L / P
  email?: string;
  status: 'Aktif' | 'Nonaktif';
  createdAt?: string;
}

export type TabId =
  | 'showcase'
  | 'master'
  | 'tasks'
  | 'students'
  | 'grades'
  | 'calculator'
  | 'spreadsheet'
  | 'cek'
  | 'kelas7'
  | 'pengganti'
  | 'substitute_tasks'
  | 'kuis'
  | 'master_quiz'
  | 'excel'
  | 'master_excel'
  | 'materi'
  | 'praktek'
  | 'student_login'
  | 'student_home';

export type TaskType = 'individu' | 'kelompok';

export interface GroupMember {
  name: string;
  attendanceNo: string; // No Absen
}

export type TaskStatus = 'Selesai' | 'Dalam Peninjauan' | 'Perlu Revisi';

export interface TaskSubmission {
  id: string;
  submittedAt: string; // ISO or 'DD/MM/YYYY HH:mm'
  taskType: TaskType; // 'individu' | 'kelompok'
  className: string; // Kelas e.g. 'Kelas 8D' or 'Kelas 8A'
  
  // Field untuk Tugas Individu
  studentName: string;
  attendanceNo?: string; // No Absen
  studentNis?: string;

  // Field untuk Tugas Kelompok
  group: string; // e.g. 'Kelompok 1' / 'Kelompok 5'
  groupMembers?: GroupMember[]; // Anggota kelompok & No Absen masing-masing
  
  // Detail Karya / Web
  taskTitle: string;
  descriptionOrLink: string;
  screenshotUrl?: string;
  status: TaskStatus;
  updatedAt?: string;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  type: 'task_submitted' | 'sync_success' | 'info';
  read: boolean;
  taskId?: string;
}

export interface SubstituteTaskSubmission {
  id: string;
  submittedAt: string;
  studentName: string;
  attendanceNo: string;
  className: string;
  nis?: string;
  youtubeUrl: string;
  notes?: string;
  status: 'Terkirim' | 'Ditinjau' | 'Selesai';
}

export interface StudentSubstituteTarget {
  id: string;
  studentName: string;
  className: string;
  attendanceNo: string;
  nis: string;
  gender?: string;
  columnGScore: number | string | null;
  hasColumnGScore: boolean;
  hasSubmittedSubstitute: boolean;
  substituteSubmission?: SubstituteTaskSubmission;
}

export interface SheetConfig {
  spreadsheetId: string;
  spreadsheetUrl: string;
  lastSyncedAt: string | null;
  autoSyncIntervalSec: number;
}
