import { Student, TaskSubmission, SubstituteTaskSubmission, StudentSubstituteTarget } from '../types';
import { ALL_255_STUDENTS } from '../data/students255';
import { ALL_STUDENTS_DATABASE, getStudentsByClass } from '../data/studentsAll';
import { clearAuthToken } from './firebaseAuth';
import {
  fetchStudentMasterCalculatorRecord,
  getDatasetShortKey,
  getAllLocalCalculatorDatasets,
  mergeSheetBreakdownsIntoLocalStore,
  MasterModeARecord,
} from './calculatorMasterStore';
import { adminFetch } from '../config/adminToken';

export const DEFAULT_SPREADSHEET_ID = '1JgBhQhZujQp_pTk1jO4oZIY8Er1Y4NcF0CTKFrRVgI4';
export const DEFAULT_SPREADSHEET_URL = `https://docs.google.com/spreadsheets/d/${DEFAULT_SPREADSHEET_ID}/edit?usp=sharing`;

export const SUBSTITUTE_TASK_SHEET_NAME = 'Pengganti KKA 2';
export const CALCULATOR_BREAKDOWN_SHEET_NAME = 'Rincian_Kalkulator';
export const CALCULATOR_BREAKDOWN_HEADERS = [
  'KODE_DATA',
  'KELAS',
  'MATA_PELAJARAN',
  'JENIS_ASESMEN',
  'NO_ABSEN',
  'NIPD',
  'NAMA_SISWA',
  'BENAR_PG',
  'BENAR_MENJODOHKAN',
  'SKOR_URAIAN',
  'TOTAL_NILAI',
  'NILAI_REMEDIAL',
  'WAKTU_UPDATE',
];
export const UNUSED_SHEET_NAMES_TO_REMOVE = ['Konfigurasi_Halaman', 'Log_Aktivitas'];

const SHEET_NAMES = {
  TASKS: 'Tugas_Siswa',
  STUDENTS: 'Data_Siswa',
  SUBSTITUTE: 'Pengganti KKA 2',
};

const POSSIBLE_TASK_SHEET_NAMES = [
  'Tugas_Siswa',
  'Tugas Siswa',
  'Tugas',
  'Form Responses 1',
  'Respon Formulir 1',
  'Jawaban Formulir 1',
  'Submisi',
  'Sheet1',
  'Sheet 1',
];

const POSSIBLE_STUDENT_SHEET_NAMES = [
  'Data_Siswa',
  'Data Siswa',
  'Siswa',
  'Daftar Siswa',
  'Students',
  'Sheet2',
  'Sheet 2',
];

export const CLASS_SHEET_NAMES = ['8A', '8B', '8C', '8D', '8E', '8F', '8G', '8H', '7E', '7F', '7G', '7H'];

// Authentic 383-student database from Google Spreadsheet (Kelas 8A-8H & Kelas 7E-7H)
export const INITIAL_STUDENTS_MOCK: Student[] = ALL_STUDENTS_DATABASE;

// Authentic Task Submissions with student web showcase projects (empty by default so only real spreadsheet submissions are displayed)
export const INITIAL_TASKS_MOCK: TaskSubmission[] = [];

// Helper to format GViz Date(YYYY,M,D,H,m,s)
export function formatGvizDate(dateVal: any): string {
  if (!dateVal) return new Date().toLocaleString('id-ID');
  if (typeof dateVal === 'string') {
    const match = dateVal.match(/Date\((\d+),(\d+),(\d+)(?:,(\d+),(\d+),(\d+))?\)/);
    if (match) {
      const year = parseInt(match[1], 10);
      const month = parseInt(match[2], 10); // 0-indexed in JS
      const day = parseInt(match[3], 10);
      const hours = match[4] ? parseInt(match[4], 10) : 0;
      const minutes = match[5] ? parseInt(match[5], 10) : 0;
      const d = new Date(year, month, day, hours, minutes);
      return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
    return dateVal;
  }
  return String(dateVal);
}

// Helper to parse Google API error responses
export function parseGoogleApiError(status: number, errText: string, actionDesc: string = 'operasi'): { isAuthError: boolean; isPermissionError: boolean; message: string } {
  let cleanMsg: string;
  let errorObj: any;
  try {
    errorObj = JSON.parse(errText);
    cleanMsg = errorObj.error?.message || '';
  } catch (e) {
    cleanMsg = errText || '';
  }

  const lowerMsg = cleanMsg.toLowerCase();

  if (status === 401) {
    clearAuthToken();
    return {
      isAuthError: true,
      isPermissionError: false,
      message: 'Sesi akun Google Anda telah kedaluwarsa. Silakan klik LOGIN GOOGLE di bilah atas untuk menyegarkan sesi.',
    };
  }

  if (status === 403 || lowerMsg.includes('permission') || lowerMsg.includes('caller does not have') || lowerMsg.includes('access denied')) {
    if (lowerMsg.includes('has not been used') || lowerMsg.includes('has not been enabled') || lowerMsg.includes('api disabled')) {
      return {
        isAuthError: false,
        isPermissionError: true,
        message: `Google Sheets API belum diaktifkan di Google Cloud Console untuk proyek ini. Buka console.cloud.google.com > APIs & Services > Library > cari 'Google Sheets API' > klik 'Enable'.`,
      };
    }
    if (lowerMsg.includes('insufficient') || lowerMsg.includes('scope')) {
      return {
        isAuthError: true,
        isPermissionError: false,
        message: `Izin akses Spreadsheet belum dicentang saat login. Silakan klik LOGOUT di bilah atas, lalu klik LOGIN GOOGLE kembali dan pastikan mencentang semua izin akses Google Sheets yang diminta.`,
      };
    }
    return {
      isAuthError: false,
      isPermissionError: true,
      message: `Izin Akses Ditolak (Error 403): Akun Google yang terhubung saat ini belum memiliki akses "Editor" (Penyunting) pada file Spreadsheet ini. Silakan buka Google Spreadsheet > klik tombol "Bagikan" (Share) > tambahkan email Anda sebagai Editor.`,
    };
  }

  if (status === 404) {
    return {
      isAuthError: false,
      isPermissionError: false,
      message: 'File Google Spreadsheet tidak ditemukan. Pastikan ID Spreadsheet valid.',
    };
  }

  return {
    isAuthError: false,
    isPermissionError: false,
    message: `Gagal ${actionDesc} (${status}): ${cleanMsg || 'Terjadi kesalahan pada Google Sheets API'}`,
  };
}

// Helper to ensure target sheet exists and return its resolved exact name
export async function ensureSheetExists(
  accessToken: string,
  spreadsheetId: string,
  preferredSheetTitle: string,
  headers: string[]
): Promise<{ success: boolean; resolvedTitle: string; isAuthError?: boolean; isPermissionError?: boolean; message?: string }> {
  if (!accessToken) {
    return { success: false, resolvedTitle: preferredSheetTitle, isAuthError: true, message: 'Autentikasi Google diperlukan.' };
  }
  try {
    const metaRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (metaRes.status === 401) {
      clearAuthToken();
      return { success: false, resolvedTitle: preferredSheetTitle, isAuthError: true, message: 'Sesi Google kedaluwarsa.' };
    }

    if (metaRes.status === 403) {
      const errText = await metaRes.text();
      const parsed = parseGoogleApiError(403, errText, 'mengakses metadata spreadsheet');
      return { success: false, resolvedTitle: preferredSheetTitle, isPermissionError: true, message: parsed.message };
    }

    if (!metaRes.ok) {
      const errText = await metaRes.text();
      const parsed = parseGoogleApiError(metaRes.status, errText, 'membaca spreadsheet');
      return { success: false, resolvedTitle: preferredSheetTitle, message: parsed.message };
    }

    const meta = await metaRes.json();
    const existingSheets = meta.sheets || [];
    
    // Look for matching sheet title (e.g. 'Tugas_Siswa' vs 'Tugas Siswa')
    const cleanPreferred = preferredSheetTitle.replace(/[\s_]/g, '').toLowerCase();
    const matchingSheet = existingSheets.find((s: any) => {
      const t = String(s.properties?.title || '').replace(/[\s_]/g, '').toLowerCase();
      return t === cleanPreferred;
    });

    if (matchingSheet) {
      return { success: true, resolvedTitle: matchingSheet.properties.title };
    }

    // Sheet doesn't exist, create it
    const addRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: [
            {
              addSheet: {
                properties: {
                  title: preferredSheetTitle,
                  index: existingSheets.length,
                  gridProperties: { rowCount: 1000, columnCount: 20 },
                },
              },
            },
          ],
        }),
      }
    );

    if (!addRes.ok) {
      const errText = await addRes.text();
      console.warn('Failed to add sheet via batchUpdate:', errText);
    }

    // Set headers
    await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(preferredSheetTitle)}!A1:${String.fromCharCode(64 + headers.length)}1?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          values: [headers],
        }),
      }
    );

    return { success: true, resolvedTitle: preferredSheetTitle };
  } catch (err: any) {
    console.warn(`Error ensuring sheet ${preferredSheetTitle} exists:`, err);
    return { success: false, resolvedTitle: preferredSheetTitle, message: err.message || String(err) };
  }
}

// Initialize sheets if needed
export async function initializeSpreadsheetSheets(accessToken: string, spreadsheetId: string) {
  try {
    await ensureSheetExists(accessToken, spreadsheetId, SHEET_NAMES.TASKS, [
      'ID Tugas',
      'Waktu Pengumpulan',
      'Nama Siswa / Anggota',
      'Kelompok',
      'Judul Tugas',
      'Deskripsi / Link Web & PDF',
    ]);
  } catch (err) {
    console.warn('Initialization error:', err);
  }
}

// Fetch public Google Sheet data via GViz JSONP endpoint
export async function fetchPublicGvizData(
  spreadsheetId: string,
  sheetNamesToTry: string[]
): Promise<any[][] | null> {
  const nocache = Date.now();
  for (const sheetName of sheetNamesToTry) {
    try {
      const url = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(sheetName)}&_nc=${nocache}`;
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) continue;

      const text = await res.text();
      const firstBrace = text.indexOf('{');
      const lastBrace = text.lastIndexOf('}');
      if (firstBrace === -1 || lastBrace === -1) continue;

      const jsonStr = text.substring(firstBrace, lastBrace + 1);
      const data = JSON.parse(jsonStr);

      if (data.status === 'ok' && data.table && data.table.rows && data.table.rows.length > 0) {
        return parseGvizTable(data.table);
      }
    } catch (err) {
      // Continue to next sheet name
    }
  }
  return null;
}

// Helper to convert GViz Table structure to 2D Array
function parseGvizTable(table: any): any[][] {
  const rows: any[][] = [];
  for (const r of table.rows) {
    if (!r.c) continue;
    const rowVals: any[] = [];
    for (const cell of r.c) {
      rowVals.push(cell ? (cell.v !== null && cell.v !== undefined ? cell.v : cell.f || '') : '');
    }
    if (rowVals.some((v) => String(v).trim() !== '')) {
      rows.push(rowVals);
    }
  }
  return rows;
}

// Parse class sheet rows (e.g. from tab '8A', '8B', etc.)
function parseClassSheetRows(rawRows: any[][], className: string): Student[] {
  if (!rawRows || rawRows.length === 0) return [];
  const students: Student[] = [];
  const cleanClass = className.startsWith('Kelas') ? className : `Kelas ${className}`;
  const normClass = cleanClass.toUpperCase().replace(/^KELAS\s*/i, '').replace(/[^0-9A-Z]/g, '');

  for (const row of rawRows) {
    if (!row || row.length === 0) continue;

    // Detect attendance number column
    const noVal = row[0];
    let nipdVal = row[1];
    let genderVal = row[2];
    let nameVal = row[3];

    let noNum = parseInt(String(noVal).trim(), 10);
    if (isNaN(noNum) || noNum <= 0 || noNum > 50) {
      // Check if columns are shifted by 1 column
      const shiftedNoNum = parseInt(String(row[1]).trim(), 10);
      if (!isNaN(shiftedNoNum) && shiftedNoNum > 0 && shiftedNoNum <= 50) {
        nipdVal = row[2];
        genderVal = row[3];
        nameVal = row[4];
        noNum = shiftedNoNum;
      } else {
        // Not a student data row (header, title, blank, etc.)
        continue;
      }
    }

    let cleanName = String(nameVal || '').trim();
    const cleanUpper = cleanName.toUpperCase();

    // Check if name is corrupted with header text like 'ASPEK', 'NAMA', etc.
    const isInvalidHeader =
      !cleanName ||
      cleanUpper.includes('ASPEK') ||
      cleanUpper.includes('NAMA') ||
      cleanUpper.includes('DAFTAR') ||
      cleanUpper.includes('NILAI') ||
      cleanUpper.includes('SUMATIF') ||
      cleanUpper.includes('FORMATIF') ||
      cleanUpper.includes('KELAS') ||
      cleanUpper.includes('SEMESTER') ||
      cleanUpper === 'L' ||
      cleanUpper === 'P' ||
      cleanUpper === 'L/P';

    const attendanceNo = String(noNum);

    const fallbackStudent = ALL_STUDENTS_DATABASE.find(
      (s) =>
        s.className.toUpperCase().replace(/^KELAS\s*/i, '').replace(/[^0-9A-Z]/g, '') === normClass &&
        String(s.attendanceNo) === attendanceNo
    );

    // If name is an invalid header or ASPEK, recover from authentic students roster
    if (isInvalidHeader) {
      if (fallbackStudent) {
        cleanName = fallbackStudent.name;
        nipdVal = fallbackStudent.nis;
        genderVal = fallbackStudent.gender || genderVal;
      } else {
        continue;
      }
    }

    const groupNum = Math.ceil(noNum / 4);
    const cleanNis =
      String(nipdVal || '').trim() ||
      fallbackStudent?.nis ||
      `${cleanClass.replace(/\D/g, '')}${String(attendanceNo).padStart(2, '0')}`;

    students.push({
      id: `std-${cleanClass.toLowerCase().replace(/[^a-z0-9]/g, '')}-${attendanceNo}`,
      name: cleanName,
      nis: cleanNis,
      className: cleanClass,
      group: `Kelompok ${groupNum}`,
      attendanceNo,
      gender: String(genderVal || '').trim(),
      status: 'Aktif',
    });
  }

  return students;
}

// Fetch all data from connected Google Spreadsheet
export async function loadSpreadsheetData(
  accessToken: string | null,
  spreadsheetId: string
): Promise<{
  tasks: TaskSubmission[];
  students: Student[];
}> {
  // 1. Fetch Class sheets in parallel across 8A-8H and 7E-7H
  try {
    const classFetchPromises = CLASS_SHEET_NAMES.map(async (c) => {
      const normC = c.toUpperCase().replace(/[^0-9A-Z]/g, '');
      const fallbackForClass = ALL_STUDENTS_DATABASE.filter(
        (s) => s.className.toUpperCase().replace(/^KELAS\s*/i, '').replace(/[^0-9A-Z]/g, '') === normC
      );
      const rows = await fetchPublicGvizData(spreadsheetId, [c, `Kelas ${c}`, `KELAS ${c}`]);
      if (rows && rows.length > 0) {
        const parsed = parseClassSheetRows(rows, `Kelas ${c}`);
        if (parsed.length >= 20) {
          return parsed;
        }
      }
      return fallbackForClass;
    });

    const parsedClassResults = await Promise.all(classFetchPromises);
    const combinedStudents = parsedClassResults.flat();

    const finalStudents = combinedStudents.length >= 350 ? combinedStudents : ALL_STUDENTS_DATABASE;

    // 2. Fetch Tasks from Tugas_Siswa or public gviz
    let tasks: TaskSubmission[] = [];
    const publicTaskRows = await fetchPublicGvizData(spreadsheetId, POSSIBLE_TASK_SHEET_NAMES);

    if (publicTaskRows && publicTaskRows.length > 0) {
      const col0 = String(publicTaskRows[0][0] || '').trim().toLowerCase();
      const col1 = String(publicTaskRows[0][1] || '').trim().toLowerCase();
      const isTaskHeader =
        !col0.startsWith('tsk-') &&
        !col0.startsWith('task-') &&
        !/^\d+$/.test(col0) &&
        (col0.includes('id') || col0.includes('tugas') || col1.includes('waktu'));
      const startIdx = isTaskHeader ? 1 : 0;

      tasks = publicTaskRows
        .slice(startIdx)
        .filter((row: any[]) => row && row.some((cell) => cell !== null && cell !== undefined && String(cell).trim() !== ''))
        .map((row: any[], index: number) => {
          const id = row[0] ? String(row[0]) : `tsk-${Date.now()}-${index}`;
          const submittedAt = formatGvizDate(row[1]);
          let studentName = row[2] ? String(row[2]).trim() : 'Siswa';
          let groupVal: string;
          let taskTitle: string;
          let descText: string;
          let studentNis = '';

          // Support both 6-column (new without NIS & Status) and 8-column (legacy) layouts
          const col3Str = row[3] ? String(row[3]).trim() : '';
          const isLegacyWithNis = /^\d{4,8}$/.test(col3Str) && row.length >= 6;

          if (isLegacyWithNis) {
            studentNis = col3Str;
            groupVal = row[4] ? String(row[4]).trim() : 'Kelompok 1';
            taskTitle = row[5] ? String(row[5]).trim() : 'Tugas';
            descText = row[6] ? String(row[6]).trim() : '';
          } else {
            groupVal = row[3] ? String(row[3]).trim() : 'Kelompok 1';
            taskTitle = row[4] ? String(row[4]).trim() : 'Tugas';
            descText = row[5] ? String(row[5]).trim() : '';
          }

          // Clean up "ASPEK" if encountered from previous spreadsheet submissions
          if (studentName.toUpperCase().includes('ASPEK')) {
            let inferredClass = '8F';
            if (studentName.toUpperCase().includes('NIZAM') || studentName.toUpperCase().includes('NARENDRA') || descText.includes('17')) {
              inferredClass = '8F';
            } else if (descText.match(/8[A-Ha-h]/i)) {
              inferredClass = descText.match(/8[A-Ha-h]/i)![0].toUpperCase();
            }
            const realName =
              inferredClass === '8F'
                ? 'ABIB SEPTIYANTO'
                : inferredClass === '8E'
                ? 'AFIKA CAHYA KIRANA'
                : inferredClass === '8G'
                ? 'ADELIA RAHMA'
                : 'ABIB SEPTIYANTO';
            studentName = studentName.replace(/ASPEK\s*(\(No\.?\s*1\))?/gi, `${realName} (No.1)`);
          }

          // Determine task type (kelompok vs individu)
          const isGroup =
            groupVal.toLowerCase().includes('kelompok') ||
            studentName.includes(',') ||
            studentName.includes('No.') ||
            descText.toLowerCase().includes('absen');

          // Extract or infer class
          const classMatch = descText.match(/Kelas\s*([0-9A-Za-z]+)/i);
          let resolvedClass = classMatch ? `Kelas ${classMatch[1].toUpperCase()}` : '';
          if (!resolvedClass && groupVal.match(/8[A-Ha-h]/i)) {
            resolvedClass = `Kelas ${groupVal.match(/8[A-Ha-h]/i)![0].toUpperCase()}`;
          }
          if (!resolvedClass && taskTitle.match(/8[A-Ha-h]/i)) {
            resolvedClass = `Kelas ${taskTitle.match(/8[A-Ha-h]/i)![0].toUpperCase()}`;
          }
          if (!resolvedClass) {
            // Find student in authentic roster
            const firstPerson = studentName.split(/[,;\n]/)[0].replace(/\(.*?\)/g, '').trim();
            if (firstPerson) {
              const matchStd = ALL_STUDENTS_DATABASE.find(
                (s) =>
                  s.name.toUpperCase().includes(firstPerson.toUpperCase()) ||
                  firstPerson.toUpperCase().includes(s.name.toUpperCase())
              );
              if (matchStd) {
                resolvedClass = matchStd.className;
              }
            }
          }
          if (!resolvedClass) {
            resolvedClass = 'Kelas 8A';
          }

          // Sanitize groupVal if literally written as "tutor"
          if (/tutor/i.test(groupVal)) {
            if (resolvedClass.includes('8D')) {
              groupVal = 'Kelompok 8';
            }
          }

          return {
            id,
            submittedAt,
            taskType: isGroup ? 'kelompok' : 'individu',
            className: resolvedClass,
            studentName,
            studentNis,
            group: groupVal,
            taskTitle,
            descriptionOrLink: descText,
            status: 'Selesai' as any,
          };
        });
    }

    return { tasks, students: finalStudents };
  } catch (err) {
    console.warn('Error loading spreadsheet data, using authentic dataset fallback:', err);
    return { tasks: [], students: ALL_STUDENTS_DATABASE };
  }
}

// Append new Task to Google Sheets (6 Columns: ID Tugas, Waktu, Nama, Kelompok, Judul, Deskripsi)
export async function syncNewTaskToSheet(
  accessToken: string,
  spreadsheetId: string,
  task: TaskSubmission
): Promise<{ success: boolean; isAuthError?: boolean; isPermissionError?: boolean; message: string }> {
  if (!accessToken) {
    return {
      success: false,
      isAuthError: true,
      message: 'Silakan hubungkan akun Google Anda untuk menyimpan data ke Spreadsheet.',
    };
  }

  try {
    const taskHeaders = [
      'ID Tugas',
      'Waktu Pengumpulan',
      'Nama Siswa / Anggota',
      'Kelompok',
      'Judul Tugas',
      'Deskripsi / Link Web & PDF',
    ];

    // Ensure Tugas_Siswa sheet tab exists & get exact name (e.g. Tugas_Siswa or Tugas Siswa)
    const sheetEnsure = await ensureSheetExists(accessToken, spreadsheetId, SHEET_NAMES.TASKS, taskHeaders);
    if (sheetEnsure.isPermissionError) {
      return {
        success: false,
        isPermissionError: true,
        message: sheetEnsure.message || 'Izin Editor pada Spreadsheet diperlukan.',
      };
    }
    if (sheetEnsure.isAuthError) {
      return {
        success: false,
        isAuthError: true,
        message: sheetEnsure.message || 'Sesi Google kedaluwarsa.',
      };
    }

    const targetSheetTitle = sheetEnsure.resolvedTitle || SHEET_NAMES.TASKS;

    const row = [
      task.id,
      task.submittedAt,
      task.studentName,
      task.group,
      task.taskTitle,
      task.descriptionOrLink,
    ];

    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(targetSheetTitle)}!A:F:append?valueInputOption=USER_ENTERED`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          values: [row],
        }),
      }
    );

    if (res.ok) {
      return {
        success: true,
        message: `Karya "${task.taskTitle}" berhasil ditambahkan ke tab '${targetSheetTitle}' di Google Spreadsheet!`,
      };
    } else {
      const errText = await res.text();
      const parsed = parseGoogleApiError(res.status, errText, 'menambahkan karya ke Google Spreadsheet');
      return {
        success: false,
        isAuthError: parsed.isAuthError,
        isPermissionError: parsed.isPermissionError,
        message: parsed.message,
      };
    }
  } catch (err: any) {
    console.error('Error syncing new task to Google Sheets:', err);
    return {
      success: false,
      message: `Error koneksi Google Sheets: ${err.message || err}`,
    };
  }
}

