import { RequireVerified } from '@/components/auth/RequireVerified';
import { usePageTitle } from '@/lib/pageTitle';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { Wordmark } from '@/components/ui/Wordmark';
import { LandingPage } from '@/features/landing/LandingPage';
import { NotFoundPage } from '@/features/landing/NotFoundPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { RegisterPage } from '@/features/auth/RegisterPage';
import { OAuthCallbackPage } from '@/features/auth/OAuthCallbackPage';
import { WelcomePage } from '@/features/auth/WelcomePage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { LibraryPage } from '@/features/library/LibraryPage';
import { DocumentDetailPage } from '@/features/library/DocumentDetailPage';
import { UploadPage } from '@/features/library/UploadPage';
import { SubjectsWorkspace } from '@/features/subjects/SubjectsWorkspace';
import { PathwayPage } from '@/features/subjects/PathwayPage';
import { GpaPage } from '@/features/gpa/GpaPage';
import { DecksPage } from '@/features/decks/DecksPage';
import { SchoolInfoPage } from '@/features/lecturers/SchoolInfoPage';
import { LecturerPage } from '@/features/lecturers/LecturerPage';
import { DeckPage } from '@/features/decks/DeckPage';
import { ProfilePage } from '@/features/profile/ProfilePage';
import { useAuth } from '@/providers/AuthProvider';
import { STAFF_ROLES } from '@kaned/shared';
import { needsOnboarding } from '@/features/onboarding/guard';
import { needsVerification } from '@kaned/shared';
import { OfflineEntry } from '@/features/offline/OfflineGate';
import { useOnline } from '@/lib/online';

// The admin area is its own chunk: students never download it.
const vecPage = <T extends string>(name: T) => lazy(() => import('@/features/vec').then((m) => ({ default: (m as unknown as Record<T, () => ReactNode>)[name] as () => ReactNode })));
const VecHub = vecPage('HubPage');
const VecStudent = vecPage('StudentPage');
const VecLecturer = vecPage('LecturerPage');
const VecCreate = vecPage('CreatePage');
const VecMonitor = vecPage('MonitorPage');
const VecResults = vecPage('SessionResultsPage');
const VecResult = vecPage('ResultPage');
const VecHistory = vecPage('HistoryPage');
const VecRoom = vecPage('RoomPage');
const VecCreatePe = vecPage('CreatePePage');
const VecPaper = vecPage('CandidatePaperWindow');
const VecHostPaper = vecPage('HostPaperWindow');
const VerifyPage = lazy(() => import('@/features/verify/VerifyPage'));
const OnboardingPage = lazy(() => import('@/features/onboarding/OnboardingPage').then((m) => ({ default: m.OnboardingPage })));
const InstallPage = lazy(() => import('@/features/install/InstallPage'));
const OfflinePage = lazy(() => import('@/features/offline/OfflinePage'));
const OfflineViewerPage = lazy(() => import('@/features/offline/OfflineViewerPage'));
const PdfToolPage = lazy(() => import('@/features/tools/PdfToolPage'));
const ConvertPage = lazy(() => import('@/features/convert/ConvertPage'));
const OcrPage = lazy(() => import('@/features/tools/OcrPage'));
const TranscriptPage = lazy(() => import('@/features/transcript/TranscriptPage'));
const CitationPage = lazy(() => import('@/features/tools/CitationPage'));
const WhiteboardPage = lazy(() => import('@/features/tools/WhiteboardPage'));
const KagitPage = lazy(() => import('@/features/kagit/KagitPage'));
const ApiToolPage = lazy(() => import('@/features/apiKeys/ApiToolPage'));
const VotePage = lazy(() => import('@/features/votes/VotePage'));
const ShrinePage = lazy(() => import('@/features/shrine/ShrinePage'));
const VotesListPage = lazy(() => import('@/features/votes/VotesListPage'));
const TimetablePage = lazy(() => import('@/features/timetable/TimetablePage'));
const AdminTimetablePage = lazy(() => import('@/features/admin/timetable/TimetablePage'));
const VoteEditorPage = lazy(() => import('@/features/votes/VoteEditorPage'));
const admin = () => import('@/features/admin');
const AdminShell = lazy(() => admin().then((m) => ({ default: m.AdminShell })));
const OverviewPage = lazy(() => admin().then((m) => ({ default: m.OverviewPage })));
const AdminDocumentsPage = lazy(() => admin().then((m) => ({ default: m.DocumentsPage })));
const UniversitiesPage = lazy(() => admin().then((m) => ({ default: m.UniversitiesPage })));
const UniversityDetailPage = lazy(() => admin().then((m) => ({ default: m.UniversityDetailPage })));
const AdminSubjectsPage = lazy(() => admin().then((m) => ({ default: m.SubjectsPage })));
const AdminSubjectDetailPage = lazy(() => admin().then((m) => ({ default: m.SubjectDetailPage })));
const CurriculumPage = lazy(() => admin().then((m) => ({ default: m.CurriculumPage })));
const UsersPage = lazy(() => admin().then((m) => ({ default: m.UsersPage })));
const UserDetailPage = lazy(() => admin().then((m) => ({ default: m.UserDetailPage })));
const GradesPage = lazy(() => admin().then((m) => ({ default: m.GradesPage })));
const ActivityPage = lazy(() => admin().then((m) => ({ default: m.ActivityPage })));
const UserLogPage = lazy(() => admin().then((m) => ({ default: m.UserLogPage })));
const AdminDecksPage = lazy(() => admin().then((m) => ({ default: m.DecksPage })));
const AdminLecturersPage = lazy(() => admin().then((m) => ({ default: m.LecturersPage })));
const AdminNoticesPage = lazy(() => admin().then((m) => ({ default: m.NoticesPage })));
const AdminShrinePage = lazy(() => admin().then((m) => ({ default: m.ShrineOfferingsPage })));
const AdminStudentsPage = lazy(() => admin().then((m) => ({ default: m.StudentsPage })));

