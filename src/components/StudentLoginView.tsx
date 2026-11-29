import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  GraduationCap,
  KeyRound,
  LogIn,
  LogOut,
  ShieldCheck,
  UserRound,
  RefreshCw,
  BookOpen,
  ClipboardCheck,
  CheckCircle2,
  XCircle,
  AlertCircle,
} from 'lucide-react';
import {
  GRADE_7_CLASSES,
  GRADE_8_CLASSES,
  getStudentsByClass,
} from '../data/studentsAll';
import {
  normalizeClassName,
  saveStudentSession,
  getStudentSession,
  clearStudentSession,
  getStudentGrade,
  type StudentSession,
} from '../services/studentSession';
import {
  DEFAULT_SPREADSHEET_ID,
  fetchStudentAssignmentStatus,
  type StudentTaskCheckItem,
} from '../services/sheetsService';

interface StudentLoginViewProps {
  onLoginSuccess: (session: StudentSession) => void;
  onNavigateHome: () => void;
  onNavigateQuiz: () => void;
}

export const StudentLoginView: React.FC<StudentLoginViewProps> = ({
  onLoginSuccess,
  onNavigateHome,
  onNavigateQuiz,
}) => {
  const initialGrade = (() => {
    const grade = new URLSearchParams(window.location.search).get('grade');
    return grade === '7' ? '7' : '8';
  })();
  const [gradeLevel, setGradeLevel] = useState<'7' | '8'>(initialGrade);
  const [className, setClassName] = useState(
    initialGrade === '7' ? 'Kelas 7E' : 'Kelas 8A'
  );
  const [attendanceNo, setAttendanceNo] = useState('1');
  const [nipd, setNipd] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [activeSession, setActiveSession] = useState<StudentSession | null>(() =>
    getStudentSession()
  );
  const [avatarSeed, setAvatarSeed] = useState(
    () => getStudentSession()?.avatarSeed || getStudentSession()?.student.nis || 'siswa'
  );
  const [taskStatus, setTaskStatus] = useState<StudentTaskCheckItem[]>([]);
  const [isLoadingTasks, setIsLoadingTasks] = useState(false);
  const [taskLoadedAt, setTaskLoadedAt] = useState('');

  const classStudents = getStudentsByClass(className);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      const response = await fetch('/api/students/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          className: normalizeClassName(className),
          attendanceNo,
          nipd,
        }),
      });

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.toLowerCase().includes('json')) {
        throw new Error(
          'Layanan login siswa belum tersedia. Muat ulang halaman beberapa saat lagi atau hubungi guru.'
        );
      }

      let result: {
        success?: boolean;
        message?: string;
        student?: StudentSession['student'];
        token?: string;
        expiresAt?: number;
      };
      try {
        result = await response.json();
      } catch {
        throw new Error(
          'Server login mengirim respons yang tidak valid. Coba lagi beberapa saat atau hubungi guru.'
        );
      }
      if (!response.ok || !result.success || !result.student || !result.token) {
        throw new Error(result.message || 'Gagal masuk. Silakan coba lagi.');
      }

      const session: StudentSession = {
        student: result.student,
        token: result.token,
        expiresAt: result.expiresAt || Date.now() + 6 * 60 * 60 * 1000,
        gradeLevel: getStudentGrade(result.student.className) || gradeLevel,
      };
      saveStudentSession(session);
      onLoginSuccess(session);
      onNavigateQuiz();
    } catch (loginError) {
      setError(
        loginError instanceof Error
          ? loginError.message
          : 'Terjadi kesalahan saat masuk.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = () => {
    clearStudentSession();
    setActiveSession(null);
  };

  const handleSaveAvatar = () => {
    if (!activeSession) return;
    const updated = { ...activeSession, avatarSeed };
    saveStudentSession(updated);
    setActiveSession(updated);
  };

  const loadTaskStatus = async (session: StudentSession) => {
    setIsLoadingTasks(true);
    try {
      const result = await fetchStudentAssignmentStatus(
        DEFAULT_SPREADSHEET_ID,
        session.student.className,
        String(session.student.attendanceNo),
        session.student.nis,
        session.student.name
      );
      setTaskStatus(result.success ? result.tasks : []);
      setTaskLoadedAt(
        new Date().toLocaleString('id-ID', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      );
    } finally {
      setIsLoadingTasks(false);
    }
  };

  useEffect(() => {
    if (activeSession) {
      void loadTaskStatus(activeSession);
    }
  }, [activeSession?.student.id]);

  if (activeSession) {
    const student = activeSession.student;
    const studentGrade = getStudentGrade(student.className) || activeSession.gradeLevel;
    const expiresLabel = new Date(activeSession.expiresAt).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    const avatarUrl = `https://api.dicebear.com/9.x/notionists/svg?seed=${encodeURIComponent(avatarSeed)}&backgroundColor=d1d4f9,c0aede,b6e3f4`;
    const regularTasks = taskStatus.filter(
      (task) => !task.showNumericScore && !task.taskName.toUpperCase().includes('ASTS')
    );
    const assessmentTasks = taskStatus.filter(
      (task) => task.showNumericScore || task.taskName.toUpperCase().includes('ASTS')
    );
    const completedRegularTasks = regularTasks.filter((task) => task.isCompleted).length;

    return (
      <div className="max-w-5xl mx-auto space-y-5 font-mono-code">
        <section className="bg-[#1a1a1a] text-white border-2 border-[#1a1a1a] shadow-[5px_5px_0px_#2e59e6] p-5 sm:p-7">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
            <div className="w-24 h-24 sm:w-28 sm:h-28 border-2 border-white bg-[#F2EFEB] p-1 shadow-[4px_4px_0px_#2e59e6] shrink-0 overflow-hidden">
              <img
                src={avatarUrl}
                alt={`Avatar ${student.name}`}
                className="h-full w-full object-cover"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                Profil Siswa
              </div>
              <h1 className="mt-1 text-xl sm:text-3xl font-black leading-tight break-words">
                {student.name}
              </h1>
              <p className="mt-2 text-xs text-slate-300">
                {student.className} · Absen {String(student.attendanceNo).padStart(2, '0')} · NIPD {student.nis}
              </p>
              <span className={`inline-block mt-3 px-2 py-1 border text-[10px] font-black ${studentGrade === '7' ? 'bg-emerald-500 text-[#1a1a1a] border-white' : 'bg-[#2e59e6] text-white border-white'}`}>
                SISWA KELAS {studentGrade}
              </span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full sm:w-auto px-4 py-2.5 bg-rose-500 hover:bg-rose-400 text-white border-2 border-white text-xs font-black flex items-center justify-center gap-2"
            >
              <LogOut className="h-4 w-4" />
              KELUAR
            </button>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section className="lg:col-span-7 bg-white border-2 border-[#1a1a1a] shadow-[4px_4px_0px_#1a1a1a] p-4 sm:p-5">
            <div className="flex items-center gap-2 border-b-2 border-[#1a1a1a] pb-3">
              <UserRound className="h-4 w-4 text-[#2e59e6]" />
              <h2 className="text-xs font-black uppercase">Identitas Pembelajaran</h2>
            </div>
            <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="border border-slate-300 p-3">
                <dt className="text-[10px] font-bold uppercase text-slate-500">Nama Lengkap</dt>
                <dd className="mt-1 font-bold break-words">{student.name}</dd>
              </div>
              <div className="border border-slate-300 p-3">
                <dt className="text-[10px] font-bold uppercase text-slate-500">Kelas</dt>
                <dd className="mt-1 font-bold">{student.className}</dd>
              </div>
              <div className="border border-slate-300 p-3">
                <dt className="text-[10px] font-bold uppercase text-slate-500">Nomor Absen</dt>
                <dd className="mt-1 font-bold">{student.attendanceNo}</dd>
              </div>
              <div className="border border-slate-300 p-3">
                <dt className="text-[10px] font-bold uppercase text-slate-500">NIPD</dt>
                <dd className="mt-1 font-bold">{student.nis}</dd>
              </div>
            </dl>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button type="button" onClick={onNavigateQuiz} className="px-3 py-3 bg-emerald-100 border border-emerald-600 text-emerald-900 text-[10px] font-black flex items-center justify-center gap-2">
                <ClipboardCheck className="h-4 w-4" /> KUIS
              </button>
              <button type="button" onClick={onNavigateHome} className="px-3 py-3 bg-blue-100 border border-blue-600 text-blue-900 text-[10px] font-black flex items-center justify-center gap-2">
                <BookOpen className="h-4 w-4" /> BERANDA
              </button>
              <button type="button" onClick={() => window.location.reload()} className="px-3 py-3 bg-slate-100 border border-slate-500 text-slate-800 text-[10px] font-black flex items-center justify-center gap-2">
                <RefreshCw className="h-4 w-4" /> SEGARKAN
              </button>
            </div>
          </section>

          <section className="lg:col-span-5 bg-white border-2 border-[#1a1a1a] shadow-[4px_4px_0px_#1a1a1a] p-4 sm:p-5">
            <div className="flex items-center gap-2 border-b-2 border-[#1a1a1a] pb-3">
              <KeyRound className="h-4 w-4 text-amber-600" />
              <h2 className="text-xs font-black uppercase">Avatar & Sesi</h2>
            </div>
            <label className="mt-4 block text-[10px] font-bold uppercase text-slate-500">
              Kode Avatar
            </label>
            <input
              value={avatarSeed}
              onChange={(event) => setAvatarSeed(event.target.value)}
              className="mt-1.5 w-full border-2 border-[#1a1a1a] px-3 py-2.5 text-xs font-bold"
              placeholder="Nama atau kode avatar"
            />
            <button
              type="button"
              onClick={handleSaveAvatar}
              className="mt-3 w-full px-3 py-2.5 bg-[#2e59e6] text-white border-2 border-[#1a1a1a] text-xs font-black"
            >
              SIMPAN AVATAR
            </button>
            <div className="mt-4 border-t border-dashed border-slate-300 pt-4 text-[10px] text-slate-600">
              Sesi aktif sampai <strong>{expiresLabel}</strong>. Login akan berakhir otomatis.
            </div>
          </section>
        </div>

        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white border-2 border-[#1a1a1a] p-4 shadow-[3px_3px_0px_#1a1a1a]">
            <div className="text-[10px] font-bold uppercase text-slate-500">Total Tugas</div>
            <div className="mt-1 text-2xl font-black">{regularTasks.length}</div>
          </div>
          <div className="bg-emerald-50 border-2 border-emerald-700 p-4 shadow-[3px_3px_0px_#1a1a1a]">
            <div className="text-[10px] font-bold uppercase text-emerald-700 flex items-center gap-1">
              <CheckCircle2 className="h-3 w-3" /> Sudah Mengerjakan
            </div>
            <div className="mt-1 text-2xl font-black text-emerald-700">{completedRegularTasks}</div>
          </div>
          <div className="bg-rose-50 border-2 border-rose-700 p-4 shadow-[3px_3px_0px_#1a1a1a]">
            <div className="text-[10px] font-bold uppercase text-rose-700 flex items-center gap-1">
              <XCircle className="h-3 w-3" /> Belum Mengerjakan
            </div>
            <div className="mt-1 text-2xl font-black text-rose-700">
              {Math.max(0, regularTasks.length - completedRegularTasks)}
            </div>
          </div>
        </section>

        {assessmentTasks.length > 0 && (
          <section className="bg-white border-2 border-[#1a1a1a] shadow-[4px_4px_0px_#1a1a1a] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#1a1a1a] pb-3">
              <h2 className="text-xs font-black uppercase">Hasil Asesmen</h2>
              <span className="text-[10px] text-slate-500">Sumber: Google Spreadsheet</span>
            </div>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {assessmentTasks.map((task) => {
                const score = task.score !== null && task.score !== undefined && task.score !== ''
                  ? Number(task.score)
                  : null;
                const validScore = score !== null && Number.isFinite(score);
                const isPassed = validScore && score >= 75;
                return (
                  <div key={task.id} className="border-2 border-[#1a1a1a] p-4">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      {task.astsSubject || 'Asesmen'}
                    </div>
                    <div className="mt-1 text-xs font-black">{task.taskName}</div>
                    <div className="mt-3 flex items-end justify-between gap-3">
                      <div className="text-3xl font-black text-[#2e59e6]">
                        {validScore ? score : '—'}
                        {validScore && <span className="text-xs text-slate-500"> / 100</span>}
                      </div>
                      {validScore ? (
                        <span className={`text-[10px] font-black px-2 py-1 border ${isPassed ? 'bg-emerald-100 text-emerald-800 border-emerald-600' : 'bg-rose-100 text-rose-800 border-rose-600'}`}>
                          {isPassed ? 'TUNTAS' : 'REMEDIAL'}
                        </span>
                      ) : (
                        <span className="text-[10px] font-black px-2 py-1 bg-slate-100 text-slate-600 border border-slate-400">
                          BELUM ADA NILAI
                        </span>
                      )}
                    </div>
                    {task.astsBreakdown && (
                      <div className="mt-3 pt-3 border-t border-dashed border-slate-300 grid grid-cols-3 gap-2 text-[10px] text-slate-600">
                        <div>PG: <strong>{task.astsBreakdown.benarPG}</strong></div>
                        <div>MJ: <strong>{task.astsBreakdown.benarMJ}</strong></div>
                        <div>Uraian: <strong>{task.astsBreakdown.skorUraian}</strong></div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <section className="bg-white border-2 border-[#1a1a1a] shadow-[4px_4px_0px_#1a1a1a] overflow-hidden">
          <div className="px-4 py-3 border-b-2 border-[#1a1a1a] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-black uppercase">Status Pengerjaan Tugas</h2>
              <p className="mt-1 text-[10px] text-slate-500">
                Sinkron: {taskLoadedAt || 'belum dimuat'}
              </p>
            </div>
            <button
              type="button"
              disabled={isLoadingTasks}
              onClick={() => void loadTaskStatus(activeSession)}
              className="px-3 py-2 border-2 border-[#1a1a1a] bg-[#F2EFEB] text-[10px] font-black disabled:opacity-60"
            >
              {isLoadingTasks ? 'MEMUAT...' : 'MUAT ULANG'}
            </button>
          </div>
          {isLoadingTasks && taskStatus.length === 0 ? (
            <div className="p-5 text-xs text-slate-500">Memuat status tugas dari Spreadsheet...</div>
          ) : regularTasks.length === 0 ? (
            <div className="p-5 text-xs text-slate-500">Belum ada data tugas untuk kelas ini.</div>
          ) : (
            <div className="divide-y divide-slate-200">
              {regularTasks.map((task) => (
                <div key={task.id} className="px-4 py-3 grid grid-cols-[1fr_auto] gap-3 items-center">
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{task.taskName}</div>
                    <div className="mt-1 text-[10px] text-slate-500">{task.category}</div>
                  </div>
                  <span className={`px-2 py-1 border text-[10px] font-black ${task.isCompleted ? 'bg-emerald-100 text-emerald-800 border-emerald-600' : 'bg-rose-100 text-rose-800 border-rose-600'}`}>
                    {task.isCompleted ? 'SUDAH' : 'BELUM'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {taskStatus.length === 0 && !isLoadingTasks && (
          <div className="flex items-start gap-2 border-2 border-amber-500 bg-amber-50 p-3 text-[10px] text-amber-950">
            <AlertCircle className="h-4 w-4 shrink-0" />
            Data tugas atau nilai belum tersedia pada Spreadsheet. Profil identitas tetap dapat digunakan untuk login kuis.
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-4 font-mono-code">
      <div className="w-full max-w-md bg-white border-2 border-[#1a1a1a] shadow-[6px_6px_0px_#1a1a1a]">
        <div className="bg-[#1a1a1a] text-white px-5 py-4 flex items-center gap-3">
          <GraduationCap className="h-5 w-5 text-emerald-400" />
          <div>
            <h1 className="text-sm font-black uppercase">Login Siswa</h1>
            <p className="text-[10px] text-slate-300">Kelas · Nomor Absen · NIPD</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(['7', '8'] as const).map((grade) => (
              <button
                key={grade}
                type="button"
                onClick={() => {
                  setGradeLevel(grade);
                  setClassName(grade === '7' ? 'Kelas 7E' : 'Kelas 8A');
                  setAttendanceNo('1');
                  setError('');
                  const url = new URL(window.location.href);
                  url.searchParams.set('grade', grade);
                  window.history.replaceState({}, '', url);
                }}
                className={`py-2.5 border-2 border-[#1a1a1a] text-xs font-black ${
                  gradeLevel === grade
                    ? grade === '7'
                      ? 'bg-emerald-600 text-white shadow-[3px_3px_0px_#1a1a1a]'
                      : 'bg-[#2e59e6] text-white shadow-[3px_3px_0px_#1a1a1a]'
                    : 'bg-[#F2EFEB] text-slate-600'
                }`}
              >
                SISWA KELAS {grade}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase mb-1.5">Kelas</label>
            <select
              value={className}
              onChange={(event) => {
                setClassName(event.target.value);
                setAttendanceNo('1');
              }}
              className="w-full border-2 border-[#1a1a1a] px-3 py-2.5 text-xs font-bold"
            >
              {(gradeLevel === '7' ? GRADE_7_CLASSES : GRADE_8_CLASSES).map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase mb-1.5">
              Nomor Absen
            </label>
            <select
              value={attendanceNo}
              onChange={(event) => setAttendanceNo(event.target.value)}
              className="w-full border-2 border-[#1a1a1a] px-3 py-2.5 text-xs font-bold"
            >
              {classStudents.map((student) => (
                <option key={student.id} value={String(student.attendanceNo)}>
                  {String(student.attendanceNo).padStart(2, '0')} — {student.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase mb-1.5">NIPD</label>
            <div className="relative">
              <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
              <input
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                value={nipd}
                onChange={(event) => setNipd(event.target.value)}
                placeholder="Masukkan NIPD"
                className="w-full border-2 border-[#1a1a1a] pl-9 pr-3 py-2.5 text-xs font-bold"
              />
            </div>
          </div>

          {error && (
            <div className="border-2 border-rose-700 bg-rose-100 p-3 text-[11px] font-bold text-rose-900">
              {error}
            </div>
          )}

          <div className="flex items-start gap-2 border border-slate-300 bg-slate-50 p-3 text-[10px] text-slate-600">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />
            Data login hanya digunakan untuk identitas pengerjaan kuis dan nilai siswa.
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3 bg-[#2e59e6] text-white border-2 border-[#1a1a1a] shadow-[3px_3px_0px_#1a1a1a] text-xs font-black flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" />
            {isLoading ? 'MEMVALIDASI...' : 'MASUK'}
          </button>

          <button
            type="button"
            onClick={onNavigateHome}
            className="w-full py-2 text-[11px] font-bold text-slate-600 flex items-center justify-center gap-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> KEMBALI KE BERANDA
          </button>
        </form>
      </div>
    </div>
  );
};