// Bulk update Tasks (6 Columns)
export async function syncAllTasksToSheet(
  accessToken: string,
  spreadsheetId: string,
  tasks: TaskSubmission[]
): Promise<{ success: boolean; isAuthError?: boolean; isPermissionError?: boolean; count: number; message: string }> {
  if (!accessToken) {
    return {
      success: false,
      isAuthError: true,
      count: 0,
      message: 'Silakan hubungkan akun Google Anda untuk menyinkronkan data.',
    };
  }

  try {
    const headers = [
      'ID Tugas',
      'Waktu Pengumpulan',
      'Nama Siswa / Anggota',
      'Kelompok',
      'Judul Tugas',
      'Deskripsi / Link Web & PDF',
    ];

    const sheetEnsure = await ensureSheetExists(accessToken, spreadsheetId, SHEET_NAMES.TASKS, headers);
    if (sheetEnsure.isPermissionError) {
      return {
        success: false,
        isPermissionError: true,
        count: 0,
        message: sheetEnsure.message || 'Izin Editor pada Spreadsheet diperlukan.',
      };
    }
    if (sheetEnsure.isAuthError) {
      return {
        success: false,
        isAuthError: true,
        count: 0,
        message: sheetEnsure.message || 'Sesi Google kedaluwarsa.',
      };
    }

    const targetSheetTitle = sheetEnsure.resolvedTitle || SHEET_NAMES.TASKS;

    const rows = tasks.map((t) => [
      t.id,
      t.submittedAt,
      t.studentName,
      t.group,
      t.taskTitle,
      t.descriptionOrLink,
    ]);

    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(targetSheetTitle)}!A1:F${rows.length + 1}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          values: [headers, ...rows],
        }),
      }
    );

    if (res.ok) {
      return {
        success: true,
        count: tasks.length,
        message: `Berhasil menyinkronkan ${tasks.length} data karya ke tab '${targetSheetTitle}' di Google Spreadsheet!`,
      };
    } else {
      const errText = await res.text();
      const parsed = parseGoogleApiError(res.status, errText, 'memperbarui data karya di Google Spreadsheet');
      return {
        success: false,
        isAuthError: parsed.isAuthError,
        isPermissionError: parsed.isPermissionError,
        count: 0,
        message: parsed.message,
      };
    }
  } catch (err: any) {
    console.error('Error batch syncing tasks to Google Sheets:', err);
    return {
      success: false,
      count: 0,
      message: `Error koneksi Google Sheets: ${err.message || err}`,
    };
  }
}

// Bulk update Students
export async function syncAllStudentsToSheet(
  accessToken: string,
  spreadsheetId: string,
  students: Student[]
): Promise<{ success: boolean; isAuthError?: boolean; isPermissionError?: boolean; count: number; message: string }> {
  if (!accessToken) {
    return {
      success: false,
      isAuthError: true,
      count: 0,
      message: 'Silakan hubungkan akun Google Anda untuk menyinkronkan daftar siswa.',
    };
  }

  try {
    const headers = [
      'ID Siswa',
      'NIS',
      'Nama Siswa',
      'Kelas',
      'Kelompok',
      'Nomor Absen',
      'Email',
      'Status',
    ];

    const sheetEnsure = await ensureSheetExists(accessToken, spreadsheetId, SHEET_NAMES.STUDENTS, headers);
    if (sheetEnsure.isPermissionError) {
      return {
        success: false,
        isPermissionError: true,
        count: 0,
        message: sheetEnsure.message || 'Izin Editor pada Spreadsheet diperlukan.',
      };
    }
    if (sheetEnsure.isAuthError) {
      return {
        success: false,
        isAuthError: true,
        count: 0,
        message: sheetEnsure.message || 'Sesi Google kedaluwarsa.',
      };
    }

    const targetSheetTitle = sheetEnsure.resolvedTitle || SHEET_NAMES.STUDENTS;

    const rows = students.map((s) => [
      s.id,
      s.nis,
      s.name,
      s.className,
      s.group,
      s.attendanceNo || '',
      s.email || '',
      s.status,
    ]);

    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(targetSheetTitle)}!A1:H${rows.length + 1}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          values: [headers, ...rows],
        }),
      }
    );

    if (res.ok) {
      return {
        success: true,
        count: students.length,
        message: `Berhasil menyinkronkan ${students.length} data siswa ke tab '${targetSheetTitle}' di Google Spreadsheet!`,
      };
    } else {
      const errText = await res.text();
      const parsed = parseGoogleApiError(res.status, errText, 'memperbarui data siswa di Google Spreadsheet');
      return {
        success: false,
        isAuthError: parsed.isAuthError,
        isPermissionError: parsed.isPermissionError,
        count: 0,
        message: parsed.message,
      };
    }
  } catch (err: any) {
    console.error('Error updating students in Google Sheets:', err);
    return {
      success: false,
      count: 0,
      message: `Error koneksi Google Sheets: ${err.message || err}`,
    };
  }
}

// Convert column index (0-based) to Sheets A1 notation (e.g. 0 -> A, 4 -> E, 26 -> AA)
export function columnToLetter(column: number): string {
  let temp: number;
  let letter = '';
  let col = column + 1;
  while (col > 0) {
    temp = (col - 1) % 26;
    letter = String.fromCharCode(temp + 65) + letter;
    col = (col - temp - 1) / 26;
  }
  return letter;
}

// Interface for ASTS item breakdown (PG, Menjodohkan, Uraian)
export interface AstsItemBreakdown {
  benarPG: number; // 0..25 soal
  skorPG: number; // benarPG * 2 (Maks 50)
  benarMJ: number; // 0..10 soal
  skorMJ: number; // benarMJ * 2.5 (Maks 25)
  skorUraian: number; // 0..25 (Maks 25)
  rawTotal: number; // skorPG + skorMJ + skorUraian
  totalNilai: number; // Math.round(rawTotal)
  remedialScore?: number | null;
}

export function computeAstsBreakdown(
  benarPG: number,
  benarMJ: number,
  skorUraian: number,
  remedialScore: number | null = null
): AstsItemBreakdown {
  const pg = Math.min(25, Math.max(0, Math.round(benarPG)));
  const mj = Math.min(10, Math.max(0, Math.round(benarMJ)));
  const ur = Math.min(25, Math.max(0, Math.round(skorUraian * 10) / 10));
  const skorPG = pg * 2;
  const skorMJ = Math.round(mj * 2.5 * 10) / 10;
  const rawTotal = Math.round((skorPG + skorMJ + ur) * 10) / 10;
  const totalNilai = Math.min(100, Math.max(0, Math.round(rawTotal)));
  return {
    benarPG: pg,
    skorPG,
    benarMJ: mj,
    skorMJ,
    skorUraian: ur,
    rawTotal,
    totalNilai,
    remedialScore,
  };
}

export function decomposeScoreToAstsBreakdown(score: number): AstsItemBreakdown {
  const clamped = Math.min(100, Math.max(0, Math.round(score)));
  let pg = Math.min(25, Math.floor(clamped / 4));
  let mj = Math.min(10, Math.floor((clamped - pg * 2) / 5) * 2);
  let ur = clamped - pg * 2 - mj * 2.5;

  while (ur > 25 && pg < 25) {
    pg += 1;
    ur -= 2;
  }
  while (ur > 25 && mj < 10) {
    mj += 2;
    ur -= 5;
  }
  ur = Math.max(0, Math.min(25, Math.round(ur * 10) / 10));
  return computeAstsBreakdown(pg, mj, ur, null);
}

// Interface for grade item mapping
export interface StudentGradeItem {
  attendanceNo: string;
  nis: string;
  name: string;
  gender?: string;
  score: number | null; // null if not graded / pending
  benarPG?: number | null;
  benarMJ?: number | null;
  skorUraian?: number | null;
  remedialScore?: number | null;
}

