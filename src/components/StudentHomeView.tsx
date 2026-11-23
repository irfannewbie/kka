import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  FlaskConical,
  GraduationCap,
  LogIn,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserRound,
} from 'lucide-react';
import { getStudentSession, clearStudentSession } from '../services/studentSession';
import type { QuizAttemptSubmission, InteractiveQuiz } from '../services/quizStore';
import { fetchQuizzesAndSubmissionsFromServer } from '../services/quizStore';
import { getStudentGrade } from '../services/studentSession';

interface StudentHomeViewProps {
  onNavigateMateri: () => void;
  onNavigatePraktek: () => void;
  onNavigateKuis: () => void;
  onNavigateNilai: () => void;
  onNavigateProfile: () => void;
}

export const StudentHomeView: React.FC<StudentHomeViewProps> = ({
  onNavigateMateri,
  onNavigatePraktek,
  onNavigateKuis,
  onNavigateNilai,
  onNavigateProfile,
}) => {
  const session = getStudentSession();
  const [activeQuizzes, setActiveQuizzes] = useState<InteractiveQuiz[]>([]);
  const [submissions, setSubmissions] = useState<QuizAttemptSubmission[]>([]);

  useEffect(() => {
    let mounted = true;
    fetchQuizzesAndSubmissionsFromServer().then((data) => {
      if (!mounted) return;
      const grade = session ? getStudentGrade(session.student.className) : null;
      setActiveQuizzes(
        data.quizzes
          .filter((quiz) =>
            quiz.isActive &&
            (!grade || quiz.gradeLevel === 'ALL' || quiz.gradeLevel === grade)
          )
          .slice(0, 4)
      );
      setSubmissions(data.submissions);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const latestSubmission = useMemo(() => {
    if (!session) return null;
    return submissions.find(
      (submission) =>
        submission.className === session.student.className &&
        Number(submission.attendanceNo) === Number(session.student.attendanceNo)
    ) || null;
  }, [session, submissions]);

  const quickActions = [
    {
      label: 'Materi',
      detail: 'Pelajaran & bahan belajar',
      icon: BookOpen,
      action: onNavigateMateri,
      tone: 'bg-blue-100 text-blue-800 border-blue-500',
    },
    {
      label: 'Ruang Praktik',
      detail: 'Excel, koding, dokumen',
      icon: FlaskConical,
      action: onNavigatePraktek,
      tone: 'bg-emerald-100 text-emerald-800 border-emerald-500',
    },
    {
      label: 'Kuis',
      detail: 'PIN atau ruang live',
      icon: ClipboardCheck,
      action: onNavigateKuis,
      tone: 'bg-amber-100 text-amber-900 border-amber-500',
    },
    {
      label: 'Nilai',
      detail: 'Status tugas & asesmen',
      icon: GraduationCap,
      action: onNavigateNilai,
      tone: 'bg-violet-100 text-violet-900 border-violet-500',
    },
  ];

  return (
    <div className="space-y-5 font-mono-code">
      <section className="bg-[#1a1a1a] text-white border-2 border-[#1a1a1a] shadow-[5px_5px_0px_#2e59e6] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              Portal Pembelajaran Siswa
            </div>
            <h1 className="mt-2 text-xl sm:text-3xl font-black leading-tight">
              {session ? `Halo, ${session.student.name}` : 'Selamat Belajar di SISWAHUB'}
            </h1>
            <p className="mt-2 max-w-xl text-xs leading-relaxed text-slate-300">
              {session
                ? `${session.student.className} · Absen ${String(session.student.attendanceNo).padStart(2, '0')} · NIPD ${session.student.nis}`
                : 'Masuk untuk membuka profil, kuis live, dan riwayat pembelajaran.'}
            </p>
          </div>

          {session ? (
            <button
              type="button"
              onClick={onNavigateProfile}
              className="shrink-0 px-4 py-3 bg-white text-[#1a1a1a] border-2 border-white text-xs font-black flex items-center justify-center gap-2"
            >
              <UserRound className="h-4 w-4" />
              LIHAT PROFIL
            </button>
          ) : (
            <button
              type="button"
              onClick={onNavigateProfile}
              className="shrink-0 px-4 py-3 bg-emerald-500 text-[#1a1a1a] border-2 border-white text-xs font-black flex items-center justify-center gap-2"
            >
              <LogIn className="h-4 w-4" />
              LOGIN SISWA
            </button>
          )}
        </div>
      </section>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {quickActions.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={item.action}
              className="min-h-[118px] bg-white border-2 border-[#1a1a1a] p-3 sm:p-4 text-left shadow-[3px_3px_0px_#1a1a1a] hover:-translate-y-0.5 transition-transform"
            >
              <div className={`inline-flex h-9 w-9 items-center justify-center border ${item.tone}`}>
                <Icon className="h-4 w-4" />
              </div>
              <div className="mt-3 text-xs sm:text-sm font-black text-[#1a1a1a]">
                {item.label}
              </div>
              <div className="mt-1 font-sans text-[10px] sm:text-xs text-slate-600">
                {item.detail}
              </div>
            </button>
          );
        })}
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white border-2 border-[#1a1a1a] shadow-[4px_4px_0px_#1a1a1a]">
          <div className="px-4 py-3 border-b-2 border-[#1a1a1a] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#2e59e6]" />
              <h2 className="text-xs font-black uppercase">Kuis Aktif</h2>
            </div>
            <button type="button" onClick={onNavigateKuis} className="text-[10px] font-bold text-[#2e59e6] flex items-center gap-1">
              LIHAT SEMUA <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          {activeQuizzes.length === 0 ? (
            <div className="p-5 text-xs text-slate-600">Belum ada kuis aktif saat ini.</div>
          ) : (
            <div className="divide-y divide-slate-200">
              {activeQuizzes.map((quiz) => (
                <button
                  key={quiz.id}
                  type="button"
                  onClick={onNavigateKuis}
                  className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-[#F2EFEB]"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-[#1a1a1a]">{quiz.title}</div>
                    <div className="mt-1 text-[10px] text-slate-500">
                      PIN {quiz.tokenPin} · {quiz.subject}
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[#2e59e6]" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-white border-2 border-[#1a1a1a] shadow-[4px_4px_0px_#1a1a1a]">
          <div className="px-4 py-3 border-b-2 border-[#1a1a1a] flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-600" />
            <h2 className="text-xs font-black uppercase">Hasil Terakhir</h2>
          </div>
          {latestSubmission ? (
            <div className="p-4">
              <div className="text-3xl font-black text-[#2e59e6]">
                {latestSubmission.finalScore}
                <span className="text-sm text-slate-500"> / 100</span>
              </div>
              <div className="mt-2 text-xs font-bold text-[#1a1a1a] line-clamp-2">
                {latestSubmission.quizTitle}
              </div>
            </div>
          ) : (
            <div className="p-4 text-xs text-slate-600">
              Belum ada hasil kuis untuk identitas ini.
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
