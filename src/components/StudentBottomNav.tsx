import React from 'react';
import {
  BookOpen,
  ClipboardCheck,
  Home,
  UserRound,
  FlaskConical,
} from 'lucide-react';
import type { TabId } from '../types';
import { getStudentSession, getStudentGrade } from '../services/studentSession';

interface StudentBottomNavProps {
  activeTab: TabId;
  onNavigate: (tab: TabId, path?: string) => void;
}

export const StudentBottomNav: React.FC<StudentBottomNavProps> = ({
  activeTab,
  onNavigate,
}) => {
  const session = getStudentSession();
  const grade = session ? getStudentGrade(session.student.className) : null;
  const items: Array<{
    id: TabId;
    label: string;
    path: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'student_home', label: 'Beranda', path: '/', icon: Home },
    { id: 'materi', label: 'Materi', path: `/materi${grade ? `?grade=${grade}` : ''}`, icon: BookOpen },
    { id: 'praktek', label: 'Praktik', path: '/praktek', icon: FlaskConical },
    { id: 'kuis', label: 'Kuis', path: '/kuis', icon: ClipboardCheck },
    { id: 'student_login', label: 'Profil', path: `/login-siswa${grade ? `?grade=${grade}` : ''}`, icon: UserRound },
  ];

  return (
    <nav
      aria-label="Navigasi siswa"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-[72px] bg-[#F2EFEB] border-t-2 border-[#1a1a1a] flex items-stretch px-1 pb-[env(safe-area-inset-bottom)]"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active =
          activeTab === item.id &&
          (item.id !== 'materi' ||
            (typeof window !== 'undefined' &&
              window.location.pathname.startsWith('/materi')));

        return (
          <button
            key={`${item.label}-${item.path}`}
            type="button"
            onClick={() => onNavigate(item.id, item.path)}
            className={`relative flex-1 min-w-0 flex flex-col items-center justify-center gap-1 text-[9px] font-mono-code font-bold uppercase transition-colors ${
              active ? 'text-[#2e59e6]' : 'text-slate-600'
            }`}
          >
            {active && (
              <span className="absolute top-0 h-1 w-8 bg-[#2e59e6]" />
            )}
            <Icon className="h-5 w-5" />
            <span className="truncate max-w-full">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