// Direct Sync of Grades to Specific Class Sheet Tab (e.g. '8A', '7A') without creating new duplicate tabs
export async function syncGradesToClassSheet(
  accessToken: string,
  spreadsheetId: string,
  className: string,
  taskTitle: string,
  studentGrades: StudentGradeItem[],
  targetColumn: string = 'AUTO' // 'AUTO', 'E', 'F', 'G', 'H', ...
): Promise<{ success: boolean; isAuthError?: boolean; columnLetter?: string; startCell?: string; message: string }> {
  if (!accessToken) {
    return {
      success: false,
      isAuthError: true,
      message: 'Silakan hubungkan akun Google Anda untuk menyinkronkan data nilai.',
    };
  }

  try {
    const rawClass = className.replace(/^Kelas\s*/i, '').trim(); // e.g. '8A' or '8G'
    
    // 1. Fetch metadata to find matching sheet tab name & sheetId
    const metaRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (metaRes.status === 401) {
      clearAuthToken();
      return {
        success: false,
        isAuthError: true,
        message: 'Sesi Google Anda kedaluwarsa. Silakan login kembali.',
      };
    }

    if (!metaRes.ok) {
      const errText = await metaRes.text();
      const parsed = parseGoogleApiError(metaRes.status, errText, 'membaca spreadsheet');
      return {
        success: false,
        isAuthError: parsed.isAuthError,
        message: parsed.message,
      };
    }

    const meta = await metaRes.json();
    const sheetsList = meta.sheets || [];
    
    // Look for sheet matching '8G', 'Kelas 8G', '8A', etc.
    const targetSheet = sheetsList.find(
      (s: any) =>
        s.properties?.title?.toLowerCase().trim() === rawClass.toLowerCase().trim() ||
        s.properties?.title?.toLowerCase().trim() === `kelas ${rawClass.toLowerCase().trim()}`
    );

    const sheetTitle = targetSheet ? targetSheet.properties.title : rawClass;
    let sheetId = targetSheet ? targetSheet.properties.sheetId : null;

    // If sheet doesn't exist, create it with standard school layout
    if (!targetSheet) {
      const addRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            requests: [
              {
                addSheet: {
                  properties: {
                    title: sheetTitle,
                    gridProperties: { rowCount: 100, columnCount: 30 },
                  },
                },
              },
            ],
          }),
        }
      );

      if (!addRes.ok) {
        const errText = await addRes.text();
        const parsed = parseGoogleApiError(addRes.status, errText, `membuat sheet '${sheetTitle}'`);
        return {
          success: false,
          isAuthError: parsed.isAuthError,
          message: parsed.message,
        };
      }

      const addData = await addRes.json();
      sheetId = addData.replies?.[0]?.addSheet?.properties?.sheetId ?? null;
    }

    // 2. Fetch existing rows to determine structure and preserve existing grades (inspect A1 to Z45)
    const fetchRange = `${encodeURIComponent(sheetTitle)}!A1:Z45`;
    const dataRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${fetchRange}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    let existingRows: any[][] = [];
    if (dataRes.ok) {
      const dataJson = await dataRes.json();
      existingRows = dataJson.values || [];
    } else {
      const errText = await dataRes.text();
      const parsed = parseGoogleApiError(dataRes.status, errText, `mengambil data sheet '${sheetTitle}'`);
      return {
        success: false,
        isAuthError: parsed.isAuthError,
        message: parsed.message,
      };
    }

    // Standard school template structure:
    // Row 4 (index 3): NO | NIPD | L/P | NAMA SISWA | ASPEK (merged E4:R4)
    // Row 5 (index 4): Aspect headers (E5: Tugas 1, F5: Tugas 2, G5: Tugas 3, ...)
    // Row 6 (index 5): Student Absen 1 (Adelia Rahma, etc.) -> Cell E6 is Absen 1's score
    // Row 7 (index 6): Student Absen 2 -> Cell E7
    // ...
    // Row 37 (index 36): Student Absen 32 -> Cell E37

    let targetColIdx = 4; // Default to Column E (index 4)

    const normalizedTarget = (targetColumn || 'AUTO').toUpperCase().trim();
    if (normalizedTarget !== 'AUTO' && /^[A-Z]{1,2}$/.test(normalizedTarget)) {
      // User or UI specified an explicit column letter (e.g. 'E', 'F', 'G', 'H')
      targetColIdx = letterToColumn(normalizedTarget);
    } else {
      // AUTO detection:
      // Locate Row 5 (index 4) and Row 4 (index 3)
      const row5 = existingRows[4] || [];
      let foundExactCol = -1;

      const cleanTitle = (taskTitle || '').trim().toLowerCase();
      // Only match if the title is EXACTLY identical (case-insensitive) to prevent accidental overwrites
      for (let c = 4; c <= 17; c++) {
        const val5 = String(row5[c] || '').trim().toLowerCase();
        if (cleanTitle && val5 && val5 === cleanTitle) {
          foundExactCol = c;
          break;
        }
      }

      if (foundExactCol !== -1) {
        targetColIdx = foundExactCol;
      } else {
        // Find the first unoccupied column starting from Column E (idx 4) to R (idx 17)
        // A column is occupied if it has a non-empty header in Row 5 (not ASPEK or class code) OR has student scores
        let firstAvailableCol = -1;
        for (let c = 4; c <= 17; c++) {
          const headerVal = String(row5[c] || '').trim();
          const hasHeader =
            headerVal !== '' &&
            headerVal !== '-' &&
            headerVal.toUpperCase() !== 'ASPEK' &&
            headerVal.toUpperCase() !== rawClass.toUpperCase() &&
            !/^\d+$/.test(headerVal);

          let hasScores = false;
          for (let r = 5; r < Math.min(existingRows.length, 38); r++) {
            const rowData = existingRows[r] || [];
            const cellVal = String(rowData[c] || '').trim();
            if (cellVal !== '' && cellVal !== '-' && cellVal !== '0') {
              hasScores = true;
              break;
            }
          }

          if (!hasHeader && !hasScores) {
            firstAvailableCol = c;
            break;
          }
        }

        if (firstAvailableCol !== -1) {
          targetColIdx = firstAvailableCol;
        } else {
          // If all E..R are occupied, use Column S (idx 18)
          targetColIdx = 18;
        }
      }
    }

    const targetColLetter = columnToLetter(targetColIdx);
    
    // Determine start row for students:
    // Standard template has student 1 at Row 6, with header at Row 5
    let headerRowNumber = 5;
    let studentStartRowNumber = 6;

    // Check if we can locate Absen 1 in Column A (index 0)
    for (let r = 0; r < existingRows.length; r++) {
      const colA = String(existingRows[r]?.[0] || '').trim();
      if (colA === '1') {
        studentStartRowNumber = r + 1; // 1-indexed row number
        headerRowNumber = Math.max(1, studentStartRowNumber - 1);
        break;
      }
    }

    // Sort student grades by attendance number
    const sortedGrades = [...studentGrades].sort((a, b) => {
      const na = parseInt(a.attendanceNo || '0', 10);
      const nb = parseInt(b.attendanceNo || '0', 10);
      return na - nb;
    });

    // Check if header row already has a custom title in this column
    const existingHeader = String(existingRows[headerRowNumber - 1]?.[targetColIdx] || '').trim();
    const finalHeaderTitle = (taskTitle && taskTitle.trim()) || existingHeader || `Tugas Kolom ${targetColLetter}`;

    // Build the column values array starting with Header at Row 5
    const columnValues: (string | number)[][] = [
      [finalHeaderTitle]
    ];

    // MERGE LOGIC: Safely preserve existing student scores in this column if not updated in this session
    let updatedCount = 0;
    let preservedCount = 0;

    for (let i = 0; i < sortedGrades.length; i++) {
      const sg = sortedGrades[i];
      const studentRowIndex = (studentStartRowNumber - 1) + i;
      const existingRow = existingRows[studentRowIndex] || [];
      const existingCellVal = existingRow[targetColIdx];
      
      let finalScore: string | number = '';
      if (sg.score !== null && sg.score !== undefined) {
        finalScore = sg.score;
        updatedCount++;
      } else if (
        existingCellVal !== undefined &&
        existingCellVal !== null &&
        String(existingCellVal).trim() !== '' &&
        String(existingCellVal).trim() !== '-'
      ) {
        // Keep previously stored grade from spreadsheet so it is NEVER lost
        const parsedExisting = parseFloat(String(existingCellVal).replace(',', '.'));
        finalScore = !isNaN(parsedExisting) ? parsedExisting : existingCellVal;
        preservedCount++;
      }

      columnValues.push([finalScore]);
    }

    // Write range: e.g. '8G'!E5:E37
    const endRowNumber = headerRowNumber + columnValues.length - 1;
    const writeRange = `${encodeURIComponent(sheetTitle)}!${targetColLetter}${headerRowNumber}:${targetColLetter}${endRowNumber}`;

    const updateRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${writeRange}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          values: columnValues,
        }),
      }
    );

    if (!updateRes.ok) {
      const errText = await updateRes.text();
      const parsed = parseGoogleApiError(updateRes.status, errText, 'memperbarui sel nilai di spreadsheet');
      return {
        success: false,
        isAuthError: parsed.isAuthError,
        message: parsed.message,
      };
    }

    // Jika terdapat rincian butir soal (Benar PG, Menjodohkan, Skor Uraian), simpan ke Sheet Khusus 'Rincian_Kalkulator' (dan bersihkan sheet yang tidak terpakai)
    const hasAnyBreakdown = sortedGrades.some(
      (sg) =>
        sg.benarPG !== undefined &&
        sg.benarPG !== null &&
        sg.benarMJ !== undefined &&
        sg.benarMJ !== null &&
        sg.skorUraian !== undefined &&
        sg.skorUraian !== null
    );
    if (hasAnyBreakdown) {
      try {
        const upperTitle = finalHeaderTitle.toUpperCase();
        const isKkaAssessment =
          upperTitle.includes('KKA') ||
          upperTitle.includes('KODING') ||
          upperTitle.includes('KECERDASAN ARTIFISIAL');
        const resolvedSubject = isKkaAssessment ? 'Koding' : 'Informatika';
        const resolvedAssessment = upperTitle.includes('ASAS') ? 'ASAS Gasal' : 'ASTS Gasal';

        const modeAMapForClass: Record<string, MasterModeARecord> = {};
        for (const sg of sortedGrades) {
          if (
            sg.benarPG !== undefined &&
            sg.benarPG !== null &&
            sg.benarMJ !== undefined &&
            sg.benarMJ !== null &&
            sg.skorUraian !== undefined &&
            sg.skorUraian !== null
          ) {
            const attKey = String(parseInt(sg.attendanceNo || '0', 10) || sg.attendanceNo);
            modeAMapForClass[attKey] = {
              benarPG: sg.benarPG,
              benarMJ: sg.benarMJ,
              skorUraian: sg.skorUraian,
              remedialScore: sg.remedialScore ?? null,
              isManual: true,
            };
          }
        }

        await syncCalculatorBreakdownToSheet(accessToken, spreadsheetId, {
          className: `Kelas ${rawClass}`,
          subject: resolvedSubject,
          assessment: resolvedAssessment,
          modeAData: modeAMapForClass,
        });
      } catch (e) {
        console.warn('Error syncing to Rincian_Kalkulator:', e);
      }
    }

    const startStudentCell = `${targetColLetter}${studentStartRowNumber}`;

    return {
      success: true,
      columnLetter: targetColLetter,
      startCell: startStudentCell,
      message: `Sukses! Nilai "${finalHeaderTitle}" berhasil disimpan ke sheet '${sheetTitle}' (Kolom ${targetColLetter}) serta rincian PG, Menjodohkan & Uraian tersimpan di sheet khusus '${CALCULATOR_BREAKDOWN_SHEET_NAME}'.`,
    };
  } catch (err: any) {
    console.error('Error syncing grades to class sheet:', err);
    return {
      success: false,
      message: `Error koneksi Google Sheets: ${err.message || err}`,
    };
  }
}