/** Shown while the refresh cookie is exchanged for a session. */
function Booting() {
  // Past a few seconds the server is waking up or busy: say so, rather than look stuck.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(t);
  }, []);
  const online = useOnline();
  return (
    <div className="booting">
      <div>
        <Wordmark loading />
        <p role="status" aria-live="polite">
          {!online ? 'Không có mạng' : slow ? 'Máy chủ đang khởi động, chờ chút nhé. Kaned sẽ tự thử lại…' : 'Đang mở không gian học tập…'}
        </p>
        <OfflineEntry slow={slow} />
      </div>
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, initialising } = useAuth();
  const location = useLocation();
  if (initialising) return <Booting />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  // New accounts read the notes first; nothing signed-in opens until they agree.
  if (needsOnboarding(user)) return <Navigate to="/onboarding" replace state={{ next: location.pathname + location.search }} />;
  // Then the two verification steps (school + student code, a Kaned code): nothing else opens until both are done.
  if (needsVerification(user.verification)) return <Navigate to="/verify" replace state={{ next: location.pathname + location.search }} />;
  return <>{children}</>;
}

/** Signed in, but onboarding is the only page allowed until it is done. */
function RequireSession({ children }: { children: ReactNode }) {
  const { user, initialising } = useAuth();
  if (initialising) return <Booting />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

/** Moderators and admins only; some pages narrow it to admins. */
function RequireStaff({ adminOnly, children }: { adminOnly?: boolean; children: ReactNode }) {
  const { user } = useAuth();
  if (!user || !STAFF_ROLES.includes(user.role)) return <Navigate to="/app" replace />;
  if (adminOnly && user.role !== 'ADMIN') return <Navigate to="/admin" replace />;
  return <>{children}</>;
}

/** Signed-in people have no reason to see the auth screens. */
function GuestOnly({ children }: { children: ReactNode }) {
  const { user, initialising } = useAuth();
  if (initialising) return <Booting />;
  if (user) return <Navigate to="/app" replace />;
  return <>{children}</>;
}

export default function App() {
  usePageTitle();
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
      <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
      {/* Back from Google / Microsoft / GitHub / Facebook; works signed in or out. */}
      <Route path="/auth/callback" element={<OAuthCallbackPage />} />
      {/* Biểu quyết cộng đồng: the shared link works without an account (old meeting links included). */}
      <Route path="/m/:slug" element={<Suspense fallback={<Booting />}><VotePage /></Suspense>} />
      {/* How to put Kaned on a phone: open to everyone, so the address can be passed on. */}
      <Route path="/install" element={<Suspense fallback={<Booting />}><InstallPage /></Suspense>} />
      {/* Miếu Qua Môn: open to everyone, signed in or not. */}
      <Route path="/mieu" element={<Suspense fallback={<Booting />}><ShrinePage /></Suspense>} />
      <Route path="/verify" element={<RequireSession><Suspense fallback={<Booting />}><VerifyPage /></Suspense></RequireSession>} />
      <Route path="/onboarding" element={<RequireSession><Suspense fallback={<Booting />}><OnboardingPage /></Suspense></RequireSession>} />
      <Route path="/welcome" element={<RequireAuth><WelcomePage /></RequireAuth>} />

      <Route path="/app/vec/room/:attemptId" element={<RequireAuth><Suspense fallback={null}><VecRoom /></Suspense></RequireAuth>} />
      <Route path="/vec/paper/host/:sessionId" element={<RequireAuth><Suspense fallback={null}><VecHostPaper /></Suspense></RequireAuth>} />
      <Route path="/vec/paper/:attemptId" element={<RequireAuth><Suspense fallback={null}><VecPaper /></Suspense></RequireAuth>} />

      <Route path="/app" element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route index element={<DashboardPage />} />
        <Route path="library" element={<LibraryPage />} />
        <Route path="library/:id" element={<DocumentDetailPage />} />
        <Route path="upload" element={<UploadPage />} />
        <Route path="offline" element={<Suspense fallback={null}><OfflinePage /></Suspense>} />
        <Route path="offline/:id" element={<Suspense fallback={null}><OfflineViewerPage /></Suspense>} />
        <Route element={<RequireVerified />}>
          <Route path="subjects" element={<SubjectsWorkspace />} />
          <Route path="subjects/:code" element={<SubjectsWorkspace />} />
          <Route path="tools/gpa" element={<GpaPage />} />
          <Route path="timetable" element={<Suspense fallback={null}><TimetablePage /></Suspense>} />
          <Route path="tools/pathway" element={<PathwayPage />} />
          <Route path="tools/convert" element={<Suspense fallback={null}><ConvertPage /></Suspense>} />
          <Route path="tools/pdf" element={<Suspense fallback={null}><PdfToolPage /></Suspense>} />
          <Route path="tools/ocr" element={<Suspense fallback={null}><OcrPage /></Suspense>} />
          <Route path="tools/convert/transcript" element={<Suspense fallback={null}><TranscriptPage /></Suspense>} />
          <Route path="tools/transcript" element={<OldTranscript />} />
          <Route path="tools/citation" element={<Suspense fallback={null}><CitationPage /></Suspense>} />
          <Route path="tools/whiteboard" element={<Suspense fallback={null}><WhiteboardPage /></Suspense>} />
          <Route path="tools/kagit" element={<Suspense fallback={null}><KagitPage /></Suspense>} />
          <Route path="tools/api" element={<Suspense fallback={null}><ApiToolPage /></Suspense>} />
          <Route path="tools/votes" element={<Suspense fallback={null}><VotesListPage /></Suspense>} />
          <Route path="tools/votes/new" element={<Suspense fallback={null}><VoteEditorPage /></Suspense>} />
          <Route path="tools/votes/:id/edit" element={<Suspense fallback={null}><VoteEditorPage /></Suspense>} />
          <Route path="flashcards" element={<DecksPage />} />
          <Route path="school-info" element={<SchoolInfoPage />} />
          <Route path="school-info/lecturers/:id" element={<LecturerPage />} />
          <Route path="flashcards/:id" element={<DeckPage />} />
          <Route path="flashcards/:id/:mode" element={<DeckPage />} />
          <Route path="vec" element={<Suspense fallback={null}><VecHub /></Suspense>} />
          <Route path="vec/student" element={<Suspense fallback={null}><VecStudent /></Suspense>} />
          <Route path="vec/join" element={<Suspense fallback={null}><VecStudent /></Suspense>} />
          <Route path="vec/lecturer" element={<Suspense fallback={null}><VecLecturer /></Suspense>} />
          <Route path="vec/lecturer/new" element={<Suspense fallback={null}><VecCreate /></Suspense>} />
          <Route path="vec/lecturer/new/pe" element={<Suspense fallback={null}><VecCreatePe /></Suspense>} />
          <Route path="vec/lecturer/:sessionId" element={<Suspense fallback={null}><VecMonitor /></Suspense>} />
          <Route path="vec/lecturer/:sessionId/monitor" element={<Suspense fallback={null}><VecMonitor /></Suspense>} />
          <Route path="vec/lecturer/:sessionId/results" element={<Suspense fallback={null}><VecResults /></Suspense>} />
          <Route path="vec/result/:attemptId" element={<Suspense fallback={null}><VecResult /></Suspense>} />
          <Route path="vec/history" element={<Suspense fallback={null}><VecHistory /></Suspense>} />
        </Route>
        <Route path="saved" element={<ProfilePage defaultTab="saved" />} />
        <Route path="profile" element={<ProfilePage defaultTab="info" />} />
        <Route path="settings" element={<SettingsPage />} />

        {/* Older addresses, kept so saved links keep working. */}
        <Route path="planner" element={<Navigate to="/app/subjects" replace />} />
        <Route path="tools/subjects" element={<Navigate to="/app/subjects" replace />} />
        <Route path="tools/planner" element={<Navigate to="/app/subjects" replace />} />
        {/* "Tra cứu giảng viên" became "Tra cứu thông tin học đường". */}
        <Route path="lecturers" element={<LecturersRedirect />} />
        <Route path="lecturers/:id" element={<ParamRedirect to={(p) => `/app/school-info/lecturers/${p.id}`} />} />
        {/* "Hẹn họp nhóm" became "Biểu quyết cộng đồng". */}
        <Route path="tools/meet" element={<Navigate to="/app/tools/votes" replace />} />
        <Route path="tools/meet/new" element={<Navigate to="/app/tools/votes/new" replace />} />
        <Route path="tools/meet/:id/edit" element={<ParamRedirect to={(p) => `/app/tools/votes/${p.id}/edit`} />} />

        <Route path="*" element={<NotFoundPage inShell />} />
      </Route>

      <Route
        path="/admin"
        element={
          <RequireAuth>
            <RequireStaff>
              <Suspense fallback={<Booting />}>
                <AdminShell />
              </Suspense>
            </RequireStaff>
          </RequireAuth>
        }
      >
        <Route index element={<OverviewPage />} />
        <Route path="documents" element={<AdminDocumentsPage />} />
        <Route path="universities" element={<RequireStaff adminOnly><UniversitiesPage /></RequireStaff>} />
        <Route path="universities/:id" element={<RequireStaff adminOnly><UniversityDetailPage /></RequireStaff>} />
        <Route path="subjects" element={<RequireStaff adminOnly><AdminSubjectsPage /></RequireStaff>} />
        <Route path="subjects/:id" element={<RequireStaff adminOnly><AdminSubjectDetailPage /></RequireStaff>} />
        <Route path="curriculum" element={<RequireStaff adminOnly><CurriculumPage /></RequireStaff>} />
        <Route path="curriculum/:majorId" element={<RequireStaff adminOnly><CurriculumPage /></RequireStaff>} />
        <Route path="users" element={<RequireStaff adminOnly><UsersPage /></RequireStaff>} />
        <Route path="users/:id" element={<RequireStaff adminOnly><UserDetailPage /></RequireStaff>} />
        <Route path="students" element={<RequireStaff adminOnly><AdminStudentsPage /></RequireStaff>} />
        <Route path="grades" element={<RequireStaff adminOnly><GradesPage /></RequireStaff>} />
        <Route path="shrine" element={<RequireStaff adminOnly><AdminShrinePage /></RequireStaff>} />
        <Route path="activity" element={<ActivityPage />} />
        <Route path="user-log" element={<UserLogPage />} />
        <Route path="decks" element={<AdminDecksPage />} />
        <Route path="lecturers" element={<AdminLecturersPage />} />
        <Route path="notices" element={<AdminNoticesPage />} />
        <Route path="timetable" element={<AdminTimetablePage />} />
        <Route path="*" element={<NotFoundPage inShell />} />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

/** A redirect that carries route params over (old addresses with an id). */
function ParamRedirect({ to }: { to: (p: Readonly<Record<string, string | undefined>>) => string }) {
  const params = useParams();
  return <Navigate to={to(params)} replace />;
}

/** "Video thành lời thoại" is part of "Đổi định dạng tệp" now; a link to one transcript still opens it. */
function OldTranscript() {
  const { search } = useLocation();
  return <Navigate to={`/app/tools/convert/transcript${search}`} replace />;
}

/** /app/lecturers?q=… → the lecturers tab of the school-info page, keeping the search. */
function LecturersRedirect() {
  const { search } = useLocation();
  const p = new URLSearchParams(search);
  if (!p.get('tab')) p.set('tab', p.get('kind') === 'STAFF' ? 'staff' : 'lecturers');
  p.delete('kind');
  return <Navigate to={`/app/school-info?${p.toString()}`} replace />;
}