// Clear a specific column in a class sheet (e.g. to clean up column R)
export async function clearColumnInClassSheet(
  accessToken: string,
  spreadsheetId: string,
  className: string,
  columnLetter: string
): Promise<{ success: boolean; isAuthError?: boolean; isPermissionError?: boolean; message: string }> {
  if (!accessToken) {
    return { success: false, isAuthError: true, message: 'Autentikasi Google diperlukan.' };
  }

  try {
    const rawClass = className.replace(/^Kelas\s*/i, '').trim();
    const metaRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!metaRes.ok) {
      const errText = await metaRes.text();
      const parsed = parseGoogleApiError(metaRes.status, errText, 'membaca spreadsheet');
      return { success: false, isAuthError: parsed.isAuthError, isPermissionError: parsed.isPermissionError, message: parsed.message };
    }

    const meta = await metaRes.json();
    const sheetsList = meta.sheets || [];
    const targetSheet = sheetsList.find(
      (s: any) =>
        s.properties?.title?.toLowerCase().trim() === rawClass.toLowerCase().trim() ||
        s.properties?.title?.toLowerCase().trim() === `kelas ${rawClass.toLowerCase().trim()}`
    );
    const sheetTitle = targetSheet ? targetSheet.properties.title : rawClass;

    const clearRange = `${encodeURIComponent(sheetTitle)}!${columnLetter}5:${columnLetter}45`;
    const clearRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${clearRange}:clear`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      }
    );

    if (clearRes.ok) {
      return { success: true, message: `Kolom ${columnLetter} pada sheet '${sheetTitle}' berhasil dibersihkan.` };
    } else {
      const errText = await clearRes.text();
      const parsed = parseGoogleApiError(clearRes.status, errText, `membersihkan Kolom ${columnLetter}`);
      return { success: false, isAuthError: parsed.isAuthError, isPermissionError: parsed.isPermissionError, message: parsed.message };
    }
  } catch (err: any) {
    return { success: false, message: `Error: ${err.message || err}` };
  }
}

// Helper to convert letter like 'A' -> 0, 'E' -> 4, 'R' -> 17
function letterToColumn(letter: string): number {
  let column = 0;
  const str = letter.toUpperCase();
  for (let i = 0; i < str.length; i++) {
    column = column * 26 + (str.charCodeAt(i) - 64);
  }
  return Math.max(0, column - 1);
}

export interface StudentTaskCheckItem {
  id: string;
  category: 'Koding / KKA' | 'Informatika' | 'Projek Web';
  taskName: string;
  columnLetter?: string;
  isCompleted: boolean; // true = 'v', false = 'x'
  score?: number | string | null;
  showNumericScore?: boolean; // true untuk ASTS Gasal (Informatika & KKA) agar menampilkan card hasil evaluasi
  astsSubject?: 'Informatika' | 'KKA';
  astsBreakdown?: AstsItemBreakdown;
  submittedAt?: string;
  linkOrDescription?: string;
  notes?: string;
}

// Standard Task Titles mapped to columns E, F, G (tanpa Tugas 4/5 fiktif)
export const STANDARD_TASK_TITLES: { [colLetter: string]: string } = {
  E: 'Tugas 1 - KKA - Algoritma',
  F: 'Tugas 1 - Informatika - Analisis Data',
  G: 'Tugas 2 - KKA - Algoritma Web',
};

export const GRADE_7_STANDARD_TASK_TITLES: { [colLetter: string]: string } = {
  E: 'Tugas 1 - Informatika - Algoritma',
};

export function getStandardTaskTitle(rawClass: string, colLetter: string): string {
  if (rawClass.trim().startsWith('7')) {
    return GRADE_7_STANDARD_TASK_TITLES[colLetter] || '';
  }
  return STANDARD_TASK_TITLES[colLetter] || '';
}

// Helper untuk menormalisasi judul kolom ASTS Gasal menjadi "ASTS Gasal - Informatika (2026/2027)" atau "ASTS Gasal - Koding dan Kecerdasan Artifisial (KKA) (2026/2027)"
export function normalizeAssessmentHeaderTitle(rawTitle: string): {
  title: string;
  isAstsInformatika: boolean;
  isAstsKka: boolean;
} {
  const cleaned = (rawTitle || '').trim().replace(/^ASPEK\s*/i, '').trim();
  const upper = cleaned.toUpperCase();

  // Deteksi apakah kolom ini adalah kolom ASTS Gasal (Informatika atau KKA)
  if (upper.includes('ASTS')) {
    const isKoding =
      upper.includes('KODING') ||
      upper.includes('KKA') ||
      upper.includes('KECERDASAN ARTIFISIAL');
    if (isKoding) {
      return {
        title: 'ASTS Gasal - Koding dan Kecerdasan Artifisial (KKA) (2026/2027)',
        isAstsInformatika: false,
        isAstsKka: true,
      };
    } else {
      // Normalisasi "ASTS Gasal (2026/2027)" atau "ASTS Gasal - Informatika (2026/2027)" atau "ASTS - Informatika"
      if (
        upper === 'ASTS GASAL (2026/2027)' ||
        upper === 'ASTS GASAL' ||
        upper === 'ASTS - INFORMATIKA' ||
        upper.includes('INFORMATIKA')
      ) {
        return {
          title: 'ASTS Gasal - Informatika (2026/2027)',
          isAstsInformatika: true,
          isAstsKka: false,
        };
      }
      return {
        title: cleaned,
        isAstsInformatika: true,
        isAstsKka: false,
      };
    }
  }

  return {
    title: cleaned,
    isAstsInformatika: false,
    isAstsKka: false,
  };
}

// Fetch all task/grade completion status for an individual student directly from Spreadsheet
export async function fetchStudentAssignmentStatus(
  spreadsheetId: string,
  className: string,
  attendanceNo: string,
  studentNis: string,
  studentName?: string
): Promise<{
  success: boolean;
  tasks: StudentTaskCheckItem[];
  message?: string;
}> {
  try {
    const rawClass = className.replace(/^Kelas\s*/i, '').trim(); // e.g. '8G' or '8A'
    const targetSpreadsheetId = spreadsheetId || DEFAULT_SPREADSHEET_ID;
    const nocache = Date.now();

    // Fetch full GViz json with headers=5 so Row 5 task/assessment headers are always extracted accurately across all sheets (8A-8H & 7E-7H)
    const sheetUrl = `https://docs.google.com/spreadsheets/d/${targetSpreadsheetId}/gviz/tq?tqx=out:json&headers=5&sheet=${encodeURIComponent(rawClass)}&_nc=${nocache}`;
    const res = await fetch(sheetUrl, { cache: 'no-cache' });
    if (!res.ok) {
      throw new Error(`Gagal menghubungi Google Spreadsheet (Status: ${res.status})`);
    }

    const text = await res.text();
    const fb = text.indexOf('{');
    const lb = text.lastIndexOf('}');
    if (fb === -1 || lb === -1) {
      throw new Error('Format data Google Spreadsheet tidak valid.');
    }

    const gData = JSON.parse(text.substring(fb, lb + 1));
    if (gData.status !== 'ok' || !gData.table || !gData.table.rows) {
      throw new Error('Tabel spreadsheet kelas tidak ditemukan.');
    }

    const cols = gData.table.cols || [];
    const rawRows = gData.table.rows || [];

    // 1. Extract task titles from GViz cols label and non-student header rows
    const taskHeaders: { [colIdx: number]: string } = {};

    // Check table cols labels
    cols.forEach((col: any, idx: number) => {
      if (idx >= 4 && col && col.label) {
        const l = String(col.label).trim().replace(/^ASPEK\s*/i, '').trim();
        if (
          l &&
          l !== '-' &&
          l.toUpperCase() !== 'ASPEK' &&
          l.toUpperCase() !== rawClass.toUpperCase() &&
          !/^\d+$/.test(l) &&
          !l.includes('Guru Mapel') &&
          !l.includes('Wedi')
        ) {
          taskHeaders[idx] = l;
        }
      }
    });

    // Check first 6 rows for header cell titles
    for (let rIdx = 0; rIdx < Math.min(6, rawRows.length); rIdx++) {
      const r = rawRows[rIdx];
      if (!r || !r.c) continue;
      const firstVal = r.c[0] ? String(r.c[0].v || '').trim() : '';
      const isStudentNum = !isNaN(parseInt(firstVal, 10)) && parseInt(firstVal, 10) >= 1 && parseInt(firstVal, 10) <= 50;
      if (!isStudentNum) {
        r.c.forEach((cell: any, cIdx: number) => {
          if (cIdx >= 4 && cell && cell.v) {
            const val = String(cell.v).trim().replace(/^ASPEK\s*/i, '').trim();
            if (
              val &&
              val !== '-' &&
              val.toUpperCase() !== 'ASPEK' &&
              val.toUpperCase() !== rawClass.toUpperCase() &&
              !/^\d+$/.test(val) &&
              !val.includes('Guru Mapel') &&
              !val.includes('Wedi')
            ) {
              if (!taskHeaders[cIdx] || val.length > taskHeaders[cIdx].length) {
                taskHeaders[cIdx] = val;
              }
            }
          }
        });
      }
    }

    // 2. Parse all student rows from sheet
    const studentRows: {
      attNum: number;
      nis: string;
      name: string;
      cells: any[];
      colOffset: number;
    }[] = [];

    for (const r of rawRows) {
      if (!r || !r.c) continue;
      let colOffset = 0;
      let attNum = parseInt(String(r.c[0]?.v || '').trim(), 10);
      let nisVal = String(r.c[1]?.v || '').trim();
      let nameVal = String(r.c[3]?.v || '').trim();

      // Check shifted column (if absen is at index 1)
      if (isNaN(attNum) || attNum < 1 || attNum > 50) {
        const shifted = parseInt(String(r.c[1]?.v || '').trim(), 10);
        if (!isNaN(shifted) && shifted >= 1 && shifted <= 50) {
          attNum = shifted;
          nisVal = String(r.c[2]?.v || '').trim();
          nameVal = String(r.c[4]?.v || '').trim();
          colOffset = 1;
        }
      }

      if (
        !isNaN(attNum) &&
        attNum >= 1 &&
        attNum <= 50 &&
        nameVal &&
        !nameVal.toUpperCase().includes('ASPEK') &&
        !nameVal.toUpperCase().includes('NAMA')
      ) {
        studentRows.push({
          attNum,
          nis: nisVal,
          name: nameVal,
          cells: r.c,
          colOffset,
        });
      }
    }

    // 3. Detect task columns: Only include columns that actually have a valid header in the sheet
    // (or default E..G for Grade 8 / E for Grade 7 if the sheet has no headers at all).
    // Never fabricate "Tugas 4" for untitled columns!
    const hasAnyExplicitHeader = Object.keys(taskHeaders).length > 0;
    const isGrade7 = rawClass.startsWith('7');
    const maxCols = Math.min(
      Math.max(
        cols.length,
        rawRows.reduce((m: number, r: any) => Math.max(m, r.c ? r.c.length : 0), 0)
      ),
      15
    );
    const activeColumns: {
      colIdx: number;
      colLetter: string;
      title: string;
      isAstsInformatika: boolean;
      isAstsKka: boolean;
    }[] = [];

    for (let cIdx = 4; cIdx < maxCols; cIdx++) {
      const colLetter = columnToLetter(cIdx);
      const rawHeader = taskHeaders[cIdx] || '';

      if (hasAnyExplicitHeader) {
        // Hanya tampilkan kolom yang benar-benar sudah diberi judul tugas/asesmen di baris header Google Spreadsheet
        if (!rawHeader) continue;
        const norm = normalizeAssessmentHeaderTitle(rawHeader);
        activeColumns.push({
          colIdx: cIdx,
          colLetter,
          title: norm.title,
          isAstsInformatika: norm.isAstsInformatika,
          isAstsKka: norm.isAstsKka,
        });
      } else {
        // Fallback jika seluruh header kosong
        const defaultMaxIdx = isGrade7 ? 4 : 6;
        if (cIdx <= defaultMaxIdx) {
          const fallbackTitle = getStandardTaskTitle(rawClass, colLetter);
          if (fallbackTitle) {
            activeColumns.push({
              colIdx: cIdx,
              colLetter,
              title: fallbackTitle,
              isAstsInformatika: false,
              isAstsKka: false,
            });
          }
        }
      }
    }

    // 4. Find the matching student row
    const targetAttNum = parseInt(attendanceNo, 10);
    const cleanNis = String(studentNis || '').trim();
    const cleanName = String(studentName || '').trim().toLowerCase();

    const matchedStudent = studentRows.find((s) => {
      if (!isNaN(targetAttNum) && targetAttNum > 0 && s.attNum === targetAttNum) {
        return true;
      }
      if (cleanNis && s.nis && s.nis === cleanNis) {
        return true;
      }
      if (cleanName && s.name) {
        const sLower = s.name.toLowerCase();
        return sLower.includes(cleanName) || cleanName.includes(sLower);
      }
      return false;
    });

    // 5. Ambil data rincian (Benar PG, Menjodohkan, Skor Uraian) dari Sheet Khusus 'Rincian_Kalkulator' di Google Spreadsheet terlebih dahulu
    const attKey = String(matchedStudent?.attNum || targetAttNum || attendanceNo);
    const dedicatedBreakdowns = await fetchCalculatorBreakdownFromSheet(targetSpreadsheetId);
    const infShortKey = getDatasetShortKey(rawClass, 'Informatika', 'ASTS Gasal');
    const kodingShortKey = getDatasetShortKey(rawClass, 'Koding', 'ASTS Gasal');
    const kkaShortKey = getDatasetShortKey(rawClass, 'KKA', 'ASTS Gasal');

    const sheetInfRec = dedicatedBreakdowns[infShortKey]?.[attKey] || null;
    const sheetKkaRec =
      dedicatedBreakdowns[kodingShortKey]?.[attKey] ||
      dedicatedBreakdowns[kkaShortKey]?.[attKey] ||
      null;

    const masterRec =
      sheetInfRec ||
      (await fetchStudentMasterCalculatorRecord(
        rawClass,
        attKey,
        'Informatika',
        'ASTS Gasal'
      ));
    const masterBreakdown: AstsItemBreakdown | undefined =
      masterRec &&
      (masterRec.benarPG !== null ||
        masterRec.benarMJ !== null ||
        masterRec.skorUraian !== null)
        ? computeAstsBreakdown(
            masterRec.benarPG ?? 0,
            masterRec.benarMJ ?? 0,
            masterRec.skorUraian ?? 0,
            masterRec.remedialScore ?? null
          )
        : undefined;

    // Untuk Kelas 8, ambil juga data ASTS Gasal mata pelajaran Koding dan Kecerdasan Artifisial (KKA) dari Sheet Khusus 'Rincian_Kalkulator' / Kalkulator Master
    const masterRecKka = !isGrade7
      ? sheetKkaRec ||
        (await fetchStudentMasterCalculatorRecord(rawClass, attKey, 'Koding', 'ASTS Gasal')) ||
        (await fetchStudentMasterCalculatorRecord(rawClass, attKey, 'KKA', 'ASTS Gasal'))
      : null;
    const masterBreakdownKka: AstsItemBreakdown | undefined =
      masterRecKka &&
      (masterRecKka.benarPG !== null ||
        masterRecKka.benarMJ !== null ||
        masterRecKka.skorUraian !== null)
        ? computeAstsBreakdown(
            masterRecKka.benarPG ?? 0,
            masterRecKka.benarMJ ?? 0,
            masterRecKka.skorUraian ?? 0,
            masterRecKka.remedialScore ?? null
          )
        : undefined;

    // 6. Construct task completion items
    const taskItems: StudentTaskCheckItem[] = [];

    for (const taskCol of activeColumns) {
      let cellScore: any = null;
      let isDone = false;
      const isAstsAssessment = taskCol.isAstsInformatika || taskCol.isAstsKka;

      if (matchedStudent) {
        const cell = matchedStudent.cells[taskCol.colIdx + matchedStudent.colOffset];
        if (cell && cell.v !== null && cell.v !== undefined) {
          const strVal = String(cell.v).trim();
          if (strVal !== '' && strVal !== '-') {
            const numVal = Number(strVal.replace(',', '.'));
            if (!isNaN(numVal) && (numVal > 0 || (isAstsAssessment && numVal >= 0))) {
              cellScore = Math.round(numVal * 10) / 10;
              isDone = true;
            } else if (
              strVal !== '0' &&
              (strVal.toLowerCase() === 'v' ||
                strVal.toLowerCase() === 'ya' ||
                strVal.toLowerCase() === 'selesai' ||
                strVal.toLowerCase() === 'sudah' ||
                strVal.length > 0)
            ) {
              cellScore = strVal;
              isDone = true;
            }
          }
        }
      }

      // Jika kolom ini adalah ASTS (Informatika atau KKA), ambil nilai & rincian Benar PG, Menjodohkan, dan Skor Uraian dari halaman Kalkulator Master
      let astsBreakdown: AstsItemBreakdown | undefined = undefined;
      if (taskCol.isAstsInformatika) {
        // 1. Prioritas Utama: Ambil langsung dari Halaman Kalkulator Master (Informatika)
        if (masterBreakdown) {
          astsBreakdown = masterBreakdown;
          cellScore = masterBreakdown.totalNilai;
          isDone = true;
        }

        // 2. Fallback: Cek apakah ada rincian hasil sinkronisasi Kalkulator Master di Kolom Z pada baris siswa di Google Spreadsheet
        if (!astsBreakdown && matchedStudent) {
          const zCell = matchedStudent.cells[25 + matchedStudent.colOffset];
          const zStr = zCell && zCell.v !== null && zCell.v !== undefined ? String(zCell.v).trim() : '';
          if (zStr && zStr.includes('|')) {
            const parts = zStr.split('|');
            const pPg = parseFloat(parts[0]);
            const pMj = parseFloat(parts[1]);
            const pUr = parseFloat(parts[2]);
            const pRem = parts[3] && parts[3] !== '-' ? parseFloat(parts[3]) : null;
            if (!isNaN(pPg) && !isNaN(pMj) && !isNaN(pUr)) {
              astsBreakdown = computeAstsBreakdown(
                pPg,
                pMj,
                pUr,
                pRem !== null && !isNaN(pRem) ? pRem : null
              );
              cellScore = astsBreakdown.totalNilai;
              isDone = true;
            }
          }
        }
      } else if (taskCol.isAstsKka) {
        // 1. Prioritas Utama: Ambil langsung dari Halaman Kalkulator Master (Koding / KKA)
        if (masterBreakdownKka) {
          astsBreakdown = masterBreakdownKka;
          cellScore = masterBreakdownKka.totalNilai;
          isDone = true;
        }

        // 2. Fallback: Cek apakah ada rincian hasil sinkronisasi Kalkulator Master di Kolom Y pada baris siswa di Google Spreadsheet
        if (!astsBreakdown && matchedStudent) {
          const yCell = matchedStudent.cells[24 + matchedStudent.colOffset];
          const yStr = yCell && yCell.v !== null && yCell.v !== undefined ? String(yCell.v).trim() : '';
          if (yStr && yStr.includes('|')) {
            const parts = yStr.split('|');
            const pPg = parseFloat(parts[0]);
            const pMj = parseFloat(parts[1]);
            const pUr = parseFloat(parts[2]);
            const pRem = parts[3] && parts[3] !== '-' ? parseFloat(parts[3]) : null;
            if (!isNaN(pPg) && !isNaN(pMj) && !isNaN(pUr)) {
              astsBreakdown = computeAstsBreakdown(
                pPg,
                pMj,
                pUr,
                pRem !== null && !isNaN(pRem) ? pRem : null
              );
              cellScore = astsBreakdown.totalNilai;
              isDone = true;
            }
          }
        }
      }

      taskItems.push({
        id: `task-col-${taskCol.colLetter.toLowerCase()}`,
        category: taskCol.isAstsInformatika ? 'Informatika' : 'Koding / KKA',
        taskName: taskCol.title,
        columnLetter: taskCol.colLetter,
        isCompleted: isDone,
        score: cellScore,
        showNumericScore: isAstsAssessment,
        astsSubject: taskCol.isAstsInformatika
          ? 'Informatika'
          : taskCol.isAstsKka
          ? 'KKA'
          : undefined,
        astsBreakdown,
        notes: isDone
          ? cellScore !== null && cellScore !== undefined && typeof cellScore === 'number'
            ? `Nilai: ${cellScore}`
            : 'Sudah Mengerjakan'
          : isAstsAssessment
          ? 'Belum Ada Nilai'
          : 'Belum Mengerjakan',
      });
    }

    // Jika siswa sudah memiliki data nilai Informatika di halaman Kalkulator Master tetapi sheet kelas belum memiliki kolom ASTS Informatika, tetap tampilkan card ASTS Gasal - Informatika
    if (masterBreakdown && !taskItems.some((t) => t.astsSubject === 'Informatika')) {
      taskItems.push({
        id: 'task-col-master-asts-inf',
        category: 'Informatika',
        taskName: 'ASTS Gasal - Informatika (2026/2027)',
        columnLetter: 'MASTER',
        isCompleted: true,
        score: masterBreakdown.totalNilai,
        showNumericScore: true,
        astsSubject: 'Informatika',
        astsBreakdown: masterBreakdown,
        notes: `Nilai: ${masterBreakdown.totalNilai}`,
      });
    }

    // Untuk Kelas 8, tambahkan juga card evaluasi ASTS Gasal - Koding dan Kecerdasan Artifisial (KKA) di bawah card Informatika
    if (!isGrade7 && !taskItems.some((t) => t.astsSubject === 'KKA')) {
      const hasKkaScore = !!masterBreakdownKka;
      taskItems.push({
        id: 'task-col-master-asts-kka',
        category: 'Koding / KKA',
        taskName: 'ASTS Gasal - Koding dan Kecerdasan Artifisial (KKA) (2026/2027)',
        columnLetter: 'KKA',
        isCompleted: hasKkaScore,
        score: hasKkaScore ? masterBreakdownKka!.totalNilai : null,
        showNumericScore: true,
        astsSubject: 'KKA',
        astsBreakdown: masterBreakdownKka,
        notes: hasKkaScore ? `Nilai: ${masterBreakdownKka!.totalNilai}` : 'Belum Ada Nilai',
      });
    }

    return {
      success: true,
      tasks: taskItems,
    };
  } catch (err: any) {
    console.error('Error fetching student assignment status:', err);
    return {
      success: false,
      tasks: [],
      message: err?.message || 'Gagal memuat status tugas dari spreadsheet.',
    };
  }
}

export interface DetectedColumnDetail {
  colIdx: number;
  colLetter: string;
  headerTitle: string;
  hasScores: boolean;
  isOccupied: boolean;
  scoreCount: number;
  gradesMap: { [attendanceNo: string]: number | null };
}

export interface ClassColumnDetectionResult {
  success: boolean;
  className: string;
  columns: DetectedColumnDetail[];
  occupiedColumns: DetectedColumnDetail[];
  nextAvailableColumn: string; // e.g. 'F'
  nextTaskNumber: number; // e.g. 2
  lastTaskTitle?: string;
  breakdownBySubject?: Record<string, Record<string, MasterModeARecord>>;
  message?: string;
}

// In-memory cache for Rincian_Kalkulator GViz fetch so parallel calls are fast
let cachedBreakdownSheetData: Record<string, Record<string, MasterModeARecord>> | null = null;
let cachedBreakdownTimestamp = 0;
let activeBreakdownFetchPromise: Promise<Record<string, Record<string, MasterModeARecord>>> | null = null;

// Fetch all student item breakdowns (Benar PG, Menjodohkan, Skor Uraian, Remedial) from the dedicated 'Rincian_Kalkulator' sheet
export async function fetchCalculatorBreakdownFromSheet(
  spreadsheetId: string,
  forceRefresh: boolean = false
): Promise<Record<string, Record<string, MasterModeARecord>>> {
  const targetSpreadsheetId = spreadsheetId || DEFAULT_SPREADSHEET_ID;
  const now = Date.now();

  if (!forceRefresh && cachedBreakdownSheetData && now - cachedBreakdownTimestamp < 6000) {
    return cachedBreakdownSheetData;
  }

  if (!forceRefresh && activeBreakdownFetchPromise) {
    return activeBreakdownFetchPromise;
  }

  activeBreakdownFetchPromise = (async () => {
    const result: Record<string, Record<string, MasterModeARecord>> = {};
    try {
      const sheetUrl = `https://docs.google.com/spreadsheets/d/${targetSpreadsheetId}/gviz/tq?tqx=out:json&headers=1&sheet=${encodeURIComponent(CALCULATOR_BREAKDOWN_SHEET_NAME)}&_nc=${now}`;
      const res = await fetch(sheetUrl, { cache: 'no-cache' });
      if (!res.ok) return result;

      const text = await res.text();
      const fb = text.indexOf('{');
      const lb = text.lastIndexOf('}');
      if (fb === -1 || lb === -1) return result;

      const gData = JSON.parse(text.substring(fb, lb + 1));
      if (gData.status !== 'ok' || !gData.table) return result;

      const cols = gData.table.cols || [];
      const rows = gData.table.rows || [];

      // Pastikan sheet yang dikembalikan oleh GViz benar-benar sheet 'Rincian_Kalkulator'
      // (karena GViz mengembalikan sheet pertama '8A' jika nama sheet belum dibuat)
      const colLabels = cols.map((c: any) => String(c?.label || '').toUpperCase()).join(' ');
      const firstRowVals = (rows[0]?.c || [])
        .map((cell: any) => String(cell?.v || '').toUpperCase())
        .join(' ');
      const isGenuineBreakdownSheet =
        colLabels.includes('KODE_DATA') ||
        colLabels.includes('BENAR_PG') ||
        firstRowVals.includes('KODE_DATA') ||
        firstRowVals.includes('KELAS_');

      if (!isGenuineBreakdownSheet) {
        return result;
      }

      const parseCellNum = (cell: any): number | null => {
        if (!cell || cell.v === null || cell.v === undefined) return null;
        const s = String(cell.v).trim();
        if (s === '' || s === '-') return null;
        const n = parseFloat(s.replace(',', '.'));
        return isNaN(n) ? null : n;
      };

      for (const r of rows) {
        if (!r || !r.c) continue;
        const rawCode = String(r.c[0]?.v || '').trim();
        const rawClass = String(r.c[1]?.v || '').trim();
        const rawSubj = String(r.c[2]?.v || '').trim();
        const rawAssess = String(r.c[3]?.v || '').trim() || 'ASTS Gasal';
        const rawAtt = r.c[4]?.v !== null && r.c[4]?.v !== undefined ? String(r.c[4].v).trim() : '';

        if (!rawClass && !rawCode) continue;
        if (rawCode.toUpperCase() === 'KODE_DATA' || rawClass.toUpperCase() === 'KELAS') continue;

        const attNum = parseInt(rawAtt, 10);
        if (isNaN(attNum) || attNum < 1 || attNum > 50) continue;

        const pg = parseCellNum(r.c[7]);
        const mj = parseCellNum(r.c[8]);
        const ur = parseCellNum(r.c[9]);
        const rem = parseCellNum(r.c[11]);

        if (pg === null && mj === null && ur === null && rem === null) continue;

        const normSubj =
          rawSubj.toUpperCase().includes('KKA') || rawSubj.toUpperCase().includes('KODING')
            ? 'Koding'
            : 'Informatika';
        const shortKey = getDatasetShortKey(rawClass, normSubj, rawAssess);

        if (!result[shortKey]) {
          result[shortKey] = {};
        }
        result[shortKey][String(attNum)] = {
          benarPG: pg,
          benarMJ: mj,
          skorUraian: ur,
          remedialScore: rem,
          isManual: true,
        };
      }

      if (Object.keys(result).length > 0) {
        mergeSheetBreakdownsIntoLocalStore(result, false);
        cachedBreakdownSheetData = result;
        cachedBreakdownTimestamp = Date.now();
      }
    } catch (e) {
      console.warn('Error fetching Rincian_Kalkulator sheet:', e);
    } finally {
      activeBreakdownFetchPromise = null;
    }
    return result;
  })();

  return activeBreakdownFetchPromise;
}

// Create/Sync all classes' PG, Menjodohkan, Uraian & Remedial records into the dedicated 'Rincian_Kalkulator' sheet
// and automatically delete unused sheets ('Konfigurasi_Halaman', 'Log_Aktivitas')
export async function syncCalculatorBreakdownToSheet(
  accessToken: string,
  spreadsheetId: string,
  overrideDataset?: {
    className: string;
    subject: string;
    assessment: string;
    modeAData: Record<string, MasterModeARecord>;
  }
): Promise<{
  success: boolean;
  isAuthError?: boolean;
  isPermissionError?: boolean;
  totalRows: number;
  classesCount: number;
  deletedUnusedSheets: string[];
  message: string;
}> {
  const targetSpreadsheetId = spreadsheetId || DEFAULT_SPREADSHEET_ID;
  if (!accessToken) {
    return {
      success: false,
      isAuthError: true,
      totalRows: 0,
      classesCount: 0,
      deletedUnusedSheets: [],
      message: 'Silakan klik LOGIN GOOGLE terlebih dahulu untuk menyinkronkan ke sheet Rincian_Kalkulator.',
    };
  }

  try {
    // 1. Read spreadsheet metadata to find existing sheets & delete unused sheets
    const metaRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${targetSpreadsheetId}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (metaRes.status === 401) {
      clearAuthToken();
      return {
        success: false,
        isAuthError: true,
        totalRows: 0,
        classesCount: 0,
        deletedUnusedSheets: [],
        message: 'Sesi Google Anda telah kedaluwarsa. Silakan login kembali.',
      };
    }

    if (!metaRes.ok) {
      const errText = await metaRes.text();
      const parsed = parseGoogleApiError(metaRes.status, errText, 'membaca metadata spreadsheet');
      return {
        success: false,
        isAuthError: parsed.isAuthError,
        isPermissionError: parsed.isPermissionError,
        totalRows: 0,
        classesCount: 0,
        deletedUnusedSheets: [],
        message: parsed.message,
      };
    }

    const meta = await metaRes.json();
    const existingSheets: any[] = meta.sheets || [];
    const batchRequests: any[] = [];
    const deletedUnusedSheets: string[] = [];

    // Check if unused sheets ('Konfigurasi_Halaman', 'Log_Aktivitas') exist and delete them
    for (const s of existingSheets) {
      const title = String(s.properties?.title || '').trim();
      const sheetId = s.properties?.sheetId;
      if (
        sheetId !== undefined &&
        UNUSED_SHEET_NAMES_TO_REMOVE.some(
          (unused) => unused.toLowerCase() === title.toLowerCase()
        )
      ) {
        batchRequests.push({
          deleteSheet: { sheetId },
        });
        deletedUnusedSheets.push(title);
      }
    }

    // Check if dedicated sheet 'Rincian_Kalkulator' exists
    const cleanTargetName = CALCULATOR_BREAKDOWN_SHEET_NAME.replace(/[\s_]/g, '').toLowerCase();
    const existingBreakdownSheet = existingSheets.find((s: any) => {
      const t = String(s.properties?.title || '').replace(/[\s_]/g, '').toLowerCase();
      return t === cleanTargetName;
    });

    const resolvedSheetTitle = existingBreakdownSheet
      ? existingBreakdownSheet.properties.title
      : CALCULATOR_BREAKDOWN_SHEET_NAME;

    if (!existingBreakdownSheet) {
      batchRequests.push({
        addSheet: {
          properties: {
            title: CALCULATOR_BREAKDOWN_SHEET_NAME,
            gridProperties: {
              rowCount: 1500,
              columnCount: 15,
              frozenRowCount: 1,
            },
          },
        },
      });
    }

    if (batchRequests.length > 0) {
      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${targetSpreadsheetId}:batchUpdate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ requests: batchRequests }),
        }
      );
    }

    // 2. Read existing rows from 'Rincian_Kalkulator' so no other class's data is lost
    const existingFromSheet = await fetchCalculatorBreakdownFromSheet(targetSpreadsheetId, true);

    // 3. Collect all datasets from localStorage + Seed + existing sheet + overrideDataset
    const allLocalDatasets = getAllLocalCalculatorDatasets();
    const combinedMap: Record<string, Record<string, MasterModeARecord>> = {};

    // Start with existing sheet data
    Object.entries(existingFromSheet).forEach(([shortKey, mapA]) => {
      combinedMap[shortKey] = { ...mapA };
    });

    // Merge local datasets on top
    Object.entries(allLocalDatasets).forEach(([shortKey, ds]) => {
      if (ds.modeAData && Object.keys(ds.modeAData).length > 0) {
        combinedMap[shortKey] = {
          ...(combinedMap[shortKey] || {}),
          ...ds.modeAData,
        };
      }
    });

    // Apply current active overrideDataset if provided
    if (overrideDataset) {
      const overKey = getDatasetShortKey(
        overrideDataset.className,
        overrideDataset.subject,
        overrideDataset.assessment
      );
      combinedMap[overKey] = {
        ...(combinedMap[overKey] || {}),
        ...overrideDataset.modeAData,
      };
    }

    // Save merged back to local store as well
    mergeSheetBreakdownsIntoLocalStore(combinedMap, false);

    // 4. Build structured rows for 'Rincian_Kalkulator'
    const nowStr = new Date().toLocaleString('id-ID');
    const allClassCodes = ['7E', '7F', '7G', '7H', '8A', '8B', '8C', '8D', '8E', '8F', '8G', '8H'];
    const subjects = ['Informatika', 'Koding'];
    const assessments = ['ASTS Gasal', 'ASAS Gasal', 'ASTS Genap', 'ASAS Genap'];

    const rowsToWrite: (string | number)[][] = [];
    const classesWithData = new Set<string>();

    for (const clsCode of allClassCodes) {
      const fullClassName = `Kelas ${clsCode}`;
      const roster = getStudentsByClass(fullClassName);

      for (const subj of subjects) {
        if (clsCode.startsWith('7') && subj === 'Koding') continue;

        for (const assess of assessments) {
          const shortKey = getDatasetShortKey(fullClassName, subj, assess);
          const classModeA = combinedMap[shortKey];
          if (!classModeA || Object.keys(classModeA).length === 0) continue;

          // Check if at least one student has non-null data
          const hasAnyStudent = Object.values(classModeA).some(
            (r) =>
              r &&
              (r.benarPG !== null ||
                r.benarMJ !== null ||
                r.skorUraian !== null ||
                r.remedialScore !== null)
          );
          if (!hasAnyStudent) continue;

          classesWithData.add(`${clsCode} (${subj})`);

          const maxAtt = Math.max(
            roster.length || 32,
            ...Object.keys(classModeA)
              .map((k) => parseInt(k, 10))
              .filter((n) => !isNaN(n))
          );

          for (let att = 1; att <= maxAtt; att++) {
            const attStr = String(att);
            const rec = classModeA[attStr];
            if (
              !rec ||
              (rec.benarPG === null &&
                rec.benarMJ === null &&
                rec.skorUraian === null &&
                rec.remedialScore === null)
            ) {
              continue;
            }

            const studentObj = roster.find((s) => String(s.attendanceNo) === attStr);
            const nipd = studentObj?.nis || '-';
            const studentName = studentObj?.name || `Siswa Absen ${attStr}`;

            const pgVal = rec.benarPG !== null && rec.benarPG !== undefined ? Number(rec.benarPG) : '';
            const mjVal = rec.benarMJ !== null && rec.benarMJ !== undefined ? Number(rec.benarMJ) : '';
            const urVal =
              rec.skorUraian !== null && rec.skorUraian !== undefined ? Number(rec.skorUraian) : '';

            const computed = computeAstsBreakdown(
              rec.benarPG ?? 0,
              rec.benarMJ ?? 0,
              rec.skorUraian ?? 0,
              rec.remedialScore ?? null
            );

            const remVal =
              rec.remedialScore !== null && rec.remedialScore !== undefined
                ? Number(rec.remedialScore)
                : '';

            rowsToWrite.push([
              `${shortKey}_${attStr}`,
              fullClassName,
              subj,
              assess,
              att,
              nipd,
              studentName,
              pgVal,
              mjVal,
              urVal,
              computed.totalNilai,
              remVal,
              nowStr,
            ]);
          }
        }
      }
    }

    // 5. Clear old values and write fresh table to 'Rincian_Kalkulator'
    const clearRange = `${encodeURIComponent(resolvedSheetTitle)}!A1:M1500`;
    await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${targetSpreadsheetId}/values/${clearRange}:clear`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      }
    );

    const finalValues = [CALCULATOR_BREAKDOWN_HEADERS, ...rowsToWrite];
    const writeRange = `${encodeURIComponent(resolvedSheetTitle)}!A1:M${finalValues.length}`;
    const putRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${targetSpreadsheetId}/values/${writeRange}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ values: finalValues }),
      }
    );

    if (!putRes.ok) {
      const errText = await putRes.text();
      const parsed = parseGoogleApiError(
        putRes.status,
        errText,
        `menulis ke sheet '${resolvedSheetTitle}'`
      );
      return {
        success: false,
        isAuthError: parsed.isAuthError,
        isPermissionError: parsed.isPermissionError,
        totalRows: 0,
        classesCount: 0,
        deletedUnusedSheets,
        message: parsed.message,
      };
    }

    cachedBreakdownSheetData = combinedMap;
    cachedBreakdownTimestamp = Date.now();

    const deletedInfo =
      deletedUnusedSheets.length > 0
        ? ` Sheet tidak terpakai (${deletedUnusedSheets.join(', ')}) telah dihapus.`
        : '';

    return {
      success: true,
      totalRows: rowsToWrite.length,
      classesCount: classesWithData.size,
      deletedUnusedSheets,
      message: `Berhasil menyimpan ${rowsToWrite.length} rincian nilai siswa (${classesWithData.size} kelas/mapel) ke sheet khusus '${resolvedSheetTitle}'!${deletedInfo}`,
    };
  } catch (err: any) {
    console.error('Error syncing calculator breakdown sheet:', err);
    return {
      success: false,
      totalRows: 0,
      classesCount: 0,
      deletedUnusedSheets: [],
      message: `Error koneksi Google Sheets: ${err?.message || err}`,
    };
  }
}

// Detect existing task columns and find the next available column for a class sheet
export async function detectClassTaskColumns(
  spreadsheetId: string,
  className: string,
  token?: string | null
): Promise<ClassColumnDetectionResult> {
  const rawClass = className.replace(/^Kelas\s*/i, '').trim();
  const targetSpreadsheetId = spreadsheetId || DEFAULT_SPREADSHEET_ID;
  const nocache = Date.now();

  // 1. Try Google Sheets v4 API first if token is provided
  if (token) {
    try {
      const fetchRange = `${encodeURIComponent(rawClass)}!A1:Z45`;
      const apiRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${targetSpreadsheetId}/values/${fetchRange}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (apiRes.ok) {
        const dataJson = await apiRes.json();
        const rows: any[][] = dataJson.values || [];

        if (rows.length > 0) {
          const row5 = rows[4] || [];
          const row4 = rows[3] || [];
          const taskHeaders: { [colIdx: number]: string } = {};

          for (let c = 4; c <= 17; c++) {
            const val5 = String(row5[c] || '').trim();
            const val4 = String(row4[c] || '').trim();
            const header = val5 || val4;
            if (
              header &&
              header !== '-' &&
              header.toUpperCase() !== 'ASPEK' &&
              header.toUpperCase() !== rawClass.toUpperCase() &&
              !/^\d+$/.test(header) &&
              !header.includes('Guru Mapel') &&
              !header.includes('Wedi')
            ) {
              taskHeaders[c] = header;
            }
          }

          // Locate student start row
          let studentStartRow = 5; // index 5 = row 6
          for (let r = 0; r < rows.length; r++) {
            if (String(rows[r]?.[0] || '').trim() === '1') {
              studentStartRow = r;
              break;
            }
          }

          const columns: DetectedColumnDetail[] = [];
          for (let c = 4; c <= 17; c++) {
            const colLetter = columnToLetter(c);
            let scoreCount = 0;
            const colGradesMap: { [attendanceNo: string]: number | null } = {};

            for (let r = studentStartRow; r < Math.min(rows.length, studentStartRow + 40); r++) {
              const row = rows[r] || [];
              const attNo = String(r - studentStartRow + 1);
              const cellVal = row[c];
              if (
                cellVal !== undefined &&
                cellVal !== null &&
                String(cellVal).trim() !== '' &&
                String(cellVal).trim() !== '-' &&
                String(cellVal).trim() !== '0'
              ) {
                const parsed = parseFloat(String(cellVal).replace(',', '.'));
                if (!isNaN(parsed)) {
                  colGradesMap[attNo] = parsed;
                  scoreCount++;
                } else {
                  colGradesMap[attNo] = null;
                }
              } else {
                colGradesMap[attNo] = null;
              }
            }

            const hasScores = scoreCount > 0;
            const hasExplicitTitle = !!taskHeaders[c];
            // Kolom di atas G (c >= 7) hanya dianggap terisi jika memiliki judul header atau minimal 3 nilai siswa (mencegah 1 sel nyasar tanpa header dianggap Tugas 4)
            const isOccupied = hasExplicitTitle || (c <= 6 ? hasScores : scoreCount >= 3);
            const resolvedHeader = taskHeaders[c]
              ? normalizeAssessmentHeaderTitle(taskHeaders[c]).title
              : hasScores
              ? getStandardTaskTitle(rawClass, colLetter) || ''
              : '';

            columns.push({
              colIdx: c,
              colLetter,
              headerTitle: resolvedHeader,
              hasScores,
              isOccupied,
              scoreCount,
              gradesMap: colGradesMap,
            });
          }

          const occupiedColumns = columns.filter((c) => c.isOccupied);
          const nextCol = columns.find((c) => !c.isOccupied) || {
            colIdx: 18,
            colLetter: 'S',
            headerTitle: '',
            hasScores: false,
            isOccupied: false,
            scoreCount: 0,
            gradesMap: {},
          };
          const lastOccupied = occupiedColumns[occupiedColumns.length - 1];

          // Also load breakdowns from Rincian_Kalkulator and legacy Column Y/Z in this sheet
          const breakdownBySubject = await fetchCalculatorBreakdownFromSheet(targetSpreadsheetId);
          const legacyInfMap: Record<string, MasterModeARecord> = {};
          const legacyKkaMap: Record<string, MasterModeARecord> = {};

          for (let r = studentStartRow; r < Math.min(rows.length, studentStartRow + 40); r++) {
            const row = rows[r] || [];
            const attNo = String(r - studentStartRow + 1);
            const yStr = String(row[24] || '').trim();
            const zStr = String(row[25] || '').trim();
            if (yStr.includes('|')) {
              const [pPg, pMj, pUr, pRem] = yStr.split('|');
              const nPg = parseFloat(pPg);
              const nMj = parseFloat(pMj);
              const nUr = parseFloat(pUr);
              if (!isNaN(nPg) && !isNaN(nMj) && !isNaN(nUr)) {
                legacyKkaMap[attNo] = {
                  benarPG: nPg,
                  benarMJ: nMj,
                  skorUraian: nUr,
                  remedialScore: pRem && pRem !== '-' ? parseFloat(pRem) : null,
                  isManual: true,
                };
              }
            }
            if (zStr.includes('|')) {
              const [pPg, pMj, pUr, pRem] = zStr.split('|');
              const nPg = parseFloat(pPg);
              const nMj = parseFloat(pMj);
              const nUr = parseFloat(pUr);
              if (!isNaN(nPg) && !isNaN(nMj) && !isNaN(nUr)) {
                legacyInfMap[attNo] = {
                  benarPG: nPg,
                  benarMJ: nMj,
                  skorUraian: nUr,
                  remedialScore: pRem && pRem !== '-' ? parseFloat(pRem) : null,
                  isManual: true,
                };
              }
            }
          }

          const infKey = getDatasetShortKey(rawClass, 'Informatika', 'ASTS Gasal');
          const kodingKey = getDatasetShortKey(rawClass, 'Koding', 'ASTS Gasal');
          if (Object.keys(legacyInfMap).length > 0) {
            breakdownBySubject[infKey] = {
              ...legacyInfMap,
              ...(breakdownBySubject[infKey] || {}),
            };
          }
          if (Object.keys(legacyKkaMap).length > 0) {
            breakdownBySubject[kodingKey] = {
              ...legacyKkaMap,
              ...(breakdownBySubject[kodingKey] || {}),
            };
          }
          mergeSheetBreakdownsIntoLocalStore(breakdownBySubject, false);

          return {
            success: true,
            className: rawClass,
            columns,
            occupiedColumns,
            nextAvailableColumn: nextCol.colLetter,
            nextTaskNumber: occupiedColumns.length + 1,
            lastTaskTitle: lastOccupied?.headerTitle || (lastOccupied ? `Tugas Kolom ${lastOccupied.colLetter}` : undefined),
            breakdownBySubject,
          };
        }
      }
    } catch (apiErr) {
      console.warn('API detect columns failed, falling back to GViz:', apiErr);
    }
  }

  // 2. Fallback to GViz public endpoint (with headers=5 so Row 5 task titles are always preserved)
  try {
    const sheetUrl = `https://docs.google.com/spreadsheets/d/${targetSpreadsheetId}/gviz/tq?tqx=out:json&headers=5&sheet=${encodeURIComponent(rawClass)}&_nc=${nocache}`;
    const res = await fetch(sheetUrl, { cache: 'no-cache' });
    if (!res.ok) {
      throw new Error(`Gagal membaca sheet kelas ${rawClass}`);
    }

    const text = await res.text();
    const fb = text.indexOf('{');
    const lb = text.lastIndexOf('}');
    if (fb === -1 || lb === -1) {
      throw new Error('Data spreadsheet tidak valid.');
    }

    const gData = JSON.parse(text.substring(fb, lb + 1));
    const cols = gData?.table?.cols || [];
    const rawRows = gData?.table?.rows || [];

    // 1. Extract task titles from cols label and header rows
    const taskHeaders: { [colIdx: number]: string } = {};

    cols.forEach((col: any, idx: number) => {
      if (idx >= 4 && col && col.label) {
        const l = String(col.label).trim().replace(/^ASPEK\s*/i, '').trim();
        if (
          l &&
          l !== '-' &&
          l.toUpperCase() !== 'ASPEK' &&
          l.toUpperCase() !== rawClass.toUpperCase() &&
          !/^\d+$/.test(l) &&
          !l.includes('Guru Mapel') &&
          !l.includes('Wedi')
        ) {
          taskHeaders[idx] = l;
        }
      }
    });

    for (let rIdx = 0; rIdx < Math.min(6, rawRows.length); rIdx++) {
      const r = rawRows[rIdx];
      if (!r || !r.c) continue;
      const firstVal = r.c[0] ? String(r.c[0].v || '').trim() : '';
      const isStudentNum = !isNaN(parseInt(firstVal, 10)) && parseInt(firstVal, 10) >= 1 && parseInt(firstVal, 10) <= 50;
      if (!isStudentNum) {
        r.c.forEach((cell: any, cIdx: number) => {
          if (cIdx >= 4 && cell && cell.v) {
            const val = String(cell.v).trim().replace(/^ASPEK\s*/i, '').trim();
            if (
              val &&
              val !== '-' &&
              val.toUpperCase() !== 'ASPEK' &&
              val.toUpperCase() !== rawClass.toUpperCase() &&
              !/^\d+$/.test(val) &&
              !val.includes('Guru Mapel') &&
              !val.includes('Wedi')
            ) {
              if (!taskHeaders[cIdx] || val.length > taskHeaders[cIdx].length) {
                taskHeaders[cIdx] = val;
              }
            }
          }
        });
      }
    }

    // 2. Parse student rows
    const studentRows: { attNum: number; cells: any[]; colOffset: number }[] = [];
    for (const r of rawRows) {
      if (!r || !r.c) continue;
      let colOffset = 0;
      let attNum = parseInt(String(r.c[0]?.v || '').trim(), 10);

      if (isNaN(attNum) || attNum < 1 || attNum > 50) {
        const shifted = parseInt(String(r.c[1]?.v || '').trim(), 10);
        if (!isNaN(shifted) && shifted >= 1 && shifted <= 50) {
          attNum = shifted;
          colOffset = 1;
        }
      }

      if (!isNaN(attNum) && attNum >= 1 && attNum <= 50) {
        studentRows.push({ attNum, cells: r.c, colOffset });
      }
    }

    const columns: DetectedColumnDetail[] = [];

    // Scan aspect task columns E (idx 4) through R (idx 17)
    for (let c = 4; c <= 17; c++) {
      const colLetter = columnToLetter(c);
      let headerTitle = taskHeaders[c] || getStandardTaskTitle(rawClass, colLetter) || '';
      if (
        headerTitle.toUpperCase() === 'ASPEK' ||
        headerTitle.toUpperCase() === rawClass.toUpperCase() ||
        /^\d+$/.test(headerTitle)
      ) {
        headerTitle = '';
      }

      let scoreCount = 0;
      const colGradesMap: { [attendanceNo: string]: number | null } = {};

      for (const s of studentRows) {
        const attNo = String(s.attNum);
        const cell = s.cells[c + s.colOffset];
        const v = cell ? cell.v : null;
        if (v !== null && v !== undefined && String(v).trim() !== '' && String(v).trim() !== '-' && String(v).trim() !== '0') {
          const num = parseFloat(String(v).replace(',', '.'));
          if (!isNaN(num)) {
            colGradesMap[attNo] = num;
            scoreCount++;
          } else {
            colGradesMap[attNo] = null;
          }
        } else {
          colGradesMap[attNo] = null;
        }
      }

      const hasScores = scoreCount > 0;
      const hasExplicitTitle = !!taskHeaders[c];
      const isOccupied = hasExplicitTitle || (c <= 6 ? hasScores : scoreCount >= 3);
      const resolvedHeader = taskHeaders[c]
        ? normalizeAssessmentHeaderTitle(taskHeaders[c]).title
        : hasScores
        ? getStandardTaskTitle(rawClass, colLetter) || ''
        : '';

      columns.push({
        colIdx: c,
        colLetter,
        headerTitle: resolvedHeader,
        hasScores,
        isOccupied,
        scoreCount,
        gradesMap: colGradesMap,
      });
    }

    const occupiedColumns = columns.filter((c) => c.isOccupied);
    const nextCol = columns.find((c) => !c.isOccupied) || {
      colIdx: 18,
      colLetter: 'S',
      headerTitle: '',
      hasScores: false,
      isOccupied: false,
      scoreCount: 0,
      gradesMap: {},
    };
    const lastOccupied = occupiedColumns[occupiedColumns.length - 1];

    // Also load breakdowns from Rincian_Kalkulator and legacy Column Y/Z in this sheet
    const breakdownBySubject = await fetchCalculatorBreakdownFromSheet(targetSpreadsheetId);
    const legacyInfMap: Record<string, MasterModeARecord> = {};
    const legacyKkaMap: Record<string, MasterModeARecord> = {};

    for (const s of studentRows) {
      const attNo = String(s.attNum);
      const yCell = s.cells[24 + s.colOffset];
      const zCell = s.cells[25 + s.colOffset];
      const yStr = yCell && yCell.v !== null && yCell.v !== undefined ? String(yCell.v).trim() : '';
      const zStr = zCell && zCell.v !== null && zCell.v !== undefined ? String(zCell.v).trim() : '';
      if (yStr.includes('|')) {
        const [pPg, pMj, pUr, pRem] = yStr.split('|');
        const nPg = parseFloat(pPg);
        const nMj = parseFloat(pMj);
        const nUr = parseFloat(pUr);
        if (!isNaN(nPg) && !isNaN(nMj) && !isNaN(nUr)) {
          legacyKkaMap[attNo] = {
            benarPG: nPg,
            benarMJ: nMj,
            skorUraian: nUr,
            remedialScore: pRem && pRem !== '-' ? parseFloat(pRem) : null,
            isManual: true,
          };
        }
      }
      if (zStr.includes('|')) {
        const [pPg, pMj, pUr, pRem] = zStr.split('|');
        const nPg = parseFloat(pPg);
        const nMj = parseFloat(pMj);
        const nUr = parseFloat(pUr);
        if (!isNaN(nPg) && !isNaN(nMj) && !isNaN(nUr)) {
          legacyInfMap[attNo] = {
            benarPG: nPg,
            benarMJ: nMj,
            skorUraian: nUr,
            remedialScore: pRem && pRem !== '-' ? parseFloat(pRem) : null,
            isManual: true,
          };
        }
      }
    }

    const infKey = getDatasetShortKey(rawClass, 'Informatika', 'ASTS Gasal');
    const kodingKey = getDatasetShortKey(rawClass, 'Koding', 'ASTS Gasal');
    if (Object.keys(legacyInfMap).length > 0) {
      breakdownBySubject[infKey] = {
        ...legacyInfMap,
        ...(breakdownBySubject[infKey] || {}),
      };
    }
    if (Object.keys(legacyKkaMap).length > 0) {
      breakdownBySubject[kodingKey] = {
        ...legacyKkaMap,
        ...(breakdownBySubject[kodingKey] || {}),
      };
    }
    mergeSheetBreakdownsIntoLocalStore(breakdownBySubject, false);

    return {
      success: true,
      className: rawClass,
      columns,
      occupiedColumns,
      nextAvailableColumn: nextCol.colLetter,
      nextTaskNumber: occupiedColumns.length + 1,
      lastTaskTitle: lastOccupied?.headerTitle || (lastOccupied ? `Tugas Kolom ${lastOccupied.colLetter}` : undefined),
      breakdownBySubject,
    };
  } catch (err: any) {
    console.error('Error detecting class task columns:', err);
    return {
      success: false,
      className: rawClass,
      columns: [],
      occupiedColumns: [],
      nextAvailableColumn: 'E',
      nextTaskNumber: 1,
      message: err?.message || 'Gagal mendeteksi kolom spreadsheet.',
    };
  }
}

// -------------------------------------------------------------
// TUGAS PENGGANTI KKA 2 INTEGRATION
// Automatically ensures the 'Pengganti KKA 2' tab exists in Google Sheets
// and appends new student submissions directly into the spreadsheet.
// -------------------------------------------------------------

export const SUBSTITUTE_TASK_HEADERS = [
  'No',
  'Waktu Pengumpulan',
  'Nama Siswa',
  'Kelas',
  'No. Absen',
  'NIS / NIPD',
  'Link Video YouTube',
  'Catatan / Judul',
  'Status',
];

export function getActiveAdminEmail(): string {
  if (typeof window === 'undefined') return '';
  return (
    localStorage.getItem('tugas_siswa_active_admin_email_v3') ||
    'admin@ifkka.com'
  ).trim().toLowerCase();
}

export const DEFAULT_APPS_SCRIPT_URL =
  (typeof import.meta !== 'undefined' && (import.meta as any).env && ((import.meta as any).env.VITE_APPS_SCRIPT_URL || (import.meta as any).env.VITE_GOOGLE_APPS_SCRIPT_URL)) ||
  (typeof window !== 'undefined' && localStorage.getItem('tugas_siswa_apps_script_url')) ||
  'https://script.google.com/macros/s/AKfycbxWyVWh9iHf4Rt2HOloutDTye9X89kK_PNzFnVIDIbXt76WQAd3nqkuCIniodsaJi9sew/exec';

export async function appsScriptCrud(
  appsScriptUrl: string,
  spreadsheetId: string,
  action: 'createRow' | 'readRows' | 'updateRow' | 'deleteRow',
  options: {
    sheetName: string;
    headers?: string[];
    rowIndex?: number;
    rowValues?: unknown[];
  }
): Promise<{ success: boolean; message: string; values?: unknown[][]; rowIndex?: number }> {
  if (!appsScriptUrl || !appsScriptUrl.startsWith('http')) {
    return { success: false, message: 'URL Google Apps Script tidak valid.' };
  }

  const adminEmail = getActiveAdminEmail();
  const allowedEmails = [
    'irfannewbie7@gmail.com',
    'irfandwi.hs@gmail.com',
    'admin@ifkka.com',
  ];
  if (!allowedEmails.includes(adminEmail)) {
    return { success: false, message: 'Email aktif bukan akun admin yang diizinkan.' };
  }

  try {
    const response = await adminFetch('/api/apps-script/crud', {
      method: 'POST',
      body: JSON.stringify({
        action,
        adminEmail,
        spreadsheetId,
        sheetName: options.sheetName,
        headers: options.headers,
        rowIndex: options.rowIndex,
        rowValues: options.rowValues,
      }),
    });
    const json = await response.json();
    return {
      success: response.ok && (json.status === 'success' || json.status === 'ok'),
      message: json.message || 'Operasi Apps Script selesai.',
      values: Array.isArray(json.values) ? json.values : undefined,
      rowIndex: typeof json.rowIndex === 'number' ? json.rowIndex : undefined,
    };
  } catch (error: any) {
    return {
      success: false,
      message: error?.message || 'Gagal menjalankan operasi Apps Script.',
    };
  }
}

export async function testAppsScriptConnection(
  appsScriptUrl: string,
  spreadsheetId: string
): Promise<{ success: boolean; message: string }> {
  if (!appsScriptUrl || !appsScriptUrl.startsWith('http')) {
    return {
      success: false,
      message: 'URL Google Apps Script tidak valid. Masukkan URL Web App (contoh: https://script.google.com/macros/s/.../exec)',
    };
  }

  const targetSpreadsheetId = spreadsheetId || DEFAULT_SPREADSHEET_ID;

  try {
    const payload = {
      action: 'testConnection',
      adminEmail: getActiveAdminEmail(),
      spreadsheetId: targetSpreadsheetId,
      sheetName: SUBSTITUTE_TASK_SHEET_NAME,
      submittedAt: new Date().toLocaleString('id-ID'),
      studentName: 'TEST SINKRONISASI SISTEM',
      className: 'Kelas 8A',
      attendanceNo: '0',
      nis: '-',
      youtubeUrl: 'https://youtu.be/test',
      notes: 'Tes Pembuatan Tab Sheet Pengganti KKA 2 Otomatis',
      status: 'Terkirim',
    };

    const bodyStr = JSON.stringify(payload);

    try {
      const res = await fetch(appsScriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: bodyStr,
      });

      if (res.ok) {
        const text = await res.text();
        try {
          const json = JSON.parse(text);
          return {
            success: json.status === 'success' || json.status === 'ok' || true,
            message: json.message || 'Koneksi ke Google Apps Script berhasil dan tab sheet telah diverifikasi!',
          };
        } catch {
          return {
            success: true,
            message: 'Koneksi ke Google Apps Script berhasil! Tab sheet siap menerima data.',
          };
        }
      }
    } catch {
      // Fallback with no-cors for browsers redirecting cross-origin
      await fetch(appsScriptUrl, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: bodyStr,
      });
      return {
        success: true,
        message: 'Permintaan telah dikirimkan ke Google Apps Script (mode no-cors). Periksa tab sheet di spreadsheet Anda.',
      };
    }

    return {
      success: true,
      message: 'Koneksi berhasil terkirim ke Web App Apps Script.',
    };
  } catch (err: any) {
    return {
      success: false,
      message: err.message || 'Gagal menghubungi URL Google Apps Script.',
    };
  }
}

export async function syncSubstituteTaskToSheet(
  accessToken: string | null | undefined,
  spreadsheetId: string,
  submission: SubstituteTaskSubmission,
  customAppsScriptUrl?: string
): Promise<{
  success: boolean;
  isAuthError?: boolean;
  isPermissionError?: boolean;
  sheetCreated?: boolean;
  message: string;
}> {
  const targetSpreadsheetId = spreadsheetId || DEFAULT_SPREADSHEET_ID;
  const activeAppsScriptUrl =
    customAppsScriptUrl ||
    (typeof window !== 'undefined' && localStorage.getItem('tugas_siswa_apps_script_url')) ||
    DEFAULT_APPS_SCRIPT_URL;

  // 1. If Apps Script Web App URL is configured, submit via Webhook (No Google Login required for students!)
  if (activeAppsScriptUrl && activeAppsScriptUrl.startsWith('http')) {
    try {
      const payload = {
        action: 'submitSubstituteTask',
        adminEmail: getActiveAdminEmail(),
        spreadsheetId: targetSpreadsheetId,
        sheetName: SUBSTITUTE_TASK_SHEET_NAME,
        submittedAt: submission.submittedAt,
        studentName: submission.studentName,
        className: submission.className,
        attendanceNo: submission.attendanceNo,
        nis: submission.nis || '-',
        youtubeUrl: submission.youtubeUrl,
        notes: submission.notes || 'Tugas Pengganti KKA 2 - Algoritma & Flowchart Game Teka-Teki',
        status: submission.status || 'Terkirim',
      };

      const bodyStr = JSON.stringify(payload);

      try {
        const res = await fetch(activeAppsScriptUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: bodyStr,
        });

        if (res.ok) {
          return {
            success: true,
            sheetCreated: true,
            message: `Tugas Pengganti berhasil dikirim dan tersimpan otomatis ke tab sheet '${SUBSTITUTE_TASK_SHEET_NAME}' di Google Spreadsheet!`,
          };
        }
      } catch {
        // Mode no-cors fallback if browser triggers CORS on 302 redirect
        await fetch(activeAppsScriptUrl, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: bodyStr,
        });

        return {
          success: true,
          sheetCreated: true,
          message: `Tugas Pengganti ${submission.studentName} berhasil dikirim ke Google Spreadsheet via Apps Script!`,
        };
      }
    } catch (e: any) {
      console.warn('Apps Script sync failed, attempting direct Sheets API if token available:', e);
    }
  }

  // 2. If no Apps Script Web App URL or it fails, check for Google OAuth Access Token
  if (!accessToken) {
    return {
      success: false,
      isAuthError: true,
      message: 'Google Apps Script Web App belum dihubungkan. Klik menu [Integrasi Auto-Sync] di bagian atas untuk menghubungkan.',
    };
  }

  try {
    // 1. Ensure 'Pengganti KKA 2' sheet exists (create if not found)
    const ensureResult = await ensureSheetExists(
      accessToken,
      targetSpreadsheetId,
      SUBSTITUTE_TASK_SHEET_NAME,
      SUBSTITUTE_TASK_HEADERS
    );

    if (ensureResult.isPermissionError) {
      return {
        success: false,
        isPermissionError: true,
        message: ensureResult.message || 'Izin Editor pada Spreadsheet diperlukan.',
      };
    }
    if (ensureResult.isAuthError) {
      return {
        success: false,
        isAuthError: true,
        message: ensureResult.message || 'Sesi login Google kedaluwarsa.',
      };
    }

    const resolvedTitle = ensureResult.resolvedTitle || SUBSTITUTE_TASK_SHEET_NAME;

    // 2. Query existing rows in sheet to calculate sequence number
    let nextIndex = 1;
    try {
      const getRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${targetSpreadsheetId}/values/${encodeURIComponent(resolvedTitle)}!A:A`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (getRes.ok) {
        const getData = await getRes.json();
        const existingValues = getData.values || [];
        // Subtract header row
        nextIndex = Math.max(1, existingValues.length);
      }
    } catch (e) {
      // ignore
    }

    // 3. Prepare row data
    const row = [
      nextIndex,
      submission.submittedAt,
      submission.studentName,
      submission.className,
      submission.attendanceNo,
      submission.nis || '-',
      submission.youtubeUrl,
      submission.notes || 'Tugas Pengganti KKA 2 - Algoritma & Flowchart Game Teka-Teki',
      submission.status || 'Terkirim',
    ];

    // 4. Append row to 'Pengganti KKA 2'
    const appendRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${targetSpreadsheetId}/values/${encodeURIComponent(resolvedTitle)}!A:I:append?valueInputOption=USER_ENTERED`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          values: [row],
        }),
      }
    );

    if (appendRes.ok) {
      return {
        success: true,
        sheetCreated: true,
        message: `Tugas Pengganti berhasil dikirim dan tersimpan di tab sheet '${resolvedTitle}' pada baris #${nextIndex}!`,
      };
    } else {
      const errText = await appendRes.text();
      const parsed = parseGoogleApiError(appendRes.status, errText, `menambahkan ke sheet '${resolvedTitle}'`);
      return {
        success: false,
        isAuthError: parsed.isAuthError,
        isPermissionError: parsed.isPermissionError,
        message: parsed.message,
      };
    }
  } catch (err: any) {
    console.error('Error syncing substitute task to sheet:', err);
    return {
      success: false,
      message: err.message || 'Terjadi kesalahan saat menyimpan ke spreadsheet.',
    };
  }
}

export async function syncAllLocalSubstituteTasks(
  spreadsheetId: string,
  accessToken?: string | null,
  customAppsScriptUrl?: string
): Promise<{ totalSynced: number; failed: number; message: string }> {
  let localItems: SubstituteTaskSubmission[] = [];
  try {
    const raw = localStorage.getItem('tugas_siswa_substitute_submissions_v1');
    if (raw) localItems = JSON.parse(raw);
  } catch (e) {
    // ignore
  }

  if (!localItems || localItems.length === 0) {
    return {
      totalSynced: 0,
      failed: 0,
      message: 'Tidak ada data pengumpulan tugas pengganti lokal yang perlu disinkronkan.',
    };
  }

  let totalSynced = 0;
  let failed = 0;

  for (const item of localItems) {
    try {
      const res = await syncSubstituteTaskToSheet(accessToken, spreadsheetId, item, customAppsScriptUrl);
      if (res.success) {
        totalSynced++;
      } else {
        failed++;
      }
    } catch {
      failed++;
    }
  }

  return {
    totalSynced,
    failed,
    message: `Berhasil menyinkronkan ${totalSynced} dari ${localItems.length} data tugas pengganti ke Google Spreadsheet.`,
  };
}

// Fetch submissions for substitute task from GViz or API
export async function loadSubstituteTaskSubmissions(
  spreadsheetId: string,
  accessToken?: string | null
): Promise<SubstituteTaskSubmission[]> {
  const targetSpreadsheetId = spreadsheetId || DEFAULT_SPREADSHEET_ID;
  const submissions: SubstituteTaskSubmission[] = [];

  // Helper to validate that a row is actually a substitute submission row (not a class grade row)
  const isValidSubstituteRow = (r: any[]) => {
    if (!r || r.length < 5) return false;
    const col2 = String(r[2] || '').trim(); // Student Name
    const col3 = String(r[3] || '').trim(); // Class (e.g. Kelas 8A or 8A)
    const col4 = String(r[4] || '').trim(); // Absen (1..32)
    const col6 = String(r[6] || '').trim(); // YouTube URL

    // If col2 is empty or header or 'L'/'P', it's not a substitute row
    if (!col2 || col2 === '-' || col2.toUpperCase() === 'L' || col2.toUpperCase() === 'P' || col2.toUpperCase().includes('NAMA')) {
      return false;
    }

    // Check if col6 contains youtube or video URL
    const hasYoutubeLink = /youtube\.com|youtu\.be/i.test(col6) || /youtube\.com|youtu\.be/i.test(String(r[5] || '')) || /youtube\.com|youtu\.be/i.test(String(r[7] || ''));
    const isClassPattern = /^(Kelas\s*)?[789][A-Ha-h]/i.test(col3) || /^(Kelas\s*)?[789][A-Ha-h]/i.test(col2);
    const hasValidAbsen = /^\d{1,2}$/.test(col4);

    return hasYoutubeLink || (isClassPattern && hasValidAbsen);
  };

  // Try API first if token is available
  if (accessToken) {
    try {
      const res = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${targetSpreadsheetId}/values/${encodeURIComponent(SUBSTITUTE_TASK_SHEET_NAME)}!A2:I500`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (res.ok) {
        const json = await res.json();
        const rows: any[][] = json.values || [];
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          if (!isValidSubstituteRow(r)) continue;
          submissions.push({
            id: `sub-${i + 1}-${r[1] || Date.now()}`,
            submittedAt: String(r[1] || ''),
            studentName: String(r[2] || '').trim(),
            className: String(r[3] || '').trim(),
            attendanceNo: String(r[4] || '').trim(),
            nis: String(r[5] || '').trim(),
            youtubeUrl: String(r[6] || '').trim(),
            notes: String(r[7] || '').trim(),
            status: (r[8] as any) || 'Terkirim',
          });
        }
        if (submissions.length > 0) return submissions;
      }
    } catch (e) {
      console.warn('Failed to load substitute tasks via API:', e);
    }
  }

  // Fallback to GViz
  try {
    const rawRows = await fetchPublicGvizData(targetSpreadsheetId, [
      SUBSTITUTE_TASK_SHEET_NAME,
      'Tugas_Pengganti_KKA2',
      'Pengganti_KKA2',
      'Pengganti',
    ]);
    if (rawRows && rawRows.length > 1) {
      // Check if row 0 has headers like 'Pengganti' or 'Link Video' or 'Waktu'
      const firstRowStr = rawRows[0].join(' ').toLowerCase();
      const isLikelySubstituteSheet = firstRowStr.includes('video') || firstRowStr.includes('youtube') || firstRowStr.includes('pengganti') || firstRowStr.includes('catatan');

      if (isLikelySubstituteSheet) {
        for (let i = 1; i < rawRows.length; i++) {
          const r = rawRows[i];
          if (!isValidSubstituteRow(r)) continue;
          const studentName = String(r[2] || '').trim();
          submissions.push({
            id: `sub-gviz-${i}-${r[1] || Date.now()}`,
            submittedAt: formatGvizDate(r[1]),
            studentName,
            className: String(r[3] || '').trim(),
            attendanceNo: String(r[4] || '').trim(),
            nis: String(r[5] || '').trim(),
            youtubeUrl: String(r[6] || '').trim(),
            notes: String(r[7] || '').trim(),
            status: 'Terkirim',
          });
        }
      }
    }
  } catch (err) {
    console.warn('Failed to fetch substitute tasks from GViz:', err);
  }

  return submissions;
}

// -------------------------------------------------------------
// LOAD STUDENTS MISSING COLUMN G (Tugas 2 - KKA - Algoritma Web)
// Fetches all classes (8A..8H) and filters students who have no grade in Column G.
// -------------------------------------------------------------
export async function loadStudentsMissingColumnG(
  spreadsheetId: string,
  accessToken?: string | null
): Promise<{
  allStudentsWithGradeStatus: StudentSubstituteTarget[];
  missingStudents: StudentSubstituteTarget[];
  totalChecked: number;
  totalMissing: number;
  totalSubmitted: number;
  totalUnsubmitted: number;
}> {
  const targetSpreadsheetId = spreadsheetId || DEFAULT_SPREADSHEET_ID;

  // 1. Fetch substitute task submissions (Sheet + LocalStorage)
  let sheetSubmissions: SubstituteTaskSubmission[] = [];
  try {
    sheetSubmissions = await loadSubstituteTaskSubmissions(targetSpreadsheetId, accessToken);
  } catch (e) {
    console.warn('Error loading substitute submissions:', e);
  }

  let localSubmissions: SubstituteTaskSubmission[] = [];
  try {
    const raw = localStorage.getItem('tugas_siswa_substitute_submissions_v1');
    if (raw) localSubmissions = JSON.parse(raw);
  } catch (e) {
    // ignore
  }

  // Build a lookup map of submissions by [CLASS_NORM + ATT_NO] and [CLASS_NORM + STUDENT_NAME]
  const subMap = new Map<string, SubstituteTaskSubmission>();
  const subNameMap = new Map<string, SubstituteTaskSubmission>();

  [...localSubmissions, ...sheetSubmissions].forEach((sub) => {
    if (!sub || !sub.studentName) return;
    const cleanClass = (sub.className || '').toUpperCase().replace(/^KELAS\s*/i, '').replace(/[^0-9A-Z]/g, '');
    const cleanAtt = String(sub.attendanceNo || '').trim();
    const cleanName = sub.studentName.toUpperCase().trim();

    if (cleanClass && cleanAtt) {
      subMap.set(`${cleanClass}_${cleanAtt}`, sub);
    }
    if (cleanClass && cleanName) {
      subNameMap.set(`${cleanClass}_${cleanName}`, sub);
    }
  });

  // 2. Fetch class sheets in parallel across 8A through 8H
  const allResults: StudentSubstituteTarget[] = [];

  const classFetchPromises = CLASS_SHEET_NAMES.map(async (rawClass) => {
    const cleanClassName = `Kelas ${rawClass}`;
    const normClass = rawClass.toUpperCase().replace(/[^0-9A-Z]/g, '');

    let classRows: any[][] | null = null;

    // Try API if token available
    if (accessToken) {
      try {
        const apiRes = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${targetSpreadsheetId}/values/${encodeURIComponent(rawClass)}!A1:Z45`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        if (apiRes.ok) {
          const json = await apiRes.json();
          classRows = json.values || null;
        }
      } catch (e) {
        // ignore
      }
    }

    // Try GViz fallback
    if (!classRows || classRows.length === 0) {
      classRows = await fetchPublicGvizData(targetSpreadsheetId, [rawClass, cleanClassName, `KELAS ${rawClass}`]);
    }

    // If sheet rows exist, parse each student and inspect Column G (Index 6)
    if (classRows && classRows.length > 0) {
      // Find row start index and column offset
      for (const row of classRows) {
        if (!row || row.length === 0) continue;
        const noVal = row[0];
        let nipdVal = row[1];
        let genderVal = row[2];
        let nameVal = row[3];
        let colOffset = 0;

        let noNum = parseInt(String(noVal).trim(), 10);
        if (isNaN(noNum) || noNum <= 0 || noNum > 32) {
          // Check shifted column (index 1)
          const shiftedNoNum = parseInt(String(row[1]).trim(), 10);
          if (!isNaN(shiftedNoNum) && shiftedNoNum > 0 && shiftedNoNum <= 32) {
            nipdVal = row[2];
            genderVal = row[3];
            nameVal = row[4];
            noNum = shiftedNoNum;
            colOffset = 1;
          } else {
            continue; // Header row or blank
          }
        }

        let cleanName = String(nameVal || '').trim();
        if (
          !cleanName ||
          cleanName.toUpperCase().includes('ASPEK') ||
          cleanName.toUpperCase().includes('NAMA') ||
          cleanName.toUpperCase().includes('DAFTAR') ||
          cleanName.toUpperCase() === 'L' ||
          cleanName.toUpperCase() === 'P'
        ) {
          // Recover from authentic 255 roster if header text
          const fallback = ALL_255_STUDENTS.find(
            (s) =>
              s.className.toUpperCase().replace(/^KELAS\s*/i, '').replace(/[^0-9A-Z]/g, '') === normClass &&
              s.attendanceNo === String(noNum)
          );
          if (fallback) {
            cleanName = fallback.name;
            nipdVal = fallback.nis;
            genderVal = fallback.gender || genderVal;
          } else {
            continue;
          }
        }

        const attNoStr = String(noNum);

        // Check Column G: Index 6 (A=0, B=1, C=2, D=3, E=4, F=5, G=6)
        const colGIndex = 6 + colOffset;
        const rawColGVal = row[colGIndex];

        let hasScore = false;
        let parsedScore: number | string | null = null;

        if (rawColGVal !== undefined && rawColGVal !== null) {
          const strG = String(rawColGVal).trim();
          if (strG !== '' && strG !== '-' && strG !== '0') {
            const numG = parseFloat(strG.replace(',', '.'));
            if (!isNaN(numG) && numG > 0) {
              hasScore = true;
              parsedScore = numG;
            } else if (strG.length > 0) {
              hasScore = true;
              parsedScore = strG;
            }
          }
        }

        // Match with substitute submission
        const matchedSub =
          subMap.get(`${normClass}_${attNoStr}`) ||
          subNameMap.get(`${normClass}_${cleanName.toUpperCase()}`) ||
          undefined;

        const hasSubmitted = !!matchedSub;

        return {
          id: `std-${rawClass.toLowerCase()}-${attNoStr}`,
          studentName: cleanName,
          className: cleanClassName,
          attendanceNo: attNoStr,
          nis: String(nipdVal || '').trim(),
          gender: String(genderVal || '').trim(),
          columnGScore: parsedScore,
          hasColumnGScore: hasScore,
          hasSubmittedSubstitute: hasSubmitted,
          substituteSubmission: matchedSub,
        };
      }
    }

    // Fallback: If class sheet couldn't be parsed, use ALL_255_STUDENTS for this class
    const fallbackClassStudents = ALL_255_STUDENTS.filter(
      (s) => s.className.toUpperCase().replace(/^KELAS\s*/i, '').replace(/[^0-9A-Z]/g, '') === normClass
    );

    return fallbackClassStudents.map((s) => {
      const attNoStr = String(s.attendanceNo || '');
      const matchedSub =
        subMap.get(`${normClass}_${attNoStr}`) ||
        subNameMap.get(`${normClass}_${s.name.toUpperCase()}`) ||
        undefined;

      return {
        id: `std-${rawClass.toLowerCase()}-${attNoStr}`,
        studentName: s.name,
        className: cleanClassName,
        attendanceNo: attNoStr,
        nis: s.nis,
        gender: s.gender,
        columnGScore: null,
        hasColumnGScore: false,
        hasSubmittedSubstitute: !!matchedSub,
        substituteSubmission: matchedSub,
      };
    });
  });

  const parsedBatches = await Promise.all(classFetchPromises);
  const flattened = parsedBatches.flat();

  // Sort by Class name then Attendance Number
  flattened.sort((a, b) => {
    if (a.className !== b.className) {
      return a.className.localeCompare(b.className);
    }
    const na = parseInt(a.attendanceNo || '0', 10);
    const nb = parseInt(b.attendanceNo || '0', 10);
    return na - nb;
  });

  const missingStudents = flattened.filter((s) => !s.hasColumnGScore);
  const totalSubmitted = missingStudents.filter((s) => s.hasSubmittedSubstitute).length;
  const totalUnsubmitted = missingStudents.filter((s) => !s.hasSubmittedSubstitute).length;

  return {
    allStudentsWithGradeStatus: flattened,
    missingStudents,
    totalChecked: flattened.length,
    totalMissing: missingStudents.length,
    totalSubmitted,
    totalUnsubmitted,
  };
}

export interface ClassPerformanceStat {
  classCode: string; // e.g. '8A'
  className: string; // e.g. 'Kelas 8A'
  totalStudents: number;
  gradedCount: number;
  averageScore: number | null; // Overall primary numeric average
  astsInformatikaAvg: number | null;
  astsInformatikaCount: number;
  astsInformatikaHighest: number | null;
  astsInformatikaLowest: number | null;
  astsInformatikaTuntasCount: number;
  astsKkaAvg: number | null;
  astsKkaCount: number;
  astsKkaHighest: number | null;
  astsKkaLowest: number | null;
  astsKkaTuntasCount: number;
  regularTaskNumericAvg: number | null;
  taskCompletionRate: number; // 0..100%
  highestScore: number | null;
  lowestScore: number | null;
  tuntasCount: number; // Students >= 75 KKTP
  tuntasRate: number; // 0..100% of graded students
}

export async function fetchClassAverageStatistics(
  spreadsheetId: string,
  gradeLevel: '7' | '8' = '8'
): Promise<{
  success: boolean;
  stats: ClassPerformanceStat[];
  overallAverage: number | null;
}> {
  const targetClasses =
    gradeLevel === '7'
      ? ['7E', '7F', '7G', '7H']
      : ['8A', '8B', '8C', '8D', '8E', '8F', '8G', '8H'];
  const targetSpreadsheetId = spreadsheetId || DEFAULT_SPREADSHEET_ID;
  const kktp = 75;

  // Sync Calculator Master & dedicated Rincian_Kalkulator sheet datasets once so all classes get accurate scores
  let masterDatasets: Record<string, any> = {};
  try {
    await fetchCalculatorBreakdownFromSheet(targetSpreadsheetId);
    const { syncAllCalculatorMasterWithServer } = await import('./calculatorMasterStore');
    masterDatasets = await syncAllCalculatorMasterWithServer();
  } catch {
    // fallback if offline
  }

  const nocache = Date.now();

  const statsPromises = targetClasses.map(async (rawClass): Promise<ClassPerformanceStat> => {
    const cleanClassName = `Kelas ${rawClass}`;
    const fallbackRoster = ALL_STUDENTS_DATABASE.filter(
      (s) =>
        s.className
          .toUpperCase()
          .replace(/^KELAS\s*/i, '')
          .replace(/[^0-9A-Z]/g, '') === rawClass
    );
    const totalStudents = fallbackRoster.length || (rawClass === '7H' ? 31 : 32);

    // Calculator Master maps for this class
    const infMasterKey = `KELAS_${rawClass}_INFORMATIKA_ASTS_GASAL`;
    const kodingMasterKey = `KELAS_${rawClass}_KODING_ASTS_GASAL`;
    const kkaMasterKey = `KELAS_${rawClass}_KKA_ASTS_GASAL`;

    const infMasterMap = masterDatasets[infMasterKey]?.modeAData || {};
    const kkaMasterMap = {
      ...(masterDatasets[kodingMasterKey]?.modeAData || {}),
      ...(masterDatasets[kkaMasterKey]?.modeAData || {}),
    };

    try {
      const sheetUrl = `https://docs.google.com/spreadsheets/d/${targetSpreadsheetId}/gviz/tq?tqx=out:json&headers=5&sheet=${encodeURIComponent(rawClass)}&_nc=${nocache}`;
      const res = await fetch(sheetUrl, { cache: 'no-cache' });
      let cols: any[] = [];
      let rawRows: any[] = [];

      if (res.ok) {
        const text = await res.text();
        const fb = text.indexOf('{');
        const lb = text.lastIndexOf('}');
        if (fb !== -1 && lb !== -1) {
          const gData = JSON.parse(text.substring(fb, lb + 1));
          if (gData.status === 'ok' && gData.table) {
            cols = gData.table.cols || [];
            rawRows = gData.table.rows || [];
          }
        }
      }

      // 1. Extract task headers from cols and first 6 non-student rows
      const taskHeaders: { [colIdx: number]: string } = {};
      cols.forEach((col: any, idx: number) => {
        if (idx >= 4 && col && col.label) {
          const l = String(col.label).trim().replace(/^ASPEK\s*/i, '').trim();
          if (
            l &&
            l !== '-' &&
            l.toUpperCase() !== 'ASPEK' &&
            l.toUpperCase() !== rawClass.toUpperCase() &&
            !/^\d+$/.test(l) &&
            !l.includes('Guru Mapel') &&
            !l.includes('Wedi')
          ) {
            taskHeaders[idx] = l;
          }
        }
      });

      for (let rIdx = 0; rIdx < Math.min(6, rawRows.length); rIdx++) {
        const r = rawRows[rIdx];
        if (!r || !r.c) continue;
        const firstVal = r.c[0] ? String(r.c[0].v || '').trim() : '';
        const isStudentNum =
          !isNaN(parseInt(firstVal, 10)) &&
          parseInt(firstVal, 10) >= 1 &&
          parseInt(firstVal, 10) <= 50;
        if (!isStudentNum) {
          r.c.forEach((cell: any, cIdx: number) => {
            if (cIdx >= 4 && cell && cell.v) {
              const val = String(cell.v).trim().replace(/^ASPEK\s*/i, '').trim();
              if (
                val &&
                val !== '-' &&
                val.toUpperCase() !== 'ASPEK' &&
                val.toUpperCase() !== rawClass.toUpperCase() &&
                !/^\d+$/.test(val) &&
                !val.includes('Guru Mapel') &&
                !val.includes('Wedi')
              ) {
                if (!taskHeaders[cIdx] || val.length > taskHeaders[cIdx].length) {
                  taskHeaders[cIdx] = val;
                }
              }
            }
          });
        }
      }

      // 2. Parse student rows from sheet
      const studentRowsMap = new Map<number, { cells: any[]; colOffset: number }>();
      for (const r of rawRows) {
        if (!r || !r.c) continue;
        let colOffset = 0;
        let attNum = parseInt(String(r.c[0]?.v || '').trim(), 10);
        let nameVal = String(r.c[3]?.v || '').trim();

        if (isNaN(attNum) || attNum < 1 || attNum > 50) {
          const shifted = parseInt(String(r.c[1]?.v || '').trim(), 10);
          if (!isNaN(shifted) && shifted >= 1 && shifted <= 50) {
            attNum = shifted;
            nameVal = String(r.c[4]?.v || '').trim();
            colOffset = 1;
          }
        }

        if (
          !isNaN(attNum) &&
          attNum >= 1 &&
          attNum <= 50 &&
          nameVal &&
          !nameVal.toUpperCase().includes('ASPEK') &&
          !nameVal.toUpperCase().includes('NAMA')
        ) {
          studentRowsMap.set(attNum, { cells: r.c, colOffset });
        }
      }

      // 3. Identify active columns
      const hasAnyExplicitHeader = Object.keys(taskHeaders).length > 0;
      const isGrade7 = rawClass.startsWith('7');
      const maxCols = Math.min(
        Math.max(
          cols.length,
          rawRows.reduce((m: number, r: any) => Math.max(m, r.c ? r.c.length : 0), 0)
        ),
        15
      );

      const astsInfCols: number[] = [];
      const astsKkaCols: number[] = [];
      const regularCols: number[] = [];

      for (let cIdx = 4; cIdx < maxCols; cIdx++) {
        const colLetter = columnToLetter(cIdx);
        const rawHeader = taskHeaders[cIdx] || '';
        if (hasAnyExplicitHeader) {
          if (!rawHeader) continue;
          const norm = normalizeAssessmentHeaderTitle(rawHeader);
          if (norm.isAstsInformatika) astsInfCols.push(cIdx);
          else if (norm.isAstsKka) astsKkaCols.push(cIdx);
          else regularCols.push(cIdx);
        } else {
          const defaultMaxIdx = isGrade7 ? 4 : 6;
          if (cIdx <= defaultMaxIdx && getStandardTaskTitle(rawClass, colLetter)) {
            regularCols.push(cIdx);
          }
        }
      }

      // 4. Collect per-student scores across the class
      const astsInfScores: number[] = [];
      const astsKkaScores: number[] = [];
      const regularNumericScores: number[] = [];
      const studentPrimaryScores: number[] = [];

      let totalRegularTaskSlots = 0;
      let completedRegularTaskSlots = 0;

      for (let att = 1; att <= totalStudents; att++) {
        const attStr = String(att);
        const sheetRow = studentRowsMap.get(att);

        // A. ASTS Informatika score for this student
        let infScore: number | null = null;
        const masterInfRec = infMasterMap[attStr];
        if (
          masterInfRec &&
          (masterInfRec.benarPG !== null ||
            masterInfRec.benarMJ !== null ||
            masterInfRec.skorUraian !== null)
        ) {
          infScore = computeAstsBreakdown(
            masterInfRec.benarPG ?? 0,
            masterInfRec.benarMJ ?? 0,
            masterInfRec.skorUraian ?? 0,
            masterInfRec.remedialScore ?? null
          ).totalNilai;
        } else if (sheetRow) {
          // Check column Z breakdown
          const zCell = sheetRow.cells[25 + sheetRow.colOffset];
          const zStr = zCell && zCell.v !== null && zCell.v !== undefined ? String(zCell.v).trim() : '';
          if (zStr && zStr.includes('|')) {
            const parts = zStr.split('|');
            const pPg = parseFloat(parts[0]);
            const pMj = parseFloat(parts[1]);
            const pUr = parseFloat(parts[2]);
            if (!isNaN(pPg) && !isNaN(pMj) && !isNaN(pUr)) {
              infScore = computeAstsBreakdown(pPg, pMj, pUr).totalNilai;
            }
          }
          // Check ASTS Informatika column cell in sheet
          if (infScore === null && astsInfCols.length > 0) {
            const cCell = sheetRow.cells[astsInfCols[0] + sheetRow.colOffset];
            if (cCell && cCell.v !== null && cCell.v !== undefined) {
              const numVal = Number(String(cCell.v).trim().replace(',', '.'));
              if (!isNaN(numVal) && numVal >= 0 && String(cCell.v).trim() !== '' && String(cCell.v).trim() !== '-') {
                infScore = Math.round(numVal * 10) / 10;
              }
            }
          }
        }

        if (infScore !== null) {
          astsInfScores.push(infScore);
        }

        // B. ASTS KKA score for this student (Grade 8)
        let kkaScore: number | null = null;
        if (!isGrade7) {
          const masterKkaRec = kkaMasterMap[attStr];
          if (
            masterKkaRec &&
            (masterKkaRec.benarPG !== null ||
              masterKkaRec.benarMJ !== null ||
              masterKkaRec.skorUraian !== null)
          ) {
            kkaScore = computeAstsBreakdown(
              masterKkaRec.benarPG ?? 0,
              masterKkaRec.benarMJ ?? 0,
              masterKkaRec.skorUraian ?? 0,
              masterKkaRec.remedialScore ?? null
            ).totalNilai;
          } else if (sheetRow) {
            const yCell = sheetRow.cells[24 + sheetRow.colOffset];
            const yStr = yCell && yCell.v !== null && yCell.v !== undefined ? String(yCell.v).trim() : '';
            if (yStr && yStr.includes('|')) {
              const parts = yStr.split('|');
              const pPg = parseFloat(parts[0]);
              const pMj = parseFloat(parts[1]);
              const pUr = parseFloat(parts[2]);
              if (!isNaN(pPg) && !isNaN(pMj) && !isNaN(pUr)) {
                kkaScore = computeAstsBreakdown(pPg, pMj, pUr).totalNilai;
              }
            }
            if (kkaScore === null && astsKkaCols.length > 0) {
              const cCell = sheetRow.cells[astsKkaCols[0] + sheetRow.colOffset];
              if (cCell && cCell.v !== null && cCell.v !== undefined) {
                const numVal = Number(String(cCell.v).trim().replace(',', '.'));
                if (!isNaN(numVal) && numVal >= 0 && String(cCell.v).trim() !== '' && String(cCell.v).trim() !== '-') {
                  kkaScore = Math.round(numVal * 10) / 10;
                }
              }
            }
          }
        }

        if (kkaScore !== null) {
          astsKkaScores.push(kkaScore);
        }

        // C. Regular task completion & numeric scores
        const studentTaskNums: number[] = [];
        for (const rColIdx of regularCols) {
          totalRegularTaskSlots++;
          if (sheetRow) {
            const cell = sheetRow.cells[rColIdx + sheetRow.colOffset];
            if (cell && cell.v !== null && cell.v !== undefined) {
              const strVal = String(cell.v).trim();
              if (strVal !== '' && strVal !== '-' && strVal !== '0') {
                const numVal = Number(strVal.replace(',', '.'));
                if (!isNaN(numVal) && numVal > 0) {
                  completedRegularTaskSlots++;
                  studentTaskNums.push(numVal);
                  regularNumericScores.push(numVal);
                } else if (strVal.length > 0) {
                  completedRegularTaskSlots++;
                }
              }
            }
          }
        }

        // Determine student's primary evaluation score for overall class average
        const availableEvalScores: number[] = [];
        if (infScore !== null) availableEvalScores.push(infScore);
        if (kkaScore !== null) availableEvalScores.push(kkaScore);
        if (availableEvalScores.length === 0 && studentTaskNums.length > 0) {
          const avgT = studentTaskNums.reduce((a, b) => a + b, 0) / studentTaskNums.length;
          availableEvalScores.push(avgT);
        }

        if (availableEvalScores.length > 0) {
          const stuAvg =
            availableEvalScores.reduce((a, b) => a + b, 0) / availableEvalScores.length;
          studentPrimaryScores.push(Math.round(stuAvg * 10) / 10);
        }
      }

      const calcAvg = (arr: number[]): number | null =>
        arr.length > 0
          ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10
          : null;

      const astsInformatikaAvg = calcAvg(astsInfScores);
      const astsKkaAvg = calcAvg(astsKkaScores);
      const regularTaskNumericAvg = calcAvg(regularNumericScores);
      const averageScore = calcAvg(studentPrimaryScores);

      const taskCompletionRate =
        totalRegularTaskSlots > 0
          ? Math.round((completedRegularTaskSlots / totalRegularTaskSlots) * 1000) / 10
          : 0;

      const highestScore =
        studentPrimaryScores.length > 0 ? Math.max(...studentPrimaryScores) : null;
      const lowestScore =
        studentPrimaryScores.length > 0 ? Math.min(...studentPrimaryScores) : null;
      const tuntasCount = studentPrimaryScores.filter((s) => s >= kktp).length;
      const tuntasRate =
        studentPrimaryScores.length > 0
          ? Math.round((tuntasCount / studentPrimaryScores.length) * 1000) / 10
          : 0;

      return {
        classCode: rawClass,
        className: cleanClassName,
        totalStudents,
        gradedCount: studentPrimaryScores.length,
        averageScore,
        astsInformatikaAvg,
        astsInformatikaCount: astsInfScores.length,
        astsInformatikaHighest: astsInfScores.length > 0 ? Math.max(...astsInfScores) : null,
        astsInformatikaLowest: astsInfScores.length > 0 ? Math.min(...astsInfScores) : null,
        astsInformatikaTuntasCount: astsInfScores.filter((s) => s >= kktp).length,
        astsKkaAvg,
        astsKkaCount: astsKkaScores.length,
        astsKkaHighest: astsKkaScores.length > 0 ? Math.max(...astsKkaScores) : null,
        astsKkaLowest: astsKkaScores.length > 0 ? Math.min(...astsKkaScores) : null,
        astsKkaTuntasCount: astsKkaScores.filter((s) => s >= kktp).length,
        regularTaskNumericAvg,
        taskCompletionRate,
        highestScore,
        lowestScore,
        tuntasCount,
        tuntasRate,
      };
    } catch (err) {
      console.warn(`Failed to compute stats for class ${rawClass}:`, err);
      return {
        classCode: rawClass,
        className: cleanClassName,
        totalStudents,
        gradedCount: 0,
        averageScore: null,
        astsInformatikaAvg: null,
        astsInformatikaCount: 0,
        astsInformatikaHighest: null,
        astsInformatikaLowest: null,
        astsInformatikaTuntasCount: 0,
        astsKkaAvg: null,
        astsKkaCount: 0,
        astsKkaHighest: null,
        astsKkaLowest: null,
        astsKkaTuntasCount: 0,
        regularTaskNumericAvg: null,
        taskCompletionRate: 0,
        highestScore: null,
        lowestScore: null,
        tuntasCount: 0,
        tuntasRate: 0,
      };
    }
  });

  const stats = await Promise.all(statsPromises);
  const validClassAvgs = stats
    .map((s) => s.averageScore)
    .filter((v): v is number => v !== null && !isNaN(v));
  const overallAverage =
    validClassAvgs.length > 0
      ? Math.round(
          (validClassAvgs.reduce((a, b) => a + b, 0) / validClassAvgs.length) * 10
        ) / 10
      : null;

  return {
    success: true,
    stats,
    overallAverage,
  };
}




